#!/bin/sh
# Un pasto per alcune persone (0168): il banco delle proposte, con la 0168 due volte sopra, le sue prove SQL e la porta vera. Ritorno indietro compreso.
# Uso: sh supabase/tests/pasti/banco.sh   (serve Docker e Deno)
cd "$(dirname "$0")"
DOPO=0168_pasti_per_persona PIU="$(pwd)" exec sh ../proposte/banco.sh
