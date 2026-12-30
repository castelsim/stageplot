-- 0163 · Condivisione con i collaboratori, lotto 1b: quello che serve alle schermate. Solo aggiunte alla 0161, tutto dietro lo stesso interruttore `condivisi` (di serie 0 = spento).
--
--  1. `cnd_anteprima(utente, progetto, parti, invito)`: «Prova come» PRIMA dell'invito. Il titolare vede ciò che vedrebbe la persona con quelle parti, senza creare nessuna riga.
--     Solo `service_role`, dalla funzione `condiviso-leggi`; solo il titolare di quel progetto, solo a interruttore aperto per lui.
--     Con `invito` (cambiare le parti a chi c'è già) la versione è quella di quell'invito, non quella aperta adesso.
--  2. Perché anteprima e lettura vera non possano divergere, il corpo di `cnd_dati` è diventato `cnd_corpo` (nessuno può chiamarla da fuori): `cnd_dati` decide CHI, `cnd_corpo` che cosa.
--     `cnd_dati` risponde come prima, campo per campo.
--  3. `cnd_miei` dice anche le parti (l'invito le elenca prima di accettare); `cnd_chi` il nome di chi ha accettato (chi accetta lo sa: glielo dice la schermata dell'invito).
--  4. L'anteprima porta l'impronta di ciò che ha mostrato (`cnd_visto`: progetto, ultimo salvataggio, revisione della scheda, versione, parti). `cnd_invita` e `cnd_cambia` la ricevono
--     e rifiutano se intanto qualcosa è cambiato: si guarda di nuovo, anche per il secondo invitato. Senza, rispondono come prima.
--  5. `cnd_miei` non dà più titolo e luogo: chi non ha ancora accettato li leggerebbe senza il filtro della pagina. Li dà `condiviso-leggi`, da `cnd_miei_per` (solo `service_role`),
--     con la stessa regola di «Prova come».
--  6. Con l'interruttore a 2 (in prova) contano TUTTE E DUE le persone: `cnd_membro` e `cnd_invitato` chiedono che sia in `stageplot_condivisi_prova` anche chi guarda, non solo il titolare.
--     Chi non c'è non vede l'invito, non accetta e non legge, anche con il link in mano; chi viene tolto dall'elenco dopo aver accettato smette di leggere subito. `cnd_invita` rifiuta (`fuori_prova`)
--     un indirizzo che non è di un account in elenco. Con 0 e con 1 non cambia niente.
--
-- Dipende dalla 0161. Ordine: 0161, 0163, poi la funzione `condiviso-leggi`. Con la 0163 e la funzione vecchia tutto continua a funzionare, mancano l'anteprima e i titoli nell'elenco.
-- Ritorno alla sola 0161, con l'interruttore `condivisi` a 0: `cnd_miei` torna a dare titolo e luogo passati solo da `cnd_testo` (provato in supabase/tests/condivisi/banco.sh: dopo, funzioni e permessi sono identici a prima della 0163). Prima le righe qui sotto, poi rieseguire dalla 0161 `cnd_membro`, `cnd_invitato`, `cnd_dati`, `cnd_miei`,
-- `cnd_chi`, `cnd_invita`, `cnd_cambia` e il blocco dei permessi delle funzioni (§ 6): una funzione ricreata nasce aperta a tutti.
--   drop function public.cnd_anteprima(uuid, uuid, text[], uuid), public.cnd_corpo(uuid, text, text[], text, text, text), public.cnd_miei_per(uuid), public.cnd_visto(uuid, text, text[]),
--     public.cnd_invita(uuid, text, text, text[], text), public.cnd_cambia(uuid, text, text[], text);
set lock_timeout = '5s';

-- ═══════════════════════════════════════════════ 0. in prova contano tutte e due le persone
-- LA regola di appartenenza. Ogni porta passa di qui
create or replace function public.cnd_membro(p_utente uuid, p_progetto uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select p_utente is not null and public.cnd_attivo_per(p_utente) and exists (
    select 1 from public.stageplot_condivisi c join public.stageplot_projects p on p.id = c.project_id
     where c.project_id = p_progetto and c.user_id = p_utente and c.stato = 'attivo'
       and p.deleted_at is null and public.cnd_attivo_per(p.user_id))
$$;

-- la gemella per gli inviti: aperto, non scaduto, indirizzo uguale a quello dell'account E confermato. Vale anche per il solo elenco
create or replace function public.cnd_invitato(p_utente uuid, p_invito uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select p_utente is not null and public.cnd_attivo_per(p_utente) and exists (
    select 1 from public.stageplot_condivisi c join public.stageplot_projects p on p.id = c.project_id join auth.users u on u.id = p_utente
     where c.id = p_invito and c.stato = 'invitato' and c.scade_il > now()
       and u.email_confirmed_at is not null and lower(u.email) = c.email
       and p.deleted_at is null and public.cnd_attivo_per(p.user_id))
$$;

-- ═══════════════════════════════════════════════ 1. il corpo della risposta: che cosa esce. Chi può leggerlo l'ha già deciso chi la chiama
create or replace function public.cnd_corpo(p_progetto uuid, p_livello text, p_parti text[], p_ancora text, p_ancora_gruppo text, p_segno text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare c record; v_info text; v_palco boolean; v_doc jsonb; v_eventi jsonb; v_sez jsonb; v_sc jsonb; v_org jsonb; v_note boolean := false;
begin
  select p_livello as livello, p_parti as parti, p_ancora as ancora, p_ancora_gruppo as ancora_gruppo, p.user_id as titolare, p.title, p.data, p.venue_image into c
    from public.stageplot_projects p where p.id = p_progetto;
  if not found then return jsonb_build_object('ok', false, 'errore', 'non_trovato'); end if;
  v_palco := 'palco' = any(c.parti);
  select s.testo into v_info from public.stageplot_scheda_sezioni s where s.project_id = p_progetto and s.sezione = 'info';
  if jsonb_typeof(c.data -> 'variants') = 'array' then
    select jsonb_build_object('variants', coalesce(jsonb_agg(jsonb_build_object('id', z.v -> 'id', 'name', z.v -> 'name', 'state', case when v_palco then z.v -> 'state' else
               jsonb_strip_nulls(jsonb_build_object('titolo', z.v -> 'state' -> 'titolo', 'variante', z.v -> 'state' -> 'variante', 'versione', z.v -> 'state' -> 'versione')) end) order by z.o), '[]'::jsonb)),
           coalesce(jsonb_object_agg(z.v ->> 'id', public.cnd_evento(z.v -> 'state', v_info)), '{}'::jsonb)
      into v_doc, v_eventi
      from jsonb_array_elements(c.data -> 'variants') with ordinality z(v, o)
     where jsonb_typeof(z.v) = 'object' and jsonb_typeof(z.v -> 'state') = 'object' and jsonb_typeof(z.v -> 'id') = 'string';
  elsif jsonb_typeof(c.data) = 'object' then
    v_doc := case when v_palco then c.data else '{}'::jsonb end;
    v_eventi := jsonb_build_object('', public.cnd_evento(c.data, v_info));
  end if;
  select coalesce(jsonb_object_agg(s.sezione, s.testo), '{}'::jsonb) into v_sez from public.stageplot_scheda_sezioni s
   where s.project_id = p_progetto and s.sezione = any(array_remove(array[case when 'orari' = any(c.parti) then 'convocazioni' end, case when 'scaletta' = any(c.parti) then 'scaletta' end,
                                                                 case when 'pasti' = any(c.parti) then 'pasti' end, case when 'logistica' = any(c.parti) then 'logistica' end], null));
  -- la colonna «Note» della scaletta è una somma: nota per il fonico, microfoni, ora, ma anche la fonte («chi l'ha detto e quando») e il commento del titolare. Si riscrive dallo spazio
  -- senza gli ultimi due; se lo spazio non c'è, o il testo non viene da lì, `scaletta_note` resta falso e la colonna non esce
  if v_sez ? 'scaletta' then
    select z.dati into v_sc from public.stageplot_spazi z where z.project_id = p_progetto and z.spazio = 'scaletta';
    select z.dati into v_org from public.stageplot_spazi z where z.project_id = p_progetto and z.spazio = 'organico';
    if jsonb_typeof(v_sc -> 'voci') = 'array' and public.sp_tronca_md(public.sp_scaletta_md(v_sc, v_org), 'scaletta') = v_sez ->> 'scaletta' then
      v_sc := jsonb_set(v_sc, '{voci}', (select coalesce(jsonb_agg((z.v - 'fonte') - 'note' order by z.o), '[]'::jsonb) from jsonb_array_elements(v_sc -> 'voci') with ordinality z(v, o)));
      v_sez := jsonb_set(v_sez, '{scaletta}', to_jsonb(public.sp_tronca_md(public.sp_scaletta_md(v_sc, v_org), 'scaletta'))); v_note := true;
    end if;
  end if;
  return jsonb_build_object('ok', true, 'segno', p_segno, 'titolare', public.cnd_titolare(c.titolare), 'titolo', public.cnd_testo(c.title, 120), 'livello', c.livello, 'parti', to_jsonb(c.parti),
    'ancora', c.ancora, 'ancora_gruppo', c.ancora_gruppo, 'documento', v_doc, 'eventi', v_eventi, 'planimetria', case when v_palco then c.venue_image end, 'sezioni', v_sez, 'scaletta_note', v_note and 'note' = any(c.parti));
end $$;

-- ═══════════════════════════════════════════════ 2. la lettura del collaboratore (e «come», con un invito già fatto)
create or replace function public.cnd_dati(p_uid uuid, p_progetto uuid, p_come uuid default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_riga uuid := public.cnd_riga(p_uid, p_progetto, p_come); c record;
begin
  if v_riga is null then return jsonb_build_object('ok', false, 'errore', 'non_trovato'); end if;
  select x.livello, x.parti, x.ancora, x.ancora_gruppo into c from public.stageplot_condivisi x where x.id = v_riga;
  return public.cnd_corpo(p_progetto, c.livello, c.parti, c.ancora, c.ancora_gruppo, public.cnd_impronta(v_riga));
end $$;

-- ═══════════════════════════════════════════════ 3. l'anteprima del titolare, prima dell'invito
-- l'impronta di ciò che si è guardato: cambia con ogni salvataggio del progetto, ogni scrittura nella scheda o nei suoi spazi, con la versione e con le parti scelte
create or replace function public.cnd_visto(p_progetto uuid, p_ancora text, p_parti text[])
returns text language sql stable security definer set search_path = '' as $$
  select encode(sha256(convert_to(concat_ws('|', 'visto', p.id, extract(epoch from p.updated_at), coalesce(s.revisione, -1),
      coalesce((select string_agg(z.spazio || z.versione, ',' order by z.spazio) from public.stageplot_spazi z where z.project_id = p.id), ''), coalesce(p_ancora, ''), array_to_string(p_parti, ',')), 'UTF8')), 'hex')
    from public.stageplot_projects p left join public.stageplot_schede s on s.project_id = p.id where p.id = p_progetto
$$;
create or replace function public.cnd_anteprima(p_uid uuid, p_progetto uuid, p_parti text[], p_come uuid default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_parti text[] := public.cnd_parti(p_parti); v_doc jsonb; v_a jsonb; v_i integer; c record;
begin
  if p_uid is null or v_parti is null or not public.cnd_attivo_per(p_uid) then return jsonb_build_object('ok', false, 'errore', 'non_trovato'); end if;
  select p.data into v_doc from public.stageplot_projects p where p.id = p_progetto and p.user_id = p_uid and p.deleted_at is null;
  if not found then return jsonb_build_object('ok', false, 'errore', 'non_trovato'); end if;
  if p_come is not null then   -- chi è già invitato: la SUA versione, con le parti nuove
    select x.livello, x.ancora, x.ancora_gruppo into c from public.stageplot_condivisi x where x.id = public.cnd_riga(p_uid, p_progetto, p_come);
    if not found then return jsonb_build_object('ok', false, 'errore', 'non_trovato'); end if;
    return public.cnd_corpo(p_progetto, c.livello, v_parti, c.ancora, c.ancora_gruppo, 'anteprima') || jsonb_build_object('visto', public.cnd_visto(p_progetto, c.ancora, v_parti));
  end if;
  -- l'àncora che avrebbe un invito fatto adesso: stesso passo di `cnd_invita`
  if jsonb_typeof(v_doc -> 'variants') = 'array' then
    select x.v, x.i into v_a, v_i from (
      select z.v, (row_number() over (order by z.o))::integer - 1 as i from jsonb_array_elements(v_doc -> 'variants') with ordinality z(v, o)
       where jsonb_typeof(z.v) = 'object' and jsonb_typeof(z.v -> 'state') = 'object' and jsonb_typeof(z.v -> 'id') = 'string') x
     order by (x.v ->> 'id' = v_doc ->> 'active') desc nulls last, x.i limit 1;
  end if;
  return public.cnd_corpo(p_progetto, 'guarda', v_parti, v_a ->> 'id', case when v_a is null then '' else public.cnd_gruppo(v_a, v_i) end, 'anteprima') || jsonb_build_object('visto', public.cnd_visto(p_progetto, v_a ->> 'id', v_parti));
end $$;

-- ═══════════════════════════════════════════════ 3 bis. l'invito e il cambio delle parti, solo per ciò che si è guardato. Un parametro in più: via la firma della 0161, altrimenti resterebbero due funzioni
drop function if exists public.cnd_invita(uuid, text, text, text[]), public.cnd_cambia(uuid, text, text[]);
create or replace function public.cnd_invita(p_id uuid, p_email text, p_livello text, p_parti text[], p_visto text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := public.mcp_uid_app(); v_email text := lower(btrim(coalesce(p_email, ''))); v_parti text[] := public.cnd_parti(p_parti); v_doc jsonb; v_a jsonb; v_i integer; v_id uuid;
begin
  if v_uid is null then return jsonb_build_object('ok', false, 'errore', 'non_autenticato'); end if;
  if not exists (select 1 from public.stageplot_projects p where p.id = p_id and p.user_id = v_uid and p.deleted_at is null) then return jsonb_build_object('ok', false, 'errore', 'non_trovato'); end if;
  if not public.cnd_attivo_per(v_uid) then return jsonb_build_object('ok', false, 'errore', 'condivisi_spenti'); end if;
  if v_parti is null or p_livello is null or p_livello not in ('guarda', 'propone') or char_length(v_email) > 254
     or v_email !~ '^[^[:space:]@<>"(),:;\\]{1,64}@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$' then return jsonb_build_object('ok', false, 'errore', 'dati_non_validi'); end if;
  if exists (select 1 from auth.users u where u.id = v_uid and lower(u.email) = v_email) then return jsonb_build_object('ok', false, 'errore', 'sei_tu'); end if;
  -- in prova si invita solo chi è nell'elenco: l'indirizzo dev'essere di un account aperto anche lui
  if (select i.valore from public.mcp_impostazioni i where i.chiave = 'condivisi') = 2
     and not exists (select 1 from auth.users u where lower(u.email) = v_email and public.cnd_attivo_per(u.id)) then return jsonb_build_object('ok', false, 'errore', 'fuori_prova'); end if;
  -- lucchetti sempre in quest'ordine: account (tetto del giorno), poi progetto
  perform pg_advisory_xact_lock(hashtextextended('cnd-account:' || v_uid::text, 0));
  perform pg_advisory_xact_lock(hashtextextended('cnd:' || p_id::text, 0));
  with s as (update public.stageplot_condivisi c set stato = 'scaduto', versione = c.versione + 1, chiuso_il = now()
              where c.project_id = p_id and c.stato = 'invitato' and c.scade_il <= now() returning c.id)
  insert into public.stageplot_condivisi_eventi (condiviso_id, project_id, cosa) select s.id, p_id, 'scaduto' from s;
  if exists (select 1 from public.stageplot_condivisi c where c.project_id = p_id and c.email = v_email and c.stato in ('invitato', 'attivo')) then
    return jsonb_build_object('ok', false, 'errore', 'gia_invitato'); end if;
  if (select count(*) from public.stageplot_condivisi c where c.project_id = p_id and c.stato in ('invitato', 'attivo')) >= 20
     or (select count(*) from public.stageplot_condivisi_eventi e where e.chi = v_uid and e.cosa = 'invitato' and e.quando > now() - interval '1 day') >= 30 then
    return jsonb_build_object('ok', false, 'errore', 'troppi'); end if;
  -- l'àncora: la versione aperta adesso (la prima, se il documento non lo dice)
  select p.data into v_doc from public.stageplot_projects p where p.id = p_id and p.deleted_at is null;
  if not found then return jsonb_build_object('ok', false, 'errore', 'non_trovato'); end if;
  if jsonb_typeof(v_doc -> 'variants') = 'array' then
    select x.v, x.i into v_a, v_i from (
      select z.v, (row_number() over (order by z.o))::integer - 1 as i from jsonb_array_elements(v_doc -> 'variants') with ordinality z(v, o)
       where jsonb_typeof(z.v) = 'object' and jsonb_typeof(z.v -> 'state') = 'object' and jsonb_typeof(z.v -> 'id') = 'string') x
     order by (x.v ->> 'id' = v_doc ->> 'active') desc nulls last, x.i limit 1;
  end if;
  -- l'impronta dell'anteprima: se intanto è cambiato il progetto, la scheda o la versione aperta, si guarda di nuovo
  if p_visto is not null and p_visto is distinct from public.cnd_visto(p_id, v_a ->> 'id', v_parti) then return jsonb_build_object('ok', false, 'errore', 'versione_cambiata'); end if;
  insert into public.stageplot_condivisi (project_id, email, livello, parti, ancora, ancora_gruppo)
    values (p_id, v_email, p_livello, v_parti, v_a ->> 'id', case when v_a is null then '' else public.cnd_gruppo(v_a, v_i) end) returning id into v_id;
  insert into public.stageplot_condivisi_eventi (condiviso_id, project_id, chi, cosa) values (v_id, p_id, v_uid, 'invitato');
  return jsonb_build_object('ok', true, 'id', v_id);
end $$;

create or replace function public.cnd_cambia(p_id uuid, p_livello text, p_parti text[], p_visto text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := public.mcp_uid_app(); v_parti text[] := public.cnd_parti(p_parti); v_prog uuid; v_ver integer; v_anc text;
begin
  if v_uid is null then return jsonb_build_object('ok', false, 'errore', 'non_autenticato'); end if;
  select c.project_id, c.ancora into v_prog, v_anc from public.stageplot_condivisi c join public.stageplot_projects p on p.id = c.project_id
   where c.id = p_id and p.user_id = v_uid and p.deleted_at is null;
  if v_prog is null then return jsonb_build_object('ok', false, 'errore', 'non_trovato'); end if;
  if not public.cnd_attivo_per(v_uid) then return jsonb_build_object('ok', false, 'errore', 'condivisi_spenti'); end if;
  if v_parti is null or p_livello is null or p_livello not in ('guarda', 'propone') then return jsonb_build_object('ok', false, 'errore', 'dati_non_validi'); end if;
  if p_visto is not null and p_visto is distinct from public.cnd_visto(v_prog, v_anc, v_parti) then return jsonb_build_object('ok', false, 'errore', 'versione_cambiata'); end if;
  update public.stageplot_condivisi c set livello = p_livello, parti = v_parti, versione = c.versione + 1
   where c.id = p_id and (c.stato = 'attivo' or (c.stato = 'invitato' and c.scade_il > now())) returning c.versione into v_ver;
  if v_ver is null then return jsonb_build_object('ok', false, 'errore', 'non_trovato'); end if;
  insert into public.stageplot_condivisi_eventi (condiviso_id, project_id, chi, cosa) values (p_id, v_prog, v_uid, 'cambiato');
  return jsonb_build_object('ok', true, 'versione', v_ver);
end $$;

-- ═══════════════════════════════════════════════ 4. l'invito dice le parti, l'elenco dice il nome
-- inviti e concerti di una persona, con titolo e luogo ancora da filtrare: solo per `condiviso-leggi`
create or replace function public.cnd_miei_per(p_uid uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_uid uuid := p_uid; v_inviti jsonb; v_concerti jsonb;
begin
  if v_uid is null then return jsonb_build_object('ok', false, 'errore', 'non_autenticato'); end if;
  with mie as (
    select c.*, 'invito' as cosa from public.stageplot_condivisi c
     where c.stato = 'invitato' and c.email = (select lower(u.email) from auth.users u where u.id = v_uid) and public.cnd_invitato(v_uid, c.id)
    union all
    select c.*, 'concerto' from public.stageplot_condivisi c where c.stato = 'attivo' and c.user_id = v_uid and public.cnd_membro(v_uid, c.project_id)
  ), voci as (
    select m.cosa, m.creato_il, m.id, jsonb_build_object('id', case when m.cosa = 'invito' then m.id else m.project_id end, 'titolo', public.cnd_testo(p.title, 120), 'livello', m.livello, 'parti', to_jsonb(m.parti),
             'titolare', public.cnd_titolare(p.user_id))
           || case when m.cosa = 'concerto' then jsonb_build_object('invito', m.id) else '{}'::jsonb end   -- il link dell'invito resta buono per tornare al concerto
           || public.cnd_evento(public.cnd_scelta(p.data, m.ancora, m.ancora_gruppo) -> 'stato',
                                (select s.testo from public.stageplot_scheda_sezioni s where s.project_id = p.id and s.sezione = 'info')) as v
      from mie m join public.stageplot_projects p on p.id = m.project_id order by m.creato_il desc limit 200
  )
  select coalesce(jsonb_agg(x.v order by x.creato_il desc, x.id) filter (where x.cosa = 'invito'), '[]'::jsonb),
         coalesce(jsonb_agg(x.v order by x.creato_il desc, x.id) filter (where x.cosa = 'concerto'), '[]'::jsonb) into v_inviti, v_concerti from voci x;
  return jsonb_build_object('ok', true, 'attivo', public.cnd_attivo_per(v_uid), 'inviti', v_inviti, 'concerti', v_concerti);
end $$;
-- per il browser: le stesse righe senza titolo e senza luogo
create or replace function public.cnd_miei()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v jsonb := public.cnd_miei_per(public.mcp_uid_app()); k text;
begin
  foreach k in array array['inviti', 'concerti'] loop
    if v ? k then v := jsonb_set(v, array[k], (select coalesce(jsonb_agg((z.x - 'titolo') - 'luogo' order by z.o), '[]'::jsonb) from jsonb_array_elements(v -> k) with ordinality z(x, o))); end if;
  end loop;
  return v;
end $$;
create or replace function public.cnd_chi(p_progetto uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_uid uuid := public.mcp_uid_app(); v_doc jsonb; v_out jsonb;
begin
  if v_uid is null then return jsonb_build_object('ok', false, 'errore', 'non_autenticato'); end if;
  select p.data into v_doc from public.stageplot_projects p where p.id = p_progetto and p.user_id = v_uid and p.deleted_at is null;
  if not found then return jsonb_build_object('ok', false, 'errore', 'non_trovato'); end if;
  select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'email', c.email, 'nome', case when c.stato = 'attivo' then public.cnd_titolare(c.user_id) ->> 'nome' end, 'livello', c.livello, 'parti', to_jsonb(c.parti), 'versione', c.versione,
           'stato', case when c.stato = 'invitato' and c.scade_il <= now() then 'scaduto' else c.stato end,
           'creato_il', c.creato_il, 'scade_il', c.scade_il, 'risposto_il', c.risposto_il, 'chiuso_il', c.chiuso_il,
           -- quale versione vede (§ 6). `null` = la sua alternativa non c'è più: vede «sta sistemando il palco» e il titolare lo deve sapere
           'vede', case when c.stato in ('invitato', 'attivo') then (select case when s.x is null then null else (s.x - 'stato') - 'gruppo' end from (select public.cnd_scelta(v_doc, c.ancora, c.ancora_gruppo) x) s) end)
           order by c.creato_il desc, c.id), '[]'::jsonb) into v_out
    from (select * from public.stageplot_condivisi y where y.project_id = p_progetto order by (y.stato in ('invitato', 'attivo')) desc, y.creato_il desc limit 200) c;
  return jsonb_build_object('ok', true, 'attivo', public.cnd_attivo_per(v_uid), 'condivisi', v_out);
end $$;

-- ═══════════════════════════════════════════════ 5. permessi
do $p$ declare f record; begin
  for f in select p.oid::regprocedure as firma, p.proname from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('cnd_membro', 'cnd_invitato', 'cnd_corpo', 'cnd_visto', 'cnd_anteprima', 'cnd_dati', 'cnd_miei', 'cnd_miei_per', 'cnd_chi', 'cnd_invita', 'cnd_cambia') loop
    execute format('revoke all on function %s from public, anon, authenticated, service_role', f.firma);
    if f.proname in ('cnd_miei', 'cnd_chi', 'cnd_invita', 'cnd_cambia') then execute format('grant execute on function %s to authenticated', f.firma);
    elsif f.proname in ('cnd_dati', 'cnd_anteprima', 'cnd_miei_per') then execute format('grant execute on function %s to service_role', f.firma); end if;
  end loop;
end $p$;
