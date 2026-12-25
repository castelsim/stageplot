-- 0134 (25/12/2026; numero PROVVISORIO: il definitivo lo dà l'ordine di merge) — MCP C8: leggere uno spazio non lo crea; il permesso si controlla prima di crearlo.
-- Difetto 4 del rapporto della caccia agli errori (analisi/2026-12-25_CACCIA_ERRORI/RAPPORTO_MCP.md): con `spazi` acceso, anche una semplice LETTURA (`sp_leggi_per`) riempiva lo spazio
-- (`sp_assicura`) e da quel momento il testo della sezione non era più scrivibile (rifiuto dello specchio); `sp_modifica_per` lo creava PRIMA di guardare il permesso di scrittura.
--
--  1. `sp_calcola(id, spazio)`: i dati dello spazio ricavati dal testo della sezione (o, in mancanza, dal documento), SENZA salvare niente. `sp_assicura` li usa (comportamento invariato).
--  2. `sp_leggi_per`: non chiama più `sp_assicura`. Controlla proprietario e Cestino (`sch_assicura`, come ogni lettura della scheda); se lo spazio non c'è lo risponde ricavato con `sp_calcola`
--     (versione 1, `aggiornato_da` «riempimento»), senza una riga nuova. Stessa forma di risposta: nessun campo cambia.
--  3. `sp_modifica_per`: prima proprietario, poi PERMESSO (`scrittura_non_permessa` senza creare niente), poi la forma; lo spazio si crea solo qui e solo dentro il blocco che annulla tutto
--     se la modifica non passa (`forma_non_valida`) o non cambia nulla (`nessun_cambiamento`). Su uno spazio non ancora creato la versione attesa è 1.
--     Una voce della scaletta che punta a persone (`canta_p`/`parla_p`) fissa anche l'organico (se non c'è ancora) nello stesso blocco: gli id letti con `leggi_organico` diventano quelli veri.
--
--  4. Limiti noti. (a) `sch_assicura` può ancora creare la SCHEDA (non lo spazio) su un progetto che non ce l'ha, come ogni lettura dalla 0116: non chiude la scrittura del testo.
--     (b) `organico_presente` (lettura della scaletta) resta falso finché lo spazio dell'organico non è creato, anche se l'organico è stato letto (letto ≠ creato).
--     (c) RISCHIO RESIDUO: una voce della scaletta che punta a persone (`canta_p`) fissa l'organico dal testo di quel momento; gli id letti con `leggi_organico` vengono dalla posizione delle righe:
--     se il testo dell'organico è stato riordinato dopo la lettura, l'id può indicare un'altra persona (la versione dell'organico non viaggia con la scrittura sulla scaletta). Detto nella descrizione di `modifica_spazio`.
--
-- RITORNO INDIETRO: rimettere le definizioni di `sp_leggi_per`, `sp_modifica_per` e `sp_assicura` della 0125 (copiarle dal file), poi `drop function public.sp_calcola(uuid, text);`. Nessun dato cambia.
set lock_timeout = '5s';

