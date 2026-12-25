#!/bin/sh
# Banco SQL di sic_5 (M8, 25/12/2026): Postgres usa-e-getta con la migrazione VERA 0126 (glob, il numero lo dà l'ordine di merge) e le prove di tests.sql:
# ogni RPC dell'elenco rifiuta il token OAuth (claim `client_id`) PRIMA di fare qualunque cosa e lascia passare la sessione dell'app.
# Uso: sh supabase/tests/sic5/banco.sh      (serve Docker)       Variabile M = cartella delle migrazioni (per le mutazioni)
set -e
cd "$(dirname "$0")"
M="${M:-$(cd ../../migrations && pwd)}"
N="sic5-pg-$$"
docker run -d --rm --name "$N" -e POSTGRES_PASSWORD=x postgres:16 >/dev/null
trap 'docker rm -f -v "$N" >/dev/null 2>&1' EXIT
i=0; until docker exec "$N" pg_isready -U postgres >/dev/null 2>&1; do i=$((i+1)); [ $i -gt 60 ] && { echo "Postgres non parte"; exit 1; }; sleep 1; done; sleep 2
P() { docker exec -i "$N" psql -U postgres -v ON_ERROR_STOP=1 -q "$@"; }
P < setup.sql
# `mcp_uid_app` vera, copiata dalla 0116 (le altre funzioni mcp_* la usano già: qui interessa solo mcp_chiave_revoca)
sed -n '/^create or replace function public.mcp_uid_app()/,/^end \$\$;/p' "$M"/0116_scheda_evento.sql | P
F=$(ls "$M"/*_sic5_rifiuta_token_oauth.sql); [ "$(echo "$F" | wc -l | tr -d " ")" = 1 ] || { echo "migrazione sic5 non unica"; exit 1; }
P < "$F"
P < tests.sql
echo "SIC5_SQL_OK"
