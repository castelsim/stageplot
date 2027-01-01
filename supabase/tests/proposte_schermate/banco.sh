#!/bin/sh
# Ciò che serve alle schermate delle proposte (0170): il banco delle proposte con 0168, 0169 e 0170, due volte ciascuna, la porta vera sopra e il ritorno indietro.
# Uso: sh supabase/tests/proposte_schermate/banco.sh   (serve Docker e Deno)
cd "$(dirname "$0")"
unset SENZA_BASE
RILANCIA="0167_proposte 0168_pasti_per_persona 0169_pasti_schermate" DOPO="0168_pasti_per_persona 0169_pasti_schermate 0170_proposte_schermate" PIU="$(pwd)" exec sh ../proposte/banco.sh
