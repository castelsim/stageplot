#!/bin/sh
# Mutazioni del banco SQL degli spazi: ognuna rompe UNA regola nella migrazione degli spazi e il banco deve diventare ROSSO.
# Uso: sh supabase/tests/spazi/mutazioni.sh   (serve Docker; circa 30 secondi a mutazione)
cd "$(dirname "$0")"
REAL="$(cd ../../migrations && pwd)"
T="$(mktemp -d)"; trap 'rm -rf "$T"' EXIT
RESULT=0
muta() {  # nome, testo da cambiare, testo nuovo   (SOLO=<nome> per provarne una sola)
  [ -n "$SOLO" ] && [ "$SOLO" != "$1" ] && return
  rm -rf "$T/m"; mkdir "$T/m"; cp "$REAL"/*.sql "$T/m/"
  python3 - "$(ls "$T"/m/*${FILE:-_spazi_dedicati}.sql)" "$2" "$3" <<'PY'
import sys
p, a, b = sys.argv[1:4]
s = open(p, encoding="utf8").read()
assert s.count(a) == 1, (a, s.count(a))
open(p, "w", encoding="utf8").write(s.replace(a, b))
PY
  [ $? -eq 0 ] || { echo "$1: MUTAZIONE NON APPLICABILE"; RESULT=1; return; }
  if M="$T/m" sh ./banco.sh >/dev/null 2>&1; then echo "$1: VERDE (la mutazione NON è stata vista)"; RESULT=1; else echo "$1: rosso, come deve"; fi
}
muta specchio_non_riscritto "set testo = v_t, versione = s.versione + 1" "set testo = s.testo, versione = s.versione + 1"
muta rifiuto_specchio_sempre_acceso "     and exists (select 1 from public.stageplot_spazi z where z.project_id = p_id and z.spazio = v_sez) then" " then"
muta interruttore_ignorato "if v_sez in ('scaletta', 'organico') and public.sp_attivo()" "if v_sez in ('scaletta', 'organico')"
muta scena_sbagliata "declare st jsonb := public.ev_stato_attivo(p_doc); voci jsonb := '[]'::jsonb;" "declare st jsonb := p_doc -> 'variants' -> 0 -> 'state'; voci jsonb := '[]'::jsonb;"
muta cancello_senza_porte "array['POST /rpc/mcp_utente_spazio_leggi', 'POST /rpc/mcp_utente_spazio_modifica']" "array[]::text[]"
muta bis_senza_marca "if v.val ->> 'tipo' = 'bis' then tit := tit || ' (BIS)'; end if;" ""
muta bis_non_numerato "if v.val ->> 'tipo' in ('brano', 'bis') then
      n := n + 1; num := n::text;" "if v.val ->> 'tipo' in ('brano') then
      n := n + 1; num := n::text;"
muta id_non_puliti "v_new := public.sp_refs_pulisci(v_sd, v_org);" "v_new := v_sd;"
muta ripristino_senza_dati "v_nuova := public.sp_applica_spazio(p_id, p_uid, s, v_td, v_rev, p_fonte, p_client, 'ripristino');" "v_nuova := public.sp_applica_spazio(p_id, p_uid, s, (select z.dati from public.stageplot_spazi z where z.project_id = p_id and z.spazio = s), v_rev, p_fonte, p_client, 'ripristino');"
muta posto_doppio_ammesso "if pk = any (posti) then" "if false then"
muta telefono_ammesso "elsif f.nome in ('nome', 'note', 'ruolo') and public.sp_ha_contatti(q) then" "elsif false then"
muta microfoni_nessuno_conta " and coalesce(z.p ->> 'microfono', '') <> 'nessuno' and coalesce(z.p ->> 'stato', 'confermato') <> 'assente'), 0) end" " and coalesce(z.p ->> 'stato', 'confermato') <> 'assente'), 0) end"
muta proprietario_non_controllato "create trigger sp_spazi_utente before insert or update of user_id, project_id on public.stageplot_spazi for each row execute function public.sp_trg_utente();" "select 1;"
muta intestazione_diversa "return case when tx = '' then '' else public.sch_modello('scaletta') || tx end;" "return case when tx = '' then '' else replace(public.sch_modello('scaletta'), 'Chi canta', 'Cantante') || tx end;"
muta ripristino_spento_tocca_spazi "v_att boolean := public.sp_attivo();" "v_att boolean := true;"
muta cronologia_senza_tetto "case when char_length(p_dati::text) <= 100000 then p_dati end" "p_dati"
muta troncamento_silenzioso "select case when char_length(p_t) <= 20000 then p_t" "select case when true then left(p_t, 20000)"
muta ripristino_testo_id_posizionali "  if v_cur is null then return v_d; end if;" "  return v_d;"
muta ripristino_testo_nuovi_da_uno "greatest(v_ult, public.sp_max_id(v_cur -> v_ch))));" "0));"
muta troncato_colonne_in_meno "case when p_spazio = 'scaletta' then ' | | | |' else ' | | |' end end" "case when p_spazio = 'scaletta' then ' | |' else ' |' end end"
muta troncato_riletto_come_momento "    if left(c[1], 10) = '⚠ troncato' then continue; end if;   -- la riga d'avviso dello specchio non è un momento" "    -- (riga d'avviso non saltata)"
# C8 (0134): le mutazioni sulla migrazione «lettura senza scrivere»
FILE=_spazi_lettura_senza_scrivere
# (queste nove mutano il testo che la 0132 ha ridefinito: nella 0125 non sarebbero più viste)
muta versione_non_controllata "if v_ver <> p_versione then
      return jsonb_build_object('ok', false, 'errore', 'versione_cambiata', 'spazio'" "if false then
      return jsonb_build_object('ok', false, 'errore', 'versione_cambiata', 'spazio'"
muta sostituisci_senza_validazione "v_new := public.sp_scaletta_norm(jsonb_build_object('voci', v_lista), v_ids);" "v_new := jsonb_build_object('voci', v_lista);"
muta id_riusati "v_n := greatest(v_ult, public.sp_max_id(v_lista));" "v_n := public.sp_max_id(v_lista);"
muta id_esplicito_riusabile "if substr(el ->> 'id', 2)::integer <= v_n then raise exception" "if false then raise exception"
muta sostituisci_riusa_id "v_lista := public.sp_id_mancanti(op -> v_ch, v_pref, v_n);" "v_lista := public.sp_id_mancanti(op -> v_ch, v_pref, public.sp_max_id(op -> v_ch));"
muta telefoni_in_lettura "create or replace function public.sp_leggi_per(p_uid uuid, p_id uuid, p_spazio text, p_tel boolean default false)" "create or replace function public.sp_leggi_per(p_uid uuid, p_id uuid, p_spazio text, p_tel boolean default true)"
muta telefoni_nel_conflitto "'versione_attuale', v_ver, 'dati_attuali', case when coalesce(p_tel, false) then v_dati else public.sp_maschera_json(v_dati) end" "'versione_attuale', v_ver, 'dati_attuali', v_dati"
muta telefoni_nella_risposta "case when coalesce(p_tel, false) then v_new -> v_ch else public.sp_maschera_json(v_new -> v_ch) end" "v_new -> v_ch"
muta oscurati_riscrivibili "if not coalesce(p_tel, false) and public.sp_conta_oscurati(v_new) > public.sp_conta_oscurati(v_dati) then" "if false then"
muta c8_lettura_crea_lo_spazio "if not public.sch_assicura(p_uid, p_id) then return jsonb_build_object('ok', false, 'errore', 'non_trovato'); end if;   -- proprietario e Cestino; una LETTURA" "if not public.sp_assicura(p_uid, p_id, p_spazio) then return jsonb_build_object('ok', false, 'errore', 'non_trovato'); end if;   -- proprietario e Cestino; una LETTURA"
muta c8_creazione_prima_del_permesso "if not public.sch_assicura(p_uid, p_id) then return jsonb_build_object('ok', false, 'errore', 'non_trovato'); end if;
  if not coalesce(p_puo, false) then" "if not public.sp_assicura(p_uid, p_id, p_spazio) then return jsonb_build_object('ok', false, 'errore', 'non_trovato'); end if;
  if not coalesce(p_puo, false) then"
muta c8_nessun_cambiamento_crea "if v_creato and v_new = v_dati then raise exception 'nessun cambiamento' using errcode = 'SP002'; end if;" ""
muta c8_versione_sbagliata_crea "if v_creato and p_versione <> v_sv then" "if false then"
muta c8_organico_non_fissato_dalle_voci "if v_org is null and exists (select 1 from jsonb_array_elements(v_lista) z(val)" "if false and exists (select 1 from jsonb_array_elements(v_lista) z(val)"
muta c8_gara_testo_riordinato "update public.stageplot_spazi s set versione = v_sv where s.project_id = p_id and s.spazio = p_spazio;" "update public.stageplot_spazi s set versione = 1 where s.project_id = p_id and s.spazio = p_spazio;"
muta c8_conflitto_virtuale_non_oscurato "'versione_attuale', v_sv, 'dati_attuali', case when coalesce(p_tel, false) then v_dati else public.sp_maschera_json(v_dati) end" "'versione_attuale', v_sv, 'dati_attuali', v_dati"
muta c8_versione_virtuale_fissa "v_s.versione := coalesce((select z.versione from public.stageplot_scheda_sezioni z where z.project_id = p_id and z.sezione = p_spazio), 1);" "v_s.versione := 1;"
exit $RESULT
