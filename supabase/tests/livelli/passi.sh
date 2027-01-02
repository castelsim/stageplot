# chiamato da ../proposte/banco.sh (SOPRA): da lì arrivano P, M, N e lo schema montato fino alla 0167. La cartella corrente è quella delle proposte.
T=../livelli
uno() { f=$(ls "$M"/*_"$1".sql); [ "$(echo "$f" | wc -l | tr -d " ")" = 1 ] || { echo "migrazione $1 non unica"; exit 1; }; echo "$f"; }
L=$(uno tre_livelli)
for x in app_lettura pasti_per_persona condivisi_link pasti_schermate proposte_schermate; do P < "$(uno $x)"; done
P < "$L"; P < "$L"        # due volte = idempotente
P < $T/tests.sql
# RITORNO INDIETRO, com'è scritto in testa: le righe, poi si rilanciano il link e le schermate delle proposte
sed -n 's/^--   RITORNO: \(.*;\)$/\1/p' "$L" | P
P < "$(uno condivisi_link)"; P < "$(uno proposte_schermate)"
P < $T/dopo.sql
echo "LIVELLI_SQL_OK"
