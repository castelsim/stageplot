#!/bin/sh
# Tre livelli e invito diretto (0172): il banco delle proposte con sopra 0164, 0168, 0169 (link), 0170, 0171 e la 0172 due volte, le prove SQL e il ritorno indietro.
# Uso: sh supabase/tests/livelli/banco.sh   (serve Docker)   ·   M=<cartella migrazioni> per provare una copia mutata
cd "$(dirname "$0")"
SOPRA="$(pwd)/passi.sh" exec sh ../proposte/banco.sh
