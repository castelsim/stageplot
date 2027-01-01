-- 0168 — Un pasto per alcune persone, SPENTO (31/12/2026). Specifica: analisi/2026-12-31_RUOLI_PROPOSTE/PROGETTO.md § 10 bis.
--
-- «sì, tocco i nomi di chi vede il pasto»: sull'invito «Pasti» ha tre posizioni (spento · solo dove è segnato · tutti). Gli inviti di oggi restano «tutti».
-- I segni stanno sull'invito (tolto e reinvitato riparte senza), li leggono il proprietario e il filtro (`_shared/condivisi.ts`), mai un altro invitato.
--
-- ORDINE DI PUBBLICAZIONE: db push, poi le funzioni `condiviso-leggi`, `condiviso-invita`, `app-leggi`, `app-scrivi`, `proposte`, e SOLO DOPO l'interruttore.
-- Una funzione vecchia ignora `pasti_solo` e mostrerebbe tutti i pasti.
-- ACCENSIONE IN PROVA:  update public.mcp_impostazioni set valore = 2 where chiave = 'condivisi_pasti';
-- SPEGNERE (non si segnano più nomi; chi è su «solo dove è segnato» ci resta):  update public.mcp_impostazioni set valore = 0 where chiave = 'condivisi_pasti';
-- Ritorno completo: PRIMA queste righe (a chi era su «solo» si spegne la parte Pasti, mai il contrario), poi si possono ripubblicare le funzioni vecchie.
-- Le due `update` si rilanciano SUBITO PRIMA di ripubblicare le funzioni vecchie: chi nel frattempo ha riavuto «Pasti» resta segnato come «solo».
-- Le funzioni ridefinite qui (cnd_dati, cnd_anteprima, cnd_miei_per, cnd_miei, cnd_chi, cnd_mail_prenota, prp_mie) tornano com'erano rilanciando 0163, 0166 e 0167.
--   RITORNO: update public.stageplot_condivisi set stato = 'tolto', versione = versione + 1, chiuso_il = now() where pasti_solo and stato in ('invitato', 'attivo') and public.cnd_parti(array_remove(parti, 'pasti')) is null;
--   RITORNO: update public.stageplot_condivisi set parti = public.cnd_parti(array_remove(parti, 'pasti')), versione = versione + 1 where pasti_solo and 'pasti' = any(parti) and public.cnd_parti(array_remove(parti, 'pasti')) is not null;
--   RITORNO: drop function public.account_cancella_passo_pasti(uuid, text);
--   RITORNO: delete from public.mcp_impostazioni where chiave = 'condivisi_pasti';
set lock_timeout = '5s';

-- ═══════════════════════════════════════════════ 1. colonne e interruttore
alter table public.stageplot_condivisi
  add column if not exists pasti_solo boolean not null default false,
  add column if not exists pasti_segnati jsonb not null default '[]'::jsonb check (jsonb_typeof(pasti_segnati) = 'array'),
  add column if not exists pasti_ristretti_il timestamptz;
insert into public.mcp_impostazioni (chiave, valore) values ('condivisi_pasti', 0) on conflict (chiave) do nothing;

