#!/bin/sh
# Mutazioni del banco SQL della cronologia del palco (E1): ognuna rompe UNA regola nella 0127 e il banco deve diventare ROSSO.
# Uso: sh supabase/tests/palco/mutazioni.sh   (serve Docker; circa 15 secondi a mutazione)
cd "$(dirname "$0")"
REAL="$(cd ../../migrations && pwd)"
T="$(mktemp -d)"; trap 'rm -rf "$T"' EXIT
RESULT=0
muta() {  # nome, poi coppie «testo da cambiare (UNA volta; con prefisso @all: ovunque)» «testo nuovo»
  rm -rf "$T/m"; mkdir "$T/m"; cp "$REAL"/*.sql "$T/m/"
  N="$1"; shift
  python3 - "$(ls "$T"/m/[0-9]*_palco_storico.sql | head -1)" "$@" <<'PY'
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
muta interruttore_ignorato_dal_trigger "    if not public.palco_storico_attivo() then return null; end if;   -- spento (di serie): né copia né potatura" ""
muta interruttore_ignorato_dalla_lettura "  if not public.palco_storico_attivo() then return jsonb_build_object('ok', false, 'errore', 'cronologia_spenta'); end if;" ""
muta interruttore_acceso_di_serie "values ('palco_storico', 0) on conflict" "values ('palco_storico', 1) on conflict"
muta senza_regola_10_minuti "if v_ult.id is not null and v_fonte = 'app' and v_ult.fonte = 'app' and v_ult.quando > now() - interval '10 minutes' then return null; end if;" ""
muta editor_dopo_agente_non_scrive "and v_fonte = 'app' and v_ult.fonte = 'app' and v_ult.quando" "and v_fonte = 'app' and v_ult.quando"
muta agente_con_soglia "and v_fonte = 'app' and v_ult.fonte = 'app' and v_ult.quando" "and v_ult.fonte = 'app' and v_ult.quando"
muta senza_impronta "if v_ult.id is not null and v_ult.impronta = v_imp then return null; end if;" ""
muta errore_fa_fallire_il_salvataggio "exception when query_canceled or others then" "exception when no_data_found then"
muta trigger_before "create trigger palco_storico after update of data" "create trigger palco_storico before update of data"
muta senza_ultimi_20 "and (r.rn <= 20 or r.tipo" "and (r.rn <= 1 or r.tipo"
muta senza_ultimi_3 "(r.rn <= 3 or (r.quando" "(r.rn <= 0 or (r.quando"
muta ultimi_3_contano_nel_tetto "(k2.rn > 3 and (k2.n_tenuti" "(k2.rn > 0 and (k2.n_tenuti"
muta senza_tetto_80 "k2.n_tenuti > 80 or" "k2.n_tenuti > 8000 or"
muta senza_tetto_mb "k2.cum > 31457280" "k2.cum > 3145728000"
muta senza_30_giorni "(r.quando > now() - interval '30 days' and (r.rn" "(true and (r.rn"
muta senza_ultimo_del_giorno " or r.rg = 1" ""
muta senza_tetto_account "<= 31457280 then return 0; end if;" "<= 31457280000 then return 0; end if;"
muta account_non_tiene_un_punto_per_progetto "as cs from r where r.rp > 1)" "as cs from r)"
muta pota_fermi_senza_account "having sum(h.byte) > 31457280 order by" "having sum(h.byte) > 31457280000 order by"
muta pota_non_nel_trigger "      perform public.palco_storico_pota_progetto(old.id);
" ""
muta nessun_tetto_50_letti "coalesce(p_quante, 20), 1), 50)" "coalesce(p_quante, 20), 1), 5000)"
muta lock_senza_skip_locked_ne_timeout "@all: for update skip locked" "" "@all: set lock_timeout = '200ms' as" " as"
muta lock_senza_sottoblocco "@all: for update skip locked" "" "exception when lock_not_available or query_canceled or others then" "exception when no_data_found then"
muta rls_proprietario_aperta "for select to authenticated using ((select auth.uid()) = user_id);" "for select to authenticated using (true);"
muta senza_cancello_oauth "as restrictive for all to authenticated
      using (not coalesce((select auth.jwt()) ? 'client_id', false)) with check (not coalesce((select auth.jwt()) ? 'client_id', false))\$f\$, t);
  end loop;
end \$\$;
grant select" "as restrictive for all to anon
      using (not coalesce((select auth.jwt()) ? 'client_id', false)) with check (not coalesce((select auth.jwt()) ? 'client_id', false))\$f\$, t);
  end loop;
end \$\$;
grant select"
muta punti_modificabili "raise exception 'la cronologia del palco non si modifica' using errcode = '42501';" "return new;"
muta il_documento_esce "'riassunto', h.riassunto - 'scene' - 'elementi_per_scena') order by h.id desc)" "'riassunto', h.riassunto - 'scene' - 'elementi_per_scena', 'data', h.data) order by h.id desc)"
muta impronta_senza_campo_documento "'organicoOrdine','titolo','luogo'" "'organicoOrdine','luogo'"
muta cronologia_del_cestino "where p.id = p_id and p.user_id = p_uid and p.deleted_at is null;
  if not found then return jsonb_build_object('ok', false, 'errore', 'non_trovato'); end if;
  select count(*) into v_tot" "where p.id = p_id and p.user_id = p_uid;
  if not found then return jsonb_build_object('ok', false, 'errore', 'non_trovato'); end if;
  select count(*) into v_tot"
muta cronologia_di_altri "where p.id = p_id and p.user_id = p_uid and p.deleted_at is null;
  if not found then return jsonb_build_object('ok', false, 'errore', 'non_trovato'); end if;
  select count(*) into v_tot" "where p.id = p_id and p.deleted_at is null;
  if not found then return jsonb_build_object('ok', false, 'errore', 'non_trovato'); end if;
  select count(*) into v_tot"
muta fonte_inventata "if v_fonte not in ('app', 'mcp', 'chiave') then v_fonte := 'app'; end if;" ""
muta stato_chiuso_come_bozza "in ('', 'bozza') then 'bozza'" "in ('') then 'bozza'"
muta esportata_senza_pdf "coalesce((jsonb_typeof(v.val #> '{state,pdfEsportato}') = 'object')
                   or (" "coalesce((false)
                   or ("
muta pulizia_senza_potatura "begin pp := public.palco_storico_pota(); exception when others then pp := -1; end;" "pp := 0;"
muta ripristino_come_agente "when current_setting('stageplot.tipo', true) = 'ripristino' then 'ripristino' else" "when false then 'ripristino' else"
exit $RESULT
