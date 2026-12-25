#!/bin/sh
# Banco SQL di C2 (25/12/2026): Postgres usa-e-getta con la migrazione VERA `*_mcp_c2_esportazioni.sql` (glob: il numero lo dà l'ordine di merge) e le prove di tests.sql.
# Uso: sh supabase/tests/c2/banco.sh      (serve Docker)       Variabile M = cartella delle migrazioni (per le mutazioni)
set -e
cd "$(dirname "$0")"
M="${M:-$(cd ../../migrations && pwd)}"
N="c2-pg-$$"
docker run -d --rm --name "$N" -e POSTGRES_PASSWORD=x postgres:16 >/dev/null
trap 'docker rm -f -v "$N" >/dev/null 2>&1' EXIT
i=0; until docker exec "$N" pg_isready -U postgres >/dev/null 2>&1; do i=$((i+1)); [ $i -gt 60 ] && { echo "Postgres non parte"; exit 1; }; sleep 1; done; sleep 2
P() { docker exec -i "$N" psql -U postgres -v ON_ERROR_STOP=1 -q "$@"; }
P < setup.sql
F=$(ls "$M"/*_mcp_c2_esportazioni.sql); [ "$(echo "$F" | wc -l | tr -d " ")" = 1 ] || { echo "migrazione C2 non unica"; exit 1; }
P < "$F"
P < tests.sql
echo "C2_SQL_OK"
