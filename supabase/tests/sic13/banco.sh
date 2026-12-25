#!/bin/sh
# Banco SQL di sic_13 (link vivo, 25/12/2026): Postgres usa-e-getta con le migrazioni VERE 0115 (link vivo), la pulisci di 0128 e la 0136 (glob: il numero lo dà l'ordine
# di merge) e le prove di tests.sql: revoca → ogni link di scena morto; rigenera → vecchi morti; potatura dei revocati; quota per account e per account nuovi.
# Uso: sh supabase/tests/sic13/banco.sh      (serve Docker)       Variabile M = cartella delle migrazioni (per le mutazioni)
set -e
cd "$(dirname "$0")"
M="${M:-$(cd ../../migrations && pwd)}"
N="sic13-pg-$$"
docker run -d --rm --name "$N" -e POSTGRES_PASSWORD=x postgres:16 >/dev/null
trap 'docker rm -f -v "$N" >/dev/null 2>&1' EXIT
i=0; until docker exec "$N" pg_isready -U postgres >/dev/null 2>&1; do i=$((i+1)); [ $i -gt 60 ] && { echo "Postgres non parte"; exit 1; }; sleep 1; done; sleep 2
P() { docker exec -i "$N" psql -U postgres -v ON_ERROR_STOP=1 -q "$@"; }
P < setup.sql
P < "$M"/0115_mcp_link_vivo.sql
# la `mcp_link_vivo_pulisci` vera è quella di 0128 (lista dei campi ammessi)
sed -n '/^create or replace function public.mcp_link_vivo_pulisci(/,/^end \$\$;/p' "$M"/0128_sic10_pulizie_db.sql | P
F=$(ls "$M"/*_sic13_link_vivo_revoca.sql); [ "$(echo "$F" | wc -l | tr -d " ")" = 1 ] || { echo "migrazione sic13 non unica"; exit 1; }
P < "$F"
P < tests.sql
echo "SIC13_SQL_OK"
