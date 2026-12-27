-- 0150 · MODIFICA DEL PALCO, lotto D: «lo strumento che modifica è visibile a questa connessione?»
-- Serve al server MCP per decidere che cosa mostrare: con `palco_scrittura` = 2 lo strumento `modifica_palco` compare solo all'account in prova con il permesso «Modifica il palco»,
-- e con 0 l'elenco degli strumenti e le risposte restano quelli di sempre. Con `p_id` dà anche il nome del secondo musicista di ogni postazione doppia (`label2`), che `mcp_leggi` non restituisce.
--
-- * Sola lettura, `security definer`, `search_path` vuoto. NON conta nella frequenza e non aggiorna `usata_il`: si chiama a ogni elenco degli strumenti.
-- * A interruttore chiuso risponde subito, senza guardare la chiave. Una chiave non valida, revocata, scaduta o bloccata riceve la stessa risposta di una senza permesso.
-- * Idempotente. Niente tabelle, niente dati cambiati. Ritorno indietro: `drop function` delle tre funzioni (il server, senza la porta, tratta tutto come spento).

create or replace function public.mcp_palco_stato_per(p_uid uuid, p_puo boolean, p_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_aperta boolean; v_visibile boolean; v_data jsonb; v_secondi jsonb;
begin
  v_aperta := p_uid is not null and public.palco_scrittura_attiva_per(p_uid);
  v_visibile := v_aperta and coalesce(p_puo, false) and public.palco_storico_attivo();
  if not v_visibile or p_id is null then return jsonb_build_object('ok', true, 'aperta', v_aperta, 'visibile', v_visibile); end if;
  select p.data into v_data from public.stageplot_projects p where p.id = p_id and p.user_id = p_uid and p.deleted_at is null;
  if coalesce(jsonb_typeof(v_data -> 'variants'), '') = 'array' then
    select jsonb_object_agg(s.sid, s.nomi) into v_secondi from (
      select left(v.val ->> 'id', 80) as sid, jsonb_object_agg(left(i.val ->> 'id', 80), public.palco_pulisci(i.val ->> 'label2', 80)) as nomi
        from (select z.val from jsonb_array_elements(v_data -> 'variants') with ordinality z(val, o) where jsonb_typeof(z.val) = 'object' and z.val ->> 'id' is not null order by z.o limit 20) v,
             lateral jsonb_array_elements(case when jsonb_typeof(v.val #> '{state,items}') = 'array' then v.val #> '{state,items}' else '[]'::jsonb end) i(val)
       where jsonb_typeof(i.val) = 'object' and i.val ->> 'id' is not null and i.val -> 'doppia' = 'true'::jsonb and jsonb_typeof(i.val -> 'label2') = 'string'
         and coalesce(public.palco_pulisci(i.val ->> 'label2', 80), '') <> ''
       group by v.val ->> 'id') s;
  end if;
  return jsonb_build_object('ok', true, 'aperta', v_aperta, 'visibile', v_visibile, 'secondi', coalesce(v_secondi, '{}'::jsonb));
end $$;

create or replace function public.mcp_palco_stato(p_chiave text, p_id uuid default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_uid uuid;
begin
  if coalesce((select i.valore from public.mcp_impostazioni i where i.chiave = 'palco_scrittura'), 0) not in (1, 2)
     or p_chiave is null or char_length(p_chiave) < 20 or char_length(p_chiave) > 200 or left(p_chiave, 4) <> 'spk_' then
    return jsonb_build_object('ok', true, 'aperta', false, 'visibile', false);
  end if;
  -- le stesse condizioni di `mcp_chiave_apri` (0128), senza il conto delle richieste
  select c.user_id into v_uid from public.mcp_chiavi c
    where c.impronta = encode(sha256(convert_to(p_chiave, 'utf8')), 'hex') and c.revocata_il is null and (c.scade_il is null or c.scade_il > now())
      and exists (select 1 from public.mcp_abilitati a where a.user_id = c.user_id)
      and not exists (select 1 from public.mcp_bloccati b where b.user_id = c.user_id);
  if v_uid is null then return jsonb_build_object('ok', true, 'aperta', false, 'visibile', false); end if;
  return public.mcp_palco_stato_per(v_uid, public.mcp_permesso(v_uid, null, p_chiave, 'palco'), p_id);
end $$;

create or replace function public.mcp_utente_palco_stato(p_id uuid default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_uid uuid := auth.uid(); v_client text := (select auth.jwt()) ->> 'client_id'; v_sid text := (select auth.jwt()) ->> 'session_id';
begin
  -- le stesse condizioni di `mcp_utente_apri` (0112), senza il conto delle richieste
  if v_uid is null or v_client is null or v_sid is null or v_sid !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    return jsonb_build_object('ok', true, 'aperta', false, 'visibile', false);
  end if;
  if not exists (select 1 from auth.sessions s where s.id = v_sid::uuid and s.user_id = v_uid)
     or exists (select 1 from public.mcp_bloccati b where b.user_id = v_uid) then
    return jsonb_build_object('ok', true, 'aperta', false, 'visibile', false);
  end if;
  return public.mcp_palco_stato_per(v_uid, public.mcp_permesso(v_uid, v_client, null, 'palco'), p_id);
end $$;

revoke all on function public.mcp_palco_stato_per(uuid, boolean, uuid) from public, anon, authenticated;
grant execute on function public.mcp_palco_stato_per(uuid, boolean, uuid) to service_role;
revoke all on function public.mcp_palco_stato(text, uuid) from public, anon, authenticated;
grant execute on function public.mcp_palco_stato(text, uuid) to anon, authenticated, service_role;   -- con la chiave `spk_`
revoke all on function public.mcp_utente_palco_stato(uuid) from public, anon, authenticated;
grant execute on function public.mcp_utente_palco_stato(uuid) to authenticated, service_role;   -- il cancello (0104) la lascia ai soli token con client_id

do $$
declare v text[];
begin
  v := sicurezza.oauth_ammessi();
  if not ('POST /rpc/mcp_utente_palco_stato' = any (v)) then v := v || 'POST /rpc/mcp_utente_palco_stato'::text; end if;
  execute format('create or replace function sicurezza.oauth_ammessi() returns text[] language sql immutable set search_path = '''' as $q$ select %L::text[] $q$', v);
end $$;
