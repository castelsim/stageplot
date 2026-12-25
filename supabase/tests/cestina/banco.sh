#!/bin/sh
# Banco SQL di Q7 `cestina_progetto` (25/12/2026): Postgres 16 usa-e-getta con le migrazioni VERE 0011 (trigger di updated_at) e 0143, e le prove di tests.sql
# (origine non falsificabile, 24 ore, mai toccato dall'editor, titolare, chiave revocata, Cestino e non cancellazione, guardia consulenza, quote, cancello OAuth).
# Uso: sh supabase/tests/cestina/banco.sh [file.sql]      (serve Docker)
set -e
cd "$(dirname "$0")"
M="${M:-$(cd ../../migrations && pwd)}"
N="cestina-pg-$$"
docker run -d --rm --name "$N" -e POSTGRES_PASSWORD=x postgres:16 >/dev/null
trap 'docker rm -f -v "$N" >/dev/null 2>&1' EXIT
i=0; until docker exec "$N" pg_isready -U postgres >/dev/null 2>&1; do i=$((i+1)); [ $i -gt 60 ] && { echo "Postgres non parte"; exit 1; }; sleep 1; done; sleep 2
P() { docker exec -i "$N" psql -U postgres -v ON_ERROR_STOP=1 -q "$@"; }
P < setup.sql
P < ../scheda/apri.sql
echo "create or replace function sicurezza.oauth_ammessi() returns text[] language sql immutable as \$f\$ select array['POST /rpc/mcp_utente_abilitato']::text[] \$f\$;" | P
P < "$M/0011_projects_touch_updated_at.sql"
P < "$M/0143_mcp_cestina_progetto.sql"
P < "$M/0143_mcp_cestina_progetto.sql"      # idempotente: la seconda volta non cambia nulla
P < "${1:-tests.sql}"
# la CORSA (FOR UPDATE): un salvataggio dell'editor ancora aperto e, nello stesso momento, il Cestino dell'MCP. Il Cestino deve ASPETTARE il salvataggio e poi vederlo (rifiuto).
if [ -z "$1" ]; then
  ID=$(P -t -A -c "select public.mcp_crea_per('00000000-0000-0000-0000-00000000000a', 'Bozza corsa', '{\"_doc\":1,\"_v\":5,\"variants\":[{\"id\":\"V1\",\"state\":{}}]}'::jsonb) ->> 'id'" | head -1)
  K="spk_$(printf 'aa11%.0s' $(seq 16))"
  ( P -c "begin; update public.stageplot_projects set title = 'Salvato in corsa' where id = '$ID'; select pg_sleep(3); commit;" >/dev/null ) &
  sleep 1
  R=$(P -t -A -c "select public.mcp_cestina_progetto('$K', '$ID') ->> 'errore'" | head -1)
  wait
  [ "$R" = "modificato_nell_editor" ] || { echo "CORSA: atteso modificato_nell_editor, ottenuto '$R'"; exit 1; }
  [ "$(P -t -A -c "select deleted_at is null from public.stageplot_projects where id = '$ID'" | head -1)" = "t" ] || { echo "CORSA: il progetto è stato cestinato"; exit 1; }
  echo "CORSA_OK"
fi
echo "CESTINA_SQL_OK"
