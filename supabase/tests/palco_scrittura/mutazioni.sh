#!/bin/sh
# Mutazioni del banco SQL della porta di scrittura del palco (E2a): ognuna rompe UNA regola nella 0144 e il banco deve diventare ROSSO.
# Uso: sh supabase/tests/palco_scrittura/mutazioni.sh   (serve Docker; circa 10 secondi a mutazione)
cd "$(dirname "$0")"
REAL="$(cd ../../migrations && pwd)"
T="$(mktemp -d)"; trap 'rm -rf "$T"' EXIT
RESULT=0
muta() {  # nome, poi coppie «testo da cambiare (UNA volta; con prefisso @all: ovunque)» «testo nuovo»
  rm -rf "$T/m"; mkdir "$T/m"; cp "$REAL"/*.sql "$T/m/"
  N="$1"; shift
  python3 - "$(ls "$T"/m/[0-9]*_mcp_e2a_porta_palco.sql | head -1)" "$@" <<'PY'
import sys
p = sys.argv[1]; coppie = sys.argv[2:]
s = open(p, encoding="utf8").read()
for a, b in zip(coppie[0::2], coppie[1::2]):
    tutti = a.startswith("@all:")
    a = a[5:] if tutti else a
    assert s.count(a) >= 1 and (tutti or s.count(a) == 1), (a, s.count(a))
    s = s.replace(a, b)
open(p, "w", encoding="utf8").write(s)
PY
  [ $? -eq 0 ] || { echo "$N: MUTAZIONE NON APPLICABILE"; RESULT=1; return; }
  if M="$T/m" sh ./banco.sh >/dev/null 2>&1; then echo "$N: VERDE (la mutazione NON è stata vista)"; RESULT=1; else echo "$N: rosso, come deve"; fi
}
muta interruttore_ignorato_in_scrittura "@all:  if not public.palco_scrittura_attiva() then return jsonb_build_object('ok', false, 'errore', 'scrittura_palco_spenta', 'messaggio', 'la modifica del palco è temporaneamente spenta'); end if;" ""
muta interruttore_acceso_di_serie "'palco_scrittura', 0" "'palco_scrittura', 1"
muta permesso_ignorato_in_scrittura "  if not coalesce(p_puo, false) then
    return jsonb_build_object('ok', false, 'errore', 'scrittura_palco_non_permessa', 'messaggio', 'accendi «Modifica il palco» per questa connessione nell''app (App collegate)');
  end if;
  if not public.palco_storico_attivo() then
    return jsonb_build_object('ok', false, 'errore', 'cronologia_spenta', 'messaggio', 'senza la cronologia del palco non si può annullare: la modifica non è consentita');" "  if false then return null;
  end if;
  if not public.palco_storico_attivo() then
    return jsonb_build_object('ok', false, 'errore', 'cronologia_spenta', 'messaggio', 'senza la cronologia del palco non si può annullare: la modifica non è consentita');"
muta permesso_palco_come_scrittura "when 'palco' then c.palco else c.aggiunte end into v" "when 'palco' then c.scrittura else c.aggiunte end into v"
muta permesso_palco_di_serie_acceso "@all:add column if not exists palco boolean not null default false" "add column if not exists palco boolean not null default true"
muta account_altrui_in_scrittura_e_ripristino "@all:    where p.id = p_id and p.user_id = p_uid and p.deleted_at is null for update;" "    where p.id = p_id and p.deleted_at is null for update;"
muta punto_di_altri_nel_ripristino "from public.stageplot_palco_storico h where h.id = p_punto and h.project_id = p_id and h.user_id = p_uid;" "from public.stageplot_palco_storico h where h.id = p_punto;"
muta conflitto_ignorato "  if v_ver_attuale <> p_versione_scena then" "  if false then"
muta versione_chiusa_ammessa "    if public.palco_chiusa(v_old) then return jsonb_build_object('ok', false, 'errore', 'versione_chiusa', 'messaggio', 'la versione è chiusa: crea" "    if false then return jsonb_build_object('ok', false, 'errore', 'versione_chiusa', 'messaggio', 'la versione è chiusa: crea"
muta versione_esportata_ammessa "    if public.palco_esportata(v_old) then return jsonb_build_object('ok', false, 'errore', 'versione_esportata', 'messaggio', 'la versione è già stata esportata (PDF): crea" "    if false then return jsonb_build_object('ok', false, 'errore', 'versione_esportata', 'messaggio', 'la versione è già stata esportata (PDF): crea"
muta bloccato_ignorato "@all:  if coalesce(v_p.is_locked, false) then return jsonb_build_object('ok', false, 'errore', 'bloccato_progetto', 'messaggio', 'il progetto è bloccato: sbloccalo nell''editor'); end if;
" ""
muta punto_di_sicurezza_non_obbligatorio "@all:    if v_punto is null then raise exception using errcode = 'P0001', message = 'cronologia_non_scritta'; end if;" "    null;"
muta quota_ignorata "@all:  if not public.palco_quota_scrittura(p_uid) then return jsonb_build_object('ok', false, 'errore', 'troppe_scritture_palco'); end if;" ""
muta quota_del_giorno_ignorata "  return v_n <= v_tm and v_g <= v_tg;" "  return v_n <= v_tm;"
muta potatura_account_un_punto_solo "as cs from r where r.rp > 3)" "as cs from r where r.rp > 1)"
muta cancello_oauth_senza_scrivi "'POST /rpc/mcp_utente_palco_leggi','POST /rpc/mcp_utente_palco_scrivi','POST /rpc/mcp_utente_palco_ripristina'" "'POST /rpc/mcp_utente_palco_leggi','POST /rpc/mcp_utente_palco_ripristina'"
muta riservati_non_ripresi_dalla_scena "      if v_old ? v_k then v_base := v_base || jsonb_build_object(v_k, v_old -> v_k); end if;" "      null;"
muta stato_riservato_scrivibile "select array['status','storico','pdfEsportato'," "select array['storico','pdfEsportato',"
muta funzione_interna_aperta_ad_authenticated "    execute format('grant execute on function %s to service_role', f.sg);" "    execute format('grant execute on function %s to service_role, authenticated', f.sg);"
muta ripristino_tocca_le_chiuse "      if public.palco_chiusa(v_cur) or public.palco_esportata(v_cur) then" "      if false then"
exit $RESULT
