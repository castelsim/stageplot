#!/bin/sh
# Banco SQL della 0160 (titolo del progetto nelle letture dell'assistente): Postgres 16 usa-e-getta con le migrazioni VERE che definiscono le sette funzioni, poi il ritorno indietro.
# Uso: sh supabase/tests/titoli/banco.sh   ·   M=<cartella migrazioni> per provare una copia mutata   (serve Docker)
set -e
cd "$(dirname "$0")"
M="${M:-$(cd ../../migrations && pwd)}"
N="titoli-pg-$$"
docker run -d --rm --name "$N" -e POSTGRES_PASSWORD=x postgres:16 >/dev/null
trap 'docker rm -f -v "$N" >/dev/null 2>&1' EXIT
i=0; until docker exec "$N" pg_isready -U postgres >/dev/null 2>&1; do i=$((i+1)); [ $i -gt 60 ] && { echo "Postgres non parte"; exit 1; }; sleep 1; done; sleep 2
P() { docker exec -i "$N" psql -U postgres -v ON_ERROR_STOP=1 -q "$@"; }
P < ../spazi/setup.sql
P < setup.sql
P < ../spazi/apri.sql
echo "create or replace function sicurezza.oauth_ammessi() returns text[] language sql immutable as \$f\$ select array['POST /rpc/mcp_utente_abilitato']::text[] \$f\$;" | P
P < "$M/0011_projects_touch_updated_at.sql"
sed '/^-- la pulizia degli account «solo biglietteria»/,$d' "$M/0116_scheda_evento.sql" | P
for f in 0117_scheda_organico 0118_scheda_cerca_radice 0119_mcp_elenco_eventi 0120_mcp_leggi_doppia 0121_mcp_prossimi_eventi 0122_scheda_pannello_app; do P < "$M/$f.sql"; done
sed '/^-- ═* 12\. pulizia degli account/,$d' "$M"/*_spazi_dedicati.sql | P
awk '/^-- ═+ 7\. /{skip=1} /^-- ═+ 8\. /{skip=0} !skip{print}' "$M"/*_palco_storico.sql | P
for f in mcp_controlla_evento spazi_lettura_senza_scrivere mcp_ricerche_filtri sic14_scheda_telefoni mcp_c10_collaudo mcp_cestina_progetto mcp_leggi_parti mcp_eventi_366 scheda_link_maps mcp_elenco_parole scheda_telefoni_scritture; do
  cat "$M"/*_"$f".sql | P
done
cat "$M"/*_titolo_oscurato.sql | P
cat "$M"/*_titolo_oscurato.sql | P      # due volte = idempotente
P < tests.sql
# ritorno indietro come scritto in testa alla 0160: le sette funzioni di prima, poi via la maschera dei titoli
giu() { awk -v n="$2" 'index($0, "create or replace function public." n "(")==1{f=1} f{print} f&&/^(end )?\$\$;/{exit}' "$M"/*_"$1".sql | P; }
giu mcp_elenco_eventi mcp_elenco_voce; giu mcp_leggi_parti mcp_leggi_per; giu spazi_dedicati sch_leggi_per; giu mcp_c10_collaudo sch_cerca_corpo; giu mcp_cestina_progetto mcp_cestina_per; giu mcp_eventi_366 pe_eventi_per; giu mcp_controlla_evento ce_dati_per
echo "drop function public.sch_maschera_titolo(text);
do \$\$ declare a uuid := '00000000-0000-0000-0000-00000000000a'; begin
  assert strpos(public.mcp_elenco_per(a)::text, 'Ada 345 1234567') > 0 and strpos(public.mcp_leggi_per(a, '10000000-0000-0000-0000-000000000001')::text, 'Ada 345 1234567') > 0, 'ritorno: come prima';
  assert (public.pe_eventi_per(a, '2027-01-01', '2027-01-31', null, null, false) ->> 'ok')::boolean and (public.ce_dati_per(a, '2027-01-01', '2027-01-31', null) ->> 'ok')::boolean, 'ritorno: eventi';
  assert (public.sch_leggi_per(a, '10000000-0000-0000-0000-000000000001', 'note', false) ->> 'ok')::boolean and public.sch_cerca_corpo(a, array['zibaldone'], '{}', 10) is not null, 'ritorno: scheda';
  assert public.sch_leggi_per(a, '10000000-0000-0000-0000-000000000001', 'note', false) ->> 'progetto' like '%345 1234567' and strpos(public.sch_cerca_corpo(a, array['zibaldone'], '{}', 10)::text, 'Ada 345 1234567') > 0, 'ritorno: titolo della scheda';
  assert public.mcp_cestina_per(a, (public.mcp_crea_per(a, 'Bozza Ada 345 1234567', '{\"_doc\":1,\"_v\":5,\"variants\":[{\"id\":\"V1\",\"state\":{}}]}'::jsonb) ->> 'id')::uuid) ->> 'titolo' = 'Bozza Ada 345 1234567', 'ritorno: Cestino';
end \$\$;" | P
echo "TITOLI_SQL_OK"
