#!/bin/sh
# Banco SQL della lettura per le app (0164): lo stesso Postgres usa-e-getta della condivisione, con le migrazioni vere, poi la 0164 due volte, le prove e il ritorno indietro.
# Uso: sh supabase/tests/app-lettura/banco.sh      (serve Docker)   ·   M=<cartella migrazioni> per provare una copia mutata
SOLO_APP_LETTURA=1 exec sh "$(dirname "$0")/../condivisi/banco.sh"
