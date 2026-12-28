#!/bin/sh
# Mutazioni della 0152: ognuna rompe UNA regola e tests.sql deve diventare ROSSO.
# Uso: sh supabase/tests/palco_consegne/mutazioni.sh   (serve Docker; circa 10 secondi a mutazione)
cd "$(dirname "$0")"
REAL="$(cd ../../migrations && pwd)"
T="$(mktemp -d)"; trap 'rm -rf "$T"' EXIT
RESULT=0
muta() {  # nome, testo da cambiare (UNA volta; con prefisso @all: ovunque), testo nuovo
  rm -rf "$T/m"; mkdir "$T/m"; cp "$REAL"/*.sql "$T/m/"
  python3 -I - "$(ls "$T"/m/[0-9]*_palco_consegne_mie.sql | head -1)" "$2" "$3" <<'PY'
import sys
p, a, b = sys.argv[1:4]
s = open(p, encoding="utf8").read()
tutti = a.startswith("@all:")
a = a[5:] if tutti else a
assert s.count(a) >= 1 and (tutti or s.count(a) == 1), (a, s.count(a))
open(p, "w", encoding="utf8").write(s.replace(a, b))
PY
  [ $? -eq 0 ] || { echo "$1: MUTAZIONE NON APPLICABILE"; RESULT=1; return; }
  if M="$T/m" SOLO=prove sh ./banco.sh >"$T/out" 2>&1; then echo "$1: VERDE (la mutazione NON è stata vista)"; RESULT=1
  else echo "$1: rosso, come deve — $(grep -m1 -E 'ERROR:|FATAL:|^error' "$T/out" | cut -c1-200)"; fi
}
if ! SOLO=prove sh ./banco.sh >/dev/null 2>&1; then echo "la base è ROSSA: mutazioni senza valore"; exit 1; fi
muta proprietario_ignorato " and p.user_id = v_uid" ""
muta cestino_ignorato " and p.deleted_at is null" ""
muta token_oauth_ammesso "public.mcp_uid_app(); v_data" "auth.uid(); v_data"
muta senza_sessione_risponde "if v_uid is null then return" "if false then return"
muta esportate_dimenticate "public.palco_esportata_scena(p_id, z.val ->> 'id', coalesce(z.val -> 'state', '{}'::jsonb)) or" "false or"
muta condivise_dimenticate "or public.palco_condivisa_scena(p_id, v_data, z.val ->> 'id'))" "or false)"
muta anon_aperto "from public, anon;" "from public; grant execute on function public.palco_consegne_mie(uuid) to anon;"
muta authenticated_chiuso "to authenticated, service_role;" "to service_role;"
exit $RESULT
