-- 0171 — Le proposte dei collaboratori: ciò che serve alle schermate (01/01/2027). Sta tutto dietro `condivisi_proposte` (0167), che resta SPENTO.
-- Specifica: analisi/2026-12-31_RUOLI_PROPOSTE/PROGETTO.md.
--
--   1. «Va bene» su una modifica entrata da sola: il proprietario l'ha vista e non gliela si mostra più (resta nella storia e nel concerto);
--   2. l'elenco del proprietario porta anche ciò che serve alla porta per dire prima, e non dopo il tocco, che la riga nel frattempo è cambiata;
--   3. `cnd_miei` dice `proposte: true` solo a interruttore acceso per chi chiede: il sito disegna ruoli e proposte solo allora. Da spento la risposta è quella di prima;
--   4. chi è invitato legge il ruolo che vale adesso: «propone» solo se le proposte sono accese PER IL PROPRIETARIO del concerto, altrimenti «guarda». Così da spento il sito non chiede
--      niente di nuovo, e con l'interruttore a 2 l'invitato di un account di prova vede il suo ruolo anche se lui fra gli account di prova non c'è. Il proprietario legge sempre quello vero (`cnd_chi`);
--   6. le sue proposte dicono in quale scheda stanno (`sez`), per quelle la cui riga non c'è più;
--   5. «Metti un'altra ora»: la porta segna l'esito senza lasciare prima la presa, così chi ritira in quell'istante non cancella ciò che è già scritto.
--
-- ORDINE DI PUBBLICAZIONE: db push, poi la funzione `proposte`, poi il sito, e SOLO DOPO l'interruttore.
-- Ritorno completo: PRIMA si rilanciano 0167, 0168 e 0170, tutte e tre e in quest'ordine (la 0167 da sola riporterebbe `prp_mie` a prima dei pasti per persona), poi queste righe.
--   RITORNO: drop function public.prp_vista(uuid);
--   RITORNO: drop function public.prp_ruolo(uuid);
--   RITORNO: alter table public.stageplot_proposte drop column vista_il;
set lock_timeout = '5s';

alter table public.stageplot_proposte add column if not exists vista_il timestamptz;

create or replace function public.prp_vista(p_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := public.mcp_uid_app(); v_id uuid;
begin
  if v_uid is null then return jsonb_build_object('ok', false, 'errore', 'non_autenticato'); end if;
  if not public.prp_attivo_per(v_uid) then return jsonb_build_object('ok', false, 'errore', 'spento'); end if;
  update public.stageplot_proposte x set vista_il = coalesce(x.vista_il, now()) from public.stageplot_projects p
   where x.id = p_id and p.id = x.project_id and p.user_id = v_uid and p.deleted_at is null and x.stato = 'entrata' returning x.id into v_id;
  return case when v_id is null then jsonb_build_object('ok', false, 'errore', 'non_trovato') else jsonb_build_object('ok', true) end;
end $$;

-- come nella 0167, più `interno` (solo di quelle in attesa: lo usa la porta, che non lo fa uscire) e senza le entrate già viste
create or replace function public.prp_elenco(p_progetto uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_uid uuid := public.mcp_uid_app(); v_out jsonb;
begin
  if v_uid is null then return jsonb_build_object('ok', false, 'errore', 'non_autenticato'); end if;
  if not exists (select 1 from public.stageplot_projects p where p.id = p_progetto and p.user_id = v_uid and p.deleted_at is null) then return jsonb_build_object('ok', false, 'errore', 'non_trovato'); end if;
  if not public.prp_attivo_per(v_uid) then return jsonb_build_object('ok', false, 'errore', 'spento'); end if;
  select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id', m.id, 'invio', m.invio, 'stato', m.stato, 'nome', coalesce(m.base ->> 'titolo', m.base ->> 'nome', m.nome),
             'campi', to_jsonb(m.campi), 'prima', coalesce(m.base - 'omonime', m.prima), 'voluto', m.voluto, 'messaggio', m.messaggio, 'altra_ora', m.altra_ora, 'creata_il', m.creata_il, 'decisa_il', m.decisa_il,
             'chi', coalesce(m.chi ->> 'nome', m.chi ->> 'email'), 'condiviso', m.condiviso_id, 'annullabile', case when m.stato = 'entrata' then m.annulla is not null end,
             'interno', case when m.stato = 'in_attesa' then jsonb_build_object('gesto', m.gesto, 'base', m.base, 'riga_titolare', m.riga_titolare, 'giorno', m.giorno) end))
           order by (m.stato = 'in_attesa') desc, m.creata_il desc), '[]'::jsonb) into v_out
    from (select x.*, public.cnd_titolare(c.user_id) as chi from public.stageplot_proposte x join public.stageplot_condivisi c on c.id = x.condiviso_id
           where x.project_id = p_progetto and x.stato not in ('ritirata', 'chiusa') and not (x.stato = 'entrata' and x.vista_il is not null) order by (x.stato = 'in_attesa') desc, x.creata_il desc limit 200) m;
  return jsonb_build_object('ok', true, 'proposte', v_out, 'auto', (select coalesce(jsonb_agg(c.id order by c.id), '[]'::jsonb) from public.stageplot_condivisi c
    where c.project_id = p_progetto and c.auto_accetta));
