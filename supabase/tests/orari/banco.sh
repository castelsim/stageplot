#!/bin/sh
# Banco SQL dello spazio `orari` (0157): Postgres 16 usa-e-getta con le migrazioni VERE della scheda e degli spazi, la 0157 applicata DUE volte,
# tests.sql e il ritorno indietro completo. Uso: sh supabase/tests/orari/banco.sh   (serve Docker; senza Docker: locale.mjs)
set -e
cd "$(dirname "$0")"
M="$(cd ../../migrations && pwd)"
N="orari-pg-$$"
docker run -d --rm --name "$N" -e POSTGRES_PASSWORD=x postgres:16 >/dev/null
trap 'docker rm -f -v "$N" >/dev/null 2>&1' EXIT
i=0; until docker exec "$N" pg_isready -U postgres >/dev/null 2>&1; do i=$((i+1)); [ $i -gt 60 ] && { echo "Postgres non parte"; exit 1; }; sleep 1; done; sleep 2
P() { docker exec -i "$N" psql -U postgres -v ON_ERROR_STOP=1 -q "$@"; }
P < ../spazi/setup.sql
P < ../spazi/apri.sql
echo "create or replace function sicurezza.oauth_ammessi() returns text[] language sql immutable as \$f\$ select array['POST /rpc/mcp_utente_abilitato']::text[] \$f\$;" | P
sed '/^-- la pulizia degli account «solo biglietteria»/,$d' "$M/0116_scheda_evento.sql" | P
for f in 0117_scheda_organico 0118_scheda_cerca_radice 0119_mcp_elenco_eventi 0120_mcp_leggi_doppia 0121_mcp_prossimi_eventi 0122_scheda_pannello_app; do P < "$M/$f.sql"; done
sed '/^-- ═══* 12\. pulizia degli account/,$d' "$M/0125_spazi_dedicati.sql" | P
sed -n '/^alter function public.sch_ripristina_per(/,/^commit;/p' "$M/0133_sic11_spazio_ovunque.sql" | sed '/^commit;/d' | P   # la guardia del ripristino
for f in 0134_spazi_lettura_senza_scrivere 0138_sic14_scheda_telefoni 0155_scheda_link_maps; do P < "$M/$f.sql"; done
PORTE="select md5(string_agg(p.proname || pg_get_functiondef(p.oid) || coalesce(p.proacl::text, ''), '' order by p.oid::regprocedure::text)) from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public'"
PRIMA="$(P -t -A -c "$PORTE")"
P < "$M/0157_spazio_orari.sql"; P < "$M/0157_spazio_orari.sql"
SOLO="$(P -t -A -c "$PORTE")"
P < "$M/0162_orari_chiesto.sql"; P < "$M/0162_orari_chiesto.sql"; P < ritorno_0162.sql
[ "$(P -t -A -c "$PORTE")" = "$SOLO" ] || { echo "il ritorno della 0162 non riporta la 0157"; exit 1; }
P < "$M/0162_orari_chiesto.sql"
P < tests.sql
P < ritorno_indietro.sql
[ "$(P -t -A -c "$PORTE")" = "$PRIMA" ] || { echo "il ritorno indietro non riporta le funzioni e i permessi di prima"; exit 1; }
# dopo l'uso si può rimettere e ritogliere: con i dati già scritti dalle prove
P < "$M/0157_spazio_orari.sql"; P < "$M/0162_orari_chiesto.sql"; P < ritorno_indietro.sql
[ "$(P -t -A -c "$PORTE")" = "$PRIMA" ] || { echo "rimessa e ritolta: funzioni o permessi diversi"; exit 1; }
echo "ORARI_SQL_OK"
