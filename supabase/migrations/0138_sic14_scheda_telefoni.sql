-- 0138 (25/12/2026; numero PROVVISORIO: il definitivo lo dà l'ordine di merge) — sic_14: scheda e telefoni (difetti 8, 9, 11, 12, 20 del rapporto SICUREZZA_DB; il 10 lo chiude C4/0137).
--
--  8. `sch_nota_per`: le righe di continuazione di una nota partono con «  › » invece di due soli spazi, così «Data:/Ora:/Luogo:» scritti in una nota (permesso «aggiunte») non diventano la data, l'ora
--     o il luogo dell'evento (le regex di `ev_data_scheda`/`ev_ora_scheda`/luogo accettano rientri). Le note GIÀ scritte non si toccano.
--  9. `sch_maschera`: oscura anche i telefoni con punti, trattini unicode (‐ ‑ – −) e il prefisso internazionale con punti («+39 345.123.4567», «0422.123456», «345‑123‑4567»).
--     Per forma: gruppi di 2-10 cifre con LO STESSO separatore (. - ‐ ‑ – −) e almeno 7 cifre; orari («10.15», «18.30-20.00»), date, CAP, targhe e numeri di brano restano com'erano.
--     Ciò che oggi è oscurato resta oscurato con la stessa uscita; si aggiungono solo oscuramenti. Cambia anche l'uscita di `sp_ha_contatti`, `sp_senza_contatti`, `pe_filtra` e `sch_cerca_corpo` (C4), che chiamano `sch_maschera`.
-- 10. `sch_cerca_per` (cerca sul testo pieno): lo chiude C4 (0137: `sch_cerca_corpo` confronta il testo oscurato con `sch_maschera`). Qui NON si ridefinisce: con questa migrazione dopo la 0137 la ricerca tiene conto anche dei nuovi formati.
-- 11. `sp_modifica_per`: un id esplicito (aggiungi / sostituisci_tutto) più di 50 oltre l'ultimo dato è rifiutato (prima «s999999» bloccava per sempre le aggiunte senza id).
-- 12. `sp_modifica_per`: `operazioni` oltre 100000 byte rifiutato subito; `sostituisci_tutto` al massimo 300 elementi (i controlli per elemento sono quadratici).
-- 20. `sch_aggiorna_per`: il controllo «spazio dedicato» passa DOPO il lock della scheda (prima il lock, poi la verifica).
--
-- RITORNO INDIETRO (nessun dato cambia; ogni funzione torna alla sua ULTIMA definizione già in produzione):
--   1. `sch_maschera`      → 0116_scheda_evento.sql righe 103-115 (da `-- telefoni oscurati in uscita` a `end $$;`);
--   2. `sch_nota_per`      → 0116_scheda_evento.sql righe 351-374;
--   3. `sch_aggiorna_per`   → 0125_spazi_dedicati.sql righe 803-828;
--   4. `sp_modifica_per`    → 0134_spazi_lettura_senza_scrivere.sql righe 98-226 (fine della funzione, prima di `-- ═ 5. permessi`).
--   (le funzioni sono `create or replace` con la stessa firma: permessi e grant restano; nessuna Edge Function da toccare.)
set lock_timeout = '5s';

-- ═══════════════════════════════════════════════ 1. sch_maschera

-- telefoni oscurati in uscita («+39 345 1234567» → «••• 4567»): per forma del numero (7+ cifre), le date non si toccano. È una cautela, non una cassaforte.
--   per POSIZIONE (non più per testo): gli intervalli delle due forme si uniscono se si sovrappongono, così nessuna cifra prima nascosta torna visibile.
--   forma A (come prima, in più i trattini ‐ ‑): cifre separate da spazi, / ( ) -
--   forma B (nuova): gruppi di 2-10 cifre con UN solo separatore ripetuto (. - ‐ ‑ – −), con prefisso «+39 » facoltativo: «345.123.4567», «0422.123456», «345‑123‑4567»
create or replace function public.sch_maschera(p text)
returns text language plpgsql immutable set search_path = '' as $$
declare
  v_copia text := p; pat text[] := array[
    '\+?[0-9][0-9 /()‐‑-]{5,}[0-9]',
    '(?:\+[0-9]{1,3} )?[0-9]{2,6}([.‐‑–−-])[0-9]{2,10}(?:\1[0-9]{2,10}){0,4}'];
  v_dat text := '[0-9]{1,4}[/.][0-9]{1,2}[/.][0-9]{2,4}|[0-9]{4}-[0-9]{2}-[0-9]{2}';
  a integer[] := '{}'; b integer[] := '{}'; ms integer[] := '{}'; me integer[] := '{}';
  x text; s integer; e integer; pos integer; k integer; cs integer; ce integer; v_out text := ''; cur integer := 1; d text;
begin
  if p is null or p = '' then return p; end if;
  -- le date si coprono con «#» della STESSA lunghezza: le posizioni restano quelle del testo vero
  pos := 1;
  loop
    s := regexp_instr(v_copia, v_dat, pos, 1, 0); exit when s = 0;
    e := regexp_instr(v_copia, v_dat, pos, 1, 1);
    v_copia := overlay(v_copia placing repeat('#', e - s) from s for e - s); pos := e;
  end loop;
  -- ogni forma: gli intervalli con 7+ cifre
  foreach x in array pat loop
    pos := 1;
    loop
      s := regexp_instr(v_copia, x, pos, 1, 0); exit when s = 0;
      e := regexp_instr(v_copia, x, pos, 1, 1);
      if char_length(regexp_replace(substr(v_copia, s, e - s), '[^0-9]', '', 'g')) >= 7 then a := a || s; b := b || e; end if;
      pos := e;
    end loop;
  end loop;
  if cardinality(a) = 0 then return p; end if;
  -- unione degli intervalli che si sovrappongono (una forma lunga non deve mangiare l'inizio di un'altra e lasciare cifre in chiaro)
  for k in select z.i from unnest(a) with ordinality z(v, i) order by z.v, b[z.i] desc loop
    if cardinality(ms) > 0 and a[k] < me[cardinality(me)] then
      me[cardinality(me)] := greatest(me[cardinality(me)], b[k]);
    else ms := ms || a[k]; me := me || b[k]; end if;
  end loop;
  for k in 1 .. cardinality(ms) loop
    d := regexp_replace(substr(p, ms[k], me[k] - ms[k]), '[^0-9]', '', 'g');
    v_out := v_out || substr(p, cur, ms[k] - cur) || '••• ' || right(d, 4); cur := me[k];
  end loop;
  return v_out || substr(p, cur);
end $$;

-- ═══════════════════════════════════════════════ 2. sch_nota_per (0116 righe 351-374)
create or replace function public.sch_nota_per(p_uid uuid, p_id uuid, p_testo text, p_sezione text, p_fonte text, p_client text, p_puo boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_sez text := case when p_sezione is null then 'note' else public.sch_sezione(p_sezione) end; v_t text; v_old text; v_rev integer; v_riga text; v_nuovo text; v_nuova integer; v_quando text;
begin
  if v_sez is null then return jsonb_build_object('ok', false, 'errore', 'forma_non_valida', 'elenco', jsonb_build_array('sezione sconosciuta')); end if;
  if not public.sch_assicura(p_uid, p_id) then return jsonb_build_object('ok', false, 'errore', 'non_trovato'); end if;
  if not coalesce(p_puo, false) then return jsonb_build_object('ok', false, 'errore', 'aggiunte_non_permesse'); end if;
  if public.sch_colonne(v_sez) is not null then
    return jsonb_build_object('ok', false, 'errore', 'sezione_a_tabella', 'messaggio', 'una nota non entra in una tabella: scrivila in Note o in Post-concerto, oppure usa aggiorna_sezione');
  end if;
  v_t := public.sch_pulisci(p_testo);
  if v_t = '' then return jsonb_build_object('ok', false, 'errore', 'forma_non_valida', 'elenco', jsonb_build_array('nota: vuota')); end if;
  if char_length(v_t) > 2000 then return jsonb_build_object('ok', false, 'errore', 'forma_non_valida', 'elenco', jsonb_build_array('nota: oltre 2000 caratteri')); end if;
  if position('••' in v_t) > 0 then return jsonb_build_object('ok', false, 'errore', 'forma_non_valida', 'elenco', jsonb_build_array('nota: contiene numeri oscurati (•••)')); end if;
  select s.revisione into v_rev from public.stageplot_schede s where s.project_id = p_id for update;
  select z.testo into v_old from public.stageplot_scheda_sezioni z where z.project_id = p_id and z.sezione = v_sez for update;
  v_quando := to_char(now() at time zone 'Europe/Rome', 'DD/MM/YYYY HH24:MI');
  v_riga := '- ' || v_quando || ' — ' || replace(v_t, E'\n', E'\n  › ');   -- «›» davanti alle righe di continuazione: «Data:/Ora:/Luogo:» in una nota non sono mai l'inizio di una riga (difetto 8)
  v_nuovo := case when v_old = '' then v_riga else v_old || E'\n' || v_riga end;
  if char_length(v_nuovo) > 20000 then return jsonb_build_object('ok', false, 'errore', 'sezione_piena'); end if;
  update public.stageplot_schede s set revisione = s.revisione + 1 where s.project_id = p_id returning s.revisione into v_rev;
  v_nuova := public.sch_applica(p_id, p_uid, v_sez, v_nuovo, v_rev, 'nota', p_fonte, p_client);
  return jsonb_build_object('ok', true, 'sezione', v_sez, 'versione', v_nuova, 'revisione', v_rev, 'aggiunta_il', v_quando);
end $$;

-- ═══════════════════════════════════════════════ 3. sch_aggiorna_per (0125 righe 803-828)
create or replace function public.sch_aggiorna_per(p_uid uuid, p_id uuid, p_sezione text, p_testo text, p_versione integer, p_fonte text, p_client text, p_puo boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_sez text := public.sch_sezione(p_sezione); v_t text; v_e text[]; v_rev integer; v_ver integer; v_old text; v_nuova integer;
begin
  if v_sez is null then return jsonb_build_object('ok', false, 'errore', 'forma_non_valida', 'elenco', jsonb_build_array('sezione sconosciuta')); end if;
  if not public.sch_assicura(p_uid, p_id) then return jsonb_build_object('ok', false, 'errore', 'non_trovato'); end if;
  if not coalesce(p_puo, false) then return jsonb_build_object('ok', false, 'errore', 'scrittura_non_permessa'); end if;
  if p_versione is null or p_versione < 1 then return jsonb_build_object('ok', false, 'errore', 'forma_non_valida', 'elenco', jsonb_build_array('versione: serve la versione letta')); end if;
  v_t := public.sch_pulisci(p_testo);
  v_e := public.sch_errori(v_sez, case when p_testo is null then null else v_t end);
  if cardinality(v_e) > 0 then return jsonb_build_object('ok', false, 'errore', 'forma_non_valida', 'elenco', to_jsonb(v_e), 'formato', public.sch_modello(v_sez)); end if;
  select s.revisione into v_rev from public.stageplot_schede s where s.project_id = p_id for update;
  -- dopo il lock della scheda (difetto 20): chi crea lo spazio tiene lo stesso lock, quindi il controllo non può più passare un attimo prima della creazione
  if v_sez in ('scaletta', 'organico') and public.sp_attivo()
     and exists (select 1 from public.stageplot_spazi z where z.project_id = p_id and z.spazio = v_sez) then
    return jsonb_build_object('ok', false, 'errore', 'spazio_dedicato', 'spazio', v_sez, 'usa', 'modifica_' || v_sez);
  end if;
  select z.versione, z.testo into v_ver, v_old from public.stageplot_scheda_sezioni z where z.project_id = p_id and z.sezione = v_sez for update;
  if v_ver <> p_versione then
    return jsonb_build_object('ok', false, 'errore', 'versione_cambiata', 'sezione', v_sez, 'versione_attuale', v_ver, 'testo_attuale', public.sch_maschera(v_old));
  end if;
  if v_t = v_old then return jsonb_build_object('ok', true, 'nessun_cambiamento', true, 'versione', v_ver, 'revisione', v_rev); end if;
  update public.stageplot_schede s set revisione = s.revisione + 1 where s.project_id = p_id returning s.revisione into v_rev;
  v_nuova := public.sch_applica(p_id, p_uid, v_sez, v_t, v_rev, 'scrittura', p_fonte, p_client);
  return jsonb_build_object('ok', true, 'sezione', v_sez, 'versione', v_nuova, 'revisione', v_rev);
end $$;

-- ═══════════════════════════════════════════════ 4. sp_modifica_per (0134 righe 98-end)
create or replace function public.sp_modifica_per(p_uid uuid, p_id uuid, p_spazio text, p_operazioni jsonb, p_versione integer, p_fonte text, p_client text, p_puo boolean, p_tel boolean default false)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_ch text := case p_spazio when 'scaletta' then 'voci' else 'persone' end; v_el text := case p_spazio when 'scaletta' then 'voce' else 'persona' end;
  v_rev integer; v_ver integer; v_dati jsonb; v_lista jsonb; v_new jsonb; v_org jsonb; v_ids text[]; op jsonb; v_op text; el jsonb; v_pos integer; v_tx text; v_nuova integer; v_msg text; r jsonb; v_id text; v_n integer; v_n0 integer; v_ult integer; v_creato boolean; v_sv integer; v_pref text := case p_spazio when 'scaletta' then 's' else 'p' end;
begin
  if not public.sp_attivo() then return jsonb_build_object('ok', false, 'errore', 'spazi_spenti'); end if;
  if p_spazio is null or p_spazio not in ('scaletta', 'organico') then
    return jsonb_build_object('ok', false, 'errore', 'forma_non_valida', 'elenco', jsonb_build_array('spazio: «scaletta» o «organico»'));
  end if;
  if not public.sch_assicura(p_uid, p_id) then return jsonb_build_object('ok', false, 'errore', 'non_trovato'); end if;
  if not coalesce(p_puo, false) then return jsonb_build_object('ok', false, 'errore', 'scrittura_non_permessa'); end if;
  if p_versione is null or p_versione < 1 then return jsonb_build_object('ok', false, 'errore', 'forma_non_valida', 'elenco', jsonb_build_array('versione: serve la versione letta')); end if;
  if jsonb_typeof(p_operazioni) is distinct from 'array' or jsonb_array_length(p_operazioni) not between 1 and 50 then
    return jsonb_build_object('ok', false, 'errore', 'forma_non_valida', 'elenco', jsonb_build_array('operazioni: da 1 a 50'));
  end if;
  if octet_length(p_operazioni::text) > 100000 then   -- difetto 12: un tetto di byte prima di qualsiasi controllo per elemento
    return jsonb_build_object('ok', false, 'errore', 'forma_non_valida', 'elenco', jsonb_build_array('operazioni: troppo grandi (da 1 a 50 operazioni, oltre 100000 byte: supererebbe il tetto)'));
  end if;
  v_creato := not exists (select 1 from public.stageplot_spazi s where s.project_id = p_id and s.spazio = p_spazio);
  v_sv := coalesce((select z.versione from public.stageplot_scheda_sezioni z where z.project_id = p_id and z.sezione = p_spazio), 1);
  if v_creato and p_versione <> v_sv then   -- lo spazio letto senza crearlo ha la versione del TESTO: se il testo è cambiato dopo la lettura (gli id vengono dalla posizione), conflitto
    v_dati := public.sp_calcola(p_id, p_spazio);
    return jsonb_build_object('ok', false, 'errore', 'versione_cambiata', 'spazio', p_spazio, 'versione_attuale', v_sv, 'dati_attuali', case when coalesce(p_tel, false) then v_dati else public.sp_maschera_json(v_dati) end);
  end if;
  begin   -- ciò che sta qui dentro (anche la creazione dello spazio) si annulla se la modifica non passa o non cambia niente
    if not public.sp_assicura(p_uid, p_id, p_spazio) then return jsonb_build_object('ok', false, 'errore', 'non_trovato'); end if;
    if v_creato then update public.stageplot_spazi s set versione = v_sv where s.project_id = p_id and s.spazio = p_spazio; end if;   -- lo spazio nasce alla versione letta
    select h.revisione into v_rev from public.stageplot_schede h where h.project_id = p_id for update;
    select s.versione, s.dati, s.ultimo_n into v_ver, v_dati, v_ult from public.stageplot_spazi s where s.project_id = p_id and s.spazio = p_spazio for update;
    if v_ver <> p_versione then
      return jsonb_build_object('ok', false, 'errore', 'versione_cambiata', 'spazio', p_spazio, 'versione_attuale', v_ver, 'dati_attuali', case when coalesce(p_tel, false) then v_dati else public.sp_maschera_json(v_dati) end);
    end if;
    v_lista := v_dati -> v_ch;
    v_n := greatest(v_ult, public.sp_max_id(v_lista));   -- mai un id già dato, nemmeno a un elemento tolto
    v_n0 := v_n;   -- difetto 11: il «+50» si misura da QUI, non da v_n che cresce dentro la stessa chiamata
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
          if substr(el ->> 'id', 2)::integer > v_n0 + 50 then raise exception 'aggiungi: id % — id: forma non valida (troppo avanti, al massimo 50 oltre l''ultimo dato)', left(el ->> 'id', 12) using errcode = 'SP001'; end if;   -- difetto 11: un id enorme bloccherebbe le aggiunte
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
        if jsonb_array_length(op -> v_ch) > 300 then raise exception 'sostituisci_tutto: «%» al massimo 300 elementi (oltre 300: supererebbe il tetto)', v_ch using errcode = 'SP001'; end if;   -- difetto 12
        if exists (select 1 from jsonb_array_elements(op -> v_ch) z(val) where jsonb_typeof(z.val) = 'object' and jsonb_typeof(z.val -> 'id') = 'string' and (z.val ->> 'id') ~ '^[sp][0-9]{1,6}$'
                      and substr(z.val ->> 'id', 2)::integer > v_n0 + 50) then
          raise exception 'sostituisci_tutto: id: forma non valida (un id è troppo avanti, al massimo 50 oltre l''ultimo dato)' using errcode = 'SP001';   -- difetto 11
        end if;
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
    if v_n - v_n0 > 350 then raise exception 'id: forma non valida (troppo avanti: al massimo 350 id nuovi per chiamata)' using errcode = 'SP001'; end if;   -- difetto 11: la scalata a passi non porta a s999999
    -- la forma intera, ogni volta (anche dopo tutte le operazioni): chi sbaglia non scrive niente
    if p_spazio = 'scaletta' then
      select s.dati into v_org from public.stageplot_spazi s where s.project_id = p_id and s.spazio = 'organico';
      if v_org is null and exists (select 1 from jsonb_array_elements(v_lista) z(val) where jsonb_typeof(z.val) = 'object' and (z.val ? 'canta_p' or z.val ? 'parla_p')) then
        -- la voce punta a persone («p3» letto da `leggi_organico`, che non crea lo spazio): l'organico si fissa ORA, nello stesso blocco, così gli id letti sono quelli veri
        perform public.sp_assicura(p_uid, p_id, 'organico');
        select s.dati into v_org from public.stageplot_spazi s where s.project_id = p_id and s.spazio = 'organico';
      end if;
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
    if v_creato and v_new = v_dati then raise exception 'nessun cambiamento' using errcode = 'SP002'; end if;
  exception when sqlstate 'SP001' then
    get stacked diagnostics v_msg = message_text;
    return jsonb_build_object('ok', false, 'errore', 'forma_non_valida', 'elenco', to_jsonb(string_to_array(v_msg, E'\n')));
  when sqlstate 'SP002' then
    return jsonb_build_object('ok', true, 'nessun_cambiamento', true, 'versione', v_sv, 'revisione', (select h.revisione from public.stageplot_schede h where h.project_id = p_id));
  end;
  if v_new = v_dati then return jsonb_build_object('ok', true, 'nessun_cambiamento', true, 'versione', v_ver, 'revisione', v_rev); end if;
  update public.stageplot_schede h set revisione = h.revisione + 1 where h.project_id = p_id returning h.revisione into v_rev;
  v_nuova := public.sp_applica_spazio(p_id, p_uid, p_spazio, v_new, v_rev, p_fonte, p_client, 'scrittura');
  update public.stageplot_spazi s set ultimo_n = greatest(s.ultimo_n, v_n) where s.project_id = p_id and s.spazio = p_spazio;   -- anche gli id dati e poi tolti nello stesso lotto
  if p_spazio = 'organico' then perform public.sp_riallinea(p_id, p_uid, v_rev, p_fonte, p_client); end if;
  return jsonb_build_object('ok', true, 'spazio', p_spazio, 'versione', v_nuova, 'revisione', v_rev, v_ch, case when coalesce(p_tel, false) then v_new -> v_ch else public.sp_maschera_json(v_new -> v_ch) end);
end $$;
