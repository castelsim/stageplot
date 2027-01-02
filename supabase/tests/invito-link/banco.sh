#!/bin/sh
# L'invito con link (0169): il banco delle proposte (scheda, spazi, condivisione vere) con sopra la lettura delle app, la 0168 e la 0169 due volte, le prove SQL,
# le due accettazioni insieme, la porta VERA (`condivisi-link.ts`) sopra lo stesso database e il ritorno indietro.
# Uso: sh supabase/tests/invito-link/banco.sh   (serve Docker e Deno)   ·   M=<cartella migrazioni> per provare una copia mutata   ·   SOLO_SQL=1 salta la porta
cd "$(dirname "$0")"
SOPRA="$(pwd)/passi.sh" exec sh ../proposte/banco.sh
