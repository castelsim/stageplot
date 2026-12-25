#!/bin/sh
# Mutazioni del confronto «sezioni: JSON ↔ SQL» (N12_sem_5): ognuna cambia UNA riga del JSON e il banco deve diventare ROSSO.
# Uso: sh supabase/tests/scheda/mutazioni_sezioni.sh   (serve Docker; circa 30 secondi a mutazione)
cd "$(dirname "$0")"
J="$(cd ../../functions/_shared && pwd)/scheda-sezioni.json"
T="$(mktemp -d)"; trap 'rm -rf "$T"' EXIT
RESULT=0
muta() {  # nome, testo da cambiare, testo nuovo
  python3 - "$J" "$T/m.json" "$2" "$3" <<'PY'
import sys
src, dst, a, b = sys.argv[1:5]
s = open(src, encoding="utf8").read()
assert s.count(a) == 1, (a, s.count(a))
open(dst, "w", encoding="utf8").write(s.replace(a, b))
PY
  [ $? -eq 0 ] || { echo "$1: ERRORE dello script (testo da cambiare non trovato una volta sola)"; RESULT=1; return; }
  SEZIONI_JSON="$T/m.json" node sezioni-sql.mjs > "$T/m.sql"
  if sh ./banco.sh "$T/m.sql" >/dev/null 2>&1; then echo "$1: VERDE (la mutazione NON è stata vista)"; RESULT=1; else echo "$1: rosso, come deve"; fi
}
muta colonna_cambiata '"Chi canta"' '"Cantante"'
muta nome_cambiato '"nome": "Post-concerto"' '"nome": "Dopo il concerto"'
muta maschera_cambiata '•{3} \\d{4}"' '•{2} \\d{4}"'
muta sezione_tolta '"chiave": "pasti"' '"chiave": "pasti_x"'
exit $RESULT
