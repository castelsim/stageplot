#!/bin/sh
# Banco SQL degli spazi dedicati (N8-1, 24/12/2026): Postgres 16 usa-e-getta con le migrazioni VERE 0116-0122 + quella degli spazi e le prove di tests.sql.
# Uso: sh supabase/tests/spazi/banco.sh [file.sql]      (serve Docker)   ·   M=<cartella migrazioni> per provare una copia mutata
set -e
cd "$(dirname "$0")"
M="${M:-$(cd ../../migrations && pwd)}"
N="spazi-pg-$$"
docker run -d --rm --name "$N" -e POSTGRES_PASSWORD=x postgres:16 >/dev/null
trap 'docker rm -f -v "$N" >/dev/null 2>&1' EXIT
i=0; until docker exec "$N" pg_isready -U postgres >/dev/null 2>&1; do i=$((i+1)); [ $i -gt 60 ] && { echo "Postgres non parte"; exit 1; }; sleep 1; done; sleep 2
P() { docker exec -i "$N" psql -U postgres -v ON_ERROR_STOP=1 -q "$@"; }
P < setup.sql
P < apri.sql
echo "create or replace function sicurezza.oauth_ammessi() returns text[] language sql immutable as \$f\$ select array['POST /rpc/mcp_utente_abilitato']::text[] \$f\$;" | P
sed '/^-- la pulizia degli account «solo biglietteria»/,$d' "$M/0116_scheda_evento.sql" | P
for f in 0117_scheda_organico 0118_scheda_cerca_radice 0119_mcp_elenco_eventi 0120_mcp_leggi_doppia 0121_mcp_prossimi_eventi 0122_scheda_pannello_app; do
  P < "$M/$f.sql"
done
# la migrazione degli spazi chiude con la pulizia degli account di biglietteria (tabelle che qui non servono): si applica fino a lì
sed '/^-- ═══* 12\. pulizia degli account/,$d' $M/*_spazi_dedicati.sql | P
cat "$M"/*_spazi_lettura_senza_scrivere.sql | P   # C8 (0132): leggere non crea, il permesso prima
if [ -f "${1:-tests.sql}" ]; then P < "${1:-tests.sql}"; fi
# il rapporto in sola lettura della regia (ops/spazi_rapporto.sql) deve girare e dare una riga per progetto con differenze
P -t -A < ../../../ops/spazi_rapporto.sql > "${TMPDIR:-/tmp}/spazi_rapporto_$$.txt"
echo "rapporto: $(wc -l < "${TMPDIR:-/tmp}/spazi_rapporto_$$.txt" | tr -d " ") righe"; rm -f "${TMPDIR:-/tmp}/spazi_rapporto_$$.txt"
echo "SPAZI_SQL_OK"
