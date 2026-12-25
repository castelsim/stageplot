#!/bin/sh
# Mutazioni del banco sic_6: ognuna rompe UNA cosa nella migrazione e il banco deve diventare ROSSO. Uso: sh supabase/tests/sic6/mutazioni.sh (Docker; IMG=postgres:17)
cd "$(dirname "$0")"
REAL="$(cd ../../migrations && pwd)"
T="$(mktemp -d)"; trap 'rm -rf "$T"' EXIT
RESULT=0
muta() {   # muta NOME VECCHIO NUOVO [N = quante occorrenze ci sono, di serie 1]
  rm -rf "$T/m"; mkdir "$T/m"; cp "$REAL"/*.sql "$T/m/"
  python3 - "$T/m"/*_mcp_sic6_condivisione.sql "$2" "$3" "${4:-1}" <<'PY'
import sys
p, a, b, n = sys.argv[1:5]
s = open(p, encoding="utf8").read(); assert s.count(a) == int(n), (a, s.count(a))
open(p, "w", encoding="utf8").write(s.replace(a, b))
PY
  if M="$T/m" sh ./banco.sh >/dev/null 2>&1; then echo "$1: VERDE (la mutazione NON è stata vista)"; RESULT=1; else echo "$1: rosso, come deve"; fi
}
LV="  if p_azione in ('crea', 'rigenera') and not public.mcp_permesso(v_uid, v_client, null, 'condivisione') then"
muta link_utente_senza_controllo "$LV" "  if false then"
muta link_chiave_senza_controllo "  if p_azione in ('crea', 'rigenera') and not public.mcp_permesso(v_uid, null, p_chiave, 'condivisione') then" "  if false then"
muta rigenera_libera "p_azione in ('crea', 'rigenera')" "p_azione = 'crea'" 2
muta crea_libera_solo_rigenera_chiusa "p_azione in ('crea', 'rigenera')" "p_azione = 'rigenera'" 2
muta leggi_chiusa_come_crea "p_azione in ('crea', 'rigenera')" "p_azione in ('crea', 'rigenera', 'leggi')" 2
muta revoca_chiusa_come_crea "p_azione in ('crea', 'rigenera')" "p_azione in ('crea', 'rigenera', 'revoca')" 2
muta scheda_chiave_telefoni_liberi "  if coalesce(p_telefoni, false) and not public.mcp_permesso(v_uid, null, p_chiave, 'condivisione') then
    return jsonb_build_object('ok', false, 'errore', 'condivisione_non_permessa');
  end if;
  v_r :=" "  v_r :="
muta scheda_utente_telefoni_liberi "  if coalesce(p_telefoni, false) and not public.mcp_permesso(v_uid, v_client, null, 'condivisione') then
    return jsonb_build_object('ok', false, 'errore', 'condivisione_non_permessa');
  end if;
  v_r :=" "  v_r :="
muta eventi_chiave_telefoni_liberi "  if coalesce(p_telefoni, false) and not public.mcp_permesso(v_uid, null, p_chiave, 'condivisione') then
    return jsonb_build_object('ok', false, 'errore', 'condivisione_non_permessa');
  end if;
  return public.pe_eventi_per" "  return public.pe_eventi_per"
muta eventi_utente_telefoni_liberi "  if coalesce(p_telefoni, false) and not public.mcp_permesso(v_uid, v_client, null, 'condivisione') then
    return jsonb_build_object('ok', false, 'errore', 'condivisione_non_permessa');
  end if;
  return public.pe_eventi_per" "  return public.pe_eventi_per"
muta telefoni_controllo_sempre_falso "coalesce(p_telefoni, false) and not" "false and not" 4
muta app_senza_riga_accesa "if not found then return p_tipo = 'aggiunte'; end if;" "if not found then return p_tipo <> 'scrittura'; end if;"
muta colonna_chiavi_accesa_di_serie "add column if not exists condivisione boolean not null default false;
alter table public.mcp_permessi" "add column if not exists condivisione boolean not null default true;
alter table public.mcp_permessi"
muta colonna_permessi_accesa_di_serie "alter table public.mcp_permessi add column if not exists condivisione boolean not null default false;" "alter table public.mcp_permessi add column if not exists condivisione boolean not null default true;"
muta chiave_nuova_accesa "p_aggiunte boolean default true, p_condivisione boolean default false)" "p_aggiunte boolean default true, p_condivisione boolean default true)"
muta riga_nuova_accesa "coalesce(p_aggiunte, true), coalesce(p_condivisione, false))
    on conflict" "coalesce(p_aggiunte, true), coalesce(p_condivisione, true))
    on conflict"
muta permesso_chiave_legge_le_note "when 'scrittura' then c.scrittura when 'condivisione' then c.condivisione else c.aggiunte" "when 'scrittura' then c.scrittura else c.aggiunte"
muta permesso_app_legge_le_note "when 'scrittura' then m.scrittura when 'condivisione' then m.condivisione else m.aggiunte" "when 'scrittura' then m.scrittura else m.aggiunte"
muta tipo_non_riconosciuto "p_tipo not in ('scrittura', 'aggiunte', 'condivisione')" "p_tipo not in ('scrittura', 'aggiunte')"
muta chiave_imposta_ignora_il_campo "condivisione = coalesce(p_condivisione, c.condivisione)" "condivisione = c.condivisione"
muta app_imposta_ignora_il_campo "condivisione = coalesce(p_condivisione, m.condivisione), aggiornato_il" "condivisione = m.condivisione, aggiornato_il"
muta app_imposta_azzera_se_non_nominato "condivisione = coalesce(p_condivisione, m.condivisione), aggiornato_il" "condivisione = coalesce(p_condivisione, false), aggiornato_il"
muta chiave_crea_ignora_il_flag "coalesce(p_aggiunte, true), coalesce(p_condivisione, false)) returning id" "coalesce(p_aggiunte, true), false) returning id"
muta permessi_mie_senza_campo "'aggiunte', m.aggiunte, 'condivisione', m.condivisione," "'aggiunte', m.aggiunte,"
muta chiavi_mie_senza_campo "'aggiunte', c.aggiunte, 'condivisione', c.condivisione)" "'aggiunte', c.aggiunte)"
muta chiavi_mie_senza_rifiuto_token_oauth "declare v_uid uuid := public.mcp_uid_app();   -- come la 0126: il token OAuth è respinto qui dentro (403)" "declare v_uid uuid := auth.uid();"
muta firma_vecchia_resta "drop function if exists public.mcp_chiave_crea(text, boolean, boolean);" "select 1;"
muta grant_a_anon "grant execute on function public.mcp_chiave_crea(text, boolean, boolean, boolean) to authenticated, service_role;" "grant execute on function public.mcp_chiave_crea(text, boolean, boolean, boolean) to anon, authenticated, service_role;"
exit $RESULT
