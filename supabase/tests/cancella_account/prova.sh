#!/bin/sh
# Prova «Cancella il mio account» (0165) sullo stack locale già acceso (`supabase start`). Mai contro la produzione: la prova
# rifiuta un indirizzo diverso da localhost, e le chiavi vengono da `supabase status`, cioè dal solo stack locale.
# Nome del progetto locale diverso da quello di config.toml: CANCELLA_DB=supabase_db_<nome>.
set -eu
cd "$(dirname "$0")/../../.."
STATO="$(supabase status -o env ${CANCELLA_WORKDIR:+--workdir "$CANCELLA_WORKDIR"} 2>/dev/null)"
leggi() { printf '%s\n' "$STATO" | sed -n "s/^$1=\"\{0,1\}\([^\"]*\)\"\{0,1\}\$/\1/p"; }
SB_URL="$(leggi API_URL)"; SB_ANON="$(leggi ANON_KEY)"; SB_SERVICE="$(leggi SERVICE_ROLE_KEY)"
SB_DB_CONTAINER="${CANCELLA_DB:-supabase_db_$(sed -n 's/^project_id = "\(.*\)"/\1/p' supabase/config.toml)}"
export SB_URL SB_ANON SB_SERVICE SB_DB_CONTAINER
exec deno test --lock=deno.lock --frozen --allow-env --allow-net=127.0.0.1,localhost --allow-run=docker --allow-read=supabase \
  supabase/tests/cancella_account/prova.test.ts
