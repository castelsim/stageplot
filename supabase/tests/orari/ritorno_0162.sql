-- Ritorno della SOLA 0162 (gli orari a righe della 0157 restano). Di norma basta l'interruttore a 0. Le funzioni qui sotto sono quelle della 0157, uguali.
-- I testi delle schede non si toccano: la frase «chiesto il… da confermare» resta scritta e «Chiedi» la riconosce come prima.
begin;
set local lock_timeout = '5s';
update public.mcp_impostazioni set valore = 0 where chiave = 'spazi_orari';
create or replace function public.sp_orari_attivo()
returns boolean language sql stable security definer set search_path = '' as $$
  select public.sp_attivo() and coalesce((select i.valore from public.mcp_impostazioni i where i.chiave = 'spazi_orari'), 0) = 1
$$;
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
create or replace function public.sp_orari_coda(p jsonb)
returns text language sql immutable set search_path = '' as $$ select case when p ->> 'stato' = 'da_chiarire' then 'da chiarire' else '' end $$;
create or replace function public.sp_orari_senza_coda(p_testo text, p_coda text, p_conferma boolean)
returns text language plpgsql immutable set search_path = '' as $$
declare t text := coalesce(p_testo, '');
begin
  if p_coda <> '' and right(t, char_length(p_coda)) = p_coda then t := regexp_replace(left(t, char_length(t) - char_length(p_coda)), '\s*(;|—)?\s*$', ''); end if;
  if p_conferma then t := regexp_replace(t, '(^|\s*[;,—–(-]\s*)(da (chiarire|confermare|verificare|definire)|tbc|tba)\)?\s*$', '', 'i'); end if;
  return t;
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
drop function if exists public.sp_orari_chiesto(text);
drop table if exists public.sp_orari_prova;
commit;
