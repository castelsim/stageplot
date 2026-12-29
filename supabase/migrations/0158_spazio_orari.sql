-- 0158 · Lo spazio `orari` (convocazioni e pasti): ogni orario è una riga con un codice, che si cambia da sola. Sopra la 0125, la 0134 e la 0138.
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
--  7. ANNULLA: ogni modifica è una revisione della scheda (`revisione_prima` nella risposta); `ripristina_scheda` riporta testo e campi. Operazione `com_era`: la riga torna alle sue parole.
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

-- le voci di ADESSO: quelle salvate se il testo è ancora il loro specchio, altrimenti riallineate. Non scrive. `ok` = il testo si ricompone identico.
create or replace function public.sp_orari_calcola(p_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_s public.stageplot_spazi%rowtype; v_voci jsonb := '[]'::jsonb; v_n integer := 0; v_ver integer := 0; v_quando timestamptz; v_da text; v_v jsonb; v_h jsonb; s text; z record; v_ok boolean := true;
begin
  select * into v_s from public.stageplot_spazi x where x.project_id = p_id and x.spazio = 'orari';
  if found then v_n := greatest(v_s.ultimo_n, public.sp_orari_max(v_s.dati -> 'voci')); else v_s.dati := '{"voci":[]}'::jsonb; end if;
  foreach s in array array['convocazioni', 'pasti'] loop
    select x.testo, x.versione, x.aggiornato_il, x.aggiornato_da into z from public.stageplot_scheda_sezioni x where x.project_id = p_id and x.sezione = s;
    if not found then continue; end if;
    v_ver := v_ver + z.versione;
    if v_quando is null or z.aggiornato_il > v_quando then v_quando := z.aggiornato_il; v_da := z.aggiornato_da; end if;
    if char_length(z.testo) - char_length(replace(z.testo, E'\n', '')) >= 400 then v_ok := false; continue; end if;   -- oltre 400 righe non è un elenco di orari
    select coalesce(jsonb_agg(x.v order by x.o), '[]'::jsonb) into v_v from jsonb_array_elements(v_s.dati -> 'voci') with ordinality x(v, o) where x.v ->> 'sez' = s;
    if public.sp_orari_md(v_v, s) is distinct from z.testo then
      -- un testo che c'era già (ripristino): tornano anche i codici e i campi di allora
      select h.dati -> 'voci' into v_h from public.stageplot_scheda_storico h where h.project_id = p_id and h.sezione = s and h.testo = z.testo and h.dati is not null order by h.versione desc limit 1;
      if found and public.sp_orari_md(v_h, s) = z.testo then v_v := v_h;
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
  if jsonb_typeof(p) is distinct from 'object' then raise exception 'servono i campi (oggetto)' using errcode = 'SP001'; end if;
  amm := case when p_sez = 'convocazioni' then array['giorno','ora','fine','quando','cosa','chi','dove','nota','presenza','stato','detto_da','detto_il']
              else array['testo','quale','per_chi','quanti','ora','fine','dove','se_ne_occupa','paga','nota','stato','detto_da','detto_il'] end;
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
      if q is null or q like '%TBC%' then e := e || (k || ': attesa «HH:MM»' || case when p_sez = 'convocazioni' then '; se non è un''ora precisa usa «quando»' else '' end); continue; end if;
    elsif k = 'giorno' then
      m := regexp_match(q, '^(?:[[:alpha:]]+\.?,?\s+)?([0-9]{1,2})/([0-9]{1,2})(?:/[0-9]{2,4})?$');
      if m is null or m[1]::integer not between 1 and 31 or m[2]::integer not between 1 and 12 then e := e || 'giorno: atteso «GG/MM» o «GG/MM/AAAA»'::text; continue; end if;
    elsif k = 'presenza' and not (q = any (array['arrivo', 'a_leggio', 'sul_palco'])) then e := e || 'presenza: uno fra arrivo, a_leggio, sul_palco'::text; continue;
    elsif k = 'stato' and not (q = any (case when p_sez = 'pasti' then array['da_chiarire', 'confermato', 'non_serve'] else array['da_chiarire', 'confermato'] end)) then
      e := e || ('stato: uno fra da_chiarire, confermato' || case when p_sez = 'pasti' then ', non_serve' else '' end); continue;
    elsif k = 'quanti' then
      if q !~ '^[0-9]{1,3}$' or q::integer = 0 then e := e || 'quanti: un numero da 1 a 999'::text; continue; end if;
    elsif k = 'paga' and (q ~ '[0-9€$£]' or q ~* '\m(euro|eur)\M') then e := e || 'paga: solo chi paga, mai quanto'::text; continue;
    elsif k in ('quale', 'per_chi') and q ~ '[:|]' then e := e || (k || ': senza «:» e «|»'); continue;
    end if;
    o := o || jsonb_build_object(k, q);
  end loop;
  if p_sez = 'convocazioni' and o ->> 'quando' is not null and (o ->> 'ora' is not null or o ->> 'fine' is not null) then e := e || 'quando: si usa al posto di «ora», non insieme'::text; end if;
  if cardinality(e) > 0 then raise exception '%', array_to_string(e[1:10], E'\n') using errcode = 'SP001'; end if;
  if o = '{}'::jsonb then raise exception 'nessun campo da scrivere' using errcode = 'SP001'; end if;
  return o;
end $$;

-- ciò che un campo aggiunge in coda alla riga: «detto da Tizio il 28/12; da chiarire»
create or replace function public.sp_orari_coda(p jsonb)
returns text language sql immutable set search_path = '' as $$
  select concat_ws('; ', case when p ->> 'detto_da' is not null or p ->> 'detto_il' is not null then concat_ws(' ', 'detto', 'da ' || (p ->> 'detto_da'), 'il ' || (p ->> 'detto_il')) end,
                         case when p ->> 'stato' = 'da_chiarire' then 'da chiarire' end)
$$;
create or replace function public.sp_orari_aperta(p text)
returns boolean language sql immutable set search_path = '' as $$ select coalesce(p, '') ~* '\m(da chiarire|da confermare|da verificare|da definire|tbc|tba)\M' $$;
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
create or replace function public.sp_orari_riga_tab(p_riga text, p_prima jsonb, p_dopo jsonb, p_nuovi jsonb)
returns text language plpgsql immutable set search_path = '' as $$
declare s text[] := public.sp_orari_segmenti(p_riga); c text[] := public.sch_celle(p_riga); o jsonb; v_ora text; v_fine text; v_g text; x text; v_nota text; v_coda text; v_conf boolean := p_nuovi ->> 'stato' = 'confermato'; v_p text;
begin
  if c is null or cardinality(c) <> 5 then raise exception 'la riga non è nella forma «Ora | Cosa | Chi | Dove | Nota»: correggila nel testo' using errcode = 'SP001'; end if;
  if p_nuovi ?| array['giorno', 'ora', 'fine', 'quando'] or v_conf then
    o := public.sp_orari_cella(c[1]);
    v_g := case when p_nuovi ? 'giorno' then p_nuovi ->> 'giorno' else o ->> 'giorno' end;
    if p_nuovi ->> 'quando' is not null then x := p_nuovi ->> 'quando';
    else
      v_ora := case when p_nuovi ? 'ora' then p_nuovi ->> 'ora' else o ->> 'ora' end;
      v_fine := case when p_nuovi ? 'fine' then p_nuovi ->> 'fine' else o ->> 'fine' end;
      if v_ora is null and p_nuovi ->> 'fine' is not null then raise exception 'fine: serve anche «ora»' using errcode = 'SP001'; end if;
      x := case when v_ora is not null then v_ora || coalesce(coalesce(o ->> 'tra', '-') || v_fine, '') || case when o ? 'tbc' and not coalesce(v_conf, false) then ' (TBC)' else '' end
                when p_nuovi ? 'quando' or p_nuovi ? 'ora' then null else o ->> 'quando' end;
    end if;
    x := coalesce(concat_ws(' ', v_g, x), '');
    if p_nuovi ?| array['giorno', 'ora', 'fine', 'quando'] or (o ? 'tbc') then s[2] := case when x = '' then ' ' else ' ' || replace(x, '|', E'\x01') || ' ' end; end if;
  end if;
  if p_nuovi ? 'cosa' or p_nuovi ? 'presenza' then
    x := case when p_nuovi ? 'cosa' then coalesce(p_nuovi ->> 'cosa', '') else c[2] end;
    if x = '' then raise exception 'cosa: serve (per togliere la riga usa «togli»)' using errcode = 'SP001'; end if;
    if p_nuovi ? 'presenza' then x := regexp_replace(x, ',\s*(a leggio|sul palco|arrivo)$', '', 'i'); end if;
    v_p := case p_dopo ->> 'presenza' when 'a_leggio' then 'a leggio' when 'sul_palco' then 'sul palco' when 'arrivo' then 'arrivo' end;
    if v_p is not null and position(v_p in lower(x)) = 0 then x := x || ', ' || v_p; end if;
    s[3] := ' ' || replace(x, '|', E'\x01') || ' ';
  end if;
  if p_nuovi ? 'chi' then s[4] := case when p_nuovi ->> 'chi' is null then ' ' else ' ' || replace(p_nuovi ->> 'chi', '|', E'\x01') || ' ' end; end if;
  if p_nuovi ? 'dove' then s[5] := case when p_nuovi ->> 'dove' is null then ' ' else ' ' || replace(p_nuovi ->> 'dove', '|', E'\x01') || ' ' end; end if;
  if p_nuovi ?| array['nota', 'stato', 'detto_da', 'detto_il'] then
    v_nota := case when p_nuovi ? 'nota' then coalesce(p_nuovi ->> 'nota', '') else public.sp_orari_senza_coda(c[5], public.sp_orari_coda(p_prima), coalesce(v_conf, false)) end;
    s[6] := ' ';   -- «da chiarire» si aggiunge solo se la riga non lo dice già
    v_coda := public.sp_orari_coda(case when p_dopo ->> 'stato' = 'da_chiarire' and public.sp_orari_aperta(array_to_string(s, ' ') || ' ' || v_nota) then p_dopo - 'stato' else p_dopo end);
    x := concat_ws('; ', nullif(v_nota, ''), nullif(v_coda, ''));
    s[6] := case when x = '' then ' ' else ' ' || replace(x, '|', E'\x01') || ' ' end;
  end if;
  x := public.sp_orari_unisci(s);
  if coalesce(v_conf, false) and public.sp_orari_aperta(x) then raise exception 'stato: la riga dice ancora che qualcosa è da chiarire: scrivi il valore giusto in quel campo, poi conferma' using errcode = 'SP001'; end if;
  return x;
end $$;

-- la riga di un pasto. Tre strade: `testo` = la riga intera; solo l'ora (o lo stato) = si cambia quella dentro le parole; i campi a partire da `quale` = la riga si compone.
create or replace function public.sp_orari_riga_pasto(p_riga text, p_prima jsonb, p_dopo jsonb, p_nuovi jsonb)
returns text language plpgsql immutable set search_path = '' as $$
declare
  m text[] := regexp_match(coalesce(p_riga, ''), '^(\s*(?:[-*•]\s+)?)(.*?)(\s*)$'); corpo text := coalesce(m[2], ''); v_conf boolean := coalesce(p_nuovi ->> 'stato' = 'confermato', false); x text; e text; v_coda text; n integer;
  re constant text := '(?<![0-9/.,:])([01]?[0-9]|2[0-3])[:.]([0-5][0-9])(?![0-9/:]|[.,][0-9])';
begin
  if p_dopo ->> 'quale' is not null then
    e := concat_ws(' ', p_dopo ->> 'quale', p_dopo ->> 'per_chi');
    if char_length(e) > 60 then raise exception 'quale e per_chi: insieme oltre 60 caratteri' using errcode = 'SP001'; end if;
    if p_dopo ->> 'fine' is not null and p_dopo ->> 'ora' is null then raise exception 'fine: serve anche «ora»' using errcode = 'SP001'; end if;
    x := concat_ws(', ', case when p_dopo ->> 'stato' = 'non_serve' then 'non serve' end, (p_dopo ->> 'ora') || coalesce('-' || (p_dopo ->> 'fine'), ''),
           (p_dopo ->> 'quanti') || case when p_dopo ->> 'quanti' = '1' then ' persona' else ' persone' end,
           p_dopo ->> 'dove', 'se ne occupa ' || (p_dopo ->> 'se_ne_occupa'), 'paga ' || (p_dopo ->> 'paga'));
    v_coda := public.sp_orari_coda(case when public.sp_orari_aperta(x || ' ' || coalesce(p_dopo ->> 'nota', '')) then p_dopo - 'stato' else p_dopo end);
    x := concat_ws('; ', nullif(x, ''), p_dopo ->> 'nota', nullif(v_coda, ''));
    corpo := e || ':' || case when x = '' then '' else ' ' || x end;
  else
    if p_nuovi ?| array['per_chi', 'quanti', 'dove', 'se_ne_occupa', 'paga', 'nota'] or p_nuovi ->> 'stato' = 'non_serve' then
      raise exception 'pasti: questa riga è testo libero. Manda `testo` (la riga intera) oppure i campi a partire da `quale` (pranzo, cena…)' using errcode = 'SP001'; end if;
    if p_nuovi ? 'testo' then
      if p_nuovi ->> 'testo' is null then raise exception 'testo: vuoto (per togliere la riga usa «togli»)' using errcode = 'SP001'; end if;
      corpo := p_nuovi ->> 'testo';
    end if;
    if p_nuovi ? 'ora' or p_nuovi ? 'fine' then
      select count(*) into n from regexp_matches(corpo, re, 'g');
      x := '(' || re || ')(\s*[-–—]\s*)(' || re || ')';
      if p_nuovi ? 'testo' or p_nuovi ->> 'ora' is null or not (n = 1 or (n = 2 and corpo ~ x)) or (n = 1 and p_nuovi ? 'fine') then
        raise exception 'pasti: in questa riga l''ora da cambiare non è una sola: manda `testo` (la riga intera) oppure i campi a partire da `quale`' using errcode = 'SP001'; end if;
      if n = 2 and p_nuovi ->> 'fine' is not null then corpo := regexp_replace(corpo, x, (p_nuovi ->> 'ora') || '\4' || (p_nuovi ->> 'fine'));
      elsif n = 2 and p_nuovi ? 'fine' then corpo := regexp_replace(corpo, x, p_nuovi ->> 'ora');
      else corpo := regexp_replace(corpo, re, p_nuovi ->> 'ora'); end if;
    end if;
    if p_nuovi ?| array['stato', 'detto_da', 'detto_il'] then
      if not (p_nuovi ? 'testo') then corpo := public.sp_orari_senza_coda(corpo, public.sp_orari_coda(p_prima), v_conf); end if;
      v_coda := public.sp_orari_coda(case when public.sp_orari_aperta(corpo) then p_dopo - 'stato' else p_dopo end);
      if v_coda <> '' then corpo := concat_ws(' — ', nullif(corpo, ''), v_coda); end if;
    end if;
  end if;
  if btrim(corpo) = '' then raise exception 'la riga resterebbe vuota (per toglierla usa «togli»)' using errcode = 'SP001'; end if;
  if v_conf and public.sp_orari_aperta(corpo) then raise exception 'stato: la riga dice ancora che qualcosa è da chiarire: scrivi il valore giusto, poi conferma' using errcode = 'SP001'; end if;
  return coalesce(m[1], '') || corpo || coalesce(m[3], '');
end $$;

-- una voce con i campi nuovi (`p_voce` senza `originale` = riga nuova)
create or replace function public.sp_orari_cambia(p_voce jsonb, p_nuovi jsonb, p_da text)
returns jsonb language plpgsql stable set search_path = '' as $$
declare v_prima jsonb := coalesce(p_voce -> 'campi', '{}'::jsonb); v_dopo jsonb; v_riga text := public.sp_orari_testo_voce(p_voce); v_new text; v jsonb;
begin
  if p_voce ->> 'forma' <> 'riga' then raise exception 'questa riga è l''intestazione o uno spazio vuoto: non si cambia' using errcode = 'SP001'; end if;
  -- un campo riscritto toglie quello che sostituisce
  v_dopo := v_prima || p_nuovi;
  if p_nuovi ? 'testo' then v_dopo := p_nuovi; end if;
  if p_nuovi ? 'quale' then v_dopo := v_dopo - 'testo'; end if;
  if p_nuovi ->> 'quando' is not null then v_dopo := v_dopo - 'ora' - 'fine'; elsif p_nuovi ->> 'ora' is not null then v_dopo := v_dopo - 'quando'; end if;
  if p_nuovi ? 'ora' and p_nuovi ->> 'ora' is null then v_dopo := v_dopo - 'fine'; end if;
  v_dopo := jsonb_strip_nulls(v_dopo);
  if p_voce ->> 'sez' = 'convocazioni' then v_new := public.sp_orari_riga_tab(coalesce(nullif(v_riga, ''), '| | | | | |'), v_prima, v_dopo, p_nuovi);
  else v_new := public.sp_orari_riga_pasto(v_riga, v_prima, v_dopo, p_nuovi); end if;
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
    c := public.sch_celle(public.sp_orari_testo_voce(r.v)); x := public.sp_orari_cella(c[1]) ->> 'giorno';
    g := coalesce(x, g); o := o || jsonb_build_object(r.v ->> 'id', jsonb_build_object('suo', x, 'vale', g));
  end loop;
  return o;
end $$;
-- dopo un'operazione nessun'ALTRA riga deve cambiare giorno: chi lo ereditava da una riga tolta, spostata o cambiata se lo scrive
create or replace function public.sp_orari_tieni_giorni(p_prima jsonb, p_dopo jsonb, p_id text, p_da text)
returns jsonb language plpgsql stable set search_path = '' as $$
declare a jsonb := public.sp_orari_giorni(p_prima); b jsonb; v_out jsonb := p_dopo; r record; i integer := 0;
begin
  for r in select z.v ->> 'id' as id, (z.o - 1)::integer as pos from jsonb_array_elements(p_dopo) with ordinality z(v, o) order by z.o loop
    if not (a ? r.id) then continue; end if;
    b := public.sp_orari_giorni(v_out);
    if (b -> r.id ->> 'vale') is not distinct from (a -> r.id ->> 'vale') or r.id = p_id then continue; end if;
    if a -> r.id ->> 'vale' is null then raise exception 'giorno: le righe senza giorno che seguono finirebbero al %: metti la riga in fondo, o scrivi prima il giorno nelle altre', b -> r.id ->> 'vale' using errcode = 'SP001'; end if;
    v_out := jsonb_set(v_out, array[r.pos::text], public.sp_orari_cambia(v_out -> r.pos, jsonb_build_object('giorno', a -> r.id ->> 'vale'), p_da));
  end loop;
  return v_out;
end $$;

-- dove va una riga nuova senza `dopo`: per ora, se la tabella lo permette; altrimenti in fondo alla sua sezione. Risponde quante voci restano davanti.
create or replace function public.sp_orari_posto(p_voci jsonb, p_nuova jsonb)
returns integer language plpgsql immutable set search_path = '' as $$
declare r record; o jsonb; x jsonb; k text; kn text; v_g boolean; v_fondo integer; v_dopo integer; v_prima integer; g text[];
begin
  select coalesce(max(z.o), case when p_nuova ->> 'sez' = 'convocazioni' then 0 else jsonb_array_length(p_voci) end) into v_fondo
    from jsonb_array_elements(p_voci) with ordinality z(v, o) where z.v ->> 'sez' = p_nuova ->> 'sez' and z.v ->> 'forma' <> 'vuota';
  if p_nuova ->> 'sez' <> 'convocazioni' then return v_fondo; end if;
  x := public.sp_orari_cella((public.sch_celle(public.sp_orari_testo_voce(p_nuova)))[1]);
  if x ->> 'ora' is null then return v_fondo; end if;
  v_g := x ? 'giorno';
  for r in select z.v, z.o from jsonb_array_elements(p_voci) with ordinality z(v, o) where z.v ->> 'sez' = 'convocazioni' and z.v ->> 'forma' = 'riga' order by z.o loop
    o := public.sp_orari_cella((public.sch_celle(public.sp_orari_testo_voce(r.v)))[1]);
    if (o ? 'giorno') <> v_g then return v_fondo; end if;   -- giorni scritti solo in alcune righe: non si indovina
    if o ->> 'ora' is null then continue; end if;
    foreach k in array array['r', 'n'] loop
      declare y jsonb := case k when 'r' then o else x end; t text;
      begin
        g := regexp_match(coalesce(y ->> 'giorno', '0/0'), '([0-9]{1,2})/([0-9]{1,2})');
        t := lpad((case when g[2]::integer in (1, 2) and v_g then g[2]::integer + 12 else g[2]::integer end)::text, 2, '0') || lpad(g[1], 2, '0')   -- gennaio viene dopo dicembre
             || case when (y ->> 'ora') < '05:00' then '1' else '0' end || (y ->> 'ora');   -- dopo mezzanotte = coda della serata
        if k = 'r' then kn := t; elsif kn <= t then v_dopo := r.o; elsif v_prima is null then v_prima := r.o - 1; end if;
      end;
    end loop;
  end loop;
  return coalesce(v_dopo, v_prima, v_fondo);
end $$;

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
create or replace function public.sp_orari_mostra_tutte(p_voci jsonb, p_solo text[], p_tel boolean)
returns jsonb language sql immutable set search_path = '' as $$
  select coalesce(jsonb_agg(case when coalesce(p_tel, false) then public.sp_orari_mostra(z.v) else public.sp_maschera_json(public.sp_orari_mostra(z.v)) end order by z.o), '[]'::jsonb)
    from jsonb_array_elements(p_voci) with ordinality z(v, o) where z.v ->> 'forma' = 'riga' and (p_solo is null or z.v ->> 'id' = any (p_solo))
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

-- ═══════════════════════════════════════════════ 7. cambiare: tutte le operazioni o nessuna
create or replace function public.sp_orari_modifica_per(p_uid uuid, p_id uuid, p_operazioni jsonb, p_versione integer, p_fonte text, p_client text, p_puo boolean, p_tel boolean default false)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  c jsonb; v_voci jsonb; v_0 jsonb; v_prec jsonb; v_n integer; v_rev integer; v_ver integer; op jsonb; v_op text; v_id text; v jsonb; v_pos integer; v_da integer; v_msg text; s text; t0 text; t1 text; v_tocc text[] := '{}'; v_tolte text[] := '{}';
  v_sez jsonb := '[]'::jsonb; v_nv integer; v_f jsonb; v_parte jsonb; v_camb text[] := '{}'; v_e integer; v_sv integer := 0;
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
      v_op := op ->> 'op'; v_prec := v_voci; v_id := op ->> 'id';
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
        if s = 'convocazioni' and v_f ->> 'cosa' is null then raise exception 'aggiungi: un orario ha bisogno di «cosa»' using errcode = 'SP001'; end if;
        if s = 'pasti' and v_f ->> 'quale' is null and v_f ->> 'testo' is null then raise exception 'aggiungi: un pasto ha bisogno di «quale» (pranzo, cena…) o di «testo»' using errcode = 'SP001'; end if;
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
        v_voci := public.sp_togli(v_voci, v_id); s := v ->> 'sez';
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
      end if;
      v_voci := public.sp_orari_tieni_giorni(v_prec, v_voci, case when v_op in ('aggiungi', 'cambia', 'com_era') then v_id end, p_fonte);
    end loop;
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
    return jsonb_build_object('ok', false, 'errore', 'forma_non_valida', 'elenco', to_jsonb(string_to_array(v_msg, E'\n')));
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
    v_parte := jsonb_build_object('voci', coalesce(v_parte, '[]'::jsonb)); t1 := public.sp_orari_md(v_voci, s);
    update public.stageplot_scheda_sezioni x set testo = t1, versione = x.versione + 1, aggiornato_il = now(), aggiornato_da = p_fonte where x.project_id = p_id and x.sezione = s returning x.versione into v_nv;
    insert into public.stageplot_scheda_storico (project_id, user_id, revisione, sezione, versione, testo, fonte, client, tipo, dati)
      values (p_id, p_uid, v_rev + 1, s, v_nv, t1, p_fonte, p_client, 'scrittura', case when char_length(v_parte::text) <= 100000 then v_parte end);
    v_sez := v_sez || jsonb_build_array(jsonb_build_object('sezione', s, 'versione', v_nv));
  end loop;
  v_sv := v_ver + cardinality(v_camb);
  insert into public.stageplot_spazi as z (project_id, spazio, user_id, dati, versione, aggiornato_da, ultimo_n) values (p_id, 'orari', p_uid, jsonb_build_object('voci', v_voci), v_sv, p_fonte, v_n)
    on conflict (project_id, spazio) do update set dati = excluded.dati, versione = excluded.versione, aggiornato_il = now(), aggiornato_da = excluded.aggiornato_da, ultimo_n = greatest(z.ultimo_n, excluded.ultimo_n);
  return jsonb_build_object('ok', true, 'spazio', 'orari', 'versione', v_sv, 'revisione', v_rev + 1, 'revisione_prima', v_rev, 'sezioni', v_sez, 'tolte', to_jsonb(v_tolte), 'voci', public.sp_orari_mostra_tutte(v_voci, v_tocc, p_tel));
end $$;

-- ═══════════════════════════════════════════════ 8. le porte (0125): stessa firma, stesso corpo; `orari` passa di qui solo con l'interruttore acceso
create or replace function public.sp_leggi_quale(p_uid uuid, p_id uuid, p_spazio text, p_tel boolean default false)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if p_spazio = 'orari' and public.sp_orari_attivo() then return public.sp_orari_leggi_per(p_uid, p_id, p_tel); end if;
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
