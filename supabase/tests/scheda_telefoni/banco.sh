#!/bin/sh
# Banco SQL di sic_14 (0138): Postgres 16 usa-e-getta con le migrazioni VERE 0116-0122 + spazi (0125) + 0134 + 0138 + 0140 (solo sch_maschera) + 0155 + 0158 e le prove di tests.sql.
# Uso: sh supabase/tests/scheda_telefoni/banco.sh [file.sql]   ·   M=<cartella migrazioni> per provare una copia mutata   ·   STAMPA=1 stampa la tabella main|nuovo
# (serve Docker; C4/0137 non serve: qui non si tocca sch_cerca_per)
set -e
cd "$(dirname "$0")"
M="${M:-$(cd ../../migrations && pwd)}"
N="schtel-pg-$$"
docker run -d --rm --name "$N" -e POSTGRES_PASSWORD=x postgres:16 >/dev/null
trap 'docker rm -f -v "$N" >/dev/null 2>&1' EXIT
i=0; until docker exec "$N" pg_isready -U postgres >/dev/null 2>&1; do i=$((i+1)); [ $i -gt 60 ] && { echo "Postgres non parte"; exit 1; }; sleep 1; done; sleep 2
P() { docker exec -i "$N" psql -U postgres -v ON_ERROR_STOP=1 -q "$@"; }
S=../spazi
P < $S/setup.sql
P < $S/apri.sql
echo "create or replace function sicurezza.oauth_ammessi() returns text[] language sql immutable as \$f\$ select array['POST /rpc/mcp_utente_abilitato']::text[] \$f\$;" | P
sed '/^-- la pulizia degli account «solo biglietteria»/,$d' "$M/0116_scheda_evento.sql" | P
# la sch_maschera di main (0116, dal commento «telefoni oscurati» alla fine della funzione) sotto un altro nome, per il confronto d'oro
awk '/^-- telefoni oscurati in uscita \(/{f=1} f{print} f&&/^end \$\$;/{exit}' "$M/0116_scheda_evento.sql" | sed 's/public\.sch_maschera(/public.sch_maschera_main(/' | P
for f in 0117_scheda_organico 0118_scheda_cerca_radice 0119_mcp_elenco_eventi 0120_mcp_leggi_doppia 0121_mcp_prossimi_eventi 0122_scheda_pannello_app; do
  P < "$M/$f.sql"
done
sed '/^-- ═══* 12\. pulizia degli account/,$d' $M/*_spazi_dedicati.sql | P
cat "$M"/*_spazi_lettura_senza_scrivere.sql | P
if [ -n "$PRIMA" ]; then :; else cat "$M"/*_sic14_scheda_telefoni.sql | P; fi
# 0140 (C10, D3): numero e anno di un atto non sono un telefono. Solo sch_maschera (e sch_cerca_corpo, provata nel banco delle ricerche) dopo la 0138
if [ -z "$PRIMA" ]; then sed '/^-- ═* 2\. sch_cerca_corpo/,$d' "$M"/*_mcp_c10_collaudo.sql | P; fi
# 0155: le coordinate dei link di Google Maps restano leggibili (due volte = idempotente)
if [ -z "$PRIMA" ]; then F=$(ls "$M"/*_scheda_link_maps.sql); P < "$F"; P < "$F"; fi
# 0158: gli stessi numeri scritti con altri caratteri (due volte = idempotente)
if [ -z "$PRIMA" ]; then F=$(ls "$M"/*_scheda_telefoni_scritture.sql); P < "$F"; P < "$F"; fi
if [ -n "$STAMPA" ]; then
  { cat casi.sql; echo "select tipo || ' | ' || t || ' | main: ' || public.sch_maschera_main(t) || ' | nuovo: ' || public.sch_maschera(t) from casi order by n;"; } | P -t -A
fi
if [ -f "${1:-tests.sql}" ]; then { cat casi.sql; cat "${1:-tests.sql}"; } | P; fi
echo "SCHEDA_TELEFONI_SQL_OK"
