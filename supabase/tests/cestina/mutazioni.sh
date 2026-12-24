#!/bin/sh
# Mutazioni del banco SQL di Q7: ognuna rompe UNA regola nella 0123 e il banco deve diventare ROSSO.
# Uso: sh supabase/tests/cestina/mutazioni.sh   (serve Docker; circa 10 secondi a mutazione)
cd "$(dirname "$0")"
REAL="$(cd ../../migrations && pwd)"
T="$(mktemp -d)"; trap 'rm -rf "$T"' EXIT
RESULT=0
muta() {  # nome, testo da cambiare, testo nuovo
  rm -rf "$T/m"; mkdir "$T/m"; cp "$REAL"/*.sql "$T/m/"
  python3 - "$T/m/0123_mcp_cestina_progetto.sql" "$2" "$3" <<'PY'
import sys
p, a, b = sys.argv[1:4]
s = open(p, encoding="utf8").read()
assert s.count(a) == 1, (a, s.count(a))
open(p, "w", encoding="utf8").write(s.replace(a, b))
PY
  if M="$T/m" sh ./banco.sh >/dev/null 2>&1; then echo "$1: VERDE (la mutazione NON è stata vista)"; RESULT=1; else echo "$1: rosso, come deve"; fi
}
muta senza_24_ore "if v_p.created_at < v_ora - interval '24 hours' then return jsonb_build_object('ok', false, 'errore', 'oltre_24_ore'); end if;" ""
muta senza_controllo_editor "if v_p.updated_at is distinct from v_p.created_at or v_p.is_locked is true or v_p.share_token is not null then" "if false then"
muta senza_controllo_blocco " or v_p.is_locked is true" ""
muta senza_controllo_condivisione " or v_p.share_token is not null" ""
muta cancellazione_definitiva "update public.stageplot_projects set deleted_at = v_ora where id = v_p.id and user_id = p_uid and deleted_at is null;" "delete from public.stageplot_projects where id = v_p.id and user_id = p_uid;"
muta senza_controllo_origine "if v_p.creato_da_mcp is not true then" "if false then"
muta senza_titolare "where p.id = p_id and p.user_id = p_uid
     for update;" "where p.id = p_id
     for update;"
muta origine_falsificabile "if current_user in ('anon', 'authenticated', 'service_role', 'authenticator') then" "if false then"
muta crea_non_marca "values (p_uid, coalesce((p_data ->> '_v')::integer, 5), v_titolo, p_data, true)" "values (p_uid, coalesce((p_data ->> '_v')::integer, 5), v_titolo, p_data, false)"
muta non_idempotente "'cestinato_il', v_p.deleted_at, 'gia_nel_cestino', true);" "'cestinato_il', v_p.deleted_at, 'gia_nel_cestino', true) || jsonb_build_object('ok', false);"
muta senza_guardia_consulenza "exception when sqlstate '23503' then" "exception when sqlstate '99999' then"
muta cancello_oauth "array['POST /rpc/mcp_utente_cestina_progetto']" "array['POST /rpc/mcp_altra']"
muta token_senza_apri "v_a := public.mcp_utente_apri();
  if (v_a ->> 'ok')::boolean is not true then return v_a; end if;
  return public.mcp_cestina_per" "v_a := jsonb_build_object('ok', true, 'user_id', auth.uid());
  return public.mcp_cestina_per"
muta cestinato_dell_editor_visibile "if v_p.deleted_at is not null then return jsonb_build_object('ok', false, 'errore', 'non_trovato'); end if;
    return jsonb_build_object('ok', false, 'errore', 'creato_nell_editor');" "return jsonb_build_object('ok', false, 'errore', 'creato_nell_editor');"
muta senza_for_update "where p.id = p_id and p.user_id = p_uid
     for update;" "where p.id = p_id and p.user_id = p_uid;"
muta senza_scheda_app "exists (select 1 from public.stageplot_scheda_storico x where x.project_id = v_p.id and x.fonte = 'app' and x.tipo <> 'riempimento')" "false"
muta riempimento_conta "x.fonte = 'app' and x.tipo <> 'riempimento')" "x.fonte = 'app')"
muta scheda_connettore_conta "x.fonte = 'app' and x.tipo <> 'riempimento')" "x.tipo <> 'riempimento')"
muta senza_reparti "or exists (select 1 from public.stageplot_dept_assign x where x.project_id = v_p.id)" ""
muta senza_contatti "or exists (select 1 from public.stageplot_item_contacts x where x.project_id = v_p.id)" ""
muta senza_richieste "or exists (select 1 from public.sp_requests x where x.project_id = v_p.id)" ""
muta senza_biglietti "or exists (select 1 from public.bgl_eventi x where x.project_id = v_p.id)" ""
muta senza_consulenza_tabella "or exists (select 1 from public.consultation_requests x where x.project_id = v_p.id)" ""
muta senza_orchestre "or exists (select 1 from public.orc_stageplot_links x where x.project_id = v_p.id)" ""
exit $RESULT
