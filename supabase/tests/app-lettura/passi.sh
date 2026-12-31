# chiamato da ../condivisi/banco.sh quando SOLO_APP_LETTURA=1 (da lì arrivano P, M, G e ultima)
L=$(ls "$M"/*_app_lettura.sql); [ "$(echo "$L" | wc -l | tr -d " ")" = 1 ] || { echo "migrazione app_lettura non unica"; exit 1; }
for f in ev_stato_attivo ev_evento ev_in_finestra sch_seed sp_calcola sp_attivo; do ultima $f | P; done
P < "$L"; P < "$L"      # due volte = idempotente
P < ../app-lettura/tests.sql
# RITORNO INDIETRO, com'è scritto in testa alla migrazione
sed -n 's/^-- RITORNO INDIETRO:.*`\(drop function .*;\)`.*/\1/p' "$L" | P
echo "do \$t\$ begin assert (select count(*) from pg_proc where pronamespace = 'public'::regnamespace and proname like 'app\\_%') = 0, 'ritorno: restano funzioni'; end \$t\$;" | P
echo "APP_LETTURA_SQL_OK"
