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
drop function if exists public.sp_orari_chiesto(text), public.sp_orari_domande(text), public.sp_orari_senza_domande(text), public.sp_orari_con_domanda(text, text, text);
drop table if exists public.sp_orari_prova;
commit;
