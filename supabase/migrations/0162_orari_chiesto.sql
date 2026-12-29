-- 0162 · Orari a righe: «chiesto a… il…» come campi della riga, e la prova per pochi account prima dell'accensione (29/12/2026)
-- Resta tutto spento: `spazi_orari` non si tocca.
-- 1. `chiesto_a` (organizzatore, service, teatro, produzione) e `chiesto_il` (GG/MM; senza, oggi): valgono per orari e pasti, dall'app e dall'assistente.
--    La domanda sta SOLO nel testo, con la frase che «Chiedi a chi lo sa» già scrive e riconosce («chiesto il 10/04 al teatro, da confermare»): nei campi non si salva
--    niente, così testo e campi non possono dire due cose. Finisce quando si scrive chi se ne occupa, quando la riga è confermata o non serve, o con `chiesto_a` vuoto.
--    Con due domande nella stessa riga non si sceglie: si cambiano nel testo.
-- 2. `spazi_orari` = 2: accesi solo per gli account in `sp_orari_prova`, e solo nell'app. Il connettore resta spento per tutti finché il valore non è 1.
-- Riscrive quattro funzioni della 0157 (sp_orari_attivo, _campi, _cambia, _mostra). RITORNO INDIETRO: basta il valore 0; per togliere tutto, supabase/tests/orari/ritorno_0162.sql
-- (provato: riporta funzioni e permessi della 0157).
set lock_timeout = '5s';

create table if not exists public.sp_orari_prova (user_id uuid primary key references auth.users(id) on delete cascade);
alter table public.sp_orari_prova enable row level security;
revoke all on table public.sp_orari_prova from public, anon, authenticated;
grant select, insert, delete on table public.sp_orari_prova to service_role;
drop policy if exists o3_oauth_nega on public.sp_orari_prova;   -- la guardia di ogni tabella (0104)
create policy o3_oauth_nega on public.sp_orari_prova as restrictive for all to authenticated using (not coalesce((select auth.jwt()) ? 'client_id', false)) with check (not coalesce((select auth.jwt()) ? 'client_id', false));

create or replace function public.sp_orari_attivo()
returns boolean language sql stable security definer set search_path = '' as $$
  select public.sp_attivo() and case coalesce((select i.valore from public.mcp_impostazioni i where i.chiave = 'spazi_orari'), 0)
    when 1 then true
    when 2 then not coalesce((select auth.jwt()) ? 'client_id', false) and exists (select 1 from public.sp_orari_prova p where p.user_id = (select auth.uid()))
    else false end
$$;

-- le domande scritte in un testo, nelle due lingue dell'app
create or replace function public.sp_orari_domande(p text)
returns text[] language sql immutable set search_path = '' as $$
  select coalesce(array_agg(m[1]), '{}') from regexp_matches(coalesce(p, ''), '(chiesto il [0-9]{1,2}/[0-9]{1,2} [^,;|·]+, da confermare|asked [^,;|·]+ on [0-9]{1,2}/[0-9]{1,2}, to be confirmed)', 'gi') m
$$;
-- la domanda di una riga → {chiesto_a, chiesto_il}; niente se sono due, o se è stato chiesto a qualcuno fuori elenco
create or replace function public.sp_orari_chiesto(p text)
returns jsonb language sql immutable set search_path = '' as $$
  select coalesce((select jsonb_build_object('chiesto_a', x.a, 'chiesto_il', lpad(x.d[1], 2, '0') || '/' || lpad(x.d[2], 2, '0')) from (
    select regexp_match(q.f, '([0-9]{1,2})/([0-9]{1,2})') as d, case when q.f ~* '^(chiesto il \S+ all[''’]organizzatore,|asked the organiser on)' then 'organizzatore' when q.f ~* '^(chiesto il \S+ al service,|asked the sound company on)' then 'service'
      when q.f ~* '^(chiesto il \S+ al teatro,|asked the venue on)' then 'teatro' when q.f ~* '^(chiesto il \S+ alla produzione,|asked production on)' then 'produzione' end as a
    from (select (public.sp_orari_domande(p))[1] as f where cardinality(public.sp_orari_domande(p)) = 1) q) x where x.a is not null), '{}'::jsonb)
