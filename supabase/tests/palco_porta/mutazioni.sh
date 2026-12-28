#!/bin/sh
# Mutazioni della 0149: ognuna rompe UNA regola e tests.sql deve diventare ROSSO.
# Uso: sh supabase/tests/palco_porta/mutazioni.sh   (serve Docker; circa 10 secondi a mutazione)
cd "$(dirname "$0")"
REAL="$(cd ../../migrations && pwd)"
T="$(mktemp -d)"; trap 'rm -rf "$T"' EXIT
RESULT=0
muta() {  # nome, testo da cambiare (UNA volta; con prefisso @all: ovunque), testo nuovo
  rm -rf "$T/m"; mkdir "$T/m"; cp "$REAL"/*.sql "$T/m/"
  python3 -I - "$(ls "$T"/m/[0-9]*_mcp_${FILE:-porta_modifica}.sql | head -1)" "$2" "$3" <<'PY'
import sys
p, a, b = sys.argv[1:4]
s = open(p, encoding="utf8").read()
tutti = a.startswith("@all:")
a = a[5:] if tutti else a
assert s.count(a) >= 1 and (tutti or s.count(a) == 1), (a, s.count(a))
open(p, "w", encoding="utf8").write(s.replace(a, b))
PY
  [ $? -eq 0 ] || { echo "$1: MUTAZIONE NON APPLICABILE"; RESULT=1; return; }
  if M="$T/m" SOLO=porta sh ./banco.sh >"$T/out" 2>&1; then echo "$1: VERDE (la mutazione NON è stata vista)"; RESULT=1
  else echo "$1: rosso, come deve — $(grep -m1 -E 'ERROR:|FATAL:|^error' "$T/out" | cut -c1-200)"; fi
}
if ! SOLO=porta sh ./banco.sh >/dev/null 2>&1; then echo "la base è ROSSA: mutazioni senza valore"; exit 1; fi
muta interruttore_2_aperto_a_tutti "when 2 then exists (select 1 from public.mcp_abilitati a where a.user_id = p_uid)" "when 2 then true"
muta interruttore_2_chiuso "when 2 then exists (select 1 from public.mcp_abilitati a where a.user_id = p_uid)" "when 2 then false"
muta versione_nuova_non_attivata "if p_nuova is not null and v_era_attiva then v_ndata" "if false then v_ndata"
muta attivata_anche_da_scena_non_attiva "if p_nuova is not null and v_era_attiva then v_ndata" "if p_nuova is not null then v_ndata"
muta scrittura_non_registrata "    if (v_scena_nuova ->> 'id') is not null then" "    if false then"
muta annulla_sopra_il_lavoro_altrui "if public.palco_impronta_variante(v_sc) <> v_w.impronta_dopo then" "if false then"
muta nome_non_contato "coalesce(p_scena ->> 'name', '') || E'\n' || " ""
muta annulla_di_una_chiusa "if public.palco_chiusa(v_old) then return jsonb_build_object('ok', false, 'errore', 'versione_chiusa', 'scena', v_w.scena" "if false then return jsonb_build_object('ok', false, 'errore', 'versione_chiusa', 'scena', v_w.scena"
muta annulla_di_una_esportata "if public.palco_esportata_scena(p_id, v_w.scena, v_old) then" "if false then"
muta versione_superata_ignorata "if exists (select 1 from jsonb_array_elements(v_vars) z where z ->> 'id' <> v_w.scena" "if false and exists (select 1 from jsonb_array_elements(v_vars) z where z ->> 'id' <> v_w.scena"
muta attiva_spostata_anche_se_l_utente_e_altrove "if v_att is null or v_att = v_w.scena or not exists" "if true or not exists"
muta campi_documento_persi "    if v_att = v_w.scena then" "    if false then"
muta annulla_senza_permesso "p_punto, 'chiave', null, public.mcp_permesso(v_uid, null, p_chiave, 'palco'));" "p_punto, 'chiave', null, true);"
muta annulla_due_volte "if v_w.annullata_il is not null then" "if false then"
muta esportazione_ignorata "select public.palco_esportata(p_state) or exists" "select public.palco_esportata(p_state) or false and exists"
muta esportazione_senza_versione "and (e.versione = 0 or public.palco_numero_scena(p_state, 0) in (0, e.versione)))" ")"
muta esportazione_di_altri "select p.data into v_p from public.stageplot_projects p where p.id = p_id and p.user_id = p_uid and" "select p.data into v_p from public.stageplot_projects p where p.id = p_id and"
muta cronologia_senza_nome_app "'applicazione', public.palco_nome_app(h.client)," "'applicazione', null,"
muta tabelle_aperte "execute format('revoke all on table public.%I from public, anon, authenticated', t);" "execute format('grant select on table public.%I to authenticated', t);"
muta interne_aperte "execute format('revoke all on function %s from public, anon, authenticated', f.sg);" "execute format('grant execute on function %s to authenticated', f.sg);"
muta cancello_dimenticato "foreach x in array array['POST /rpc/mcp_utente_palco_annulla','POST /rpc/mcp_utente_palco_esportata'] loop" "foreach x in array array['POST /rpc/mcp_utente_palco_annulla'] loop"
# correzioni della rilettura
muta numero_senza_posizione "return greatest(coalesce(p_pos, 0), 0);" "return 0;"
muta numero_senza_titolo "if m is not null and m[1]::integer between 1 and 999 then" "if false then"
muta segno_legato_alla_posizione "v_v := public.palco_numero_scena(v_sc -> 'state', 0);" "v_v := public.palco_numero_scena(v_sc -> 'state', v_idx + 1);"
muta planimetria_non_copiata "if p_nuova is not null then v_pl := public.palco_venue_copia" "if false then v_pl := public.palco_venue_copia"
muta planimetria_non_contata "      + coalesce(octet_length(v_venue) - octet_length(v_p.venue), 0)) then" ") then"
muta planimetria_non_tolta "if v_w.nata then v_venue := public.palco_venue_togli" "if false then v_venue := public.palco_venue_togli"
muta link_fisso_ignorato "where l.value ->> 'v' = p_scena)" "where false)"
muta link_vecchio_ignorato "select coalesce((p_data ->> 'shareLegacy') = p_scena, false)" "select false"
muta link_vivo_ignorato "where v.project_id = p_project and v.scena = p_scena and v.revocato_il is null)" "where false)"
muta messaggio_senza_ripristino "Per tornare a prima si può ripristinare il punto " "Punto "
muta nome_app_senza_chiave "where c.id = \$1::uuid limit 1" "where c.id::text = \$1 limit 1"
muta annulla_in_sede_con_campi_vecchi "v_docf := public.palco_campi_doc_di(coalesce(v_docf, v_old));" "v_docf := public.palco_campi_doc_di(v_hsc -> 'state');"
muta ripristino_tutto_sopra_le_consegnate "if public.palco_chiusa(v_cur) or public.palco_esportata_scena(p_id, z.val ->> 'id', v_cur) or" "if public.palco_chiusa(v_cur) or"
muta ripristino_riporta_le_consegnate "or public.palco_esportata_scena(p_id, z.val ->> 'id', coalesce(z.val -> 'state', '{}'::jsonb));" "or false;"
muta ripristino_senza_attiva_del_punto "and jsonb_typeof(v_h.data -> 'active') = 'string' then v_nuovo_att" "and false then v_nuovo_att"
muta annulla_senza_quota "if not public.palco_quota_scrittura(p_uid) then return jsonb_build_object('ok', false, 'errore', 'troppe_scritture_palco'); end if;   -- anche l'annulla conta" ""
muta annulla_senza_blocco_riga "p.venue_image::text as venue, (p.share_token is not null) as link into v_p from public.stageplot_projects p
    where p.id = p_id and p.user_id = p_uid and p.deleted_at is null for update;
  if not found then return jsonb_build_object('ok', false, 'errore', 'non_trovato'); end if;
  if not coalesce(p_puo, false) then
    return jsonb_build_object('ok', false, 'errore', 'scrittura_palco_non_permessa', 'messaggio', 'accendi «Modifica il palco» per questa connessione nell''app (App collegate)');
  end if;
  if not public.palco_storico_attivo() then return" "p.venue_image::text as venue, (p.share_token is not null) as link into v_p from public.stageplot_projects p
    where p.id = p_id and p.user_id = p_uid and p.deleted_at is null;
  if not found then return jsonb_build_object('ok', false, 'errore', 'non_trovato'); end if;
  if not coalesce(p_puo, false) then
    return jsonb_build_object('ok', false, 'errore', 'scrittura_palco_non_permessa', 'messaggio', 'accendi «Modifica il palco» per questa connessione nell''app (App collegate)');
  end if;
  if not public.palco_storico_attivo() then return"
# seconda rilettura (A-D)
muta ripristino_toglie_le_condivise " or (public.palco_condivisa_scena(p_id, v_p.data, z.val ->> 'id') and" " or (false and"
muta condivisa_del_punto_non_riportata "and not exists (select 1 from jsonb_array_elements(v_hvars) hn(val) where hn.val ->> 'id' = z.val ->> 'id')) then" ") then"
muta versione_nata_manda_al_ripristino "then ' La versione di prima è ancora nel progetto: basta riaprirla.' else '' end;" "then ' Si può ripristinare tutto.' else '' end;"
muta planimetria_in_formato_2 "r := jsonb_build_object('_venueDoc', 1, 'active', p_a," "r := jsonb_build_object('_venueDoc', 2, 'active', p_a,"
muta troppo_grande_taciuta "return jsonb_build_object('esito', 'troppo_grande')" "return jsonb_build_object('esito', 'assente')"
# 0150 (lotto D): stessa prova, sulla sua migrazione
FILE=palco_stato
muta link_ignorato_in_scrittura "@all:      if public.palco_condivisa_scena(p_id, v_data, v_sid) then" "      if false then"
muta scena_non_risolta "@all:v_sid := coalesce(nullif(public.palco_pulisci(p_scena, 80), ''), case" "v_sid := coalesce(p_scena, case"
muta annulla_sotto_un_link "@all:if found and public.palco_condivisa_scena(p_id, v_data, v_sid) then" "if false then"
muta ripristino_sotto_un_link "@all: and public.palco_condivisa_scena(p_id, v_data, v_sid) then
        perform public.mcp_peso" " and false then
        perform public.mcp_peso"
muta rifiuto_senza_permesso "@all:v_puo and public.palco_scrittura_attiva_per(v_uid)" "public.palco_scrittura_attiva_per(v_uid)"
muta rifiuto_fuori_quota "@all:if not public.palco_quota_scrittura(v_uid) then return" "if false then return"
muta richiesta_non_segnata "@all:set richiesta = p_riassunto ->> 'impronta'" "set richiesta = null"
muta impronta_tagliata "@all:set richiesta = p_riassunto ->> 'impronta'" "set richiesta = left(p_riassunto ->> 'impronta', 1000)"
muta impronta_senza_tetto "@all:if octet_length(p_riassunto ->> 'impronta') > 20000 then" "if false then"
muta impronta_fuori_dallo_spazio "@all:if not public.palco_spazio_ok(v_uid, octet_length(p_riassunto ->> 'impronta')" "if not public.palco_spazio_ok(v_uid, 0 * octet_length(p_riassunto ->> 'impronta')"
muta recenti_senza_punto "'punto', r.punto, 'richiesta', r.richiesta," "'richiesta', r.richiesta,"
muta freschi_potati "@all:w.annullata_il is null and w.fatto_il > now() - interval '15 minutes') for update" "false) for update"
muta cronologia_piena_taciuta "@all:> 41943040 then" "> 419430400000 then"
muta recenti_con_annullate "where w.project_id = p_id and w.annullata_il is null and w.fatto_il > now()" "where w.project_id = p_id and w.fatto_il > now()"
muta recenti_vecchie "w.fatto_il > now() - interval '15 minutes' order by" "w.fatto_il > now() - interval '15 days' order by"
muta richiesta_non_detta "'richiesta', r.richiesta, " ""
muta salvato_sempre_dall_assistente "and h.fonte in ('mcp', 'chiave') and h.quando = v_p.updated_at)" "and h.quando <= v_p.updated_at or true)"
muta formato_vecchio_dimenticato "union all select v from jsonb_path_query(h.data, '\$.items[*]') v" ""
muta id_solo_dal_documento_di_oggi "where h.project_id = p_id and i.val" "where false and i.val"
muta stato_visibile_senza_permesso "v_visibile := v_aperta and coalesce(p_puo, false) and" "v_visibile := v_aperta and"
FILE=
exit $RESULT
