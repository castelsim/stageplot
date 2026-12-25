#!/bin/sh
# Banco SQL della porta di scrittura del palco (E2a, 25/12/2026): Postgres 16 usa-e-getta con le migrazioni VERE 0011, 0032, 0116 (fino a mcp_uid_app e ai permessi), 0120, 0127 e 0146
# (senza le sezioni di pulizia degli account e della purga quotidiana, che vogliono decine di tabelle: le guarda la CI con lo stack vero) e le prove di tests.sql.
# Uso: sh supabase/tests/palco_scrittura/banco.sh [file.sql]      (serve Docker; M=<cartella migrazioni> per le mutazioni)
set -e
cd "$(dirname "$0")"
M="${M:-$(cd ../../migrations && pwd)}"
N="palcoscr-pg-$$"
docker run -d --rm --name "$N" -e POSTGRES_PASSWORD=x postgres:16 >/dev/null
W="$(mktemp -d)"
trap 'docker rm -f -v "$N" >/dev/null 2>&1; rm -rf "$W"' EXIT
i=0; until docker exec "$N" pg_isready -U postgres >/dev/null 2>&1; do i=$((i+1)); [ $i -gt 60 ] && { echo "Postgres non parte"; exit 1; }; sleep 1; done; sleep 2
P() { docker exec -i "$N" psql -U postgres -v ON_ERROR_STOP=1 -q "$@"; }
P < ../scheda/setup.sql
P < ../palco/setup.sql
P < ../scheda/apri.sql
echo "create or replace function sicurezza.oauth_ammessi() returns text[] language sql immutable as \$f\$ select array['POST /rpc/mcp_utente_abilitato']::text[] \$f\$;" | P
P < "$M/0011_projects_touch_updated_at.sql"
P < "$M/0032_projects_lock_content_guard.sql"
sed '/^-- la pulizia degli account «solo biglietteria»/,$d' "$M/0116_scheda_evento.sql" | P
P < "$M/0120_mcp_leggi_doppia.sql"
# sic_6 (terzo permesso «condivisione»): solo la parte dei permessi e delle chiavi, fino alle funzioni che qui non ci sono (link vivo, scheda, prossimi eventi)
SIC6="$(ls "$M"/[0-9]*_mcp_sic6_condivisione.sql | head -1)"
awk '/^create or replace function public\.mcp_utente_link_vivo/{exit} {print}' "$SIC6" > "$W/sic6.sql"
P < "$W/sic6.sql"
MIG="$(ls "$M"/[0-9]*_palco_storico.sql | head -1)"
awk '/^-- ═+ 7\. /{skip=1} /^-- ═+ 8\. /{skip=0} !skip{print}' "$MIG" > "$W/0127.sql"
P < "$W/0127.sql"
# la 0146 senza le sezioni 10 (pulizia account) e 11 (purga quotidiana)
E2A="$(ls "$M"/[0-9]*_mcp_e2a_porta_palco.sql | head -1)"
awk '/^-- ═+ 10\. /{exit} {print}' "$E2A" > "$W/e2a.sql"
P < "$W/e2a.sql"
P < "$W/e2a.sql"      # idempotente: la seconda volta non cambia nulla (le firme vecchie sono già tolte)
P < "${1:-tests.sql}"
echo "PALCO_SCRITTURA_SQL_OK"
