#!/bin/sh
# Banco SQL della condivisione con i collaboratori (lotto 1a, 0161): Postgres 16 usa-e-getta con le migrazioni VERE che servono, la 0161 due volte, le prove, le corse, il ritorno indietro.
# Uso: sh supabase/tests/condivisi/banco.sh      (serve Docker)   ·   M=<cartella migrazioni> per provare una copia mutata   ·   SVELTO=1 salta le corse
set -e
cd "$(dirname "$0")"
M="${M:-$(cd ../../migrations && pwd)}"
FX="$(cd ../../../test/fixtures/condivisi && pwd)"
N="condivisi-pg-$$"
docker run -d --rm --name "$N" -e POSTGRES_PASSWORD=x postgres:16 >/dev/null
trap 'docker rm -f -v "$N" >/dev/null 2>&1' EXIT
i=0; until docker exec "$N" pg_isready -U postgres >/dev/null 2>&1; do i=$((i+1)); [ $i -gt 60 ] && { echo "Postgres non parte"; exit 1; }; sleep 1; done; sleep 2
P() { docker exec -i -e PGOPTIONS="-c client_min_messages=warning" "$N" psql -U postgres -v ON_ERROR_STOP=1 -q "$@"; }
P < ../spazi/setup.sql
P < setup.sql
P < ../spazi/apri.sql
echo "create or replace function sicurezza.oauth_ammessi() returns text[] language sql immutable as \$f\$ select array['POST /rpc/mcp_utente_abilitato']::text[] \$f\$;" | P
P < "$M/0011_projects_touch_updated_at.sql"
sed '/^-- la pulizia degli account «solo biglietteria»/,$d' "$M/0116_scheda_evento.sql" | P
for f in 0117_scheda_organico 0118_scheda_cerca_radice 0119_mcp_elenco_eventi 0120_mcp_leggi_doppia 0121_mcp_prossimi_eventi 0122_scheda_pannello_app; do P < "$M/$f.sql"; done
sed '/^-- ═══* 12\. pulizia degli account/,$d' "$M"/*_spazi_dedicati.sql | P      # lo spazio della scaletta: le note da togliere stanno lì
# dalle migrazioni dopo servono solo le due maschere dei telefoni
fun() { awk -v n="$2" 'index($0, "create or replace function public." n "(")==1{f=1} f{print} f&&/^(end )?\$\$;/{exit}' "$M"/*_"$1".sql; }
fun scheda_telefoni_scritture sch_maschera | P
fun titolo_oscurato sch_maschera_titolo | P
# le letture del connettore nella loro ULTIMA versione: si prova che un collaboratore accettato non ci passa
ultima() { f=$(grep -l "^create or replace function public\.$1(" "$M"/*.sql | sort | tail -1); awk -v n="$1" 'index($0, "create or replace function public." n "(")==1{f=1} f{print} f&&/^(end )?\$\$;/{exit}' "$f"; }
echo "alter table public.stageplot_projects add column if not exists is_locked boolean, add column if not exists created_at timestamptz default now();" | P
for f in palco_campi_documento palco_impronta_scena palco_rev el_parole el_titolo_ha pe_filtra sch_cerca_corpo mcp_leggi_per mcp_elenco_per pe_eventi_per sch_cerca_per sch_cronologia_per sch_leggi_per sp_leggi_per; do ultima $f | P; done
F=$(ls "$M"/*_condivisi.sql); [ "$(echo "$F" | wc -l | tr -d " ")" = 1 ] || { echo "migrazione condivisi non unica"; exit 1; }
# le tabelle nominate dalle pulizie condivise e che qui non servono: gusci vuoti con la sola colonna letta
grep -o "from public\.[a-z_]* where [a-z_]* = p_uid" "$F" | awk '{print $2" "$4}' | grep -v "public.stageplot_condivisi" | while read -r tab col; do
  echo "create table if not exists $tab ($col uuid); alter table $tab add column if not exists $col uuid;"
done | P
P < "$F"
P < "$F"      # due volte = idempotente
{ echo "create table fix_versioni (j jsonb); insert into fix_versioni values (\$fx\$"; cat "$FX/versioni.json"; echo "\$fx\$);"; } | P
P < tests.sql
if [ -z "${SVELTO:-}" ]; then
  # CORSE: la prima sessione fa il suo passo e resta aperta 2 secondi; la seconda parte nel mezzo
  P < corse_prima.sql
  for c in togli_accetta accetta_accetta ventunesimo due_indirizzi; do
    P -v c="$c" < corse_a.sql & A=$!
    sleep 0.7
    P -v c="$c" < corse_b.sql
    wait $A
  done
  P < corse_dopo.sql
fi
# RITORNO INDIETRO come scritto in testa alla migrazione: le due funzioni della 0151, poi tabelle e funzioni
awk '/^create or replace function public\.(bgl_account_solo_biglietteria|stageplot_purge_expired)/{f=1} f{print} f&&/^(\$\$|\$function\$);/{f=0}' "$M"/0151_*.sql | P
sed -n '/^--   drop table public.stageplot_condivisi_eventi/,/^--   delete from public.mcp_impostazioni/s/^--//p' "$F" | P
P <<'SQL'
do $t$ begin
  assert (select count(*) from pg_proc where pronamespace = 'public'::regnamespace and proname like 'cnd\_%') = 0, 'ritorno: restano funzioni';
  assert (select count(*) from pg_class where relname like 'stageplot\_condivisi%') = 0, 'ritorno: restano tabelle';
  assert not exists (select 1 from public.mcp_impostazioni where chiave = 'condivisi'), 'ritorno: resta la chiave';
  assert not public.bgl_account_solo_biglietteria('00000000-0000-0000-0000-00000000000a'), 'ritorno: la funzione della 0151 gira';
end $t$;
SQL
echo "CONDIVISI_SQL_OK"
