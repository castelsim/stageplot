-- 0167 — Proposte dei collaboratori su orari e pasti, SPENTE (31/12/2026). Specifica: analisi/2026-12-31_RUOLI_PROPOSTE/PROGETTO.md.
--
-- Chi è «Collaboratore» (livello 'propone') propone di cambiare l'ora di una riga o persone/chi se ne occupa/ora di un pasto. Vale quando il proprietario accetta.
-- Il testo della scheda non cambia finché non succede. Le regole di accesso delle tabelle esistenti non si toccano: la tabella nuova non è leggibile da nessuno, ci
-- arrivano solo le funzioni. Porta unica: Edge Function `proposte`.
--   · il collaboratore passa da funzioni per il solo `service_role` (la porta ha già verificato il token e rifiutato le app esterne);
--   · il proprietario chiama col PROPRIO token (`mcp_uid_app()`, che rifiuta i token delle app esterne) e scrive con `spazio_modifica`, come dal sito e dall'app.
-- Un punto solo scrive per conto del proprietario: `prp_applica`, quando il proprietario ha acceso «Accetta da sole le sue modifiche» su quel collaboratore.
--
-- ACCENSIONE IN PROVA:  update public.mcp_impostazioni set valore = 2 where chiave = 'condivisi_proposte';   (valgono gli stessi account di `stageplot_condivisi_prova`)
-- SPEGNERE (niente più proposte; quelle in attesa restano):  update public.mcp_impostazioni set valore = 0 where chiave = 'condivisi_proposte';
-- Ritorno completo (perde le proposte, non la scheda): togliere la funzione `proposte`, poi (provato in supabase/tests/proposte/banco.sh):
--   RITORNO: drop trigger if exists prp_condiviso_cambia on public.stageplot_condivisi;
--   RITORNO: drop function public.prp_attivo_per(uuid), public.prp_errore(uuid, uuid), public.prp_condiviso_cambia(), public.prp_chiudi_gemelle(uuid), public.prp_contesto(uuid, uuid), public.prp_registra(uuid, uuid, uuid, text, jsonb), public.prp_scheda(uuid, uuid), public.prp_applica(uuid, uuid, jsonb, integer, jsonb), public.prp_mie(uuid, uuid), public.prp_ritira(uuid, uuid), public.prp_elenco(uuid), public.prp_prendi(uuid), public.prp_segna(uuid, text, text), public.prp_annulla(uuid), public.prp_interruttore(uuid, boolean);
--   RITORNO: drop table public.stageplot_proposte;
--   RITORNO: alter table public.stageplot_condivisi drop column auto_accetta;
--   RITORNO: delete from public.mcp_impostazioni where chiave = 'condivisi_proposte';
set lock_timeout = '5s';

-- ═══════════════════════════════════════════════ 1. tabella e interruttori
alter table public.stageplot_condivisi add column if not exists auto_accetta boolean not null default false;

