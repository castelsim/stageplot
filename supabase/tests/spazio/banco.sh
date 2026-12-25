#!/bin/sh
# Banco SQL del tetto di spazio per account (sic_3, 25/12/2026): Postgres 16 usa-e-getta con la migrazione VERA «tetto_spazio_per_account» e le prove di tests.sql.
# Uso: sh supabase/tests/spazio/banco.sh [file.sql]      (serve Docker)
set -e
cd "$(dirname "$0")"
M="${M:-$(cd ../../migrations && pwd)}"
N="spazio-pg-$$"
docker run -d --rm --name "$N" -e POSTGRES_PASSWORD=x postgres:16 >/dev/null
trap 'docker rm -f -v "$N" >/dev/null 2>&1' EXIT
i=0; until docker exec "$N" pg_isready -U postgres >/dev/null 2>&1; do i=$((i+1)); [ $i -gt 60 ] && { echo "Postgres non parte"; exit 1; }; sleep 1; done; sleep 2
P() { docker exec -i "$N" psql -U postgres -v ON_ERROR_STOP=1 -q "$@"; }
P < setup.sql
P < "$(ls "$M"/*_tetto_spazio_per_account.sql | head -1)"   # la transazione è nel file (begin/commit); il numero della migrazione lo dà l'ordine di merge: si cerca per nome
P < "$(ls "$M"/*_tetto_spazio_30mb.sql | head -1)"   # 0147: il tetto vero (30 MB)
P < tetto30.sql
P < "${1:-tests.sql}"
P < storico.sql
echo "SPAZIO_SQL_OK"
