-- 0157 · Lo spazio `orari` (convocazioni e pasti): ogni orario è una riga con un codice, che si cambia da sola. Sopra la 0125, la 0134 e la 0138.
--
-- IL TESTO RESTA LA FONTE. Le sezioni `convocazioni` e `pasti` della scheda si leggono e si scrivono come prima (fogli, registro degli invii, widget, assistente, app vecchia).
-- Lo spazio si appoggia sopra: ogni riga del testo ha un codice (`o1`, `o2`, …) e si porta dietro le sue parole (`originale`).
--  1. LEGGERE NON SCRIVE. Finché nessuno cambia una riga dallo spazio, nel database non nasce niente.
--  2. CAMPI SOLO PER LA RIGA CAMBIATA (`toccata`). Le altre restano come scritte: la lettura automatica non entra mai nei dati.
--  3. CONTROLLO CHE BLOCCA: rimettendo insieme le righe si deve riottenere il testo, carattere per carattere. Se no `testo_non_convertibile` e si lavora sul testo come oggi.
--  4. SPECCHIO: la modifica di una riga riscrive il testo della sezione nella stessa operazione; le righe non toccate escono identiche.
--  5. CHI SCRIVE IL TESTO NON VIENE RESPINTO (diverso da scaletta e organico): note accodate, app vecchia e `aggiorna_sezione` passano come sempre. Alla lettura dopo, le righe rimaste
--     uguali tengono codice e campi, le altre sono righe nuove «come scritte» (`sp_orari_allinea`). Per questo accendere, spegnere e riaccendere non lascia dati vecchi.
--  6. VERSIONE = versione di `convocazioni` + versione di `pasti`: cambia con qualunque scrittura, da qualunque strada. Una riga letta prima non può finire sopra una modifica di altri.
--  7. ANNULLA: ogni modifica è una revisione della scheda (`revisione_prima` nella risposta); `ripristina_scheda` riporta testo e campi di allora (7b). Operazione `com_era`: la riga torna alle sue parole.
--  8. TELEFONI: chiave e token leggono i testi oscurati, come il resto della scheda. Il link condiviso non vede niente.
--  9. Nessuna operazione «riscrivi tutto» (#641: spostare un orario aveva cancellato gli altri).
--
-- INTERRUTTORE `spazi_orari` in `mcp_impostazioni`, SPENTO di serie (serve anche `spazi` = 1). Spento: le porte rispondono come prima di questa migrazione.
-- ACCENSIONE:       update public.mcp_impostazioni set valore = 1 where chiave = 'spazi_orari';
-- RITORNO INDIETRO: update public.mcp_impostazioni set valore = 0 where chiave = 'spazi_orari';   (il testo è già quello giusto: non c'è altro da fare)
-- Ritorno completo: supabase/tests/orari/ritorno_indietro.sql (provato nel banco).
set lock_timeout = '5s';

insert into public.mcp_impostazioni (chiave, valore) values ('spazi_orari', 0) on conflict (chiave) do nothing;
alter table public.stageplot_spazi drop constraint if exists stageplot_spazi_spazio_check;
alter table public.stageplot_spazi add constraint stageplot_spazi_spazio_check check (spazio in ('scaletta', 'organico', 'orari'));

create or replace function public.sp_orari_attivo()
returns boolean language sql stable security definer set search_path = '' as $$
  select public.sp_attivo() and coalesce((select i.valore from public.mcp_impostazioni i where i.chiave = 'spazi_orari'), 0) = 1
$$;

-- ═══════════════════════════════════════════════ 1. dal testo alle righe e ritorno
-- una voce: {id, sez, forma, originale, riga?, toccata?, campi?, da?, il?}. `riga` c'è solo se è diversa da `originale`.
-- forma: testa · separatore · vuota (non si toccano) · riga
create or replace function public.sp_orari_forma(p_sez text, p_riga text)
returns text language plpgsql immutable set search_path = '' as $$
declare c text[];
begin
  if btrim(p_riga) = '' then return 'vuota'; end if;
  if p_sez <> 'convocazioni' then return 'riga'; end if;
  c := public.sch_celle(p_riga);
  if c is null then return 'riga'; end if;
  if not exists (select 1 from unnest(c) x where x !~ '^:?-+:?$') then return 'separatore'; end if;
  if lower(c[1]) in ('ora', 'orario') and 'cosa' = any (select lower(x) from unnest(c) x) then return 'testa'; end if;
  return 'riga';
end $$;

create or replace function public.sp_orari_righe(p_sez text, p_testo text)
returns jsonb language sql immutable set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('sez', p_sez, 'forma', public.sp_orari_forma(p_sez, z.r), 'originale', z.r) order by z.o), '[]'::jsonb)
    from unnest(string_to_array(coalesce(p_testo, ''), E'\n')) with ordinality z(r, o)
$$;

create or replace function public.sp_orari_testo_voce(p jsonb)
returns text language sql immutable set search_path = '' as $$ select coalesce(p ->> 'riga', p ->> 'originale', '') $$;

-- lo specchio di una sezione
create or replace function public.sp_orari_md(p_voci jsonb, p_sez text)
returns text language sql immutable set search_path = '' as $$
  select coalesce(string_agg(public.sp_orari_testo_voce(z.v), E'\n' order by z.o), '') from jsonb_array_elements(p_voci) with ordinality z(v, o) where z.v ->> 'sez' = p_sez
$$;

create or replace function public.sp_orari_max(p_voci jsonb)
returns integer language sql immutable set search_path = '' as $$
  select coalesce(max(substr(z.v ->> 'id', 2)::integer), 0) from jsonb_array_elements(p_voci) z(v) where z.v ->> 'id' ~ '^o[0-9]{1,6}$'
$$;

-- Il testo è stato scritto da un'altra strada: le righe identiche tengono codice e campi (anche se spostate); se fra due righe rimaste al loro posto ne è cambiata UNA sola,
-- tiene il codice ma non i campi (le parole sono nuove). Il resto sono righe nuove, col numero che segue `p_n`.
create or replace function public.sp_orari_allinea(p_vecchie jsonb, p_nuove jsonb, p_n integer)
returns jsonb language plpgsql immutable set search_path = '' as $$
declare
  nv integer := jsonb_array_length(p_vecchie); nn integer := jsonb_array_length(p_nuove); a integer := 0; b integer := 0; i integer; j integer; k integer; n integer := p_n;
  tv text[]; tn text[]; preso boolean[] := array_fill(false, array[greatest(nv, 1)]); da integer[] := array_fill(0, array[greatest(nn, 1)]); solo boolean[] := array_fill(false, array[greatest(nn, 1)]);
  out jsonb[] := '{}'; v jsonb;
begin
  if nn = 0 then return '[]'::jsonb; end if;
  select coalesce(array_agg(public.sp_orari_testo_voce(z.v) order by z.o), '{}') into tv from jsonb_array_elements(p_vecchie) with ordinality z(v, o);
  select array_agg(z.v ->> 'originale' order by z.o) into tn from jsonb_array_elements(p_nuove) with ordinality z(v, o);
  while a < least(nv, nn) and tv[a + 1] = tn[a + 1] loop a := a + 1; da[a] := a; preso[a] := true; end loop;
  while b < least(nv, nn) - a and tv[nv - b] = tn[nn - b] loop da[nn - b] := nv - b; preso[nv - b] := true; b := b + 1; end loop;
  if nv - a - b = 1 and nn - a - b = 1 then da[a + 1] := a + 1; solo[a + 1] := true; preso[a + 1] := true;
  else
    for i in a + 1 .. nn - b loop
      for j in a + 1 .. nv - b loop
        if not preso[j] and tv[j] = tn[i] then da[i] := j; preso[j] := true; exit; end if;
      end loop;
    end loop;
    -- una sola riga cambiata fra due vicine rimaste attaccate
    for i in a + 1 .. nn - b loop
      if da[i] > 0 then continue; end if;
      j := case when i = 1 then 1 when da[i - 1] > 0 and not solo[i - 1] then da[i - 1] + 1 else 0 end;
      k := case when i = nn then nv + 1 when da[i + 1] > 0 then da[i + 1] else 0 end;
      if j > 0 and k = j + 1 and j <= nv and not preso[j] then da[i] := j; solo[i] := true; preso[j] := true; end if;
    end loop;
  end if;
  for i in 1 .. nn loop
    if da[i] > 0 and not solo[i] then v := p_vecchie -> (da[i] - 1);
    elsif da[i] > 0 then v := (p_nuove -> (i - 1)) || jsonb_build_object('id', p_vecchie -> (da[i] - 1) -> 'id');
    else n := n + 1; v := (p_nuove -> (i - 1)) || jsonb_build_object('id', 'o' || n); end if;
    out := out || v;
  end loop;
  return to_jsonb(out);
end $$;

-- un testo ripristinato mentre gli orari erano spenti: non si sa a quale revisione, quindi le conferme non si riportano
create or replace function public.sp_orari_senza_conferme(p jsonb)
returns jsonb language sql immutable set search_path = '' as $$
  select coalesce(jsonb_agg(case when z.v -> 'campi' ? 'detto_da' or z.v -> 'campi' ? 'detto_il' or z.v -> 'campi' ->> 'stato' = 'confermato'
    then z.v || jsonb_build_object('campi', (z.v -> 'campi') - 'detto_da' - 'detto_il' - case when z.v -> 'campi' ->> 'stato' = 'confermato' then 'stato' else '' end) else z.v end order by z.o), case when p is null then null else '[]'::jsonb end) from jsonb_array_elements(p) with ordinality z(v, o)
