#!/bin/sh
# Mutazioni del banco SQL della scheda: ognuna rompe UNA regola nella 0122 e il banco deve diventare ROSSO.
# Uso: sh supabase/tests/scheda/mutazioni.sh   (serve Docker; circa 1 minuto a mutazione)
cd "$(dirname "$0")"
REAL="$(cd ../../migrations && pwd)"
T="$(mktemp -d)"; trap 'rm -rf "$T"' EXIT
RESULT=0
muta() {  # nome, testo da cambiare, testo nuovo
  rm -rf "$T/m"; mkdir "$T/m"; cp "$REAL"/*.sql "$T/m/"
  python3 - "$T/m/0122_scheda_pannello_app.sql" "$2" "$3" <<'PY'
import sys
p, a, b = sys.argv[1:4]
s = open(p, encoding="utf8").read()
assert s.count(a) == 1, (a, s.count(a))
open(p, "w", encoding="utf8").write(s.replace(a, b))
PY
  if M="$T/m" sh ./banco.sh >/dev/null 2>&1; then echo "$1: VERDE (la mutazione NON è stata vista)"; RESULT=1; else echo "$1: rosso, come deve"; fi
}
muta alternativa_attiva "public.ev_evento(p.data, i.testo)" "public.ev_evento(p.data #> '{variants,0,state}', i.testo)"
muta luogo_prima_alternativa "public.ev_stato_attivo(p.data) -> 'luogo'" "p.data -> 'variants' -> 0 -> 'state' -> 'luogo'"
muta luogo_scheda_prima "coalesce(nullif(public.sch_t(public.ev_stato_attivo(p.data) -> 'luogo', 120), ''),
                            (regexp_match(i.testo, '^[ \\t]*Luogo[ \\t]*:[ \\t]*(.+?)[ \\t]*\$', 'ni'))[1]) as luogo" "coalesce((regexp_match(i.testo, '^[ \\t]*Luogo[ \\t]*:[ \\t]*(.+?)[ \\t]*\$', 'ni'))[1],
                            nullif(public.sch_t(public.ev_stato_attivo(p.data) -> 'luogo', 120), '')) as luogo"
muta discordi_nascosti "'date_discordi', x.ev -> 'date_discordi', " ""
muta cestino "where p.user_id = v_uid and p.deleted_at is null
             order by p.updated_at desc, p.id limit 1000" "where p.user_id = v_uid
             order by p.updated_at desc, p.id limit 1000"
muta altrui "where p.user_id = v_uid and p.deleted_at is null
             order by p.updated_at desc, p.id limit 1000" "where p.deleted_at is null
             order by p.updated_at desc, p.id limit 1000"
exit $RESULT
