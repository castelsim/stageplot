#!/bin/sh
# Banco di `app-scrivi`: Postgres 16 usa-e-getta con le migrazioni VERE della scheda, degli spazi e degli orari a righe (le stesse del banco `orari`) e la lettura
# delle app (0164). Sopra gira la porta VERA (`app-scrittura-porta.ts`) con `psql` al posto della rete: si controlla che il testo cambi solo dove deve e che
# «Annulla» lo rimetta identico. Uso: sh supabase/tests/app-scrittura/banco.sh   (serve Docker e Deno)
set -e
cd "$(dirname "$0")"
M="$(cd ../../migrations && pwd)"
export N="app-scrittura-pg-$$"
docker run -d --rm --name "$N" -e POSTGRES_PASSWORD=x postgres:16 >/dev/null
trap 'docker rm -f -v "$N" >/dev/null 2>&1' EXIT
i=0; until docker exec "$N" pg_isready -U postgres >/dev/null 2>&1; do i=$((i+1)); [ $i -gt 60 ] && { echo "Postgres non parte"; exit 1; }; sleep 1; done; sleep 2
P() { docker exec -i -e PGOPTIONS="-c client_min_messages=warning" "$N" psql -U postgres -v ON_ERROR_STOP=1 -q "$@"; }
P < ../spazi/setup.sql
# i permessi che Supabase dà DI SERIE: senza, le prove direbbero «vietato» per il motivo sbagliato
P <<'SQL'
grant usage on schema public, auth to anon, authenticated, service_role;
grant execute on all functions in schema auth to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
grant all on all tables in schema public to service_role;
SQL
P < ../spazi/apri.sql
echo "create or replace function sicurezza.oauth_ammessi() returns text[] language sql immutable as \$f\$ select array['POST /rpc/mcp_utente_abilitato']::text[] \$f\$;" | P
sed '/^-- la pulizia degli account «solo biglietteria»/,$d' "$M/0116_scheda_evento.sql" | P
for f in 0117_scheda_organico 0118_scheda_cerca_radice 0119_mcp_elenco_eventi 0120_mcp_leggi_doppia 0121_mcp_prossimi_eventi 0122_scheda_pannello_app; do P < "$M/$f.sql"; done
sed '/^-- ═══* 12\. pulizia degli account/,$d' "$M/0125_spazi_dedicati.sql" | P
sed -n '/^alter function public.sch_ripristina_per(/,/^commit;/p' "$M/0133_sic11_spazio_ovunque.sql" | sed '/^commit;/d' | P
for f in 0134_spazi_lettura_senza_scrivere 0138_sic14_scheda_telefoni 0155_scheda_link_maps 0157_spazio_orari 0162_orari_chiesto; do P < "$M/$f.sql"; done
# la lettura delle app: la 0164 con ciò che richiama; della condivisione qui bastano due risposte fisse
ultima() { f=$(grep -l "^create or replace function public\.$1(" "$M"/*.sql | sort | tail -1); awk -v n="$1" 'index($0, "create or replace function public." n "(")==1{f=1} f{print} f&&/^(end )?\$\$;/{exit}' "$f"; }
P <<'SQL'
create table if not exists public.stageplot_condivisi (id uuid, project_id uuid, user_id uuid, email text, livello text, parti text[], stato text, scade_il timestamptz, creato_il timestamptz);
create or replace function public.cnd_attivo_per(p uuid) returns boolean language sql stable as $$ select false $$;
create or replace function public.cnd_titolare(p uuid) returns jsonb language sql stable as $$ select jsonb_build_object('nome', 'Marta Prova') $$;
SQL
for f in ev_stato_attivo ev_evento ev_in_finestra sch_seed; do ultima $f | P; done
P < "$M/0164_app_lettura.sql"
deno test --no-lock --allow-read="$(cd ../../.. && pwd)" --allow-run=docker --allow-env=N prova.ts
echo "APP_SCRITTURA_SQL_OK"
