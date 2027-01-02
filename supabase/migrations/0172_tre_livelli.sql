-- 0172 — Tre livelli di collaborazione e invito diretto (02/01/2027). Sta tutto dietro `condivisi_proposte` (0167): a 0 le porte nuove rispondono «spento» e quelle ridefinite
-- rispondono come prima.
--
-- I livelli: 'guarda' · 'propone' (decide il titolare) · «Modifica» = 'propone' + `auto_accetta`. Solo orari e pasti.
-- Chi entra col LINK non parte mai da «Modifica»: il link vale per il primo che lo accetta. L'invito ricorda `chiede_modifica`; il titolare, visto l'indirizzo vero, conferma
-- (`cnd_livello`). Il vincolo della 0169 (`link` solo 'guarda') cambia solo per questo: un link ha `auto_accetta` SOLO con `modifica_confermata`, mai in attesa.
-- Invito DIRETTO: solo a chi ha già accettato un invito di questo titolare. La persona si sceglie con l'id di una riga già accettata, MAI con un indirizzo:
-- nessuna porta dice se un indirizzo ha un account. La riga porta `destinatario` (l'account), e per lui non serve essere in prova, come per chi entra col link.
--
-- SPEGNERE:  update public.mcp_impostazioni set valore = 0 where chiave = 'condivisi_proposte';
-- Ritorno indietro (le colonne restano: sono innocue e `prp_interruttore` le usa). Nell'ordine: PRIMA le quattro righe qui sotto, POI si rilanciano 0169_condivisi_link
-- (rimette `cnd_membro`, `cnd_chi`, `cnd_link_guarda` e il vincolo «link = guarda») e 0171_proposte_schermate (rimette `cnd_miei`, `prp_elenco` e `prp_mie`). Provato in supabase/tests/livelli.
-- Chi era stato invitato direttamente e non è in prova perde l'accesso; niente si cancella.
--   RITORNO: update public.stageplot_condivisi set auto_accetta = false, livello = 'guarda', chiede_modifica = false, modifica_confermata = false, versione = versione + 1 where link and (auto_accetta or livello <> 'guarda');
--   RITORNO: drop function public.cnd_link_crea(uuid, uuid, uuid, text[], text, text, text), public.cnd_livello(uuid, text), public.cnd_lavorato(uuid), public.cnd_diretto(uuid, uuid, text[], text), public.cnd_lavorato_di(uuid);
--   RITORNO: drop trigger prp_livelli on public.stageplot_condivisi;
--   RITORNO: drop function public.prp_livelli();
--   RITORNO: create or replace function public.cnd_invitato(p_utente uuid, p_invito uuid) returns boolean language sql stable security definer set search_path = '' as $f$ select p_utente is not null and public.cnd_attivo_per(p_utente) and exists (select 1 from public.stageplot_condivisi c join public.stageplot_projects p on p.id = c.project_id join auth.users u on u.id = p_utente where c.id = p_invito and c.stato = 'invitato' and c.scade_il > now() and u.email_confirmed_at is not null and lower(u.email) = c.email and p.deleted_at is null and public.cnd_attivo_per(p.user_id)) $f$;
set lock_timeout = '5s';

alter table public.stageplot_condivisi
  add column if not exists destinatario uuid,                                  -- senza chiave esterna: si svuota quando la riga si chiude (trigger qui sotto)
  add column if not exists chiede_modifica boolean not null default false,     -- il titolare ha scelto «Modifica» per un link: aspetta la sua conferma
  add column if not exists modifica_confermata boolean not null default false;

alter table public.stageplot_condivisi drop constraint if exists stageplot_condivisi_link_guarda;
alter table public.stageplot_condivisi add constraint stageplot_condivisi_link_guarda check (not link or not auto_accetta or (modifica_confermata and stato <> 'invitato'));

-- dopo `prp_condiviso_cambia` (l'ordine dei trigger è alfabetico)
create or replace function public.prp_livelli()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.stato not in ('invitato', 'attivo') then
    new.chiede_modifica := false; new.modifica_confermata := false; new.destinatario := null;
  elsif new.livello = 'guarda' then
    new.chiede_modifica := false; new.modifica_confermata := false; new.auto_accetta := false;
  end if;
  -- l'invito diretto lo accetta un account diverso da quello scelto (stesso indirizzo): non parte da «Modifica»
  if old.destinatario is not null and old.stato = 'invitato' and new.stato = 'attivo' and new.user_id is distinct from old.destinatario then
    new.auto_accetta := false; new.destinatario := null;
  end if;
  return new;
end $$;
drop trigger if exists prp_livelli on public.stageplot_condivisi;
create trigger prp_livelli before update on public.stageplot_condivisi for each row execute function public.prp_livelli();

-- ═══════════════════════════════════════════════ il link con un livello (la porta `condiviso-link`, chiave di servizio)
create or replace function public.cnd_link_crea(p_uid uuid, p_progetto uuid, p_id uuid, p_parti text[], p_nome text, p_impronta text, p_livello text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v jsonb;
begin
  if p_livello is null or p_livello not in ('guarda', 'propone', 'modifica') then return jsonb_build_object('ok', false, 'errore', 'dati_non_validi'); end if;
  if p_livello <> 'guarda' and not public.prp_attivo_per(p_uid) then return jsonb_build_object('ok', false, 'errore', 'condivisi_spenti'); end if;
  v := public.cnd_link_crea(p_uid, p_progetto, p_id, p_parti, p_nome, p_impronta);
  if v -> 'ok' is distinct from 'true'::jsonb or p_livello = 'guarda' then return v; end if;
  update public.stageplot_condivisi c set livello = 'propone', chiede_modifica = (p_livello = 'modifica') where c.id = p_id;
  return v;
end $$;

create or replace function public.cnd_link_guarda(p_impronta text, p_uid uuid default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare c record;
begin
  select x.project_id, x.stato, x.user_id, x.scade_il, x.parti, x.livello, p.user_id as titolare, p.deleted_at into c
    from public.stageplot_condivisi x join public.stageplot_projects p on p.id = x.project_id where x.link and x.codice_impronta = p_impronta;
  if not found or c.deleted_at is not null or c.stato in ('tolto', 'rifiutato') or not public.cnd_attivo_per(c.titolare) then return jsonb_build_object('ok', false, 'errore', 'non_valido'); end if;
  if p_uid = c.titolare then return jsonb_build_object('ok', true, 'stato', 'tuo', 'progetto', c.project_id); end if;
  if (c.stato = 'attivo' and c.user_id = p_uid)
     or (c.stato = 'invitato' and c.scade_il > now() and exists (select 1 from public.stageplot_condivisi y where y.project_id = c.project_id and y.user_id = p_uid and y.stato = 'attivo')) then
    return jsonb_build_object('ok', true, 'stato', 'dentro', 'progetto', c.project_id); end if;
  if c.stato in ('attivo', 'uscito') then return jsonb_build_object('ok', true, 'stato', 'usato'); end if;
  if c.stato = 'scaduto' or c.scade_il <= now() then return jsonb_build_object('ok', true, 'stato', 'scaduto'); end if;
  return jsonb_build_object('ok', true, 'stato', 'aperto', 'parti', to_jsonb(c.parti))
    || case when c.livello = 'propone' and public.prp_attivo_per(c.titolare) then '{"livello": "propone"}'::jsonb else '{}'::jsonb end;
end $$;

-- ═══════════════════════════════════════════════ cambiare livello dall'elenco, e la conferma «può modificare?» (il titolare, col suo token)
create or replace function public.cnd_livello(p_condiviso uuid, p_livello text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := public.mcp_uid_app(); c record; v_attesa boolean;
begin
  if v_uid is null then return jsonb_build_object('ok', false, 'errore', 'non_autenticato'); end if;
  if p_livello is null or p_livello not in ('guarda', 'propone', 'modifica') then return jsonb_build_object('ok', false, 'errore', 'dati_non_validi'); end if;
  select x.id, x.project_id, x.stato, x.link, x.scade_il into c from public.stageplot_condivisi x join public.stageplot_projects p on p.id = x.project_id
   where x.id = p_condiviso and p.user_id = v_uid and p.deleted_at is null for update of x;
  if c.id is null or not (c.stato = 'attivo' or (c.stato = 'invitato' and c.scade_il > now())) then return jsonb_build_object('ok', false, 'errore', 'non_trovato'); end if;
  if not public.prp_attivo_per(v_uid) then return jsonb_build_object('ok', false, 'errore', 'spento'); end if;
  v_attesa := p_livello = 'modifica' and c.link and c.stato = 'invitato';   -- nessuno è ancora entrato: si confermerà con l'indirizzo davanti
  update public.stageplot_condivisi x set livello = case when p_livello = 'guarda' then 'guarda' else 'propone' end,
         auto_accetta = (p_livello = 'modifica' and not v_attesa), chiede_modifica = v_attesa,
         modifica_confermata = (p_livello = 'modifica' and not v_attesa and c.link), versione = x.versione + 1
   where x.id = c.id;
  insert into public.stageplot_condivisi_eventi (condiviso_id, project_id, chi, cosa) values (c.id, c.project_id, v_uid, 'cambiato');
  return jsonb_build_object('ok', true, 'livello', p_livello, 'in_attesa', v_attesa);
end $$;

-- la 0167, con il link: «Modifica» solo a chi è già entrato, ed è la conferma
create or replace function public.prp_interruttore(p_condiviso uuid, p_acceso boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := public.mcp_uid_app(); c record;
begin
  if v_uid is null then return jsonb_build_object('ok', false, 'errore', 'non_autenticato'); end if;
  if p_acceso is null then return jsonb_build_object('ok', false, 'errore', 'dati_non_validi'); end if;
  select x.id, x.livello, x.stato, x.link into c from public.stageplot_condivisi x join public.stageplot_projects p on p.id = x.project_id
   where x.id = p_condiviso and p.user_id = v_uid and p.deleted_at is null for update of x;
  if c.id is null then return jsonb_build_object('ok', false, 'errore', 'non_trovato'); end if;
  if not public.prp_attivo_per(v_uid) then return jsonb_build_object('ok', false, 'errore', 'spento'); end if;
  if p_acceso and (c.livello <> 'propone' or c.stato not in ('invitato', 'attivo') or (c.link and c.stato <> 'attivo')) then return jsonb_build_object('ok', false, 'errore', 'non_collaboratore'); end if;
  update public.stageplot_condivisi x set auto_accetta = p_acceso, chiede_modifica = false, modifica_confermata = (p_acceso and c.link) where x.id = c.id;
  return jsonb_build_object('ok', true, 'acceso', p_acceso);
end $$;

-- ═══════════════════════════════════════════════ «Hai già lavorato con»
-- Una persona = chi ha accettato almeno un invito di questo titolare (anche col link) e non è uscito, non ha rifiutato e non ha detto «non scrivermi».
-- La sua riga più recente fra quelle decise conta: `persona` è l'id di quella riga. Solo per uso interno (nessun permesso).
create or replace function public.cnd_lavorato_di(p_uid uuid)
returns table (persona uuid, utente uuid, email text, nome text, quando timestamptz)
language sql stable security definer set search_path = '' as $$
  with mie as (
    select c.id, c.user_id, c.email, c.stato, c.etichetta, c.risposto_il, greatest(coalesce(c.risposto_il, '-infinity'), coalesce(c.chiuso_il, '-infinity')) as quando
      from public.stageplot_condivisi c join public.stageplot_projects p on p.id = c.project_id
     where p.user_id = p_uid and c.user_id is not null and c.user_id <> p_uid and c.email is not null and c.stato in ('attivo', 'tolto', 'uscito', 'rifiutato')
       -- un secondo invito a chi è già dentro lo si chiude come «rifiutato»: non è un no
       and not (c.stato = 'rifiutato' and exists (select 1 from public.stageplot_condivisi y where y.project_id = c.project_id and y.user_id = c.user_id and y.stato = 'attivo'))
  ), ultima as (select distinct on (m.user_id) m.* from mie m order by m.user_id, m.quando desc, m.id)
  select u.id, u.user_id, u.email,
         coalesce((select m.etichetta from mie m where m.user_id = u.user_id and m.etichetta is not null order by m.quando desc limit 1), public.cnd_titolare(u.user_id) ->> 'nome'), u.quando
    from ultima u
   where u.stato in ('attivo', 'tolto')
     and exists (select 1 from mie m where m.user_id = u.user_id and (m.stato = 'attivo' or (m.stato in ('tolto', 'uscito') and m.risposto_il is not null)))
     and not exists (select 1 from public.stageplot_mail_no n where n.impronta = public.cnd_impronta_mail(u.email) and (n.titolare is null or n.titolare = p_uid))
$$;

create or replace function public.cnd_lavorato(p_progetto uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_uid uuid := public.mcp_uid_app(); v_out jsonb;
begin
  if v_uid is null then return jsonb_build_object('ok', false, 'errore', 'non_autenticato'); end if;
  if not exists (select 1 from public.stageplot_projects p where p.id = p_progetto and p.user_id = v_uid and p.deleted_at is null) then return jsonb_build_object('ok', false, 'errore', 'non_trovato'); end if;
  if not public.prp_attivo_per(v_uid) then return jsonb_build_object('ok', false, 'errore', 'spento'); end if;
  select coalesce(jsonb_agg(jsonb_build_object('id', l.persona, 'nome', l.nome, 'email', l.email) order by l.quando desc, l.persona), '[]'::jsonb) into v_out
    from (select * from public.cnd_lavorato_di(v_uid) x
           where not exists (select 1 from public.stageplot_condivisi c where c.project_id = p_progetto and (c.stato = 'attivo' or (c.stato = 'invitato' and c.scade_il > now()))
                               and (c.user_id = x.utente or c.destinatario = x.utente or c.email = x.email))
           order by x.quando desc limit 30) l;
  return jsonb_build_object('ok', true, 'persone', v_out);
end $$;

create or replace function public.cnd_diretto(p_progetto uuid, p_persona uuid, p_parti text[], p_livello text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := public.mcp_uid_app(); v_parti text[] := public.cnd_parti(p_parti); x record; v_mail text; v_doc jsonb; v_a jsonb; v_i integer; v_id uuid;
begin
  if v_uid is null then return jsonb_build_object('ok', false, 'errore', 'non_autenticato'); end if;
  if not exists (select 1 from public.stageplot_projects p where p.id = p_progetto and p.user_id = v_uid and p.deleted_at is null) then return jsonb_build_object('ok', false, 'errore', 'non_trovato'); end if;
  if not public.cnd_attivo_per(v_uid) then return jsonb_build_object('ok', false, 'errore', 'condivisi_spenti'); end if;
  if not public.prp_attivo_per(v_uid) then return jsonb_build_object('ok', false, 'errore', 'spento'); end if;
  if v_parti is null or p_livello is null or p_livello not in ('guarda', 'propone', 'modifica') then return jsonb_build_object('ok', false, 'errore', 'dati_non_validi'); end if;
  perform pg_advisory_xact_lock(hashtextextended('cnd-account:' || v_uid::text, 0));
  perform pg_advisory_xact_lock(hashtextextended('cnd:' || p_progetto::text, 0));
  with s as (update public.stageplot_condivisi c set stato = 'scaduto', versione = c.versione + 1, chiuso_il = now()
              where c.project_id = p_progetto and c.stato = 'invitato' and c.scade_il <= now() returning c.id)
  insert into public.stageplot_condivisi_eventi (condiviso_id, project_id, cosa) select s.id, p_progetto, 'scaduto' from s;
  -- di una riga non mia, inventata o di chi è uscito: la stessa risposta
  select * into x from public.cnd_lavorato_di(v_uid) l where l.persona = p_persona;
  if not found then return jsonb_build_object('ok', false, 'errore', 'non_trovato'); end if;
  select lower(u.email) into v_mail from auth.users u where u.id = x.utente and u.email_confirmed_at is not null;
  if v_mail is null then return jsonb_build_object('ok', false, 'errore', 'non_trovato'); end if;
  if exists (select 1 from public.stageplot_condivisi c where c.project_id = p_progetto and c.stato in ('invitato', 'attivo') and (c.user_id = x.utente or c.destinatario = x.utente or c.email = v_mail)) then
    return jsonb_build_object('ok', false, 'errore', 'gia_invitato'); end if;
  if (select count(*) from public.stageplot_condivisi c where c.project_id = p_progetto and c.stato in ('invitato', 'attivo')) >= 20
     or (select count(*) from public.stageplot_condivisi_eventi e where e.chi = v_uid and e.cosa = 'invitato' and e.quando > now() - interval '1 day') >= 30 then
    return jsonb_build_object('ok', false, 'errore', 'troppi'); end if;
  select p.data into v_doc from public.stageplot_projects p where p.id = p_progetto;
  if jsonb_typeof(v_doc -> 'variants') = 'array' then   -- l'àncora: la versione aperta adesso, come `cnd_invita`
    select y.v, y.i into v_a, v_i from (
      select z.v, (row_number() over (order by z.o))::integer - 1 as i from jsonb_array_elements(v_doc -> 'variants') with ordinality z(v, o)
       where jsonb_typeof(z.v) = 'object' and jsonb_typeof(z.v -> 'state') = 'object' and jsonb_typeof(z.v -> 'id') = 'string') y
     order by (y.v ->> 'id' = v_doc ->> 'active') desc nulls last, y.i limit 1;
  end if;
  insert into public.stageplot_condivisi (project_id, email, etichetta, livello, parti, ancora, ancora_gruppo, destinatario, auto_accetta)
    values (p_progetto, v_mail, x.nome, case when p_livello = 'guarda' then 'guarda' else 'propone' end, v_parti, v_a ->> 'id',
            case when v_a is null then '' else public.cnd_gruppo(v_a, v_i) end, x.utente, p_livello = 'modifica') returning id into v_id;
  insert into public.stageplot_condivisi_eventi (condiviso_id, project_id, chi, cosa) values (v_id, p_progetto, v_uid, 'invitato');
  return jsonb_build_object('ok', true, 'id', v_id);
end $$;

-- ═══════════════════════════════════════════════ le funzioni di prima, con la sola aggiunta
create or replace function public.cnd_invitato(p_utente uuid, p_invito uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select p_utente is not null and exists (
    select 1 from public.stageplot_condivisi c join public.stageplot_projects p on p.id = c.project_id join auth.users u on u.id = p_utente
     where c.id = p_invito and c.stato = 'invitato' and c.scade_il > now()
       and u.email_confirmed_at is not null and lower(u.email) = c.email
       and p.deleted_at is null and public.cnd_attivo_per(p.user_id)
        -- l'invito diretto vale anche per chi non è in prova: come il link, conta che sia abilitato il titolare
        and (c.destinatario = p_utente or public.cnd_attivo_per(p_utente)))
$$;

create or replace function public.cnd_membro(p_utente uuid, p_progetto uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select p_utente is not null and exists (
    select 1 from public.stageplot_condivisi c join public.stageplot_projects p on p.id = c.project_id
     where c.project_id = p_progetto and c.user_id = p_utente and c.stato = 'attivo'
       and p.deleted_at is null and public.cnd_attivo_per(p.user_id)
        -- col link e con l'invito diretto conta che sia abilitato il titolare. Per indirizzo resta com'era: anche chi guarda
        and (c.link or c.destinatario is not null or public.cnd_attivo_per(p_utente)))
$$;

create or replace function public.cnd_chi(p_progetto uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_uid uuid := public.mcp_uid_app(); v_doc jsonb; v_out jsonb; v_prp boolean;
begin
  if v_uid is null then return jsonb_build_object('ok', false, 'errore', 'non_autenticato'); end if;
  select p.data into v_doc from public.stageplot_projects p where p.id = p_progetto and p.user_id = v_uid and p.deleted_at is null;
  if not found then return jsonb_build_object('ok', false, 'errore', 'non_trovato'); end if;
  v_prp := public.prp_attivo_per(v_uid);
  select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'email', c.email, 'nome', case when c.stato = 'attivo' then public.cnd_titolare(c.user_id) ->> 'nome' end, 'livello', c.livello, 'parti', to_jsonb(c.parti), 'versione', c.versione,
           'pasti_solo', c.pasti_solo, 'pasti_segnati', c.pasti_segnati, 'link', c.link, 'etichetta', c.etichetta,
           'stato', case when c.stato = 'invitato' and c.scade_il <= now() then 'scaduto' else c.stato end,
           'creato_il', c.creato_il, 'scade_il', c.scade_il, 'risposto_il', c.risposto_il, 'chiuso_il', c.chiuso_il,
           -- quale versione vede (§ 6). `null` = la sua alternativa non c'è più: vede «sta sistemando il palco» e il titolare lo deve sapere
           'vede', case when c.stato in ('invitato', 'attivo') then (select case when s.x is null then null else (s.x - 'stato') - 'gruppo' end from (select public.cnd_scelta(v_doc, c.ancora, c.ancora_gruppo) x) s) end)
           || case when v_prp then jsonb_build_object('diretto', c.destinatario is not null, 'auto', c.auto_accetta, 'chiede_modifica', c.chiede_modifica) else '{}'::jsonb end
           order by c.creato_il desc, c.id), '[]'::jsonb) into v_out
    from (select * from public.stageplot_condivisi y where y.project_id = p_progetto order by (y.stato in ('invitato', 'attivo')) desc, y.creato_il desc limit 200) c;
  -- `link`: il servizio sa fare gli inviti con link (col ritorno indietro le porte spariscono e questo torna falso da sé)
  return jsonb_build_object('ok', true, 'attivo', public.cnd_attivo_per(v_uid), 'link', to_regprocedure('public.cnd_link_crea(uuid,uuid,uuid,text[],text,text)') is not null, 'condivisi', v_out);
end $$;

-- chi riceve, a proposte accese per CHI INVITA: `finestra` = l'invito si mostra con le due scelte e «Accetta»; `puo: modifica` = le sue modifiche entrano subito
create or replace function public.cnd_miei()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v jsonb := public.cnd_miei_per(public.mcp_uid_app()); k text;
begin
  foreach k in array array['inviti', 'concerti'] loop
    if v ? k then v := jsonb_set(v, array[k], (select coalesce(jsonb_agg(((z.x - 'titolo') - 'luogo') - 'pasti_solo'
        || case when z.x ->> 'livello' = 'propone' then jsonb_build_object('livello', public.prp_ruolo(coalesce(z.x ->> 'invito', z.x ->> 'id')::uuid)) else '{}'::jsonb end
        || coalesce((select case when a.auto_accetta then '{"puo": "modifica"}'::jsonb else '{}'::jsonb end || case when k = 'inviti' then '{"finestra": true}'::jsonb else '{}'::jsonb end
                       from public.stageplot_condivisi a join public.stageplot_projects p on p.id = a.project_id
                      where a.id = coalesce(z.x ->> 'invito', z.x ->> 'id')::uuid and public.prp_attivo_per(p.user_id)), '{}'::jsonb)
        order by z.o), '[]'::jsonb) from jsonb_array_elements(v -> k) with ordinality z(x, o))); end if;
  end loop;
  return v || case when public.cnd_pasti_attivo_per(public.mcp_uid_app()) then '{"pasti": true}'::jsonb else '{}'::jsonb end
           || case when public.prp_attivo_per(public.mcp_uid_app()) then '{"proposte": true}'::jsonb else '{}'::jsonb end;
end $$;

-- il titolare: anche chi è entrato col link e aspetta «può modificare?» (conta nel numero sul pulsante «Condividi»)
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
    where c.project_id = p_progetto and c.auto_accetta),
    'da_confermare', (select coalesce(jsonb_agg(jsonb_build_object('condiviso', c.id, 'email', c.email, 'nome', coalesce(c.etichetta, public.cnd_titolare(c.user_id) ->> 'nome')) order by c.risposto_il, c.id), '[]'::jsonb)
                        from public.stageplot_condivisi c where c.project_id = p_progetto and c.chiede_modifica and c.stato = 'attivo'));
end $$;

-- chi collabora, sulla sua pagina: `subito` = ciò che manda entra senza conferma (il pulsante dice «Modifica», non «Proponi»)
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
  return jsonb_build_object('ok', true, 'proposte', v_out)
    || case when (select c.auto_accetta from public.stageplot_condivisi c where c.id = public.cnd_riga(p_uid, p_progetto, null)) then '{"subito": true}'::jsonb else '{}'::jsonb end;
end $$;

-- ═══════════════════════════════════════════════ permessi (le funzioni ridefinite tengono i loro)
do $r$ declare f record; begin
  for f in select p.oid::regprocedure as firma, p.proname from pg_proc p where p.pronamespace = 'public'::regnamespace
              and p.proname in ('cnd_link_crea', 'cnd_livello', 'cnd_lavorato', 'cnd_lavorato_di', 'cnd_diretto', 'prp_livelli') loop
    execute format('revoke all on function %s from public, anon, authenticated, service_role', f.firma);
    if f.proname = 'cnd_link_crea' then execute format('grant execute on function %s to service_role', f.firma); end if;
    if f.proname in ('cnd_livello', 'cnd_lavorato', 'cnd_diretto') then execute format('grant execute on function %s to authenticated', f.firma); end if;
  end loop;
end $r$;
