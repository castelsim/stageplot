#!/bin/sh
# Quale banco gira: quello della condivisione finisce con le SUE prove qualunque variabile ci sia nell'ambiente, quello della lettura si ferma alle sue.
# Il `docker` è finto (ingoia l'SQL e dice di sì): si prova solo il giro dello script, non il database. Uso: sh supabase/tests/app-lettura/selettore.sh
cd "$(dirname "$0")"
T="$(mktemp -d)"; trap 'rm -rf "$T"' EXIT
printf '#!/bin/sh\ncat >/dev/null 2>&1\nexit 0\n' > "$T/docker"; chmod +x "$T/docker"
prova() {  # nome, ultima riga attesa, comando
  esito=$(PATH="$T:$PATH" APP=1 sh "$3" </dev/null 2>&1 | tail -1)
  [ "$esito" = "$2" ] || { echo "$1: attesa «${2}», uscita «${esito}»"; exit 1; }
}
prova "condivisione con APP nell'ambiente" CONDIVISI_SQL_OK ../condivisi/banco.sh
prova "lettura per le app" APP_LETTURA_SQL_OK ./banco.sh
echo "SELETTORE_OK"
