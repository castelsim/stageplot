#!/bin/sh
# Mutazioni della 0149: ognuna rompe UNA regola e tests.sql deve diventare ROSSO.
# Uso: sh supabase/tests/palco_porta/mutazioni.sh   (serve Docker; circa 10 secondi a mutazione)
cd "$(dirname "$0")"
REAL="$(cd ../../migrations && pwd)"
T="$(mktemp -d)"; trap 'rm -rf "$T"' EXIT
RESULT=0
muta() {  # nome, testo da cambiare (UNA volta; con prefisso @all: ovunque), testo nuovo
  rm -rf "$T/m"; mkdir "$T/m"; cp "$REAL"/*.sql "$T/m/"
  python3 -I - "$(ls "$T"/m/[0-9]*_mcp_porta_modifica.sql | head -1)" "$2" "$3" <<'PY'
import sys
p, a, b = sys.argv[1:4]
s = open(p, encoding="utf8").read()
tutti = a.startswith("@all:")
a = a[5:] if tutti else a
assert s.count(a) >= 1 and (tutti or s.count(a) == 1), (a, s.count(a))
open(p, "w", encoding="utf8").write(s.replace(a, b))
PY
  [ $? -eq 0 ] || { echo "$1: MUTAZIONE NON APPLICABILE"; RESULT=1; return; }
  if M="$T/m" SOLO=porta sh ./banco.sh >/dev/null 2>&1; then echo "$1: VERDE (la mutazione NON è stata vista)"; RESULT=1; else echo "$1: rosso, come deve"; fi
}
if ! SOLO=porta sh ./banco.sh >/dev/null 2>&1; then echo "la base è ROSSA: mutazioni senza valore"; exit 1; fi
muta interruttore_2_aperto_a_tutti "when 2 then exists (select 1 from public.mcp_abilitati a where a.user_id = p_uid)" "when 2 then true"
muta interruttore_2_chiuso "when 2 then exists (select 1 from public.mcp_abilitati a where a.user_id = p_uid)" "when 2 then false"
muta versione_nuova_non_attivata "if p_nuova is not null and v_era_attiva then v_ndata" "if false then v_ndata"
muta attivata_anche_da_scena_non_attiva "if p_nuova is not null and v_era_attiva then v_ndata" "if p_nuova is not null then v_ndata"
muta scrittura_non_registrata "    if (v_scena_nuova ->> 'id') is not null then" "    if false then"
muta annulla_sopra_il_lavoro_altrui "if public.palco_impronta_variante(v_sc) <> v_w.impronta_dopo then" "if false then"
muta nome_non_contato "coalesce(p_scena ->> 'name', '') || E'\n' || " ""
muta annulla_di_una_chiusa "if public.palco_chiusa(v_old) then return jsonb_build_object('ok', false, 'errore', 'versione_chiusa', 'scena', v_w.scena" "if false then return jsonb_build_object('ok', false, 'errore', 'versione_chiusa', 'scena', v_w.scena"
muta annulla_di_una_esportata "if public.palco_esportata_scena(p_id, v_w.scena, v_old) then" "if false then"
muta versione_superata_ignorata "if exists (select 1 from public.mcp_palco_scritture x" "if false and exists (select 1 from public.mcp_palco_scritture x"
muta attiva_spostata_anche_se_l_utente_e_altrove "if v_att is null or v_att = v_w.scena or not exists" "if true or not exists"
muta campi_documento_persi "    if v_att = v_w.scena then" "    if false then"
muta annulla_senza_permesso "p_punto, 'chiave', null, public.mcp_permesso(v_uid, null, p_chiave, 'palco'));" "p_punto, 'chiave', null, true);"
muta annulla_due_volte "if v_w.annullata_il is not null then" "if false then"
muta esportazione_ignorata "select public.palco_esportata(p_state) or exists" "select public.palco_esportata(p_state) or false and exists"
muta esportazione_senza_versione "and e.versione = public.palco_versione_di(p_state))" ")"
muta esportazione_di_altri "select p.data into v_p from public.stageplot_projects p where p.id = p_id and p.user_id = p_uid and" "select p.data into v_p from public.stageplot_projects p where p.id = p_id and"
muta cronologia_senza_nome_app "'applicazione', public.palco_nome_app(h.client)," "'applicazione', null,"
muta tabelle_aperte "execute format('revoke all on table public.%I from public, anon, authenticated', t);" "execute format('grant select on table public.%I to authenticated', t);"
muta interne_aperte "execute format('revoke all on function %s from public, anon, authenticated', f.sg);" "execute format('grant execute on function %s to authenticated', f.sg);"
muta cancello_dimenticato "foreach x in array array['POST /rpc/mcp_utente_palco_annulla','POST /rpc/mcp_utente_palco_esportata'] loop" "foreach x in array array['POST /rpc/mcp_utente_palco_annulla'] loop"
exit $RESULT