$$;
-- le voci di ADESSO: quelle salvate se il testo è ancora il loro specchio, altrimenti riallineate. Non scrive. `ok` = il testo si ricompone identico.
create or replace function public.sp_orari_calcola(p_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_s public.stageplot_spazi%rowtype; v_voci jsonb := '[]'::jsonb; v_n integer := 0; v_ver integer := 0; v_quando timestamptz; v_da text; v_v jsonb; v_h jsonb; s text; z record; v_ok boolean := true;
begin
  select * into v_s from public.stageplot_spazi x where x.project_id = p_id and x.spazio = 'orari';
  if found then v_n := greatest(v_s.ultimo_n, public.sp_orari_max(v_s.dati -> 'voci')); else
    v_s.dati := '{"voci":[]}'::jsonb;   -- spazio tolto e rimesso: i codici già usati restano nella cronologia
    select coalesce(max(greatest(public.sp_orari_max(h.dati -> 'voci'), public.sp_orari_max(coalesce(h.dati -> 'altra', '[]'::jsonb)))), 0) into v_n from public.stageplot_scheda_storico h where h.project_id = p_id and h.sezione in ('convocazioni', 'pasti') and h.dati is not null;
  end if;
  foreach s in array array['convocazioni', 'pasti'] loop
    select x.testo, x.versione, x.aggiornato_il, x.aggiornato_da into z from public.stageplot_scheda_sezioni x where x.project_id = p_id and x.sezione = s;
    if not found then continue; end if;
    v_ver := v_ver + z.versione;
    if v_quando is null or z.aggiornato_il > v_quando then v_quando := z.aggiornato_il; v_da := z.aggiornato_da; end if;
    if char_length(z.testo) - char_length(replace(z.testo, E'\n', '')) >= 400 then v_ok := false; continue; end if;   -- oltre 400 righe non è un elenco di orari
    select coalesce(jsonb_agg(x.v order by x.o), '[]'::jsonb) into v_v from jsonb_array_elements(v_s.dati -> 'voci') with ordinality x(v, o) where x.v ->> 'sez' = s;
    if public.sp_orari_md(v_v, s) is distinct from z.testo then
      -- ripristinato mentre gli orari erano spenti: tornano anche i codici e i campi di allora. Riscrivere a mano le stesse parole non basta: una conferma decaduta resta decaduta
      select h.dati -> 'voci' into v_h from public.stageplot_scheda_storico h where (select u.tipo from public.stageplot_scheda_storico u where u.project_id = p_id and u.sezione = s order by u.versione desc limit 1) = 'ripristino' and h.project_id = p_id and h.sezione = s and h.testo = z.testo and h.dati is not null order by h.versione desc limit 1;
      if found and public.sp_orari_md(v_h, s) = z.testo then v_v := public.sp_orari_senza_conferme(v_h);
      else v_v := public.sp_orari_allinea(v_v, public.sp_orari_righe(s, z.testo), v_n); v_n := greatest(v_n, public.sp_orari_max(v_v)); end if;
    end if;
    if public.sp_orari_md(v_v, s) is distinct from z.testo then v_ok := false; end if;   -- il controllo che blocca
    v_voci := v_voci || v_v;
  end loop;
  return jsonb_build_object('ok', v_ok, 'voci', v_voci, 'n', v_n, 'versione', greatest(v_ver, 1), 'aggiornato_il', v_quando, 'aggiornato_da', v_da);
end $$;

-- ═══════════════════════════════════════════════ 2. la cella dell'ora
-- {giorno, ora, fine, tra, tbc} se la cella è TUTTA un'ora (o una fascia); altrimenti {giorno, quando}. «circa 15:05» non è un'ora.
create or replace function public.sp_orari_cella(p text)
returns jsonb language plpgsql immutable set search_path = '' as $$
declare t text := btrim(coalesce(p, '')); m text[]; o jsonb := '{}'::jsonb;
begin
  m := regexp_match(t, '^((?:(?:lun|mar|mer|gio|ven|sab|dom)[a-zìÌ]*\.?,?\s+)?[0-9]{1,2}/[0-9]{1,2}(?:/[0-9]{2,4})?)(?![0-9/])(?:\s*[,–—-])?\s*(.*)$', 'i');
  if m is not null then o := jsonb_build_object('giorno', m[1]); t := m[2]; end if;
  m := regexp_match(t, '^([01]?[0-9]|2[0-3])[:.]([0-5][0-9])(?:(\s*[-–—]\s*)([01]?[0-9]|2[0-3])[:.]([0-5][0-9]))?(\s*\(\s*TBC\s*\))?$', 'i');
  if m is null then return o || case when t in ('', '-', '–', '—') then '{}'::jsonb else jsonb_build_object('quando', t) end; end if;
  o := o || jsonb_build_object('ora', lpad(m[1], 2, '0') || ':' || m[2]);
  if m[4] is not null then o := o || jsonb_build_object('fine', lpad(m[4], 2, '0') || ':' || m[5], 'tra', m[3]); end if;
  if m[6] is not null then o := o || '{"tbc":true}'::jsonb; end if;
  return o;
end $$;

-- i segmenti fra le barre, spazi compresi (`\|` resta dentro la cella): si riscrivono solo le celle cambiate
create or replace function public.sp_orari_segmenti(p text)
returns text[] language sql immutable set search_path = '' as $$ select string_to_array(replace(p, '\|', E'\x01'), '|') $$;
create or replace function public.sp_orari_unisci(p text[])
returns text language sql immutable set search_path = '' as $$ select replace(array_to_string(p, '|', ''), E'\x01', '\|') $$;

-- ═══════════════════════════════════════════════ 3. i campi che una persona (o l'assistente per lei) può scrivere
create or replace function public.sp_orari_campi(p_sez text, p jsonb)
returns jsonb language plpgsql immutable set search_path = '' as $$
declare e text[] := '{}'; k text; q text; o jsonb := '{}'::jsonb; mx integer; amm text[]; m text[];
begin
  if jsonb_typeof(p) is distinct from 'object' then raise exception 'mancano i campi da cambiare' using errcode = 'SP001'; end if;
  amm := case when p_sez = 'convocazioni' then array['giorno','ora','fine','quando','cosa','chi','dove','nota','presenza','stato','detto_da','detto_il']
              else array['testo','quale','per_chi','quanti','giorno','ora','fine','dove','se_ne_occupa','paga','nota','stato','detto_da','detto_il'] end;
  for k in select jsonb_object_keys(p) loop
    if not (k = any (amm)) then e := e || ('campo sconosciuto «' || left(k, 30) || '»; ammessi: ' || array_to_string(amm, ', ')); continue; end if;
    q := public.sp_pulito(p -> k);
    if q = E'\x01' then e := e || (k || ': deve essere un testo'); continue; end if;
    if q = '' then o := o || jsonb_build_object(k, null); continue; end if;   -- vuoto o null = si toglie
    if position('••' in q) > 0 then e := e || (k || ': contiene numeri oscurati (•••): lascia fuori questo campo, il numero vero resta dov''è'); continue; end if;
    mx := case k when 'testo' then 2000 when 'nota' then 500 when 'cosa' then 300 when 'chi' then 300 when 'dove' then 200 when 'quale' then 40 when 'detto_il' then 30 when 'giorno' then 25 when 'quando' then 60 else 100 end;
    if char_length(q) > mx then e := e || (k || ': oltre ' || mx || ' caratteri'); continue; end if;
    if k in ('ora', 'fine') then
      q := public.sch_ora(to_jsonb(q));
      if q is null or q like '%TBC%' then e := e || (k || ': scrivila così: 15:30' || case when p_sez = 'convocazioni' then '. Se non è precisa, scrivila a parole in «quando»' else '' end); continue; end if;
    elsif k = 'giorno' then
      m := regexp_match(q, '^(?:[[:alpha:]]+\.?,?\s+)?([0-9]{1,2})/([0-9]{1,2})(?:/([0-9]{2,4}))?$');
      if m is null or m[2]::integer not between 1 and 12 or m[1]::integer not between 1 and (array[31,29,31,30,31,30,31,31,30,31,30,31])[m[2]::integer] then e := e || 'giorno: scrivi una data che esiste, così: 17/04'::text; continue; end if;
      q := lpad(m[1], 2, '0') || '/' || lpad(m[2], 2, '0') || coalesce('/' || m[3], '');   -- senza il nome del giorno: i fogli leggono solo la data
    elsif k = 'presenza' and not (q = any (array['arrivo', 'a_leggio', 'sul_palco'])) then e := e || 'presenza: scegli arrivo, a_leggio o sul_palco'::text; continue;
    elsif k = 'stato' and not (q = any (case when p_sez = 'pasti' then array['da_chiarire', 'confermato', 'non_serve'] else array['da_chiarire', 'confermato'] end)) then
      e := e || ('stato: uno fra da_chiarire, confermato' || case when p_sez = 'pasti' then ', non_serve' else '' end); continue;
    elsif k = 'quanti' then
      if q !~ '^[0-9]{1,3}$' or q::integer = 0 then e := e || 'quanti: un numero da 1 a 999'::text; continue; end if;
    elsif k = 'paga' and (q ~ '[0-9€$£]' or q ~* '\m(euro|eur)\M') then e := e || 'paga: qui va solo chi paga, mai quanto'::text; continue;
    elsif k in ('quale', 'per_chi') and q ~ '[:|]' then e := e || (k || ': senza «:» e «|»'); continue;
    end if;
    o := o || jsonb_build_object(k, q);
  end loop;
  if p_sez = 'convocazioni' and o ->> 'quando' is not null and (o ->> 'ora' is not null or o ->> 'fine' is not null) then e := e || 'quando: si usa al posto di «ora», non insieme'::text; end if;
  if p_sez = 'pasti' and o ->> 'testo' is not null and o ->> 'quale' is not null then e := e || 'testo: o la riga intera in «testo», o i campi da «quale», non insieme'::text; end if;
  if cardinality(e) > 0 then raise exception '%', array_to_string(e[1:10], E'\n') using errcode = 'SP001'; end if;
  if o = '{}'::jsonb then raise exception 'nessun campo da scrivere' using errcode = 'SP001'; end if;
  return o;
end $$;

-- in coda alla riga va solo «da chiarire». Chi l'ha detto e quando restano campi: nel testo «detto da … il GG/MM» farebbe scartare o tagliare la riga ai lettori di oggi (Giornata, fogli)
create or replace function public.sp_orari_coda(p jsonb)
returns text language sql immutable set search_path = '' as $$ select case when p ->> 'stato' = 'da_chiarire' then 'da chiarire' else '' end $$;
create or replace function public.sp_orari_aperta(p text)
returns boolean language sql immutable set search_path = '' as $$ select coalesce(p, '') ~* '\m(da chiarire|da confermare|da verificare|da definire|tbc|tba)\M' $$;
-- le stesse forme aperte che la Giornata segna «da chiarire» (PIANO_FORME_APERTE, PIANO_FORME_IN_PIU, PIANO_FORME_ORA in src/scheda-piano.js): «confermato» non vale se la riga le ha ancora
create or replace function public.sp_orari_dubbia(p text, p_ora text default '')
returns boolean language sql immutable set search_path = '' as $$
  select regexp_replace(t.x, '\mdiscord(ia)?\M', '', 'g') ~ ('\mda (chiarire|verificare|confermare|definire|sapere|decidere|firmare|scegliere|prenotare|fissare|chiedere)\M|\mnon (arrivat|registrat|trovat)|\mnon ancora\M|\mnessuna (fonte|conferma|informazione|notizia)\M'
         || '|\min attesa\M|\mdiscord|\m(tbc|tba|to be confirmed)\M|\?\s*(\||$)|\mnon (e )?(confermat|detto)|\mnon ha (ancora )?confermato|\mnon (scritt|not|decis|dett|leggibil|definit)[aeio]\M|\mlo (dara|dira|fara sapere)\M|\[(dedotto|da verificare)|\mproposta\M'
         || '|\mdeve ancora\M|\mstimat[oa]\M|~\s*[0-9]{1,2}[:.][0-9]{2}|\mcirca\s+(le\s+|alle\s+)?[0-9]{1,2}[:.][0-9]{2}|[0-9][:.][0-9]{2}\s+circa\M|\m(info|informazion|dettagl|orari|ora|conferm)\w* a seguire\M')
      or t.o ~ '~|\mcirca\M|\ma seguire\M|\moppure\M'
    from (select translate(lower(coalesce(p, '')), 'àèéìòù', 'aeeiou') as x, translate(lower(coalesce(p_ora, '')), 'àèéìòù', 'aeeiou') as o) t
$$;
-- toglie la coda di prima (e, se si conferma, il «da chiarire» che sta a sé in fondo)
create or replace function public.sp_orari_senza_coda(p_testo text, p_coda text, p_conferma boolean)
returns text language plpgsql immutable set search_path = '' as $$
declare t text := coalesce(p_testo, '');
begin
  if p_coda <> '' and right(t, char_length(p_coda)) = p_coda then t := regexp_replace(left(t, char_length(t) - char_length(p_coda)), '\s*(;|—)?\s*$', ''); end if;
  if p_conferma then t := regexp_replace(t, '(^|\s*[;,—–(-]\s*)(da (chiarire|confermare|verificare|definire)|tbc|tba)\)?\s*$', '', 'i'); end if;
  return t;
end $$;

-- la riga di una tabella con i campi nuovi: si toccano solo le loro celle, il resto resta byte per byte
-- una fine prima dell'inizio non si accetta, salvo la serata che passa la mezzanotte (22:00-01:00)
create or replace function public.sp_orari_fascia(p_ora text, p_fine text)
returns void language plpgsql immutable set search_path = '' as $$
begin
  if p_ora is not null and p_fine is not null and p_fine <= p_ora and not (p_ora >= '17:00' and p_fine <= '08:00') then
    raise exception 'fine: % viene prima dell''inizio (%): scrivi anche la fine giusta', p_fine, p_ora using errcode = 'SP001'; end if;
end $$;
create or replace function public.sp_orari_riga_tab(p_riga text, p_prima jsonb, p_dopo jsonb, p_nuovi jsonb)
returns text language plpgsql immutable set search_path = '' as $$
declare s text[] := public.sp_orari_segmenti(p_riga); c text[] := public.sch_celle(p_riga); o jsonb; v_ora text; v_fine text; v_g text; x text; v_nota text; v_coda text; v_conf boolean := p_nuovi ->> 'stato' = 'confermato'; v_p text;
begin
  if c is null or cardinality(c) <> 5 then raise exception 'la riga non è nella forma «Ora | Cosa | Chi | Dove | Nota»: correggila nel testo' using errcode = 'SP001'; end if;
  if p_nuovi ?| array['giorno', 'ora', 'fine', 'quando'] or v_conf then
    o := public.sp_orari_cella(c[1]);
    v_g := case when p_nuovi ? 'giorno' then p_nuovi ->> 'giorno' else o ->> 'giorno' end;
    -- nella cella ci sono altre parole («18:00 porte, 18:30 sala») o due ore («18:00 circa - 20:00»): non spariscono in silenzio. Due ore si sostituiscono solo se sono un'alternativa: «18:00 o 19:00», «18:00/18:30»
    x := regexp_replace(o ->> 'quando', '\m([01]?[0-9]|2[0-3])[:.][0-5][0-9]', '#', 'g');
    v_p := regexp_replace(x, '\m(circa|verso|le|alle|ore|dalle|h|o|oppure|tbc|da (confermare|chiarire|verificare|definire))\M|\mh(?=[0-9#])|[#~?().,/\s–—-]', '', 'gi');
    if p_nuovi ->> 'ora' is not null and x ~ '[0-9#]' and
       (v_p !~ '^([0-9]{1,2})?$' or x ~ '[#0-9].*[^0-9#].*[#0-9]|##|#[0-9]|[0-9]#') and x !~* '^\s*(#|[0-9]{1,2})(\s*(/|\mo\M|\moppure\M)\s*(#|[0-9]{1,2}))+\s*\??\s*$' then
      raise exception 'ora: la cella dice anche altro. Scrivi tutto in «quando», oppure porta le altre parole in «nota» e svuota prima «quando»' using errcode = 'SP001'; end if;
    x := null;
    if p_nuovi ->> 'quando' is not null then x := p_nuovi ->> 'quando';
    else
      v_ora := case when p_nuovi ? 'ora' then p_nuovi ->> 'ora' else o ->> 'ora' end;
      v_fine := case when p_nuovi ? 'fine' then p_nuovi ->> 'fine' else o ->> 'fine' end;
      if v_ora is null and p_nuovi ->> 'fine' is not null then raise exception 'fine: serve anche «ora»' using errcode = 'SP001'; end if;
      if p_nuovi ?| array['ora', 'fine'] then perform public.sp_orari_fascia(v_ora, v_fine); end if;
      x := case when v_ora is not null then v_ora || coalesce(coalesce(o ->> 'tra', '-') || v_fine, '') || case when o ? 'tbc' and not coalesce(v_conf, false) then ' (TBC)' else '' end
                when p_nuovi ? 'quando' or (p_nuovi ? 'ora' and o ? 'ora') then null else o ->> 'quando' end;   -- `ora` null toglie un'ora, non le parole
    end if;
    x := coalesce(concat_ws(' ', v_g, x), '');
    if p_nuovi ?| array['giorno', 'ora', 'fine', 'quando'] or (o ? 'tbc') then s[2] := case when x = '' then ' ' else ' ' || replace(x, '|', E'\x01') || ' ' end; end if;
  end if;
  if p_nuovi ? 'cosa' or p_nuovi ? 'presenza' then
    x := case when p_nuovi ? 'cosa' then coalesce(p_nuovi ->> 'cosa', '') else c[2] end;
    if x = '' then raise exception 'cosa: non può restare vuota. Per togliere la riga usa «togli»' using errcode = 'SP001'; end if;
    if p_nuovi ? 'presenza' then x := regexp_replace(x, '(,\s*(a leggio|sul palco|arrivo)|(?<!\mnon)\s+(a leggio|sul palco))$', '', 'i'); end if;
    v_p := case p_dopo ->> 'presenza' when 'a_leggio' then 'a leggio' when 'sul_palco' then 'sul palco' when 'arrivo' then 'arrivo' end;
    if v_p is not null and x !~* ('(?<!\mnon )\m' || v_p || '\M') then x := x || ', ' || v_p; end if;
    s[3] := ' ' || replace(x, '|', E'\x01') || ' ';
  end if;
  if p_nuovi ? 'chi' then s[4] := case when p_nuovi ->> 'chi' is null then ' ' else ' ' || replace(p_nuovi ->> 'chi', '|', E'\x01') || ' ' end; end if;
  if p_nuovi ? 'dove' then s[5] := case when p_nuovi ->> 'dove' is null then ' ' else ' ' || replace(p_nuovi ->> 'dove', '|', E'\x01') || ' ' end; end if;
  if p_nuovi ?| array['nota', 'stato'] then
    v_nota := case when p_nuovi ? 'nota' then coalesce(p_nuovi ->> 'nota', '') else public.sp_orari_senza_coda(c[5], public.sp_orari_coda(p_prima), coalesce(v_conf, false)) end;
    s[6] := ' ';   -- «da chiarire» si aggiunge solo se la riga non lo dice già
    v_coda := public.sp_orari_coda(case when p_dopo ->> 'stato' = 'da_chiarire' and public.sp_orari_aperta(array_to_string(s, ' ') || ' ' || v_nota) then p_dopo - 'stato' else p_dopo end);
    x := concat_ws('; ', nullif(v_nota, ''), nullif(v_coda, ''));
    s[6] := case when x = '' then ' ' else ' ' || replace(x, '|', E'\x01') || ' ' end;
  end if;
  x := public.sp_orari_unisci(s);
  if coalesce(v_conf, false) and public.sp_orari_dubbia(x, (public.sch_celle(x))[1]) then raise exception 'stato: la riga dice ancora che qualcosa è da chiarire: scrivi il valore giusto e poi conferma' using errcode = 'SP001'; end if;
  return x;
end $$;

-- la riga di un pasto. Tre strade: `testo` = la riga intera; solo l'ora (o lo stato) = si cambia quella dentro le parole; i campi a partire da `quale` = la riga si compone.
create or replace function public.sp_orari_riga_pasto(p_riga text, p_prima jsonb, p_dopo jsonb, p_nuovi jsonb)
returns text language plpgsql immutable set search_path = '' as $$
declare
  m text[] := regexp_match(coalesce(p_riga, ''), '^(\s*(?:[-*•]\s+)?(?:[0-9]{1,2}/[0-9]{1,2}(?:/[0-9]{2,4})?\s+[0-9]{1,2}:[0-9]{2}\s*[—–-]\s*)?)(.*?)(\s*)$'); corpo text := coalesce(m[2], ''); v_conf boolean := coalesce(p_nuovi ->> 'stato' = 'confermato', false); x text; e text; v_coda text; n integer;
  re constant text := '(?<![0-9/.,:])([01]?[0-9]|2[0-3])[:.]([0-5][0-9])(?![0-9/:]|[.,][0-9])';
begin
  if p_dopo ->> 'quale' is not null then
    -- la riga era testo libero: le altre parole non spariscono in silenzio
    if p_prima ->> 'quale' is null and not (p_nuovi ? 'nota') and corpo !~ '^[^:0-9]{0,60}:?\s*$' then
      raise exception 'nota: questa riga ha già altre parole. Scrivi in «nota» quelle che devono restare (vuota se nessuna)' using errcode = 'SP001'; end if;
    e := concat_ws(' ', p_dopo ->> 'quale', p_dopo ->> 'per_chi', p_dopo ->> 'giorno');
    if char_length(e) > 60 then raise exception 'quale e per_chi: insieme oltre 60 caratteri' using errcode = 'SP001'; end if;
    if p_dopo ->> 'fine' is not null and p_dopo ->> 'ora' is null then raise exception 'fine: serve anche «ora»' using errcode = 'SP001'; end if;
    if p_nuovi ?| array['ora', 'fine'] then perform public.sp_orari_fascia(p_dopo ->> 'ora', p_dopo ->> 'fine'); end if;
    -- un pasto che non serve non ha più un'ora: resterebbe in giornata come il prossimo impegno. I campi si tengono
    x := case when p_dopo ->> 'stato' = 'non_serve' then 'non serve' else concat_ws(', ', (p_dopo ->> 'ora') || coalesce('-' || (p_dopo ->> 'fine'), ''),
           (p_dopo ->> 'quanti') || case when p_dopo ->> 'quanti' = '1' then ' persona' else ' persone' end,
           p_dopo ->> 'dove', 'se ne occupa ' || (p_dopo ->> 'se_ne_occupa'), 'paga ' || (p_dopo ->> 'paga')) end;
    v_coda := public.sp_orari_coda(case when public.sp_orari_aperta(x || ' ' || coalesce(p_dopo ->> 'nota', '')) then p_dopo - 'stato' else p_dopo end);
    x := concat_ws('; ', nullif(x, ''), p_dopo ->> 'nota', nullif(v_coda, ''));
    corpo := e || ':' || case when x = '' then '' else ' ' || x end;
  else
    if p_nuovi ?| array['per_chi', 'quanti', 'giorno', 'dove', 'se_ne_occupa', 'paga', 'nota'] or p_nuovi ->> 'stato' = 'non_serve' then
      raise exception 'pasti: questa riga è scritta a parole. Riscrivila intera in «testo», oppure dividila in campi cominciando da «quale» (pranzo, cena…)' using errcode = 'SP001'; end if;
    if p_nuovi ? 'testo' then
      if p_nuovi ->> 'testo' is null then raise exception 'testo: vuoto (per togliere la riga usa «togli»)' using errcode = 'SP001'; end if;
      corpo := p_nuovi ->> 'testo';
    end if;
    if p_nuovi ? 'ora' or p_nuovi ? 'fine' then
      select count(*) into n from regexp_matches(corpo, re, 'g');
      x := '(' || re || ')(\s*[-–—]\s*)(' || re || ')';
      if p_nuovi ? 'testo' or p_nuovi ->> 'ora' is null or corpo ~* '€|\m(euro|eur|a testa)\M|\m(alle|ore)\s+[0-9]{1,2}(?![0-9:.])' or (corpo ~ '[0-9]\.[0-9]{2}' and corpo !~* '\m(ore|alle|dalle)\s+[0-9]{1,2}\.[0-9]{2}') or corpo ~* '\m(chiud|apr|entro|fino|prima|dopo|ordin|prenot)\w*\M[^0-9]*[0-9]{1,2}[:.]' or corpo !~* ('^([^0-9():]{0,40}:\s*|(\w+\s+){0,3})((alle|ore|dalle|alle ore)\s+)?' || re) or not (n = 1 or (n = 2 and corpo ~ x)) or (n = 1 and p_nuovi ? 'fine') then
        raise exception 'pasti: in questa riga non si capisce quale ora cambiare. Riscrivila intera in «testo», oppure dividila in campi cominciando da «quale»' using errcode = 'SP001'; end if;
      if n = 2 and not (p_nuovi ? 'fine') then perform public.sp_orari_fascia(p_nuovi ->> 'ora', lpad(replace((regexp_match(corpo, x))[5], '.', ':'), 5, '0')); else perform public.sp_orari_fascia(p_nuovi ->> 'ora', p_nuovi ->> 'fine'); end if;
      if n = 2 and p_nuovi ->> 'fine' is not null then corpo := regexp_replace(corpo, x, (p_nuovi ->> 'ora') || '\4' || (p_nuovi ->> 'fine'));
      elsif n = 2 and p_nuovi ? 'fine' then corpo := regexp_replace(corpo, x, p_nuovi ->> 'ora');
      else corpo := regexp_replace(corpo, re, p_nuovi ->> 'ora'); end if;
    end if;
    if p_nuovi ? 'stato' then
      if not (p_nuovi ? 'testo') then corpo := public.sp_orari_senza_coda(corpo, public.sp_orari_coda(p_prima), v_conf); end if;
      v_coda := public.sp_orari_coda(case when public.sp_orari_aperta(corpo) then p_dopo - 'stato' else p_dopo end);
      if v_coda <> '' then corpo := concat_ws(' — ', nullif(corpo, ''), v_coda); end if;
    end if;
  end if;
  if btrim(corpo) = '' then raise exception 'la riga resterebbe vuota (per toglierla usa «togli»)' using errcode = 'SP001'; end if;
  if v_conf and public.sp_orari_dubbia(corpo) then raise exception 'stato: la riga dice ancora che qualcosa è da chiarire: scrivi il valore giusto e poi conferma' using errcode = 'SP001'; end if;
  return coalesce(m[1], '') || corpo || coalesce(m[3], '');
end $$;

-- una voce con i campi nuovi (`p_voce` senza `originale` = riga nuova)
create or replace function public.sp_orari_cambia(p_voce jsonb, p_nuovi jsonb, p_da text)
returns jsonb language plpgsql stable set search_path = '' as $$
declare v_prima jsonb := coalesce(p_voce -> 'campi', '{}'::jsonb); v_dopo jsonb; v_riga text := public.sp_orari_testo_voce(p_voce); v_new text; v jsonb; v_quando boolean;
begin
  if p_voce ->> 'forma' <> 'riga' then raise exception 'questa riga è l''intestazione o uno spazio vuoto: non si cambia' using errcode = 'SP001'; end if;
  -- un campo riscritto toglie quello che sostituisce
  v_dopo := v_prima || p_nuovi;
  if p_nuovi ? 'testo' then v_dopo := p_nuovi; end if;
  if p_nuovi ? 'quale' then v_dopo := v_dopo - 'testo'; end if;
  if p_nuovi ->> 'quando' is not null then v_dopo := v_dopo - 'ora' - 'fine'; elsif p_nuovi ->> 'ora' is not null then v_dopo := v_dopo - 'quando'; end if;
  if p_nuovi ? 'ora' and p_nuovi ->> 'ora' is null then v_dopo := v_dopo - 'fine'; end if;
  if v_prima ->> 'stato' = 'non_serve' and not (p_nuovi ? 'stato') and p_nuovi ?| array['ora', 'quanti', 'dove'] then v_dopo := v_dopo - 'stato'; end if;   -- adesso serve
  if p_nuovi ? 'cosa' and not (p_nuovi ? 'presenza') and p_nuovi ->> 'cosa' ~* '\m(a leggio|sul palco|arrivo)\M' then v_dopo := v_dopo - 'presenza'; end if;   -- l'ha scritto la persona
  v_dopo := jsonb_strip_nulls(v_dopo);
  for i in 1 .. 2 loop
    if p_voce ->> 'sez' = 'convocazioni' then v_new := public.sp_orari_riga_tab(coalesce(nullif(v_riga, ''), '| | | | | |'), v_prima, v_dopo, p_nuovi);
      v_quando := v_riga <> '' and (public.sp_orari_cella((public.sch_celle(v_new))[1]) - 'tra' - 'tbc') is distinct from (public.sp_orari_cella((public.sch_celle(v_riga))[1]) - 'tra' - 'tbc');
    else v_new := public.sp_orari_riga_pasto(v_riga, v_prima, v_dopo, p_nuovi);
      v_quando := v_new <> v_riga and (p_nuovi ? 'testo' or exists (select 1 from unnest(array['giorno', 'ora', 'fine']) k where p_nuovi ? k and p_nuovi ->> k is distinct from v_prima ->> k)); end if;
    -- «confermato» e «detto da» valevano per l'ora di prima: se cambia davvero quando, decadono (salvo che arrivino insieme)
    v := v_dopo - array(select k from unnest(array['stato', 'detto_da', 'detto_il']) k where not (p_nuovi ? k) and (k <> 'stato' or v_prima ->> 'stato' = 'confermato'));
    exit when not v_quando or v = v_dopo; v_dopo := v;
  end loop;
  if v_new = v_riga and v_dopo = v_prima then return p_voce; end if;
  v := p_voce - 'riga';
  if not (v ? 'originale') then v := v || jsonb_build_object('originale', v_new);
  elsif v ->> 'originale' is distinct from v_new then v := v || jsonb_build_object('riga', v_new); end if;
  return v || jsonb_build_object('toccata', true, 'campi', v_dopo, 'da', p_da, 'il', to_char(now() at time zone 'Europe/Rome', 'DD/MM/YYYY HH24:MI'));
end $$;

-- ═══════════════════════════════════════════════ 4. il giorno scritto in una riga vale per quelle sotto che non ce l'hanno
create or replace function public.sp_orari_giorni(p_voci jsonb)
returns jsonb language plpgsql immutable set search_path = '' as $$
declare r record; g text; x text; o jsonb := '{}'::jsonb; c text[];
begin
  for r in select z.v from jsonb_array_elements(p_voci) with ordinality z(v, o) where z.v ->> 'sez' = 'convocazioni' and z.v ->> 'forma' = 'riga' order by z.o loop
    c := public.sch_celle(public.sp_orari_testo_voce(r.v)); x := (regexp_match(public.sp_orari_cella(c[1]) ->> 'giorno', '[0-9]{1,2}/[0-9]{1,2}'))[1];
    if x is not null then x := lpad(split_part(x, '/', 1), 2, '0') || '/' || lpad(split_part(x, '/', 2), 2, '0'); end if;
    g := coalesce(x, g); o := o || jsonb_build_object(r.v ->> 'id', jsonb_build_object('suo', x, 'vale', g));
  end loop;
  return o;
end $$;
-- scrivere in una riga il giorno che aveva già (o che è l'unico possibile) non è un cambiamento: chi l'ha confermata resta
create or replace function public.sp_orari_scrivi_giorno(p_voce jsonb, p_giorno text, p_da text)
returns jsonb language sql stable set search_path = '' as $$
  select v || jsonb_build_object('campi', coalesce(v -> 'campi', '{}'::jsonb) || (select coalesce(jsonb_object_agg(z.key, z.value), '{}'::jsonb) from jsonb_each(coalesce(p_voce -> 'campi', '{}'::jsonb)) z where z.key in ('stato', 'detto_da', 'detto_il')))
    from public.sp_orari_cambia(p_voce, jsonb_build_object('giorno', p_giorno), p_da) v
$$;
-- dopo un'operazione nessun'ALTRA riga deve cambiare giorno: chi lo ereditava da una riga tolta, spostata o cambiata se lo scrive
create or replace function public.sp_orari_tieni_giorni(p_prima jsonb, p_dopo jsonb, p_id text, p_da text)
returns jsonb language plpgsql stable set search_path = '' as $$
declare a jsonb := public.sp_orari_giorni(p_prima); b jsonb := public.sp_orari_giorni(p_dopo); v_out jsonb := p_dopo; v_id text; v_pos integer;
begin
  loop
    v_id := null;
    select z.v ->> 'id', (z.o - 1)::integer into v_id, v_pos from jsonb_array_elements(v_out) with ordinality z(v, o)
     where a ? (z.v ->> 'id') and z.v ->> 'id' is distinct from p_id and (b -> (z.v ->> 'id') ->> 'vale') is distinct from (a -> (z.v ->> 'id') ->> 'vale') order by z.o limit 1;
    if v_id is null then return v_out; end if;
    if a -> v_id ->> 'vale' is null then
      raise exception 'giorno: le righe sotto non hanno il giorno e prenderebbero il %: scrivi il giorno anche in quelle, cominciando dall''ultima', b -> v_id ->> 'vale' using errcode = 'SP001'; end if;
    v_out := jsonb_set(v_out, array[v_pos::text], public.sp_orari_scrivi_giorno(v_out -> v_pos, a -> v_id ->> 'vale', p_da));
    b := public.sp_orari_giorni(v_out);
  end loop;
end $$;

-- nella tabella c'è almeno una riga di cui non si sa il giorno
create or replace function public.sp_orari_misti(p_voci jsonb, p_giorni jsonb)
returns boolean language sql immutable set search_path = '' as $$
  select exists (select 1 from jsonb_array_elements(p_voci) z(v) where z.v ->> 'sez' = 'convocazioni' and z.v ->> 'forma' = 'riga' and p_giorni -> (z.v ->> 'id') ->> 'vale' is null)
$$;
-- una riga nuova finita sopra la prima riga con il giorno: se il giorno è uno solo si scrive, se sono di più si chiede
create or replace function public.sp_orari_giorno_nuova(p_prima jsonb, p_dopo jsonb, p_id text, p_da text)
returns jsonb language plpgsql stable set search_path = '' as $$
declare a jsonb := public.sp_orari_giorni(p_prima); v text[]; v_pos integer := public.sp_pos(p_dopo, p_id);
begin
  if p_dopo -> (v_pos - 1) ->> 'sez' <> 'convocazioni' or public.sp_orari_giorni(p_dopo) -> p_id ->> 'vale' is not null or public.sp_orari_misti(p_prima, a) then return p_dopo; end if;
  select array_agg(distinct z.value ->> 'vale') into v from jsonb_each(a) z where z.value ->> 'vale' is not null;
  if v is null then return p_dopo; end if;
  if cardinality(v) > 1 then raise exception 'giorno: di che giorno è? In questa tabella ci sono %', array_to_string(v, ', ') using errcode = 'SP001'; end if;
  return jsonb_set(p_dopo, array[(v_pos - 1)::text], public.sp_orari_scrivi_giorno(p_dopo -> (v_pos - 1), v[1], p_da));
end $$;

-- dove va una riga nuova senza `dopo`: nel suo giorno, per ora. Risponde quante voci restano davanti.
create or replace function public.sp_orari_posto(p_voci jsonb, p_nuova jsonb)
returns integer language plpgsql immutable set search_path = '' as $$
declare r record; x jsonb; v_giro boolean; g jsonb := public.sp_orari_giorni(p_voci); v_giorni text[]; v_g text; v_ora text; v_o text; v_fondo integer; v_dopo integer; v_prima integer; v_sera boolean; k text; kn text;
begin
  select coalesce(max(z.o), case when p_nuova ->> 'sez' = 'convocazioni' then 0 else jsonb_array_length(p_voci) end) into v_fondo
    from jsonb_array_elements(p_voci) with ordinality z(v, o) where z.v ->> 'sez' = p_nuova ->> 'sez' and z.v ->> 'forma' <> 'vuota';
  if p_nuova ->> 'sez' <> 'convocazioni' then return v_fondo; end if;
  select coalesce(array_agg(distinct z.value ->> 'vale') filter (where z.value ->> 'vale' is not null), '{}') into v_giorni from jsonb_each(g) z;
  x := public.sp_orari_cella((public.sch_celle(public.sp_orari_testo_voce(p_nuova)))[1]);
  v_g := public.sp_orari_giorni(jsonb_build_array(p_nuova)) -> (p_nuova ->> 'id') ->> 'vale';
  if v_g is null and cardinality(v_giorni) > 1 then
    raise exception 'giorno: di che giorno è? In questa tabella ci sono %', array_to_string(v_giorni, ', ') using errcode = 'SP001'; end if;
  v_ora := x ->> 'ora';
  if v_ora is null and v_g is null then   -- in fondo; ma con le righe senza giorno, se la tabella ne ha di due specie
    if cardinality(v_giorni) > 0 and public.sp_orari_misti(p_voci, g) then
      select max(z.o) into v_fondo from jsonb_array_elements(p_voci) with ordinality z(v, o) where z.v ->> 'sez' = 'convocazioni' and z.v ->> 'forma' = 'riga' and g -> (z.v ->> 'id') ->> 'vale' is null; end if;
    return v_fondo; end if;
  -- senza giorno sta con le righe senza giorno, se ce ne sono; altrimenti è l'unico giorno della tabella
  if v_g is null then v_g := case when public.sp_orari_misti(p_voci, g) then '' else coalesce(v_giorni[1], '') end; end if;
  v_giro := exists (select 1 from unnest(v_giorni || v_g) d where right(d, 2) in ('11', '12')) and exists (select 1 from unnest(v_giorni || v_g) d where right(d, 2) in ('01', '02'));   -- a cavallo di Capodanno
  -- prima delle 5 è la coda della serata solo se quel giorno ha una sera (come pianoGiornata)
  v_sera := coalesce(v_ora >= '18:00', false);
  for r in select z.v from jsonb_array_elements(p_voci) z(v) where z.v ->> 'sez' = 'convocazioni' and z.v ->> 'forma' = 'riga' loop
    if coalesce(g -> (r.v ->> 'id') ->> 'vale', '') = v_g and public.sp_orari_cella((public.sch_celle(public.sp_orari_testo_voce(r.v)))[1]) ->> 'ora' >= '18:00' then v_sera := true; end if;
  end loop;
  kn := public.sp_orari_chiave(v_g, v_ora, v_sera, v_giro);
  for r in select z.v, z.o from jsonb_array_elements(p_voci) with ordinality z(v, o) where z.v ->> 'sez' = 'convocazioni' and z.v ->> 'forma' = 'riga' order by z.o loop
    v_o := public.sp_orari_cella((public.sch_celle(public.sp_orari_testo_voce(r.v)))[1]) ->> 'ora';
    k := public.sp_orari_chiave(coalesce(g -> (r.v ->> 'id') ->> 'vale', ''), v_o, v_sera, v_giro);
    if left(k, 4) = left(kn, 4) and v_o is null and v_ora is not null then   -- riga senza ora: resta attaccata a quella che la precede
      if v_dopo = r.o - 1 then v_dopo := r.o; end if;
    elsif k <= kn then v_dopo := r.o; elsif v_prima is null then v_prima := r.o - 1; end if;
  end loop;
  return coalesce(v_dopo, v_prima, v_fondo);
end $$;
create or replace function public.sp_orari_chiave(p_giorno text, p_ora text, p_sera boolean, p_giro boolean)
returns text language sql immutable set search_path = '' as $$
  select case when p_giorno = '' then '0000' else lpad((case when p_giro and right(p_giorno, 2) in ('01', '02') then right(p_giorno, 2)::integer + 12 else right(p_giorno, 2)::integer end)::text, 2, '0') || left(p_giorno, 2) end
         || case when p_ora is null then '2' when p_ora < '05:00' and p_sera then '1' else '0' end || coalesce(p_ora, '')
$$;

-- ═══════════════════════════════════════════════ 5. che cosa si risponde di una voce
create or replace function public.sp_orari_mostra(p jsonb)
returns jsonb language plpgsql immutable set search_path = '' as $$
declare t text := public.sp_orari_testo_voce(p); c text[]; o jsonb; f jsonb := coalesce(p -> 'campi', '{}'::jsonb); v_manca jsonb := '[]'::jsonb;
begin
  o := jsonb_build_object('id', p -> 'id', 'tipo', case when p ->> 'sez' = 'pasti' then 'pasto' else 'orario' end, 'testo', t, 'toccata', coalesce((p ->> 'toccata')::boolean, false));
  if p ->> 'sez' = 'convocazioni' then
    c := public.sch_celle(t);
    if cardinality(c) = 5 then
      o := o || (public.sp_orari_cella(c[1]) - 'tra' - 'tbc') || jsonb_build_object('cosa', nullif(c[2], ''), 'chi', nullif(c[3], ''), 'dove', nullif(c[4], ''), 'nota', nullif(c[5], ''));
    end if;
    f := f - 'giorno' - 'ora' - 'fine' - 'quando' - 'cosa' - 'chi' - 'dove' - 'nota';   -- queste si leggono dalla riga: un dato solo
  else
    f := f - 'testo';
    if f ? 'quale' and coalesce(f ->> 'stato', '') <> 'non_serve' and not (f ? 'se_ne_occupa') then v_manca := '["se_ne_occupa"]'::jsonb; end if;
  end if;
  o := o || f;
  if p ? 'riga' then o := o || jsonb_build_object('com_era', p -> 'originale'); end if;
  if p ? 'da' then o := o || jsonb_build_object('cambiata_da', p -> 'da', 'cambiata_il', p -> 'il'); end if;
  if v_manca <> '[]'::jsonb then o := o || jsonb_build_object('manca', v_manca); end if;
  return jsonb_strip_nulls(o);
end $$;
-- `giorno_vale` = il giorno in cui la riga cade davvero (scritto, o preso dalla riga sopra); `dopo` = la riga che ha sopra
create or replace function public.sp_orari_mostra_tutte(p_voci jsonb, p_solo text[], p_tel boolean)
returns jsonb language sql immutable set search_path = '' as $$
  with g as (select public.sp_orari_giorni(p_voci) as j),
  v as (select z.o, z.v, coalesce(lag(z.v ->> 'id') over (partition by z.v ->> 'sez' order by z.o), 'inizio') as dopo from jsonb_array_elements(p_voci) with ordinality z(v, o) where z.v ->> 'forma' = 'riga'),
  m as (select v.o, public.sp_orari_mostra(v.v) || jsonb_build_object('dopo', v.dopo) || jsonb_strip_nulls(jsonb_build_object('giorno_vale', g.j -> (v.v ->> 'id') ->> 'vale')) as x from v, g where p_solo is null or v.v ->> 'id' = any (p_solo))
  select coalesce(jsonb_agg(case when coalesce(p_tel, false) then m.x else public.sp_maschera_json(m.x) end order by m.o), '[]'::jsonb) from m
$$;

-- ═══════════════════════════════════════════════ 6. leggere (non scrive niente)
create or replace function public.sp_orari_leggi_per(p_uid uuid, p_id uuid, p_tel boolean default false)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare c jsonb;
begin
  if not public.sp_orari_attivo() then return jsonb_build_object('ok', false, 'errore', 'spazi_spenti'); end if;
  if not public.sch_assicura(p_uid, p_id) then return jsonb_build_object('ok', false, 'errore', 'non_trovato'); end if;
  c := public.sp_orari_calcola(p_id);
  if not (c ->> 'ok')::boolean then return jsonb_build_object('ok', false, 'errore', 'testo_non_convertibile', 'usa', 'aggiorna_sezione'); end if;
  return jsonb_build_object('ok', true, 'id', p_id, 'spazio', 'orari', 'versione', c -> 'versione', 'revisione', (select h.revisione from public.stageplot_schede h where h.project_id = p_id),
    'aggiornato_il', c -> 'aggiornato_il', 'aggiornato_da', c -> 'aggiornato_da', 'telefoni_oscurati', not coalesce(p_tel, false), 'voci', public.sp_orari_mostra_tutte(c -> 'voci', null, p_tel));
end $$;

-- chi scrive una sezione salva nello spazio anche l'altra, riallineata al suo testo: se è diversa da com'era salvata, la riga di cronologia se la porta (`altra`), così un ripristino riparte da ciò che la lettura mostrava
create or replace function public.sp_orari_altra(p_id uuid, p_sez text, p_voci jsonb)
returns jsonb language sql stable security definer set search_path = '' as $$
  with a as (select coalesce(jsonb_agg(z.x order by z.o), '[]'::jsonb) as v from jsonb_array_elements(p_voci) with ordinality z(x, o) where z.x ->> 'sez' <> p_sez),
  b as (select coalesce((select jsonb_agg(z.x order by z.o) from public.stageplot_spazi s, jsonb_array_elements(s.dati -> 'voci') with ordinality z(x, o) where s.project_id = p_id and s.spazio = 'orari' and z.x ->> 'sez' <> p_sez), '[]'::jsonb) as v)
  select case when a.v is distinct from b.v and char_length(a.v::text) + char_length(p_voci::text) <= 90000 then jsonb_build_object('altra', a.v) else '{}'::jsonb end from a, b
$$;

-- ═══════════════════════════════════════════════ 7. cambiare: tutte le operazioni o nessuna
create or replace function public.sp_orari_modifica_per(p_uid uuid, p_id uuid, p_operazioni jsonb, p_versione integer, p_fonte text, p_client text, p_puo boolean, p_tel boolean default false)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  c jsonb; v_voci jsonb; v_0 jsonb; v_prec jsonb; v_n integer; v_rev integer; v_ver integer; op jsonb; v_op text; v_id text; v jsonb; v_pos integer; v_da integer; v_msg text; s text; t0 text; t1 text; v_tocc text[] := '{}'; v_tolte text[] := '{}';
  v_sez jsonb := '[]'::jsonb; v_nv integer; v_f jsonb; v_parte jsonb; v_camb text[] := '{}'; v_e integer; v_sv integer := 0; v_i integer := 0; v_mosse text[] := '{}';
begin
  if not public.sp_orari_attivo() then return jsonb_build_object('ok', false, 'errore', 'spazi_spenti'); end if;
  if not public.sch_assicura(p_uid, p_id) then return jsonb_build_object('ok', false, 'errore', 'non_trovato'); end if;
  if not coalesce(p_puo, false) then return jsonb_build_object('ok', false, 'errore', 'scrittura_non_permessa'); end if;
  if p_versione is null or p_versione < 1 then return jsonb_build_object('ok', false, 'errore', 'forma_non_valida', 'elenco', jsonb_build_array('versione: serve la versione letta')); end if;
  if jsonb_typeof(p_operazioni) is distinct from 'array' or jsonb_array_length(p_operazioni) not between 1 and 50 or octet_length(p_operazioni::text) > 100000 then
    return jsonb_build_object('ok', false, 'errore', 'forma_non_valida', 'elenco', jsonb_build_array('operazioni: da 1 a 50, fino a 100000 byte')); end if;
  select h.revisione into v_rev from public.stageplot_schede h where h.project_id = p_id for update;   -- lo stesso lucchetto di chi scrive il testo
  perform 1 from public.stageplot_scheda_sezioni z where z.project_id = p_id and z.sezione in ('convocazioni', 'pasti') order by z.sezione for update;
  c := public.sp_orari_calcola(p_id);
  if not (c ->> 'ok')::boolean then return jsonb_build_object('ok', false, 'errore', 'testo_non_convertibile', 'usa', 'aggiorna_sezione'); end if;
  v_voci := c -> 'voci'; v_0 := v_voci; v_n := (c ->> 'n')::integer; v_ver := (c ->> 'versione')::integer;
  if v_ver <> p_versione then
    return jsonb_build_object('ok', false, 'errore', 'versione_cambiata', 'spazio', 'orari', 'versione_attuale', v_ver, 'dati_attuali', jsonb_build_object('voci', public.sp_orari_mostra_tutte(v_voci, null, p_tel)));
  end if;
  begin
    for op in select z.val from jsonb_array_elements(p_operazioni) with ordinality z(val, o) order by z.o loop
      if jsonb_typeof(op) is distinct from 'object' or jsonb_typeof(op -> 'op') is distinct from 'string' then raise exception 'operazione: attesa {"op": …}' using errcode = 'SP001'; end if;
      v_i := v_i + 1; v_op := op ->> 'op'; v_prec := v_voci; v_id := op ->> 'id';
      if v_op in ('cambia', 'togli', 'sposta', 'com_era') then
        v_da := public.sp_pos(v_voci, v_id);
        if v_id is null or v_da = 0 then raise exception '%: id % non trovato', v_op, left(coalesce(v_id, ''), 12) using errcode = 'SP001'; end if;
        v := v_voci -> (v_da - 1);
        if v ->> 'forma' <> 'riga' then raise exception '%: % è l''intestazione o uno spazio vuoto', v_op, v_id using errcode = 'SP001'; end if;
      end if;
      if v_op = 'aggiungi' then
        v := op -> 'voce';
        if jsonb_typeof(v) is distinct from 'object' or coalesce(v ->> 'tipo', '') not in ('orario', 'pasto') then raise exception 'aggiungi: serve «voce» con «tipo» orario o pasto' using errcode = 'SP001'; end if;
        s := case v ->> 'tipo' when 'orario' then 'convocazioni' else 'pasti' end;
        v_f := public.sp_orari_campi(s, v - 'tipo');
        if s = 'convocazioni' and v_f ->> 'cosa' is null then raise exception 'cosa: manca che cosa si fa a quell''ora' using errcode = 'SP001'; end if;
        if s = 'pasti' and v_f ->> 'quale' is null and v_f ->> 'testo' is null then raise exception 'quale: manca che pasto è (pranzo, cena…)' using errcode = 'SP001'; end if;
        if s = 'convocazioni' and not exists (select 1 from jsonb_array_elements(v_voci) z(x) where z.x ->> 'sez' = s) then
          select coalesce(jsonb_agg(z.x || jsonb_build_object('id', 'o' || (v_n + z.o)) order by z.o), '[]'::jsonb) into v_parte from jsonb_array_elements(public.sp_orari_righe(s, public.sch_modello(s))) with ordinality z(x, o);
          v_voci := v_parte || v_voci; v_n := v_n + 2; v_prec := v_voci;
        end if;
        v_n := v_n + 1; v_id := 'o' || v_n;
        v := public.sp_orari_cambia(jsonb_build_object('id', v_id, 'sez', s, 'forma', 'riga'), v_f, p_fonte);
      elsif v_op = 'cambia' then
        v := public.sp_orari_cambia(v, public.sp_orari_campi(v ->> 'sez', op -> 'campi'), p_fonte);
        v_voci := jsonb_set(v_voci, array[(v_da - 1)::text], v);
      elsif v_op = 'com_era' then
        v := v - 'riga' - 'campi' - 'toccata' - 'da' - 'il';
        v_voci := jsonb_set(v_voci, array[(v_da - 1)::text], v);
      elsif v_op = 'togli' then
        v_voci := public.sp_togli(v_voci, v_id); v_tolte := v_tolte || v_id;
      elsif v_op = 'sposta' then
        v_voci := public.sp_togli(v_voci, v_id); s := v ->> 'sez'; v_mosse := v_mosse || v_id;
        if op ->> 'dopo' is null then raise exception 'sposta: serve «dopo» (un id, o «inizio»)' using errcode = 'SP001'; end if;
      else raise exception 'operazione «%» non ammessa per gli orari (aggiungi, cambia, togli, sposta, com_era)', left(v_op, 24) using errcode = 'SP001'; end if;
      if v_op in ('aggiungi', 'sposta') then
        if op ->> 'dopo' = 'inizio' then   -- prima riga della sezione, sotto l'intestazione
          select coalesce(max(z.o), case when s = 'pasti' then (select count(*) from jsonb_array_elements(v_voci) q(x) where q.x ->> 'sez' = 'convocazioni') else 0 end) into v_pos
            from jsonb_array_elements(v_voci) with ordinality z(x, o) where z.x ->> 'sez' = s and z.x ->> 'forma' in ('testa', 'separatore');
        elsif op ->> 'dopo' is not null then
          v_pos := public.sp_pos(v_voci, op ->> 'dopo');
          if v_pos = 0 or v_voci -> (v_pos - 1) ->> 'sez' <> s or v_voci -> (v_pos - 1) ->> 'forma' = 'testa' then raise exception '%: «dopo» %: non è una riga della stessa sezione', v_op, left(op ->> 'dopo', 12) using errcode = 'SP001'; end if;
        else v_pos := public.sp_orari_posto(v_voci, v); end if;
        v_voci := public.sp_inserisci(v_voci, v, v_pos);
        if v_op = 'aggiungi' then v_voci := public.sp_orari_giorno_nuova(v_prec, v_voci, v_id, p_fonte); end if;
      end if;
      if v_op <> 'cambia' or op -> 'campi' ?| array['giorno', 'ora', 'quando'] then v_voci := public.sp_orari_tieni_giorni(v_prec, v_voci, case when v_op in ('aggiungi', 'cambia', 'com_era') then v_id end, p_fonte); end if;
    end loop;
    v_i := null;
    -- la forma del testo che ne esce: non si aggiungono errori a quelli che c'erano già
    foreach s in array array['convocazioni', 'pasti'] loop
      t0 := public.sp_orari_md(v_0, s); t1 := public.sp_orari_md(v_voci, s);
      if t1 = t0 then continue; end if;
      v_e := cardinality(public.sch_errori(s, t1));
      if v_e > cardinality(public.sch_errori(s, t0)) then raise exception '%', array_to_string(public.sch_errori(s, t1), E'\n') using errcode = 'SP001'; end if;
    end loop;
    if pg_column_size(jsonb_build_object('voci', v_voci)) > 390000 then raise exception 'orari: troppe righe' using errcode = 'SP001'; end if;
  exception when sqlstate 'SP001' then
    get stacked diagnostics v_msg = message_text;
    return jsonb_build_object('ok', false, 'errore', 'forma_non_valida', 'elenco', to_jsonb(string_to_array(v_msg, E'\n'))) || jsonb_strip_nulls(jsonb_build_object('posizione', v_i));   -- quale operazione non va (da 1)
  end;
  -- che cosa è cambiato: le voci diverse da prima, e le sezioni a cui appartengono (anche solo per un campo che nel testo non si vede)
  select coalesce(array_agg(z.x ->> 'id'), '{}') into v_tocc from jsonb_array_elements(v_voci) z(x) where not exists (select 1 from jsonb_array_elements(v_0) y(x) where y.x = z.x);
  foreach s in array array['convocazioni', 'pasti'] loop
    if (select coalesce(jsonb_agg(z.x order by z.o), '[]'::jsonb) from jsonb_array_elements(v_voci) with ordinality z(x, o) where z.x ->> 'sez' = s)
       is distinct from (select coalesce(jsonb_agg(z.x order by z.o), '[]'::jsonb) from jsonb_array_elements(v_0) with ordinality z(x, o) where z.x ->> 'sez' = s) then v_camb := v_camb || s; end if;
  end loop;
  if cardinality(v_camb) = 0 then return jsonb_build_object('ok', true, 'nessun_cambiamento', true, 'spazio', 'orari', 'versione', v_ver, 'revisione', v_rev); end if;
  update public.stageplot_schede h set revisione = h.revisione + 1 where h.project_id = p_id;
  foreach s in array v_camb loop
    select jsonb_agg(z.x order by z.o) into v_parte from jsonb_array_elements(v_voci) with ordinality z(x, o) where z.x ->> 'sez' = s;
    v_parte := jsonb_build_object('voci', coalesce(v_parte, '[]'::jsonb)) || case when cardinality(v_camb) = 1 then public.sp_orari_altra(p_id, s, v_voci) else '{}'::jsonb end; t1 := public.sp_orari_md(v_voci, s);
    update public.stageplot_scheda_sezioni x set testo = t1, versione = x.versione + 1, aggiornato_il = now(), aggiornato_da = p_fonte where x.project_id = p_id and x.sezione = s returning x.versione into v_nv;
    insert into public.stageplot_scheda_storico (project_id, user_id, revisione, sezione, versione, testo, fonte, client, tipo, dati)
      values (p_id, p_uid, v_rev + 1, s, v_nv, t1, p_fonte, p_client, 'scrittura', case when char_length(v_parte::text) <= 100000 then v_parte end);
    v_sez := v_sez || jsonb_build_array(jsonb_build_object('sezione', s, 'versione', v_nv));
  end loop;
  v_sv := v_ver + cardinality(v_camb);
  insert into public.stageplot_spazi as z (project_id, spazio, user_id, dati, versione, aggiornato_da, ultimo_n) values (p_id, 'orari', p_uid, jsonb_build_object('voci', v_voci), v_sv, p_fonte, v_n)
    on conflict (project_id, spazio) do update set dati = excluded.dati, versione = excluded.versione, aggiornato_il = now(), aggiornato_da = excluded.aggiornato_da, ultimo_n = greatest(z.ultimo_n, excluded.ultimo_n);
  return jsonb_build_object('ok', true, 'spazio', 'orari', 'versione', v_sv, 'revisione', v_rev + 1, 'revisione_prima', nullif(v_rev, 0), 'sezioni', v_sez, 'tolte', to_jsonb(v_tolte), 'voci', public.sp_orari_mostra_tutte(v_voci, v_tocc || v_mosse, p_tel));
end $$;

-- ═══════════════════════════════════════════════ 7b. ripristinare: con il testo tornano i campi di ALLORA
-- le righe di una sezione alla revisione chiesta: gli ultimi dati salvati fino a lì, riallineati al testo di allora. I codici delle righe che ci sono ancora restano quelli di adesso
create or replace function public.sp_orari_a(p_id uuid, p_sez text, p_revisione integer, p_adesso jsonb, p_n integer)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v jsonb := '[]'::jsonb; r record; v_ora jsonb; i integer; n integer := p_n; v_id text; k constant integer := 900000; usati text[]; v_t text := '';
begin
  select x.v into v from (select h.revisione as r, h.sezione = p_sez as sua, case when h.sezione = p_sez then h.dati -> 'voci' else h.dati -> 'altra' end as v
    from public.stageplot_scheda_storico h where h.project_id = p_id and h.sezione in ('convocazioni', 'pasti') and h.revisione <= p_revisione and h.dati is not null) x where x.v is not null order by x.r desc, x.sua desc limit 1;
  if not found then v := '[]'::jsonb; end if;
  -- lo stesso criterio di `sp_orari_calcola`: conta il testo di allora, non i passaggi in mezzo
  select h.testo, h.tipo into r from public.stageplot_scheda_storico h where h.project_id = p_id and h.sezione = p_sez and h.revisione <= p_revisione order by h.revisione desc limit 1;
  v_t := coalesce(r.testo, '');
  if public.sp_orari_md(v, p_sez) is distinct from v_t or v = '[]'::jsonb then
    v_ora := null;
    if r.tipo = 'ripristino' then select h.dati -> 'voci' into v_ora from public.stageplot_scheda_storico h where h.project_id = p_id and h.sezione = p_sez and h.revisione <= p_revisione and h.testo = v_t and h.dati is not null order by h.revisione desc limit 1; end if;
    v := coalesce(public.sp_orari_senza_conferme(v_ora), public.sp_orari_allinea(v, public.sp_orari_righe(p_sez, v_t), k));
  end if;
  select coalesce(array_agg(z.x ->> 'id'), '{}') into usati from jsonb_array_elements(v) z(x);
  v_ora := public.sp_orari_allinea((select coalesce(jsonb_agg(z.x order by z.o), '[]'::jsonb) from jsonb_array_elements(p_adesso) with ordinality z(x, o) where z.x ->> 'sez' = p_sez), public.sp_orari_righe(p_sez, v_t), k + 50000);
  for i in 0 .. jsonb_array_length(v) - 1 loop
    if substr(v -> i ->> 'id', 2)::integer <= k then continue; end if;
    v_id := v_ora -> i ->> 'id';
    if v_id is null or v_id = any (usati) or substr(v_id, 2)::integer > k then n := n + 1; v_id := 'o' || n; end if;
    usati := usati || v_id; v := jsonb_set(v, array[i::text, 'id'], to_jsonb(v_id));
  end loop;
  return v;
end $$;

-- la cronologia è immutabile: i campi della sezione ripristinata entrano nella sua riga mentre nasce (li prepara `sp_orari_ripristina`, valgono solo in quella transazione)
create or replace function public.sp_orari_trg_ripristino()
returns trigger language plpgsql set search_path = '' as $$
declare j jsonb := nullif(current_setting('stageplot.orari_' || new.sezione, true), '')::jsonb;
begin
  if j is not null and new.dati is null and j ->> 'id' = new.project_id::text and public.sp_orari_md(j -> 'voci', new.sezione) = new.testo then
    j := j - 'id'; if char_length(j::text) > 100000 then j := j - 'altra'; end if;
    if char_length(j::text) <= 100000 then new.dati := j; end if;
  end if;
  return new;
end $$;
drop trigger if exists sp_orari_ripristino on public.stageplot_scheda_storico;
create trigger sp_orari_ripristino before insert on public.stageplot_scheda_storico for each row when (new.tipo = 'ripristino' and new.sezione in ('convocazioni', 'pasti')) execute function public.sp_orari_trg_ripristino();

create or replace function public.sp_orari_ripristina(p_uid uuid, p_id uuid, p_revisione integer, p_sezione text, p_fonte text, p_client text, p_puo boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_sez text := public.sch_sezione(p_sezione); c jsonb; t jsonb := '{}'::jsonb; r jsonb; s text; v jsonb; v_ora jsonb; v_voci jsonb := '[]'::jsonb; v_n integer; v_rev integer; v_nv integer; v_scritto boolean := false; v_mie jsonb := '[]'::jsonb;
begin
  if not public.sp_orari_attivo() or not coalesce(p_puo, false) or p_revisione is null or p_revisione < 1 or (p_sezione is not null and coalesce(v_sez, '') not in ('convocazioni', 'pasti'))
     or not exists (select 1 from public.stageplot_spazi z where z.project_id = p_id and z.spazio = 'orari' and z.user_id = p_uid) or not public.sch_assicura(p_uid, p_id) then
    return public.sch_ripristina_per_int(p_uid, p_id, p_revisione, p_sezione, p_fonte, p_client, p_puo);   -- mai usati gli orari a righe: come prima
  end if;
  select h.revisione into v_rev from public.stageplot_schede h where h.project_id = p_id for update;
  c := public.sp_orari_calcola(p_id);
  if p_revisione > v_rev or not (c ->> 'ok')::boolean then return public.sch_ripristina_per_int(p_uid, p_id, p_revisione, p_sezione, p_fonte, p_client, p_puo); end if;
  v_n := (c ->> 'n')::integer;
  foreach s in array array['convocazioni', 'pasti'] loop
    if v_sez is not null and v_sez <> s then continue; end if;
    v := public.sp_orari_a(p_id, s, p_revisione, c -> 'voci', v_n); v_n := greatest(v_n, public.sp_orari_max(v)); t := t || jsonb_build_object(s, v);
    perform set_config('stageplot.orari_' || s, (jsonb_build_object('id', p_id, 'voci', v) || public.sp_orari_altra(p_id, s, c -> 'voci'))::text, true);
  end loop;
  r := public.sch_ripristina_per_int(p_uid, p_id, p_revisione, p_sezione, p_fonte, p_client, p_puo);
  perform set_config('stageplot.orari_convocazioni', '', true), set_config('stageplot.orari_pasti', '', true);
  if not coalesce((r ->> 'ok')::boolean, false) then return r; end if;
  foreach s in array array['convocazioni', 'pasti'] loop
    select coalesce(jsonb_agg(z.x order by z.o), '[]'::jsonb) into v_ora from jsonb_array_elements(c -> 'voci') with ordinality z(x, o) where z.x ->> 'sez' = s;
    v := t -> s;
    if v is null or public.sp_orari_md(v, s) is distinct from (select x.testo from public.stageplot_scheda_sezioni x where x.project_id = p_id and x.sezione = s) then v_voci := v_voci || v_ora; continue; end if;
    if exists (select 1 from jsonb_array_elements(coalesce(r -> 'sezioni', '[]'::jsonb)) z(x) where z.x ->> 'sezione' = s) then v_scritto := true;
    elsif (select jsonb_agg(z.x - 'id' order by z.o) from jsonb_array_elements(v) with ordinality z(x, o)) is distinct from (select jsonb_agg(z.x - 'id' order by z.o) from jsonb_array_elements(v_ora) with ordinality z(x, o)) then
      -- testo uguale, campi diversi: è comunque un cambiamento, e si deve poter annullare a sua volta
      if (r ->> 'nessun_cambiamento')::boolean and not v_scritto then update public.stageplot_schede h set revisione = h.revisione + 1 where h.project_id = p_id returning h.revisione into v_rev; r := jsonb_build_object('ok', true, 'revisione', v_rev, 'ripristinate_a', p_revisione, 'sezioni', '[]'::jsonb); end if;
      update public.stageplot_scheda_sezioni x set versione = x.versione + 1, aggiornato_il = now(), aggiornato_da = p_fonte where x.project_id = p_id and x.sezione = s returning x.versione into v_nv;
      insert into public.stageplot_scheda_storico (project_id, user_id, revisione, sezione, versione, testo, fonte, client, tipo, dati)
        values (p_id, p_uid, (r ->> 'revisione')::integer, s, v_nv, public.sp_orari_md(v, s), p_fonte, p_client, 'ripristino', case when char_length(v::text) <= 99000 then jsonb_build_object('voci', v) || public.sp_orari_altra(p_id, s, c -> 'voci') end);
      v_mie := v_mie || jsonb_build_array(jsonb_build_object('sezione', s, 'nome', public.sch_nome(s), 'versione', v_nv)); v_scritto := true;
    else v := v_ora; end if;
    v_voci := v_voci || v;
  end loop;
  if v_scritto then
    update public.stageplot_spazi z set dati = jsonb_build_object('voci', v_voci), versione = (select sum(x.versione) from public.stageplot_scheda_sezioni x where x.project_id = p_id and x.sezione in ('convocazioni', 'pasti')),
      ultimo_n = greatest(z.ultimo_n, v_n), aggiornato_il = now(), aggiornato_da = p_fonte where z.project_id = p_id and z.spazio = 'orari';
  end if;
  return case when v_mie = '[]'::jsonb then r else r || jsonb_build_object('sezioni', (r -> 'sezioni') || v_mie) end;
end $$;
-- la guardia della 0133, uguale: cambia solo chi chiama in fondo
create or replace function public.sch_ripristina_per(p_uid uuid, p_id uuid, p_revisione integer, p_sezione text, p_fonte text, p_client text, p_puo boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_min integer;
begin
  -- solo per un progetto dell'utente (per gli altri risponde la funzione interna, «non_trovato»); sezione sconosciuta: la rifiuta la funzione interna
  if p_revisione is not null and p_revisione >= 1
     and exists (select 1 from public.stageplot_projects pr where pr.id = p_id and pr.user_id = p_uid) then
    select min(m.minima) into v_min from (
      select min(h.revisione) as minima from public.stageplot_scheda_storico h
       where h.project_id = p_id and (p_sezione is null or h.sezione = p_sezione)
       group by h.sezione having count(*) >= 200
    ) m;
    if v_min is not null and p_revisione < v_min then
      return jsonb_build_object('ok', false, 'errore', 'revisione_non_trovata', 'motivo', 'revisione_troppo_vecchia', 'revisione_minima', v_min);
    end if;
  end if;
  return public.sp_orari_ripristina(p_uid, p_id, p_revisione, p_sezione, p_fonte, p_client, p_puo);
end $$;

-- ═══════════════════════════════════════════════ 8. le porte (0125): stessa firma, stesso corpo; `orari` passa di qui solo con l'interruttore acceso
create or replace function public.sp_leggi_quale(p_uid uuid, p_id uuid, p_spazio text, p_tel boolean default false)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if p_spazio = 'orari' and public.sp_orari_attivo() then return public.sp_orari_leggi_per(p_uid, p_id, p_tel); end if;
  -- la sonda del connettore (progetto inesistente, spazio `scaletta`) sa così che gli orari ci sono, senza una chiamata in più. Spento: la risposta di prima
  if p_id = '00000000-0000-0000-0000-000000000000' and public.sp_orari_attivo() then return public.sp_leggi_per(p_uid, p_id, p_spazio, p_tel) || '{"orari":true}'::jsonb; end if;
  return public.sp_leggi_per(p_uid, p_id, p_spazio, p_tel);
end $$;
create or replace function public.sp_modifica_quale(p_uid uuid, p_id uuid, p_spazio text, p_operazioni jsonb, p_versione integer, p_fonte text, p_client text, p_puo boolean, p_tel boolean default false)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if p_spazio = 'orari' and public.sp_orari_attivo() then return public.sp_orari_modifica_per(p_uid, p_id, p_operazioni, p_versione, p_fonte, p_client, p_puo, p_tel); end if;
  return public.sp_modifica_per(p_uid, p_id, p_spazio, p_operazioni, p_versione, p_fonte, p_client, p_puo, p_tel);
end $$;
create or replace function public.mcp_spazio_leggi(p_chiave text, p_id uuid, p_spazio text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_a jsonb; v_uid uuid;
begin
  v_a := public.mcp_chiave_apri(p_chiave);
  if (v_a ->> 'ok')::boolean is not true then return v_a; end if;
  v_uid := (v_a ->> 'user_id')::uuid;
  return public.sp_leggi_quale(v_uid, p_id, p_spazio);
end $$;
create or replace function public.mcp_utente_spazio_leggi(p_id uuid, p_spazio text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_a jsonb; v_uid uuid;
begin
  v_a := public.mcp_utente_apri();
  if (v_a ->> 'ok')::boolean is not true then return v_a; end if;
  v_uid := (v_a ->> 'user_id')::uuid;
  return public.sp_leggi_quale(v_uid, p_id, p_spazio);
end $$;
create or replace function public.spazio_leggi(p_id uuid, p_spazio text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := public.mcp_uid_app();
begin
  if v_uid is null then return jsonb_build_object('ok', false, 'errore', 'non_autenticato'); end if;
  return public.sp_leggi_quale(v_uid, p_id, p_spazio, true);   -- l'app è del proprietario: telefoni interi, come la scheda
end $$;
create or replace function public.mcp_spazio_modifica(p_chiave text, p_id uuid, p_spazio text, p_operazioni jsonb, p_versione integer)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_a jsonb; v_uid uuid; v_r jsonb;
begin
  v_a := public.mcp_chiave_apri(p_chiave);
  if (v_a ->> 'ok')::boolean is not true then return v_a; end if;
  v_uid := (v_a ->> 'user_id')::uuid;
  v_r := public.sp_modifica_quale(v_uid, p_id, p_spazio, p_operazioni, p_versione, 'chiave', null, public.mcp_permesso(v_uid, null, p_chiave, 'scrittura'));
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
  v_r := public.sp_modifica_quale(v_uid, p_id, p_spazio, p_operazioni, p_versione, 'mcp', v_client, public.mcp_permesso(v_uid, v_client, null, 'scrittura'));
  perform public.mcp_peso_utente(v_uid, 1);
  return v_r;
end $$;
create or replace function public.spazio_modifica(p_id uuid, p_spazio text, p_operazioni jsonb, p_versione integer)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := public.mcp_uid_app();
begin
  if v_uid is null then return jsonb_build_object('ok', false, 'errore', 'non_autenticato'); end if;
  return public.sp_modifica_quale(v_uid, p_id, p_spazio, p_operazioni, p_versione, 'app', null, true, true);
end $$;

-- ═══════════════════════════════════════════════ 9. permessi: le funzioni interne solo a service_role; le porte tengono i loro (create or replace, stessa firma)
do $$
declare f record;
begin
  for f in select p.oid::regprocedure as sg from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'public' and (p.proname like 'sp\_orari\_%' or p.proname in ('sp_leggi_quale', 'sp_modifica_quale')) loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sg);
    execute format('grant execute on function %s to service_role', f.sg);
  end loop;
end $$;
