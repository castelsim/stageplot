#!/bin/sh
# Mutazioni del banco sic_13: ognuna rompe UNA cosa nella migrazione e il banco deve diventare ROSSO. Uso: sh supabase/tests/sic13/mutazioni.sh (Docker)
cd "$(dirname "$0")"
REAL="$(cd ../../migrations && pwd)"
T="$(mktemp -d)"; trap 'rm -rf "$T"' EXIT
RESULT=0
muta() {   # muta NOME VECCHIO NUOVO
  rm -rf "$T/m"; mkdir "$T/m"; cp "$REAL"/*.sql "$T/m/"
  python3 - "$T/m"/*_sic13_link_vivo_revoca.sql "$2" "$3" <<'PY'
import sys
p, a, b = sys.argv[1:4]
s = open(p, encoding="utf8").read(); assert s.count(a) == 1, a
open(p, "w", encoding="utf8").write(s.replace(a, b))
PY
  if M="$T/m" sh ./banco.sh >/dev/null 2>&1; then echo "$1: VERDE (la mutazione NON è stata vista)"; RESULT=1; else echo "$1: rosso, come deve"; fi
}
muta revoca_solo_link_senza_scena "and (v_sc is null or scena = v_sc);" "and coalesce(scena, '') = coalesce(v_sc, '');"
muta revoca_senza_scena_spegne_tutto_anche_altri_progetti "update public.mcp_link_vivi set revocato_il = now() where project_id = p_id and user_id = p_uid and revocato_il is null and (v_sc is null or scena = v_sc);" "update public.mcp_link_vivi set revocato_il = now() where user_id = p_uid and revocato_il is null and (v_sc is null or scena = v_sc);"
muta revoca_con_scena_spegne_tutto "and (v_sc is null or scena = v_sc);" "and true;"
muta rigenera_senza_spegnere_il_vecchio "  if p_azione = 'rigenera' then   -- la rigenerazione resta sul solo link di quella scena (o di quello che segue la scena attiva)
    update public.mcp_link_vivi set revocato_il = now() where project_id = p_id and user_id = p_uid and revocato_il is null and coalesce(scena, '') = coalesce(v_sc, '');" "  if p_azione = 'rigenera' then
    update public.mcp_link_vivi set revocato_il = now() where false;"
muta rigenera_spegne_tutto "  if p_azione = 'rigenera' then   -- la rigenerazione resta sul solo link di quella scena (o di quello che segue la scena attiva)
    update public.mcp_link_vivi set revocato_il = now() where project_id = p_id and user_id = p_uid and revocato_il is null and coalesce(scena, '') = coalesce(v_sc, '');" "  if p_azione = 'rigenera' then
    update public.mcp_link_vivi set revocato_il = now() where project_id = p_id and user_id = p_uid and revocato_il is null;"
muta nessuna_potatura "if p_azione <> 'leggi' then   -- sic_13" "if false then   -- sic_13"
muta potatura_a_zero_giorni "revocato_il < now() - interval '90 days';" "revocato_il < now() - interval '0 days';"
muta potatura_anche_in_lettura "if p_azione <> 'leggi' then   -- sic_13" "if true then   -- sic_13"
muta quota_account_uguale_al_globale "('render_tetto_vivo_account', 3)" "('render_tetto_vivo_account', 10)"
muta quota_account_condivisa_con_i_disegni "v_k text := 'x:' || p_uid::text;" "v_k text := 'u:' || p_uid::text;"
muta nessun_tetto_per_i_nuovi "if v_nuovo then   -- account creato" "if false then   -- account creato"
muta nuovi_per_sempre "u.created_at > now() - interval '7 days'" "u.created_at > now() - interval '7000 days'"
muta nessun_account_e_nuovo "u.created_at > now() - interval '7 days'" "u.created_at > now() + interval '7 days'"
muta soglia_nuovi_a_un_giorno "u.created_at > now() - interval '7 days'" "u.created_at > now() - interval '1 days'"
muta tetto_nuovi_alto "('render_tetto_vivo_nuovi', 4)" "('render_tetto_vivo_nuovi', 10)"
muta rifiutato_brucia_la_quota "      update public.mcp_render_nuovi set n = n - 1 where giorno = v_giorno and chiave = v_k and n > 0;
      if v_nuovo then update" "      if v_nuovo then update"
muta globale_pieno_non_restituisce_i_nuovi "      if v_nuovo then update public.mcp_render_nuovi set n = n - 1 where giorno = v_giorno and chiave = 'w' and n > 0; end if;" "      null;"
exit $RESULT
