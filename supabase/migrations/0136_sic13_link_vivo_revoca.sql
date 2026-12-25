-- 0136 — sic_13: link vivo (difetti 6, 7 e 15 del rapporto SICUREZZA_DB del 25/12/2026). Numero PROVVISORIO: lo dà la regia al merge.
--
-- 7   `mcp_link_vivo_per` (0115): «revoca» senza scena spegneva solo il link che segue la scena attiva, i link legati a una scena restavano pubblici.
--     Ora senza scena spegne TUTTI i link attivi del progetto; con una scena, solo quello. «rigenera» resta sul solo link di quella scena.
--     La risposta aggiunge `rimasti` (link ancora attivi: dopo una revoca senza scena sono 0).
-- 6   `mcp_render_conta_vivo` (0115): il contatore globale `v` (10) era uguale alla quota per account (10), quindi un solo account lo esauriva. Ora:
--     quota per account del link vivo a parte (`render_tetto_vivo_account` = 3, contatore `x:<uid>` separato da quello dei disegni) e, per gli account
--     creati da meno di 7 giorni, un tetto comune (`render_tetto_vivo_nuovi` = 4, contatore `w`), come la B17 della 0128 per `mcp_render_conta_per`.
-- 15  i link revocati da più di 90 giorni si cancellano (a ogni crea/revoca/rigenera); indice per la potatura.
--     (La prima metà del 15, il tetto «50 progetti in 24 ore» che si azzera cancellando, sta in `mcp_crea_progetto`: non è di questo lotto.)
--
-- PARTE DALL'ULTIMA DEFINIZIONE (0115) di `mcp_link_vivo_per` e `mcp_render_conta_vivo`; check dei contatori dall'ultima (0128). Permessi rimessi identici.
-- ORDINE DI MERGE (deciso dalla regia): questa 0136 si unisce PRIMA di «MCP C2», che diventa la 0137 e riparte dalla `mcp_render_conta_vivo` di questo file
--     (quota `x:`, tetto `w`) aggiungendoci la ricevuta del conto; se C2 fosse già dentro, il blocco 2 qui andrebbe rifatto sulla sua versione.
-- RITORNO INDIETRO: rieseguire `mcp_link_vivo_per` e `mcp_render_conta_vivo` da 0115 (righe 185-212 e 235-300);
--   `delete from public.mcp_render_nuovi where chiave = 'w' or chiave like 'x:%';`, rimettere il check `^(g|r|v|n|u:[0-9a-f-]{36})$`;
--   `delete from public.mcp_impostazioni where chiave in ('render_tetto_vivo_account','render_tetto_vivo_nuovi');` `drop index if exists public.mcp_link_vivi_revocati;`
set lock_timeout = '5s';

-- ═══ 1. revoca di tutti i link del progetto + potatura dei revocati
create index if not exists mcp_link_vivi_revocati on public.mcp_link_vivi (revocato_il) where revocato_il is not null;

-- ═══ 2. quota del link vivo: per account (3) e per account nuovi (4), sotto il globale (10)
alter table public.mcp_render_nuovi drop constraint if exists mcp_render_nuovi_chiave_check;
alter table public.mcp_render_nuovi add constraint mcp_render_nuovi_chiave_check check (chiave ~ '^(g|r|v|n|w|u:[0-9a-f-]{36}|x:[0-9a-f-]{36})$');
insert into public.mcp_impostazioni (chiave, valore) values ('render_tetto_vivo_account', 3), ('render_tetto_vivo_nuovi', 4) on conflict (chiave) do nothing;

