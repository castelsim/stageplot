#!/bin/sh
# Mutazioni del banco SQL del tetto di spazio: ognuna rompe UNA regola nella 0124 e il banco deve diventare ROSSO.
# Uso: sh supabase/tests/spazio/mutazioni.sh   (serve Docker; circa 15 secondi a mutazione)
cd "$(dirname "$0")"
REAL="$(cd ../../migrations && pwd)"
T="$(mktemp -d)"; trap 'rm -rf "$T"' EXIT
RESULT=0
muta() {  # nome, testo da cambiare, testo nuovo
  rm -rf "$T/m"; mkdir "$T/m"; cp "$REAL"/*.sql "$T/m/"
  python3 - "$(ls "$T"/m/*${5:-_tetto_spazio_per_account}.sql | head -1)" "$2" "$3" <<'PY'
import sys
p, a, b = sys.argv[1:4]
s = open(p, encoding="utf8").read()
assert s.count(a) == 1, (a, s.count(a))
open(p, "w", encoding="utf8").write(s.replace(a, b))
PY
  if M="$T/m" sh ./banco.sh >/dev/null 2>&1; then echo "$1: VERDE (la mutazione NON è stata vista)"; RESULT=1; else echo "$1: rosso, come deve"; fi
}
muta limite_esatto "v_delta > 0 and v_tot > v_tetto" "v_delta > 0 and v_tot >= v_tetto"
muta cestino_non_conta "v_nuovo := public.stageplot_peso(new.data, new.thumbnail, new.venue_image::text);" "v_nuovo := case when new.deleted_at is not null then 0 else public.stageplot_peso(new.data, new.thumbnail, new.venue_image::text) end;"
muta riduzione_bloccata "v_delta > 0 and v_tot > v_tetto" "v_tot > v_tetto"
muta cancellazione_non_libera "bytes = greatest(0, bytes - public.stageplot_peso(old.data" "bytes = greatest(0, bytes - 0 * public.stageplot_peso(old.data"
muta contatore_leggibile "revoke all on public.stageplot_spazio from public, anon, authenticated;" ""
muta solo_utenti "  v_tetto bigint := public.stageplot_spazio_tetto();
begin" "  v_tetto bigint := public.stageplot_spazio_tetto();
begin
  if current_user <> 'authenticated' then return new; end if;"
muta planimetria_non_conta "coalesce(octet_length(p_venue), 0)" "0"
muta documento_non_conta "octet_length(p_data::text)::bigint" "0::bigint"
muta cambio_proprietario "      update public.stageplot_spazio set bytes = greatest(0, bytes - v_vecchio) where user_id = old.user_id;
      v_vecchio := 0;" ""
muta tetto_non_30 "30::bigint * 1024" "31::bigint * 1024" _x _tetto_spazio_30mb
muta niente_rifiuto "    raise exception using errcode = '54000'," "    raise notice using errcode = '54000'," 
exit $RESULT