-- 0 spento (di serie), 2 solo gli account in prova della condivisione, 1 tutti. Sempre dentro l'interruttore della condivisione
create or replace function public.cnd_pasti_attivo_per(p_titolare uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select public.cnd_attivo_per(p_titolare) and case coalesce((select i.valore from public.mcp_impostazioni i where i.chiave = 'condivisi_pasti'), 0)
           when 1 then true
           when 2 then exists (select 1 from public.stageplot_condivisi_prova a where a.user_id = p_titolare)
           else false end
$$;

-- gemella di `nomePasto` in _shared/condivisi.ts (stessi casi in supabase/tests/pasti/prova.ts): «Cena · 8», «Cena 17/01» e «la cena» sono «cena».
-- Il nome si salva già così, altrimenti togliere un segno scritto in un altro modo non lo toglierebbe
create or replace function public.cnd_pasto_nome(p text)
returns text language sql immutable set search_path = '' as $$
  select regexp_replace(btrim(regexp_replace(regexp_replace(regexp_replace(normalize(lower(
           regexp_replace(regexp_replace(translate(replace(coalesce(p, ''), '*', ''), U&'\00A0\2007\202F', '   '), '·\s*\d+\s*$', ''), '\d{1,2}/\d{1,2}(/\d{2,4})?', ' ', 'g')
         ), NFD), U&'[\0300-\036F]', '', 'g'), '([a-z])(\d)', '\1 \2', 'g'), '[^a-z0-9]+', ' ', 'g')), '^((pausa|la|il) )+', '')
$$;
-- «2027-01-17» o «17/01» → «17/01»; null se non è un giorno
create or replace function public.cnd_pasto_giorno(p text)
returns text language sql immutable set search_path = '' as $$
  select case when p ~ '^\d{4}-\d\d-\d\d$' then substr(p, 9, 2) || '/' || substr(p, 6, 2)
              when p ~ '(^|\D)\d{1,2}/\d{1,2}(\D|$)' then (select lpad(x[1], 2, '0') || '/' || lpad(x[2], 2, '0') from regexp_match(p, '(\d{1,2})/(\d{1,2})') x) end
$$;

create or replace function public.cnd_pasti_di(p_riga uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce((select jsonb_build_object('pasti_solo', c.pasti_solo, 'pasti_segnati', c.pasti_segnati) from public.stageplot_condivisi c where c.id = p_riga), '{}'::jsonb)
$$;

-- ═══════════════════════════════════════════════ 2. il proprietario: la posizione di «Pasti» e i nomi sul pasto
-- restringere e tornare a «tutti» si può sempre; accendere «solo» e segnare un nome vogliono l'interruttore
create or replace function public.cnd_pasti_solo(p_invito uuid, p_solo boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := public.mcp_uid_app(); c record;
begin
  if v_uid is null then return jsonb_build_object('ok', false, 'errore', 'non_autenticato'); end if;
  if p_solo is null then return jsonb_build_object('ok', false, 'errore', 'dati_non_validi'); end if;
  select x.id, x.project_id, x.pasti_solo into c from public.stageplot_condivisi x join public.stageplot_projects p on p.id = x.project_id
   where x.id = p_invito and p.user_id = v_uid and p.deleted_at is null and x.stato in ('invitato', 'attivo') for update of x;
  if c.id is null then return jsonb_build_object('ok', false, 'errore', 'non_trovato'); end if;
  if c.pasti_solo = p_solo then return jsonb_build_object('ok', true, 'solo', p_solo); end if;
  if p_solo and not public.cnd_pasti_attivo_per(v_uid) then return jsonb_build_object('ok', false, 'errore', 'spento'); end if;
  update public.stageplot_condivisi x set pasti_solo = p_solo, versione = x.versione + 1,
         pasti_ristretti_il = case when p_solo then clock_timestamp() else x.pasti_ristretti_il end where x.id = c.id;
  insert into public.stageplot_condivisi_eventi (condiviso_id, project_id, chi, cosa) values (c.id, c.project_id, v_uid, 'cambiato');
  return jsonb_build_object('ok', true, 'solo', p_solo);
end $$;

-- un tocco sul nome. `p_giorno` serve solo ai concerti di più giorni; togliendo senza giorno si tolgono tutti i pasti con quel nome
create or replace function public.cnd_pasto_vede(p_invito uuid, p_nome text, p_vede boolean, p_giorno text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := public.mcp_uid_app(); c record; v_nome text; v_giorno text; v_dopo jsonb;
begin
  if v_uid is null then return jsonb_build_object('ok', false, 'errore', 'non_autenticato'); end if;
  if p_vede is null or p_nome is null or char_length(p_nome) > 120 then return jsonb_build_object('ok', false, 'errore', 'dati_non_validi'); end if;
  v_nome := public.cnd_pasto_nome(p_nome);
  v_giorno := public.cnd_pasto_giorno(coalesce(p_giorno, p_nome));
  if v_nome = '' or char_length(v_nome) > 80 or (p_giorno is not null and v_giorno is null) then return jsonb_build_object('ok', false, 'errore', 'dati_non_validi'); end if;
  select x.id, x.project_id, x.pasti_solo, x.pasti_segnati into c from public.stageplot_condivisi x join public.stageplot_projects p on p.id = x.project_id
   where x.id = p_invito and p.user_id = v_uid and p.deleted_at is null and x.stato in ('invitato', 'attivo') for update of x;
  if c.id is null then return jsonb_build_object('ok', false, 'errore', 'non_trovato'); end if;
  if p_vede and not public.cnd_pasti_attivo_per(v_uid) then return jsonb_build_object('ok', false, 'errore', 'spento'); end if;
  select coalesce(jsonb_agg(z.v order by z.o), '[]'::jsonb) into v_dopo from jsonb_array_elements(c.pasti_segnati) with ordinality z(v, o)
   where not (z.v ->> 'nome' = v_nome and case when p_vede then z.v ->> 'giorno' is not distinct from v_giorno
                                                else v_giorno is null or z.v ->> 'giorno' is null or z.v ->> 'giorno' = v_giorno end);
  if p_vede then
    v_dopo := v_dopo || jsonb_build_array(jsonb_build_object('nome', v_nome, 'giorno', v_giorno));
    if jsonb_array_length(v_dopo) > 40 then return jsonb_build_object('ok', false, 'errore', 'troppi'); end if;
  end if;
  if v_dopo <> c.pasti_segnati then
    update public.stageplot_condivisi x set pasti_segnati = v_dopo, versione = x.versione + 1,
           pasti_ristretti_il = case when not p_vede and x.pasti_solo then clock_timestamp() else x.pasti_ristretti_il end where x.id = c.id;
    insert into public.stageplot_condivisi_eventi (condiviso_id, project_id, chi, cosa) values (c.id, c.project_id, v_uid, 'cambiato');
  end if;
  return jsonb_build_object('ok', true, 'segnati', v_dopo);
end $$;

-- ═══════════════════════════════════════════════ 3. chi legge: le stesse funzioni di prima (0163, 0167), con i segni
create or replace function public.cnd_dati(p_uid uuid, p_progetto uuid, p_come uuid default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_riga uuid := public.cnd_riga(p_uid, p_progetto, p_come); c record;
begin
  if v_riga is null then return jsonb_build_object('ok', false, 'errore', 'non_trovato'); end if;
  select x.livello, x.parti, x.ancora, x.ancora_gruppo into c from public.stageplot_condivisi x where x.id = v_riga;
  return public.cnd_corpo(p_progetto, c.livello, c.parti, c.ancora, c.ancora_gruppo, public.cnd_impronta(v_riga)) || public.cnd_pasti_di(v_riga);
end $$;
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
    return public.cnd_corpo(p_progetto, c.livello, v_parti, c.ancora, c.ancora_gruppo, 'anteprima') || jsonb_build_object('visto', public.cnd_visto(p_progetto, c.ancora, v_parti))
      || public.cnd_pasti_di(public.cnd_riga(p_uid, p_progetto, p_come));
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
    select m.cosa, m.creato_il, m.id, jsonb_build_object('id', case when m.cosa = 'invito' then m.id else m.project_id end, 'titolo', public.cnd_testo(p.title, 120), 'livello', m.livello, 'parti', to_jsonb(m.parti), 'pasti_solo', m.pasti_solo,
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
create or replace function public.cnd_chi(p_progetto uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_uid uuid := public.mcp_uid_app(); v_doc jsonb; v_out jsonb;
begin
  if v_uid is null then return jsonb_build_object('ok', false, 'errore', 'non_autenticato'); end if;
  select p.data into v_doc from public.stageplot_projects p where p.id = p_progetto and p.user_id = v_uid and p.deleted_at is null;
  if not found then return jsonb_build_object('ok', false, 'errore', 'non_trovato'); end if;
  select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'email', c.email, 'nome', case when c.stato = 'attivo' then public.cnd_titolare(c.user_id) ->> 'nome' end, 'livello', c.livello, 'parti', to_jsonb(c.parti), 'versione', c.versione,
           'pasti_solo', c.pasti_solo, 'pasti_segnati', c.pasti_segnati,
           'stato', case when c.stato = 'invitato' and c.scade_il <= now() then 'scaduto' else c.stato end,
           'creato_il', c.creato_il, 'scade_il', c.scade_il, 'risposto_il', c.risposto_il, 'chiuso_il', c.chiuso_il,
           -- quale versione vede (§ 6). `null` = la sua alternativa non c'è più: vede «sta sistemando il palco» e il titolare lo deve sapere
           'vede', case when c.stato in ('invitato', 'attivo') then (select case when s.x is null then null else (s.x - 'stato') - 'gruppo' end from (select public.cnd_scelta(v_doc, c.ancora, c.ancora_gruppo) x) s) end)
           order by c.creato_il desc, c.id), '[]'::jsonb) into v_out
    from (select * from public.stageplot_condivisi y where y.project_id = p_progetto order by (y.stato in ('invitato', 'attivo')) desc, y.creato_il desc limit 200) c;
  return jsonb_build_object('ok', true, 'attivo', public.cnd_attivo_per(v_uid), 'condivisi', v_out);
end $$;
-- al browser dell'invitato non si dice nemmeno che esiste «solo dove è segnato»
create or replace function public.cnd_miei()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v jsonb := public.cnd_miei_per(public.mcp_uid_app()); k text;
begin
  foreach k in array array['inviti', 'concerti'] loop
    if v ? k then v := jsonb_set(v, array[k], (select coalesce(jsonb_agg(((z.x - 'titolo') - 'luogo') - 'pasti_solo' order by z.o), '[]'::jsonb) from jsonb_array_elements(v -> k) with ordinality z(x, o))); end if;
  end loop;
  return v;
end $$;
-- le proprie proposte mandate prima che il proprietario restringesse: resta lo stato, non il contenuto
create or replace function public.prp_mie(p_uid uuid, p_progetto uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_err text := public.prp_errore(p_uid, p_progetto); v_out jsonb;
begin
  if v_err is not null then return jsonb_build_object('ok', false, 'errore', v_err); end if;
  select coalesce(jsonb_agg(case when m.parti <@ m.ora_vede and (not m.solo or m.ristretti is null or m.creata_il > m.ristretti)
             then jsonb_strip_nulls(jsonb_build_object('id', m.id, 'stato', m.stato, 'creata_il', m.creata_il, 'decisa_il', m.decisa_il, 'nome', m.nome, 'campi', to_jsonb(m.campi), 'voluto', m.voluto,
               'prima', (select coalesce(jsonb_object_agg(k.k, m.prima -> k.k), '{}'::jsonb) from unnest(m.campi) k(k) where m.prima ? k.k), 'messaggio', m.messaggio, 'altra_ora', m.altra_ora))
             else jsonb_strip_nulls(jsonb_build_object('id', m.id, 'stato', m.stato, 'creata_il', m.creata_il, 'decisa_il', m.decisa_il)) end order by m.creata_il desc), '[]'::jsonb) into v_out
    from (select x.*, c.parti as ora_vede, c.pasti_ristretti_il as ristretti, c.pasti_solo as solo from public.stageplot_proposte x join public.stageplot_condivisi c on c.id = x.condiviso_id
           where c.id = public.cnd_riga(p_uid, p_progetto, null) order by x.creata_il desc limit 100) m;
  return jsonb_build_object('ok', true, 'proposte', v_out);
end $$;

-- la mail d'invito (0166): anche lì il titolo passa dal filtro, che deve sapere se i pasti si vedono tutti
create or replace function public.cnd_mail_prenota(p_uid uuid, p_invito uuid)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare c record; v_imp text; v_riga bigint; v_ev jsonb;
begin
  select x.id, x.email, x.parti, x.scade_il, x.ancora, x.ancora_gruppo, x.pasti_solo, p.title, p.data, p.id as progetto into c
    from public.stageplot_condivisi x join public.stageplot_projects p on p.id = x.project_id
   where x.id = p_invito and p.user_id = p_uid and p.deleted_at is null and x.stato = 'invitato' and x.scade_il > now() and x.email is not null;
  if not found then return jsonb_build_object('ok', false, 'errore', 'non_trovato'); end if;
  if not public.cnd_mail_attiva_per(p_uid) then return jsonb_build_object('ok', false, 'errore', 'spento'); end if;
  v_imp := public.cnd_impronta_mail(c.email);
  perform pg_advisory_xact_lock(hashtextextended('cnd-mail', 0));   -- un invio alla volta: i tetti sono esatti
  if exists (select 1 from public.stageplot_mail_inviate i where (i.invito = p_invito or (i.titolare = p_uid and i.impronta = v_imp)) and i.esito <> 'fallita' and i.creata_il > now() - interval '10 minutes') then
    return jsonb_build_object('ok', false, 'errore', 'presto'); end if;
  -- per account e per sito contano anche i tentativi falliti: ognuno è costato una chiamata
  if (select count(*) from public.stageplot_mail_inviate i where i.titolare = p_uid and i.creata_il > now() - interval '1 day') >= 20
     or (select count(*) from public.stageplot_mail_inviate i where i.creata_il > now() - interval '1 day') >= 40 then
    return jsonb_build_object('ok', false, 'errore', 'troppe'); end if;
  -- tutto ciò che riguarda chi riceve: una risposta sola. L'indirizzo finisce scritto nella mail: solo segni da indirizzo vero, e niente punti nel «+qualcosa»
  if split_part(c.email, '@', 1) !~ '^[a-z0-9._+''-]+$' or split_part(c.email, '@', 1) ~ '\+.*\.'
     or exists (select 1 from public.stageplot_mail_no n where n.impronta = v_imp and (n.titolare is null or n.titolare = p_uid))
     or (select count(*) from public.stageplot_mail_inviate i where i.impronta = v_imp and i.esito <> 'fallita' and i.creata_il > now() - interval '1 day') >= 3 then
    return jsonb_build_object('ok', false, 'errore', 'destinatario'); end if;
  insert into public.stageplot_mail_inviate (invito, titolare, impronta) values (p_invito, p_uid, v_imp) returning id into v_riga;
  v_ev := public.cnd_evento(public.cnd_scelta(c.data, c.ancora, c.ancora_gruppo) -> 'stato',
                            (select s.testo from public.stageplot_scheda_sezioni s where s.project_id = c.progetto and s.sezione = 'info'));
  return jsonb_build_object('ok', true, 'riga', v_riga, 'email', c.email, 'chi', public.cnd_titolare(p_uid), 'titolo', public.cnd_testo(c.title, 120), 'data', v_ev -> 'data',
    'parti', to_jsonb(c.parti), 'pasti_solo', c.pasti_solo, 'scade_il', c.scade_il, 'basta', public.cnd_mail_codice(v_imp));
end $$;

-- ═══════════════════════════════════════════════ 3 bis. cancellazione dell'account (la 0165 trova questa dal nome)
-- i segni dicono a quali pasti andava la persona: escono da ogni suo invito, anche chiuso. Chi era su «solo» ci resta (l'invito si chiude comunque)
create or replace function public.account_cancella_passo_pasti(p_uid uuid, p_email text)
returns void language sql volatile security definer set search_path = '' as $$
  update public.stageplot_condivisi c set pasti_segnati = '[]'::jsonb where (c.user_id = p_uid or c.email = p_email) and c.pasti_segnati <> '[]'::jsonb
$$;

-- ═══════════════════════════════════════════════ 4. permessi (le funzioni ridefinite tengono i loro)
do $r$ declare f record; begin
  for f in select p.oid::regprocedure as firma, p.proname from pg_proc p where p.pronamespace = 'public'::regnamespace
              and p.proname in ('cnd_pasti_attivo_per', 'cnd_pasto_nome', 'cnd_pasto_giorno', 'cnd_pasti_di', 'cnd_pasti_solo', 'cnd_pasto_vede', 'account_cancella_passo_pasti') loop
    execute format('revoke all on function %s from public, anon, authenticated, service_role', f.firma);
    if f.proname in ('cnd_pasti_solo', 'cnd_pasto_vede') then execute format('grant execute on function %s to authenticated', f.firma); end if;
  end loop;
end $r$;
