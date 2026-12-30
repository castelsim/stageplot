#!/bin/sh
# Banco SQL C4 (25/12/2026): ricerche e filtri — migrazioni VERE 0116-0122 + 0135 + 0140 + 0154 (cerca_schede, prossimi_eventi con filtro).
# Uso: sh supabase/tests/ricerche/banco.sh [file.sql]      (serve Docker)
set -e
cd "$(dirname "$0")"
M="${M:-$(cd ../../migrations && pwd)}"
N="ricerche-pg-$$"
docker run -d --rm --name "$N" -e POSTGRES_PASSWORD=x postgres:16 >/dev/null
trap 'docker rm -f -v "$N" >/dev/null 2>&1' EXIT
i=0; until docker exec "$N" pg_isready -U postgres >/dev/null 2>&1; do i=$((i+1)); [ $i -gt 60 ] && { echo "Postgres non parte"; exit 1; }; sleep 1; done; sleep 2
P() { docker exec -i "$N" psql -U postgres -v ON_ERROR_STOP=1 -q "$@"; }
P < setup.sql
P < apri.sql
echo "create or replace function sicurezza.oauth_ammessi() returns text[] language sql immutable as \$f\$ select array['POST /rpc/mcp_utente_abilitato']::text[] \$f\$;" | P
# la 0116 chiude con la pulizia degli account di biglietteria (tabelle che qui non servono): si applica fino a lì
sed '/^-- la pulizia degli account «solo biglietteria»/,$d' "$M/0116_scheda_evento.sql" | P
for f in 0117_scheda_organico 0118_scheda_cerca_radice 0119_mcp_elenco_eventi 0120_mcp_leggi_doppia 0121_mcp_prossimi_eventi 0122_scheda_pannello_app ; do
  P < "$M/$f.sql"      # la 0122 due volte: idempotente
done
F=$(ls "$M"/*_mcp_ricerche_filtri.sql); P < "$F"      # il numero della migrazione lo dà l'ordine di merge: qui si cerca col glob
F=$(ls "$M"/*_mcp_c10_collaudo.sql); P < "$F"      # C10 (D2: niente sezioni vuote tra i risultati; D3: sch_maschera), stesso criterio del glob
F=$(ls "$M"/*_mcp_eventi_366.sql); P < "$F"; P < "$F"      # 366 giorni (0154): pe_eventi_per ridefinita, due volte = idempotente
F=$(ls "$M"/*_mcp_elenco_parole.sql); P < "$F"; P < "$F"      # elenco_progetti per parole (0156), due volte = idempotente
P < "${1:-tests.sql}"
echo "RICERCHE_SQL_OK"