$$;
-- la riga (o la cella) senza le domande, ciascuna col suo separatore o le sue parentesi; il resto non cambia
create or replace function public.sp_orari_senza_domande(p text)
returns text language plpgsql immutable set search_path = '' as $$
declare t text := p; f text; i integer; a text; b text;
begin
  foreach f in array public.sp_orari_domande(p) loop
    i := position(f in t); a := left(t, i - 1); b := substr(t, i + char_length(f));
    if a ~ '\(\s*$' and b ~ '^\s*\)' then a := regexp_replace(a, '\s*\(\s*$', ''); b := regexp_replace(b, '^\s*\)', '');
    elsif a ~ '([;,—·]|\s[-–])\s*$' then a := regexp_replace(a, '\s*[;,—·–-]\s*$', '');
    elsif a ~ ':\s*$' and b ~ '^\s*[;,—·]' then a := rtrim(a);   -- «luci: chiesto…; altro»: «altro» non è delle luci
    else b := regexp_replace(b, '^\s*[;,—·]\s*', ''); a := case when b ~ '^\s*($|\|)' then rtrim(a) else a end; end if;
    t := a || b;
  end loop;
  return t;
end $$;
-- la domanda in fondo: alla Nota di un orario, o alla riga di un pasto
create or replace function public.sp_orari_con_domanda(p_sez text, p_riga text, p_frase text)
returns text language plpgsql immutable set search_path = '' as $$
declare s text[]; x text; m text[];
begin
  if p_sez = 'convocazioni' then
    s := public.sp_orari_segmenti(p_riga); x := btrim(coalesce(s[6], ''));
    s[6] := ' ' || concat_ws('; ', nullif(x, ''), p_frase) || ' ';
    return public.sp_orari_unisci(s);
  end if;
  m := regexp_match(p_riga, '^(.*?)(\s*)$');
  return m[1] || case when m[1] ~ ':$' then ' ' else '; ' end || p_frase || m[2];
end $$;

create or replace function public.sp_orari_campi(p_sez text, p jsonb)
returns jsonb language plpgsql immutable set search_path = '' as $$
declare e text[] := '{}'; k text; q text; o jsonb := '{}'::jsonb; mx integer; amm text[]; m text[];
begin
  if jsonb_typeof(p) is distinct from 'object' then raise exception 'mancano i campi da cambiare' using errcode = 'SP001'; end if;
  amm := case when p_sez = 'convocazioni' then array['giorno','ora','fine','quando','cosa','chi','dove','nota','presenza','stato','detto_da','detto_il','chiesto_a','chiesto_il']
              else array['testo','quale','per_chi','quanti','giorno','ora','fine','dove','se_ne_occupa','paga','nota','stato','detto_da','detto_il','chiesto_a','chiesto_il'] end;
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
    elsif k in ('giorno', 'chiesto_il') then
      m := regexp_match(q, '^(?:[[:alpha:]]+\.?,?\s+)?([0-9]{1,2})/([0-9]{1,2})(?:/([0-9]{2,4}))?$');
      if m is null or m[2]::integer not between 1 and 12 or m[1]::integer not between 1 and (array[31,29,31,30,31,30,31,31,30,31,30,31])[m[2]::integer] then e := e || (k || ': scrivi una data che esiste, così: 17/04'); continue; end if;
      q := lpad(m[1], 2, '0') || '/' || lpad(m[2], 2, '0') || case when k = 'giorno' then coalesce('/' || m[3], '') else '' end;   -- senza il nome del giorno: i fogli leggono solo la data
    elsif k = 'presenza' and not (q = any (array['arrivo', 'a_leggio', 'sul_palco'])) then e := e || 'presenza: scegli arrivo, a_leggio o sul_palco'::text; continue;
    elsif k = 'chiesto_a' and not (q = any (array['organizzatore', 'service', 'teatro', 'produzione'])) then e := e || 'chiesto_a: scegli organizzatore, service, teatro o produzione'::text; continue;
    elsif k = 'stato' and not (q = any (case when p_sez = 'pasti' then array['da_chiarire', 'confermato', 'non_serve'] else array['da_chiarire', 'confermato'] end)) then
      e := e || ('stato: uno fra da_chiarire, confermato' || case when p_sez = 'pasti' then ', non_serve' else '' end); continue;
    elsif k = 'quanti' then
      if q !~ '^[0-9]{1,3}$' or q::integer = 0 then e := e || 'quanti: un numero da 1 a 999'::text; continue; end if;
    elsif k = 'paga' and (q ~ '[0-9€$£]' or q ~* '\m(euro|eur)\M') then e := e || 'paga: qui va solo chi paga, mai quanto'::text; continue;
    -- i fogli per gli altri tolgono «, paga NOME» fino a «;» o a fine riga (fogliSenzaPaga in src/scheda-fogli.js): un nome con una virgola resterebbe a metà
    elsif k = 'paga' and q ~ '[,;:|·?()—–]' then e := e || 'paga: scrivi chi paga senza virgole o parentesi, per esempio «Ada e il teatro»'::text; continue;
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

