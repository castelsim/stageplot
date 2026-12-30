#!/bin/sh
# Ogni mutazione toglie UNA condizione dalla 0164 e il banco deve diventare ROSSO per una prova (non per un errore di sintassi). Prima il banco sulla migrazione vera dev'essere verde.
cd "$(dirname "$0")"
REAL="$(cd ../../migrations && pwd)"; T="$(mktemp -d)"; trap 'rm -rf "$T"' EXIT; RESULT=0; TOT=0
sh ./banco.sh >"$T/log" 2>&1 || { tail -5 "$T/log"; echo "base ROSSA: le mutazioni non dicono niente"; exit 1; }
muta() {  # nome, testo da cambiare, testo nuovo
  TOT=$((TOT+1)); rm -rf "$T/m"; mkdir "$T/m"; cp "$REAL"/*.sql "$T/m/"
  python3 - "$(ls "$T"/m/*_app_lettura.sql)" "$2" "$3" <<'PY' || { echo "$1: MUTAZIONE NON APPLICABILE"; RESULT=1; return; }
import sys
p, a, b = sys.argv[1:4]; s = open(p, encoding="utf8").read(); assert a in s, a
open(p, "w", encoding="utf8").write(s.replace(a, b, 1))
PY
  if M="$T/m" sh ./banco.sh >"$T/log" 2>&1; then echo "$1: VERDE (la mutazione NON è stata vista)"; RESULT=1
  elif grep -q "syntax error" "$T/log"; then echo "$1: rosso per un errore di sintassi, non vale"; RESULT=1
  else echo "$1: rosso, come deve · $(grep -m1 ERROR "$T/log" | cut -c1-130)"; fi
}
muta proprietario "where p.user_id = p_uid and p.deleted_at is null" "where p.deleted_at is null"
muta cestino "where p.user_id = p_uid and p.deleted_at is null and" "where p.user_id = p_uid and"
muta uno_solo "and (p_solo is null or p.id = p_solo)" ""
muta finestra "(p_solo is not null or public.ev_in_finestra(m.ev, p_dal, p_al))
  ), senza" "true
  ), senza"
muta scrive "language plpgsql stable security definer set search_path = '' as \$\$
declare v_out jsonb;" "language plpgsql security definer set search_path = '' as \$\$
declare v_out jsonb;"
muta permessi_porta "revoke all on function public.app_leggi_per(uuid, date, date, uuid) from public, anon, authenticated, service_role;" ""
muta permessi_corpo "revoke all on function public.app_concerto(uuid) from public, anon, authenticated, service_role;" ""
muta inviti_scaduti "y.stato = 'invitato' and y.scade_il > now()" "y.stato = 'invitato'"
muta interruttore "if public.cnd_attivo_per(c.user_id) then" "if true then"
muta versione_attiva "z.v ->> 'id' is not distinct from a.id" "z.o = 1"
muta disegni "e.v - array['cust', 'img', 'foto']" "e.v"
muta tetto "where d.r <= 40" ""
muta spazi_spenti "if v_spazi then" "if true then"
[ $RESULT = 0 ] && echo "MUTAZIONI_OK $TOT su $TOT"; exit $RESULT
