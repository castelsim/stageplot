#!/bin/sh
# Mutazioni del banco di sic_14: ognuna rompe UNA regola nella migrazione 0138 e il banco deve diventare ROSSO.  Uso: sh supabase/tests/scheda_telefoni/mutazioni.sh   (serve Docker)
cd "$(dirname "$0")"
REAL="$(cd ../../migrations && pwd)"
T="$(mktemp -d)"; trap 'rm -rf "$T"' EXIT
RESULT=0
muta() {  # nome, testo da cambiare, testo nuovo
  [ -n "$SOLO" ] && [ "$SOLO" != "$1" ] && return
  rm -rf "$T/m"; mkdir "$T/m"; cp "$REAL"/*.sql "$T/m/"
  python3 - "$(ls "$T"/m/*_sic14_scheda_telefoni.sql)" "$2" "$3" <<'PY'
import sys
p, a, b = sys.argv[1:4]
s = open(p, encoding="utf8").read()
assert s.count(a) == 1, (a, s.count(a))
open(p, "w", encoding="utf8").write(s.replace(a, b))
PY
  [ $? -eq 0 ] || { echo "$1: MUTAZIONE NON APPLICABILE"; RESULT=1; return; }
  if M="$T/m" sh ./banco.sh >/dev/null 2>&1; then echo "$1: VERDE (la mutazione NON è stata vista)"; RESULT=1; else echo "$1: rosso, come deve"; fi
}
muta senza_forma_B "'(?:\\+[0-9]{1,3} )?[0-9]{2,6}([.‐‑–−-])[0-9]{2,10}(?:\\1[0-9]{2,10}){0,4}'" "'zzzz'"
muta trattini_unicode_fuori "[0-9 /()‐‑-]{5,}" "[0-9 /()-]{5,}"
muta separatori_qualsiasi "(?:\\1[0-9]{2,10}){0,4}'" "(?:[.‐‑–−-][0-9]{2,10}){0,4}'"
muta soglia_cifre_bassa "'g')) >= 7 then a" "'g')) >= 4 then a"
muta nota_senza_segno "replace(v_t, E'\\n', E'\\n  › ')" "replace(v_t, E'\\n', E'\\n  ')"
muta id_enorme_aggiungi "if substr(el ->> 'id', 2)::integer > v_n0 + 50 then raise" "if false then raise"
muta id_enorme_sostituisci "and substr(z.val ->> 'id', 2)::integer > v_n0 + 50) then" "and false) then"
muta byte_senza_tetto "if octet_length(p_operazioni::text) > 100000 then" "if false then"
muta elementi_senza_tetto "if jsonb_array_length(op -> v_ch) > 300 then" "if false then"
muta lock_dopo_controllo "  select s.revisione into v_rev from public.stageplot_schede s where s.project_id = p_id for update;
  -- dopo il lock" "  -- dopo il lock"
muta scalata_misura_su_v_n "integer > v_n0 + 50 then raise exception 'aggiungi" "integer > v_n + 50 then raise exception 'aggiungi"
muta scalata_senza_controllo_finale "if v_n - v_n0 > 350 then" "if false then"
muta maschera_senza_unione "a[k] < me[cardinality(me)]" "false"
exit $RESULT
