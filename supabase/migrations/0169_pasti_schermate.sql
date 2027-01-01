-- 0169 — Un pasto per alcune persone: ciò che serve alle schermate (01/01/2027). Sta tutto dietro `condivisi_pasti` (0168), che resta SPENTO.
-- Specifica: analisi/2026-12-31_RUOLI_PROPOSTE/PROGETTO.md § 10 bis.
--
--   1. invito, cambio e anteprima portano già la posizione di «Pasti»: nessun istante in cui chi è su «dove è segnato» vede tutti i pasti, e la mail parte col titolo giusto;
--   2. un tocco sul nome, dal pasto: se quella persona aveva «Pasti» spento passa a «dove è segnato», e i segni di prima non tornano;
--   3. la rubrica e «Rifai l'invito» ricordano la posizione;
--   4. cancellato un pasto, o cambiato il suo nome, il segno cade: rifatto con lo stesso nome è un pasto nuovo e non lo vede nessuno. Vale da ogni porta, MCP compreso;
--   5. `cnd_miei` dice `pasti: true` solo a interruttore acceso per chi chiede: il sito disegna i nomi solo allora. Da spento la risposta è quella di prima;
--   6. a interruttore acceso la porta lo sa (`pasti_accesi`): a chi non vede nessun pasto dice la stessa cosa, che non ce ne siano o che non siano per lui.
--
-- Le firme di oggi non cambiano: quelle nuove hanno `p_solo` in più, senza valore di serie, e il sito di oggi non le chiama.
-- ORDINE DI PUBBLICAZIONE: db push, poi la funzione `condiviso-leggi`, poi il sito, e SOLO DOPO l'interruttore.
-- Ritorno completo: queste righe, poi si rilanciano 0166 (`cnd_rubrica`, `cnd_rubrica_visto`) e 0168 (`cnd_miei`, `cnd_pasti_di`).
--   RITORNO: drop trigger if exists cnd_pasti_spariti on public.stageplot_scheda_sezioni;
--   RITORNO: drop function public.cnd_pasti_spariti();
--   RITORNO: drop function public.cnd_pasto_scritto(jsonb, jsonb, text[]);
--   RITORNO: drop function public.cnd_pasti_scritti(text, text);
--   RITORNO: drop function public.cnd_pasto_quando(text);
--   RITORNO: drop function public.cnd_pasti_casa(uuid);
--   RITORNO: drop function public.cnd_invita(uuid, text, text, text[], text, boolean);
--   RITORNO: drop function public.cnd_cambia(uuid, text, text[], text, boolean);
--   RITORNO: drop function public.cnd_anteprima(uuid, uuid, text[], uuid, boolean);
--   RITORNO: drop function public.cnd_rubrica_salva(uuid, text, text, text[], boolean);
--   RITORNO: drop function public.cnd_pasto_tocca(uuid, jsonb, boolean);
set lock_timeout = '5s';

-- ═══════════════════════════════════════════════ 1. la rubrica ricorda la posizione di «Pasti»
alter table public.stageplot_collaboratori add column if not exists pasti_solo boolean not null default false;

create or replace function public.cnd_rubrica()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_uid uuid := public.mcp_uid_app(); v jsonb := '[]'::jsonb; v_su boolean;
begin
  if v_uid is null then return jsonb_build_object('ok', false, 'errore', 'non_autenticato'); end if;
  v_su := public.cnd_attivo_per(v_uid);
  if v_su then
    select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'nome', c.nome, 'email', c.email, 'parti', to_jsonb(c.parti), 'pasti_solo', c.pasti_solo) order by c.usato_il desc, c.nome, c.id), '[]'::jsonb) into v
      from public.stageplot_collaboratori c where c.user_id = v_uid;
  end if;
  return jsonb_build_object('ok', true, 'attivo', v_su, 'mail', public.cnd_mail_attiva_per(v_uid), 'collaboratori', v);
end $$;

