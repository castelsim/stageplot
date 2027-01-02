#!/bin/sh
# Banco SQL della condivisione con i collaboratori (lotto 1a, 0161): Postgres 16 usa-e-getta con le migrazioni VERE che servono, la 0161 due volte, le prove, le corse, il ritorno indietro.
# Uso: sh supabase/tests/condivisi/banco.sh      (serve Docker)   ·   M=<cartella migrazioni> per provare una copia mutata   ·   SVELTO=1 salta le corse
set -e
cd "$(dirname "$0")"
M="${M:-$(cd ../../migrations && pwd)}"
FX="$(cd ../../../test/fixtures/condivisi && pwd)"
N="condivisi-pg-$$"
docker run -d --rm --name "$N" -e POSTGRES_PASSWORD=x "${PG_IMG:-postgres:16}" >/dev/null
TT="$(mktemp -d)"; trap 'docker rm -f -v "$N" >/dev/null 2>&1; rm -rf "$TT"' EXIT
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
# le altre sette letture, con tutto ciò che richiamano (l'ordine non conta: i corpi non si controllano mentre si caricano)
tab() { awk -v n="$1" 'FNR==1{f=0} $0 ~ "^create table if not exists public\\."n" "{f=1} f{print} f&&/^\);/{exit}' "$M"/*.sql; }
for t in stageplot_palco_storico mcp_palco_esportazioni mcp_palco_scritture; do tab $t | P; done
grep -h "^alter table public.mcp_palco_scritture add column" "$M"/*.sql | P
grep -h "^create table if not exists public.sp_orari_prova (.*);" "$M"/*.sql | P
echo "create table if not exists public.mcp_render_uso (user_id uuid, quando timestamptz default now()); create table if not exists public.mcp_abilitati (user_id uuid);
  alter table public.mcp_link_vivi add column if not exists user_id uuid, add column if not exists codice text, add column if not exists scena text, add column if not exists creato_il timestamptz default now(), add column if not exists hash_in_corso text, add column if not exists in_corso_fino timestamptz;" | P
SETTE="sp_orari_leggi_per mcp_palco_leggi_per palco_cronologia_per ce_dati_per mcp_dati_render_per mcp_link_vivo_per mcp_palco_stato_per"
visti=" "; coda="$SETTE"; echo "set check_function_bodies = off;" > "$TT/sette.sql"
while [ -n "$coda" ]; do
  set -- $coda; n=$1; shift; coda="$*"
  case "$visti" in *" $n "*) continue;; esac; visti="$visti$n "
  grep -lq "^create or replace function public\.$n(" "$M"/*.sql || continue
  ultima "$n" > "$TT/una.sql"; cat "$TT/una.sql" >> "$TT/sette.sql"
  coda="$coda $(grep -o "public\.[a-z0-9_]*(" "$TT/una.sql" | sed 's/public\.//;s/(//' | sort -u | tr '\n' ' ')"; coda=$(echo $coda)
done
P < "$TT/sette.sql"
F=$(ls "$M"/*_condivisi.sql); [ "$(echo "$F" | wc -l | tr -d " ")" = 1 ] || { echo "migrazione condivisi non unica"; exit 1; }
# le tabelle nominate dalle pulizie condivise e che qui non servono: gusci vuoti con la sola colonna letta
grep -o "from public\.[a-z_]* where [a-z_]* = p_uid" "$F" | awk '{print $2" "$4}' | grep -v "public.stageplot_condivisi" | while read -r tab col; do
  echo "create table if not exists $tab ($col uuid); alter table $tab add column if not exists $col uuid;"
done | P
P < "$F"
P < "$F"      # due volte = idempotente
# com'è la 0161 da sola: definizione e permessi di ogni funzione, per provare il ritorno
P <<'SQL'
create schema rit;
create function rit.funzioni_cnd() returns table (firma text, def text, chi text) language sql as $$
  select p.oid::regprocedure::text, pg_get_functiondef(p.oid), (select string_agg(ru, ',' order by ru) from unnest(array['anon', 'authenticated', 'service_role']) ru where has_function_privilege(ru, p.oid, 'execute'))
    from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname like 'cnd\_%' $$;
create table rit.solo_0161 as select * from rit.funzioni_cnd();
SQL
G=$(ls "$M"/*_condivisi_anteprima.sql); P < "$G"; P < "$G"      # 1b: anteprima prima dell'invito
# lo stesso banco per la lettura delle app (0164): prova le sue cose e si ferma lì
if [ -n "${SOLO_APP_LETTURA:-}" ]; then . ../app-lettura/passi.sh; exit 0; fi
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
# 0166 (collaboratori salvati e mail d'invito): due volte, le sue prove, poi il suo ritorno. Prima si toglie, così il ritorno qui sotto resta quello di 0161/0163
I=$(ls "$M"/*_condivisi_inviti.sql 2>/dev/null) || { echo "ERROR: manca la migrazione degli inviti"; exit 1; }
P <<'SQL'
create table rit.prima_0166 as select * from rit.funzioni_cnd();
create table rit.bgl as select pg_get_functiondef('public.bgl_account_solo_biglietteria(uuid)'::regprocedure) d;
create table if not exists public.bgl_pubblico (user_id uuid);
SQL
P < "$I"; P < "$I"
P < inviti.sql
P < inviti-prima.sql; P < "$I"; P < inviti-prima-dopo.sql
sed -n '/^--   drop trigger cnd_rubrica_visto/,/^--   delete from public.mcp_impostazioni/s/^--//p' "$I" | P
for f in cnd_pota; do awk -v n="$f" 'index($0, "create or replace function public." n "(")==1{f=1} f{print} f&&/^(end )?\$\$;/{exit}' "$F"; done | P
awk '/^create or replace function public\.bgl_account_solo_biglietteria/{f=1} f{print} f&&/^\$\$;/{exit}' "$F" | P
P <<'SQL'
do $t$ declare v text; begin
  select string_agg(coalesce(a.firma, b.firma), ', ') into v from rit.prima_0166 a full join rit.funzioni_cnd() b using (firma) where a.def is distinct from b.def or a.chi is distinct from b.chi;
  assert v is null, 'ritorno dalla 0166: diverse ' || v;
  assert (select d from rit.bgl) = pg_get_functiondef('public.bgl_account_solo_biglietteria(uuid)'::regprocedure), 'ritorno dalla 0166: bgl diversa';
  assert (select count(*) from pg_class where relname in ('stageplot_collaboratori', 'stageplot_mail_inviate', 'stageplot_mail_no', 'stageplot_mail_chiave')) = 0, 'ritorno dalla 0166: restano tabelle';
  assert (select count(*) from pg_proc where pronamespace = 'public'::regnamespace and proname like 'account\_cancella\_%') = 0, 'ritorno dalla 0166: restano i pezzi della cancellazione';
end $t$;
SQL
# RITORNO INDIETRO come scritto in testa alla migrazione: le due funzioni della 0151, poi tabelle e funzioni
# prima la 0163, tornando alla SOLA 0161 come scritto nella sua testa: funzioni e permessi devono essere identici a prima
torna_0161() {
  sed -n '/^--   drop function public.cnd_anteprima/,/;$/s/^--//p' "$G" | P
  for f in cnd_membro cnd_invitato cnd_dati cnd_miei cnd_chi cnd_invita cnd_cambia; do awk -v n="$f" 'index($0, "create or replace function public." n "(")==1{f=1} f{print} f&&/^(end )?\$\$;/{exit}' "$F"; done | P
  awk '/^-- ═+ 6\. permessi/{f=1} f{print} f&&/^end \$r\$;/{exit}' "$F" | P
}
torna_0161
P <<'SQL'
do $t$ declare v text; r jsonb; A uuid := '00000000-0000-0000-0000-0000000000f1'; P1 uuid := '10000000-0000-0000-0000-0000000000f1'; begin
  select string_agg(coalesce(a.firma, b.firma), ', ') into v from rit.solo_0161 a full join rit.funzioni_cnd() b using (firma) where a.def is distinct from b.def or a.chi is distinct from b.chi;
  assert v is null, 'ritorno alla sola 0161: diverse ' || v;
  update public.mcp_impostazioni set valore = 1 where chiave = 'condivisi'; 
  insert into auth.users (id, email, email_confirmed_at) values (A, 'ritorno-titolare@esempio.test', now());
  insert into public.stageplot_projects (id, user_id, title, data) values (P1, A, 'Ritorno', '{"_doc":1,"active":"V1","variants":[{"id":"V1","name":"Versione 1","state":{}}]}');
  r := t.ok(t.u(A, format('select public.cnd_invita(%L, ''ritorno@esempio.test'', ''guarda'', ''{palco}'')', P1)), 'sola 0161: si invita');
  perform t.ok(t.u(A, format('select public.cnd_cambia(%L, ''guarda'', ''{orari}'')', r ->> 'id')), 'sola 0161: si cambia');
  assert t.ok(t.u(A, format('select public.cnd_chi(%L)', P1)), 'sola 0161: chi c''è')::text like '%ritorno@esempio.test%' and t.ok(t.legge(A, P1, (r ->> 'id')::uuid), 'sola 0161: prova') -> 'parti' = '["orari"]', 'sola 0161: si legge';
end $t$;
SQL
# e poi si torna avanti: la 0163 si rimette sopra e si toglie di nuovo
P < "$G"
torna_0161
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