-- ═══════════════════════════════════════════════ 1. i dati ricavati, senza salvare
create or replace function public.sp_calcola(p_id uuid, p_spazio text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_dati jsonb; v_t text; v_doc jsonb; v_chiave text := case p_spazio when 'scaletta' then 'voci' else 'persone' end;
begin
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
  return v_dati;
end $$;

-- ═══════════════════════════════════════════════ 2. il riempimento (solo alla prima modifica): stesso comportamento della 0125, i dati vengono da sp_calcola
create or replace function public.sp_assicura(p_uid uuid, p_id uuid, p_spazio text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare v_rev integer; v_dati jsonb; v_chiave text := case p_spazio when 'scaletta' then 'voci' else 'persone' end;
begin
  if p_spazio not in ('scaletta', 'organico') then return false; end if;
  if not public.sch_assicura(p_uid, p_id) then return false; end if;
  if exists (select 1 from public.stageplot_spazi s where s.project_id = p_id and s.spazio = p_spazio) then return true; end if;
  select h.revisione into v_rev from public.stageplot_schede h where h.project_id = p_id for update;   -- serializza i riempimenti dello stesso progetto
  if exists (select 1 from public.stageplot_spazi s where s.project_id = p_id and s.spazio = p_spazio) then return true; end if;
  v_dati := public.sp_calcola(p_id, p_spazio);
  if jsonb_array_length(v_dati -> v_chiave) = 0 then
    insert into public.stageplot_spazi (project_id, spazio, user_id, dati, versione, aggiornato_da) values (p_id, p_spazio, p_uid, v_dati, 1, 'riempimento');
    return true;
  end if;
  update public.stageplot_schede h set revisione = h.revisione + 1 where h.project_id = p_id returning h.revisione into v_rev;
  perform public.sp_applica_spazio(p_id, p_uid, p_spazio, v_dati, v_rev, 'riempimento', null, 'riempimento');
  if p_spazio = 'organico' then perform public.sp_riallinea(p_id, p_uid, v_rev, 'riempimento', null); end if;
  return true;
end $$;

-- ═══════════════════════════════════════════════ 3. lettura che non scrive
create or replace function public.sp_leggi_per(p_uid uuid, p_id uuid, p_spazio text, p_tel boolean default false)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_s public.stageplot_spazi%rowtype; v_rev integer; v_org jsonb; v_voci jsonb; v_max integer; v_brani integer; v_tot integer; v_conti jsonb;
begin
  if not public.sp_attivo() then return jsonb_build_object('ok', false, 'errore', 'spazi_spenti'); end if;
  if p_spazio is null or p_spazio not in ('scaletta', 'organico') then
    return jsonb_build_object('ok', false, 'errore', 'forma_non_valida', 'elenco', jsonb_build_array('spazio: «scaletta» o «organico»'));
  end if;
  if not public.sch_assicura(p_uid, p_id) then return jsonb_build_object('ok', false, 'errore', 'non_trovato'); end if;   -- proprietario e Cestino; una LETTURA non crea lo spazio (0132)
  select * into v_s from public.stageplot_spazi s where s.project_id = p_id and s.spazio = p_spazio;
  if not found then   -- lo spazio non c'è ancora: si legge com'è ricavato dal testo della sezione (o dal documento), senza salvarlo; il testo resta scrivibile
    v_s.project_id := p_id; v_s.spazio := p_spazio; v_s.user_id := p_uid; v_s.dati := public.sp_calcola(p_id, p_spazio); v_s.versione := coalesce((select z.versione from public.stageplot_scheda_sezioni z where z.project_id = p_id and z.sezione = p_spazio), 1); v_s.aggiornato_da := 'riempimento';   -- versione virtuale = versione del TESTO: se qualcuno lo riscrive, cambia
    v_s.aggiornato_il := coalesce((select z.aggiornato_il from public.stageplot_scheda_sezioni z where z.project_id = p_id and z.sezione = p_spazio), now());
  end if;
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

-- ═══════════════════════════════════════════════ 4. modifica: permesso prima, creazione solo se passa
create or replace function public.sp_modifica_per(p_uid uuid, p_id uuid, p_spazio text, p_operazioni jsonb, p_versione integer, p_fonte text, p_client text, p_puo boolean, p_tel boolean default false)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_ch text := case p_spazio when 'scaletta' then 'voci' else 'persone' end; v_el text := case p_spazio when 'scaletta' then 'voce' else 'persona' end;
  v_rev integer; v_ver integer; v_dati jsonb; v_lista jsonb; v_new jsonb; v_org jsonb; v_ids text[]; op jsonb; v_op text; el jsonb; v_pos integer; v_tx text; v_nuova integer; v_msg text; r jsonb; v_id text; v_n integer; v_ult integer; v_creato boolean; v_sv integer; v_pref text := case p_spazio when 'scaletta' then 's' else 'p' end;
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

-- ═══════════════════════════════════════════════ 5. permessi (le funzioni nuove: solo service_role, come tutte le sp_*)
revoke all on function public.sp_calcola(uuid, text) from public, anon, authenticated;
grant execute on function public.sp_calcola(uuid, text) to service_role;
