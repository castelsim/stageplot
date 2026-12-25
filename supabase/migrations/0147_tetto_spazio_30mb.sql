-- 0147 — Tetto di spazio per account: da 300 MB a 30 MB (decisione D2 di Simone, 25/12/2026).
--
-- PERCHÉ: Supabase è sul piano gratuito (500 MB di database in tutto) e oggi il DB pesa ~108 MB; le planimetrie stanno come base64
-- in `venue_image` (30 MB su 36 progetti, la più grande 9,7 MB). Con 300 MB un solo account poteva riempire mezzo database.
-- Misura in produzione (sola lettura, 25/12/2026, stesso conteggio della 0124: data + thumbnail + venue_image, Cestino compreso):
-- 117 account con progetti, il più grande ~25,9 MB, mediana ~66 KB → NESSUN account oltre i 30 MB: nessuno resta bloccato.
--
-- COSA:
--  1. il tetto è 30 MB (`stageplot_spazio_tetto()`); il messaggio d'errore calcola i MB da lì;
--  2. eccezione per account: `stageplot_spazio.tetto` (byte, null = tetto di tutti), scrivibile solo dal servizio. Per dare più spazio:
--       insert into public.stageplot_spazio (user_id, tetto) values ('<uuid>', 100::bigint * 1024 * 1024)
--         on conflict (user_id) do update set tetto = excluded.tetto;     -- (un update a vuoto, per un account senza riga, tacerebbe)
--  3. la cronologia del palco (0127/0133) non si cancella più quando un salvataggio sfora e non conta contro il tetto dei progetti: con 30 MB la regola della 0133 avrebbe tolto
--     tutta la cronologia a chi sta vicino al limite (la privacy promette 30 giorni e almeno tre versioni). Ha un limite duro suo: 40 MB fissi. Il contatore continua a sommare tutto.
--     Caso peggiore per account: 30 MB di progetti + 40 MB di cronologia.
-- Nessun dato toccato, nessun ricalcolo.
--
-- RITORNO INDIETRO: eseguibile in `STAGEPLOT/ops/0147_ritorno_indietro.sql` (fuori dal repo). Emergenza, una riga:
--   create or replace function public.stageplot_spazio_tetto() returns bigint language sql immutable set search_path = '' as $$ select (300::bigint * 1024 * 1024) $$;

begin;
set local lock_timeout = '5s';

create or replace function public.stageplot_spazio_tetto()
returns bigint language sql immutable set search_path = '' as $$ select (30::bigint * 1024 * 1024) $$;

alter table public.stageplot_spazio add column if not exists tetto bigint check (tetto > 0);

create or replace function public.stageplot_spazio_trg()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_nuovo bigint;
  v_vecchio bigint := 0;
  v_delta bigint;
  v_tot bigint;
  v_tetto bigint;
begin
  if tg_op = 'UPDATE' then
    if new.user_id is not distinct from old.user_id
       and new.data is not distinct from old.data
       and new.thumbnail is not distinct from old.thumbnail
       and new.venue_image::text is not distinct from old.venue_image::text then
      return new;
    end if;
    v_vecchio := public.stageplot_peso(old.data, old.thumbnail, old.venue_image::text);
    if new.user_id is distinct from old.user_id then
      update public.stageplot_spazio set bytes = greatest(0, bytes - v_vecchio) where user_id = old.user_id;
      v_vecchio := 0;
    end if;
  end if;
  v_nuovo := public.stageplot_peso(new.data, new.thumbnail, new.venue_image::text);
  v_delta := v_nuovo - v_vecchio;
  if v_delta = 0 then return new; end if;

  insert into public.stageplot_spazio as s (user_id, bytes) values (new.user_id, greatest(v_delta, 0))
    on conflict (user_id) do update set bytes = greatest(0, s.bytes + v_delta)
    returning s.bytes, coalesce(s.tetto, public.stageplot_spazio_tetto()) into v_tot, v_tetto;

  -- il tetto vale per i PROGETTI (Cestino compreso): la cronologia del palco è una copia interna, non blocca e non si cancella qui
  -- (la privacy promette 30 giorni e almeno tre versioni). Si somma solo quando il totale supera il tetto.
  if v_delta > 0 and v_tot > v_tetto then
    v_tot := v_tot - coalesce((select sum(h.byte) from public.stageplot_palco_storico h where h.user_id = new.user_id), 0);
  end if;
  if v_delta > 0 and v_tot > v_tetto then
    raise exception using errcode = '54000',
      message = format('stageplot: spazio dell''account esaurito (%s MB): svuota il Cestino o togli le planimetrie che non usi',
                       v_tetto / (1024 * 1024));
  end if;
  return new;
end $$;
revoke all on function public.stageplot_spazio_trg() from public, anon, authenticated;

create or replace function public.palco_spazio_ins()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_tot bigint;
begin
  insert into public.stageplot_spazio as s (user_id, bytes) values (new.user_id, new.byte)
    on conflict (user_id) do update set bytes = s.bytes + new.byte
    returning s.bytes into v_tot;
  -- limite duro della sola cronologia: 40 MB FISSI (slegato dal tetto e dall'eccezione). Sotto, la potatura (0127/0146) tiene le versioni promesse.
  if v_tot > 40::bigint * 1024 * 1024
     and coalesce((select sum(h.byte) from public.stageplot_palco_storico h where h.user_id = new.user_id), 0) > 40::bigint * 1024 * 1024 then
    delete from public.stageplot_palco_storico where id = new.id;     -- il delete scala i byte (trigger della 0133)
  end if;
  return null;
end $$;
revoke all on function public.palco_spazio_ins() from public, anon, authenticated;

-- il controllo PRIMA di scrivere dall'agente (0146): stessa regola del trigger (eccezione per account, cronologia fuori dal conto)
create or replace function public.palco_spazio_ok(p_uid uuid, p_extra bigint)
returns boolean language plpgsql security definer set search_path = '' as $$
declare v_b bigint; v_t bigint; v_h bigint := 0;
begin
  if to_regclass('public.stageplot_spazio') is null or to_regprocedure('public.stageplot_spazio_tetto()') is null then return true; end if;
  execute 'select coalesce((select s.bytes from public.stageplot_spazio s where s.user_id = $1), 0), coalesce((select s.tetto from public.stageplot_spazio s where s.user_id = $1), public.stageplot_spazio_tetto())'
    into v_b, v_t using p_uid;
  if to_regclass('public.stageplot_palco_storico') is not null then
    execute 'select coalesce(sum(h.byte), 0) from public.stageplot_palco_storico h where h.user_id = $1' into v_h using p_uid;
  end if;
  return v_b - v_h + greatest(0, p_extra) <= v_t;
end $$;
revoke all on function public.palco_spazio_ok(uuid, bigint) from public, anon, authenticated;
grant execute on function public.palco_spazio_ok(uuid, bigint) to service_role;

commit;
