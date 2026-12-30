#!/bin/sh
# Banco SQL della migrazione 0149 (modifica del palco, lotto B): Postgres 16 usa-e-getta con le stesse migrazioni vere del banco palco_scrittura, più la 0149 (due volte).
# Tre passaggi, ognuno su un database nuovo:  1) tests.sql (le cose nuove)  2) le prove della 0146 con la 0149 applicata (regressione)  3) ritorno indietro.
# Uso: sh supabase/tests/palco_porta/banco.sh          (serve Docker; M=<cartella migrazioni> per le mutazioni; SOLO=porta per il solo passaggio 1)
set -e
cd "$(dirname "$0")"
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

base() {   # un database nuovo con tutto ciò che c'è prima della 0149
  [ -n "$N" ] && docker rm -f -v "$N" >/dev/null 2>&1
  N="palcoporta-pg-$$-$1"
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
  # come in produzione: `venue_image` è testo (0013); la tabella dei link vivi (0115) solo con ciò che la 0149 legge
  echo "alter table public.stageplot_projects alter column venue_image type text using venue_image::text; create table public.mcp_link_vivi (project_id uuid not null, scena text, revocato_il timestamptz);" | P
}
STATO="$(ls "$M"/[0-9]*_mcp_palco_stato.sql | head -1)"
porta() { P < "$PORTA"; P < "$PORTA"; }   # idempotente: la seconda volta non cambia nulla

base 1; porta
P < tests.sql
# due sessioni insieme: l'editor tiene la riga bloccata mentre arriva l'annulla, che deve aspettare e vedere la modifica
P < concorrenza_prima.sql
P < concorrenza_editor.sql & ED=$!
sleep 1
P < concorrenza_dopo.sql
wait $ED
# la planimetria del formato vecchio, passata alla VERA funzione del link pubblico (serve deno: in CI c'è; in locale si salta con un avviso)
if command -v deno >/dev/null 2>&1; then
  P -At -c "select venue_image from public.stageplot_projects where id = '40000000-0000-0000-0000-000000000812'" > "$W/venue.json"
  deno run --allow-read condivisione_pubblica.ts "$W/venue.json" V1 Vn1
elif [ -n "${CI:-}" ]; then echo "manca deno"; exit 1
else echo "AVVISO: senza deno la prova del link pubblico è saltata"; fi
# 0150 (lotto D): «lo strumento è visibile?», due volte anche lei. Dopo tutto il resto: alla fine spegne gli interruttori
P < "$STATO"; P < "$STATO"
P < stato.sql
echo "STATO_0150_OK"
echo "PORTA_OK"
[ "${SOLO:-}" = "porta" ] && exit 0

# 2) regressione: le prove della 0146 con la 0149 applicata. Unica differenza voluta: l'alternativa creata dalla scena attiva diventa l'attiva,
#    quindi dopo quella riga si rimette V1 (le prove successive usano «la scena attiva»).
base 2; porta
awk '{print} /"id_nuovo":"Valt1","variante":"Senza pedane","cosa_cambiato"/{ n++; print "  update public.stageplot_projects set data = jsonb_set(data, \047{active}\047, \047\"V1\"\047) where id = P1::uuid;" } END { exit n == 1 ? 0 : 1 }' ../palco_scrittura/tests.sql > "$W/regressione.sql"
P < "$W/regressione.sql"
echo "REGRESSIONE_0146_OK"

# 3) ritorno indietro: funzioni di 0146 e 0127, poi ritorno_indietro.sql
base 3; porta
P < "$W/e2a.sql"
P < "$W/cron_prima.sql"
P < ritorno_indietro.sql
P < ritorno_indietro.sql
P < dopo_ritorno.sql
porta          # e si può riapplicare
echo "RITORNO_INDIETRO_OK"
# 4) ritorno indietro della 0150: le porte pubbliche di 0146 e 0149 (prese dalle migrazioni, mai ricopiate a mano), poi il file; e dopo, quello della 0149
for f in mcp_palco_scrivi mcp_utente_palco_scrivi mcp_palco_ripristina mcp_utente_palco_ripristina; do
  awk "/^create or replace function public\\.$f\\(/{p=1} p{print} p && /^end \\$\\$;/{exit}" "$E2A"
done > "$W/porte_prima.sql"
for f in mcp_palco_annulla mcp_utente_palco_annulla; do
  awk "/^create or replace function public\\.$f\\(/{p=1} p{print} p && /^end \\$\\$;/{exit}" "$PORTA"
done >> "$W/porte_prima.sql"
awk '/^create or replace function public\.palco_storico_pota_progetto\(/{p=1} p{print} p && /^end \$\$;/{exit}' "$MIG" >> "$W/porte_prima.sql"
awk '/^create or replace function public\.palco_storico_pota_account\(/{p=1} p{print} p && /^end \$\$;/{exit}' "$E2A" >> "$W/porte_prima.sql"
base 4; porta
P < "$STATO"
P < "$W/porte_prima.sql"
P < ritorno_indietro_0150.sql
P < ritorno_indietro_0150.sql
P < dopo_ritorno_0150.sql
P < "$STATO"   # e si può riapplicare
echo "RITORNO_INDIETRO_0150_OK"
echo "PALCO_PORTA_SQL_OK"