-- «che cosa vedeva l'ultima volta» comprende la posizione. Con «Pasti» spento non c'è niente da ricordare
create or replace function public.cnd_rubrica_visto()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.email is not null and new.stato in ('invitato', 'attivo') then
    update public.stageplot_collaboratori c set parti = new.parti, pasti_solo = new.pasti_solo and 'pasti' = any(new.parti), usato_il = clock_timestamp()
      from public.stageplot_projects p where p.id = new.project_id and c.user_id = p.user_id and c.email = new.email;
  end if;
  return new;
end $$;
drop trigger if exists cnd_rubrica_visto on public.stageplot_condivisi;
create trigger cnd_rubrica_visto after insert or update of parti, pasti_solo on public.stageplot_condivisi for each row execute function public.cnd_rubrica_visto();

create or replace function public.cnd_rubrica_salva(p_id uuid, p_nome text, p_email text, p_parti text[], p_solo boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v jsonb := public.cnd_rubrica_salva(p_id, p_nome, p_email, p_parti);
begin
  if v -> 'ok' = 'true'::jsonb and p_solo is not null then
    update public.stageplot_collaboratori c set pasti_solo = p_solo and 'pasti' = any(coalesce(c.parti, '{}')) where c.id = (v ->> 'id')::uuid and c.user_id = public.mcp_uid_app();
  end if;
  return v;
end $$;

-- ═══════════════════════════════════════════════ 2. invito, cambio e anteprima con la posizione di «Pasti»
-- una chiamata = una transazione: fuori di qui nessuno vede il momento in mezzo. Se il secondo passo dice di no si torna indietro, e si risponde quel no
create or replace function public.cnd_invita(p_id uuid, p_email text, p_livello text, p_parti text[], p_visto text, p_solo boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v jsonb; v_s jsonb;
begin
  if p_solo is null then return jsonb_build_object('ok', false, 'errore', 'dati_non_validi'); end if;
  begin
    v := public.cnd_invita(p_id, p_email, p_livello, p_parti, p_visto);
    if v -> 'ok' is distinct from 'true'::jsonb or not p_solo then return v; end if;
    v_s := public.cnd_pasti_solo((v ->> 'id')::uuid, true);
    if v_s -> 'ok' is distinct from 'true'::jsonb then raise exception using errcode = 'CND01'; end if;
    return v;
  exception when sqlstate 'CND01' then return v_s;
  end;
end $$;
create or replace function public.cnd_cambia(p_id uuid, p_livello text, p_parti text[], p_visto text, p_solo boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v jsonb; v_s jsonb;
begin
  if p_solo is null then return jsonb_build_object('ok', false, 'errore', 'dati_non_validi'); end if;
  begin
    v := public.cnd_cambia(p_id, p_livello, p_parti, p_visto);
    if v -> 'ok' is distinct from 'true'::jsonb then return v; end if;
    v_s := public.cnd_pasti_solo(p_id, p_solo);
    if v_s -> 'ok' is distinct from 'true'::jsonb then raise exception using errcode = 'CND01'; end if;
    return v;
  exception when sqlstate 'CND01' then return v_s;
  end;
end $$;
-- «come lo vede», con la posizione scelta e non ancora salvata. Chi non è ancora invitato non ha segni: nessun pasto
create or replace function public.cnd_anteprima(p_uid uuid, p_progetto uuid, p_parti text[], p_come uuid, p_solo boolean)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v jsonb := public.cnd_anteprima(p_uid, p_progetto, p_parti, p_come);
begin
  if v -> 'ok' is distinct from 'true'::jsonb or p_solo is null then return v; end if;
  return jsonb_build_object('pasti_segnati', '[]'::jsonb) || v || jsonb_build_object('pasti_solo', p_solo, 'pasti_accesi', true);
end $$;

-- ═══════════════════════════════════════════════ 3. un tocco sul nome, dal pasto
-- `p_pasti` = lo stesso pasto com'è scritto negli Orari e in Pasti: [{"nome": "Cena", "giorno": "17/01"|null}], tutti o nessuno.
-- Chi aveva «Pasti» spento passa a «dove è segnato» e vede questo pasto solo. Chi li vede tutti non si tocca da qui: si cambia in «Condividi»
create or replace function public.cnd_pasto_tocca(p_invito uuid, p_pasti jsonb, p_vede boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := public.mcp_uid_app(); c record; z jsonb; v jsonb; v_casa text[]; v_resta jsonb;
begin
  if v_uid is null then return jsonb_build_object('ok', false, 'errore', 'non_autenticato'); end if;
  if p_vede is null or jsonb_typeof(p_pasti) is distinct from 'array' then return jsonb_build_object('ok', false, 'errore', 'dati_non_validi'); end if;
  if jsonb_array_length(p_pasti) not between 1 and 4 or exists (select 1 from jsonb_array_elements(p_pasti) x where jsonb_typeof(x) <> 'object' or jsonb_typeof(x -> 'nome') is distinct from 'string') then
    return jsonb_build_object('ok', false, 'errore', 'dati_non_validi'); end if;
  select x.id, x.project_id, x.parti, x.pasti_solo, x.pasti_segnati into c from public.stageplot_condivisi x join public.stageplot_projects p on p.id = x.project_id
   where x.id = p_invito and p.user_id = v_uid and p.deleted_at is null and x.stato in ('invitato', 'attivo') for update of x;
  if c.id is null then return jsonb_build_object('ok', false, 'errore', 'non_trovato'); end if;
  if 'pasti' = any(c.parti) and not c.pasti_solo then return jsonb_build_object('ok', false, 'errore', 'tutti'); end if;
  v_casa := public.cnd_pasti_casa(c.project_id);
  begin   -- interruttore, nomi e tetto li guarda `cnd_pasto_vede`: un suo no annulla anche questo
    if p_vede and not 'pasti' = any(c.parti) then
      update public.stageplot_condivisi x set parti = public.cnd_parti(x.parti || array['pasti']), pasti_solo = true, pasti_segnati = '[]'::jsonb, versione = x.versione + 1,
             pasti_ristretti_il = clock_timestamp() where x.id = c.id;
    end if;
    for z in select x from jsonb_array_elements(p_pasti) x loop
      v := public.cnd_pasto_vede(c.id, z ->> 'nome', p_vede, z ->> 'giorno');
      if v -> 'ok' is distinct from 'true'::jsonb then raise exception using errcode = 'CND01'; end if;
      -- un foglio rimasto aperto altrove: il pasto intanto è stato cancellato. Un segno senza pasto varrebbe per il prossimo con quel nome
      if p_vede and not exists (select 1 from public.cnd_pasti_scritti((select s.testo from public.stageplot_scheda_sezioni s where s.project_id = c.project_id and s.sezione = 'pasti'),
             (select s.testo from public.stageplot_scheda_sezioni s where s.project_id = c.project_id and s.sezione = 'convocazioni')) r
           where r.nome = public.cnd_pasto_nome(z ->> 'nome') or r.largo and starts_with(r.nome || ' ', public.cnd_pasto_nome(z ->> 'nome') || ' ')) then
        v := jsonb_build_object('ok', false, 'errore', 'pasto_sparito'); raise exception using errcode = 'CND01'; end if;
      -- tolta la cena di un altro giorno, resta il segno di quella del concerto (senza giorno): `cnd_pasto_vede` toglierebbe anche lui
      if not p_vede and z ->> 'giorno' is not null and not public.cnd_pasto_giorno(z ->> 'giorno') = any(v_casa) then
        select coalesce(jsonb_agg(x), '[]'::jsonb) into v_resta from jsonb_array_elements(c.pasti_segnati) x where x ->> 'nome' = public.cnd_pasto_nome(z ->> 'nome') and x ->> 'giorno' is null;
        if v_resta <> '[]'::jsonb then
          update public.stageplot_condivisi x set pasti_segnati = x.pasti_segnati || v_resta where x.id = c.id returning x.pasti_segnati into v_resta;
          v := v || jsonb_build_object('segnati', v_resta);
        end if;
      end if;
    end loop;
  exception when sqlstate 'CND01' then return v;
  end;
  return v;
end $$;

-- ═══════════════════════════════════════════════ 4. cancellato o rinominato il pasto, cade il segno
-- il giorno scritto in una riga: '' nessuno, '?' più d'uno. Un civico («via Roma 12/3»), una conferma o una scadenza («confermato il 12/01», «entro il 10/01») e un telefono non sono
-- il giorno del pasto: gemella di `pastoGiorno` (src/pasti-chi.js) e di `pulita` (condivisi.ts)
create or replace function public.cnd_pasto_quando(p text)
returns text language sql immutable set search_path = '' as $$
  select case count(distinct g.g) when 0 then '' when 1 then min(g.g) else '?' end
    from (select lpad(m[1], 2, '0') || '/' || lpad(m[2], 2, '0') as g from regexp_matches(regexp_replace(regexp_replace(regexp_replace(left(coalesce(p, ''), 4000), '(?<!\d)\d{4}-(\d\d)-(\d\d)(?!\d)', ' \2/\1 ', 'g'),
      '\m(?:(?:chiest|richiest|confermat|prenotat|sentit|aggiornat|chiamat)[oaie]|entro)\s+(?:il\s+)?\d{1,2}/\d{1,2}(?:/\d{2,4})?', ' ', 'gi'),
      '\m(?:via|viale|piazza|piazzale|corso|largo|vicolo)\s+[^,;|[:digit:]]{2,40},?\s*\d{1,4}/[a-z1-9](?![a-z[:digit:]])', ' ', 'gi'),
      '(?<!\d)(\d{1,2})/(\d{1,2})(?:/\d{2,4})?(?!\d)', 'g') m) g
$$;
-- i pasti scritti nella scheda, col loro nome e giorno: gemella di `pastiScritti` (src/pasti-chi.js). `giorno`: '' non detto, '?' scritto in un modo che non si legge (vale per tutti).
-- `largo`: una riga libera degli Orari, senza tabella («ore 20:00 cena al Faro»): comincia col nome, tolta l'ora. «Smontaggio dopo la cena» non è una cena
create or replace function public.cnd_pasti_scritti(p_pasti text, p_orari text)
returns table(nome text, giorno text, largo boolean) language plpgsql immutable set search_path = '' as $$
declare r text; c text[]; v_cosa integer := 2; v_chi integer := 3; v_sopra text := ''; v_et text; v_n text; v_c text; i integer;
  parole constant text := '\m(lunedi|martedi|mercoledi|giovedi|venerdi|sabato|domenica|lun|mar|mer|gio|ven|sab|dom|gennaio|febbraio|marzo|aprile|maggio|giugno|luglio|agosto|settembre|ottobre|novembre|dicembre|domani|dopodomani|ieri|[a-z]+day|tomorrow|january|february|march|april|may|june|july|august|september|october|november|december)\M|\d (st |nd |rd |th )?(of )?(genn?|febb?|mar|apr|magg?|giu|lug|ago|sett?|ott|nov|dic|jan|jun|jul|aug|sept?|oct|dec)\M|\m(jan|feb|mar|apr|jun|jul|aug|sept?|oct|nov|dec) \d';
begin
  foreach r in array regexp_split_to_array(coalesce(p_pasti, ''), '\n') loop
    v_et := substring(regexp_replace(btrim(r), '^[-*•]\s+', '') from '^([^:|]{1,60}):(?:\s|$)');
    nome := public.cnd_pasto_nome(v_et); largo := false;
    giorno := case when public.cnd_pasto_nome(r) ~ parole then '?' else public.cnd_pasto_quando(r) end;
    if nome <> '' then return next; end if;
  end loop;
  foreach r in array regexp_split_to_array(coalesce(p_orari, ''), '\n') loop
    if btrim(r) = '' then continue; end if;
    if btrim(r) !~ '^\|' then
      nome := regexp_replace(public.cnd_pasto_nome(r), '^(?:(?:ore|alle|dalle|h|la|il|pausa|\d+) )+', ''); giorno := '?'; largo := true;
      if nome <> '' then return next; end if;
      continue;
    end if;
    c := string_to_array(replace(regexp_replace(regexp_replace(btrim(r), '^\|', ''), '\|$', ''), '\|', chr(1)), '|');   -- «\|» è una barra scritta dentro una cella
    if not exists (select 1 from unnest(c) x where btrim(x) !~ '^:?-+:?$' and btrim(x) <> '') then continue; end if;
    if lower(btrim(c[1])) in ('ora', 'orario') and (select bool_or(lower(btrim(x)) = 'cosa') from unnest(c[2:]) x) then
      v_cosa := null; v_chi := null;
      for i in reverse array_length(c, 1) .. 1 loop
        if lower(btrim(c[i])) = 'cosa' then v_cosa := i; elsif lower(btrim(c[i])) = 'chi' then v_chi := i; end if;
      end loop;
      continue;
    end if;
    if c[1] !~ '\d{4}-\d\d-\d\d' then v_sopra := coalesce(nullif(public.cnd_pasto_quando(c[1]), ''), v_sopra); end if;   -- il giorno di una riga vale per quelle sotto (come sul sito: «2027-01-17 10:00» no)
    v_n := public.cnd_pasto_nome(c[v_cosa]); v_c := public.cnd_pasto_nome(c[v_chi]);
    nome := case when v_c <> '' and v_c !~ '^(tutti|tutte|all|everyone|\d+( (persone|pax|coperti))?)$' and not string_to_array(v_c, ' ') <@ string_to_array(v_n, ' ') then public.cnd_pasto_nome(coalesce(c[v_cosa], '') || ' ' || c[v_chi]) else v_n end;
    giorno := case when public.cnd_pasto_nome(r) ~ parole then '?' else coalesce(nullif(public.cnd_pasto_quando(array_to_string(case when c[1] ~ '\d{4}-\d\d-\d\d' then c else c[2:] end, ' | ')), ''), v_sopra) end; largo := false;
    if nome <> '' then return next; end if;
  end loop;
end $$;
-- i giorni del concerto, «gg/mm», uno per versione del palco: un pasto senza giorno è di quel giorno
create or replace function public.cnd_pasti_casa(p_progetto uuid)
returns text[] language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(distinct g.g) filter (where g.g is not null), '{}') from (
    select public.cnd_pasto_giorno(public.cnd_evento(z.v, (select s.testo from public.stageplot_scheda_sezioni s where s.project_id = p_progetto and s.sezione = 'info')) ->> 'data') as g
      from public.stageplot_projects p cross join lateral (
        select x -> 'state' as v from jsonb_array_elements(case when jsonb_typeof(p.data -> 'variants') = 'array' then p.data -> 'variants' else '[]'::jsonb end) x where jsonb_typeof(x -> 'state') = 'object'
        union all select p.data where jsonb_typeof(p.data -> 'variants') is distinct from 'array' and jsonb_typeof(p.data) = 'object') z
     where p.id = p_progetto) g
$$;
-- il segno vale ancora? Un nome più lungo è un altro pasto («Cena» non è «Cena tecnici»), e lo stesso nome in un altro giorno anche
create or replace function public.cnd_pasto_scritto(p_segno jsonb, p_scritti jsonb, p_casa text[])
returns boolean language sql immutable set search_path = '' as $$
  select exists (select 1 from jsonb_to_recordset(p_scritti) r(nome text, giorno text, largo boolean)
    where case when r.largo then starts_with(r.nome || ' ', (p_segno ->> 'nome') || ' ') else r.nome = p_segno ->> 'nome' end
      and (r.giorno = '?' or r.giorno = coalesce(p_segno ->> 'giorno', '') or (r.giorno = '' or r.giorno = any(p_casa)) and (p_segno ->> 'giorno' is null or p_segno ->> 'giorno' = any(p_casa))))
$$;
create or replace function public.cnd_pasti_spariti()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_id uuid := case when tg_op = 'DELETE' then old.project_id else new.project_id end; v_scritti jsonb; v_casa text[];
begin
  if (case when tg_op = 'DELETE' then old.sezione else new.sezione end) not in ('pasti', 'convocazioni') then return null; end if;
  if not exists (select 1 from public.stageplot_condivisi c where c.project_id = v_id and c.stato in ('invitato', 'attivo') and c.pasti_segnati <> '[]'::jsonb) then return null; end if;
  -- la scheda si legge una volta sola, qualunque sia il numero di invitati e di segni: il salvataggio non deve aspettare
  select coalesce(jsonb_agg(to_jsonb(r)), '[]'::jsonb) into v_scritti from (select max(s.testo) filter (where s.sezione = 'pasti') as p, max(s.testo) filter (where s.sezione = 'convocazioni') as o
    from public.stageplot_scheda_sezioni s where s.project_id = v_id and s.sezione in ('pasti', 'convocazioni')) t cross join lateral public.cnd_pasti_scritti(t.p, t.o) r;
  v_casa := public.cnd_pasti_casa(v_id);
  update public.stageplot_condivisi c set versione = c.versione + 1,
         pasti_segnati = (select coalesce(jsonb_agg(z.v order by z.o), '[]'::jsonb) from jsonb_array_elements(c.pasti_segnati) with ordinality z(v, o) where public.cnd_pasto_scritto(z.v, v_scritti, v_casa))
   where c.project_id = v_id and c.stato in ('invitato', 'attivo') and exists (select 1 from jsonb_array_elements(c.pasti_segnati) z where not public.cnd_pasto_scritto(z, v_scritti, v_casa));
  return null;
exception when others then return null;   -- la scheda si salva sempre: un segno rimasto è meno grave di un orario perso
end $$;
drop trigger if exists cnd_pasti_spariti on public.stageplot_scheda_sezioni;
create trigger cnd_pasti_spariti after update of testo or delete on public.stageplot_scheda_sezioni for each row execute function public.cnd_pasti_spariti();

-- ═══════════════════════════════════════════════ 5. il sito sa all'avvio se i nomi sui pasti sono accesi: la stessa della 0168, con `pasti` SOLO quando lo sono. Da spento la risposta è quella di prima
create or replace function public.cnd_miei()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v jsonb := public.cnd_miei_per(public.mcp_uid_app()); k text;
begin
  foreach k in array array['inviti', 'concerti'] loop
    if v ? k then v := jsonb_set(v, array[k], (select coalesce(jsonb_agg(((z.x - 'titolo') - 'luogo') - 'pasti_solo' order by z.o), '[]'::jsonb) from jsonb_array_elements(v -> k) with ordinality z(x, o))); end if;
  end loop;
  return v || case when public.cnd_pasti_attivo_per(public.mcp_uid_app()) then '{"pasti": true}'::jsonb else '{}'::jsonb end;
end $$;

create or replace function public.cnd_pasti_di(p_riga uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce((select jsonb_build_object('pasti_solo', c.pasti_solo, 'pasti_segnati', c.pasti_segnati)
                       || case when public.cnd_pasti_attivo_per(p.user_id) then '{"pasti_accesi": true}'::jsonb else '{}'::jsonb end
                     from public.stageplot_condivisi c join public.stageplot_projects p on p.id = c.project_id where c.id = p_riga), '{}'::jsonb)
$$;

-- ═══════════════════════════════════════════════ 6. permessi (le funzioni ridefinite tengono i loro)
do $r$ declare f record; begin
  for f in select p.oid::regprocedure as firma, p.proname, p.pronargs from pg_proc p where p.pronamespace = 'public'::regnamespace
              and (p.proname in ('cnd_pasto_quando', 'cnd_pasto_scritto', 'cnd_pasti_scritti', 'cnd_pasti_casa', 'cnd_pasti_spariti', 'cnd_pasto_tocca') or (p.proname, p.pronargs) in (('cnd_invita', 6), ('cnd_cambia', 5), ('cnd_anteprima', 5), ('cnd_rubrica_salva', 5))) loop
    execute format('revoke all on function %s from public, anon, authenticated, service_role', f.firma);
    if f.proname in ('cnd_invita', 'cnd_cambia', 'cnd_rubrica_salva', 'cnd_pasto_tocca') then execute format('grant execute on function %s to authenticated', f.firma); end if;
    if f.proname = 'cnd_anteprima' then execute format('grant execute on function %s to service_role', f.firma); end if;
  end loop;
end $r$;
