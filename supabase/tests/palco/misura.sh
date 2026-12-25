#!/bin/sh
# Misura della cronologia del palco (E1): spazio e tempo del trigger sui 30 progetti del collaudo (cartella privata `collaudo/progetti`, NON nel repo).
# Uso: COLLAUDO=/percorso/collaudo/progetti sh supabase/tests/palco/misura.sh      (serve Docker)
set -e
cd "$(dirname "$0")"
M="${M:-$(cd ../../migrations && pwd)}"
C="${COLLAUDO:?indica COLLAUDO=cartella con i progetti .json}"
N="palco-misura-$$"
docker run -d --rm --name "$N" -e POSTGRES_PASSWORD=x postgres:16 >/dev/null
trap 'docker rm -f -v "$N" >/dev/null 2>&1; rm -f "$(pwd)/.0127.sql" "$(pwd)/.carica.sql"' EXIT
i=0; until docker exec "$N" pg_isready -U postgres >/dev/null 2>&1; do i=$((i+1)); [ $i -gt 60 ] && { echo "Postgres non parte"; exit 1; }; sleep 1; done; sleep 2
P() { docker exec -i "$N" psql -U postgres -v ON_ERROR_STOP=1 -q "$@"; }
P < ../scheda/setup.sql >/dev/null 2>&1; P < setup.sql; P < ../scheda/apri.sql
echo "create or replace function sicurezza.oauth_ammessi() returns text[] language sql immutable as \$f\$ select array['POST /rpc/mcp_utente_abilitato']::text[] \$f\$;" | P
P < "$M/0011_projects_touch_updated_at.sql"; P < "$M/0032_projects_lock_content_guard.sql"
sed '/^-- la pulizia degli account «solo biglietteria»/,$d' "$M/0116_scheda_evento.sql" | P >/dev/null 2>&1
P < "$M/0120_mcp_leggi_doppia.sql" >/dev/null 2>&1
MIG="$(ls "$M"/[0-9]*_palco_storico.sql | head -1)"
awk '/^-- ═+ 7\. /{skip=1} /^-- ═+ 8\. /{skip=0} !skip{print}' "$MIG" > .0127.sql
P < .0127.sql >/dev/null 2>&1
python3 -I - "$C" > .carica.sql <<'PY'
import sys, os, json
d = sys.argv[1]
print("insert into auth.users (id) values ('00000000-0000-0000-0000-00000000000a');")
for f in sorted(os.listdir(d)):
    if f.endswith('.json'):
        t = open(os.path.join(d, f), encoding='utf8').read()
        json.loads(t)
        print("insert into public.stageplot_projects (user_id, title, data) values ('00000000-0000-0000-0000-00000000000a', '%s', $j$%s$j$);" % (f[:-5], t))
PY
P < .carica.sql
P <<'SQL'
\echo === progetti caricati
select count(*) as progetti, round(sum(octet_length(data::text))/1024.0) as kb_documenti, max(octet_length(data::text)) as byte_massimo from public.stageplot_projects;
-- 10 salvataggi per progetto, TUTTI dall'agente (caso peggiore: un punto a ogni salvataggio), poi la potatura li tiene
do $t$
declare r record; i integer;
begin
  perform set_config('stageplot.fonte', 'mcp', true); perform set_config('stageplot.client', 'misura', true);
  for r in select id from public.stageplot_projects loop
    for i in 1 .. 10 loop
      update public.stageplot_projects set data = jsonb_set(data, '{misura}', to_jsonb(i)) where id = r.id;
    end loop;
  end loop;
end $t$;
\echo === dopo 10 salvataggi dell agente per progetto (30 x 10)
select count(*) as punti, pg_size_pretty(pg_total_relation_size('public.stageplot_palco_storico')) as tabella_con_indici, pg_size_pretty(sum(byte)) as byte_grezzi,
  pg_size_pretty(pg_table_size('public.stageplot_palco_storico')) as solo_tabella_compressa from public.stageplot_palco_storico;
-- il caso dell'editor: 10 salvataggi in fila = un solo punto per progetto
delete from public.stageplot_palco_storico;
do $t$
declare r record; i integer;
begin
  perform set_config('stageplot.fonte', '', true);
  for r in select id from public.stageplot_projects loop
    for i in 11 .. 20 loop
      update public.stageplot_projects set data = jsonb_set(data, '{misura}', to_jsonb(i)) where id = r.id;
    end loop;
  end loop;
end $t$;
\echo === dopo 10 salvataggi dell editor per progetto (un punto ciascuno)
select count(*) as punti, pg_size_pretty(pg_total_relation_size('public.stageplot_palco_storico')) as tabella_con_indici from public.stageplot_palco_storico;
-- tempo del trigger sul progetto più grande: 200 salvataggi dell'agente, con e senza trigger (clock_timestamp)
do $t$
declare v_id uuid; t0 timestamptz; i integer; con numeric[] := '{}'; senza numeric[] := '{}'; p95c numeric; p95s numeric;
begin
  select id into v_id from public.stageplot_projects order by octet_length(data::text) desc limit 1;
  perform set_config('stageplot.fonte', 'mcp', true);
  for i in 1 .. 200 loop
    t0 := clock_timestamp();
    update public.stageplot_projects set data = jsonb_set(data, '{misura}', to_jsonb(1000 + i)) where id = v_id;
    con := con || (extract(epoch from clock_timestamp() - t0) * 1000)::numeric;
  end loop;
  alter table public.stageplot_projects disable trigger palco_storico;
  for i in 1 .. 200 loop
    t0 := clock_timestamp();
    update public.stageplot_projects set data = jsonb_set(data, '{misura}', to_jsonb(2000 + i)) where id = v_id;
    senza := senza || (extract(epoch from clock_timestamp() - t0) * 1000)::numeric;
  end loop;
  alter table public.stageplot_projects enable trigger palco_storico;
  select percentile_cont(0.95) within group (order by x) into p95c from unnest(con) x;
  select percentile_cont(0.95) within group (order by x) into p95s from unnest(senza) x;
  raise notice 'progetto piu grande % KB: update p95 CON trigger % ms, SENZA % ms, trigger ~ % ms', round(octet_length((select data::text from public.stageplot_projects where id = v_id))/1024.0), round(p95c, 2), round(p95s, 2), round(p95c - p95s, 2);
end $t$;
SQL