end $$;

-- il ruolo che vale adesso per chi è invitato
create or replace function public.prp_ruolo(p_riga uuid)
returns text language sql stable security definer set search_path = '' as $$
  select case when x.livello = 'propone' and not public.prp_attivo_per(p.user_id) then 'guarda' else x.livello end
    from public.stageplot_condivisi x join public.stageplot_projects p on p.id = x.project_id where x.id = p_riga
$$;

-- come nella 0168, col ruolo che vale adesso
create or replace function public.cnd_dati(p_uid uuid, p_progetto uuid, p_come uuid default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_riga uuid := public.cnd_riga(p_uid, p_progetto, p_come); c record;
begin
  if v_riga is null then return jsonb_build_object('ok', false, 'errore', 'non_trovato'); end if;
  select public.prp_ruolo(x.id) as livello, x.parti, x.ancora, x.ancora_gruppo into c from public.stageplot_condivisi x where x.id = v_riga;
  return public.cnd_corpo(p_progetto, c.livello, c.parti, c.ancora, c.ancora_gruppo, public.cnd_impronta(v_riga)) || public.cnd_pasti_di(v_riga);
end $$;

create or replace function public.cnd_miei()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v jsonb := public.cnd_miei_per(public.mcp_uid_app()); k text;
begin
  foreach k in array array['inviti', 'concerti'] loop
    if v ? k then v := jsonb_set(v, array[k], (select coalesce(jsonb_agg(((z.x - 'titolo') - 'luogo') - 'pasti_solo' || case when z.x ->> 'livello' = 'propone' then jsonb_build_object('livello', public.prp_ruolo(coalesce(z.x ->> 'invito', z.x ->> 'id')::uuid)) else '{}'::jsonb end order by z.o), '[]'::jsonb) from jsonb_array_elements(v -> k) with ordinality z(x, o))); end if;
  end loop;
  return v || case when public.cnd_pasti_attivo_per(public.mcp_uid_app()) then '{"pasti": true}'::jsonb else '{}'::jsonb end
           || case when public.prp_attivo_per(public.mcp_uid_app()) then '{"proposte": true}'::jsonb else '{}'::jsonb end;
end $$;

-- come nella 0167: anche «altra_ora» si segna mentre è presa, e vale pure se intanto è stata ritirata (il testo è già scritto)
create or replace function public.prp_segna(p_id uuid, p_stato text, p_altra_ora text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := public.mcp_uid_app(); v_prog uuid; r record;
begin
  if v_uid is null then return jsonb_build_object('ok', false, 'errore', 'non_autenticato'); end if;
  if p_stato is null or p_stato not in ('in_attesa', 'accettata', 'rifiutata', 'altra_ora')
     or p_stato = 'altra_ora' and coalesce(p_altra_ora !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$', true) then return jsonb_build_object('ok', false, 'errore', 'dati_non_validi'); end if;
  select x.project_id into v_prog from public.stageplot_proposte x join public.stageplot_projects p on p.id = x.project_id where x.id = p_id and p.user_id = v_uid and p.deleted_at is null;
  if v_prog is null then return jsonb_build_object('ok', false, 'errore', 'non_trovato'); end if;
  if not public.prp_attivo_per(v_uid) then return jsonb_build_object('ok', false, 'errore', 'spento'); end if;
  perform pg_advisory_xact_lock(hashtextextended('prp:' || v_prog::text, 0));   -- due accettazioni gemelle insieme non si aspettano a vicenda
  select x.stato, x.presa_il into r from public.stageplot_proposte x where x.id = p_id for update;
  if p_stato = 'in_attesa' then
    update public.stageplot_proposte x set presa_il = null where x.id = p_id;
    return jsonb_build_object('ok', true);
  end if;
  if p_stato in ('accettata', 'altra_ora') then
    if not (r.stato = 'in_attesa' or r.stato in ('ritirata', 'chiusa') and r.presa_il is not null) then return jsonb_build_object('ok', false, 'errore', 'gia_decisa'); end if;
  elsif r.stato <> 'in_attesa' then return jsonb_build_object('ok', false, 'errore', 'gia_decisa');
  elsif r.presa_il > now() - interval '30 seconds' then return jsonb_build_object('ok', false, 'errore', 'in_corso');
  end if;
  update public.stageplot_proposte x set stato = p_stato, motivo = null, presa_il = null, altra_ora = case when p_stato = 'altra_ora' then p_altra_ora end, decisa_il = now() where x.id = p_id;
  if p_stato = 'accettata' then perform public.prp_chiudi_gemelle(p_id); end if;
  return jsonb_build_object('ok', true);
end $$;

-- come nella 0168, più `sez`: se la riga non c'è più la pagina deve sapere in quale scheda dirlo
create or replace function public.prp_mie(p_uid uuid, p_progetto uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_err text := public.prp_errore(p_uid, p_progetto); v_out jsonb;
begin
  if v_err is not null then return jsonb_build_object('ok', false, 'errore', v_err); end if;
  select coalesce(jsonb_agg(case when m.parti <@ m.ora_vede and (not m.solo or m.ristretti is null or m.creata_il > m.ristretti)
             then jsonb_strip_nulls(jsonb_build_object('id', m.id, 'stato', m.stato, 'creata_il', m.creata_il, 'decisa_il', m.decisa_il, 'nome', m.nome, 'sez', case when m.gesto ->> 'pasto' = 'true' then 'pasti' else 'orari' end, 'campi', to_jsonb(m.campi), 'voluto', m.voluto,
               'prima', (select coalesce(jsonb_object_agg(k.k, m.prima -> k.k), '{}'::jsonb) from unnest(m.campi) k(k) where m.prima ? k.k), 'messaggio', m.messaggio, 'altra_ora', m.altra_ora))
             else jsonb_strip_nulls(jsonb_build_object('id', m.id, 'stato', m.stato, 'creata_il', m.creata_il, 'decisa_il', m.decisa_il)) end order by m.creata_il desc), '[]'::jsonb) into v_out
    from (select x.*, c.parti as ora_vede, c.pasti_ristretti_il as ristretti, c.pasti_solo as solo from public.stageplot_proposte x join public.stageplot_condivisi c on c.id = x.condiviso_id
           where c.id = public.cnd_riga(p_uid, p_progetto, null) order by x.creata_il desc limit 100) m;
  return jsonb_build_object('ok', true, 'proposte', v_out);
end $$;

-- le funzioni ridefinite tengono i loro permessi
revoke all on function public.prp_ruolo(uuid) from public, anon, authenticated, service_role;
revoke all on function public.prp_vista(uuid) from public, anon, authenticated, service_role;
grant execute on function public.prp_vista(uuid) to authenticated;
