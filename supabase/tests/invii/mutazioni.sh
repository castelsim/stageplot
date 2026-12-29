#!/bin/sh
# Mutazioni del banco SQL degli invii: ognuna rompe UNA regola nella 0151 e il banco deve diventare ROSSO.
# Uso: sh supabase/tests/invii/mutazioni.sh   (serve Docker)
cd "$(dirname "$0")"
REAL="$(cd ../../migrations && pwd)"
T="$(mktemp -d)"; trap 'rm -rf "$T"' EXIT
RESULT=0
muta() {  # nome, testo da cambiare, testo nuovo
  rm -rf "$T/m"; mkdir "$T/m"; cp "$REAL"/*.sql "$T/m/"
  python3 - "$(ls "$T"/m/${MFILE:-*_invii.sql})" "$2" "$3" <<'PY'
import sys
p, a, b = sys.argv[1:4]
s = open(p, encoding="utf8").read()
assert s.count(a) >= 1, a
open(p, "w", encoding="utf8").write(s.replace(a, b, 1))
PY
  [ $? -eq 0 ] || { echo "$1: MUTAZIONE NON APPLICABILE"; RESULT=1; return; }
  if M="$T/m" sh ./banco.sh >/dev/null 2>&1; then echo "$1: VERDE (la mutazione NON è stata vista)"; RESULT=1; else echo "$1: rosso, come deve"; fi
}
muta lettura_di_tutti "create policy \"invii: lettura del proprietario\" on public.stageplot_invii for select to authenticated using ((select auth.uid()) = user_id);" "create policy \"invii: lettura del proprietario\" on public.stageplot_invii for select to authenticated using (true);"
muta progetto_di_altri "p.id = p_id and p.user_id = v_uid and p.deleted_at is null" "p.id = p_id and p.deleted_at is null"
muta interruttore_ignorato "if not public.invii_attivo() then return 'invii_spenti'; end if;" ""
muta oauth_ammesso "if coalesce((select auth.jwt()) ? 'client_id', false) then return 'solo_app'; end if;" ""
muta scrittura_diretta "grant select on table public.stageplot_impronte, public.stageplot_invii to authenticated;" "grant select, insert, update, delete on table public.stageplot_impronte, public.stageplot_invii to authenticated;"
muta chiave_in_piu "if k not in ('v', 'pal', 'el', 'ped', 'n', 'can', 'mix', 'mic', 'items') then return null; end if;" ""
muta etichetta_ammessa "elsif x.key not in ('x', 'y', 'w', 'd', 'h') or jsonb_typeof(x.value) <> 'number' then return null;" "elsif false then return null;"
muta contatti_ammessi "if public.sp_ha_contatti(v_a) or public.sp_ha_contatti(v_n) then" "if false then"
muta copia_non_tolta "delete from public.stageplot_impronte m where m.id = v_r.impronta_id and" "delete from public.stageplot_impronte m where false and"
muta pulizia_di_tutto "where m.esportata_il < now() - interval '30 days' and not exists" "where m.esportata_il < now() - interval '30 days' or not exists"
muta tetto_righe ">= 200 then return jsonb_build_object('ok', false, 'errore', 'troppe')" ">= 100000 then return jsonb_build_object('ok', false, 'errore', 'troppe')"
muta lettura_spenta_di_altri "where p.id = p_id and p.user_id = auth.uid() and p.deleted_at is null) then v_spento" "where p.id = p_id and p.deleted_at is null) then v_spento"
muta tetto_15mb ">= 15000000 then" ">= 1500000000 then"
muta tetto_compresso "octet_length(m.dati::text)" "pg_column_size(m.dati)"
muta cestino_spento "where p.id = p_id and p.user_id = auth.uid() and p.deleted_at is null) then v_spento" "where p.id = p_id and p.user_id = auth.uid()) then v_spento"
muta copia_di_altri "where m.id = p_impronta and m.project_id = p_id;
  if v_d is null" "where m.id = p_impronta;
  if v_d is null"
muta tetto_stretto "pg_column_size(p) > 400000 then return null; end if;" "pg_column_size(p) > 60000 then return null; end if;"
muta account_dimenticato "     and not exists (select 1 from public.stageplot_impronte where user_id = p_uid)
     and not exists (select 1 from public.stageplot_invii where user_id = p_uid)
" ""
muta2() { MFILE='*_invii_fogli.sql' muta "$@"; }
muta2 fogli_sempre_accesi "if not public.invii_fogli_attivi() then" "if false then"
muta2 foglio_chiave_in_piu "if k not in ('v', 'orari', 'h', 'h2', 'hm', 'sc', 'ver', 'ri', 'tel', 'piu', 'palco') then return null; end if;" ""
muta2 foglio_contatti "and public.sp_ha_contatti(regexp_replace(c.value" "and false and public.sp_ha_contatti(regexp_replace(c.value"
muta2 foglio_testo_libero "if x.key in ('g', 'o') and" "if false and"
muta3() { MFILE='*_invii_scaletta.sql' muta "$@"; }
muta3 scaletta_sempre_accesa "if not public.invii_scaletta_attiva() then" "if false then"
muta3 scaletta_chiave_in_piu "if k not in ('v', 'da', 'f', 'righe', 'piu') then return null; end if;" ""
muta3 scaletta_testo_in_riga "if x.key not in ('k', 'n', 'h', 'c', 'x') then return null; end if;" ""
muta3 scaletta_nome_al_posto_impronta "or (x.value #>> '{}') !~ '^[0-9a-f]{16}\$') then return null; end if;" ") then return null; end if;"
muta3 scaletta_numero_lungo "or (r.v ->> 'n') !~ '^[0-9]{1,3}\$'" ""
exit $RESULT
