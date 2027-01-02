# chiamato da ../proposte/banco.sh (SOPRA): da lì arrivano P, M, N e lo schema montato fino alla 0167. La cartella corrente è quella delle proposte.
L=$(ls "$M"/*_condivisi_link.sql); [ "$(echo "$L" | wc -l | tr -d " ")" = 1 ] || { echo "migrazione condivisi_link non unica"; exit 1; }
I=../invito-link
P < "$M/0164_app_lettura.sql"
P < "$M/0168_pasti_per_persona.sql"
P < $I/prima.sql          # fotografia di funzioni, colonne, vincoli e indici, per il ritorno indietro
P < "$L"; P < "$L"        # due volte = idempotente
P < $I/tests.sql
# due accettazioni insieme dello stesso link: ne vince una sola
P < $I/corse_prepara.sql
P -v c=b < $I/corse_passo.sql & sleep 1; P -v c=c < $I/corse_passo_secondo.sql; wait
echo "create table prova.corse2 (chi text, r jsonb);" | P
corsa() { echo "begin; insert into prova.corse2 values ('$1', t.srv(format('select public.cnd_link_accetta(%L, %L)', md5('corsa$2') || md5('corsa$2'), '00000000-0000-0000-0000-000000000c22'))); select pg_sleep($3); commit;" | P > /dev/null; }
corsa primo 1 3 & sleep 1; corsa secondo 2 0; wait
P < $I/corse_prova.sql
[ -n "${SOLO_SQL:-}" ] || deno test --no-lock --allow-read="$(cd ../../.. && pwd)" --allow-run=docker --allow-env=N $I/prova.ts
# RITORNO INDIETRO, com'è scritto in testa alla migrazione
sed -n 's/^--   RITORNO: \(.*;\)$/\1/p' "$L" | P
P < $I/dopo.sql
echo "INVITO_LINK_SQL_OK"
