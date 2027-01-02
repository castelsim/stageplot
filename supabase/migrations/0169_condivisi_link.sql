-- 0169_condivisi_link.sql · 02/01/2027 · invitare un collaboratore con un link personale, senza chiedergli l'indirizzo
--
-- Che cosa aggiunge: tre colonne a `stageplot_condivisi` (`link`, `codice_impronta`, `etichetta`) e quattro porte (`cnd_link_crea`, `_copia`, `_guarda`, `_accetta`) che
-- chiama SOLO la Edge Function `condiviso-link`, con la chiave di servizio: chi è l'utente lo dice il suo token, verificato là. Del codice il database conosce solo l'impronta.
-- Un link vale 7 giorni, una persona sola (il primo account che accetta), solo «guarda». Per chi entra col link conta che sia abilitato il TITOLARE (interruttore `condivisi`).
-- Ridefinisce, partendo dall'ultima versione: `cnd_membro` (0163), `cnd_chi` (0168), `app_concerto` (0164), `cnd_pota` (0166), `cnd_account_tolto` (0161).
-- Non tocca `cnd_cambia` né `cnd_invita`: che un link resti «guarda» lo garantisce un vincolo sulla tabella.
--
-- RITORNO INDIETRO (smette di creare e accettare link; chi è già entrato resta dentro e niente si cancella; il sito non propone più «Invita»):
--   RITORNO: drop function public.cnd_link_crea(uuid, uuid, uuid, text[], text, text), public.cnd_link_copia(uuid, uuid), public.cnd_link_guarda(text, uuid), public.cnd_link_accetta(text, uuid);
-- Per togliere anche l'accesso a chi è entrato col link: update public.stageplot_condivisi set stato = 'tolto', versione = versione + 1, chiuso_il = now() where link and stato in ('invitato', 'attivo');
-- Tutta la condivisione spenta, link compresi: interruttore `condivisi` a 0.
set lock_timeout = '5s';

alter table public.stageplot_condivisi
  add column if not exists link boolean not null default false,
  add column if not exists codice_impronta text check (codice_impronta ~ '^[0-9a-f]{64}$'),
  add column if not exists etichetta text check (char_length(etichetta) between 1 and 60);
create unique index if not exists stageplot_condivisi_codice on public.stageplot_condivisi (codice_impronta) where codice_impronta is not null;
-- un link in attesa non ha ancora un indirizzo
alter table public.stageplot_condivisi drop constraint if exists stageplot_condivisi_invitato_email;
alter table public.stageplot_condivisi add constraint stageplot_condivisi_invitato_email check (stato <> 'invitato' or email is not null or link);
alter table public.stageplot_condivisi drop constraint if exists stageplot_condivisi_link_guarda;
alter table public.stageplot_condivisi add constraint stageplot_condivisi_link_guarda check (not link or livello = 'guarda');

