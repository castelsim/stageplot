#!/bin/sh
# Mutazioni di C10 (0140): ognuna rompe UNA regola nella migrazione e il banco giusto deve diventare ROSSO.  Uso: sh supabase/tests/scheda_telefoni/mutazioni_c10.sh   (serve Docker)
cd "$(dirname "$0")"
REAL="$(cd ../../migrations && pwd)"
T="$(mktemp -d)"; trap 'rm -rf "$T"' EXIT
RESULT=0
muta() {  # nome, banco (cartella in supabase/tests), testo da cambiare, testo nuovo
  [ -n "$SOLO" ] && [ "$SOLO" != "$1" ] && return
  rm -rf "$T/m"; mkdir "$T/m"; cp "$REAL"/*.sql "$T/m/"
  python3 - "$(ls "$T"/m/*_mcp_c10_collaudo.sql)" "$3" "$4" <<'PY'
import sys
p, a, b = sys.argv[1:4]
s = open(p, encoding="utf8").read()
assert s.count(a) == 1, (a, s.count(a))
open(p, "w", encoding="utf8").write(s.replace(a, b))
PY
  [ $? -eq 0 ] || { echo "$1: MUTAZIONE NON APPLICABILE"; RESULT=1; return; }
  if M="$T/m" sh "../$2/banco.sh" >/dev/null 2>&1; then echo "$1: VERDE (la mutazione NON è stata vista)"; RESULT=1; else echo "$1: rosso, come deve"; fi
}
muta D3_senza_regola_atto scheda_telefoni "v_atto text := '(?<=" "v_atto text := 'zzzz(?<="
muta D3_forma_larga scheda_telefoni "[0-9]{2,5} ?[/-] ?(?:19|20)[0-9]{2}(?![ ]{0,2}" "[0-9]{2,6} ?[/-] ?[0-9]{2,6}(?![ ]{0,2}"
muta D3_anno_non_isolato scheda_telefoni "(?:19|20)[0-9]{2}(?![ ]{0,2}[/.‐‑–−-]?[ ]{0,2}[0-9])'" "(?:19|20)[0-9]{2}'"
muta D3_senza_parola_atto scheda_telefoni "(?<=\\m(?:ordinanza|" "(?<=\\m(?:ordinanza|[0-9]|"
muta D3_anno_con_cifre_dopo scheda_telefoni "(?:19|20)[0-9]{2}(?![ ]{0,2}[/.‐‑–−-]?[ ]{0,2}[0-9])'" "(?:19|20)[0-9]{2}(?![0-9])'"
muta D2_ripiego_solo_spazi ricerche "btrim(c.testo, E' \\t\\r\\n') <> ''" "btrim(c.testo) <> ''"
muta D2_ripiego_con_sezioni_vuote ricerche "c.nf > 0 and btrim(c.testo, E' \\t\\r\\n') <> ''" "c.nf > 0"
muta D1_rpc_senza_pano palco "in ('tonda', 'giraffa', 'mano', 'pano', 'archetto', 'lavalier')" "in ('tonda', 'giraffa', 'mano', 'archetto', 'lavalier')"
muta D1_rpc_senza_nomic palco "'nomic', case when jsonb_typeof(i.val -> 'nomic') = 'boolean' then i.val -> 'nomic' end" "'nomic', null::jsonb"
exit $RESULT
