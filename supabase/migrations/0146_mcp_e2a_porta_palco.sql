-- 0146 — Fase E, lotto E2a: la PORTA DI SCRITTURA del palco (SPENTA). Progetto Opus «BLOCCO3_PROGETTO.md» § 3.2, § 6.2-6.3 e § 8 (decisioni di Simone, 25/12/2026).
-- Solo SQL e porte: nessuno strumento MCP nuovo (arrivano in E2b), nessuna interfaccia (E3). Nessun dato cambia: tutto parte spento.
-- NUMERO: 0146 (la 0143 è del lotto Q7, la 0144 di Orchestre O-3, la 0145 di sic_6).
--
-- DECISIONI DI SIMONE (25/12/2026 ~11:50) chiuse in questa migrazione:
--   1. permesso SEPARATO «Modifica il palco» (`palco`) per ogni chiave e per ogni app collegata, SPENTO di serie;
--   2. versione nuova: l'agente non cambia mai in sede una scena chiusa o già esportata (la porta rifiuta); la scelta «auto» (versione nuova se non è una sua bozza di meno di 12 ore)
--      la fa lo strumento in E2b con i fatti che `mcp_palco_leggi_per` restituisce (`bozza_agente_recente`); la porta sa creare la versione/alternativa nuova e la segna con `agenteIl`;
--   3. «Tieni le mie come versione nuova»: è dell'app (E3), qui non c'entra;
--   4. conservazione: vale la frase di privacy § 10 (già online): 30 giorni di copie del palco «e in ogni caso le ultime tre versioni di ogni progetto».
--
-- COSA FA
--  1. `mcp_chiavi.palco` e `mcp_permessi.palco` (boolean, false): `mcp_permesso(…, 'palco')`; `mcp_permessi_imposta`, `mcp_chiave_permessi_imposta`, `mcp_chiave_crea`, `mcp_permessi_mie`, `mcp_chiavi_mie`
--     portano il campo nuovo (le firme vecchie si tolgono: una sola firma per funzione, i chiamanti con parametri nominati funzionano uguale).
--  2. Interruttori e tetti in `mcp_impostazioni`: `palco_scrittura` = 0 (spento di serie: porta chiusa), `palco_scritture_minuto` = 30, `palco_scritture_giorno` = 300, `palco_bozza_agente_ore` = 12.
--     Quota in `mcp_palco_uso` (come `mcp_uso_utente`: un contatore per minuto, righe oltre i 2 giorni tolte dalla pulizia quotidiana), cancellata con l'account.
--  3. POTATURA (controllo richiesto dalla regia, 25/12): la 0127 teneva sempre gli ultimi 3 punti per progetto, ma il tetto per ACCOUNT (`palco_storico_pota_account`) scendeva a 1 punto per progetto,
--     contro la frase di privacy «in ogni caso le ultime tre». Qui il tetto per account tiene gli ultimi 3 di ogni progetto (se gli ultimi 3 di tutti i progetti superano il tetto, restano comunque).
--     NOTA PER LA REGIA: lo spazio contato OVUNQUE (0133) può ancora scartare un punto appena scritto, o liberare la cronologia di un account, quando i PROGETTI non entrano nel tetto di spazio
--     (la cronologia cede il passo ai documenti): è una scelta di quel lotto e non la tocco; la porta di scrittura però RIFIUTA la modifica se il punto di sicurezza non resta (`cronologia_non_scritta`).
--  4. `mcp_palco_leggi_per(p_uid, p_id, p_scena)`: lettura cruda della scena senza i campi del documento (niente contatti, telefoni, scaletta, orari) + intestazioni di tutte le scene.
--  5. `mcp_palco_scrivi_per(...)`: LA porta. Una scena alla volta, versione della scena (conflitto solo se è cambiata la stessa scena), mai su progetti bloccati, nel Cestino, su scene chiuse o già
--     esportate; versione/alternativa nuova nello stesso progetto; campi del documento mai toccati (si prendono dalla scena attiva di adesso); `status`, `storico`, `pdfEsportato`, `variante`, `versione`,
--     `nataDa`, `cosaCambiato`, `agenteIl` non si scrivono dall'esterno; forma controllata (id, dimensioni); il punto di cronologia SI SCRIVE o la modifica non passa.
--  6. `mcp_palco_ripristina_per(...)`: una scena (di serie) o tutto il palco riportati a un punto della cronologia; è una scrittura nuova (prima nasce il punto di prima), si annulla con un altro ripristino.
--     Le scene chiuse o già esportate non si toccano mai (nemmeno in «tutto»).
--  7. Gemelle: chiave `spk_` (`mcp_palco_*`) e token OAuth (`mcp_utente_palco_*`, nel cancello `sicurezza.oauth_ammessi()`). Le gemelle dell'app sono di E3.
--  8. `bgl_account_solo_biglietteria` guarda anche `mcp_palco_uso`; `stageplot_purge_expired` la pulisce.
--
-- ACCENSIONE (solo dopo E2b + E3 + collaudo, ordine di deploy E1 → E2a → E3 → E2b; la decide la regia con Simone):  update public.mcp_impostazioni set valore = 1 where chiave = 'palco_scrittura';
-- SPEGNIMENTO (subito, senza revert): la stessa con valore = 0 → ogni scrittura e ogni ripristino rispondono `scrittura_palco_spenta`, niente cambia nei progetti.
--
-- RITORNO INDIETRO (nell'ordine; nessun documento è stato toccato):
--   update public.mcp_impostazioni set valore = 0 where chiave = 'palco_scrittura';
--   togliere dall'elenco `sicurezza.oauth_ammessi()` le tre voci `POST /rpc/mcp_utente_palco_{leggi,scrivi,ripristina}`;
--   drop function public.mcp_palco_{leggi,scrivi,ripristina}(…), public.mcp_utente_palco_{leggi,scrivi,ripristina}(…), public.mcp_palco_{leggi,scrivi,ripristina}_per(…), public.palco_*(helper della sezione 3);
--   rimettere `mcp_permesso`, `mcp_permessi_imposta`, `mcp_permessi_mie`, `mcp_chiave_permessi_imposta`, `mcp_chiave_crea` (0116), `mcp_chiavi_mie` (0126), `bgl_account_solo_biglietteria` (0127),
--   `stageplot_purge_expired` (0133), `palco_storico_pota_account` (0127); poi drop table public.mcp_palco_uso; alter table mcp_chiavi, mcp_permessi drop column palco.
set lock_timeout = '5s';

-- ═══════════════════════════════════════════════ 1. permesso `palco`
alter table public.mcp_chiavi add column if not exists palco boolean not null default false;
alter table public.mcp_permessi add column if not exists palco boolean not null default false;

create or replace function public.mcp_permesso(p_uid uuid, p_client text, p_chiave text, p_tipo text)
returns boolean language plpgsql stable security definer set search_path = '' as $$
declare v boolean;
begin
  if p_tipo not in ('scrittura', 'aggiunte', 'condivisione', 'palco') or p_uid is null then return false; end if;
  if p_chiave is not null then
    select case p_tipo when 'scrittura' then c.scrittura when 'palco' then c.palco when 'condivisione' then c.condivisione else c.aggiunte end into v
      from public.mcp_chiavi c
     where c.impronta = encode(sha256(convert_to(p_chiave, 'utf8')), 'hex') and c.user_id = p_uid and c.revocata_il is null;
    return coalesce(v, false);
  end if;
  if p_client is null then return false; end if;
  select case p_tipo when 'scrittura' then m.scrittura when 'palco' then m.palco when 'condivisione' then m.condivisione else m.aggiunte end into v from public.mcp_permessi m where m.user_id = p_uid and m.client_id = p_client;
  if not found then return p_tipo = 'aggiunte'; end if;
  return coalesce(v, false);
end $$;

-- una sola firma per funzione: le vecchie (senza `p_palco`) si tolgono, altrimenti una chiamata con parametri nominati sarebbe ambigua
drop function if exists public.mcp_permessi_imposta(text, boolean, boolean);
drop function if exists public.mcp_permessi_imposta(text, boolean, boolean, boolean);
create or replace function public.mcp_permessi_imposta(p_client text, p_scrittura boolean default null, p_aggiunte boolean default null, p_condivisione boolean default null, p_palco boolean default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := public.mcp_uid_app(); v_r public.mcp_permessi%rowtype; v_c text := btrim(coalesce(p_client, ''));
begin
  if v_uid is null then return jsonb_build_object('ok', false, 'errore', 'non_autenticato'); end if;
  if v_c = '' or char_length(v_c) > 200 or v_c ~ E'[\\x01-\\x1f\\x7f]' then return jsonb_build_object('ok', false, 'errore', 'client_non_valido'); end if;
  perform pg_advisory_xact_lock(hashtextextended('mcp_permessi:' || v_uid::text, 0));
  if not exists (select 1 from public.mcp_permessi m where m.user_id = v_uid and m.client_id = v_c)
     and (select count(*) from public.mcp_permessi m where m.user_id = v_uid) >= 20 then
    return jsonb_build_object('ok', false, 'errore', 'troppe_app');
  end if;
  insert into public.mcp_permessi as m (user_id, client_id, scrittura, aggiunte, condivisione, palco)
    values (v_uid, v_c, coalesce(p_scrittura, false), coalesce(p_aggiunte, true), coalesce(p_condivisione, false), coalesce(p_palco, false))
    on conflict (user_id, client_id) do update set scrittura = coalesce(p_scrittura, m.scrittura), aggiunte = coalesce(p_aggiunte, m.aggiunte),
      condivisione = coalesce(p_condivisione, m.condivisione), palco = coalesce(p_palco, m.palco), aggiornato_il = now()
    returning * into v_r;
  return jsonb_build_object('ok', true, 'client_id', v_r.client_id, 'scrittura', v_r.scrittura, 'aggiunte', v_r.aggiunte, 'condivisione', v_r.condivisione, 'palco', v_r.palco);
end $$;

create or replace function public.mcp_permessi_mie()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_uid uuid := public.mcp_uid_app();
begin
  if v_uid is null then return jsonb_build_object('ok', false, 'errore', 'non_autenticato'); end if;
  return jsonb_build_object('ok', true, 'app', coalesce((select jsonb_agg(jsonb_build_object('client_id', m.client_id, 'scrittura', m.scrittura,
    'aggiunte', m.aggiunte, 'condivisione', m.condivisione, 'palco', m.palco, 'aggiornato_il', m.aggiornato_il) order by m.aggiornato_il desc) from public.mcp_permessi m where m.user_id = v_uid), '[]'::jsonb));
end $$;

drop function if exists public.mcp_chiave_permessi_imposta(uuid, boolean, boolean);
drop function if exists public.mcp_chiave_permessi_imposta(uuid, boolean, boolean, boolean);
create or replace function public.mcp_chiave_permessi_imposta(p_id uuid, p_scrittura boolean default null, p_aggiunte boolean default null, p_condivisione boolean default null, p_palco boolean default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := public.mcp_uid_app(); v_r public.mcp_chiavi%rowtype;
begin
  if v_uid is null then return jsonb_build_object('ok', false, 'errore', 'non_autenticato'); end if;
  update public.mcp_chiavi c set scrittura = coalesce(p_scrittura, c.scrittura), aggiunte = coalesce(p_aggiunte, c.aggiunte),
         condivisione = coalesce(p_condivisione, c.condivisione), palco = coalesce(p_palco, c.palco)
   where c.id = p_id and c.user_id = v_uid and c.revocata_il is null returning * into v_r;
  if not found then return jsonb_build_object('ok', false, 'errore', 'non_trovata'); end if;
  return jsonb_build_object('ok', true, 'id', v_r.id, 'scrittura', v_r.scrittura, 'aggiunte', v_r.aggiunte, 'condivisione', v_r.condivisione, 'palco', v_r.palco);
end $$;

drop function if exists public.mcp_chiave_crea(text, boolean, boolean);
drop function if exists public.mcp_chiave_crea(text, boolean, boolean, boolean);
create or replace function public.mcp_chiave_crea(p_nome text, p_scrittura boolean default false, p_aggiunte boolean default true, p_condivisione boolean default false, p_palco boolean default false)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := public.mcp_uid_app(); v_nome text := btrim(coalesce(p_nome, '')); v_chiave text; v_id uuid;
begin
  if v_uid is null then return jsonb_build_object('ok', false, 'errore', 'non_autenticato'); end if;
  if not exists (select 1 from public.mcp_abilitati a where a.user_id = v_uid) then return jsonb_build_object('ok', false, 'errore', 'non_abilitato'); end if;
  if v_nome = '' then v_nome := 'Agente'; end if;
  if char_length(v_nome) > 60 then v_nome := left(v_nome, 60); end if;
  perform pg_advisory_xact_lock(hashtextextended('mcp_chiave_crea:' || v_uid::text, 0));
  if (select count(*) from public.mcp_chiavi c where c.user_id = v_uid and c.revocata_il is null) >= 5 then return jsonb_build_object('ok', false, 'errore', 'troppe_chiavi'); end if;
  v_chiave := 'spk_' || encode(extensions.gen_random_bytes(32), 'hex');
  insert into public.mcp_chiavi (user_id, impronta, prefisso, nome, scrittura, aggiunte, condivisione, palco)
    values (v_uid, encode(sha256(convert_to(v_chiave, 'utf8')), 'hex'), left(v_chiave, 8), v_nome, coalesce(p_scrittura, false), coalesce(p_aggiunte, true), coalesce(p_condivisione, false), coalesce(p_palco, false)) returning id into v_id;
  return jsonb_build_object('ok', true, 'id', v_id, 'chiave', v_chiave, 'prefisso', left(v_chiave, 8), 'nome', v_nome,
    'scrittura', coalesce(p_scrittura, false), 'aggiunte', coalesce(p_aggiunte, true), 'condivisione', coalesce(p_condivisione, false), 'palco', coalesce(p_palco, false));
end $$;

create or replace function public.mcp_chiavi_mie()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := public.mcp_uid_app();
begin
  if v_uid is null or not exists (select 1 from public.mcp_abilitati a where a.user_id = v_uid) then return jsonb_build_object('abilitato', false, 'chiavi', '[]'::jsonb); end if;
  return jsonb_build_object('abilitato', true, 'chiavi', coalesce((
    select jsonb_agg(jsonb_build_object('id', c.id, 'nome', c.nome, 'prefisso', c.prefisso, 'creata_il', c.creata_il, 'usata_il', c.usata_il, 'revocata_il', c.revocata_il,
                                        'scrittura', c.scrittura, 'aggiunte', c.aggiunte, 'condivisione', c.condivisione, 'palco', c.palco) order by c.creata_il desc)
    from public.mcp_chiavi c where c.user_id = v_uid), '[]'::jsonb));
end $$;

-- ═══════════════════════════════════════════════ 2. interruttore, tetti, quota
insert into public.mcp_impostazioni (chiave, valore) values
  ('palco_scrittura', 0),          -- 0 = porta chiusa (di serie); 1 = aperta, solo con il permesso `palco` della connessione
  ('palco_scritture_minuto', 30),
  ('palco_scritture_giorno', 300),
  ('palco_bozza_agente_ore', 12)
on conflict (chiave) do nothing;

create table if not exists public.mcp_palco_uso (
  user_id uuid not null references auth.users(id) on delete cascade,
  minuto timestamptz not null,
  n integer not null default 0 check (n >= 0),
  primary key (user_id, minuto)
);
alter table public.mcp_palco_uso enable row level security;
revoke all on table public.mcp_palco_uso from public, anon, authenticated;
drop policy if exists o3_oauth_nega on public.mcp_palco_uso;
create policy o3_oauth_nega on public.mcp_palco_uso as restrictive for all to authenticated
  using (not coalesce((select auth.jwt()) ? 'client_id', false)) with check (not coalesce((select auth.jwt()) ? 'client_id', false));

create or replace function public.palco_scrittura_attiva()
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select i.valore from public.mcp_impostazioni i where i.chiave = 'palco_scrittura'), 0) = 1
$$;

-- conta UNA scrittura del palco (o un ripristino) e dice se rientra nei tetti: la riga si scrive anche se la richiesta viene rifiutata
create or replace function public.palco_quota_scrittura(p_uid uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
declare v_n integer; v_g bigint;
  v_tm integer := coalesce((select i.valore from public.mcp_impostazioni i where i.chiave = 'palco_scritture_minuto'), 30);
  v_tg integer := coalesce((select i.valore from public.mcp_impostazioni i where i.chiave = 'palco_scritture_giorno'), 300);
begin
  insert into public.mcp_palco_uso as u (user_id, minuto, n) values (p_uid, date_trunc('minute', now()), 1)
    on conflict (user_id, minuto) do update set n = u.n + 1 returning u.n into v_n;
  delete from public.mcp_palco_uso u where u.user_id = p_uid and u.minuto < now() - interval '2 days';
  select coalesce(sum(u.n), 0) into v_g from public.mcp_palco_uso u where u.user_id = p_uid and u.minuto > now() - interval '24 hours';
  return v_n <= v_tm and v_g <= v_tg;
end $$;

-- lo spazio dell'account (0124/0133): se la modifica (punto di sicurezza compreso) non ci sta, si rifiuta PRIMA di scrivere; altrimenti il trigger della 0133
-- scarterebbe il punto o libererebbe l'intera cronologia dell'account (ultime tre comprese) per far posto a una scrittura dell'agente.
-- Senza le tabelle dello spazio (banco SQL) il controllo è sempre vero.
create or replace function public.palco_spazio_ok(p_uid uuid, p_extra bigint)
returns boolean language plpgsql security definer set search_path = '' as $$
declare v_b bigint; v_t bigint;
begin
  if to_regclass('public.stageplot_spazio') is null or to_regprocedure('public.stageplot_spazio_tetto()') is null then return true; end if;
  execute 'select coalesce((select s.bytes from public.stageplot_spazio s where s.user_id = $1), 0), public.stageplot_spazio_tetto()' into v_b, v_t using p_uid;
  return v_b + greatest(0, p_extra) <= v_t;
end $$;

-- ═══════════════════════════════════════════════ 3. potatura: il tetto per ACCOUNT non scende sotto gli ultimi 3 punti di ogni progetto (la 0127 ne teneva 1)
create or replace function public.palco_storico_pota_account(p_uid uuid)
returns integer language plpgsql security definer set search_path = '' set lock_timeout = '200ms' as $$
declare v_n integer := 0;
begin
  if coalesce((select sum(h.byte) from public.stageplot_palco_storico h where h.user_id = p_uid), 0) <= 31457280 then return 0; end if;
  with r as (
    select h.id, h.byte, row_number() over (partition by h.project_id order by h.id desc) as rp
      from public.stageplot_palco_storico h where h.user_id = p_uid
  ), t as (select sum(r.byte) as tot from r),
  c as (select r.id, r.byte, sum(r.byte) over (order by r.id) as cs from r where r.rp > 3),
  da_togliere as (select c.id from c, t where t.tot - (c.cs - c.byte) > 31457280),
  via as (
    delete from public.stageplot_palco_storico h
     where h.id in (select s.id from public.stageplot_palco_storico s where s.id in (select d.id from da_togliere d) for update skip locked)
    returning 1
  )
  select count(*) into v_n from via;
  return v_n;
end $$;

-- la routine notturna (0127) ripescava ogni notte gli stessi account sopra i 30 MB anche quando ogni progetto è già a 3 punti: ora serve almeno un progetto con più di 3 punti
create or replace function public.palco_storico_pota()
returns integer language plpgsql security definer set search_path = '' as $$
declare r record; v_tot integer := 0;
begin
  for r in select q.project_id from (
             select h.project_id from public.stageplot_palco_storico h
              group by h.project_id
             having (count(*) filter (where h.quando < now() - interval '30 days') > 0 and count(*) > 3) or count(*) > 80 or sum(h.byte) > 31457280) q
            order by q.project_id limit 500 loop
    v_tot := v_tot + public.palco_storico_pota_progetto(r.project_id);
  end loop;
  for r in select h.user_id from public.stageplot_palco_storico h group by h.user_id
            having sum(h.byte) > 31457280
               and exists (select 1 from public.stageplot_palco_storico x where x.user_id = h.user_id group by x.project_id having count(*) > 3)
            order by h.user_id limit 100 loop
    v_tot := v_tot + public.palco_storico_pota_account(r.user_id);
  end loop;
  return v_tot;
end $$;

-- ═══════════════════════════════════════════════ 4. attrezzi puri della scena
-- testo di una riga: senza caratteri di controllo, spazi ai bordi tolti, al massimo `p_max` caratteri
create or replace function public.palco_pulisci(p text, p_max integer)
returns text language sql immutable set search_path = '' as $$
  select left(btrim(regexp_replace(coalesce(p, ''), E'[\\x00-\\x1f\\x7f]', '', 'g')), greatest(p_max, 0))
$$;

-- i soli campi del documento presenti in uno stato
create or replace function public.palco_campi_doc_di(p_state jsonb)
returns jsonb language sql immutable set search_path = '' as $$
  select coalesce(jsonb_object_agg(k, p_state -> k), '{}'::jsonb)
    from unnest(public.palco_campi_documento()) k where jsonb_typeof(p_state) = 'object' and p_state ? k
$$;

-- lo stato di una scena senza i campi del documento
create or replace function public.palco_senza_campi_doc(p_state jsonb)
returns jsonb language sql immutable set search_path = '' as $$
  select case when jsonb_typeof(p_state) = 'object' then p_state operator(pg_catalog.-) public.palco_campi_documento() end
$$;

-- i dodici campi che l'esterno non scrive mai (annotazioni e stato delle versioni; stessa lista di `proteggiVersioneChiusa` dell'app + agenteIl): restano quelli della scena
create or replace function public.palco_campi_riservati()
returns text[] language sql immutable set search_path = '' as $$
  select array['status','statusAt','approval','versione','variante','nataDa','cosaCambiato','shareOpts','printFrame','pdfEsportato','storico','agenteIl']::text[]
$$;

create or replace function public.palco_chiusa(p_state jsonb)
returns boolean language sql immutable set search_path = '' as $$
  select coalesce(p_state ->> 'status', 'bozza') not in ('', 'bozza')
$$;

-- «esportata»: stessa regola di `mcp_leggi_per` (0140): nota «PDF esportato» oppure una riga dello storico per la versione di adesso
create or replace function public.palco_esportata(p_state jsonb)
returns boolean language sql immutable set search_path = '' as $$
  select coalesce((jsonb_typeof(p_state -> 'pdfEsportato') = 'object')
      or (jsonb_typeof(p_state -> 'storico') = 'array' and (p_state ->> 'versione') is not null
          and exists (select 1 from jsonb_array_elements(p_state -> 'storico') e where jsonb_typeof(e) = 'object' and e ->> 'v' = p_state ->> 'versione')), false)
$$;

-- errori di FORMA di una scena (id, quantità): lista vuota = va bene
create or replace function public.palco_errori_scena(p_state jsonb)
returns text[] language plpgsql immutable set search_path = '' as $$
declare v_e text[] := '{}'; v_n integer; v_d integer; v_m integer;
begin
  if coalesce(jsonb_typeof(p_state), '') <> 'object' then return array['stato: serve un oggetto']; end if;
  if coalesce(jsonb_typeof(p_state -> 'items'), '') <> 'array' then return array['items: serve la lista degli elementi']; end if;
  select count(*), count(distinct i ->> 'id'), count(*) filter (where coalesce(jsonb_typeof(i), '') <> 'object' or coalesce(i ->> 'id', '') !~ '^i[0-9]{1,6}$')
    into v_n, v_d, v_m from jsonb_array_elements(p_state -> 'items') i;
  if v_n > 1500 then v_e := v_e || 'items: oltre 1500 elementi'::text; end if;
  if v_m > 0 then v_e := v_e || 'items: id mancante o di forma non valida (serve «i» e un numero)'::text; end if;
  if v_m = 0 and v_d <> v_n then v_e := v_e || 'items: id doppi'::text; end if;
  if octet_length(p_state::text) > 2097152 then v_e := v_e || 'stato: scena oltre 2 MB'::text; end if;
  return v_e;
end $$;

-- ═══════════════════════════════════════════════ 5. lettura cruda per la scrittura
-- La scena chiesta (di serie quella attiva) SENZA i campi del documento + le intestazioni di tutte le scene. Niente contatti, telefoni, scaletta, orari.
drop function if exists public.mcp_palco_leggi_per(uuid, uuid, text);
create or replace function public.mcp_palco_leggi_per(p_uid uuid, p_id uuid, p_scena text, p_puo boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_p record; v_vars jsonb; v_att text; v_sid text; v_pos integer; v_sc jsonb; v_ore integer := coalesce((select i.valore from public.mcp_impostazioni i where i.chiave = 'palco_bozza_agente_ore'), 12);
  v_ult timestamptz;
begin
  select p.id, p.title, p.updated_at, p.is_locked, p.data, (p.share_token is not null) as link into v_p from public.stageplot_projects p
    where p.id = p_id and p.user_id = p_uid and p.deleted_at is null;
  if not found then return jsonb_build_object('ok', false, 'errore', 'non_trovato'); end if;
  -- la lettura cruda (stato delle scene con i campi di disegno) serve solo a chi può scrivere: interruttore acceso e permesso `palco`
  if not public.palco_scrittura_attiva() then return jsonb_build_object('ok', false, 'errore', 'scrittura_palco_spenta', 'messaggio', 'la modifica del palco è temporaneamente spenta'); end if;
  if not coalesce(p_puo, false) then
    return jsonb_build_object('ok', false, 'errore', 'scrittura_palco_non_permessa', 'messaggio', 'accendi «Modifica il palco» per questa connessione nell''app (App collegate)');
  end if;
  if coalesce(jsonb_typeof(v_p.data -> 'variants'), '') <> 'array' then
    return jsonb_build_object('ok', false, 'errore', 'documento_senza_scene', 'messaggio', 'progetto in formato vecchio: aprilo e salvalo una volta nell''editor');
  end if;
  v_vars := v_p.data -> 'variants';
  v_att := case when jsonb_typeof(v_p.data -> 'active') = 'string' then v_p.data ->> 'active' end;
  v_sid := coalesce(nullif(public.palco_pulisci(p_scena, 80), ''), v_att);
  select z.o into v_pos from jsonb_array_elements(v_vars) with ordinality z(val, o) where jsonb_typeof(z.val) = 'object' and z.val ->> 'id' = v_sid;
  if v_pos is null and p_scena is null then
    select z.o into v_pos from jsonb_array_elements(v_vars) with ordinality z(val, o) where jsonb_typeof(z.val) = 'object' order by z.o limit 1;
  end if;
  if v_pos is null then return jsonb_build_object('ok', false, 'errore', 'scena_non_trovata'); end if;
  v_sc := v_vars -> (v_pos - 1);
  select max(h.quando) into v_ult from public.stageplot_palco_storico h where h.project_id = p_id and h.fonte = 'app';
  return jsonb_build_object('ok', true, 'id', p_id, 'titolo', left(v_p.title, 120), 'versione_palco', public.palco_rev(v_p.updated_at),
    'aggiornato_il', v_p.updated_at, 'salvato_da_secondi', greatest(0, floor(extract(epoch from now() - v_p.updated_at))::integer),
    'bloccato', coalesce(v_p.is_locked, false), 'link_attivi', v_p.link, 'ultimo_salvataggio_editor', v_ult,
    'scrittura_attiva', public.palco_scrittura_attiva(), 'cronologia_attiva', public.palco_storico_attivo(),
    'attiva', v_att,
    'scena', jsonb_build_object('id', v_sc ->> 'id', 'indice', v_pos, 'nome', public.palco_pulisci(v_sc ->> 'name', 80),
        'versione_scena', public.palco_impronta_scena(v_sc -> 'state'), 'stato', public.palco_senza_campi_doc(v_sc -> 'state')),
    'scene', coalesce((select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
        'id', left(z.val ->> 'id', 80), 'indice', z.o, 'nome', public.palco_pulisci(z.val ->> 'name', 80),
        'alternativa', case when jsonb_typeof(z.val #> '{state,variante}') = 'string' then left(z.val #>> '{state,variante}', 80) end,
        'versione', case when (z.val #>> '{state,versione}') ~ '^[0-9]{1,3}$' then (z.val #>> '{state,versione}')::integer end,
        'stato', case when public.palco_chiusa(z.val -> 'state') then 'chiusa' else 'bozza' end,
        'esportata', public.palco_esportata(z.val -> 'state'),
        'versione_scena', public.palco_impronta_scena(z.val -> 'state'),
        -- una bozza che l'agente ha creato da meno di `palco_bozza_agente_ore` ore (e che nessuno ha ancora chiuso): la scelta «auto» di E2b ci resta dentro
        -- il segno è `agenteIl = {t, scena}`: vale solo se `scena` è l'id di QUESTA scena (una copia fatta dall'app porta il segno della madre e non conta)
        'bozza_agente_recente', coalesce(case when jsonb_typeof(z.val #> '{state,agenteIl}') = 'object' and (z.val #>> '{state,agenteIl,scena}') = (z.val ->> 'id')
                  and (z.val #>> '{state,agenteIl,t}') ~ '^[0-9]{1,12}$'
             then (not public.palco_chiusa(z.val -> 'state')) and not public.palco_esportata(z.val -> 'state')
                  and (z.val #>> '{state,agenteIl,t}')::bigint > floor(extract(epoch from now()))::bigint - v_ore * 3600 end, false),
        'elementi_totali', case when jsonb_typeof(z.val #> '{state,items}') = 'array' then jsonb_array_length(z.val #> '{state,items}') else 0 end
      )) order by z.o) from jsonb_array_elements(v_vars) with ordinality z(val, o) where jsonb_typeof(z.val) = 'object'), '[]'::jsonb));
end $$;

-- ═══════════════════════════════════════════════ 6. LA PORTA: mcp_palco_scrivi_per
-- p_scena = id della scena (di serie l'attiva); p_versione_scena = la `versione_scena` letta; p_stato = la scena SENZA i campi del documento;
-- p_nuova = null (si cambia la scena in sede) oppure {tipo: 'versione'|'alternativa', variante, cosa_cambiato, id_nuovo}: la scena letta resta com'è e ne nasce una nuova in fondo;
-- p_riassunto = {scena, operazioni:[testi brevi]} per la cronologia; p_fonte 'mcp' (token OAuth) o 'chiave' (spk_); p_puo = permesso `palco` della connessione.
create or replace function public.mcp_palco_scrivi_per(p_uid uuid, p_id uuid, p_scena text, p_versione_scena text, p_stato jsonb, p_nuova jsonb, p_riassunto jsonb,
                                                     p_fonte text, p_client text, p_puo boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_p record; v_vars jsonb; v_att text; v_sid text; v_pos integer; v_sc jsonb; v_old jsonb; v_ver_attuale text;
  v_docf jsonb; v_base jsonb; v_new jsonb; v_scena_nuova jsonb; v_nvars jsonb; v_ndata jsonb; v_e text[];
  v_tipo text; v_var text; v_numero integer; v_idn text; v_cosa text; v_nome text; v_imp_old text; v_punto bigint; v_upd timestamptz; v_k text; v_ris jsonb;
  v_ora bigint := floor(extract(epoch from now()))::bigint; v_secondi integer;
begin
  if not public.palco_scrittura_attiva() then return jsonb_build_object('ok', false, 'errore', 'scrittura_palco_spenta', 'messaggio', 'la modifica del palco è temporaneamente spenta'); end if;
  if p_fonte is null or p_fonte not in ('mcp', 'chiave') then return jsonb_build_object('ok', false, 'errore', 'forma_non_valida', 'elenco', jsonb_build_array('fonte sconosciuta')); end if;
  -- il progetto: dell'account, non nel Cestino; altrimenti `non_trovato` (nessun oracolo sugli id altrui). Si blocca la riga fino alla fine.
  select p.id, p.title, p.updated_at, p.is_locked, p.data, (p.share_token is not null) as link into v_p from public.stageplot_projects p
    where p.id = p_id and p.user_id = p_uid and p.deleted_at is null for update;
  if not found then return jsonb_build_object('ok', false, 'errore', 'non_trovato'); end if;
  if not coalesce(p_puo, false) then
    return jsonb_build_object('ok', false, 'errore', 'scrittura_palco_non_permessa', 'messaggio', 'accendi «Modifica il palco» per questa connessione nell''app (App collegate)');
  end if;
  if not public.palco_storico_attivo() then
    return jsonb_build_object('ok', false, 'errore', 'cronologia_spenta', 'messaggio', 'senza la cronologia del palco non si può annullare: la modifica non è consentita');
  end if;
  if not public.palco_quota_scrittura(p_uid) then return jsonb_build_object('ok', false, 'errore', 'troppe_scritture_palco'); end if;
  if coalesce(v_p.is_locked, false) then return jsonb_build_object('ok', false, 'errore', 'bloccato_progetto', 'messaggio', 'il progetto è bloccato: sbloccalo nell''editor'); end if;
  if p_versione_scena is null or p_versione_scena !~ '^[0-9a-f]{12}$' then
    return jsonb_build_object('ok', false, 'errore', 'forma_non_valida', 'elenco', jsonb_build_array('versione: serve la versione_scena letta (12 caratteri)'));
  end if;
  if coalesce(jsonb_typeof(p_stato), '') <> 'object' then return jsonb_build_object('ok', false, 'errore', 'forma_non_valida', 'elenco', jsonb_build_array('stato: serve la scena (oggetto)')); end if;
  if coalesce(jsonb_typeof(v_p.data -> 'variants'), '') <> 'array' then
    return jsonb_build_object('ok', false, 'errore', 'documento_senza_scene', 'messaggio', 'progetto in formato vecchio: aprilo e salvalo una volta nell''editor');
  end if;
  v_vars := v_p.data -> 'variants';
  if jsonb_array_length(v_vars) > 30 then return jsonb_build_object('ok', false, 'errore', 'troppe_scene'); end if;

  -- la scena
  v_att := case when jsonb_typeof(v_p.data -> 'active') = 'string' then v_p.data ->> 'active' end;
  v_sid := coalesce(nullif(public.palco_pulisci(p_scena, 80), ''), v_att);
  select z.o into v_pos from jsonb_array_elements(v_vars) with ordinality z(val, o) where jsonb_typeof(z.val) = 'object' and z.val ->> 'id' = v_sid;
  if v_pos is null and p_scena is null then
    select z.o into v_pos from jsonb_array_elements(v_vars) with ordinality z(val, o) where jsonb_typeof(z.val) = 'object' order by z.o limit 1;
  end if;
  if v_pos is null then return jsonb_build_object('ok', false, 'errore', 'scena_non_trovata'); end if;
  v_sc := v_vars -> (v_pos - 1);
  v_old := coalesce(v_sc -> 'state', '{}'::jsonb);
  if coalesce(jsonb_typeof(v_old), '') <> 'object' then v_old := '{}'::jsonb; end if;

  -- conflitto: SOLO se è cambiata questa scena (i campi del documento e le altre scene non contano)
  v_ver_attuale := public.palco_impronta_scena(v_old);
  if v_ver_attuale <> p_versione_scena then
    return jsonb_build_object('ok', false, 'errore', 'conflitto', 'versione_attuale', v_ver_attuale, 'versione_palco', public.palco_rev(v_p.updated_at),
      'messaggio', 'la scena è cambiata dopo la lettura: rileggila e riprova');
  end if;

  -- in sede: solo una bozza non ancora esportata
  if p_nuova is null then
    if public.palco_chiusa(v_old) then return jsonb_build_object('ok', false, 'errore', 'versione_chiusa', 'messaggio', 'la versione è chiusa: crea una versione nuova (dove = nuova_versione)'); end if;
    if public.palco_esportata(v_old) then return jsonb_build_object('ok', false, 'errore', 'versione_esportata', 'messaggio', 'la versione è già stata esportata (PDF): crea una versione nuova (dove = nuova_versione)'); end if;
  else
    if coalesce(jsonb_typeof(p_nuova), '') <> 'object' or coalesce(p_nuova ->> 'tipo', '') not in ('versione', 'alternativa') then
      return jsonb_build_object('ok', false, 'errore', 'forma_non_valida', 'elenco', jsonb_build_array('nuova: serve {tipo: versione|alternativa}'));
    end if;
    v_tipo := p_nuova ->> 'tipo';
    v_cosa := public.palco_pulisci(case when jsonb_typeof(p_nuova -> 'cosa_cambiato') = 'string' then p_nuova ->> 'cosa_cambiato' end, 200);
    v_idn := case when jsonb_typeof(p_nuova -> 'id_nuovo') = 'string' then p_nuova ->> 'id_nuovo' end;
    if v_idn is null or v_idn !~ '^V[a-z0-9]{1,20}$' or exists (select 1 from jsonb_array_elements(v_vars) z where z ->> 'id' = v_idn) then
      return jsonb_build_object('ok', false, 'errore', 'forma_non_valida', 'elenco', jsonb_build_array('nuova.id_nuovo: serve un id nuovo (V e lettere/cifre minuscole, al massimo 21 caratteri)'));
    end if;
    if jsonb_array_length(v_vars) >= 30 then return jsonb_build_object('ok', false, 'errore', 'troppe_scene'); end if;
    if v_tipo = 'alternativa' then
      v_var := public.palco_pulisci(case when jsonb_typeof(p_nuova -> 'variante') = 'string' then p_nuova ->> 'variante' end, 60);
      if v_var = '' then return jsonb_build_object('ok', false, 'errore', 'forma_non_valida', 'elenco', jsonb_build_array('nuova.variante: serve il nome dell''alternativa')); end if;
      if exists (select 1 from jsonb_array_elements(v_vars) z where lower(coalesce(z #>> '{state,variante}', '')) = lower(v_var)) then
        return jsonb_build_object('ok', false, 'errore', 'alternativa_esistente', 'messaggio', 'esiste già un''alternativa con questo nome: fai una versione nuova di quella');
      end if;
      v_numero := 1;
      v_nome := 'Versione 1';
    else
      v_var := case when jsonb_typeof(v_old -> 'variante') = 'string' then left(v_old ->> 'variante', 60) else '' end;
      select coalesce(max(case when (z #>> '{state,versione}') ~ '^[0-9]{1,3}$' then (z #>> '{state,versione}')::integer end), 0) + 1 into v_numero
        from jsonb_array_elements(v_vars) z where jsonb_typeof(z) = 'object' and coalesce(z #>> '{state,variante}', '') = v_var;
      if v_numero > 999 then return jsonb_build_object('ok', false, 'errore', 'troppe_versioni'); end if;
      v_nome := 'Versione ' || v_numero;
    end if;
  end if;

  -- lo stato nuovo = quello dato (senza campi del documento e senza i campi riservati) + i campi del documento della scena ATTIVA di adesso
  v_base := public.palco_senza_campi_doc(p_stato) operator(pg_catalog.-) public.palco_campi_riservati();
  select coalesce(z.val -> 'state', '{}'::jsonb) into v_docf from jsonb_array_elements(v_vars) with ordinality z(val, o)
    where jsonb_typeof(z.val) = 'object' and (z.val ->> 'id' = v_att or (v_att is null and z.o = 1)) limit 1;
  v_docf := public.palco_campi_doc_di(coalesce(v_docf, '{}'::jsonb));
  if p_nuova is null then
    -- in sede: le annotazioni della versione restano quelle della scena
    foreach v_k in array public.palco_campi_riservati() loop
      if v_old ? v_k then v_base := v_base || jsonb_build_object(v_k, v_old -> v_k); end if;
    end loop;
    v_new := v_base || v_docf;
    v_scena_nuova := v_sc || jsonb_build_object('state', v_new);
    v_nvars := (select jsonb_agg(case when z.o = v_pos then v_scena_nuova else z.val end order by z.o) from jsonb_array_elements(v_vars) with ordinality z(val, o));
  else
    -- come `createVariant` dell'app: bozza, approvazione vuota, niente `statusAt` né `pdfEsportato`; `shareOpts` e `printFrame` dalla scena di partenza;
    -- lo `storico` si copia solo per una versione di un'alternativa già avviata (numero > 1); `nataDa` solo se la scheda ha un'alternativa
    v_new := v_base || jsonb_build_object('status', 'bozza', 'approval', jsonb_build_object('by', '', 'at', ''), 'versione', v_numero,
                                          'agenteIl', jsonb_build_object('t', v_ora, 'scena', v_idn));
    if v_old ? 'shareOpts' then v_new := v_new || jsonb_build_object('shareOpts', v_old -> 'shareOpts'); end if;
    if v_old ? 'printFrame' then v_new := v_new || jsonb_build_object('printFrame', v_old -> 'printFrame'); end if;
    if v_numero > 1 and jsonb_typeof(v_old -> 'storico') = 'array' then v_new := v_new || jsonb_build_object('storico', v_old -> 'storico'); end if;
    if v_var <> '' then
      v_new := v_new || jsonb_build_object('variante', v_var);
      if v_tipo = 'alternativa' then v_new := v_new || jsonb_build_object('nataDa', public.palco_pulisci(v_sc ->> 'name', 80));
      elsif jsonb_typeof(v_old -> 'nataDa') = 'string' then v_new := v_new || jsonb_build_object('nataDa', v_old -> 'nataDa'); end if;
    end if;
    if v_cosa <> '' then v_new := v_new || jsonb_build_object('cosaCambiato', v_cosa); end if;
    v_new := v_new || v_docf;
    v_scena_nuova := jsonb_build_object('id', v_idn, 'name', v_nome, 'state', v_new);
    v_nvars := v_vars || jsonb_build_array(v_scena_nuova);
  end if;

  -- forma e dimensioni (prima di scrivere)
  v_e := public.palco_errori_scena(v_new);
  v_ndata := jsonb_set(v_p.data, '{variants}', v_nvars);
  if octet_length(v_ndata::text) > 5242880 then v_e := v_e || 'documento: oltre 5 MB'::text; end if;
  if cardinality(v_e) > 0 then return jsonb_build_object('ok', false, 'errore', 'forma_non_valida', 'elenco', to_jsonb(v_e)); end if;

  -- nessun cambiamento = nessuna scrittura (e nessun punto di cronologia)
  if p_nuova is null and v_ndata = v_p.data then
    return jsonb_build_object('ok', true, 'nessun_cambiamento', true, 'versione_palco', public.palco_rev(v_p.updated_at), 'scena', jsonb_build_object('id', v_sc ->> 'id', 'indice', v_pos, 'versione_scena', v_ver_attuale));
  end if;

  -- si scrive: fonte, client e riassunto vanno al trigger della cronologia (0127); il punto di PRIMA deve esserci, altrimenti la modifica non passa e la riga resta com'era
  -- lo spazio: il punto (copia dello stato di prima) + la crescita del documento
  if not public.palco_spazio_ok(p_uid, octet_length(v_p.data::text) + (octet_length(v_ndata::text) - octet_length(v_p.data::text))) then
    return jsonb_build_object('ok', false, 'errore', 'spazio_esaurito', 'messaggio', 'lo spazio dell''account è quasi pieno: libera spazio o elimina progetti vecchi, poi riprova');
  end if;
  v_imp_old := md5(v_p.data::text);
  v_secondi := greatest(0, floor(extract(epoch from now() - v_p.updated_at))::integer);
  v_ris := case when jsonb_typeof(p_riassunto) = 'object' and octet_length(p_riassunto::text) <= 2048 then p_riassunto else '{}'::jsonb end;
  begin
    perform set_config('stageplot.fonte', p_fonte, true);
    perform set_config('stageplot.client', coalesce(left(p_client, 200), ''), true);
    perform set_config('stageplot.tipo', 'agente', true);
    perform set_config('stageplot.riassunto', v_ris::text, true);
    update public.stageplot_projects p set data = v_ndata where p.id = p_id returning p.updated_at into v_upd;
    select h.id into v_punto from public.stageplot_palco_storico h where h.project_id = p_id and h.impronta = v_imp_old order by h.id desc limit 1;
    if v_punto is null then raise exception using errcode = 'P0001', message = 'cronologia_non_scritta'; end if;
  exception when raise_exception then
    perform set_config('stageplot.fonte', '', true); perform set_config('stageplot.client', '', true); perform set_config('stageplot.tipo', '', true); perform set_config('stageplot.riassunto', '', true);
    if sqlerrm = 'cronologia_non_scritta' then
      return jsonb_build_object('ok', false, 'errore', 'cronologia_non_scritta', 'messaggio', 'la copia di sicurezza non si è potuta salvare (spazio?): nessuna modifica fatta');
    end if;
    raise;
  end;
  perform set_config('stageplot.fonte', '', true); perform set_config('stageplot.client', '', true); perform set_config('stageplot.tipo', '', true); perform set_config('stageplot.riassunto', '', true);
  return jsonb_build_object('ok', true, 'versione_palco', public.palco_rev(v_upd), 'punto', v_punto, 'link_attivi', v_p.link, 'salvato_da_secondi_prima', v_secondi,
    'scena', jsonb_build_object('id', v_scena_nuova ->> 'id', 'indice', case when p_nuova is null then v_pos else jsonb_array_length(v_nvars) end,
        'nuova', p_nuova is not null, 'versione_scena', public.palco_impronta_scena(v_new),
        'versione', case when jsonb_typeof(v_new -> 'versione') = 'number' then v_new -> 'versione' end,
        'nome', public.palco_pulisci(v_scena_nuova ->> 'name', 80)),
    -- le funzioni avanzate (channel list, monitor list…) che l'autore ha aperto non vengono aggiornate da questa porta: lo strumento lo dice all'utente
    'funzioni_avanzate_aperte', case when jsonb_typeof(v_docf -> 'funzioniAutore') = 'object'
        then exists (select 1 from jsonb_each(v_docf -> 'funzioniAutore') fe where fe.value = 'true'::jsonb) else false end);
end $$;

-- ═══════════════════════════════════════════════ 7. RIPRISTINO: mcp_palco_ripristina_per
-- p_punto = `punto` della cronologia; di serie UNA scena (p_scena, di serie l'attiva) con la versione_scena letta; `p_tutto` = tutte le scene, con la versione_palco letta.
-- Le scene chiuse o già esportate NON si toccano (nemmeno con `p_tutto`). I campi del documento restano quelli di adesso.
create or replace function public.mcp_palco_ripristina_per(p_uid uuid, p_id uuid, p_punto bigint, p_scena text, p_tutto boolean, p_versione text,
                                                         p_fonte text, p_client text, p_puo boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_p record; v_h record; v_vars jsonb; v_hvars jsonb; v_att text; v_sid text; v_pos integer; v_sc jsonb; v_old jsonb; v_hsc jsonb; v_docf jsonb; v_new jsonb; v_nvars jsonb; v_ndata jsonb;
  v_e text[]; v_imp_old text; v_punto bigint; v_upd timestamptz; v_saltate jsonb := '[]'::jsonb; v_tolte jsonb := '[]'::jsonb; v_riportate jsonb := '[]'::jsonb; v_tocc jsonb := '[]'::jsonb;
  z record; v_cur jsonb; v_hs jsonb; v_ris jsonb; v_nuovo_att text;
begin
  if not public.palco_scrittura_attiva() then return jsonb_build_object('ok', false, 'errore', 'scrittura_palco_spenta', 'messaggio', 'la modifica del palco è temporaneamente spenta'); end if;
  if p_fonte is null or p_fonte not in ('mcp', 'chiave') then return jsonb_build_object('ok', false, 'errore', 'forma_non_valida', 'elenco', jsonb_build_array('fonte sconosciuta')); end if;
  select p.id, p.updated_at, p.is_locked, p.data, (p.share_token is not null) as link into v_p from public.stageplot_projects p
    where p.id = p_id and p.user_id = p_uid and p.deleted_at is null for update;
  if not found then return jsonb_build_object('ok', false, 'errore', 'non_trovato'); end if;
  if not coalesce(p_puo, false) then
    return jsonb_build_object('ok', false, 'errore', 'scrittura_palco_non_permessa', 'messaggio', 'accendi «Modifica il palco» per questa connessione nell''app (App collegate)');
  end if;
  if not public.palco_storico_attivo() then return jsonb_build_object('ok', false, 'errore', 'cronologia_spenta'); end if;
  if not public.palco_quota_scrittura(p_uid) then return jsonb_build_object('ok', false, 'errore', 'troppe_scritture_palco'); end if;
  if coalesce(v_p.is_locked, false) then return jsonb_build_object('ok', false, 'errore', 'bloccato_progetto', 'messaggio', 'il progetto è bloccato: sbloccalo nell''editor'); end if;
  if coalesce(jsonb_typeof(v_p.data -> 'variants'), '') <> 'array' then return jsonb_build_object('ok', false, 'errore', 'documento_senza_scene'); end if;
  v_vars := v_p.data -> 'variants';
  -- il punto: di questo progetto e di questo account
  select h.id, h.data, h.quando into v_h from public.stageplot_palco_storico h where h.id = p_punto and h.project_id = p_id and h.user_id = p_uid;
  if not found then return jsonb_build_object('ok', false, 'errore', 'punto_non_trovato'); end if;
  if coalesce(jsonb_typeof(v_h.data -> 'variants'), '') <> 'array' then return jsonb_build_object('ok', false, 'errore', 'punto_non_ripristinabile', 'messaggio', 'il punto è in un formato vecchio'); end if;
  v_hvars := v_h.data -> 'variants';
  v_att := case when jsonb_typeof(v_p.data -> 'active') = 'string' then v_p.data ->> 'active' end;
  -- i campi del documento di ADESSO (scena attiva)
  select coalesce(z2.val -> 'state', '{}'::jsonb) into v_docf from jsonb_array_elements(v_vars) with ordinality z2(val, o)
    where jsonb_typeof(z2.val) = 'object' and (z2.val ->> 'id' = v_att or (v_att is null and z2.o = 1)) limit 1;
  v_docf := public.palco_campi_doc_di(coalesce(v_docf, '{}'::jsonb));

  if coalesce(p_tutto, false) then
    -- TUTTO: la versione del palco letta deve essere quella di adesso
    if p_versione is null or p_versione <> public.palco_rev(v_p.updated_at) then
      return jsonb_build_object('ok', false, 'errore', 'conflitto', 'versione_palco', public.palco_rev(v_p.updated_at), 'messaggio', 'il palco è cambiato dopo la lettura: rileggilo e riprova');
    end if;
    v_nvars := '[]'::jsonb;
    -- 1. le scene di adesso: chiuse/esportate restano; le altre tornano com'erano nel punto (o spariscono se nel punto non c'erano)
    for z in select s.val, s.o from jsonb_array_elements(v_vars) with ordinality s(val, o) where jsonb_typeof(s.val) = 'object' order by s.o loop
      v_cur := coalesce(z.val -> 'state', '{}'::jsonb);
      if public.palco_chiusa(v_cur) or public.palco_esportata(v_cur) then
        v_nvars := v_nvars || jsonb_build_array(z.val);
        v_saltate := v_saltate || to_jsonb(left(z.val ->> 'id', 80));
        continue;
      end if;
      select hs.val into v_hsc from jsonb_array_elements(v_hvars) hs(val) where jsonb_typeof(hs.val) = 'object' and hs.val ->> 'id' = z.val ->> 'id' limit 1;
      if v_hsc is null then v_tolte := v_tolte || to_jsonb(left(z.val ->> 'id', 80)); continue; end if;
      -- una scena che nel punto era CHIUSA (poi riaperta?) non si richiude da qui: si tiene com'è adesso
      if public.palco_chiusa(coalesce(v_hsc -> 'state', '{}'::jsonb)) then
        v_nvars := v_nvars || jsonb_build_array(z.val); v_saltate := v_saltate || to_jsonb(left(z.val ->> 'id', 80)); continue;
      end if;
      v_nvars := v_nvars || jsonb_build_array(v_hsc || jsonb_build_object('state', public.palco_senza_campi_doc(v_hsc -> 'state') || v_docf));
      v_tocc := v_tocc || to_jsonb(left(z.val ->> 'id', 80));
    end loop;
    -- 2. le scene che c'erano nel punto e ora no tornano in fondo (se i posti bastano), purché non chiuse né esportate nel punto
    for z in select hs.val, hs.o from jsonb_array_elements(v_hvars) with ordinality hs(val, o) where jsonb_typeof(hs.val) = 'object' order by hs.o loop
      continue when exists (select 1 from jsonb_array_elements(v_vars) c where c ->> 'id' = z.val ->> 'id');
      continue when public.palco_chiusa(coalesce(z.val -> 'state', '{}'::jsonb)) or public.palco_esportata(coalesce(z.val -> 'state', '{}'::jsonb));
      continue when (z.val ->> 'id') is null or (z.val ->> 'id') !~ '^V[a-z0-9]{1,40}$';
      if jsonb_array_length(v_nvars) >= 30 then exit; end if;
      v_nvars := v_nvars || jsonb_build_array(z.val || jsonb_build_object('state', public.palco_senza_campi_doc(z.val -> 'state') || v_docf));
      v_riportate := v_riportate || to_jsonb(left(z.val ->> 'id', 80));
    end loop;
    if jsonb_array_length(v_nvars) = 0 then return jsonb_build_object('ok', false, 'errore', 'forma_non_valida', 'elenco', jsonb_build_array('il ripristino lascerebbe il progetto senza scene')); end if;
    v_nuovo_att := v_att;
    if v_nuovo_att is null or not exists (select 1 from jsonb_array_elements(v_nvars) c where c ->> 'id' = v_nuovo_att) then v_nuovo_att := v_nvars -> 0 ->> 'id'; end if;
    v_ndata := jsonb_set(jsonb_set(v_p.data, '{variants}', v_nvars), '{active}', to_jsonb(v_nuovo_att));
  else
    -- UNA SCENA: quella chiesta (di serie l'attiva); nel punto deve esserci la scena con lo stesso id
    v_sid := coalesce(nullif(public.palco_pulisci(p_scena, 80), ''), v_att);
    select s.val into v_hsc from jsonb_array_elements(v_hvars) s(val) where jsonb_typeof(s.val) = 'object' and s.val ->> 'id' = v_sid limit 1;
    if v_hsc is null then return jsonb_build_object('ok', false, 'errore', 'scena_non_nel_punto', 'messaggio', 'nel punto scelto questa scena non c''era'); end if;
    select s.o into v_pos from jsonb_array_elements(v_vars) with ordinality s(val, o) where jsonb_typeof(s.val) = 'object' and s.val ->> 'id' = v_sid;
    if v_pos is not null then
      v_sc := v_vars -> (v_pos - 1);
      v_old := coalesce(v_sc -> 'state', '{}'::jsonb);
      if p_versione is null or p_versione <> public.palco_impronta_scena(v_old) then
        return jsonb_build_object('ok', false, 'errore', 'conflitto', 'versione_attuale', public.palco_impronta_scena(v_old), 'versione_palco', public.palco_rev(v_p.updated_at),
          'messaggio', 'la scena è cambiata dopo la lettura: rileggila e riprova');
      end if;
      if public.palco_chiusa(v_old) then return jsonb_build_object('ok', false, 'errore', 'versione_chiusa', 'messaggio', 'la versione è chiusa'); end if;
      if public.palco_esportata(v_old) then return jsonb_build_object('ok', false, 'errore', 'versione_esportata', 'messaggio', 'la versione è già stata esportata (PDF)'); end if;
    else
      -- la scena non c'è più: torna come scena nuova in fondo (la versione letta non c'è: si ignora)
      if jsonb_array_length(v_vars) >= 30 then return jsonb_build_object('ok', false, 'errore', 'troppe_scene'); end if;
      if v_sid !~ '^V[a-z0-9]{1,40}$' then return jsonb_build_object('ok', false, 'errore', 'scena_non_trovata'); end if;
    end if;
    if public.palco_chiusa(coalesce(v_hsc -> 'state', '{}'::jsonb)) or public.palco_esportata(coalesce(v_hsc -> 'state', '{}'::jsonb)) then
      return jsonb_build_object('ok', false, 'errore', 'punto_non_ripristinabile', 'messaggio', 'nel punto quella versione era già chiusa o esportata: non si riporta');
    end if;
    v_new := public.palco_senza_campi_doc(v_hsc -> 'state') || v_docf;
    v_hsc := v_hsc || jsonb_build_object('state', v_new);
    if v_pos is not null then
      v_nvars := (select jsonb_agg(case when s.o = v_pos then v_hsc else s.val end order by s.o) from jsonb_array_elements(v_vars) with ordinality s(val, o));
    else
      v_nvars := v_vars || jsonb_build_array(v_hsc);
      v_riportate := v_riportate || to_jsonb(left(v_sid, 80));
    end if;
    v_tocc := jsonb_build_array(left(v_sid, 80));
    v_ndata := jsonb_set(v_p.data, '{variants}', v_nvars);
  end if;

  -- forma e dimensioni: ogni scena toccata deve poter essere letta dall'editor
  v_e := '{}';
  for z in select s.val from jsonb_array_elements(v_nvars) s(val) where jsonb_typeof(s.val) = 'object' loop
    continue when not (v_tocc ? left(z.val ->> 'id', 80));
    v_e := v_e || public.palco_errori_scena(coalesce(z.val -> 'state', '{}'::jsonb));
  end loop;
  if octet_length(v_ndata::text) > 5242880 then v_e := v_e || 'documento: oltre 5 MB'::text; end if;
  if cardinality(v_e) > 0 then return jsonb_build_object('ok', false, 'errore', 'forma_non_valida', 'elenco', to_jsonb(v_e)); end if;
  if v_ndata = v_p.data then return jsonb_build_object('ok', true, 'nessun_cambiamento', true, 'versione_palco', public.palco_rev(v_p.updated_at)); end if;

  if not public.palco_spazio_ok(p_uid, octet_length(v_p.data::text) + (octet_length(v_ndata::text) - octet_length(v_p.data::text))) then
    return jsonb_build_object('ok', false, 'errore', 'spazio_esaurito', 'messaggio', 'lo spazio dell''account è quasi pieno: libera spazio o elimina progetti vecchi, poi riprova');
  end if;
  v_imp_old := md5(v_p.data::text);
  v_ris := jsonb_build_object('operazioni', jsonb_build_array('ripristino al punto ' || p_punto::text), 'scena', case when coalesce(p_tutto, false) then 'tutte' else left(v_sid, 40) end);
  begin
    perform set_config('stageplot.fonte', p_fonte, true);
    perform set_config('stageplot.client', coalesce(left(p_client, 200), ''), true);
    perform set_config('stageplot.tipo', 'ripristino', true);
    perform set_config('stageplot.riassunto', v_ris::text, true);
    update public.stageplot_projects p set data = v_ndata where p.id = p_id returning p.updated_at into v_upd;
    select h.id into v_punto from public.stageplot_palco_storico h where h.project_id = p_id and h.impronta = v_imp_old order by h.id desc limit 1;
    if v_punto is null then raise exception using errcode = 'P0001', message = 'cronologia_non_scritta'; end if;
  exception when raise_exception then
    perform set_config('stageplot.fonte', '', true); perform set_config('stageplot.client', '', true); perform set_config('stageplot.tipo', '', true); perform set_config('stageplot.riassunto', '', true);
    if sqlerrm = 'cronologia_non_scritta' then
      return jsonb_build_object('ok', false, 'errore', 'cronologia_non_scritta', 'messaggio', 'la copia di sicurezza non si è potuta salvare (spazio?): nessuna modifica fatta');
    end if;
    raise;
  end;
  perform set_config('stageplot.fonte', '', true); perform set_config('stageplot.client', '', true); perform set_config('stageplot.tipo', '', true); perform set_config('stageplot.riassunto', '', true);
  return jsonb_build_object('ok', true, 'versione_palco', public.palco_rev(v_upd), 'punto', v_punto, 'ripristinato_al_punto', p_punto, 'link_attivi', v_p.link,
    'scene_ripristinate', v_tocc, 'scene_non_toccate', v_saltate, 'scene_tolte', v_tolte, 'scene_riportate', v_riportate);
end $$;

-- ═══════════════════════════════════════════════ 8. le gemelle: chiave `spk_` e token OAuth (le gemelle dell'app sono di E3)
create or replace function public.mcp_palco_leggi(p_chiave text, p_id uuid, p_scena text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_a jsonb; v_r jsonb;
begin
  v_a := public.mcp_chiave_apri(p_chiave);
  if (v_a ->> 'ok')::boolean is not true then return v_a; end if;
  v_r := public.mcp_palco_leggi_per((v_a ->> 'user_id')::uuid, p_id, p_scena, public.mcp_permesso((v_a ->> 'user_id')::uuid, null, p_chiave, 'palco'));
  return v_r;
end $$;

create or replace function public.mcp_utente_palco_leggi(p_id uuid, p_scena text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_a jsonb; v_r jsonb; v_client text := (select auth.jwt()) ->> 'client_id';
begin
  v_a := public.mcp_utente_apri();
  if (v_a ->> 'ok')::boolean is not true then return v_a; end if;
  v_r := public.mcp_palco_leggi_per((v_a ->> 'user_id')::uuid, p_id, p_scena, public.mcp_permesso((v_a ->> 'user_id')::uuid, v_client, null, 'palco'));
  return v_r;
end $$;

create or replace function public.mcp_palco_scrivi(p_chiave text, p_id uuid, p_scena text, p_versione_scena text, p_stato jsonb, p_nuova jsonb default null, p_riassunto jsonb default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_a jsonb; v_uid uuid; v_r jsonb;
begin
  v_a := public.mcp_chiave_apri(p_chiave);
  if (v_a ->> 'ok')::boolean is not true then return v_a; end if;
  v_uid := (v_a ->> 'user_id')::uuid;
  v_r := public.mcp_palco_scrivi_per(v_uid, p_id, p_scena, p_versione_scena, p_stato, p_nuova, p_riassunto, 'chiave', null, public.mcp_permesso(v_uid, null, p_chiave, 'palco'));
  perform public.mcp_peso_chiave(p_chiave, 1);
  return v_r;
end $$;

create or replace function public.mcp_utente_palco_scrivi(p_id uuid, p_scena text, p_versione_scena text, p_stato jsonb, p_nuova jsonb default null, p_riassunto jsonb default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_a jsonb; v_uid uuid; v_r jsonb; v_client text := (select auth.jwt()) ->> 'client_id';
begin
  v_a := public.mcp_utente_apri();
  if (v_a ->> 'ok')::boolean is not true then return v_a; end if;
  v_uid := (v_a ->> 'user_id')::uuid;
  v_r := public.mcp_palco_scrivi_per(v_uid, p_id, p_scena, p_versione_scena, p_stato, p_nuova, p_riassunto, 'mcp', v_client, public.mcp_permesso(v_uid, v_client, null, 'palco'));
  perform public.mcp_peso_utente(v_uid, 1);
  return v_r;
end $$;

create or replace function public.mcp_palco_ripristina(p_chiave text, p_id uuid, p_punto bigint, p_scena text default null, p_tutto boolean default false, p_versione text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_a jsonb; v_uid uuid; v_r jsonb;
begin
  v_a := public.mcp_chiave_apri(p_chiave);
  if (v_a ->> 'ok')::boolean is not true then return v_a; end if;
  v_uid := (v_a ->> 'user_id')::uuid;
  v_r := public.mcp_palco_ripristina_per(v_uid, p_id, p_punto, p_scena, p_tutto, p_versione, 'chiave', null, public.mcp_permesso(v_uid, null, p_chiave, 'palco'));
  perform public.mcp_peso_chiave(p_chiave, 1);
  return v_r;
end $$;

create or replace function public.mcp_utente_palco_ripristina(p_id uuid, p_punto bigint, p_scena text default null, p_tutto boolean default false, p_versione text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_a jsonb; v_uid uuid; v_r jsonb; v_client text := (select auth.jwt()) ->> 'client_id';
begin
  v_a := public.mcp_utente_apri();
  if (v_a ->> 'ok')::boolean is not true then return v_a; end if;
  v_uid := (v_a ->> 'user_id')::uuid;
  v_r := public.mcp_palco_ripristina_per(v_uid, p_id, p_punto, p_scena, p_tutto, p_versione, 'mcp', v_client, public.mcp_permesso(v_uid, v_client, null, 'palco'));
  perform public.mcp_peso_utente(v_uid, 1);
  return v_r;
end $$;

-- ═══════════════════════════════════════════════ 9. permessi delle funzioni
do $$
declare f record;
begin
  for f in select p.oid::regprocedure as sg from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'public' and p.proname in ('palco_scrittura_attiva','palco_quota_scrittura','palco_spazio_ok','palco_pulisci','palco_campi_doc_di','palco_senza_campi_doc','palco_campi_riservati',
                                                         'palco_chiusa','palco_esportata','palco_errori_scena','mcp_palco_leggi_per','mcp_palco_scrivi_per','mcp_palco_ripristina_per',
                                                         'palco_storico_pota_account') loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sg);
    execute format('grant execute on function %s to service_role', f.sg);
  end loop;
end $$;
revoke all on function public.mcp_palco_leggi(text, uuid, text) from public, anon, authenticated;
grant execute on function public.mcp_palco_leggi(text, uuid, text) to anon, authenticated, service_role;   -- con la chiave `spk_`
revoke all on function public.mcp_utente_palco_leggi(uuid, text) from public, anon, authenticated;
grant execute on function public.mcp_utente_palco_leggi(uuid, text) to authenticated, service_role;   -- il cancello (0104) la lascia ai soli token con client_id
revoke all on function public.mcp_palco_scrivi(text, uuid, text, text, jsonb, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.mcp_palco_scrivi(text, uuid, text, text, jsonb, jsonb, jsonb) to anon, authenticated, service_role;   -- con la chiave `spk_`
revoke all on function public.mcp_utente_palco_scrivi(uuid, text, text, jsonb, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.mcp_utente_palco_scrivi(uuid, text, text, jsonb, jsonb, jsonb) to authenticated, service_role;
revoke all on function public.mcp_palco_ripristina(text, uuid, bigint, text, boolean, text) from public, anon, authenticated;
grant execute on function public.mcp_palco_ripristina(text, uuid, bigint, text, boolean, text) to anon, authenticated, service_role;   -- con la chiave `spk_`
revoke all on function public.mcp_utente_palco_ripristina(uuid, bigint, text, boolean, text) from public, anon, authenticated;
grant execute on function public.mcp_utente_palco_ripristina(uuid, bigint, text, boolean, text) to authenticated, service_role;
-- le funzioni dei permessi riscritte (firme nuove): come nella 0116, solo la sessione normale dell'app (i token OAuth sono respinti nel corpo da `mcp_uid_app()`)
revoke all on function public.mcp_permessi_imposta(text, boolean, boolean, boolean, boolean) from public, anon, authenticated;
grant execute on function public.mcp_permessi_imposta(text, boolean, boolean, boolean, boolean) to authenticated, service_role;
revoke all on function public.mcp_permessi_mie() from public, anon, authenticated;
grant execute on function public.mcp_permessi_mie() to authenticated, service_role;
revoke all on function public.mcp_chiave_permessi_imposta(uuid, boolean, boolean, boolean, boolean) from public, anon, authenticated;
grant execute on function public.mcp_chiave_permessi_imposta(uuid, boolean, boolean, boolean, boolean) to authenticated, service_role;
revoke all on function public.mcp_chiave_crea(text, boolean, boolean, boolean, boolean) from public, anon, authenticated;
grant execute on function public.mcp_chiave_crea(text, boolean, boolean, boolean, boolean) to authenticated, service_role;
revoke all on function public.mcp_chiavi_mie() from public, anon, authenticated;
grant execute on function public.mcp_chiavi_mie() to authenticated, service_role;

-- il cancello dei token OAuth: si AGGIUNGONO le tre voci all'elenco che c'è
do $$
declare v text[]; x text;
begin
  v := sicurezza.oauth_ammessi();
  foreach x in array array['POST /rpc/mcp_utente_palco_leggi','POST /rpc/mcp_utente_palco_scrivi','POST /rpc/mcp_utente_palco_ripristina'] loop
    if not (x = any (v)) then v := v || x; end if;
  end loop;
  execute format('create or replace function sicurezza.oauth_ammessi() returns text[] language sql immutable set search_path = '''' as $q$ select %L::text[] $q$', v);
end $$;

-- ═══════════════════════════════════════════════ 10. la pulizia degli account «solo biglietteria» guarda anche la tabella nuova (definizione della 0127 + una riga)
create or replace function public.bgl_account_solo_biglietteria(p_uid uuid)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from public.bgl_pubblico where user_id = p_uid)
     and not exists (select 1 from public.stageplot_projects where user_id = p_uid)
     and not exists (select 1 from public.stageplot_contacts where user_id = p_uid)
     and not exists (select 1 from public.bgl_organizzatori where user_id = p_uid)
     and not exists (select 1 from public.bgl_eventi where user_id = p_uid)
     and not exists (select 1 from public.orc_profiles where id = p_uid)
     and not exists (select 1 from public.orc_memberships where user_id = p_uid)
     and not exists (select 1 from public.orc_musician_profiles where user_id = p_uid)
     -- e nessun altro dato che la cancellazione dell'account porterebbe via con sé (on delete cascade) o
     -- staccherebbe da lui: richieste, consensi, file, musicisti, reparti, consulenze. Meglio un «scrivici» in più
     -- che un dato di lavoro perso per una pulizia automatica.
     and not exists (select 1 from public.sp_requests where user_id = p_uid)
     and not exists (select 1 from public.orc_client_requests where user_id = p_uid)
     and not exists (select 1 from public.orc_consents where user_id = p_uid)
     and not exists (select 1 from public.orc_files where owner_user_id = p_uid)
     and not exists (select 1 from public.orc_musicians where user_id = p_uid)
     and not exists (select 1 from public.stageplot_dept_assign where user_id = p_uid)
     and not exists (select 1 from public.stageplot_item_contacts where user_id = p_uid)
     and not exists (select 1 from public.consultation_requests where user_id = p_uid)
     -- revisione T23: una segnalazione dall'editor (feedback, on delete set null) terrebbe l'email in chiaro staccata
     -- dall'account; e le colonne «creato da» di Orchestre. Un test controlla che ogni riferimento ad auth.users sia qui.
     and not exists (select 1 from public.feedback where user_id = p_uid)
     and not exists (select 1 from public.sp_request_versions where reopened_by = p_uid)
     and not exists (select 1 from public.orc_organizations where created_by = p_uid)
     and not exists (select 1 from public.orc_musicians where created_by = p_uid)
     and not exists (select 1 from public.orc_musician_exclusions where created_by = p_uid)
     and not exists (select 1 from public.orc_productions where created_by = p_uid)
     and not exists (select 1 from public.orc_matching_rulesets where created_by = p_uid)
     and not exists (select 1 from public.orc_matching_runs where ran_by = p_uid)
     and not exists (select 1 from public.orc_invitations where created_by = p_uid)
     and not exists (select 1 from public.orc_performance_feedback where author_id = p_uid)
     and not exists (select 1 from public.orc_evaluations where author_id = p_uid)
     and not exists (select 1 from public.orc_musician_invites where claimed_by = p_uid)
     and not exists (select 1 from public.prg_programmi where user_id = p_uid)
     and not exists (select 1 from public.orc_condition_versions where changed_by = p_uid)
     and not exists (select 1 from public.inv_inventari where user_id = p_uid)
     and not exists (select 1 from public.pro_profili where user_id = p_uid)
     -- server MCP (0101): chi è abilitato o ha una chiave non è «solo biglietteria»
     and not exists (select 1 from public.mcp_abilitati where user_id = p_uid)
     and not exists (select 1 from public.mcp_chiavi where user_id = p_uid)
     -- server MCP, token OAuth (0104): i conteggi di frequenza dell'account
     and not exists (select 1 from public.mcp_uso_utente where user_id = p_uid)
     -- U4 (0112): l'elenco di blocco del connettore (un account bloccato non è «solo biglietteria»)
     and not exists (select 1 from public.mcp_bloccati where user_id = p_uid)
     -- scheda evento (0116) e permessi per app collegata
     and not exists (select 1 from public.stageplot_schede where user_id = p_uid)
     and not exists (select 1 from public.stageplot_scheda_sezioni where user_id = p_uid)
     and not exists (select 1 from public.stageplot_scheda_storico where user_id = p_uid)
     and not exists (select 1 from public.mcp_permessi where user_id = p_uid)
     -- spazi dedicati
     and not exists (select 1 from public.stageplot_spazi where user_id = p_uid)
     -- cronologia del palco (0127)
     and not exists (select 1 from public.stageplot_palco_storico where user_id = p_uid)
     -- E2a (0146): i conteggi di frequenza delle scritture del palco
     and not exists (select 1 from public.mcp_palco_uso where user_id = p_uid)
$$;

-- ═══════════════════════════════════════════════ 11. la pulizia quotidiana toglie i conteggi vecchi (definizione della 0133 + un blocco)
create or replace function public.stageplot_purge_expired()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare a int; f int; l int; bp int; bi int; bt int; pp int := 0; fs int := 0; ss int := 0; g int; pu int := 0;
begin
  delete from public.analytics_events  where created_at   < now() - interval '30 days';
  get diagnostics a = row_count;
  delete from public.feedback_throttle where window_start < now() - interval '7 days';
  get diagnostics f = row_count;
  delete from public.landing_throttle  where window_start < now() - interval '7 days';
  get diagnostics l = row_count;
  update public.bgl_prenotazioni p
     set nome = null, cognome = null, email = null, email_norm = null, token_hash = null, ip_hash = null,
         anonimizzata_il = now()
    from public.bgl_eventi e
   where p.evento_id = e.id and p.anonimizzata_il is null and e.inizio < now() - interval '30 days';
  get diagnostics bp = row_count;
  update public.bgl_prenotazioni p set ip_hash = null
    from public.bgl_eventi e
   where p.evento_id = e.id and p.ip_hash is not null and e.inizio < now() - interval '1 day';
  get diagnostics bi = row_count;
  delete from public.bgl_throttle where window_start < now() - interval '7 days';
  get diagnostics bt = row_count;
  begin pp := public.palco_storico_pota(); exception when others then pp := -1; end;
  -- segnalazioni: la riga resta (testo, stato, risposta), l'istantanea del progetto e il contesto tecnico no. SPENTA di serie (valore 0): la accende Simone.
  -- Le segnalazioni «elemento» (hint) portano l'elemento in revisione in `tech_context`: non si toccano.
  begin
    select coalesce((select i.valore from public.mcp_impostazioni i where i.chiave = 'feedback_snapshot_giorni'), 0) into g;
    if g > 0 then
      update public.feedback fb set project_snapshot = null, tech_context = '{}'::jsonb
       where fb.created_at < now() - make_interval(days => g) and coalesce(fb.hint, '') <> 'elemento'
         and (fb.project_snapshot is not null or fb.tech_context <> '{}'::jsonb);
      get diagnostics fs = row_count;
    end if;
  exception when others then fs := -1; end;
  -- storico della scheda e degli spazi: ultime 200 revisioni per progetto e sezione
  begin
    delete from public.stageplot_scheda_storico h
     where h.id in (select r.id from (select s.id, row_number() over (partition by s.project_id, s.sezione order by s.id desc) as rn
                                        from public.stageplot_scheda_storico s) r where r.rn > 200);
    get diagnostics ss = row_count;
  exception when others then ss := -1; end;
  -- E2a (0146): i conteggi delle scritture del palco oltre i 2 giorni
  begin
    delete from public.mcp_palco_uso u where u.minuto < now() - interval '2 days';
    get diagnostics pu = row_count;
  exception when others then pu := -1; end;
  return jsonb_build_object('analytics_events', a, 'feedback_throttle', f, 'landing_throttle', l,
    'bgl_anonimizzate', bp, 'bgl_impronte', bi, 'bgl_throttle', bt, 'palco_storico_potati', pp,
    'feedback_istantanee_tolte', fs, 'scheda_storico_potato', ss, 'palco_uso_tolto', pu);
end;
$$;
revoke all on function public.stageplot_purge_expired() from public, anon, authenticated;
grant execute on function public.stageplot_purge_expired() to service_role;
