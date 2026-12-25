#!/bin/sh
# Banco SQL di sic_11 (0133): richiede un Postgres Supabase con TUTTE le migrazioni applicate (CI: `supabase start`; in locale un contenitore usa-e-getta).
# Uso: CONTENITORE=<nome> sh supabase/tests/spazio_ovunque/banco.sh
cd "$(dirname "$0")"
docker exec -i "${CONTENITORE:?serve CONTENITORE}" psql -U "${UTENTE:-postgres}" -d postgres -v ON_ERROR_STOP=1 -q -At < tests.sql