create or replace function public.mcp_render_conta_vivo(p_uid uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_giorno date := (now() at time zone 'UTC')::date;
  v_viv integer := coalesce((select valore from public.mcp_impostazioni where chiave = 'render_tetto_vivo'), 10);
  v_acc integer := coalesce((select valore from public.mcp_impostazioni where chiave = 'render_tetto_vivo_account'), 3);
  v_nuo integer := coalesce((select valore from public.mcp_impostazioni where chiave = 'render_tetto_vivo_nuovi'), 4);
  v_fuori boolean := not exists (select 1 from public.mcp_abilitati a where a.user_id = p_uid);
  v_nuovo boolean := exists (select 1 from auth.users u where u.id = p_uid and u.created_at > now() - interval '7 days');
  v_k text := 'x:' || p_uid::text;
  v_n integer;
begin
  delete from public.mcp_render_nuovi where giorno < v_giorno - 2;
  if v_fuori then
    if v_acc <= 0 then return jsonb_build_object('ok', false, 'errore', 'troppe_richieste'); end if;
    insert into public.mcp_render_nuovi as c (giorno, chiave, n) values (v_giorno, v_k, 1)
      on conflict (giorno, chiave) do update set n = c.n + 1 where c.n < v_acc returning c.n into v_n;
    if v_n is null then return jsonb_build_object('ok', false, 'errore', 'troppe_richieste'); end if;
    if v_nuovo then   -- account creato da meno di 7 giorni: tetto comune ai nuovi, che lascia il resto del globale a chi c'è già
      v_n := null;
      if v_nuo > 0 then
        insert into public.mcp_render_nuovi as c (giorno, chiave, n) values (v_giorno, 'w', 1)
          on conflict (giorno, chiave) do update set n = c.n + 1 where c.n < v_nuo returning c.n into v_n;
      end if;
      if v_n is null then
        update public.mcp_render_nuovi set n = n - 1 where giorno = v_giorno and chiave = v_k and n > 0;
        return jsonb_build_object('ok', false, 'errore', 'limite_servizio');
      end if;
    end if;
  end if;
  v_n := null;
  if v_viv > 0 then
    insert into public.mcp_render_nuovi as c (giorno, chiave, n) values (v_giorno, 'v', 1)
      on conflict (giorno, chiave) do update set n = c.n + 1 where c.n < v_viv returning c.n into v_n;
  end if;
  if v_n is null then   -- chi chiama a vuoto non brucia le proprie quote
    if v_fuori then
      update public.mcp_render_nuovi set n = n - 1 where giorno = v_giorno and chiave = v_k and n > 0;
      if v_nuovo then update public.mcp_render_nuovi set n = n - 1 where giorno = v_giorno and chiave = 'w' and n > 0; end if;
    end if;
    return jsonb_build_object('ok', false, 'errore', 'limite_servizio');
  end if;
  return jsonb_build_object('ok', true);
end $$;

-- ═══ 3. link per credenziale (crea | leggi | revoca | rigenera)
create or replace function public.mcp_link_vivo_per(p_uid uuid, p_id uuid, p_azione text, p_scena text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_data jsonb; v_sc text := null; v_l public.mcp_link_vivi%rowtype; v_n integer; v_pr integer; v_i integer; v_rev integer := 0; v_lista jsonb; v_nuovo boolean := false;
begin
  if p_azione is null or p_azione not in ('crea', 'leggi', 'revoca', 'rigenera') then return jsonb_build_object('ok', false, 'errore', 'azione_non_valida'); end if;
  select p.data into v_data from public.stageplot_projects p where p.id = p_id and p.user_id = p_uid and p.deleted_at is null;
  if not found then return jsonb_build_object('ok', false, 'errore', 'non_trovato'); end if;
  perform pg_advisory_xact_lock(hashtext('mcp_link_vivo:' || p_uid::text));   -- un'azione alla volta per account: i tetti non si superano
  if p_azione <> 'leggi' then   -- sic_13 (difetto 15): i link spenti da più di 90 giorni non servono più a nessuno
    delete from public.mcp_link_vivi where revocato_il is not null and revocato_il < now() - interval '90 days';
  end if;

  if p_azione <> 'leggi' and p_scena is not null and btrim(p_scena) <> '' then
    if p_scena ~ '^[0-9]{1,2}$' then   -- un indice si converte nell'ID (l'indice deriverebbe se le scene si riordinano)
      select z.val ->> 'id' into v_sc from jsonb_array_elements(case when jsonb_typeof(v_data -> 'variants') = 'array' then v_data -> 'variants'
                                                                     else jsonb_build_array(jsonb_build_object('id', 'V1')) end) with ordinality as z(val, o) where z.o - 1 = p_scena::integer;
      if v_sc is null then return jsonb_build_object('ok', false, 'errore', 'scena_non_trovata'); end if;
    elsif p_scena ~ '^[A-Za-z][A-Za-z0-9]{0,39}$' then v_sc := p_scena;
    else return jsonb_build_object('ok', false, 'errore', 'scena_non_valida'); end if;
    if v_sc !~ '^[A-Za-z][A-Za-z0-9]{0,39}$' then return jsonb_build_object('ok', false, 'errore', 'scena_non_valida'); end if;
    if p_azione in ('crea', 'rigenera') and public.mcp_link_vivo_scena(v_data, v_sc) is null then return jsonb_build_object('ok', false, 'errore', 'scena_non_trovata'); end if;
  end if;

  if p_azione = 'leggi' then
    select coalesce(jsonb_agg(jsonb_build_object('codice', l.codice, 'scena', l.scena, 'creato_il', l.creato_il) order by l.creato_il), '[]'::jsonb) into v_lista
      from public.mcp_link_vivi l where l.project_id = p_id and l.user_id = p_uid and l.revocato_il is null;
    return jsonb_build_object('ok', true, 'link', v_lista);
  end if;

  if p_azione = 'revoca' then
    -- sic_13 (difetto 7): senza scena si spengono TUTTI i link attivi del progetto (quello che segue la scena attiva e quelli legati a una scena);
    -- con una scena, solo quello di quella scena
    update public.mcp_link_vivi set revocato_il = now() where project_id = p_id and user_id = p_uid and revocato_il is null and (v_sc is null or scena = v_sc);
    get diagnostics v_rev = row_count;
    select count(*) into v_n from public.mcp_link_vivi where project_id = p_id and user_id = p_uid and revocato_il is null;
    return jsonb_build_object('ok', true, 'revocati', v_rev, 'rimasti', v_n);
  end if;
  if p_azione = 'rigenera' then   -- la rigenerazione resta sul solo link di quella scena (o di quello che segue la scena attiva)
    update public.mcp_link_vivi set revocato_il = now() where project_id = p_id and user_id = p_uid and revocato_il is null and coalesce(scena, '') = coalesce(v_sc, '');
    get diagnostics v_rev = row_count;
  end if;

  -- crea (o rigenera, dopo aver spento il vecchio): idempotente, un link per (progetto, scena)
  select * into v_l from public.mcp_link_vivi where project_id = p_id and revocato_il is null and coalesce(scena, '') = coalesce(v_sc, '');
  if not found then
    select count(*) filter (where project_id = p_id), count(*) into v_pr, v_n from public.mcp_link_vivi where user_id = p_uid and revocato_il is null;
    if v_pr >= 3 or v_n >= 20 then return jsonb_build_object('ok', false, 'errore', 'troppi_link'); end if;
    for v_i in 1..5 loop
      begin
        insert into public.mcp_link_vivi (user_id, project_id, scena, codice) values (p_uid, p_id, v_sc, public.mcp_link_vivo_codice()) returning * into v_l;
        v_nuovo := true; exit;
      exception when unique_violation then v_l := null;
      end;
    end loop;
    if v_l.id is null then return jsonb_build_object('ok', false, 'errore', 'non_disponibile'); end if;
  end if;
  return jsonb_build_object('ok', true, 'codice', v_l.codice, 'scena', v_l.scena, 'creato_il', v_l.creato_il, 'nuovo', v_nuovo, 'revocati', v_rev);
end $$;

revoke all on function public.mcp_render_conta_vivo(uuid) from public, anon, authenticated;
grant execute on function public.mcp_render_conta_vivo(uuid) to service_role;
revoke all on function public.mcp_link_vivo_per(uuid, uuid, text, text) from public, anon, authenticated;
grant execute on function public.mcp_link_vivo_per(uuid, uuid, text, text) to service_role;
