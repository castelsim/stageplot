#!/bin/sh
# Banco SQL dei posti del ruolo (O-3, 25/12/2026): Postgres 16 usa-e-getta, la funzione VERA della 0044 (corpo estratto dal file)
# poi la 0145, poi le prove di tests.sql. Uso: sh supabase/tests/orc_posti/banco.sh [setup-tests-alternativo.sql]   (serve Docker)
# PRIMA=1 → si provano le prove sul corpo VECCHIO (0044), senza la 0145: devono andare ROSSE (mutazione di base).
set -e
cd "$(dirname "$0")"
M="${M:-$(cd ../../migrations && pwd)}"
N="orcposti-pg-$$"
docker run -d --rm --name "$N" -e POSTGRES_PASSWORD=x postgres:16 >/dev/null
trap 'docker rm -f "$N" >/dev/null 2>&1; rm -f "$(pwd)/.0044.sql"' EXIT
i=0; until docker exec "$N" pg_isready -U postgres >/dev/null 2>&1; do i=$((i+1)); [ $i -gt 60 ] && { echo "Postgres non parte"; exit 1; }; sleep 1; done; sleep 2
P() { docker exec -i "$N" psql -U postgres -v ON_ERROR_STOP=1 -q "$@"; }
P < setup.sql
# funzione e trigger come nella 0044 (dalla riga «create or replace function public.orc_roles_sync_slots» al «for each row» del trigger)
awk '/^create or replace function public.orc_roles_sync_slots/{f=1} f{print} f&&/execute function public.orc_roles_sync_slots\(\);/{exit}' "$M/0044_orc_productions.sql" > .0044.sql
[ -s .0044.sql ] || { echo "corpo 0044 non trovato"; exit 1; }
P < .0044.sql
if [ -z "$PRIMA" ]; then P < "$(ls "$M"/[0-9]*_orc_posti_numeri_stabili.sql | head -1)"; fi
P -t < "${1:-tests.sql}" | grep -q ORC_POSTI_OK && echo "orc_posti: TUTTO VERDE"
