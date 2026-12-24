#!/bin/sh
# Mutazioni del banco sic_5: ognuna rompe UNA cosa nella migrazione e il banco deve diventare ROSSO. Uso: sh supabase/tests/sic5/mutazioni.sh (Docker)
cd "$(dirname "$0")"
REAL="$(cd ../../migrations && pwd)"
T="$(mktemp -d)"; trap 'rm -rf "$T"' EXIT
RESULT=0
# muta NOME FUNZIONE: toglie la chiamata alla guardia dal corpo della funzione indicata (la riga dopo il suo «create or replace function public.NOME»)
muta_funzione() {
  rm -rf "$T/m"; mkdir "$T/m"; cp "$REAL"/*.sql "$T/m/"
  python3 - "$T/m"/*_sic5_rifiuta_token_oauth.sql "$2" <<'PY'
import sys,re
p, fn = sys.argv[1:3]
s = open(p, encoding="utf8").read()
i = re.search(r'create or replace function public\.%s\(' % fn, s, re.I).start()
j = s.index('perform sicurezza.rifiuta_token_oauth();', i)
k = s.find('create or replace function', i + 10)
assert k == -1 or j < k, fn
open(p, "w", encoding="utf8").write(s[:j] + 'null;' + s[j + len('perform sicurezza.rifiuta_token_oauth();'):])
PY
  if M="$T/m" sh ./banco.sh >/dev/null 2>&1; then echo "$1: VERDE (la mutazione NON è stata vista)"; RESULT=1; else echo "$1: rosso, come deve"; fi
}
for f in orc_invite orc_quote_send orc_invitation_action orc_invitation_relink orc_reconfirm_request orc_musician_purge orc_team_delete bgl_elimina orc_export_my_data orc_request_deletion orc_add_member_by_email inv_membro_aggiungi orc_set_member_role bgl_annulla bgl_sposta orc_import_musicians; do
  muta_funzione "senza_guardia_$f" "$f"
done
# la guardia che non rifiuta più (corpo vuoto) e quella che guarda il claim sbagliato
muta_guardia() {
  rm -rf "$T/m"; mkdir "$T/m"; cp "$REAL"/*.sql "$T/m/"
  python3 - "$T/m"/*_sic5_rifiuta_token_oauth.sql "$2" "$3" <<'PY'
import sys
p, a, b = sys.argv[1:4]
s = open(p, encoding="utf8").read(); assert s.count(a) == 1, a
open(p, "w", encoding="utf8").write(s.replace(a, b))
PY
  if M="$T/m" sh ./banco.sh >/dev/null 2>&1; then echo "$1: VERDE (la mutazione NON è stata vista)"; RESULT=1; else echo "$1: rosso, come deve"; fi
}
muta_guardia chiavi_mie_senza_mcp_uid_app "v_uid uuid := public.mcp_uid_app();
begin
  if v_uid is null or not exists (select 1 from public.mcp_abilitati" "v_uid uuid := auth.uid();
begin
  if v_uid is null or not exists (select 1 from public.mcp_abilitati"
muta_guardia sonda_aperta_a_authenticated "sic_cancello_attivo() to service_role;" "sic_cancello_attivo() to service_role, authenticated;"
muta_guardia sonda_config_sbagliata "'pgrst.db_pre_request=sicurezza.oauth_cancello' = any" "'pgrst.db_pre_request=sicurezza.altro' = any"
muta_guardia claim_sbagliato "? 'client_id', false" "? 'client_idX', false"
muta_guardia revoca_senza_mcp_uid_app "v_uid uuid := public.mcp_uid_app(); v_n integer;" "v_uid uuid := auth.uid(); v_n integer;"
exit $RESULT
