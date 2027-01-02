#!/bin/sh
# Banco delle proposte dei collaboratori (0167): Postgres 16 usa-e-getta con le migrazioni VERE di scheda, spazi, orari a righe e condivisione, la 0167 due volte,
# le prove SQL (chi può chiamare che cosa, che cosa si chiude da sé) e poi la porta VERA (`proposte-porta.ts`) sopra lo stesso database.
# Uso: sh supabase/tests/proposte/banco.sh   (serve Docker e Deno)   ·   M=<cartella migrazioni> per provare una copia mutata   ·   SOLO_SQL=1 salta la porta
set -e
cd "$(dirname "$0")"
M="${M:-$(cd ../../migrations && pwd)}"
export N="proposte-pg-$$"
docker run -d --rm --name "$N" -e POSTGRES_PASSWORD=x "${PG_IMG:-postgres:16}" >/dev/null
trap 'docker rm -f -v "$N" >/dev/null 2>&1' EXIT
i=0; until docker exec "$N" pg_isready -U postgres >/dev/null 2>&1; do i=$((i+1)); [ $i -gt 60 ] && { echo "Postgres non parte"; exit 1; }; sleep 1; done; sleep 2
P() { docker exec -i -e PGOPTIONS="-c client_min_messages=warning" "$N" psql -U postgres -v ON_ERROR_STOP=1 -q "$@"; }
P < ../spazi/setup.sql
P < ../condivisi/setup.sql          # indirizzi degli account e i permessi che Supabase dà DI SERIE (così le revoche si provano davvero)
echo "grant all on all tables in schema public to service_role;" | P
P < ../spazi/apri.sql
echo "create or replace function sicurezza.oauth_ammessi() returns text[] language sql immutable as \$f\$ select array['POST /rpc/mcp_utente_abilitato']::text[] \$f\$;" | P
P < "$M/0011_projects_touch_updated_at.sql"
sed '/^-- la pulizia degli account «solo biglietteria»/,$d' "$M/0116_scheda_evento.sql" | P
for f in 0117_scheda_organico 0118_scheda_cerca_radice 0119_mcp_elenco_eventi 0120_mcp_leggi_doppia 0121_mcp_prossimi_eventi 0122_scheda_pannello_app; do P < "$M/$f.sql"; done
sed '/^-- ═══* 12\. pulizia degli account/,$d' "$M/0125_spazi_dedicati.sql" | P
sed -n '/^alter function public.sch_ripristina_per(/,/^commit;/p' "$M/0133_sic11_spazio_ovunque.sql" | sed '/^commit;/d' | P
for f in 0134_spazi_lettura_senza_scrivere 0138_sic14_scheda_telefoni 0155_scheda_link_maps 0157_spazio_orari 0162_orari_chiesto; do P < "$M/$f.sql"; done
# le due maschere dei telefoni, da migrazioni più avanti: `cnd_dati` le usa
fun() { awk -v n="$2" 'index($0, "create or replace function public." n "(")==1{f=1} f{print} f&&/^(end )?\$\$;/{exit}' "$M"/*_"$1".sql; }
fun scheda_telefoni_scritture sch_maschera | P
fun titolo_oscurato sch_maschera_titolo | P
F="$M/0161_condivisi.sql"
grep -o "from public\.[a-z_]* where [a-z_]* = p_uid" "$F" | awk '{print $2" "$4}' | grep -v "public.stageplot_condivisi" | while read -r tab col; do
  echo "create table if not exists $tab ($col uuid); alter table $tab add column if not exists $col uuid;"
done | P
echo "alter table public.stageplot_projects add column if not exists is_locked boolean, add column if not exists created_at timestamptz default now();" | P
P < "$F"; P < "$M/0163_condivisi_anteprima.sql"
echo "create table if not exists public.bgl_pubblico (user_id uuid);" | P
P < "$(ls "$M"/*_condivisi_inviti.sql)"   # la mail d'invito: la 0168 ne ridefinisce una funzione
G=$(ls "$M"/*_proposte.sql); [ "$(echo "$G" | wc -l | tr -d " ")" = 1 ] || { echo "migrazione proposte non unica"; exit 1; }
P < "$G"; P < "$G"      # due volte = idempotente
# un altro banco montato su questo: SOPRA=<script> (es. supabase/tests/invito-link/banco.sh), che ha P, M e la cartella di qui
if [ -n "${SOPRA:-}" ]; then . "$SOPRA"; exit 0; fi
# un lotto sopra le proposte: DOPO=<migrazione> PIU=<cartella con tests.sql e prova.ts> (es. supabase/tests/pasti/banco.sh)
for x in ${DOPO:-}; do P < "$M/$x.sql"; P < "$M/$x.sql"; done
P < tests.sql
[ -n "${SOLO_SQL:-}${SENZA_BASE:-}" ] || deno test --no-lock --allow-read="$(cd ../../.. && pwd)" --allow-run=docker --allow-env=N ${AL_PRIMO_ROSSO:+--fail-fast} prova.ts
if [ -n "${PIU:-}" ]; then
  P < "$PIU/tests.sql"
  [ -n "${SOLO_SQL:-}" ] || [ ! -f "$PIU/prova.ts" ] || deno test --no-lock --allow-read="$(cd ../../.. && pwd)" --allow-run=docker --allow-env=N ${AL_PRIMO_ROSSO:+--fail-fast} "$PIU/prova.ts"
  # il ritorno che chiede di rilanciare prima le migrazioni di sotto: dopo, tutto dev'essere com'era
  if [ -n "${RILANCIA:-}" ]; then for x in $RILANCIA; do P < "$M/$x.sql"; done; P < "$PIU/rilancio.sql"; fi
  for x in $DOPO; do sed -n 's/^--   RITORNO: \(.*;\)$/\1/p' "$M/$x.sql" | P; done
  if [ -f "$PIU/dopo.sql" ]; then P < "$PIU/dopo.sql"; fi
fi
# RITORNO INDIETRO, com'è scritto in testa alla migrazione
sed -n 's/^--   RITORNO: \(.*;\)$/\1/p' "$G" | P
echo "do \$t\$ begin assert (select count(*) from pg_proc where pronamespace = 'public'::regnamespace and proname ~ '^(prp_|account_cancella_(passo|scarico)_(proposte|pasti))') = 0, 'ritorno: restano funzioni';
  assert to_regclass('public.stageplot_proposte') is null, 'ritorno: resta la tabella'; end \$t\$;" | P
echo "PROPOSTE_SQL_OK"
