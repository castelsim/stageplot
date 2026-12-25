#!/bin/sh
# Banco SQL di sic_6 (permesso «Condivisione», 25/12/2026): Postgres usa-e-getta con la migrazione VERA 0145 (glob: il numero lo dà l'ordine di merge)
# sopra uno stub minimo di ciò che già esiste (apertura, lettura della scheda, link). Prove: tests.sql.
# Uso: sh supabase/tests/sic6/banco.sh   (serve Docker; IMG=postgres:17 per un'altra immagine)    Variabile M = cartella delle migrazioni (per le mutazioni)
set -e
cd "$(dirname "$0")"
M="${M:-$(cd ../../migrations && pwd)}"
N="sic6-pg-$$"
docker run -d --rm --name "$N" -e POSTGRES_PASSWORD=x "${IMG:-postgres:16}" >/dev/null
trap 'docker rm -f -v "$N" >/dev/null 2>&1' EXIT
i=0; until docker exec "$N" pg_isready -U postgres >/dev/null 2>&1; do i=$((i+1)); [ $i -gt 60 ] && { echo "Postgres non parte"; exit 1; }; sleep 1; done; sleep 2
P() { docker exec -i "$N" psql -U postgres -v ON_ERROR_STOP=1 -q "$@"; }
P < setup.sql
F=$(ls "$M"/*_mcp_sic6_condivisione.sql); [ "$(echo "$F" | wc -l | tr -d " ")" = 1 ] || { echo "migrazione sic6 non unica"; exit 1; }
P < "$F"
P < tests.sql
echo "SIC6_SQL_OK"
