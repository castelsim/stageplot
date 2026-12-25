#!/bin/sh
# Banco SQL della cronologia del palco (E1, 25/12/2026): Postgres 16 usa-e-getta con le migrazioni VERE 0011, 0032, 0116 (fino a mcp_uid_app), 0120 e 0127
# (senza la sola pulizia degli account «solo biglietteria», che vuole 40 tabelle: la guarda il test rls-bgl-google in CI) e le prove di tests.sql.
# Uso: sh supabase/tests/palco/banco.sh [file.sql]      (serve Docker)
set -e
cd "$(dirname "$0")"
M="${M:-$(cd ../../migrations && pwd)}"
N="palco-pg-$$"
docker run -d --rm --name "$N" -e POSTGRES_PASSWORD=x postgres:16 >/dev/null
trap 'docker rm -f -v "$N" >/dev/null 2>&1' EXIT
i=0; until docker exec "$N" pg_isready -U postgres >/dev/null 2>&1; do i=$((i+1)); [ $i -gt 60 ] && { echo "Postgres non parte"; exit 1; }; sleep 1; done; sleep 2
P() { docker exec -i "$N" psql -U postgres -v ON_ERROR_STOP=1 -q "$@"; }
P < ../scheda/setup.sql
P < setup.sql
P < ../scheda/apri.sql
echo "create or replace function sicurezza.oauth_ammessi() returns text[] language sql immutable as \$f\$ select array['POST /rpc/mcp_utente_abilitato']::text[] \$f\$;" | P
P < "$M/0011_projects_touch_updated_at.sql"
P < "$M/0032_projects_lock_content_guard.sql"
sed '/^-- la pulizia degli account «solo biglietteria»/,$d' "$M/0116_scheda_evento.sql" | P
P < "$M/0120_mcp_leggi_doppia.sql"
# la 0127 senza la sezione 7 (pulizia account): dal titolo «7.» al titolo «8.» escluso
MIG="$(ls "$M"/[0-9]*_palco_storico.sql | head -1)"   # il numero lo dà l'ordine di merge: si cerca per nome
awk '/^-- ═+ 7\. /{skip=1} /^-- ═+ 8\. /{skip=0} !skip{print}' "$MIG" > "$(pwd)/.0127.sql"
trap 'docker rm -f -v "$N" >/dev/null 2>&1; rm -f "$(pwd)/.0127.sql"' EXIT
P < .0127.sql
P < .0127.sql      # idempotente: la seconda volta non cambia nulla
P < "${1:-tests.sql}"
if [ -z "$1" ]; then
  # C10 (0140, D1): mcp_leggi_per esporta micMode / mano / nomic. Si applica SOLO la sezione 3 della migrazione (le altre funzioni hanno i loro banchi), poi le prove di c10.sql
  awk '/^-- ═+ 3\. mcp_leggi_per/{f=1} f{print}' "$(ls "$M"/[0-9]*_mcp_c10_collaudo.sql | head -1)" > "$(pwd)/.0140.sql"
  P < .0140.sql
  rm -f "$(pwd)/.0140.sql"
  P < c10.sql
  # 0148 (MCP CONTA): parti dei tipi composti e opzioni che cambiano i conteggi; le prove di c10 valgono anche sulla funzione nuova
  P < "$(ls "$M"/[0-9]*_mcp_leggi_parti.sql | head -1)"
  echo "delete from public.stageplot_projects where id = '20000000-0000-0000-0000-0000000000c1';" | P
  P < c10.sql
  P < c11.sql
fi
if [ -z "$1" ]; then
  # prova del lock: A tiene bloccate le righe dello storico di un progetto per 8 secondi (come farebbe la pulizia notturna), B salva
  P <<'SQL'
insert into auth.users (id) values ('00000000-0000-0000-0000-00000000000c') on conflict do nothing;
insert into public.stageplot_projects (id, user_id, title, data) values ('20000000-0000-0000-0000-000000000009', '00000000-0000-0000-0000-00000000000c', 'Lock', '{"_doc":1,"variants":[{"id":"V1","state":{"items":[]}}]}');
insert into public.stageplot_palco_storico (project_id, user_id, quando, fonte, tipo, data, impronta, byte)
  select '20000000-0000-0000-0000-000000000009', '00000000-0000-0000-0000-00000000000c', now() - i * interval '1 minute', 'app', 'salvataggio', '{}', md5('lock' || i), 100 from generate_series(1, 30) i;
SQL
  echo "begin; select 1 from public.stageplot_palco_storico where project_id = '20000000-0000-0000-0000-000000000009' for update; select pg_sleep(8); commit;" | P >/dev/null &
  sleep 2
  P < lock.sql
  wait
fi
echo "PALCO_SQL_OK"
