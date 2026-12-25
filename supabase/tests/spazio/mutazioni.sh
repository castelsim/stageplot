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
muta limite_esatto "  if v_delta > 0 and v_tot > v_tetto then
    raise" "  if v_delta > 0 and v_tot >= v_tetto then
    raise" _x _tetto_spazio_30mb
muta cestino_non_conta "v_nuovo := public.stageplot_peso(new.data, new.thumbnail, new.venue_image::text);" "v_nuovo := case when new.deleted_at is not null then 0 else public.stageplot_peso(new.data, new.thumbnail, new.venue_image::text) end;" _x _tetto_spazio_30mb
muta riduzione_bloccata "  if v_delta > 0 and v_tot > v_tetto then
    raise" "  if v_tot > v_tetto then
    raise" _x _tetto_spazio_30mb
muta cancellazione_non_libera "bytes = greatest(0, bytes - public.stageplot_peso(old.data" "bytes = greatest(0, bytes - 0 * public.stageplot_peso(old.data"
muta contatore_leggibile "revoke all on public.stageplot_spazio from public, anon, authenticated;" ""
muta solo_utenti "  v_tetto bigint;
begin
  if tg_op" "  v_tetto bigint;
begin
  if current_user <> 'authenticated' then return new; end if;
  if tg_op" _x _tetto_spazio_30mb
muta planimetria_non_conta "coalesce(octet_length(p_venue), 0)" "0"
muta documento_non_conta "octet_length(p_data::text)::bigint" "0::bigint"
muta cambio_proprietario "      update public.stageplot_spazio set bytes = greatest(0, bytes - v_vecchio) where user_id = old.user_id;
      v_vecchio := 0;" "" _x _tetto_spazio_30mb
muta tetto_non_30 "30::bigint * 1024" "31::bigint * 1024" _x _tetto_spazio_30mb
muta niente_rifiuto "    raise exception using errcode = '54000'," "    raise notice using errcode = '54000',"  _x _tetto_spazio_30mb
muta storico_blocca "    v_tot := v_tot - coalesce(" "    v_tot := v_tot - 0 * coalesce(" _x _tetto_spazio_30mb
muta storico_senza_limite "if v_tot > 40::bigint * 1024 * 1024" "if v_tot > 4000::bigint * 1024 * 1024" _x _tetto_spazio_30mb
muta eccezione_ignorata "returning s.bytes, coalesce(s.tetto, public.stageplot_spazio_tetto()) into v_tot, v_tetto;

  -- il tetto" "returning s.bytes, public.stageplot_spazio_tetto() into v_tot, v_tetto;

  -- il tetto" _x _tetto_spazio_30mb
muta agente_conta_la_cronologia "return v_b - v_h + greatest" "return v_b + greatest" _x _tetto_spazio_30mb
muta agente_ignora_eccezione "coalesce((select s.tetto from public.stageplot_spazio s where s.user_id = \$1), public.stageplot_spazio_tetto())'" "public.stageplot_spazio_tetto()'" _x _tetto_spazio_30mb
exit $RESULT
