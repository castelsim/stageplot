#!/bin/sh
# Banco SQL dei posti del ruolo (O-3, 25/12/2026): Postgres 16 usa-e-getta, la funzione VERA della 0044 (corpo estratto dal file)
# poi la 0144, poi le prove di tests.sql. Uso: sh supabase/tests/orc_posti/banco.sh [setup-tests-alternativo.sql]   (serve Docker)
# PRIMA=1 → si provano le prove sul corpo VECCHIO (0044), senza la 0144: devono andare ROSSE (mutazione di base).
set -e
cd "$(dirname "$0")"
M="${M:-$(cd ../../migrations && pwd)}"
N="orcposti-pg-$$"
docker run -d --rm --name "$N" -e POSTGRES_PASSWORD=x postgres:16 >/dev/null
trap 'docker rm -f -v "$N" >/dev/null 2>&1; rm -f "$(pwd)/.0044.sql" "$(pwd)/.storia.sql"' EXIT
i=0; until docker exec "$N" pg_isready -U postgres >/dev/null 2>&1; do i=$((i+1)); [ $i -gt 60 ] && { echo "Postgres non parte"; exit 1; }; sleep 1; done; sleep 2
P() { docker exec -i "$N" psql -U postgres -v ON_ERROR_STOP=1 -q "$@"; }
P < setup.sql
# storia dei posti VERA (0044: tabella, guardia, trigger; poi la guardia della 0088), assegna e libera VERI (0044 assegna; 0099 libera)
M99="$M/0099_ruoli_e_identita.sql"; M88="$(ls "$M"/0088_*.sql | head -1)"
awk '/^create table if not exists public.orc_slot_events/{f=1} f{print} f&&/execute function public.orc_slot_events_guard\(\);/{exit}' "$M/0044_orc_productions.sql" | sed 's/references public.orc_productions(id)/references public.orc_productions(id)/' > .storia.sql
awk '/^create or replace function public.orc_slot_events_guard/{f=1} f{print} f&&/^end \$\$;/{exit}' "$M88" >> .storia.sql
awk '/^create or replace function public.orc_assign_slot/{f=1} f{print} f&&/^end \$\$;/{exit}' "$M/0044_orc_productions.sql" >> .storia.sql
awk '/^CREATE OR REPLACE FUNCTION public.orc_release_slot/{f=1} f{print} f&&/^end \$function\$;/{exit}' "$M99" >> .storia.sql
[ "$(grep -c "orc_release_slot\|orc_assign_slot\|orc_slot_events_guard" .storia.sql)" -ge 5 ] || { echo "funzioni vere non trovate"; exit 1; }
P < .storia.sql
# funzione e trigger come nella 0044 (dalla riga «create or replace function public.orc_roles_sync_slots» al «for each row» del trigger)
awk '/^create or replace function public.orc_roles_sync_slots/{f=1} f{print} f&&/execute function public.orc_roles_sync_slots\(\);/{exit}' "$M/0044_orc_productions.sql" > .0044.sql
[ -s .0044.sql ] || { echo "corpo 0044 non trovato"; exit 1; }
P < .0044.sql
if [ -z "$PRIMA" ]; then P < "$(ls "$M"/[0-9]*_orc_posti_numeri_stabili.sql | head -1)"; fi
P -t < "${1:-tests.sql}" | grep -q ORC_POSTI_OK && echo "orc_posti: TUTTO VERDE"
