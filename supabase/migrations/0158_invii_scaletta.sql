-- 0158 · «Chi ha quale versione»: la scaletta nello stesso registro. Sopra la 0151 e la 0153. (La 0156 e la 0157 sono di altre PR.)
--
-- Interruttore proprio, `invii_scaletta`, SPENTO di serie: accendere `invii` non fa salvare niente della scaletta.
-- ⚠ Prima di accenderlo serve la frase sulla privacy che la nomini (la decide Simone).
-- ACCENSIONE:       update public.mcp_impostazioni set valore = 1 where chiave = 'invii_scaletta';
-- RITORNO INDIETRO: update public.mcp_impostazioni set valore = 0 where chiave = 'invii_scaletta';   (le righe restano)
--
-- Cosa si salva: {v:3, da, f, righe:[{k,n,h,c,x}], piu}. `da` = uscita dal pannello o dalla scheda, `f` = quale dei due disegni. Di una riga restano il tipo (brano, bis,
-- momento), il numero e le impronte (sale = progetto) del titolo (`h`), di chi canta (`c`) e di durata e note del PDF del pannello (`x`): nessun testo in chiaro.
-- Un'impronta di un nome corto si può indovinare da chi ha accesso al database (che lì ha già la scheda in chiaro): è un dato ridotto, non anonimo.
-- Ritorno completo (solo se la regia lo decide, e PRIMA di quello della 0153): rimettere invii_stato della 0153, poi
--   drop function public.invii_scaletta(uuid,jsonb,timestamptz), public.invii_scaletta_norm(jsonb), public.invii_scaletta_attiva();
--   delete from public.stageplot_invii where documento = 'scaletta';  delete from public.stageplot_impronte where documento = 'scaletta';
--   delete from public.mcp_impostazioni where chiave = 'invii_scaletta';
--   alter table public.stageplot_impronte drop constraint stageplot_impronte_documento_check, add constraint stageplot_impronte_documento_check check (documento in ('stageplot', 'foglio_teatro', 'foglio_service', 'foglio_musicisti'));
--   alter table public.stageplot_invii drop constraint stageplot_invii_documento_check, add constraint stageplot_invii_documento_check check (documento in ('stageplot', 'foglio_teatro', 'foglio_service', 'foglio_musicisti'));
set lock_timeout = '5s';

insert into public.mcp_impostazioni (chiave, valore) values ('invii_scaletta', 0) on conflict (chiave) do nothing;

alter table public.stageplot_impronte drop constraint if exists stageplot_impronte_documento_check;
alter table public.stageplot_impronte add constraint stageplot_impronte_documento_check check (documento in ('stageplot', 'foglio_teatro', 'foglio_service', 'foglio_musicisti', 'scaletta'));
alter table public.stageplot_invii drop constraint if exists stageplot_invii_documento_check;
alter table public.stageplot_invii add constraint stageplot_invii_documento_check check (documento in ('stageplot', 'foglio_teatro', 'foglio_service', 'foglio_musicisti', 'scaletta'));

create or replace function public.invii_scaletta_attiva()
returns boolean language sql stable security definer set search_path = '' as $$
  select public.invii_attivo() and coalesce((select i.valore from public.mcp_impostazioni i where i.chiave = 'invii_scaletta'), 0) = 1
$$;
revoke all on function public.invii_scaletta_attiva() from public, anon, authenticated;
grant execute on function public.invii_scaletta_attiva() to service_role;

create or replace function public.invii_stato()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null then return jsonb_build_object('ok', false, 'errore', 'non_autenticato'); end if;
  if coalesce((select auth.jwt()) ? 'client_id', false) then return jsonb_build_object('ok', false, 'errore', 'solo_app'); end if;
  return jsonb_build_object('ok', true, 'attivo', public.invii_attivo(), 'fogli', public.invii_fogli_attivi(), 'scaletta', public.invii_scaletta_attiva(),
    'righe', exists (select 1 from public.stageplot_invii i where i.user_id = auth.uid()));
end $$;

