#!/bin/sh
# Banco SQL della 0152 (palco_consegne_mie): Postgres 16 usa-e-getta con le stesse migrazioni vere del banco palco_porta fino alla 0149, più la 0152 (due volte).
# Uso: sh supabase/tests/palco_consegne/banco.sh          (serve Docker; M=<cartella migrazioni> per le mutazioni; SOLO=prove salta il ritorno indietro)
set -e
cd "$(dirname "$0")/../palco_porta"   # stessi file di preparazione del banco della porta
M="${M:-$(cd ../../migrations && pwd)}"
W="$(mktemp -d)"
N=""
trap '[ -n "$N" ] && docker rm -f -v "$N" >/dev/null 2>&1; rm -rf "$W"' EXIT
P() { docker exec -i "$N" psql -U postgres -v ON_ERROR_STOP=1 -q "$@"; }

SIC6="$(ls "$M"/[0-9]*_mcp_sic6_condivisione.sql | head -1)"
awk '/^create or replace function public\.mcp_utente_link_vivo/{exit} {print}' "$SIC6" > "$W/sic6.sql"
MIG="$(ls "$M"/[0-9]*_palco_storico.sql | head -1)"
awk '/^-- ═+ 7\. /{skip=1} /^-- ═+ 8\. /{skip=0} !skip{print}' "$MIG" > "$W/0127.sql"
awk '/^create or replace function public\.palco_cronologia_per\(/{p=1} p{print} p && /^\$\$;|^end \$\$;/{exit}' "$MIG" > "$W/cron_prima.sql"
E2A="$(ls "$M"/[0-9]*_mcp_e2a_porta_palco.sql | head -1)"
awk '/^-- ═+ 10\. /{exit} {print}' "$E2A" > "$W/e2a.sql"
PORTA="$(ls "$M"/[0-9]*_mcp_porta_modifica.sql | head -1)"

base() {   # un database nuovo con tutto ciò che c'è prima della 0152
  [ -n "$N" ] && docker rm -f -v "$N" >/dev/null 2>&1
  N="consegne-pg-$$-$1"
  docker run -d --rm --name "$N" -e POSTGRES_PASSWORD=x postgres:16 >/dev/null
  i=0; until docker exec "$N" pg_isready -U postgres >/dev/null 2>&1; do i=$((i+1)); [ $i -gt 60 ] && { echo "Postgres non parte"; exit 1; }; sleep 1; done; sleep 2
  P < ../scheda/setup.sql
  P < ../palco/setup.sql
  P < ../scheda/apri.sql
  echo "create or replace function sicurezza.oauth_ammessi() returns text[] language sql immutable as \$f\$ select array['POST /rpc/mcp_utente_abilitato']::text[] \$f\$;" | P
  P < "$M/0011_projects_touch_updated_at.sql"
  P < "$M/0032_projects_lock_content_guard.sql"
  sed '/^-- la pulizia degli account «solo biglietteria»/,$d' "$M/0116_scheda_evento.sql" | P
  P < "$M/0120_mcp_leggi_doppia.sql"
  P < "$W/sic6.sql"
  P < "$W/0127.sql"
  P < "$W/e2a.sql"
  # come in produzione: `venue_image` è testo (0013); la tabella dei link vivi (0115) solo con ciò che la 0152 legge
  echo "alter table public.stageplot_projects alter column venue_image type text using venue_image::text; create table public.mcp_link_vivi (project_id uuid not null, scena text, revocato_il timestamptz);" | P
}
CONS="$(ls "$M"/[0-9]*_palco_consegne_mie.sql | head -1)"
tutto() { base "$1"; P < "$PORTA"; P < "$CONS"; P < "$CONS"; }

tutto 1
P < ../palco_consegne/tests.sql
echo "CONSEGNE_OK"
[ "${SOLO:-}" = "prove" ] && exit 0
tutto 2
P < ../palco_consegne/ritorno_indietro.sql
P < ../palco_consegne/ritorno_indietro.sql
P < ../palco_consegne/dopo_ritorno.sql
P < "$CONS"   # e si può riapplicare
echo "RITORNO_INDIETRO_CONSEGNE_OK"
