-- 0153 · «Chi ha quale versione», lotto 7d: anche i fogli (orari). Sopra la 0151. Specifica: analisi/2026-12-27_INVII/PROGETTO.md § 8.
--
-- Interruttore proprio, `invii_fogli`, SPENTO di serie: accendere la 7b (`invii`) non fa salvare niente dei fogli.
-- ⚠ Prima di accenderlo serve una frase sulla privacy che nomini gli orari: quella approvata parla della copia del palco.
-- ACCENSIONE:       update public.mcp_impostazioni set valore = 1 where chiave = 'invii_fogli';
-- RITORNO INDIETRO: update public.mcp_impostazioni set valore = 0 where chiave = 'invii_fogli';   (le righe restano)
--
-- Cosa si salva di un foglio: {v:2, orari:[{g,o,r,d}], h, h2, hm, sc, ver, ri, tel, piu, palco}. Di una riga restano giorno, ora e un'impronta (`r`, sale = progetto): mai
-- «Cosa» né «Chi» in chiaro. `h` = impronta di tutto il foglio uscito; `sc` e `ver` = scena e versione; `ri`, `tel` = impronte delle righe rimesse e del contatto
-- scelto; `palco` come in 0151. Un'impronta di un nome corto si può indovinare da chi ha accesso al database (che lì ha già la scheda in chiaro).
-- `h2` e `hm` = impronte di ciò che non è orario e dei materiali; `d` = impronta del «Dove». «giorno» e «ora» solo cifre e segni (altrimenti «#» + impronta); un contatto fa rifiutare tutto.
-- Ritorno completo (solo se la regia lo decide, e prima di quello della 0151): rimettere invii_stato della 0151, poi
--   drop function public.invii_foglio(uuid,text,jsonb,timestamptz), public.invii_foglio_norm(jsonb), public.invii_fogli_attivi();
--   delete from public.mcp_impostazioni where chiave = 'invii_fogli';
set lock_timeout = '5s';

insert into public.mcp_impostazioni (chiave, valore) values ('invii_fogli', 0) on conflict (chiave) do nothing;

alter table public.stageplot_impronte drop constraint if exists stageplot_impronte_documento_check;
alter table public.stageplot_impronte add constraint stageplot_impronte_documento_check check (documento in ('stageplot', 'foglio_teatro', 'foglio_service', 'foglio_musicisti'));
alter table public.stageplot_invii drop constraint if exists stageplot_invii_documento_check;
alter table public.stageplot_invii add constraint stageplot_invii_documento_check check (documento in ('stageplot', 'foglio_teatro', 'foglio_service', 'foglio_musicisti'));

create or replace function public.invii_fogli_attivi()
returns boolean language sql stable security definer set search_path = '' as $$
  select public.invii_attivo() and coalesce((select i.valore from public.mcp_impostazioni i where i.chiave = 'invii_fogli'), 0) = 1
$$;
revoke all on function public.invii_fogli_attivi() from public, anon, authenticated;
grant execute on function public.invii_fogli_attivi() to service_role;

create or replace function public.invii_stato()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null then return jsonb_build_object('ok', false, 'errore', 'non_autenticato'); end if;
  if coalesce((select auth.jwt()) ? 'client_id', false) then return jsonb_build_object('ok', false, 'errore', 'solo_app'); end if;
  return jsonb_build_object('ok', true, 'attivo', public.invii_attivo(), 'fogli', public.invii_fogli_attivi(),
    'righe', exists (select 1 from public.stageplot_invii i where i.user_id = auth.uid()));
end $$;

-- l'elenco chiuso di un foglio. Null = non valido.
create or replace function public.invii_foglio_norm(p jsonb)
returns jsonb language plpgsql immutable set search_path = '' as $$
declare r record; x record; k text;
begin
  if jsonb_typeof(p) is distinct from 'object' or pg_column_size(p) > 400000 then return null; end if;
  for k in select jsonb_object_keys(p) loop
    if k not in ('v', 'orari', 'h', 'h2', 'hm', 'sc', 'ver', 'ri', 'tel', 'piu', 'palco') then return null; end if;
  end loop;
  if (p -> 'v') is distinct from to_jsonb(2) then return null; end if;
  if coalesce(p ->> 'h', '') !~ '^[0-9a-f]{16}$' or coalesce(p ->> 'h2', '') !~ '^[0-9a-f]{16}$' or coalesce(p ->> 'hm', '') !~ '^[0-9a-f]{16}$' or coalesce(p ->> 'sc', '') !~ '^[A-Za-z0-9_-]{1,64}$' or coalesce(p ->> 'tel', '-') !~ '^([0-9a-f]{16})?$' then return null; end if;
  if jsonb_typeof(p -> 'piu') is distinct from 'boolean' or coalesce(jsonb_typeof(p -> 'ver'), '') not in ('null', 'number') then return null; end if;
  if jsonb_typeof(p -> 'ri') is distinct from 'array' or jsonb_array_length(p -> 'ri') > 80
     or exists (select 1 from jsonb_array_elements(p -> 'ri') z(v) where jsonb_typeof(z.v) <> 'string' or (z.v #>> '{}') !~ '^[0-9a-f]{16}$') then return null; end if;
  if jsonb_typeof(p -> 'orari') is distinct from 'array' or jsonb_array_length(p -> 'orari') > 80 then return null; end if;
  for r in select z.v from jsonb_array_elements(p -> 'orari') z(v) loop
    if jsonb_typeof(r.v) <> 'object' or coalesce(r.v ->> 'r', '') !~ '^[0-9a-f]{16}$' then return null; end if;
    for x in select z.key, z.value from jsonb_each(r.v) z loop
      if x.key not in ('g', 'o', 'r', 'd') or jsonb_typeof(x.value) <> 'string' then return null; end if;
      -- «giorno» e «ora»: solo cifre e segni, oppure un'impronta. Il testo libero non entra
      if x.key in ('g', 'o') and (x.value #>> '{}') !~ '^([0-9 .:~+/–-]{0,40}|#[0-9a-f]{16})$' then return null; end if;
      if x.key = 'd' and (x.value #>> '{}') !~ '^[0-9a-f]{16}$' then return null; end if;
    end loop;
  end loop;
  if public.invii_impronta_norm(p -> 'palco') is null then return null; end if;
  return p;
end $$;
revoke all on function public.invii_foglio_norm(jsonb) from public, anon, authenticated;
grant execute on function public.invii_foglio_norm(jsonb) to service_role;

create or replace function public.invii_foglio(p_id uuid, p_documento text, p_dati jsonb, p_quando timestamptz default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_e text := public.invii_apri(p_id); v_uid uuid := auth.uid(); v_dati jsonb; v_h text; v_u public.stageplot_impronte%rowtype;
  v_q timestamptz := case when p_quando is not null and p_quando <= now() and p_quando > now() - interval '30 days' then p_quando else now() end; v_new uuid;
begin
  if v_e is not null then return jsonb_build_object('ok', false, 'errore', v_e); end if;
  if not public.invii_fogli_attivi() then return jsonb_build_object('ok', false, 'errore', 'fogli_spenti'); end if;
  v_dati := public.invii_foglio_norm(p_dati);
  if v_dati is null or coalesce(p_documento, '') not in ('foglio_teatro', 'foglio_service', 'foglio_musicisti') then
    return jsonb_build_object('ok', false, 'errore', 'dati_non_validi');
  end if;
  -- cella per cella: unite, due orari vicini sembrerebbero un numero di telefono
  if exists (select 1 from jsonb_array_elements(v_dati -> 'orari') z(v), lateral jsonb_each_text(z.v) c where c.key in ('g', 'o') and c.value !~ '^#' and public.sp_ha_contatti(regexp_replace(c.value, '[0-9]{1,2}[:.][0-9]{2}|[0-9]{1,2}/[0-9]{1,2}(/[0-9]{2,4})?', ' ', 'g'))) then
    return jsonb_build_object('ok', false, 'errore', 'contatti');
  end if;
  v_h := encode(sha256(convert_to(v_dati::text, 'utf8')), 'hex');
  perform public.invii_pota();
  perform pg_advisory_xact_lock(hashtextextended('invii:' || p_id::text, 0));
  select * into v_u from public.stageplot_impronte m where m.project_id = p_id and m.scena = p_documento order by m.esportata_il desc limit 1;
  if found and v_u.impronta = v_h and not exists (select 1 from public.stageplot_invii i where i.impronta_id = v_u.id) then
    update public.stageplot_impronte set esportata_il = v_q where id = v_u.id;
    return jsonb_build_object('ok', true, 'id', v_u.id, 'esportata_il', v_q);
  end if;
  delete from public.stageplot_impronte m where m.id in (
    select x.id from public.stageplot_impronte x where x.project_id = p_id and not exists (select 1 from public.stageplot_invii i where i.impronta_id = x.id)
     order by x.esportata_il desc offset 40);
  if (select coalesce(sum(octet_length(m.dati::text)), 0) from public.stageplot_impronte m where m.project_id = p_id) >= 15000000 then return jsonb_build_object('ok', false, 'errore', 'troppe'); end if;
  insert into public.stageplot_impronte (project_id, user_id, documento, scena, esportata_il, dati, impronta)
    values (p_id, v_uid, p_documento, p_documento, v_q, v_dati, v_h) returning id into v_new;
  return jsonb_build_object('ok', true, 'id', v_new, 'esportata_il', v_q);
end $$;
revoke all on function public.invii_foglio(uuid, text, jsonb, timestamptz) from public, anon;
grant execute on function public.invii_foglio(uuid, text, jsonb, timestamptz) to authenticated, service_role;
