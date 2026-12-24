#!/bin/sh
# Mutazioni del banco SQL degli spazi: ognuna rompe UNA regola nella 0125 e il banco deve diventare ROSSO.
# Uso: sh supabase/tests/spazi/mutazioni.sh   (serve Docker; circa 30 secondi a mutazione)
cd "$(dirname "$0")"
REAL="$(cd ../../migrations && pwd)"
T="$(mktemp -d)"; trap 'rm -rf "$T"' EXIT
RESULT=0
muta() {  # nome, testo da cambiare, testo nuovo   (SOLO=<nome> per provarne una sola)
  [ -n "$SOLO" ] && [ "$SOLO" != "$1" ] && return
  rm -rf "$T/m"; mkdir "$T/m"; cp "$REAL"/*.sql "$T/m/"
  python3 - "$T/m/0125_spazi_dedicati.sql" "$2" "$3" <<'PY'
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
muta versione_non_controllata "if v_ver <> p_versione then
    return jsonb_build_object('ok', false, 'errore', 'versione_cambiata', 'spazio'" "if false then
    return jsonb_build_object('ok', false, 'errore', 'versione_cambiata', 'spazio'"
muta sostituisci_senza_validazione "v_new := public.sp_scaletta_norm(jsonb_build_object('voci', v_lista), v_ids);" "v_new := jsonb_build_object('voci', v_lista);"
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
exit $RESULT