-- ── Il titolare crea il link. Stessi tetti dell'invito per indirizzo (20 aperti per concerto, 30 al giorno) e stessa àncora.
create or replace function public.cnd_link_crea(p_uid uuid, p_progetto uuid, p_id uuid, p_parti text[], p_nome text, p_impronta text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_parti text[] := public.cnd_parti(p_parti); v_doc jsonb; v_a jsonb; v_i integer; v_scade timestamptz;
begin
  if p_uid is null then return jsonb_build_object('ok', false, 'errore', 'non_autenticato'); end if;
  if not exists (select 1 from public.stageplot_projects p where p.id = p_progetto and p.user_id = p_uid and p.deleted_at is null) then return jsonb_build_object('ok', false, 'errore', 'non_trovato'); end if;
  if not public.cnd_attivo_per(p_uid) then return jsonb_build_object('ok', false, 'errore', 'condivisi_spenti'); end if;
  if v_parti is null or p_id is null or coalesce(p_impronta, '') !~ '^[0-9a-f]{64}$' or char_length(p_nome) > 60 then return jsonb_build_object('ok', false, 'errore', 'dati_non_validi'); end if;
  perform pg_advisory_xact_lock(hashtextextended('cnd-account:' || p_uid::text, 0));
  perform pg_advisory_xact_lock(hashtextextended('cnd:' || p_progetto::text, 0));
  with s as (update public.stageplot_condivisi c set stato = 'scaduto', versione = c.versione + 1, chiuso_il = now()
              where c.project_id = p_progetto and c.stato = 'invitato' and c.scade_il <= now() returning c.id)
  insert into public.stageplot_condivisi_eventi (condiviso_id, project_id, cosa) select s.id, p_progetto, 'scaduto' from s;
  if (select count(*) from public.stageplot_condivisi c where c.project_id = p_progetto and c.stato in ('invitato', 'attivo')) >= 20
     or (select count(*) from public.stageplot_condivisi_eventi e where e.chi = p_uid and e.cosa = 'invitato' and e.quando > now() - interval '1 day') >= 30 then
    return jsonb_build_object('ok', false, 'errore', 'troppi'); end if;
  select p.data into v_doc from public.stageplot_projects p where p.id = p_progetto;
  if jsonb_typeof(v_doc -> 'variants') = 'array' then   -- l'àncora: la versione aperta adesso, come `cnd_invita`
    select x.v, x.i into v_a, v_i from (
      select z.v, (row_number() over (order by z.o))::integer - 1 as i from jsonb_array_elements(v_doc -> 'variants') with ordinality z(v, o)
       where jsonb_typeof(z.v) = 'object' and jsonb_typeof(z.v -> 'state') = 'object' and jsonb_typeof(z.v -> 'id') = 'string') x
     order by (x.v ->> 'id' = v_doc ->> 'active') desc nulls last, x.i limit 1;
  end if;
  insert into public.stageplot_condivisi (id, project_id, link, codice_impronta, etichetta, livello, parti, ancora, ancora_gruppo, scade_il)
    values (p_id, p_progetto, true, p_impronta, nullif(p_nome, ''), 'guarda', v_parti, v_a ->> 'id', case when v_a is null then '' else public.cnd_gruppo(v_a, v_i) end, now() + interval '7 days')
    returning scade_il into v_scade;
  insert into public.stageplot_condivisi_eventi (condiviso_id, project_id, chi, cosa) values (p_id, p_progetto, p_uid, 'invitato');
  return jsonb_build_object('ok', true, 'id', p_id, 'scade_il', v_scade, 'parti', to_jsonb(v_parti), 'nome', nullif(p_nome, ''));
end $$;

-- ── «Copia di nuovo»: solo finché è in attesa. Il codice lo ricalcola la funzione; qui torna l'impronta, per essere sicuri che sia quello.
create or replace function public.cnd_link_copia(p_uid uuid, p_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare c record;
begin
  select x.stato, x.scade_il, x.codice_impronta, x.parti, x.etichetta into c from public.stageplot_condivisi x join public.stageplot_projects p on p.id = x.project_id
   where x.id = p_id and x.link and p.user_id = p_uid and p.deleted_at is null;
  if not found or c.stato not in ('invitato', 'scaduto') or c.codice_impronta is null then return jsonb_build_object('ok', false, 'errore', 'non_trovato'); end if;
  if c.stato = 'scaduto' or c.scade_il <= now() then return jsonb_build_object('ok', false, 'errore', 'scaduto'); end if;
  if not public.cnd_attivo_per(p_uid) then return jsonb_build_object('ok', false, 'errore', 'condivisi_spenti'); end if;
  return jsonb_build_object('ok', true, 'impronta', c.codice_impronta, 'scade_il', c.scade_il, 'parti', to_jsonb(c.parti), 'nome', c.etichetta);
end $$;

-- ── Aprire il link, anche senza accesso. Non dice MAI quale concerto né di chi, se non a chi ci è già dentro. Un codice inventato, annullato, tolto, nel Cestino
--    o a condivisione spenta riceve la stessa risposta; «usato» e «scaduto» solo a chi ha un codice vero.
create or replace function public.cnd_link_guarda(p_impronta text, p_uid uuid default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare c record;
begin
  select x.project_id, x.stato, x.user_id, x.scade_il, x.parti, p.user_id as titolare, p.deleted_at into c
    from public.stageplot_condivisi x join public.stageplot_projects p on p.id = x.project_id where x.link and x.codice_impronta = p_impronta;
  if not found or c.deleted_at is not null or c.stato in ('tolto', 'rifiutato') or not public.cnd_attivo_per(c.titolare) then return jsonb_build_object('ok', false, 'errore', 'non_valido'); end if;
  if p_uid = c.titolare then return jsonb_build_object('ok', true, 'stato', 'tuo', 'progetto', c.project_id); end if;
  if (c.stato = 'attivo' and c.user_id = p_uid)
     or (c.stato = 'invitato' and c.scade_il > now() and exists (select 1 from public.stageplot_condivisi y where y.project_id = c.project_id and y.user_id = p_uid and y.stato = 'attivo')) then
    return jsonb_build_object('ok', true, 'stato', 'dentro', 'progetto', c.project_id); end if;
  if c.stato in ('attivo', 'uscito') then return jsonb_build_object('ok', true, 'stato', 'usato'); end if;
  if c.stato = 'scaduto' or c.scade_il <= now() then return jsonb_build_object('ok', true, 'stato', 'scaduto'); end if;
  return jsonb_build_object('ok', true, 'stato', 'aperto', 'parti', to_jsonb(c.parti));
end $$;

-- ── «Accetta»: il link si lega a questo account. Due insieme: il lucchetto del concerto ne fa passare una.
create or replace function public.cnd_link_accetta(p_impronta text, p_uid uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare c record; v_prog uuid; v_mail text; v_n integer;
begin
  if p_uid is null then return jsonb_build_object('ok', false, 'errore', 'non_autenticato'); end if;
  select x.project_id into v_prog from public.stageplot_condivisi x where x.link and x.codice_impronta = p_impronta;
  if not found then return jsonb_build_object('ok', false, 'errore', 'non_valido'); end if;
  perform pg_advisory_xact_lock(hashtextextended('cnd:' || v_prog::text, 0));
  select x.id, x.stato, x.user_id, x.scade_il, p.user_id as titolare, p.deleted_at into c
    from public.stageplot_condivisi x join public.stageplot_projects p on p.id = x.project_id where x.link and x.codice_impronta = p_impronta for update of x;
  if not found or c.deleted_at is not null or c.stato in ('tolto', 'rifiutato') or not public.cnd_attivo_per(c.titolare) then return jsonb_build_object('ok', false, 'errore', 'non_valido'); end if;
  if c.titolare = p_uid then return jsonb_build_object('ok', false, 'errore', 'tuo'); end if;
  if c.stato = 'attivo' and c.user_id = p_uid then return jsonb_build_object('ok', true, 'progetto', v_prog); end if;
  if c.stato in ('attivo', 'uscito') then return jsonb_build_object('ok', false, 'errore', 'usato'); end if;
  if c.stato = 'scaduto' or c.scade_il <= now() then return jsonb_build_object('ok', false, 'errore', 'scaduto'); end if;
  -- chi è già dentro questo concerto non consuma il link
  if exists (select 1 from public.stageplot_condivisi y where y.project_id = v_prog and y.user_id = p_uid and y.stato = 'attivo') then return jsonb_build_object('ok', true, 'progetto', v_prog); end if;
  select lower(u.email) into v_mail from auth.users u where u.id = p_uid and u.email_confirmed_at is not null;
  if v_mail is null then return jsonb_build_object('ok', false, 'errore', 'email'); end if;
  -- un invito per indirizzo aperto alla stessa persona si chiude: «Togli» su uno non deve lasciarle l'altro
  with s as (update public.stageplot_condivisi y set stato = 'scaduto', versione = y.versione + 1, chiuso_il = now()
              where y.project_id = v_prog and y.id <> c.id and y.email = v_mail and y.stato in ('invitato', 'attivo') returning y.id)
  insert into public.stageplot_condivisi_eventi (condiviso_id, project_id, cosa) select s.id, v_prog, 'scaduto' from s;
  update public.stageplot_condivisi y set stato = 'attivo', user_id = p_uid, email = v_mail, versione = y.versione + 1, risposto_il = now() where y.id = c.id and y.stato = 'invitato';
  get diagnostics v_n = row_count;
  if v_n <> 1 then return jsonb_build_object('ok', false, 'errore', 'usato'); end if;
  insert into public.stageplot_condivisi_eventi (condiviso_id, project_id, chi, cosa) values (c.id, v_prog, p_uid, 'accettato');
  return jsonb_build_object('ok', true, 'progetto', v_prog);
end $$;

-- ── chi può chiamare: le quattro porte solo la chiave di servizio. Le funzioni ridefinite tengono i permessi di prima (`create or replace` non li cambia).
do $r$ declare f record; begin
  for f in select p.oid::regprocedure as firma from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname like 'cnd\_link\_%' loop
    execute format('revoke all on function %s from public, anon, authenticated', f.firma);
    execute format('grant execute on function %s to service_role', f.firma);
  end loop;
end $r$;

-- ── le funzioni di prima, con la sola aggiunta per il link
create or replace function public.cnd_membro(p_utente uuid, p_progetto uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select p_utente is not null and exists (
    select 1 from public.stageplot_condivisi c join public.stageplot_projects p on p.id = c.project_id
     where c.project_id = p_progetto and c.user_id = p_utente and c.stato = 'attivo'
       and p.deleted_at is null and public.cnd_attivo_per(p.user_id)
        -- col link non si sa prima chi riceverà: conta che sia abilitato il titolare. Per indirizzo resta com'era: anche chi guarda
        and (c.link or public.cnd_attivo_per(p_utente)))
$$;

create or replace function public.cnd_chi(p_progetto uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_uid uuid := public.mcp_uid_app(); v_doc jsonb; v_out jsonb;
begin
  if v_uid is null then return jsonb_build_object('ok', false, 'errore', 'non_autenticato'); end if;
  select p.data into v_doc from public.stageplot_projects p where p.id = p_progetto and p.user_id = v_uid and p.deleted_at is null;
  if not found then return jsonb_build_object('ok', false, 'errore', 'non_trovato'); end if;
  select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'email', c.email, 'nome', case when c.stato = 'attivo' then public.cnd_titolare(c.user_id) ->> 'nome' end, 'livello', c.livello, 'parti', to_jsonb(c.parti), 'versione', c.versione,
           'pasti_solo', c.pasti_solo, 'pasti_segnati', c.pasti_segnati, 'link', c.link, 'etichetta', c.etichetta,
           'stato', case when c.stato = 'invitato' and c.scade_il <= now() then 'scaduto' else c.stato end,
           'creato_il', c.creato_il, 'scade_il', c.scade_il, 'risposto_il', c.risposto_il, 'chiuso_il', c.chiuso_il,
           -- quale versione vede (§ 6). `null` = la sua alternativa non c'è più: vede «sta sistemando il palco» e il titolare lo deve sapere
           'vede', case when c.stato in ('invitato', 'attivo') then (select case when s.x is null then null else (s.x - 'stato') - 'gruppo' end from (select public.cnd_scelta(v_doc, c.ancora, c.ancora_gruppo) x) s) end)
           order by c.creato_il desc, c.id), '[]'::jsonb) into v_out
    from (select * from public.stageplot_condivisi y where y.project_id = p_progetto order by (y.stato in ('invitato', 'attivo')) desc, y.creato_il desc limit 200) c;
  -- `link`: il servizio sa fare gli inviti con link (col ritorno indietro le porte spariscono e questo torna falso da sé)
  return jsonb_build_object('ok', true, 'attivo', public.cnd_attivo_per(v_uid), 'link', to_regprocedure('public.cnd_link_crea(uuid,uuid,uuid,text[],text,text)') is not null, 'condivisi', v_out);
end $$;

create or replace function public.app_concerto(p_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare c record; v_st jsonb; v_sez jsonb; v_rev integer; v_vers jsonb; v_cond jsonb := '[]'::jsonb; v_spazi boolean := public.sp_attivo(); v_sc jsonb; v_org jsonb;
begin
  select p.id, p.user_id, p.title, p.updated_at, p.data into c from public.stageplot_projects p where p.id = p_id and p.deleted_at is null;
  if not found then return null; end if;
  v_st := public.ev_stato_attivo(c.data);
  select h.revisione into v_rev from public.stageplot_schede h where h.project_id = p_id;
  if found then select coalesce(jsonb_object_agg(s.sezione, s.testo), '{}'::jsonb) into v_sez from public.stageplot_scheda_sezioni s
                 where s.project_id = p_id and s.sezione in ('info', 'convocazioni', 'pasti', 'logistica', 'note');
  else v_sez := public.sch_seed(v_st) - 'scaletta' - 'organico'; end if;
  -- gli spazi se ci sono e sono accesi, altrimenti ricavati dal testo o dal documento, senza salvarli
  if v_spazi then
    select x.dati into v_sc from public.stageplot_spazi x where x.project_id = p_id and x.spazio = 'scaletta';
    select x.dati into v_org from public.stageplot_spazi x where x.project_id = p_id and x.spazio = 'organico';
  end if;
  v_sc := coalesce(v_sc, public.sp_calcola(p_id, 'scaletta')); v_org := coalesce(v_org, public.sp_calcola(p_id, 'organico'));
  if jsonb_typeof(c.data -> 'variants') = 'array' then
    select coalesce(jsonb_agg(jsonb_build_object('id', z.v ->> 'id', 'nome', left(coalesce(z.v ->> 'name', ''), 120), 'attiva', z.v ->> 'id' is not distinct from a.id,
                                                 'w', z.v -> 'state' -> 'stage' -> 'w', 'd', z.v -> 'state' -> 'stage' -> 'd') order by z.o), '[]'::jsonb) into v_vers
      from jsonb_array_elements(c.data -> 'variants') with ordinality z(v, o)
     cross join (select coalesce((select y ->> 'id' from jsonb_array_elements(c.data -> 'variants') y where y ->> 'id' = c.data ->> 'active' limit 1), c.data -> 'variants' -> 0 ->> 'id') as id) a
     where jsonb_typeof(z.v) = 'object' and jsonb_typeof(z.v -> 'state') = 'object' and jsonb_typeof(z.v -> 'id') = 'string';
  else v_vers := jsonb_build_array(jsonb_build_object('id', '', 'nome', '', 'attiva', true, 'w', v_st -> 'stage' -> 'w', 'd', v_st -> 'stage' -> 'd')); end if;
  if public.cnd_attivo_per(c.user_id) then
    select coalesce(jsonb_agg(jsonb_build_object('id', y.id, 'email', y.email, 'nome', case when y.stato = 'attivo' then coalesce(y.etichetta, public.cnd_titolare(y.user_id) ->> 'nome') end, 'livello', y.livello, 'parti', to_jsonb(y.parti), 'stato', y.stato) order by y.creato_il, y.id), '[]'::jsonb)
      into v_cond from public.stageplot_condivisi y where y.project_id = p_id and (y.stato = 'attivo' or y.stato = 'invitato' and y.scade_il > now() and not y.link);   -- un link in attesa non ha ancora nessuno
  end if;
  return jsonb_build_object('id', c.id, 'titolo', c.title, 'modificato', c.updated_at, 'revisione', coalesce(v_rev, 0), 'evento', public.ev_evento(c.data, v_sez ->> 'info'),
    'luogo', coalesce(nullif(public.sch_t(v_st -> 'luogo', 120), ''), (regexp_match(v_sez ->> 'info', '^[ \t]*Luogo[ \t]*:[ \t]*(.+?)[ \t]*$', 'ni'))[1]),
    'ev_date', v_st -> 'evDate', 'ev_time', v_st -> 'evTime', 'sezioni', v_sez, 'scaletta', v_sc -> 'voci', 'organico', v_org -> 'persone', 'versioni', v_vers,
    'elementi', (select coalesce(jsonb_agg(e.v - array['cust', 'img', 'foto'] order by e.o), '[]'::jsonb) from jsonb_array_elements(case when jsonb_typeof(v_st -> 'items') = 'array' then v_st -> 'items' else '[]'::jsonb end) with ordinality e(v, o) where jsonb_typeof(e.v) = 'object'),
    'collaboratori', v_cond);
end $$;

create or replace function public.cnd_pota()
returns integer language plpgsql security definer set search_path = '' as $$
declare a integer; b integer;
begin
  with s as (update public.stageplot_condivisi c set stato = 'scaduto', versione = c.versione + 1, chiuso_il = now()
              where c.stato = 'invitato' and c.scade_il <= now() returning c.id, c.project_id)
  insert into public.stageplot_condivisi_eventi (condiviso_id, project_id, cosa) select s.id, s.project_id, 'scaduto' from s;
  get diagnostics a = row_count;
  update public.stageplot_condivisi c set email = null, user_id = null, etichetta = null, codice_impronta = null
   where c.stato in ('rifiutato', 'tolto', 'uscito', 'scaduto') and c.chiuso_il < now() - interval '30 days' and (c.email is not null or c.user_id is not null or c.etichetta is not null or c.codice_impronta is not null);
  get diagnostics b = row_count;
  delete from public.stageplot_mail_inviate i where i.creata_il < now() - interval '30 days';
  return a + b;
end $$;

create or replace function public.cnd_account_tolto()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if old.user_id is not null and new.user_id is null then
    new.email := null; new.etichetta := null; new.codice_impronta := null;
    if new.stato in ('invitato', 'attivo') then
      new.stato := 'uscito'; new.versione := old.versione + 1; new.chiuso_il := now();
      insert into public.stageplot_condivisi_eventi (condiviso_id, project_id, cosa) values (old.id, old.project_id, 'account_tolto');
    end if;
  end if;
  return new;
end $$;