-- come nella 0157, più la domanda
create or replace function public.sp_orari_cambia(p_voce jsonb, p_nuovi jsonb, p_da text)
returns jsonb language plpgsql stable set search_path = '' as $$
declare v_prima jsonb := coalesce(p_voce -> 'campi', '{}'::jsonb); v_dopo jsonb; v_riga text := public.sp_orari_testo_voce(p_voce); v_new text; v jsonb; v_quando boolean;
  v_riga0 text := v_riga; v_nuovi jsonb := p_nuovi - 'chiesto_a' - 'chiesto_il'; v_dom text[] := public.sp_orari_domande(v_riga); v_ch jsonb := public.sp_orari_chiesto(v_riga); v_mie text[]; v_frase text; v_a text; v_il text;
begin
  if p_voce ->> 'forma' <> 'riga' then raise exception 'questa riga è l''intestazione o uno spazio vuoto: non si cambia' using errcode = 'SP001'; end if;
  -- LA DOMANDA: `v_frase` = quella che deve stare in fondo alla riga dopo il cambio
  v_mie := public.sp_orari_domande((select string_agg(e.value, ' | ') from jsonb_each_text(v_nuovi) e));   -- quelle scritte adesso dalla persona, parola per parola
  if p_nuovi ? 'chiesto_a' or p_nuovi ? 'chiesto_il' then
    if cardinality(v_dom) > 1 or (cardinality(v_dom) = 1 and v_ch = '{}'::jsonb) then raise exception 'chiesto_a: in questa riga ci sono più domande, o una scritta in un altro modo: cambiale nel testo' using errcode = 'SP001'; end if;
    v_a := case when p_nuovi ? 'chiesto_a' then p_nuovi ->> 'chiesto_a' else v_ch ->> 'chiesto_a' end;
    if v_a is null and (not (p_nuovi ? 'chiesto_a') or p_nuovi ->> 'chiesto_il' is not null) then raise exception 'chiesto_il: serve anche «chiesto_a»' using errcode = 'SP001'; end if;
    if v_a is not null then   -- senza data: quella della stessa domanda già fatta, altrimenti oggi
      v_il := coalesce(p_nuovi ->> 'chiesto_il', case when v_ch ->> 'chiesto_a' = v_a then v_ch ->> 'chiesto_il' end, to_char(now() at time zone 'Europe/Rome', 'DD/MM'));
      v_frase := case when v_dom[1] ~* '^asked' then 'asked ' || case v_a when 'service' then 'the sound company' when 'teatro' then 'the venue' when 'produzione' then 'production' else 'the organiser' end || ' on ' || v_il || ', to be confirmed'
        else 'chiesto il ' || v_il || ' ' || case v_a when 'service' then 'al service' when 'teatro' then 'al teatro' when 'produzione' then 'alla produzione' else 'all''organizzatore' end || ', da confermare' end;
    end if;
    v_riga := public.sp_orari_senza_domande(v_riga);
    v_nuovi := (select coalesce(jsonb_object_agg(e.key, nullif(public.sp_orari_senza_domande(e.value), '')), '{}') from jsonb_each_text(v_nuovi) e);
    if p_voce ->> 'sez' = 'convocazioni' and v_riga0 <> '' and not (p_nuovi ? 'cosa') and btrim((public.sch_celle(v_riga))[2]) = '' and btrim((public.sch_celle(v_riga0))[2]) <> '' then raise exception 'chiesto_a: in «cosa» c''è solo la domanda: scrivi anche «cosa»' using errcode = 'SP001'; end if;
  elsif cardinality(v_dom) = 1 and cardinality(v_mie) = 0 and (p_nuovi ->> 'se_ne_occupa' is not null or p_nuovi ->> 'stato' in ('confermato', 'non_serve')) then v_riga := public.sp_orari_senza_domande(v_riga);   -- è arrivata la risposta
  elsif cardinality(v_dom) = 1 and lower(v_mie[1]) = lower(v_dom[1]) and cardinality(v_mie) = 1 and p_voce ->> 'sez' = 'convocazioni' then v_riga := public.sp_orari_senza_domande(v_riga);   -- la stessa, riscritta altrove: resta quella nuova
  elsif p_voce ->> 'sez' = 'convocazioni' or (p_nuovi ? 'stato' and coalesce(p_nuovi ->> 'quale', v_prima ->> 'quale', p_nuovi ->> 'testo') is null) then
    -- la nota si legge senza la domanda: riscriverla non la fa sparire. Con «stato» il «da chiarire» che la precede si vede solo togliendola un momento
    v_frase := case when p_voce ->> 'sez' = 'convocazioni' then (public.sch_celle(v_riga))[5] else btrim(v_riga) end;
    if cardinality(public.sp_orari_domande(v_nuovi ->> 'nota')) = 0 and cardinality(v_dom) = 1 and position(v_dom[1] in v_frase) > 0 and (p_nuovi ? 'nota' or (p_nuovi ? 'stato' and right(v_frase, char_length(v_dom[1])) = v_dom[1])) then v_frase := v_dom[1]; v_riga := public.sp_orari_senza_domande(v_riga);
    else v_frase := null; end if;
  elsif not (p_nuovi ? 'testo') and coalesce(p_nuovi ->> 'quale', v_prima ->> 'quale') is not null and cardinality(v_mie) <= 1 and cardinality(v_dom) <= 1 then
    v_frase := coalesce(v_mie[1], v_dom[1]); v_riga := public.sp_orari_senza_domande(v_riga);   -- un pasto a campi si ricompone: la domanda torna in fondo
    v_nuovi := (select coalesce(jsonb_object_agg(e.key, nullif(public.sp_orari_senza_domande(e.value), '')), '{}') from jsonb_each_text(v_nuovi) e);
  end if;
  p_nuovi := v_nuovi;
  -- un campo riscritto toglie quello che sostituisce
  v_dopo := v_prima || p_nuovi;
  if v_a is not null or cardinality(v_mie) > 0 then   -- chiederlo di nuovo vuol dire che non è più confermato
    if not (p_nuovi ? 'stato') and v_prima ->> 'stato' in ('confermato', 'non_serve') then v_dopo := v_dopo - 'stato' - array(select k from unnest(array['detto_da', 'detto_il']) k where not (p_nuovi ? k)); end if;
    if p_nuovi ->> 'stato' in ('confermato', 'non_serve') then raise exception 'chiesto_a: se è confermato o non serve, la domanda non c''è più' using errcode = 'SP001'; end if;
  end if;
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
    else v_new := public.sp_orari_riga_pasto(v_riga, v_prima, case when v_frase is not null and v_dopo ->> 'stato' = 'da_chiarire' then v_dopo - 'stato' else v_dopo end, p_nuovi);   -- la domanda dice già «da confermare»
      v_quando := v_new <> v_riga and (p_nuovi ? 'testo' or exists (select 1 from unnest(array['giorno', 'ora', 'fine']) k where p_nuovi ? k and p_nuovi ->> k is distinct from v_prima ->> k)); end if;
    -- «confermato» e «detto da» valevano per l'ora di prima: se cambia davvero quando, decadono (salvo che arrivino insieme)
    v := v_dopo - array(select k from unnest(array['stato', 'detto_da', 'detto_il']) k where not (p_nuovi ? k) and (k <> 'stato' or v_prima ->> 'stato' = 'confermato'));
    exit when not v_quando or v = v_dopo; v_dopo := v;
  end loop;
  if v_frase is not null then v_new := public.sp_orari_con_domanda(p_voce ->> 'sez', v_new, v_frase); end if;
  if v_new = v_riga0 and v_dopo = v_prima then return p_voce; end if;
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
      o := o || (public.sp_orari_cella(c[1]) - 'tra' - 'tbc') || jsonb_build_object('cosa', nullif(c[2], ''), 'chi', nullif(c[3], ''), 'dove', nullif(c[4], ''), 'nota', nullif(case when public.sp_orari_chiesto(t) <> '{}'::jsonb then btrim(public.sp_orari_senza_domande(c[5])) else c[5] end, ''));
    end if;
    f := f - 'giorno' - 'ora' - 'fine' - 'quando' - 'cosa' - 'chi' - 'dove' - 'nota';   -- queste si leggono dalla riga: un dato solo
  else
    f := f - 'testo';
    if f ? 'quale' and coalesce(f ->> 'stato', '') <> 'non_serve' and not (f ? 'se_ne_occupa') then v_manca := '["se_ne_occupa"]'::jsonb; end if;
  end if;
  o := o || public.sp_orari_chiesto(t) || f;
  if p ? 'riga' then o := o || jsonb_build_object('com_era', p -> 'originale'); end if;
  if p ? 'da' then o := o || jsonb_build_object('cambiata_da', p -> 'da', 'cambiata_il', p -> 'il'); end if;
  if v_manca <> '[]'::jsonb then o := o || jsonb_build_object('manca', v_manca); end if;
  return jsonb_strip_nulls(o);
end $$;

do $$
declare f record;
begin
  for f in select p.oid::regprocedure as sg from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'public' and p.proname in ('sp_orari_attivo', 'sp_orari_domande', 'sp_orari_chiesto', 'sp_orari_senza_domande', 'sp_orari_con_domanda', 'sp_orari_campi', 'sp_orari_cambia', 'sp_orari_mostra') loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sg);
    execute format('grant execute on function %s to service_role', f.sg);
  end loop;
end $$;
