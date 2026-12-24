#!/bin/sh
# Banco SQL di Q7 `cestina_progetto` (25/12/2026): Postgres 16 usa-e-getta con le migrazioni VERE 0011 (trigger di updated_at) e 0123, e le prove di tests.sql
# (origine non falsificabile, 24 ore, mai toccato dall'editor, titolare, chiave revocata, Cestino e non cancellazione, guardia consulenza, quote, cancello OAuth).
# Uso: sh supabase/tests/cestina/banco.sh [file.sql]      (serve Docker)
set -e
cd "$(dirname "$0")"
M="${M:-$(cd ../../migrations && pwd)}"
N="cestina-pg-$$"
docker run -d --rm --name "$N" -e POSTGRES_PASSWORD=x postgres:16 >/dev/null
trap 'docker rm -f "$N" >/dev/null 2>&1' EXIT
i=0; until docker exec "$N" pg_isready -U postgres >/dev/null 2>&1; do i=$((i+1)); [ $i -gt 60 ] && { echo "Postgres non parte"; exit 1; }; sleep 1; done; sleep 2
P() { docker exec -i "$N" psql -U postgres -v ON_ERROR_STOP=1 -q "$@"; }
P < setup.sql
P < ../scheda/apri.sql
echo "create or replace function sicurezza.oauth_ammessi() returns text[] language sql immutable as \$f\$ select array['POST /rpc/mcp_utente_abilitato']::text[] \$f\$;" | P
P < "$M/0011_projects_touch_updated_at.sql"
P < "$M/0123_mcp_cestina_progetto.sql"
P < "$M/0123_mcp_cestina_progetto.sql"      # idempotente: la seconda volta non cambia nulla
P < "${1:-tests.sql}"
echo "CESTINA_SQL_OK"
