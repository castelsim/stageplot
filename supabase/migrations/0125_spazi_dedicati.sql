-- Spazi dedicati (24/12/2026) — «Spazi dedicati» N8-1: DATI di scaletta e organico sul server. Progetto: analisi/2026-12-21_MCP/SPAZI_DEDICATI_PROGETTO.md (§ 2, 3.2, 4.1-4.2, 5.2, 7.3-7.4).
-- Nessuna interfaccia, nessuno strumento MCP (sono N8-2 e N8-3). Il documento del progetto NON si tocca mai.
--
--  1. `stageplot_spazi` (una riga per progetto e spazio: `scaletta`, `organico`): `dati jsonb` validati in SQL, `versione` propria, solo il proprietario legge, nessuna scrittura dall'API.
--  2. Validazione pura (`sp_scaletta_norm`, `sp_organico_norm`): limiti, tipi, id, riferimenti all'organico, niente telefoni né email nell'organico.
--  3. Operazioni con versione `sp_modifica_per`: aggiungi · togli · sposta · cambia · sostituisci_tutto · importa, max 50, TUTTE O NESSUNA; conflitto solo sullo stesso spazio.
--  4. SPECCHIO: nella stessa transazione la funzione riscrive il testo della sezione `scaletta`/`organico` della scheda (stesse colonne di `sch_colonne`), una sola revisione (+1) con riga di cronologia.
--  5. CRONOLOGIA: scelta = colonna `dati jsonb` (nullable) su `stageplot_scheda_storico`, NON una tabella gemella. Perché: la riga di storico c'è già per ogni scrittura dello specchio (stessa `revisione`,
--     stessa `sezione`), quindi `cronologia_scheda` e `ripristina_scheda` vedono gli spazi senza codice nuovo; una tabella gemella avrebbe due cronologie da tenere allineate. Nessun nuovo valore di `tipo`:
--     la riga con `dati` non nulli è la scrittura di uno spazio (`scrittura`, `ripristino`, `riempimento`). Il vincolo d'immutabilità (trigger su UPDATE) non è toccato: si aggiunge solo una colonna.
--  6. SPECCHI PROTETTI: `sch_aggiorna_per` rifiuta `scaletta`/`organico` con `spazio_dedicato` SOLO se la riga negli spazi esiste e l'interruttore `spazi` è acceso; `sch_ripristina_per` riporta anche i dati.
--  7. RIEMPIMENTO PIGRO `sp_assicura` (idempotente): dalle righe della sezione (comanda la scheda) o, in mancanza, dal documento (alternativa attiva); il documento non si tocca.
--  8. PORTE: app `spazio_leggi`/`spazio_modifica`, chiave `mcp_spazio_*`, OAuth `mcp_utente_spazio_*` (le due OAuth AGGIUNTE a `sicurezza.oauth_ammessi()`).
--  9. INTERRUTTORE `spazi` in `mcp_impostazioni` (valore 0 = spento, di serie; 1 = acceso). Spento: le porte rispondono `spazi_spenti` e `sch_aggiorna_per` non rifiuta mai.
--
-- Parte dalle ULTIME definizioni: `sch_aggiorna_per`, `sch_leggi_per` (0116), `sch_ripristina_per` (0117), `bgl_account_solo_biglietteria` (0116), `sicurezza.oauth_ammessi()` (aggiunta, come 0121).
-- Scelte documentate: (a) microfoni calcolati = persone in canta_p+parla_p il cui `microfono` NON è `nessuno` (campo assente = conta) e non `assente`, ciascuna per `quanti`; (b) se l'organico cambia, la scaletta
-- viene riallineata nella stessa transazione (id tolti puliti da canta_p/parla_p, specchio rifatto: i microfoni dipendono dall'organico); (c) il testo `canta`/`parla` si compone dai nomi SOLO se è vuoto;
-- (d) a interruttore spento le scritture alle sezioni tornano come oggi: se si riaccende, il rapporto `ops/spazi_rapporto.sql` mostra le differenze (nessuna riconciliazione automatica).
--
-- RITORNO INDIETRO (le tabelle si tengono finché la regia non decide): `update public.mcp_impostazioni set valore = 0 where chiave = 'spazi';` basta a spegnere tutto (le sezioni tornano scrivibili).
-- Per togliere del tutto: rimettere `sch_aggiorna_per`, `sch_leggi_per` (0116), `sch_ripristina_per` (0117) e `bgl_account_solo_biglietteria` (0116) come erano; togliere dall'elenco
-- `sicurezza.oauth_ammessi()` le voci `POST /rpc/mcp_utente_spazio_leggi` e `POST /rpc/mcp_utente_spazio_modifica` (stesso blocco `do` della 0121);
-- drop function public.spazio_leggi(uuid, text), spazio_modifica(uuid, text, jsonb, integer), mcp_spazio_leggi(text, uuid, text), mcp_spazio_modifica(text, uuid, text, jsonb, integer),
--   mcp_utente_spazio_leggi(uuid, text), mcp_utente_spazio_modifica(uuid, text, jsonb, integer) e tutte le `sp_*` TRANNE `sp_request_versions_guard` e `sp_requests_touch` (sono della 0034; elenco: `select proname from pg_proc where proname like 'sp\_%' and pronamespace = 'public'::regnamespace`);
-- alter table public.stageplot_scheda_storico drop column dati;  drop table public.stageplot_spazi;  delete from public.mcp_impostazioni where chiave = 'spazi'.
set lock_timeout = '5s';

-- ═══════════════════════════════════════════════ 1. tabella
create table if not exists public.stageplot_spazi (
  project_id uuid not null references public.stageplot_projects(id) on delete cascade,
  spazio text not null check (spazio in ('scaletta','organico')),
  user_id uuid not null references auth.users(id) on delete cascade,
  dati jsonb not null check (jsonb_typeof(dati) = 'object' and pg_column_size(dati) <= 400000),
  versione integer not null default 1 check (versione >= 1),
  aggiornato_il timestamptz not null default now(),
  aggiornato_da text not null default 'app' check (aggiornato_da in ('app','chiave','mcp','riempimento')),
  ultimo_n integer not null default 0 check (ultimo_n >= 0),   -- il numero più alto MAI dato a un id (s…/p…): non torna indietro, così un id tolto non è mai riusato
  primary key (project_id, spazio)
);
create index if not exists stageplot_spazi_utente on public.stageplot_spazi (user_id);
alter table public.stageplot_spazi enable row level security;
revoke all on table public.stageplot_spazi from public, anon, authenticated;
grant select on table public.stageplot_spazi to authenticated;   -- nessuna scrittura dall'API: scrivono le funzioni
drop policy if exists "spazi: lettura del proprietario" on public.stageplot_spazi;
create policy "spazi: lettura del proprietario" on public.stageplot_spazi for select to authenticated using ((select auth.uid()) = user_id);
drop policy if exists o3_oauth_nega on public.stageplot_spazi;
create policy o3_oauth_nega on public.stageplot_spazi as restrictive for all to authenticated
  using (not coalesce((select auth.jwt()) ? 'client_id', false)) with check (not coalesce((select auth.jwt()) ? 'client_id', false));

-- `user_id` = sempre il proprietario del progetto (come la scheda: mai un valore scelto da chi scrive)
create or replace function public.sp_trg_utente() returns trigger language plpgsql set search_path = '' as $$
declare v_u uuid;
begin
  select p.user_id into v_u from public.stageplot_projects p where p.id = new.project_id;
  if v_u is null or v_u <> new.user_id then raise exception 'spazio: il proprietario deve essere quello del progetto' using errcode = '42501'; end if;
  return new;
end $$;
drop trigger if exists sp_spazi_utente on public.stageplot_spazi;
create trigger sp_spazi_utente before insert or update of user_id, project_id on public.stageplot_spazi for each row execute function public.sp_trg_utente();

-- la cronologia porta anche i dati dello spazio (vedi sopra, punto 5)
alter table public.stageplot_scheda_storico add column if not exists dati jsonb;

-- interruttore: spento di serie
insert into public.mcp_impostazioni (chiave, valore) values ('spazi', 0) on conflict (chiave) do nothing;
create or replace function public.sp_attivo()
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select i.valore from public.mcp_impostazioni i where i.chiave = 'spazi'), 0) = 1
$$;

