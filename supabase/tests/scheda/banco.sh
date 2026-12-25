#!/bin/sh
# Banco SQL della scheda evento (S3, 24/12/2026): Postgres 16 usa-e-getta con le migrazioni VERE 0116-0122 e le prove di tests.sql
# (403 ai token OAuth su tutte le funzioni dell'app, Cestino, copia, data/luogo come la 0119/0121 con l'alternativa attiva).
# Uso: sh supabase/tests/scheda/banco.sh [file.sql]      (serve Docker)
set -e
cd "$(dirname "$0")"
M="${M:-$(cd ../../migrations && pwd)}"
N="scheda-pg-$$"
docker run -d --rm --name "$N" -e POSTGRES_PASSWORD=x postgres:16 >/dev/null
trap 'docker rm -f -v "$N" >/dev/null 2>&1' EXIT
i=0; until docker exec "$N" pg_isready -U postgres >/dev/null 2>&1; do i=$((i+1)); [ $i -gt 60 ] && { echo "Postgres non parte"; exit 1; }; sleep 1; done; sleep 2
P() { docker exec -i "$N" psql -U postgres -v ON_ERROR_STOP=1 -q "$@"; }
P < setup.sql
P < apri.sql
echo "create or replace function sicurezza.oauth_ammessi() returns text[] language sql immutable as \$f\$ select array['POST /rpc/mcp_utente_abilitato']::text[] \$f\$;" | P
# la 0116 chiude con la pulizia degli account di biglietteria (tabelle che qui non servono): si applica fino a lì
sed '/^-- la pulizia degli account «solo biglietteria»/,$d' "$M/0116_scheda_evento.sql" | P
for f in 0117_scheda_organico 0118_scheda_cerca_radice 0119_mcp_elenco_eventi 0120_mcp_leggi_doppia 0121_mcp_prossimi_eventi 0122_scheda_pannello_app 0122_scheda_pannello_app; do
  P < "$M/$f.sql"      # la 0122 due volte: idempotente
done
P < "${1:-tests.sql}"
echo "SCHEDA_SQL_OK"