-- l'elenco chiuso di una scaletta. Null = non valida.
create or replace function public.invii_scaletta_norm(p jsonb)
returns jsonb language plpgsql immutable set search_path = '' as $$
declare r record; x record; k text;
begin
  if jsonb_typeof(p) is distinct from 'object' or pg_column_size(p) > 400000 then return null; end if;
  for k in select jsonb_object_keys(p) loop
    if k not in ('v', 'da', 'f', 'righe', 'piu') then return null; end if;
  end loop;
  if (p -> 'v') is distinct from to_jsonb(3) or coalesce(p ->> 'da', '') not in ('pannello', 'scheda') or coalesce(p ->> 'f', '') not in ('foglio', 'lista') then return null; end if;
  if jsonb_typeof(p -> 'piu') is distinct from 'boolean' then return null; end if;
  if jsonb_typeof(p -> 'righe') is distinct from 'array' or jsonb_array_length(p -> 'righe') > 200 then return null; end if;
  for r in select z.v from jsonb_array_elements(p -> 'righe') z(v) loop
    if jsonb_typeof(r.v) <> 'object' or coalesce(r.v ->> 'k', '') not in ('brano', 'bis', 'riga') or coalesce(jsonb_typeof(r.v -> 'n'), '') <> 'number'
       or (r.v ->> 'n') !~ '^[0-9]{1,3}$' or coalesce(r.v ->> 'h', '') !~ '^[0-9a-f]{16}$' then return null; end if;
    for x in select z.key, z.value from jsonb_each(r.v) z loop
      if x.key not in ('k', 'n', 'h', 'c', 'x') then return null; end if;
      if x.key in ('c', 'x') and (jsonb_typeof(x.value) <> 'string' or (x.value #>> '{}') !~ '^[0-9a-f]{16}$') then return null; end if;
    end loop;
  end loop;
  return p;
end $$;
revoke all on function public.invii_scaletta_norm(jsonb) from public, anon, authenticated;
grant execute on function public.invii_scaletta_norm(jsonb) to service_role;

create or replace function public.invii_scaletta(p_id uuid, p_dati jsonb, p_quando timestamptz default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_e text := public.invii_apri(p_id); v_uid uuid := auth.uid(); v_dati jsonb; v_h text; v_u public.stageplot_impronte%rowtype;
  v_q timestamptz := case when p_quando is not null and p_quando <= now() and p_quando > now() - interval '30 days' then p_quando else now() end; v_new uuid;
begin
  if v_e is not null then return jsonb_build_object('ok', false, 'errore', v_e); end if;
  if not public.invii_scaletta_attiva() then return jsonb_build_object('ok', false, 'errore', 'scaletta_spenta'); end if;
  v_dati := public.invii_scaletta_norm(p_dati);
  if v_dati is null then return jsonb_build_object('ok', false, 'errore', 'dati_non_validi'); end if;
  v_h := encode(sha256(convert_to(v_dati::text, 'utf8')), 'hex');
  perform public.invii_pota();
  perform pg_advisory_xact_lock(hashtextextended('invii:' || p_id::text, 0));
  select * into v_u from public.stageplot_impronte m where m.project_id = p_id and m.scena = 'scaletta' order by m.esportata_il desc limit 1;
  if found and v_u.impronta = v_h and not exists (select 1 from public.stageplot_invii i where i.impronta_id = v_u.id) then
    update public.stageplot_impronte set esportata_il = v_q where id = v_u.id;
    return jsonb_build_object('ok', true, 'id', v_u.id, 'esportata_il', v_q);
  end if;
  delete from public.stageplot_impronte m where m.id in (
    select x.id from public.stageplot_impronte x where x.project_id = p_id and not exists (select 1 from public.stageplot_invii i where i.impronta_id = x.id)
     order by x.esportata_il desc offset 40);
  if (select coalesce(sum(octet_length(m.dati::text)), 0) from public.stageplot_impronte m where m.project_id = p_id) >= 15000000 then return jsonb_build_object('ok', false, 'errore', 'troppe'); end if;
  insert into public.stageplot_impronte (project_id, user_id, documento, scena, esportata_il, dati, impronta)
    values (p_id, v_uid, 'scaletta', 'scaletta', v_q, v_dati, v_h) returning id into v_new;
  return jsonb_build_object('ok', true, 'id', v_new, 'esportata_il', v_q);
end $$;
revoke all on function public.invii_scaletta(uuid, jsonb, timestamptz) from public, anon;
grant execute on function public.invii_scaletta(uuid, jsonb, timestamptz) to authenticated, service_role;
