#!/bin/sh
# Ciò che serve alle schermate dei pasti per persona (0169): il banco delle proposte con 0168 e 0169, due volte ciascuna, e le prove SQL. Ritorno indietro compreso.
# Uso: sh supabase/tests/schermate/banco.sh   (serve Docker)
cd "$(dirname "$0")"
SOLO_SQL=1 DOPO="0168_pasti_per_persona 0169_pasti_schermate" PIU="$(pwd)" exec sh ../proposte/banco.sh