create table if not exists public.stageplot_proposte (
  id uuid primary key default gen_random_uuid(),
  invio uuid not null,
  project_id uuid not null references public.stageplot_projects(id) on delete cascade,
  condiviso_id uuid not null references public.stageplot_condivisi(id) on delete cascade,
  -- ciò che ha chiesto il collaboratore, nelle SUE parole (la sua vista filtrata)
  gesto jsonb not null,
  campi text[] not null check (campi <@ array['ora', 'persone', 'fornitore']::text[] and cardinality(campi) between 1 and 3),
  parti text[] not null check (parti <@ array['orari', 'pasti']::text[] and cardinality(parti) between 1 and 2),
  nome text check (char_length(nome) <= 300),
  prima jsonb not null,
  voluto jsonb not null,
  messaggio text check (char_length(messaggio) <= 300),
  -- la stessa riga vista dal proprietario: non torna mai al collaboratore
  riga_titolare text,
  base jsonb,
  giorno date,
  stato text not null default 'in_attesa' check (stato in ('in_attesa', 'accettata', 'rifiutata', 'altra_ora', 'ritirata', 'chiusa', 'entrata', 'annullata')),
  motivo text check (char_length(motivo) <= 40),
  altra_ora text check (altra_ora ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  annulla jsonb,
  creata_il timestamptz not null default clock_timestamp(),
  decisa_il timestamptz,
  presa_il timestamptz
);
create index if not exists stageplot_proposte_progetto on public.stageplot_proposte (project_id, stato);
create index if not exists stageplot_proposte_condiviso on public.stageplot_proposte (condiviso_id, creata_il desc);
alter table public.stageplot_proposte enable row level security;
revoke all on table public.stageplot_proposte from public, anon, authenticated, service_role;
drop policy if exists o3_oauth_nega on public.stageplot_proposte;
create policy o3_oauth_nega on public.stageplot_proposte as restrictive for all to authenticated
  using (not coalesce((select auth.jwt()) ? 'client_id', false)) with check (not coalesce((select auth.jwt()) ? 'client_id', false));

insert into public.mcp_impostazioni (chiave, valore) values ('condivisi_proposte', 0) on conflict (chiave) do nothing;

-- 0 spento (di serie), 2 solo gli account in prova della condivisione, 1 tutti. Sempre dentro l'interruttore della condivisione
create or replace function public.prp_attivo_per(p_titolare uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select public.cnd_attivo_per(p_titolare) and case coalesce((select i.valore from public.mcp_impostazioni i where i.chiave = 'condivisi_proposte'), 0)
           when 1 then true
           when 2 then exists (select 1 from public.stageplot_condivisi_prova a where a.user_id = p_titolare)
           else false end
$$;

-- per il collaboratore: prima l'appartenenza (chi è fuori riceve sempre la stessa risposta), poi l'interruttore
create or replace function public.prp_errore(p_uid uuid, p_progetto uuid)
returns text language sql stable security definer set search_path = '' as $$
  select case when public.cnd_riga(p_uid, p_progetto, null) is null then 'non_trovato'
              when not public.prp_attivo_per((select p.user_id from public.stageplot_projects p where p.id = p_progetto)) then 'spento' end
$$;

-- ═══════════════════════════════════════════════ 2. che cosa si chiude quando cambia l'invito
create or replace function public.prp_condiviso_cambia()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_motivo text;
begin
  if new.stato not in ('invitato', 'attivo') and old.stato in ('invitato', 'attivo') then v_motivo := new.stato;
  elsif new.livello = 'guarda' and old.livello <> 'guarda' then v_motivo := 'ruolo';
  end if;
  if v_motivo is not null or new.livello = 'guarda' then new.auto_accetta := false; end if;
  if v_motivo is not null then
    update public.stageplot_proposte x set stato = 'chiusa', motivo = v_motivo, decisa_il = now() where x.condiviso_id = old.id and x.stato = 'in_attesa';
  elsif new.parti is distinct from old.parti then
    update public.stageplot_proposte x set stato = 'chiusa', motivo = 'parte', decisa_il = now() where x.condiviso_id = old.id and x.stato = 'in_attesa' and not x.parti <@ new.parti;
  end if;
  if old.user_id is not null and new.user_id is null then   -- account cancellato: ciò che aveva scritto si svuota
    update public.stageplot_proposte x set messaggio = null where x.condiviso_id = old.id;
  end if;
  return new;
end $$;
drop trigger if exists prp_condiviso_cambia on public.stageplot_condivisi;
-- senza elenco di colonne: `cnd_account_tolto`, che scatta prima, cambia `stato` senza nominarlo nella SET
create trigger prp_condiviso_cambia before update on public.stageplot_condivisi for each row execute function public.prp_condiviso_cambia();

-- accettata una, le altre in attesa sulla stessa riga e sugli stessi campi si chiudono; chi chiedeva la stessa cosa è accettato anche lui
create or replace function public.prp_chiudi_gemelle(p_id uuid)
returns void language sql security definer set search_path = '' as $$
  update public.stageplot_proposte x
     set stato = case when x.voluto = v.voluto then 'accettata' else 'chiusa' end, motivo = case when x.voluto = v.voluto then null else 'altra_accettata' end, decisa_il = now()
    from public.stageplot_proposte v
   where v.id = p_id and x.id <> v.id and x.project_id = v.project_id and x.riga_titolare = v.riga_titolare and x.campi && v.campi and x.stato = 'in_attesa'
$$;

-- ═══════════════════════════════════════════════ 3. porte del collaboratore (SOLO service_role)
create or replace function public.prp_contesto(p_uid uuid, p_progetto uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_err text := public.prp_errore(p_uid, p_progetto); v_riga uuid; c record;
begin
  if v_err is not null then return jsonb_build_object('ok', false, 'errore', v_err); end if;
  v_riga := public.cnd_riga(p_uid, p_progetto, null);
  select x.livello into c from public.stageplot_condivisi x where x.id = v_riga;
  if c.livello <> 'propone' then return jsonb_build_object('ok', false, 'errore', 'solo_lettura'); end if;
  return jsonb_build_object('ok', true, 'dati', public.cnd_dati(p_uid, p_progetto, null),
    'titolare', (select coalesce(jsonb_object_agg(s.sezione, s.testo), '{}'::jsonb) from public.stageplot_scheda_sezioni s where s.project_id = p_progetto and s.sezione in ('convocazioni', 'pasti')));
end $$;

create or replace function public.prp_registra(p_uid uuid, p_progetto uuid, p_invio uuid, p_messaggio text, p_voci jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_err text := public.prp_errore(p_uid, p_progetto); c record; v jsonb; v_parti text[]; v_campi text[]; v_id uuid; v_out jsonb := '[]'::jsonb;
begin
  if v_err is not null then return jsonb_build_object('ok', false, 'errore', v_err); end if;
  if jsonb_typeof(p_voci) is distinct from 'array' or jsonb_array_length(p_voci) > 20 then return jsonb_build_object('ok', false, 'errore', 'dati_non_validi'); end if;
  -- lucchetto sull'invito: chi lo toglie o ne cambia il ruolo aspetta, e il suo trigger chiude anche ciò che si scrive qui
  select x.id, x.livello, x.parti, x.stato, x.auto_accetta into c from public.stageplot_condivisi x where x.id = public.cnd_riga(p_uid, p_progetto, null) for update;
  if c.id is null or c.stato <> 'attivo' then return jsonb_build_object('ok', false, 'errore', 'non_trovato'); end if;
  if c.livello <> 'propone' then return jsonb_build_object('ok', false, 'errore', 'solo_lettura'); end if;
  for v in select z.val from jsonb_array_elements(p_voci) with ordinality z(val, o) order by z.o loop
    v_parti := array(select jsonb_array_elements_text(v -> 'parti')); v_campi := array(select jsonb_array_elements_text(v -> 'campi'));
    if not v_parti <@ c.parti then v_out := v_out || jsonb_build_object('esito', 'riga_sparita'); continue; end if;
    update public.stageplot_proposte x set stato = 'ritirata', motivo = 'sostituita', decisa_il = now()
     where x.condiviso_id = c.id and x.stato = 'in_attesa' and x.riga_titolare = v ->> 'riga_titolare' and x.campi && v_campi;
    if (select count(*) from public.stageplot_proposte x where x.condiviso_id = c.id and x.stato = 'in_attesa') >= 30
       or (select count(*) from public.stageplot_proposte x where x.condiviso_id = c.id and x.creata_il > now() - interval '1 day') >= 200 then
      v_out := v_out || jsonb_build_object('esito', 'troppe'); continue;
    end if;
    insert into public.stageplot_proposte (invio, project_id, condiviso_id, gesto, campi, parti, nome, prima, voluto, messaggio, riga_titolare, base, giorno)
      values (p_invio, p_progetto, c.id, v -> 'gesto', v_campi, v_parti, left(v ->> 'nome', 300), v -> 'prima', v -> 'voluto', nullif(p_messaggio, ''), v ->> 'riga_titolare', v -> 'base', (v ->> 'giorno')::date)
      returning id into v_id;
    v_out := v_out || jsonb_build_object('esito', 'mandata', 'id', v_id);
  end loop;
  return jsonb_build_object('ok', true, 'auto', c.auto_accetta, 'voci', v_out);
end $$;

-- ── «Accetta da sole»: la lettura e la scrittura per conto del proprietario. Valgono solo per una proposta in attesa del collaboratore che chiama, con l'interruttore acceso
create or replace function public.prp_scheda(p_uid uuid, p_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare r record; v_sub text := current_setting('request.jwt.claim.sub', true); v_claims text := current_setting('request.jwt.claims', true); v_orari jsonb;
begin
  select x.project_id, x.riga_titolare, x.gesto, x.giorno, x.base, p.user_id as titolare into r
    from public.stageplot_proposte x join public.stageplot_condivisi c on c.id = x.condiviso_id join public.stageplot_projects p on p.id = x.project_id
   where x.id = p_id and x.stato = 'in_attesa' and x.presa_il is null and c.auto_accetta and c.livello = 'propone' and c.user_id = p_uid
     and c.id = public.cnd_riga(p_uid, x.project_id, null) and public.prp_attivo_per(p.user_id);
  if r.project_id is null then return jsonb_build_object('ok', false, 'errore', 'non_trovato'); end if;
  -- chi è il proprietario, solo per questa chiamata: l'interruttore degli orari in prova guarda il SUO account
  perform set_config('request.jwt.claim.sub', r.titolare::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', r.titolare, 'role', 'authenticated')::text, true);
  v_orari := public.sp_orari_leggi_per(r.titolare, r.project_id, true);
  perform set_config('request.jwt.claim.sub', coalesce(v_sub, ''), true);
  perform set_config('request.jwt.claims', coalesce(v_claims, ''), true);
  return jsonb_build_object('ok', true, 'concerto', r.project_id, 'riga_titolare', r.riga_titolare, 'gesto', r.gesto, 'giorno', r.giorno, 'base', r.base, 'orari', v_orari,
    'sezioni', (select coalesce(jsonb_agg(jsonb_build_object('sezione', s.sezione, 'testo', s.testo, 'versione', s.versione)), '[]'::jsonb) from public.stageplot_scheda_sezioni s
                 where s.project_id = r.project_id and s.sezione in ('convocazioni', 'pasti')));
end $$;

create or replace function public.prp_applica(p_uid uuid, p_id uuid, p_operazioni jsonb, p_versione integer, p_annulla jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare r record; v_sub text := current_setting('request.jwt.claim.sub', true); v_claims text := current_setting('request.jwt.claims', true); v jsonb; v_foto jsonb;
begin
  -- lucchetti: l'invito (spegnere l'interruttore aspetta qui) e la proposta
  select x.project_id, p.user_id as titolare into r
    from public.stageplot_proposte x join public.stageplot_condivisi c on c.id = x.condiviso_id join public.stageplot_projects p on p.id = x.project_id
   where x.id = p_id and x.stato = 'in_attesa' and x.presa_il is null and c.auto_accetta and c.livello = 'propone' and c.stato = 'attivo' and c.user_id = p_uid
     and c.id = public.cnd_riga(p_uid, x.project_id, null) and public.prp_attivo_per(p.user_id)
     for update of c, x;
  if r.project_id is null then return jsonb_build_object('ok', false, 'errore', 'non_trovato'); end if;
  -- anche con la chiave di servizio, di qui si CAMBIA e basta: poche righe, mai aggiunte, tolte o rinominate
  if jsonb_typeof(p_operazioni) is distinct from 'array' or jsonb_array_length(p_operazioni) not between 1 and 4
     or jsonb_typeof(p_annulla) is distinct from 'array'
     or exists (select 1 from jsonb_array_elements(p_operazioni) z(o) where z.o ->> 'op' is distinct from 'cambia' or jsonb_typeof(z.o -> 'campi') is distinct from 'object'
                  or exists (select 1 from jsonb_object_keys(z.o -> 'campi') k(k) where k.k not in ('ora', 'quando', 'fine', 'quanti', 'se_ne_occupa', 'testo', 'nota', 'stato', 'detto_da', 'detto_il'))) then
    return jsonb_build_object('ok', false, 'errore', 'dati_non_validi');
  end if;
  perform set_config('request.jwt.claim.sub', r.titolare::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', r.titolare, 'role', 'authenticated')::text, true);
  v := public.sp_orari_modifica_per(r.titolare, r.project_id, p_operazioni, p_versione, 'app', null, true, true);
  perform set_config('request.jwt.claim.sub', coalesce(v_sub, ''), true);
  perform set_config('request.jwt.claims', coalesce(v_claims, ''), true);
  if not coalesce((v ->> 'ok')::boolean, false) then return jsonb_build_object('ok', false, 'errore', v ->> 'errore'); end if;
  -- com'è la riga SUBITO DOPO: «Annulla» scrive solo se è ancora così
  select coalesce(jsonb_object_agg(z.x ->> 'id', z.x), '{}'::jsonb) into v_foto from jsonb_array_elements(public.sp_orari_calcola(r.project_id) -> 'voci') z(x)
   where z.x ->> 'id' in (select o ->> 'id' from jsonb_array_elements(p_operazioni) y(o));
  update public.stageplot_proposte x set stato = 'entrata', decisa_il = now(), annulla = jsonb_build_object('ops', p_annulla, 'foto', v_foto) where x.id = p_id;
  perform public.prp_chiudi_gemelle(p_id);
  return jsonb_build_object('ok', true);
end $$;

-- le proprie, dell'invito di adesso. Di una riga che non si vede più (parte spenta) restano solo lo stato e la data; il motivo non esce (direbbe che cosa fanno gli altri)
create or replace function public.prp_mie(p_uid uuid, p_progetto uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_err text := public.prp_errore(p_uid, p_progetto); v_out jsonb;
begin
  if v_err is not null then return jsonb_build_object('ok', false, 'errore', v_err); end if;
  select coalesce(jsonb_agg(case when m.parti <@ m.ora_vede
             then jsonb_strip_nulls(jsonb_build_object('id', m.id, 'stato', m.stato, 'creata_il', m.creata_il, 'decisa_il', m.decisa_il, 'nome', m.nome, 'campi', to_jsonb(m.campi), 'prima', m.prima, 'voluto', m.voluto, 'messaggio', m.messaggio, 'altra_ora', m.altra_ora))
             else jsonb_strip_nulls(jsonb_build_object('id', m.id, 'stato', m.stato, 'creata_il', m.creata_il, 'decisa_il', m.decisa_il)) end order by m.creata_il desc), '[]'::jsonb) into v_out
    from (select x.*, c.parti as ora_vede from public.stageplot_proposte x join public.stageplot_condivisi c on c.id = x.condiviso_id
           where c.id = public.cnd_riga(p_uid, p_progetto, null) order by x.creata_il desc limit 100) m;
  return jsonb_build_object('ok', true, 'proposte', v_out);
end $$;

create or replace function public.prp_ritira(p_uid uuid, p_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  update public.stageplot_proposte x set stato = 'ritirata', decisa_il = now()
   where x.id = p_id and x.stato = 'in_attesa' and (x.presa_il is null or x.presa_il < now() - interval '30 seconds')
     and x.condiviso_id = public.cnd_riga(p_uid, x.project_id, null) and public.prp_errore(p_uid, x.project_id) is null
   returning x.id into v_id;
  return case when v_id is null then jsonb_build_object('ok', false, 'errore', 'non_trovato') else jsonb_build_object('ok', true) end;
end $$;

-- ═══════════════════════════════════════════════ 4. porte del proprietario (sessione normale)
create or replace function public.prp_elenco(p_progetto uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_uid uuid := public.mcp_uid_app(); v_out jsonb;
begin
  if v_uid is null then return jsonb_build_object('ok', false, 'errore', 'non_autenticato'); end if;
  if not exists (select 1 from public.stageplot_projects p where p.id = p_progetto and p.user_id = v_uid and p.deleted_at is null) then return jsonb_build_object('ok', false, 'errore', 'non_trovato'); end if;
  if not public.prp_attivo_per(v_uid) then return jsonb_build_object('ok', false, 'errore', 'spento'); end if;
  select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id', m.id, 'invio', m.invio, 'stato', m.stato, 'nome', coalesce(m.base ->> 'titolo', m.base ->> 'nome', m.nome),
             'campi', to_jsonb(m.campi), 'prima', coalesce(m.base, m.prima), 'voluto', m.voluto, 'messaggio', m.messaggio, 'altra_ora', m.altra_ora, 'creata_il', m.creata_il, 'decisa_il', m.decisa_il,
             'chi', coalesce(m.chi ->> 'nome', m.chi ->> 'email'), 'condiviso', m.condiviso_id, 'annullabile', case when m.stato = 'entrata' then m.annulla is not null end))
           order by (m.stato = 'in_attesa') desc, m.creata_il desc), '[]'::jsonb) into v_out
    from (select x.*, public.cnd_titolare(c.user_id) as chi from public.stageplot_proposte x join public.stageplot_condivisi c on c.id = x.condiviso_id
           where x.project_id = p_progetto and x.stato not in ('ritirata', 'chiusa') order by (x.stato = 'in_attesa') desc, x.creata_il desc limit 200) m;
  return jsonb_build_object('ok', true, 'proposte', v_out);
end $$;

-- «Accetta», primo passo: la proposta si prende per 30 secondi (un secondo tocco o un «ritira» nel mezzo non passano)
create or replace function public.prp_prendi(p_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := public.mcp_uid_app(); r record;
begin
  if v_uid is null then return jsonb_build_object('ok', false, 'errore', 'non_autenticato'); end if;
  select x.* into r from public.stageplot_proposte x join public.stageplot_projects p on p.id = x.project_id where x.id = p_id and p.user_id = v_uid and p.deleted_at is null for update of x;
  if r.id is null then return jsonb_build_object('ok', false, 'errore', 'non_trovato'); end if;
  if not public.prp_attivo_per(v_uid) then return jsonb_build_object('ok', false, 'errore', 'spento'); end if;
  if r.stato <> 'in_attesa' then return jsonb_build_object('ok', false, 'errore', 'gia_decisa', 'stato', r.stato); end if;
  if r.presa_il > now() - interval '30 seconds' then return jsonb_build_object('ok', false, 'errore', 'in_corso'); end if;
  update public.stageplot_proposte x set presa_il = now() where x.id = p_id;
  return jsonb_build_object('ok', true, 'concerto', r.project_id, 'gesto', r.gesto, 'campi', to_jsonb(r.campi), 'riga_titolare', r.riga_titolare, 'base', r.base, 'giorno', r.giorno, 'voluto', r.voluto);
end $$;

-- l'esito deciso dal proprietario. 'in_attesa' = la rilascia (l'accettazione non è andata in porto)
create or replace function public.prp_segna(p_id uuid, p_stato text, p_altra_ora text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := public.mcp_uid_app(); v_id uuid;
begin
  if v_uid is null then return jsonb_build_object('ok', false, 'errore', 'non_autenticato'); end if;
  if p_stato is null or p_stato not in ('in_attesa', 'accettata', 'rifiutata', 'altra_ora')
     or p_stato = 'altra_ora' and coalesce(p_altra_ora !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$', true) then return jsonb_build_object('ok', false, 'errore', 'dati_non_validi'); end if;
  if not exists (select 1 from public.stageplot_proposte x join public.stageplot_projects p on p.id = x.project_id where x.id = p_id and p.user_id = v_uid and p.deleted_at is null) then
    return jsonb_build_object('ok', false, 'errore', 'non_trovato'); end if;
  if not public.prp_attivo_per(v_uid) then return jsonb_build_object('ok', false, 'errore', 'spento'); end if;
  update public.stageplot_proposte x
     set stato = p_stato, presa_il = null, altra_ora = case when p_stato = 'altra_ora' then p_altra_ora end, decisa_il = case when p_stato <> 'in_attesa' then now() end
   where x.id = p_id and x.stato = 'in_attesa' and (p_stato in ('in_attesa', 'accettata') or x.presa_il is null or x.presa_il < now() - interval '30 seconds')
   returning x.id into v_id;
  if v_id is null then return jsonb_build_object('ok', false, 'errore', 'gia_decisa'); end if;
  if p_stato = 'accettata' then perform public.prp_chiudi_gemelle(p_id); end if;
  return jsonb_build_object('ok', true);
end $$;

-- «Annulla» di una modifica entrata da sola: rimette com'era solo se la riga è ancora come l'ha lasciata quella modifica
create or replace function public.prp_annulla(p_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := public.mcp_uid_app(); r record; c jsonb; v jsonb;
begin
  if v_uid is null then return jsonb_build_object('ok', false, 'errore', 'non_autenticato'); end if;
  select x.* into r from public.stageplot_proposte x join public.stageplot_projects p on p.id = x.project_id where x.id = p_id and p.user_id = v_uid and p.deleted_at is null for update of x;
  if r.id is null then return jsonb_build_object('ok', false, 'errore', 'non_trovato'); end if;
  if not public.prp_attivo_per(v_uid) then return jsonb_build_object('ok', false, 'errore', 'spento'); end if;
  if r.stato = 'annullata' then return jsonb_build_object('ok', true, 'gia', true); end if;
  if r.stato <> 'entrata' or r.annulla is null then return jsonb_build_object('ok', false, 'errore', 'gia_decisa'); end if;
  perform 1 from public.stageplot_schede h where h.project_id = r.project_id for update;   -- nessuno scrive fra il confronto e la scrittura
  c := public.sp_orari_calcola(r.project_id);
  if not coalesce((c ->> 'ok')::boolean, false) or exists (
       select 1 from jsonb_each(r.annulla -> 'foto') f(id, voce) where not exists (select 1 from jsonb_array_elements(c -> 'voci') z(x) where z.x = f.voce)) then
    return jsonb_build_object('ok', false, 'errore', 'cambiata'); end if;
  v := public.sp_orari_modifica_per(v_uid, r.project_id, r.annulla -> 'ops', (c ->> 'versione')::integer, 'app', null, true, true);
  if not coalesce((v ->> 'ok')::boolean, false) then return jsonb_build_object('ok', false, 'errore', v ->> 'errore'); end if;
  update public.stageplot_proposte x set stato = 'annullata', decisa_il = now() where x.id = p_id;
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.prp_interruttore(p_condiviso uuid, p_acceso boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := public.mcp_uid_app(); c record;
begin
  if v_uid is null then return jsonb_build_object('ok', false, 'errore', 'non_autenticato'); end if;
  if p_acceso is null then return jsonb_build_object('ok', false, 'errore', 'dati_non_validi'); end if;
  select x.id, x.livello, x.stato into c from public.stageplot_condivisi x join public.stageplot_projects p on p.id = x.project_id
   where x.id = p_condiviso and p.user_id = v_uid and p.deleted_at is null for update of x;
  if c.id is null then return jsonb_build_object('ok', false, 'errore', 'non_trovato'); end if;
  if not public.prp_attivo_per(v_uid) then return jsonb_build_object('ok', false, 'errore', 'spento'); end if;
  if p_acceso and (c.livello <> 'propone' or c.stato not in ('invitato', 'attivo')) then return jsonb_build_object('ok', false, 'errore', 'non_collaboratore'); end if;
  update public.stageplot_condivisi x set auto_accetta = p_acceso where x.id = c.id;
  return jsonb_build_object('ok', true, 'acceso', p_acceso);
end $$;

-- ═══════════════════════════════════════════════ 5. permessi
do $r$ declare f record; begin
  for f in select p.oid::regprocedure as firma, p.proname from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname like 'prp\_%' loop
    execute format('revoke all on function %s from public, anon, authenticated, service_role', f.firma);
    if f.proname in ('prp_elenco', 'prp_prendi', 'prp_segna', 'prp_annulla', 'prp_interruttore') then execute format('grant execute on function %s to authenticated', f.firma);
    elsif f.proname in ('prp_contesto', 'prp_registra', 'prp_scheda', 'prp_applica', 'prp_mie', 'prp_ritira') then execute format('grant execute on function %s to service_role', f.firma); end if;
  end loop;
end $r$;