-- ═══════════════════════════════════════════════ 2. attrezzi puri
-- testo pulito come `scalettaTesto`/`sch_t`, MA senza troncare: '' = vuoto, E'\x01' = non è un testo (il chiamante rifiuta)
create or replace function public.sp_pulito(p jsonb)
returns text language sql immutable set search_path = '' as $$
  select case when p is null or jsonb_typeof(p) = 'null' then ''
              when jsonb_typeof(p) in ('string', 'number') then btrim(regexp_replace(regexp_replace(p #>> '{}', E'[\\x00-\\x1f\\x7f]+', ' ', 'g'), '\s+', ' ', 'g'))
              else E'\x01' end
$$;
-- telefoni (7+ cifre) e email nel testo? (per forma, come `sch_maschera`)
create or replace function public.sp_ha_contatti(p text)
returns boolean language sql immutable set search_path = '' as $$
  select p is not null and (public.sch_maschera(p) is distinct from p or p ~ '[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+')
$$;
-- come sopra, ma per LEGGERE testi già scritti a mano: telefoni oscurati, email tolte (il riempimento non deve mai fallire per un numero)
create or replace function public.sp_senza_contatti(p text)
returns text language sql immutable set search_path = '' as $$
  select btrim(regexp_replace(public.sch_maschera(coalesce(p, '')), '[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+', '•••', 'g'))
$$;

-- quanti «•••» (telefono o email oscurati) ci sono in un JSON
create or replace function public.sp_conta_oscurati(p jsonb)
returns integer language sql immutable set search_path = '' as $$
  select ((char_length(coalesce(p::text, '')) - char_length(replace(coalesce(p::text, ''), '•••', ''))) / 3)::integer
$$;

-- ogni testo di un JSON senza telefoni né email (le porte della chiave e dei token non li mostrano: come `leggi_scheda`)
create or replace function public.sp_maschera_json(p jsonb)
returns jsonb language plpgsql immutable set search_path = '' as $$
begin
  if p is null then return null; end if;
  case jsonb_typeof(p)
    when 'string' then return to_jsonb(public.sp_senza_contatti(p #>> '{}'));
    when 'array' then return coalesce((select jsonb_agg(public.sp_maschera_json(z.val) order by z.o) from jsonb_array_elements(p) with ordinality z(val, o)), '[]'::jsonb);
    when 'object' then return coalesce((select jsonb_object_agg(z.k, public.sp_maschera_json(z.val)) from jsonb_each(p) z(k, val)), '{}'::jsonb);
    else return p;
  end case;
end $$;

create or replace function public.sp_scaletta_norm(p jsonb, p_ids text[] default null)
returns jsonb language plpgsql immutable set search_path = '' as $$
declare
  e text[] := '{}'; r record; f record; o jsonb; x text; maxn integer := 0; out jsonb := '[]'::jsonb; ids text[] := '{}'; pre text; a jsonb; q text; seen text[]; k text;
  chiavi constant text[] := array['id','tipo','titolo','canta','canta_p','parla','parla_p','in_scena','in_scena_nota','scena','microfoni_manuale','ora','durata','dove','note_fonico','note','fonte','stato','eseguito'];
  tipi constant text[] := array['brano','intro','pausa','bis','cambio','porte','parlato','intervento','fine'];
  scene constant text[] := array['tutti','orchestra','band','voci','nessuno','altro'];
begin
  if jsonb_typeof(p) is distinct from 'object' or jsonb_typeof(p -> 'voci') is distinct from 'array'
     or exists (select 1 from jsonb_object_keys(p) kk where kk <> 'voci') then
    raise exception 'dati: attesa la forma {"voci":[…]}' using errcode = 'SP001';
  end if;
  if jsonb_array_length(p -> 'voci') > 200 then raise exception 'voci: oltre 200 momenti' using errcode = 'SP001'; end if;
  -- gli id già dati (per assegnare i mancanti sopra il più alto)
  for r in select z.val from jsonb_array_elements(p -> 'voci') z(val) loop
    if jsonb_typeof(r.val) = 'object' and jsonb_typeof(r.val -> 'id') = 'string' and (r.val ->> 'id') ~ '^s[0-9]{1,6}$' then
      maxn := greatest(maxn, substr(r.val ->> 'id', 2)::integer);
    end if;
  end loop;
  for r in select z.val, z.o from jsonb_array_elements(p -> 'voci') with ordinality z(val, o) order by z.o loop
    pre := 'voce ' || r.o || ': ';
    if jsonb_typeof(r.val) is distinct from 'object' then e := e || (pre || 'deve essere un oggetto'); continue; end if;
    o := '{}'::jsonb;
    for k in select jsonb_object_keys(r.val) loop
      if not (k = any (chiavi)) then e := e || (pre || 'campo sconosciuto «' || left(k, 30) || '»'); end if;
    end loop;
    -- id
    if r.val ? 'id' and jsonb_typeof(r.val -> 'id') <> 'null' then
      if jsonb_typeof(r.val -> 'id') <> 'string' or (r.val ->> 'id') !~ '^s[0-9]{1,6}$' then e := e || (pre || 'id: forma «s» e cifre'); x := null;
      elsif (r.val ->> 'id') = any (ids) then e := e || (pre || 'id doppio ' || (r.val ->> 'id')); x := r.val ->> 'id';
      else x := r.val ->> 'id'; end if;
    else maxn := maxn + 1; x := 's' || maxn; end if;
    if x is not null then ids := ids || x; o := o || jsonb_build_object('id', x); end if;
    -- tipo
    if not (r.val ? 'tipo') or jsonb_typeof(r.val -> 'tipo') = 'null' then o := o || '{"tipo":"brano"}'::jsonb;
    elsif jsonb_typeof(r.val -> 'tipo') = 'string' and (r.val ->> 'tipo') = any (tipi) then o := o || jsonb_build_object('tipo', r.val ->> 'tipo');
    else e := e || (pre || 'tipo: uno fra ' || array_to_string(tipi, ', ')); end if;
    -- testi
    for f in select * from (values ('titolo', 100), ('canta', 160), ('parla', 160), ('in_scena_nota', 80), ('scena', 40), ('dove', 40), ('note_fonico', 160), ('note', 160), ('fonte', 80)) q(nome, mx) loop
      if r.val ? f.nome then
        q := public.sp_pulito(r.val -> f.nome);
        if q = E'\x01' then e := e || (pre || f.nome || ': deve essere un testo');
        elsif char_length(q) > f.mx then e := e || (pre || f.nome || ': oltre ' || f.mx || ' caratteri');
        elsif q <> '' then o := o || jsonb_build_object(f.nome, q); end if;
      end if;
    end loop;
    if not (o ? 'titolo') then o := o || '{"titolo":""}'::jsonb; end if;
    -- in_scena
    if r.val ? 'in_scena' and jsonb_typeof(r.val -> 'in_scena') <> 'null' then
      if jsonb_typeof(r.val -> 'in_scena') = 'string' and (r.val ->> 'in_scena') = any (scene) then o := o || jsonb_build_object('in_scena', r.val ->> 'in_scena');
      else e := e || (pre || 'in_scena: uno fra ' || array_to_string(scene, ', ')); end if;
    end if;
    -- ora
    if r.val ? 'ora' and jsonb_typeof(r.val -> 'ora') <> 'null' and public.sp_pulito(r.val -> 'ora') <> '' then
      q := public.sch_ora(r.val -> 'ora');
      if q is null then e := e || (pre || 'ora: attesa «HH:MM» o «HH:MM (TBC)»'); else o := o || jsonb_build_object('ora', q); end if;
    end if;
    -- durata: solo cifre e separatori, come il pannello di oggi
    if r.val ? 'durata' and jsonb_typeof(r.val -> 'durata') <> 'null' then
      q := public.sp_pulito(r.val -> 'durata');
      if q = E'\x01' then e := e || (pre || 'durata: deve essere un testo');
      else
        q := regexp_replace(q, '[^0-9:.'']', '', 'g');
        if char_length(q) > 8 then e := e || (pre || 'durata: oltre 8 caratteri'); elsif q <> '' then o := o || jsonb_build_object('durata', q); end if;
      end if;
    end if;
    -- stato, eseguito
    if not (r.val ? 'stato') or jsonb_typeof(r.val -> 'stato') = 'null' then o := o || '{"stato":"ok"}'::jsonb;
    elsif jsonb_typeof(r.val -> 'stato') = 'string' and (r.val ->> 'stato') in ('ok', 'da_chiarire') then o := o || jsonb_build_object('stato', r.val ->> 'stato');
    else e := e || (pre || 'stato: «ok» o «da_chiarire»'); end if;
    if not (r.val ? 'eseguito') or jsonb_typeof(r.val -> 'eseguito') = 'null' then o := o || '{"eseguito":true}'::jsonb;
    elsif jsonb_typeof(r.val -> 'eseguito') = 'boolean' then o := o || jsonb_build_object('eseguito', r.val -> 'eseguito');
    else e := e || (pre || 'eseguito: vero o falso'); end if;
    -- persone di canta_p / parla_p: solo id dell'organico di questo progetto
    for f in select * from (values ('canta_p'), ('parla_p')) q(nome) loop
      if r.val ? f.nome and jsonb_typeof(r.val -> f.nome) <> 'null' then
        if jsonb_typeof(r.val -> f.nome) <> 'array' then e := e || (pre || f.nome || ': deve essere un elenco di id'); continue; end if;
        if jsonb_array_length(r.val -> f.nome) > 40 then e := e || (pre || f.nome || ': oltre 40 persone'); continue; end if;
        a := '[]'::jsonb; seen := '{}';
        for q in select jsonb_array_elements_text(r.val -> f.nome) loop
          if q !~ '^p[0-9]{1,6}$' then e := e || (pre || f.nome || ': id «' || left(q, 12) || '» non valido');
          elsif p_ids is null or not (q = any (p_ids)) then e := e || (pre || f.nome || ': «' || q || '» non è nell''organico (si leggono prima le persone con leggi_organico)');
          elsif not (q = any (seen)) then seen := seen || q; a := a || to_jsonb(q); end if;
        end loop;
        if jsonb_array_length(a) > 0 then o := o || jsonb_build_object(f.nome, a); end if;
      end if;
    end loop;
    -- microfoni a mano
    if r.val ? 'microfoni_manuale' and jsonb_typeof(r.val -> 'microfoni_manuale') <> 'null' then
      if jsonb_typeof(r.val -> 'microfoni_manuale') <> 'object' or exists (select 1 from jsonb_object_keys(r.val -> 'microfoni_manuale') z where z not in ('n', 'tipo', 'nota')) then
        e := e || (pre || 'microfoni_manuale: attesa la forma {n, tipo?, nota?}');
      elsif jsonb_typeof(r.val -> 'microfoni_manuale' -> 'n') is distinct from 'number' or (r.val -> 'microfoni_manuale' ->> 'n')::numeric <> floor((r.val -> 'microfoni_manuale' ->> 'n')::numeric)
            or (r.val -> 'microfoni_manuale' ->> 'n')::numeric not between 0 and 99 then
        e := e || (pre || 'microfoni_manuale.n: intero da 0 a 99');
      else
        a := jsonb_build_object('n', (r.val -> 'microfoni_manuale' ->> 'n')::numeric::integer);
        for f in select * from (values ('tipo', 20), ('nota', 80)) q(nome, mx) loop
          q := public.sp_pulito(r.val -> 'microfoni_manuale' -> f.nome);
          if q = E'\x01' then e := e || (pre || 'microfoni_manuale.' || f.nome || ': deve essere un testo');
          elsif char_length(q) > f.mx then e := e || (pre || 'microfoni_manuale.' || f.nome || ': oltre ' || f.mx || ' caratteri');
          elsif q <> '' then a := a || jsonb_build_object(f.nome, q); end if;
        end loop;
        o := o || jsonb_build_object('microfoni_manuale', a);
      end if;
    end if;
    out := out || jsonb_build_array(o);
    exit when cardinality(e) >= 10;
  end loop;
  if cardinality(e) > 0 then raise exception '%', array_to_string(e[1:10], E'\n') using errcode = 'SP001'; end if;
  return jsonb_build_object('voci', out);
end $$;

create or replace function public.sp_organico_norm(p jsonb)
returns jsonb language plpgsql immutable set search_path = '' as $$
declare
  e text[] := '{}'; r record; f record; o jsonb; x text; maxn integer := 0; out jsonb := '[]'::jsonb; ids text[] := '{}'; pre text; q text; k text; posti text[] := '{}'; pk text; a jsonb;
  chiavi constant text[] := array['id','nome','ruolo','famiglia','posto','microfono','quanti','stato','note','fonte'];
  famiglie constant text[] := array['archi','legni','ottoni','percussioni','ritmica','voci','direzione','ospiti','presentazione','interventi'];
  micro constant text[] := array['radio_mano','radio_asta','bodypack','headset','filo','condiviso','nessuno'];
begin
  if jsonb_typeof(p) is distinct from 'object' or jsonb_typeof(p -> 'persone') is distinct from 'array'
     or exists (select 1 from jsonb_object_keys(p) kk where kk <> 'persone') then
    raise exception 'dati: attesa la forma {"persone":[…]}' using errcode = 'SP001';
  end if;
  if jsonb_array_length(p -> 'persone') > 300 then raise exception 'persone: oltre 300' using errcode = 'SP001'; end if;
  for r in select z.val from jsonb_array_elements(p -> 'persone') z(val) loop
    if jsonb_typeof(r.val) = 'object' and jsonb_typeof(r.val -> 'id') = 'string' and (r.val ->> 'id') ~ '^p[0-9]{1,6}$' then
      maxn := greatest(maxn, substr(r.val ->> 'id', 2)::integer);
    end if;
  end loop;
  for r in select z.val, z.o from jsonb_array_elements(p -> 'persone') with ordinality z(val, o) order by z.o loop
    pre := 'persona ' || r.o || ': ';
    if jsonb_typeof(r.val) is distinct from 'object' then e := e || (pre || 'deve essere un oggetto'); continue; end if;
    o := '{}'::jsonb;
    for k in select jsonb_object_keys(r.val) loop
      if not (k = any (chiavi)) then
        e := e || (pre || case when lower(k) in ('telefono', 'tel', 'cellulare', 'email', 'mail', 'contatto', 'contatti') then 'niente telefoni né email nell''organico (i contatti restano nella scheda)' else 'campo sconosciuto «' || left(k, 30) || '»' end);
      end if;
    end loop;
    if r.val ? 'id' and jsonb_typeof(r.val -> 'id') <> 'null' then
      if jsonb_typeof(r.val -> 'id') <> 'string' or (r.val ->> 'id') !~ '^p[0-9]{1,6}$' then e := e || (pre || 'id: forma «p» e cifre'); x := null;
      elsif (r.val ->> 'id') = any (ids) then e := e || (pre || 'id doppio ' || (r.val ->> 'id')); x := r.val ->> 'id';
      else x := r.val ->> 'id'; end if;
    else maxn := maxn + 1; x := 'p' || maxn; end if;
    if x is not null then ids := ids || x; o := o || jsonb_build_object('id', x); end if;
    for f in select * from (values ('nome', 60), ('ruolo', 40), ('note', 160), ('fonte', 80)) q(nome, mx) loop
      if r.val ? f.nome then
        q := public.sp_pulito(r.val -> f.nome);
        if q = E'\x01' then e := e || (pre || f.nome || ': deve essere un testo');
        elsif char_length(q) > f.mx then e := e || (pre || f.nome || ': oltre ' || f.mx || ' caratteri');
        elsif f.nome in ('nome', 'note', 'ruolo') and public.sp_ha_contatti(q) then e := e || (pre || f.nome || ': contiene un telefono o un''email (non ammessi nell''organico)');
        elsif q <> '' then o := o || jsonb_build_object(f.nome, q); end if;
      end if;
    end loop;
    if not (o ? 'nome') and not (o ? 'ruolo') then e := e || (pre || 'serve almeno il ruolo o il nome'); end if;
    if r.val ? 'famiglia' and jsonb_typeof(r.val -> 'famiglia') <> 'null' then
      if jsonb_typeof(r.val -> 'famiglia') = 'string' and (r.val ->> 'famiglia') = any (famiglie) then o := o || jsonb_build_object('famiglia', r.val ->> 'famiglia');
      else e := e || (pre || 'famiglia: una fra ' || array_to_string(famiglie, ', ')); end if;
    end if;
    if r.val ? 'microfono' and jsonb_typeof(r.val -> 'microfono') <> 'null' then
      if jsonb_typeof(r.val -> 'microfono') = 'string' and (r.val ->> 'microfono') = any (micro) then o := o || jsonb_build_object('microfono', r.val ->> 'microfono');
      else e := e || (pre || 'microfono: uno fra ' || array_to_string(micro, ', ')); end if;
    end if;
    if not (r.val ? 'stato') or jsonb_typeof(r.val -> 'stato') = 'null' then o := o || '{"stato":"confermato"}'::jsonb;
    elsif jsonb_typeof(r.val -> 'stato') = 'string' and (r.val ->> 'stato') in ('confermato', 'da_chiarire', 'assente') then o := o || jsonb_build_object('stato', r.val ->> 'stato');
    else e := e || (pre || 'stato: «confermato», «da_chiarire» o «assente»'); end if;
    if r.val ? 'quanti' and jsonb_typeof(r.val -> 'quanti') <> 'null' then
      if jsonb_typeof(r.val -> 'quanti') <> 'number' or (r.val ->> 'quanti')::numeric <> floor((r.val ->> 'quanti')::numeric) or (r.val ->> 'quanti')::numeric not between 1 and 99 then
        e := e || (pre || 'quanti: intero da 1 a 99');
      elsif (r.val ->> 'quanti')::numeric > 1 then o := o || jsonb_build_object('quanti', (r.val ->> 'quanti')::numeric::integer); end if;
    end if;
    -- posto = {item, seat} (elemento del disegno e lato della postazione doppia), o niente
    if r.val ? 'posto' and jsonb_typeof(r.val -> 'posto') <> 'null' then
      if jsonb_typeof(r.val -> 'posto') <> 'object' or exists (select 1 from jsonb_object_keys(r.val -> 'posto') z where z not in ('item', 'seat')) then
        e := e || (pre || 'posto: attesa la forma {item, seat} oppure null');
      else
        q := public.sp_pulito(r.val -> 'posto' -> 'item');
        if q = E'\x01' or q = '' or char_length(q) > 40 then e := e || (pre || 'posto.item: testo da 1 a 40 caratteri');
        elsif r.val -> 'posto' ? 'seat' and (jsonb_typeof(r.val -> 'posto' -> 'seat') <> 'number' or (r.val -> 'posto' ->> 'seat')::numeric not in (1, 2)) then
          e := e || (pre || 'posto.seat: 1 o 2');
        else
          pk := q || '#' || coalesce((r.val -> 'posto' ->> 'seat')::numeric::integer, 1);
          if pk = any (posti) then e := e || (pre || 'il posto «' || q || '» lato ' || coalesce((r.val -> 'posto' ->> 'seat')::numeric::integer, 1) || ' è già di un''altra persona');
          else posti := posti || pk; o := o || jsonb_build_object('posto', jsonb_build_object('item', q, 'seat', coalesce((r.val -> 'posto' ->> 'seat')::numeric::integer, 1))); end if;
        end if;
      end if;
    end if;
    out := out || jsonb_build_array(o);
    exit when cardinality(e) >= 10;
  end loop;
  if cardinality(e) > 0 then raise exception '%', array_to_string(e[1:10], E'\n') using errcode = 'SP001'; end if;
  return jsonb_build_object('persone', out);
end $$;

-- microfoni «aperti insieme» di un momento: la correzione a mano vince; altrimenti le persone di canta_p+parla_p con un microfono (≠ nessuno; campo assente = conta; assenti no), ciascuna per `quanti`
create or replace function public.sp_microfoni(p_voce jsonb, p_org jsonb)
returns integer language sql immutable set search_path = '' as $$
  select case when p_voce ? 'microfoni_manuale' then (p_voce -> 'microfoni_manuale' ->> 'n')::integer
    else coalesce((select sum(coalesce((z.p ->> 'quanti')::integer, 1))::integer
                     from jsonb_array_elements(coalesce(p_org -> 'persone', '[]'::jsonb)) z(p)
                    where (z.p ->> 'id') in (select jsonb_array_elements_text(coalesce(p_voce -> 'canta_p', '[]'::jsonb) || coalesce(p_voce -> 'parla_p', '[]'::jsonb)))
                      and coalesce(z.p ->> 'microfono', '') <> 'nessuno' and coalesce(z.p ->> 'stato', 'confermato') <> 'assente'), 0) end
$$;

-- id di persone che non esistono più → via da canta_p / parla_p (il testo `canta`/`parla` resta)
create or replace function public.sp_refs_pulisci(p_sc jsonb, p_org jsonb)
returns jsonb language plpgsql immutable set search_path = '' as $$
declare ids text[] := coalesce((select array_agg(z.p ->> 'id') from jsonb_array_elements(coalesce(p_org -> 'persone', '[]'::jsonb)) z(p)), '{}'); out jsonb := '[]'::jsonb; v jsonb; k text; a jsonb;
begin
  for v in select z.val from jsonb_array_elements(coalesce(p_sc -> 'voci', '[]'::jsonb)) with ordinality z(val, o) order by z.o loop
    foreach k in array array['canta_p', 'parla_p'] loop
      if v ? k then
        select coalesce(jsonb_agg(t.x), '[]'::jsonb) into a from jsonb_array_elements_text(v -> k) t(x) where t.x = any (ids);
        if jsonb_array_length(a) = 0 then v := v - k; else v := jsonb_set(v, array[k], a); end if;
      end if;
    end loop;
    out := out || jsonb_build_array(v);
  end loop;
  return jsonb_build_object('voci', out);
end $$;

-- «Alessandro Rossi, Maria Bianchi e Luca Verdi»
create or replace function public.sp_nomi_testo(p_ids jsonb, p_org jsonb)
returns text language sql immutable set search_path = '' as $$
  select left(case when cardinality(n) = 0 then '' when cardinality(n) = 1 then n[1]
                   else array_to_string(n[1:cardinality(n) - 1], ', ') || ' e ' || n[cardinality(n)] end, 160)
    from (select coalesce(array_agg(z.p ->> 'nome' order by t.o), '{}') as n
            from jsonb_array_elements_text(coalesce(p_ids, '[]'::jsonb)) with ordinality t(x, o)
            join jsonb_array_elements(coalesce(p_org -> 'persone', '[]'::jsonb)) z(p) on z.p ->> 'id' = t.x
           where nullif(z.p ->> 'nome', '') is not null) q
$$;
create or replace function public.sp_compone_nomi(p_sc jsonb, p_org jsonb)
returns jsonb language plpgsql immutable set search_path = '' as $$
declare out jsonb := '[]'::jsonb; v jsonb; t text;
begin
  for v in select z.val from jsonb_array_elements(coalesce(p_sc -> 'voci', '[]'::jsonb)) with ordinality z(val, o) order by z.o loop
    if v ? 'canta_p' and not (v ? 'canta') then t := public.sp_nomi_testo(v -> 'canta_p', p_org); if t <> '' then v := v || jsonb_build_object('canta', t); end if; end if;
    if v ? 'parla_p' and not (v ? 'parla') then t := public.sp_nomi_testo(v -> 'parla_p', p_org); if t <> '' then v := v || jsonb_build_object('parla', t); end if; end if;
    out := out || jsonb_build_array(v);
  end loop;
  return jsonb_build_object('voci', out);
end $$;

-- ═══════════════════════════════════════════════ 3. lo specchio (stesse colonne di `sch_colonne`)
create or replace function public.sp_scaletta_md(p_dati jsonb, p_org jsonb default null)
returns text language plpgsql immutable set search_path = '' as $$
declare v record; n integer := 0; tx text := ''; num text; tit text; chi text; nt text; mic integer; lab text;
begin
  for v in select z.val, z.o from jsonb_array_elements(coalesce(p_dati -> 'voci', '[]'::jsonb)) with ordinality z(val, o) order by z.o loop
    lab := case v.val ->> 'tipo' when 'intro' then 'Intro' when 'cambio' then 'Cambio palco' when 'porte' then 'Apertura porte' when 'parlato' then 'Parlato' when 'intervento' then 'Intervento' end;
    tit := v.val ->> 'titolo';
    if v.val ->> 'tipo' in ('brano', 'bis') then
      n := n + 1; num := n::text;
      tit := coalesce(nullif(tit, ''), case when v.val ->> 'stato' = 'da_chiarire' then 'da chiarire' else '(senza titolo)' end);
      if v.val ->> 'tipo' = 'bis' then tit := tit || ' (BIS)'; end if;
    elsif v.val ->> 'tipo' = 'pausa' then num := ''; tit := 'PAUSA' || coalesce(' · ' || nullif(tit, ''), '');
    elsif v.val ->> 'tipo' = 'fine' then num := ''; tit := 'FINE' || coalesce(' · ' || nullif(tit, ''), '');
    else num := ''; tit := '▸ ' || lab || coalesce(' · ' || nullif(tit, ''), ''); end if;
    chi := concat_ws(' · ', nullif(v.val ->> 'canta', ''), case when nullif(v.val ->> 'parla', '') is not null then 'parla: ' || (v.val ->> 'parla') end);
    if chi = '' and v.val ->> 'stato' = 'da_chiarire' then chi := 'da chiarire'; end if;
    mic := public.sp_microfoni(v.val, p_org);
    nt := concat_ws(' · ', nullif(v.val ->> 'note_fonico', ''),
                    case when mic > 0 then mic || case when mic = 1 then ' microfono' else ' microfoni' end end,
                    nullif(v.val ->> 'ora', ''),
                    case when v.val ->> 'stato' = 'da_chiarire' then 'da chiarire' end,
                    case when (v.val ->> 'eseguito') = 'false' then 'non eseguito' end,
                    nullif(v.val ->> 'fonte', ''), nullif(v.val ->> 'note', ''));
    tx := tx || E'\n| ' || num || ' | ' || public.sch_cella(tit) || ' | ' || public.sch_cella(chi) || ' | ' || public.sch_cella(nt) || ' |';
  end loop;
  return case when tx = '' then '' else public.sch_modello('scaletta') || tx end;
end $$;

create or replace function public.sp_organico_md(p_dati jsonb)
returns text language plpgsql immutable set search_path = '' as $$
declare v record; tx text := ''; nome text; nt text;
begin
  for v in select z.val, z.o from jsonb_array_elements(coalesce(p_dati -> 'persone', '[]'::jsonb)) with ordinality z(val, o) order by z.o loop
    nome := coalesce(nullif(v.val ->> 'nome', ''), '—');
    nt := concat_ws(' · ', case when v.val ->> 'stato' = 'da_chiarire' then 'da chiarire' when v.val ->> 'stato' = 'assente' then 'assente' end,
                    case when coalesce((v.val ->> 'quanti')::integer, 1) > 1 then (v.val ->> 'quanti') || ' persone' end,
                    nullif(v.val ->> 'fonte', ''), nullif(v.val ->> 'note', ''));
    tx := tx || E'\n| ' || public.sch_cella(coalesce(v.val ->> 'ruolo', '')) || ' | ' || public.sch_cella(nome) || ' | ' || public.sch_cella(nt) || ' |';
  end loop;
  return case when tx = '' then '' else public.sch_modello('organico') || tx end;
end $$;

-- ═══════════════════════════════════════════════ 4. lettori: dalle righe della sezione, dal documento
create or replace function public.sp_da_testo_scaletta(p text)
returns jsonb language plpgsql immutable set search_path = '' as $$
declare righe text[]; i integer; c text[]; voci jsonb := '[]'::jsonb; n text; tit text; chi text; nt text; tipo text; stato text; fonte text; note text; dur text; m text[];
begin
  if p is null or btrim(p) = '' then return '{"voci":[]}'::jsonb; end if;
  righe := string_to_array(p, E'\n');
  for i in 1 .. cardinality(righe) loop
    c := public.sch_celle(righe[i]);
    if c is null or cardinality(c) < 2 then continue; end if;
    if not exists (select 1 from unnest(c) x where x !~ '^:?-{2,}:?$') then continue; end if;
    if lower(c[1]) = 'n°' and lower(c[2]) = 'titolo' then continue; end if;
    if left(c[1], 10) = '⚠ troncato' then continue; end if;   -- la riga d'avviso dello specchio non è un momento
    exit when jsonb_array_length(voci) >= 200;
    n := coalesce(c[1], ''); tit := coalesce(c[2], ''); chi := coalesce(c[3], ''); nt := coalesce(c[4], '');
    if n = '' and tit = '' then continue; end if;
    stato := case when (n || ' ' || tit || ' ' || chi || ' ' || nt) ~* 'da chiarire' then 'da_chiarire' else 'ok' end;
    if tit ~* '\(\s*bis\s*\)\s*$' or n ~* '^bis($|[^a-z])' then
      tipo := 'bis'; tit := btrim(regexp_replace(tit, '\s*\(\s*bis\s*\)\s*$', '', 'i'));
    elsif n ~ '^[0-9]+$' then tipo := 'brano';
    elsif lower(n) ~ '^(pausa|intro|cambio)' then tipo := (regexp_match(lower(n), '^(pausa|intro|cambio)'))[1];
    elsif tit ~* '^pausa($|[^a-z])' then tipo := 'pausa'; tit := btrim(regexp_replace(tit, '^pausa\s*[·:-]?\s*', '', 'i'));
    elsif tit ~* '^intro($|[^a-z])' then tipo := 'intro'; tit := btrim(regexp_replace(tit, '^intro\s*[·:-]?\s*', '', 'i'));
    elsif tit ~* '^(fine|finale)($|[^a-z])' then tipo := 'fine'; tit := btrim(regexp_replace(tit, '^(fine|finale)\s*[·:-]?\s*', '', 'i'));
    elsif tit like '▸%' then tipo := 'parlato'; tit := btrim(regexp_replace(tit, '^▸\s*', ''));
    else tipo := 'cambio'; end if;
    -- «durata 3:30; nota» (la forma del primo riempimento dal documento)
    dur := null; fonte := null; note := null;
    m := regexp_match(nt, '^durata\s+([0-9:.'']+)(?:;\s*(.*))?$', 'i');
    if m is not null then dur := m[1]; nt := coalesce(m[2], ''); end if;
    if nt <> '' then
      if char_length(nt) <= 80 and nt ~ '[0-9]{1,2}/[0-9]{1,2}' then fonte := nt; else note := left(nt, 160); end if;
    end if;
    voci := voci || jsonb_build_array(jsonb_strip_nulls(jsonb_build_object('tipo', tipo, 'titolo', left(tit, 100),
      'canta', case when chi = '' or lower(chi) = 'da chiarire' then null else left(chi, 160) end,
      'durata', case when dur is not null and char_length(dur) <= 8 then dur end, 'stato', stato, 'fonte', fonte, 'note', note)));
  end loop;
  return public.sp_scaletta_norm(jsonb_build_object('voci', voci), null);
end $$;

create or replace function public.sp_da_testo_organico(p text)
returns jsonb language plpgsql immutable set search_path = '' as $$
declare righe text[]; i integer; c text[]; pers jsonb := '[]'::jsonb; ruolo text; nome text; nt text; stato text; fonte text; note text;
begin
  if p is null or btrim(p) = '' then return '{"persone":[]}'::jsonb; end if;
  righe := string_to_array(p, E'\n');
  for i in 1 .. cardinality(righe) loop
    c := public.sch_celle(righe[i]);
    if c is null or cardinality(c) < 2 then continue; end if;
    if not exists (select 1 from unnest(c) x where x !~ '^:?-{2,}:?$') then continue; end if;
    if lower(c[1]) = 'ruolo' and lower(c[2]) = 'nome' then continue; end if;
    if left(c[1], 10) = '⚠ troncato' then continue; end if;
    exit when jsonb_array_length(pers) >= 300;
    ruolo := public.sp_senza_contatti(c[1]); nome := public.sp_senza_contatti(c[2]); nt := public.sp_senza_contatti(coalesce(c[3], ''));
    if ruolo = '' and nome in ('', '—', '–', '-') then continue; end if;
    stato := case when nome in ('', '—', '–', '-') or lower(nome) = 'da chiarire' or nt ~* 'da chiarire' then 'da_chiarire' else 'confermato' end;
    if nome in ('', '—', '–', '-') or lower(nome) = 'da chiarire' then nome := null; end if;
    fonte := null; note := null;
    if nt <> '' then if char_length(nt) <= 80 and nt ~ '[0-9]{1,2}/[0-9]{1,2}' then fonte := nt; else note := left(nt, 160); end if; end if;
    pers := pers || jsonb_build_array(jsonb_strip_nulls(jsonb_build_object('ruolo', nullif(left(ruolo, 40), ''), 'nome', left(nome, 60), 'stato', stato, 'fonte', fonte, 'note', note)));
  end loop;
  return public.sp_organico_norm(jsonb_build_object('persone', pers));
end $$;

-- dal documento (alternativa ATTIVA): la scaletta del pannello; i nomi `persona` degli elementi (posto 1 dell'elemento)
create or replace function public.sp_da_doc_scaletta(p_doc jsonb)
returns jsonb language plpgsql immutable set search_path = '' as $$
declare st jsonb := public.ev_stato_attivo(p_doc); voci jsonb := '[]'::jsonb; v jsonb; tipo text; tit text; dur text; nt text;
begin
  if jsonb_typeof(st -> 'scaletta') is distinct from 'array' then return '{"voci":[]}'::jsonb; end if;
  for v in select z.val from jsonb_array_elements(st -> 'scaletta') with ordinality z(val, o) where jsonb_typeof(z.val) = 'object' order by z.o loop
    exit when jsonb_array_length(voci) >= 200;
    tipo := case when v ->> 'tipo' in ('brano', 'intro', 'pausa', 'bis', 'cambio') then v ->> 'tipo' else 'brano' end;
    tit := coalesce(public.sch_t(v -> 'titolo', 100), '');
    dur := left(regexp_replace(coalesce(case when jsonb_typeof(v -> 'durata') in ('string', 'number') then v ->> 'durata' end, ''), '[^0-9:.'']', '', 'g'), 8);
    nt := public.sch_t(v -> 'note', 160);
    if tipo = 'brano' and tit = '' and dur = '' and nt is null then continue; end if;
    voci := voci || jsonb_build_array(jsonb_strip_nulls(jsonb_build_object('tipo', tipo, 'titolo', tit, 'durata', nullif(dur, ''), 'note', nt)));
  end loop;
  return public.sp_scaletta_norm(jsonb_build_object('voci', voci), null);
end $$;

create or replace function public.sp_da_doc_organico(p_doc jsonb)
returns jsonb language plpgsql immutable set search_path = '' as $$
declare st jsonb := public.ev_stato_attivo(p_doc); pers jsonb := '[]'::jsonb; v jsonb; nome text; item text; visti text[] := '{}';
begin
  if jsonb_typeof(st -> 'items') is distinct from 'array' then return '{"persone":[]}'::jsonb; end if;
  for v in select z.val from jsonb_array_elements(st -> 'items') with ordinality z(val, o) where jsonb_typeof(z.val) = 'object' order by z.o loop
    exit when jsonb_array_length(pers) >= 300;
    nome := public.sp_senza_contatti(coalesce(public.sch_t(v -> 'persona', 40), ''));
    if nome = '' then continue; end if;
    item := public.sch_t(v -> 'id', 40);
    pers := pers || jsonb_build_array(jsonb_strip_nulls(jsonb_build_object('nome', nome, 'ruolo', public.sch_t(v -> 'type', 40),
      'posto', case when item is not null and not (item = any (visti)) then jsonb_build_object('item', item, 'seat', 1) end)));
    if item is not null then visti := visti || item; end if;
  end loop;
  return public.sp_organico_norm(jsonb_build_object('persone', pers));
end $$;

-- ═══════════════════════════════════════════════ 5. scrittura (interna: la chiamano solo le funzioni qui sotto)
-- testo dello specchio, calcolato dai dati (la scaletta usa l'organico del progetto per i microfoni)
create or replace function public.sp_md(p_id uuid, p_spazio text, p_dati jsonb)
returns text language plpgsql stable security definer set search_path = '' as $$
begin
  if p_spazio = 'scaletta' then
    return public.sp_scaletta_md(p_dati, (select s.dati from public.stageplot_spazi s where s.project_id = p_id and s.spazio = 'organico'));
  end if;
  return public.sp_organico_md(p_dati);
end $$;

-- la copia nella scheda sta in 20.000 caratteri: oltre, si taglia a una riga intera e SI DICE nell'ultima riga (i dati completi restano nello spazio)
create or replace function public.sp_tronca_md(p_t text, p_spazio text)
returns text language sql immutable set search_path = '' as $$
  select case when char_length(p_t) <= 20000 then p_t
    else regexp_replace(left(p_t, 19700), E'\n[^\n]*$', '') || E'\n| ⚠ troncato: la scheda tiene 20000 caratteri, i dati completi sono nello spazio' || case when p_spazio = 'scaletta' then ' | | | |' else ' | | |' end end
$$;

-- riscrive la sezione specchio (versione +1) e la riga di cronologia con i dati; la revisione la decide il chiamante
create or replace function public.sp_sezione_scrivi(p_id uuid, p_uid uuid, p_spazio text, p_dati jsonb, p_rev integer, p_fonte text, p_client text, p_tipo text)
returns integer language plpgsql security definer set search_path = '' as $$
declare v_t text := public.sp_tronca_md(public.sp_md(p_id, p_spazio, p_dati), p_spazio); v integer;
begin
  update public.stageplot_scheda_sezioni s set testo = v_t, versione = s.versione + 1, aggiornato_il = now(), aggiornato_da = p_fonte
   where s.project_id = p_id and s.sezione = p_spazio returning s.versione into v;
  insert into public.stageplot_scheda_storico (project_id, user_id, revisione, sezione, versione, testo, fonte, client, tipo, dati)
    values (p_id, p_uid, p_rev, p_spazio, v, v_t, case when p_fonte = 'riempimento' then 'app' else p_fonte end, p_client, p_tipo,
            case when char_length(p_dati::text) <= 100000 then p_dati end);   -- tetto: oltre 100.000 caratteri la riga di cronologia tiene solo il testo (il ripristino rilegge i dati dal testo; lo storico non si può potare: trigger di immutabilità della 0116)
  return v;
end $$;

-- scrive la riga dello spazio (nuova o +1) e lo specchio
create or replace function public.sp_applica_spazio(p_id uuid, p_uid uuid, p_spazio text, p_dati jsonb, p_rev integer, p_fonte text, p_client text, p_tipo text)
returns integer language plpgsql security definer set search_path = '' as $$
declare v integer;
begin
  insert into public.stageplot_spazi as z (project_id, spazio, user_id, dati, versione, aggiornato_da, ultimo_n)
    values (p_id, p_spazio, p_uid, p_dati, 1, p_fonte, public.sp_max_id(p_dati -> case p_spazio when 'scaletta' then 'voci' else 'persone' end))
    on conflict (project_id, spazio) do update set dati = excluded.dati, versione = z.versione + 1, aggiornato_il = now(), aggiornato_da = excluded.aggiornato_da,
      ultimo_n = greatest(z.ultimo_n, excluded.ultimo_n)
    returning z.versione into v;
  perform public.sp_sezione_scrivi(p_id, p_uid, p_spazio, p_dati, p_rev, p_fonte, p_client, p_tipo);
  return v;
end $$;

-- dopo una scrittura dell'organico: la scaletta perde gli id che non esistono più e rifà lo specchio (i microfoni dipendono dall'organico). Stessa revisione.
create or replace function public.sp_riallinea(p_id uuid, p_uid uuid, p_rev integer, p_fonte text, p_client text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_sd jsonb; v_org jsonb; v_new jsonb; v_m text; v_cur text;
begin
  select s.dati into v_sd from public.stageplot_spazi s where s.project_id = p_id and s.spazio = 'scaletta' for update;
  if not found then return; end if;
  select s.dati into v_org from public.stageplot_spazi s where s.project_id = p_id and s.spazio = 'organico';
  v_new := public.sp_refs_pulisci(v_sd, v_org);
  v_m := public.sp_tronca_md(public.sp_scaletta_md(v_new, v_org), 'scaletta');
  select z.testo into v_cur from public.stageplot_scheda_sezioni z where z.project_id = p_id and z.sezione = 'scaletta';
  if v_new = v_sd and v_m is not distinct from v_cur then return; end if;
  if v_new <> v_sd then
    update public.stageplot_spazi s set dati = v_new, versione = s.versione + 1, aggiornato_il = now(), aggiornato_da = case when p_fonte = 'riempimento' then 'riempimento' else p_fonte end
     where s.project_id = p_id and s.spazio = 'scaletta';
  end if;
  perform public.sp_sezione_scrivi(p_id, p_uid, 'scaletta', v_new, p_rev, p_fonte, p_client, 'scrittura');
end $$;

-- gli id di un elenco riletto dal TESTO (che non li porta) si rifanno per NOME (o titolo) sugli elementi attuali; i nuovi ripartono dal contatore, mai da p1/s1
create or replace function public.sp_rimappa_id(p_new jsonb, p_cur jsonb, p_campo text, p_pref text, p_n integer)
returns jsonb language plpgsql immutable set search_path = '' as $$
declare r record; v_out jsonb := '[]'::jsonb; v_usati text[] := '{}'; v_id text; v_k text; v_n integer := p_n;
begin
  for r in select z.val from jsonb_array_elements(p_new) with ordinality z(val, o) order by z.o loop
    v_id := null; v_k := lower(btrim(coalesce(r.val ->> p_campo, '')));
    if v_k <> '' then
      select x.val ->> 'id' into v_id from jsonb_array_elements(p_cur) with ordinality x(val, o)
       where lower(btrim(coalesce(x.val ->> p_campo, ''))) = v_k and not ((x.val ->> 'id') = any (v_usati)) order by x.o limit 1;
    end if;
    if v_id is null then v_n := v_n + 1; v_id := p_pref || v_n; end if;
    v_usati := v_usati || v_id;
    v_out := v_out || jsonb_build_array(r.val || jsonb_build_object('id', v_id));
  end loop;
  return v_out;
end $$;

-- dati di uno spazio com'era a una revisione (la riga di cronologia con i dati; se è precedente agli spazi, si leggono le righe del testo)
create or replace function public.sp_dati_a(p_id uuid, p_spazio text, p_rev integer)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_d jsonb; v_t text; v_f boolean := false; v_cur jsonb; v_ult integer; v_ch text := case p_spazio when 'scaletta' then 'voci' else 'persone' end;
begin
  select h.dati, h.testo, true into v_d, v_t, v_f from public.stageplot_scheda_storico h
   where h.project_id = p_id and h.sezione = p_spazio and h.revisione <= p_rev order by h.revisione desc limit 1;
  if v_f and v_d is not null then return v_d; end if;
  v_d := case when p_spazio = 'scaletta' then public.sp_da_testo_scaletta(coalesce(v_t, '')) else public.sp_da_testo_organico(coalesce(v_t, '')) end;
  -- dal testo gli id non si sanno: per nome sugli elementi di adesso, i nuovi dal contatore (altrimenti p3 «Carla» diventerebbe un'altra persona)
  select z.dati, z.ultimo_n into v_cur, v_ult from public.stageplot_spazi z where z.project_id = p_id and z.spazio = p_spazio;
  if v_cur is null then return v_d; end if;
  return jsonb_set(v_d, array[v_ch], public.sp_rimappa_id(v_d -> v_ch, v_cur -> v_ch, case p_spazio when 'scaletta' then 'titolo' else 'nome' end,
                                                         case p_spazio when 'scaletta' then 's' else 'p' end, greatest(v_ult, public.sp_max_id(v_cur -> v_ch))));
end $$;

-- ═══════════════════════════════════════════════ 6. riempimento pigro (idempotente)
create or replace function public.sp_assicura(p_uid uuid, p_id uuid, p_spazio text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare v_rev integer; v_dati jsonb; v_t text; v_doc jsonb; v_chiave text := case p_spazio when 'scaletta' then 'voci' else 'persone' end;
begin
  if p_spazio not in ('scaletta', 'organico') then return false; end if;
  if not public.sch_assicura(p_uid, p_id) then return false; end if;
  if exists (select 1 from public.stageplot_spazi s where s.project_id = p_id and s.spazio = p_spazio) then return true; end if;
  select h.revisione into v_rev from public.stageplot_schede h where h.project_id = p_id for update;   -- serializza i riempimenti dello stesso progetto
  if exists (select 1 from public.stageplot_spazi s where s.project_id = p_id and s.spazio = p_spazio) then return true; end if;
  select z.testo into v_t from public.stageplot_scheda_sezioni z where z.project_id = p_id and z.sezione = p_spazio;
  begin
    v_dati := case p_spazio when 'scaletta' then public.sp_da_testo_scaletta(v_t) else public.sp_da_testo_organico(v_t) end;
  exception when sqlstate 'SP001' then v_dati := jsonb_build_object(v_chiave, '[]'::jsonb); end;
  if jsonb_array_length(v_dati -> v_chiave) = 0 then
    select p.data into v_doc from public.stageplot_projects p where p.id = p_id;
    begin
      v_dati := case p_spazio when 'scaletta' then public.sp_da_doc_scaletta(v_doc) else public.sp_da_doc_organico(v_doc) end;
    exception when sqlstate 'SP001' then v_dati := jsonb_build_object(v_chiave, '[]'::jsonb); end;
  end if;
  if jsonb_array_length(v_dati -> v_chiave) = 0 then
    insert into public.stageplot_spazi (project_id, spazio, user_id, dati, versione, aggiornato_da) values (p_id, p_spazio, p_uid, v_dati, 1, 'riempimento');
    return true;
  end if;
  update public.stageplot_schede h set revisione = h.revisione + 1 where h.project_id = p_id returning h.revisione into v_rev;
  perform public.sp_applica_spazio(p_id, p_uid, p_spazio, v_dati, v_rev, 'riempimento', null, 'riempimento');
  if p_spazio = 'organico' then perform public.sp_riallinea(p_id, p_uid, v_rev, 'riempimento', null); end if;
  return true;
end $$;

-- ═══════════════════════════════════════════════ 7. lettura e operazioni con versione
create or replace function public.sp_leggi_per(p_uid uuid, p_id uuid, p_spazio text, p_tel boolean default false)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_s public.stageplot_spazi%rowtype; v_rev integer; v_org jsonb; v_voci jsonb; v_max integer; v_brani integer; v_tot integer; v_conti jsonb;
begin
  if not public.sp_attivo() then return jsonb_build_object('ok', false, 'errore', 'spazi_spenti'); end if;
  if p_spazio is null or p_spazio not in ('scaletta', 'organico') then
    return jsonb_build_object('ok', false, 'errore', 'forma_non_valida', 'elenco', jsonb_build_array('spazio: «scaletta» o «organico»'));
  end if;
  if not public.sp_assicura(p_uid, p_id, p_spazio) then return jsonb_build_object('ok', false, 'errore', 'non_trovato'); end if;
  select * into v_s from public.stageplot_spazi s where s.project_id = p_id and s.spazio = p_spazio;
  select h.revisione into v_rev from public.stageplot_schede h where h.project_id = p_id;
  if p_spazio = 'scaletta' then
    select s.dati into v_org from public.stageplot_spazi s where s.project_id = p_id and s.spazio = 'organico';
    select coalesce(jsonb_agg(z.v order by z.o), '[]'::jsonb), coalesce(max(z.m), 0), count(*) filter (where z.v ->> 'tipo' in ('brano', 'bis')), count(*)::integer
      into v_voci, v_max, v_brani, v_tot
      from (select x.o, x.val || jsonb_build_object('microfoni', public.sp_microfoni(x.val, v_org)) ||
                   case when x.val ->> 'tipo' in ('brano', 'bis') then jsonb_build_object('n', count(*) filter (where x.val ->> 'tipo' in ('brano', 'bis')) over (order by x.o)) else '{}'::jsonb end as v,
                   public.sp_microfoni(x.val, v_org) as m
              from jsonb_array_elements(v_s.dati -> 'voci') with ordinality x(val, o)) z;
    return jsonb_build_object('ok', true, 'id', p_id, 'spazio', 'scaletta', 'versione', v_s.versione, 'revisione', v_rev, 'aggiornato_il', v_s.aggiornato_il, 'aggiornato_da', v_s.aggiornato_da,
      'brani', v_brani, 'momenti', v_tot, 'max_microfoni', v_max, 'organico_presente', v_org is not null, 'telefoni_oscurati', not coalesce(p_tel, false),
      'voci', case when coalesce(p_tel, false) then v_voci else public.sp_maschera_json(v_voci) end);
  end if;
  select jsonb_build_object('persone', coalesce(sum(coalesce((z.p ->> 'quanti')::integer, 1)) filter (where coalesce(z.p ->> 'stato', 'confermato') <> 'assente'), 0),
                            'con_posto', coalesce(sum(coalesce((z.p ->> 'quanti')::integer, 1)) filter (where coalesce(z.p ->> 'stato', 'confermato') <> 'assente' and z.p ? 'posto'), 0),
                            'senza_posto', coalesce(sum(coalesce((z.p ->> 'quanti')::integer, 1)) filter (where coalesce(z.p ->> 'stato', 'confermato') <> 'assente' and not (z.p ? 'posto')), 0),
                            'da_chiarire', count(*) filter (where z.p ->> 'stato' = 'da_chiarire'), 'assenti', count(*) filter (where z.p ->> 'stato' = 'assente'))
    into v_conti from jsonb_array_elements(v_s.dati -> 'persone') z(p);
  return jsonb_build_object('ok', true, 'id', p_id, 'spazio', 'organico', 'versione', v_s.versione, 'revisione', v_rev, 'aggiornato_il', v_s.aggiornato_il, 'aggiornato_da', v_s.aggiornato_da,
    'conti', v_conti, 'telefoni_oscurati', not coalesce(p_tel, false),
    'persone', case when coalesce(p_tel, false) then v_s.dati -> 'persone' else public.sp_maschera_json(v_s.dati -> 'persone') end);
end $$;

-- posizione (1-based) dell'elemento con quell'id in un elenco; 0 = non c'è
create or replace function public.sp_pos(p_arr jsonb, p_id text)
returns integer language sql immutable set search_path = '' as $$
  select coalesce((select z.o::integer from jsonb_array_elements(p_arr) with ordinality z(val, o) where z.val ->> 'id' = p_id limit 1), 0)
$$;
create or replace function public.sp_inserisci(p_arr jsonb, p_el jsonb, p_dopo integer)
returns jsonb language sql immutable set search_path = '' as $$
  select coalesce((select jsonb_agg(z.val order by z.o) from jsonb_array_elements(p_arr) with ordinality z(val, o) where z.o <= p_dopo), '[]'::jsonb)
         || jsonb_build_array(p_el)
         || coalesce((select jsonb_agg(z.val order by z.o) from jsonb_array_elements(p_arr) with ordinality z(val, o) where z.o > p_dopo), '[]'::jsonb)
$$;
-- il numero più alto fra gli id («s…»/«p…») di un elenco
create or replace function public.sp_max_id(p_arr jsonb)
returns integer language sql immutable set search_path = '' as $$
  select coalesce(max(substr(z.val ->> 'id', 2)::integer) filter (where (z.val ->> 'id') ~ '^[sp][0-9]{1,6}$'), 0)
    from jsonb_array_elements(case when jsonb_typeof(p_arr) = 'array' then p_arr else '[]'::jsonb end) z(val)
$$;
-- dà gli id mancanti agli oggetti di un elenco, di seguito da p_da + 1 (il contatore non torna mai indietro: lo tiene il chiamante)
create or replace function public.sp_id_mancanti(p_arr jsonb, p_pref text, p_da integer)
returns jsonb language sql immutable set search_path = '' as $$
  select coalesce(jsonb_agg(case when jsonb_typeof(z.val) = 'object' and (not (z.val ? 'id') or jsonb_typeof(z.val -> 'id') = 'null')
                                 then z.val || jsonb_build_object('id', p_pref || (p_da + z.k)) else z.val end order by z.o), '[]'::jsonb)
    from (select x.val, x.o, count(*) filter (where jsonb_typeof(x.val) = 'object' and (not (x.val ? 'id') or jsonb_typeof(x.val -> 'id') = 'null')) over (order by x.o) as k
            from jsonb_array_elements(p_arr) with ordinality x(val, o)) z
$$;
create or replace function public.sp_togli(p_arr jsonb, p_id text)
returns jsonb language sql immutable set search_path = '' as $$
  select coalesce((select jsonb_agg(z.val order by z.o) from jsonb_array_elements(p_arr) with ordinality z(val, o) where z.val ->> 'id' is distinct from p_id), '[]'::jsonb)
$$;

create or replace function public.sp_modifica_per(p_uid uuid, p_id uuid, p_spazio text, p_operazioni jsonb, p_versione integer, p_fonte text, p_client text, p_puo boolean, p_tel boolean default false)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_ch text := case p_spazio when 'scaletta' then 'voci' else 'persone' end; v_el text := case p_spazio when 'scaletta' then 'voce' else 'persona' end;
  v_rev integer; v_ver integer; v_dati jsonb; v_lista jsonb; v_new jsonb; v_org jsonb; v_ids text[]; op jsonb; v_op text; el jsonb; v_pos integer; v_tx text; v_nuova integer; v_msg text; r jsonb; v_id text; v_n integer; v_ult integer; v_pref text := case p_spazio when 'scaletta' then 's' else 'p' end;
begin
  if not public.sp_attivo() then return jsonb_build_object('ok', false, 'errore', 'spazi_spenti'); end if;
  if p_spazio is null or p_spazio not in ('scaletta', 'organico') then
    return jsonb_build_object('ok', false, 'errore', 'forma_non_valida', 'elenco', jsonb_build_array('spazio: «scaletta» o «organico»'));
  end if;
  if not public.sp_assicura(p_uid, p_id, p_spazio) then return jsonb_build_object('ok', false, 'errore', 'non_trovato'); end if;
  if not coalesce(p_puo, false) then return jsonb_build_object('ok', false, 'errore', 'scrittura_non_permessa'); end if;
  if p_versione is null or p_versione < 1 then return jsonb_build_object('ok', false, 'errore', 'forma_non_valida', 'elenco', jsonb_build_array('versione: serve la versione letta')); end if;
  if jsonb_typeof(p_operazioni) is distinct from 'array' or jsonb_array_length(p_operazioni) not between 1 and 50 then
    return jsonb_build_object('ok', false, 'errore', 'forma_non_valida', 'elenco', jsonb_build_array('operazioni: da 1 a 50'));
  end if;
  select h.revisione into v_rev from public.stageplot_schede h where h.project_id = p_id for update;
  select s.versione, s.dati, s.ultimo_n into v_ver, v_dati, v_ult from public.stageplot_spazi s where s.project_id = p_id and s.spazio = p_spazio for update;
  if v_ver <> p_versione then
    return jsonb_build_object('ok', false, 'errore', 'versione_cambiata', 'spazio', p_spazio, 'versione_attuale', v_ver, 'dati_attuali', case when coalesce(p_tel, false) then v_dati else public.sp_maschera_json(v_dati) end);
  end if;
  v_lista := v_dati -> v_ch;
  v_n := greatest(v_ult, public.sp_max_id(v_lista));   -- mai un id già dato, nemmeno a un elemento tolto
  begin
    for op in select z.val from jsonb_array_elements(p_operazioni) with ordinality z(val, o) order by z.o loop
      if jsonb_typeof(op) is distinct from 'object' or jsonb_typeof(op -> 'op') is distinct from 'string' then raise exception 'operazione: attesa {"op": …}' using errcode = 'SP001'; end if;
      v_op := op ->> 'op';
      if v_op = 'aggiungi' then
        el := op -> v_el;
        if jsonb_typeof(el) is distinct from 'object' then raise exception 'aggiungi: serve «%» (oggetto)', v_el using errcode = 'SP001'; end if;
        if not (el ? 'id') or jsonb_typeof(el -> 'id') = 'null' then
          v_n := v_n + 1; el := el || jsonb_build_object('id', v_pref || v_n);
        elsif jsonb_typeof(el -> 'id') = 'string' and (el ->> 'id') ~ '^[sp][0-9]{1,6}$' and public.sp_pos(v_lista, el ->> 'id') = 0 then
          if substr(el ->> 'id', 2)::integer <= v_n then raise exception 'aggiungi: id % già usato in passato (i numeri non si riusano)', left(el ->> 'id', 12) using errcode = 'SP001'; end if;
          v_n := substr(el ->> 'id', 2)::integer;
        end if;
        if op ? 'dopo' and jsonb_typeof(op -> 'dopo') <> 'null' then
          v_pos := case when op ->> 'dopo' = 'inizio' then 0 else public.sp_pos(v_lista, op ->> 'dopo') end;
          if v_pos = 0 and op ->> 'dopo' <> 'inizio' then raise exception 'aggiungi: «dopo» %: id non trovato', left(op ->> 'dopo', 12) using errcode = 'SP001'; end if;
        else v_pos := jsonb_array_length(v_lista); end if;
        v_lista := public.sp_inserisci(v_lista, el, v_pos);
      elsif v_op = 'togli' then
        v_id := op ->> 'id';
        if v_id is null or public.sp_pos(v_lista, v_id) = 0 then raise exception 'togli: id % non trovato', left(coalesce(v_id, ''), 12) using errcode = 'SP001'; end if;
        v_lista := public.sp_togli(v_lista, v_id);
      elsif v_op = 'sposta' and p_spazio = 'scaletta' then
        v_id := op ->> 'id';
        if v_id is null or public.sp_pos(v_lista, v_id) = 0 then raise exception 'sposta: id % non trovato', left(coalesce(v_id, ''), 12) using errcode = 'SP001'; end if;
        if op ->> 'dopo' = v_id then raise exception 'sposta: «dopo» non può essere lo stesso momento' using errcode = 'SP001'; end if;
        el := v_lista -> (public.sp_pos(v_lista, v_id) - 1);
        v_lista := public.sp_togli(v_lista, v_id);
        if op ? 'dopo' and jsonb_typeof(op -> 'dopo') <> 'null' then
          v_pos := case when op ->> 'dopo' = 'inizio' then 0 else public.sp_pos(v_lista, op ->> 'dopo') end;
          if v_pos = 0 and op ->> 'dopo' <> 'inizio' then raise exception 'sposta: «dopo» %: id non trovato', left(op ->> 'dopo', 12) using errcode = 'SP001'; end if;
        else v_pos := jsonb_array_length(v_lista); end if;
        v_lista := public.sp_inserisci(v_lista, el, v_pos);
      elsif v_op = 'cambia' then
        v_id := op ->> 'id';
        if v_id is null or public.sp_pos(v_lista, v_id) = 0 then raise exception 'cambia: id % non trovato', left(coalesce(v_id, ''), 12) using errcode = 'SP001'; end if;
        if jsonb_typeof(op -> 'campi') is distinct from 'object' then raise exception 'cambia: servono i «campi» (oggetto)' using errcode = 'SP001'; end if;
        if op -> 'campi' ? 'id' then raise exception 'cambia: l''id non si cambia' using errcode = 'SP001'; end if;
        v_pos := public.sp_pos(v_lista, v_id);
        el := jsonb_strip_nulls((v_lista -> (v_pos - 1)) || (op -> 'campi'));   -- null = toglie il campo
        v_lista := public.sp_inserisci(public.sp_togli(v_lista, v_id), el, v_pos - 1);
      elsif v_op = 'sostituisci_tutto' then
        if jsonb_typeof(op -> v_ch) is distinct from 'array' then raise exception 'sostituisci_tutto: serve «%» (elenco)', v_ch using errcode = 'SP001'; end if;
        if exists (select 1 from jsonb_array_elements(op -> v_ch) z(val) where jsonb_typeof(z.val) = 'object' and jsonb_typeof(z.val -> 'id') = 'string' and (z.val ->> 'id') ~ '^[sp][0-9]{1,6}$'
                      and public.sp_pos(v_lista, z.val ->> 'id') = 0 and substr(z.val ->> 'id', 2)::integer <= v_n) then
          raise exception 'sostituisci_tutto: un id nuovo è già stato usato in passato (i numeri non si riusano)' using errcode = 'SP001';
        end if;
        v_n := greatest(v_n, public.sp_max_id(op -> v_ch));
        v_lista := public.sp_id_mancanti(op -> v_ch, v_pref, v_n);
        v_n := greatest(v_n, public.sp_max_id(v_lista));
      elsif v_op = 'importa' and p_spazio = 'organico' then
        if jsonb_typeof(op -> 'righe') is distinct from 'array' or jsonb_array_length(op -> 'righe') > 300 then raise exception 'importa: «righe» è un elenco di al massimo 300 {ruolo, nome}' using errcode = 'SP001'; end if;
        for r in select z.val from jsonb_array_elements(op -> 'righe') with ordinality z(val, o) order by z.o loop
          if jsonb_typeof(r) is distinct from 'object' or exists (select 1 from jsonb_object_keys(r) k where k not in ('ruolo', 'nome')) then raise exception 'importa: ogni riga è {ruolo, nome}' using errcode = 'SP001'; end if;
          v_tx := public.sp_pulito(r -> 'nome');
          v_n := v_n + 1;
          v_lista := v_lista || jsonb_build_array(jsonb_strip_nulls(jsonb_build_object('id', 'p' || v_n, 'ruolo', r -> 'ruolo',
            'nome', case when v_tx in ('', '—', '–', '-') or lower(v_tx) = 'da chiarire' or v_tx = E'\x01' then null else r -> 'nome' end,
            'stato', case when v_tx in ('', '—', '–', '-') or lower(v_tx) = 'da chiarire' then 'da_chiarire' else 'confermato' end)));
        end loop;
      else raise exception 'operazione «%» non ammessa per %', left(v_op, 24), p_spazio using errcode = 'SP001';
      end if;
    end loop;
    -- la forma intera, ogni volta (anche dopo tutte le operazioni): chi sbaglia non scrive niente
    if p_spazio = 'scaletta' then
      select s.dati into v_org from public.stageplot_spazi s where s.project_id = p_id and s.spazio = 'organico';
      v_ids := coalesce((select array_agg(z.p ->> 'id') from jsonb_array_elements(coalesce(v_org -> 'persone', '[]'::jsonb)) z(p)), '{}');
      v_new := public.sp_scaletta_norm(jsonb_build_object('voci', v_lista), v_ids);
      v_new := public.sp_compone_nomi(v_new, v_org);
      v_tx := public.sp_scaletta_md(v_new, v_org);
    else
      v_new := public.sp_organico_norm(jsonb_build_object('persone', v_lista));
      v_tx := public.sp_organico_md(v_new);
    end if;
    if char_length(v_tx) > 20000 then raise exception 'testo: la copia nella scheda supererebbe 20000 caratteri' using errcode = 'SP001'; end if;
    -- chiave e token leggono i testi OSCURATI («••• 4567»): se li riscrivessero, i numeri veri andrebbero persi (come per la scheda: «contiene numeri oscurati»)
    if not coalesce(p_tel, false) and public.sp_conta_oscurati(v_new) > public.sp_conta_oscurati(v_dati) then
      raise exception 'dati: contengono testi oscurati (•••) letti senza i telefoni: scrivi solo i campi che cambiano, o i numeri veri' using errcode = 'SP001';
    end if;
  exception when sqlstate 'SP001' then
    get stacked diagnostics v_msg = message_text;
    return jsonb_build_object('ok', false, 'errore', 'forma_non_valida', 'elenco', to_jsonb(string_to_array(v_msg, E'\n')));
  end;
  if v_new = v_dati then return jsonb_build_object('ok', true, 'nessun_cambiamento', true, 'versione', v_ver, 'revisione', v_rev); end if;
  update public.stageplot_schede h set revisione = h.revisione + 1 where h.project_id = p_id returning h.revisione into v_rev;
  v_nuova := public.sp_applica_spazio(p_id, p_uid, p_spazio, v_new, v_rev, p_fonte, p_client, 'scrittura');
  update public.stageplot_spazi s set ultimo_n = greatest(s.ultimo_n, v_n) where s.project_id = p_id and s.spazio = p_spazio;   -- anche gli id dati e poi tolti nello stesso lotto
  if p_spazio = 'organico' then perform public.sp_riallinea(p_id, p_uid, v_rev, p_fonte, p_client); end if;
  return jsonb_build_object('ok', true, 'spazio', p_spazio, 'versione', v_nuova, 'revisione', v_rev, v_ch, case when coalesce(p_tel, false) then v_new -> v_ch else public.sp_maschera_json(v_new -> v_ch) end);
end $$;

-- ═══════════════════════════════════════════════ 8. le funzioni della scheda, dalla loro ULTIMA definizione + la modifica per gli spazi
-- sch_aggiorna_per (0116): su scaletta/organico, con lo spazio presente e l'interruttore acceso → `spazio_dedicato`
create or replace function public.sch_aggiorna_per(p_uid uuid, p_id uuid, p_sezione text, p_testo text, p_versione integer, p_fonte text, p_client text, p_puo boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_sez text := public.sch_sezione(p_sezione); v_t text; v_e text[]; v_rev integer; v_ver integer; v_old text; v_nuova integer;
begin
  if v_sez is null then return jsonb_build_object('ok', false, 'errore', 'forma_non_valida', 'elenco', jsonb_build_array('sezione sconosciuta')); end if;
  if not public.sch_assicura(p_uid, p_id) then return jsonb_build_object('ok', false, 'errore', 'non_trovato'); end if;
  if not coalesce(p_puo, false) then return jsonb_build_object('ok', false, 'errore', 'scrittura_non_permessa'); end if;
  -- spazi dedicati: la sezione è lo specchio di uno spazio dedicato → si scrive nello spazio (mai una scrittura persa in silenzio)
  if v_sez in ('scaletta', 'organico') and public.sp_attivo()
     and exists (select 1 from public.stageplot_spazi z where z.project_id = p_id and z.spazio = v_sez) then
    return jsonb_build_object('ok', false, 'errore', 'spazio_dedicato', 'spazio', v_sez, 'usa', 'modifica_' || v_sez);
  end if;
  if p_versione is null or p_versione < 1 then return jsonb_build_object('ok', false, 'errore', 'forma_non_valida', 'elenco', jsonb_build_array('versione: serve la versione letta')); end if;
  v_t := public.sch_pulisci(p_testo);
  v_e := public.sch_errori(v_sez, case when p_testo is null then null else v_t end);
  if cardinality(v_e) > 0 then return jsonb_build_object('ok', false, 'errore', 'forma_non_valida', 'elenco', to_jsonb(v_e), 'formato', public.sch_modello(v_sez)); end if;
  select s.revisione into v_rev from public.stageplot_schede s where s.project_id = p_id for update;
  select z.versione, z.testo into v_ver, v_old from public.stageplot_scheda_sezioni z where z.project_id = p_id and z.sezione = v_sez for update;
  if v_ver <> p_versione then
    return jsonb_build_object('ok', false, 'errore', 'versione_cambiata', 'sezione', v_sez, 'versione_attuale', v_ver, 'testo_attuale', public.sch_maschera(v_old));
  end if;
  if v_t = v_old then return jsonb_build_object('ok', true, 'nessun_cambiamento', true, 'versione', v_ver, 'revisione', v_rev); end if;
  update public.stageplot_schede s set revisione = s.revisione + 1 where s.project_id = p_id returning s.revisione into v_rev;
  v_nuova := public.sch_applica(p_id, p_uid, v_sez, v_t, v_rev, 'scrittura', p_fonte, p_client);
  return jsonb_build_object('ok', true, 'sezione', v_sez, 'versione', v_nuova, 'revisione', v_rev);
end $$;

-- sch_leggi_per (0116): in più, per le sezioni-specchio, `spazio` e `derivata: true` (la lettura ne avverte: non si scrive lì)
create or replace function public.sch_leggi_per(p_uid uuid, p_id uuid, p_sezione text, p_tel boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_sez text; v_rev integer; v_tit text; v_sp boolean := public.sp_attivo();
begin
  if p_sezione is not null then
    v_sez := public.sch_sezione(p_sezione);
    if v_sez is null then return jsonb_build_object('ok', false, 'errore', 'forma_non_valida', 'elenco', jsonb_build_array('sezione sconosciuta')); end if;
  end if;
  if not public.sch_assicura(p_uid, p_id) then return jsonb_build_object('ok', false, 'errore', 'non_trovato'); end if;
  select s.revisione into v_rev from public.stageplot_schede s where s.project_id = p_id;
  select p.title into v_tit from public.stageplot_projects p where p.id = p_id;
  return jsonb_build_object('ok', true, 'id', p_id, 'progetto', v_tit, 'revisione', v_rev, 'telefoni_oscurati', not coalesce(p_tel, false),
    'sezioni', coalesce((select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
        'sezione', s.sezione, 'nome', public.sch_nome(s.sezione), 'versione', s.versione, 'aggiornato_il', s.aggiornato_il,
        'testo', case when coalesce(p_tel, false) then s.testo else public.sch_maschera(s.testo) end,
        'formato', case when s.testo = '' then public.sch_modello(s.sezione) end,
        'spazio', case when v_sp and exists (select 1 from public.stageplot_spazi z where z.project_id = p_id and z.spazio = s.sezione) then s.sezione end,
        'derivata', case when v_sp and exists (select 1 from public.stageplot_spazi z where z.project_id = p_id and z.spazio = s.sezione) then true end)) order by public.sch_ordine(s.sezione))
      from public.stageplot_scheda_sezioni s where s.project_id = p_id and (v_sez is null or s.sezione = v_sez)), '[]'::jsonb));
end $$;

-- sch_ripristina_per (0117): le sezioni-specchio con lo spazio presente riportano anche i DATI (e lo specchio si rigenera)
create or replace function public.sch_ripristina_per(p_uid uuid, p_id uuid, p_revisione integer, p_sezione text, p_fonte text, p_client text, p_puo boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_sez text; v_rev integer; v_target text; v_cur text; v_camb text[] := '{}'; v_out jsonb := '[]'::jsonb; v_nuova integer; s text;
  v_att boolean := public.sp_attivo(); v_sp boolean; v_td jsonb; v_cd jsonb; v_org jsonb;
begin
  if p_sezione is not null then
    v_sez := public.sch_sezione(p_sezione);
    if v_sez is null then return jsonb_build_object('ok', false, 'errore', 'forma_non_valida', 'elenco', jsonb_build_array('sezione sconosciuta')); end if;
  end if;
  if not public.sch_assicura(p_uid, p_id) then return jsonb_build_object('ok', false, 'errore', 'non_trovato'); end if;
  if not coalesce(p_puo, false) then return jsonb_build_object('ok', false, 'errore', 'scrittura_non_permessa'); end if;
  select h.revisione into v_rev from public.stageplot_schede h where h.project_id = p_id for update;
  if p_revisione is null or p_revisione < 1 or p_revisione > v_rev then
    return jsonb_build_object('ok', false, 'errore', 'revisione_non_trovata', 'revisione_attuale', v_rev);
  end if;
  foreach s in array array['info','convocazioni','organico','logistica','pasti','scaletta','mixerini','note','post_concerto'] loop
    if v_sez is not null and s <> v_sez then continue; end if;
    v_sp := v_att and s in ('scaletta', 'organico') and exists (select 1 from public.stageplot_spazi z where z.project_id = p_id and z.spazio = s);
    if v_sp then
      select z.dati into v_cd from public.stageplot_spazi z where z.project_id = p_id and z.spazio = s for update;
      v_td := public.sp_dati_a(p_id, s, p_revisione);
      if v_td is distinct from v_cd then v_camb := v_camb || s; end if;
      continue;
    end if;
    select z.testo into v_cur from public.stageplot_scheda_sezioni z where z.project_id = p_id and z.sezione = s for update;
    v_target := coalesce((select h.testo from public.stageplot_scheda_storico h where h.project_id = p_id and h.sezione = s and h.revisione <= p_revisione order by h.revisione desc limit 1), '');
    if v_target is distinct from v_cur then v_camb := v_camb || s; end if;
  end loop;
  if cardinality(v_camb) = 0 then return jsonb_build_object('ok', true, 'nessun_cambiamento', true, 'revisione', v_rev); end if;
  update public.stageplot_schede h set revisione = h.revisione + 1 where h.project_id = p_id returning h.revisione into v_rev;
  foreach s in array v_camb loop
    v_sp := v_att and s in ('scaletta', 'organico') and exists (select 1 from public.stageplot_spazi z where z.project_id = p_id and z.spazio = s);
    if v_sp then
      v_td := public.sp_dati_a(p_id, s, p_revisione);
      if s = 'scaletta' then   -- l'organico (già riportato: viene prima nell'elenco) decide quali id esistono
        select z.dati into v_org from public.stageplot_spazi z where z.project_id = p_id and z.spazio = 'organico';
        v_td := public.sp_refs_pulisci(v_td, v_org);
      end if;
      v_nuova := public.sp_applica_spazio(p_id, p_uid, s, v_td, v_rev, p_fonte, p_client, 'ripristino');
    else
      v_target := coalesce((select h.testo from public.stageplot_scheda_storico h where h.project_id = p_id and h.sezione = s and h.revisione <= p_revisione order by h.revisione desc limit 1), '');
      v_nuova := public.sch_applica(p_id, p_uid, s, v_target, v_rev, 'ripristino', p_fonte, p_client);
    end if;
    v_out := v_out || jsonb_build_array(jsonb_build_object('sezione', s, 'nome', public.sch_nome(s), 'versione', v_nuova));
  end loop;
  if 'organico' = any (v_camb) and not ('scaletta' = any (v_camb)) then perform public.sp_riallinea(p_id, p_uid, v_rev, p_fonte, p_client); end if;
  return jsonb_build_object('ok', true, 'revisione', v_rev, 'ripristinate_a', p_revisione, 'sezioni', v_out);
end $$;

-- ═══════════════════════════════════════════════ 9. porte: chiave `spk_`, token OAuth, app (stesso schema della scheda)
create or replace function public.mcp_spazio_leggi(p_chiave text, p_id uuid, p_spazio text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_a jsonb; v_uid uuid;
begin
  v_a := public.mcp_chiave_apri(p_chiave);
  if (v_a ->> 'ok')::boolean is not true then return v_a; end if;
  v_uid := (v_a ->> 'user_id')::uuid;
  return public.sp_leggi_per(v_uid, p_id, p_spazio);
end $$;

create or replace function public.mcp_utente_spazio_leggi(p_id uuid, p_spazio text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_a jsonb; v_uid uuid;
begin
  v_a := public.mcp_utente_apri();
  if (v_a ->> 'ok')::boolean is not true then return v_a; end if;
  v_uid := (v_a ->> 'user_id')::uuid;
  return public.sp_leggi_per(v_uid, p_id, p_spazio);
end $$;

create or replace function public.spazio_leggi(p_id uuid, p_spazio text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := public.mcp_uid_app();
begin
  if v_uid is null then return jsonb_build_object('ok', false, 'errore', 'non_autenticato'); end if;
  return public.sp_leggi_per(v_uid, p_id, p_spazio, true);   -- l'app è del proprietario: telefoni interi, come la scheda
end $$;

create or replace function public.mcp_spazio_modifica(p_chiave text, p_id uuid, p_spazio text, p_operazioni jsonb, p_versione integer)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_a jsonb; v_uid uuid; v_r jsonb;
begin
  v_a := public.mcp_chiave_apri(p_chiave);
  if (v_a ->> 'ok')::boolean is not true then return v_a; end if;
  v_uid := (v_a ->> 'user_id')::uuid;
  v_r := public.sp_modifica_per(v_uid, p_id, p_spazio, p_operazioni, p_versione, 'chiave', null, public.mcp_permesso(v_uid, null, p_chiave, 'scrittura'));
  perform public.mcp_peso_chiave(p_chiave, 1);
  return v_r;
end $$;

create or replace function public.mcp_utente_spazio_modifica(p_id uuid, p_spazio text, p_operazioni jsonb, p_versione integer)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_a jsonb; v_uid uuid; v_r jsonb; v_client text := (select auth.jwt()) ->> 'client_id';
begin
  v_a := public.mcp_utente_apri();
  if (v_a ->> 'ok')::boolean is not true then return v_a; end if;
  v_uid := (v_a ->> 'user_id')::uuid;
  v_r := public.sp_modifica_per(v_uid, p_id, p_spazio, p_operazioni, p_versione, 'mcp', v_client, public.mcp_permesso(v_uid, v_client, null, 'scrittura'));
  perform public.mcp_peso_utente(v_uid, 1);
  return v_r;
end $$;

create or replace function public.spazio_modifica(p_id uuid, p_spazio text, p_operazioni jsonb, p_versione integer)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := public.mcp_uid_app();
begin
  if v_uid is null then return jsonb_build_object('ok', false, 'errore', 'non_autenticato'); end if;
  return public.sp_modifica_per(v_uid, p_id, p_spazio, p_operazioni, p_versione, 'app', null, true, true);
end $$;

-- ═══════════════════════════════════════════════ 10. permessi
do $$
declare f record;
begin
  for f in select p.oid::regprocedure as sg from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'public' and p.proname like 'sp\_%' and p.proname not in ('sp_request_versions_guard', 'sp_requests_touch') loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sg);
    execute format('grant execute on function %s to service_role', f.sg);
  end loop;
end $$;
revoke all on function public.mcp_spazio_leggi(text, uuid, text) from public, anon, authenticated;
grant execute on function public.mcp_spazio_leggi(text, uuid, text) to anon, authenticated, service_role;   -- con la chiave `spk_`
revoke all on function public.mcp_utente_spazio_leggi(uuid, text) from public, anon, authenticated;
grant execute on function public.mcp_utente_spazio_leggi(uuid, text) to authenticated, service_role;   -- il cancello (0104) la lascia ai soli token con client_id
revoke all on function public.spazio_leggi(uuid, text) from public, anon, authenticated;
grant execute on function public.spazio_leggi(uuid, text) to authenticated, service_role;   -- app: sessione normale, i token OAuth sono respinti nel corpo
revoke all on function public.mcp_spazio_modifica(text, uuid, text, jsonb, integer) from public, anon, authenticated;
grant execute on function public.mcp_spazio_modifica(text, uuid, text, jsonb, integer) to anon, authenticated, service_role;   -- con la chiave `spk_`
revoke all on function public.mcp_utente_spazio_modifica(uuid, text, jsonb, integer) from public, anon, authenticated;
grant execute on function public.mcp_utente_spazio_modifica(uuid, text, jsonb, integer) to authenticated, service_role;   -- il cancello (0104) la lascia ai soli token con client_id
revoke all on function public.spazio_modifica(uuid, text, jsonb, integer) from public, anon, authenticated;
grant execute on function public.spazio_modifica(uuid, text, jsonb, integer) to authenticated, service_role;   -- app: sessione normale, i token OAuth sono respinti nel corpo

-- ═══════════════════════════════════════════════ 11. il cancello dei token OAuth: si AGGIUNGONO le due voci all'elenco che c'è (qualunque sia)
do $$
declare v text[]; x text;
begin
  v := sicurezza.oauth_ammessi();
  foreach x in array array['POST /rpc/mcp_utente_spazio_leggi', 'POST /rpc/mcp_utente_spazio_modifica'] loop
    if not (x = any (v)) then v := v || x; end if;
  end loop;
  execute format('create or replace function sicurezza.oauth_ammessi() returns text[] language sql immutable set search_path = '''' as $q$ select %L::text[] $q$', v);
end $$;

-- ═══════════════════════════════════════════════ 12. pulizia degli account «solo biglietteria»: guarda anche gli spazi (testo della 0116 + una riga)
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
$$;
