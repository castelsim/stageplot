#!/bin/sh
# Banco SQL di «Chi ha quale versione» (lotto 7b, 0151): Postgres 16 usa-e-getta con le migrazioni VERE (scheda 0116-0122, spazi 0125 per il riconoscitore dei contatti) + la 0151.
# Uso: sh supabase/tests/invii/banco.sh      (serve Docker)   ·   M=<cartella migrazioni> per provare una copia mutata
set -e
cd "$(dirname "$0")"
M="${M:-$(cd ../../migrations && pwd)}"
N="invii-pg-$$"
docker run -d --rm --name "$N" -e POSTGRES_PASSWORD=x postgres:16 >/dev/null
trap 'docker rm -f -v "$N" >/dev/null 2>&1' EXIT
i=0; until docker exec "$N" pg_isready -U postgres >/dev/null 2>&1; do i=$((i+1)); [ $i -gt 60 ] && { echo "Postgres non parte"; exit 1; }; sleep 1; done; sleep 2
P() { docker exec -i "$N" psql -U postgres -v ON_ERROR_STOP=1 -q "$@"; }
P < ../spazi/setup.sql
P < ../spazi/apri.sql
echo "create or replace function sicurezza.oauth_ammessi() returns text[] language sql immutable as \$f\$ select array['POST /rpc/mcp_utente_abilitato']::text[] \$f\$;" | P
sed '/^-- la pulizia degli account «solo biglietteria»/,$d' "$M/0116_scheda_evento.sql" | P
for f in 0117_scheda_organico 0118_scheda_cerca_radice 0119_mcp_elenco_eventi 0120_mcp_leggi_doppia 0121_mcp_prossimi_eventi 0122_scheda_pannello_app; do
  P < "$M/$f.sql"
done
sed '/^-- ═══* 12\. pulizia degli account/,$d' $M/*_spazi_dedicati.sql | P
# la pulizia degli account di biglietteria (sezione 4) nomina molte tabelle che qui non servono: si creano gusci vuoti con la sola colonna che legge
F=$(ls "$M"/*_invii.sql); [ "$(echo "$F" | wc -l | tr -d " ")" = 1 ] || { echo "migrazione invii non unica"; exit 1; }
grep -o "from public\.[a-z_]* where [a-z_]* = p_uid" "$F" | awk '{print $2" "$4}' | grep -v "public.stageplot_impronte\|public.stageplot_invii" | while read -r tab col; do
  echo "create table if not exists $tab ($col uuid); alter table $tab add column if not exists $col uuid;"
done | P
P < "$F"
cat "$M"/*_invii_fogli.sql | P   # lotto 7d, sopra la 7b
cat "$M"/*_invii_scaletta.sql | P   # la scaletta, sopra i fogli
P < "${1:-tests.sql}"
# ritorno indietro completo, come è scritto in testa alla migrazione: funzioni della 0146 rimesse, poi i drop; alla fine non resta niente
awk '/^create or replace function public\.(bgl_account_solo_biglietteria|stageplot_purge_expired)/{f=1} f{print} f&&/^(\$\$|\$function\$);/{f=0}' "$M"/0146_*.sql | P
sed -n '/^--   drop function/,/^--   alter table public.stageplot_invii /s/^--//p' "$M"/*_invii_scaletta.sql | P
sed -n '/^--   drop function/,/^--   delete/s/^--//p' "$M"/*_invii_fogli.sql | P
sed -n '/^--   drop function/,/^--   drop table/s/^--//p' "$F" | P
P <<'SQL'
do $t$ begin
  assert (select count(*) from pg_proc where pronamespace = 'public'::regnamespace and proname like 'invii%') = 0, 'ritorno: restano funzioni';
  assert to_regclass('public.stageplot_invii') is null and to_regclass('public.stageplot_impronte') is null, 'ritorno: restano tabelle';
  assert not exists (select 1 from public.mcp_impostazioni where chiave in ('invii', 'invii_fogli', 'invii_scaletta')), 'ritorno: resta la chiave';
  assert not public.bgl_account_solo_biglietteria('00000000-0000-0000-0000-00000000000a'), 'la funzione della 0146 gira';
end $t$;
SQL
echo "INVII_SQL_OK"
