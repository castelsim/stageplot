#!/bin/sh
# Mutazioni del banco della condivisione: ognuna toglie UNA condizione dalla migrazione e il banco deve diventare ROSSO. Prima, il banco sulla migrazione vera dev'essere verde.
# Uso: sh supabase/tests/condivisi/mutazioni.sh [nome]   (serve Docker)   ·   PARTE=0/3 = solo una parte su tre, per lanciarle insieme
cd "$(dirname "$0")"
REAL="$(cd ../../migrations && pwd)"; SOLO="$1"
T="$(mktemp -d)"; trap 'rm -rf "$T"' EXIT
RESULT=0; TOT=0; VISTE=0; NUM=0; QUALE="${PARTE%%/*}"; QUANTE="${PARTE##*/}"
sh ./banco.sh >/dev/null 2>&1 || { echo "base ROSSA: le mutazioni non dicono niente"; exit 1; }
muta() {  # nome, testo da cambiare, testo nuovo   (CORSE=1 = serve la prova in parallelo)
  [ -n "$SOLO" ] && [ "$SOLO" != "$1" ] && return
  [ -n "${DA_INVITI:-}" ] && [ -z "${INVITI:-}" ] && return   # DA_INVITI=1 = solo quelle della 0166
  NUM=$((NUM+1)); [ -n "$QUANTE" ] && [ $((NUM % QUANTE)) -ne "$QUALE" ] && return
  TOT=$((TOT+1)); rm -rf "$T/m"; mkdir "$T/m"; cp "$REAL"/*.sql "$T/m/"
  # una funzione riscritta dalla 0163 si muta lì: è quella che gira
  # INVITI=1: la mutazione è della 0166 (ha righe uguali a quelle della 0161, quindi lo si dice)
  python3 - "$(ls "$T"/m/*_condivisi_anteprima.sql)" "$(ls "$T"/m/*_condivisi.sql)" "$2" "$3" "$([ -n "${INVITI:-}" ] && ls "$T"/m/*_condivisi_inviti.sql)" <<'PY'
import sys
nuova, prima, a, b, inviti = sys.argv[1:6]
p = inviti or (nuova if a in open(nuova, encoding="utf8").read() else prima)
s = open(p, encoding="utf8").read()
assert a in s, a
open(p, "w", encoding="utf8").write(s.replace(a, b, 1))
PY
  [ $? -eq 0 ] || { echo "$1: MUTAZIONE NON APPLICABILE"; RESULT=1; return; }
  if [ -n "${CORSE:-}" ]; then S=""; else S=1; fi
  if SVELTO="$S" M="$T/m" sh ./banco.sh >"$T/log" 2>&1; then echo "$1: VERDE (la mutazione NON è stata vista)"; RESULT=1
  else VISTE=$((VISTE+1)); echo "$1: rosso, come deve · $(grep -m1 ERROR "$T/log" | cut -c1-110)"; fi
}
# appartenenza
muta membro_senza_utente "where c.project_id = p_progetto and c.user_id = p_utente and c.stato = 'attivo'
       and p.deleted_at is null" "where c.project_id = p_progetto and c.stato = 'attivo'
       and p.deleted_at is null"
muta riga_senza_membro "and c.stato = 'attivo' and public.cnd_membro(p_uid, p_progetto))" "and c.stato = 'attivo')"
muta riga_senza_stato "where c.project_id = p_progetto and c.user_id = p_uid and c.stato = 'attivo' and public.cnd_membro(p_uid, p_progetto))" "where c.project_id = p_progetto and c.user_id = p_uid limit 1)"
muta membro_cestino "and p.deleted_at is null and public.cnd_attivo_per(p.user_id))
\$\$;

-- la gemella" "and public.cnd_attivo_per(p.user_id))
\$\$;

-- la gemella"
muta membro_interruttore "and p.deleted_at is null and public.cnd_attivo_per(p.user_id))
\$\$;

-- la gemella" "and p.deleted_at is null)
\$\$;

-- la gemella"
muta interruttore_di_chi_guarda "and p.deleted_at is null and public.cnd_attivo_per(p.user_id))
\$\$;

-- la gemella" "and p.deleted_at is null and public.cnd_attivo_per(p_utente))
\$\$;

-- la gemella"
muta membro_fuori_elenco "select p_utente is not null and public.cnd_attivo_per(p_utente) and exists (
    select 1 from public.stageplot_condivisi c join public.stageplot_projects p on p.id = c.project_id
     where c.project_id" "select p_utente is not null and exists (
    select 1 from public.stageplot_condivisi c join public.stageplot_projects p on p.id = c.project_id
     where c.project_id"
muta invitato_fuori_elenco "select p_utente is not null and public.cnd_attivo_per(p_utente) and exists (
    select 1 from public.stageplot_condivisi c join public.stageplot_projects p on p.id = c.project_id join auth.users" "select p_utente is not null and exists (
    select 1 from public.stageplot_condivisi c join public.stageplot_projects p on p.id = c.project_id join auth.users"
muta invita_fuori_elenco "and not exists (select 1 from auth.users u where lower(u.email) = v_email and public.cnd_attivo_per(u.id))" "and false"
muta invita_basta_un_account "where lower(u.email) = v_email and public.cnd_attivo_per(u.id))" "where lower(u.email) = v_email)"
muta prova_aperta_a_tutti "when 2 then exists (select 1 from public.stageplot_condivisi_prova a where a.user_id = p_uid)" "when 2 then true"
muta nasce_acceso "values ('condivisi', 0)" "values ('condivisi', 1)"
muta invito_non_confermato "u.email_confirmed_at is not null and " ""
muta invito_scaduto "c.stato = 'invitato' and c.scade_il > now()
       and u.email" "c.stato = 'invitato'
       and u.email"
muta invito_altro_indirizzo "and lower(u.email) = c.email" ""
muta rispondi_altro_indirizzo "if v_mia is distinct from v_c.email then return jsonb_build_object('ok', false, 'errore', 'altro_indirizzo'); end if;" ""
muta rispondi_senza_invitato "if not public.cnd_invitato(v_uid, p_id) then return jsonb_build_object('ok', false, 'errore', 'non_trovato'); end if;" ""
muta rispondi_a_chiuso "if v_c.stato <> 'invitato' or v_c.scade_il <= now() then" "if v_c.scade_il <= now() then"
muta titolare_si_accetta "(v_c.titolare = v_uid or exists" "(exists"
muta doppia_persona "or exists (select 1 from public.stageplot_condivisi c where c.project_id = v_c.project_id and c.user_id = v_uid and c.stato = 'attivo')" ""
# prova come
muta come_di_altri "and p.user_id = p_uid and p.deleted_at is null and public.cnd_attivo_per(p_uid)" "and p.deleted_at is null and public.cnd_attivo_per(p.user_id)"
muta come_altro_progetto "where c.id = p_come and c.project_id = p_progetto and" "where c.id = p_come and"
muta come_chiuso "and (c.stato = 'attivo' or (c.stato = 'invitato' and c.scade_il > now())))
    end" ")
    end"
# porte del titolare
muta invita_progetto_di_altri "where p.id = p_id and p.user_id = v_uid and p.deleted_at is null) then return" "where p.id = p_id and p.deleted_at is null) then return"
muta cambia_di_altri "where c.id = p_id and p.user_id = v_uid and p.deleted_at is null;" "where c.id = p_id and p.deleted_at is null;"
muta cambia_chiuso "and (c.stato = 'attivo' or (c.stato = 'invitato' and c.scade_il > now())) returning c.versione" "returning c.versione"
muta togli_di_altri "where p.id = c.project_id and p.user_id = v_uid)" "where p.id = c.project_id)"
muta chi_di_altri "where p.id = p_progetto and p.user_id = v_uid and p.deleted_at is null;" "where p.id = p_progetto and p.deleted_at is null;"
muta esci_altrui "where c.project_id = p_progetto and c.user_id = v_uid and c.stato = 'attivo' returning" "where c.project_id = p_progetto and c.stato = 'attivo' returning"
muta sei_tu "then return jsonb_build_object('ok', false, 'errore', 'sei_tu'); end if;" "then null; end if;"
muta tetto_venti "and c.stato in ('invitato', 'attivo')) >= 20" "and c.stato in ('invitato', 'attivo')) >= 2000"
muta tetto_giorno "interval '1 day') >= 30 then" "interval '1 day') >= 3000 then"
muta scaduti_non_segnati "where c.project_id = p_id and c.stato = 'invitato' and c.scade_il <= now() returning c.id)" "where false returning c.id)"
muta link_non_contati "select (select count(*) from public.stageplot_projects p where p.id = v_prog and p.share_token is not null)" "select 0"
muta parti_libere "or not p <@ array['palco', 'orari', 'scaletta', 'nomi', 'note', 'pasti', 'logistica']::text[] or p" "or p"
# che cosa esce
muta palco_spento_esce "'state', case when v_palco then z.v -> 'state' else" "'state', case when true then z.v -> 'state' else"
muta planimetria_esce "case when v_palco then c.venue_image end" "c.venue_image"
muta sezioni_tutte "and s.sezione = any(array_remove(" "and s.sezione <> all(array_remove("
muta orari_sempre "case when 'orari' = any(c.parti) then 'convocazioni' end" "'convocazioni'"
muta segno_senza_scheda "coalesce(s.revisione, -1), " ""
muta segno_senza_versione "c.id, c.versione, " "c.id, "
muta evento_della_versione_aperta "public.cnd_evento(public.cnd_scelta(p.data, m.ancora, m.ancora_gruppo) -> 'stato'," "public.cnd_evento(public.ev_stato_attivo(p.data),"
muta ripiego_silenzioso "g := coalesce(g, p_gruppo, '');" "g := coalesce(g, public.cnd_gruppo(p_doc -> 'variants' -> 0, 0));"
muta titolo_grezzo "'titolo', public.cnd_testo(p.title, 120), 'livello', m.livello" "'titolo', p.title, 'livello', m.livello"
muta luogo_grezzo "'luogo', public.cnd_testo(p_stato ->> 'luogo', 120)" "'luogo', p_stato ->> 'luogo'"
# permessi
muta tabelle_aperte "execute format('revoke all on table public.%I from public, anon, authenticated, service_role', t);" "execute format('revoke all on table public.%I from public, anon', t);"
muta registro_scrivibile "execute format('revoke all on table public.%I from public, anon, authenticated, service_role', t);" "execute format('revoke all on table public.%I from public, anon, authenticated', t);"
muta senza_rls "execute format('alter table public.%I enable row level security', t);" ""
muta funzioni_aperte "execute format('revoke all on function %s from public, anon, authenticated, service_role', f.firma);" "execute format('revoke all on function %s from anon', f.firma);"
muta dati_agli_utenti "elsif f.proname in ('cnd_dati', 'cnd_segno', 'cnd_pota') then execute format('grant execute on function %s to service_role', f.firma);" "elsif f.proname in ('cnd_dati', 'cnd_segno', 'cnd_pota') then execute format('grant execute on function %s to service_role, authenticated', f.firma);"
muta oauth_ammesso "public.cnd_miei_per(public.mcp_uid_app())" "public.cnd_miei_per(auth.uid())"
# account e pulizie
muta account_tolto "create trigger cnd_account_tolto before update of user_id" "create trigger cnd_account_tolto before update of ancora"
muta account_dimenticato "     and not exists (select 1 from public.stageplot_condivisi where user_id = p_uid)
" ""
muta titolo_dei_dati "'titolo', public.cnd_testo(c.title, 120), 'livello'" "'titolo', c.title, 'livello'"
muta pota_gli_aperti "where c.stato in ('rifiutato', 'tolto', 'uscito', 'scaduto') and c.chiuso_il" "where c.chiuso_il"
muta pota_subito "and c.chiuso_il < now() - interval '30 days' and" "and"
muta pulizia_non_chiama "cn := public.cnd_pota();" "cn := 0;"
# rilettura indipendente (29/12)
muta secondo_invito_aperto "if v_c.titolare <> v_uid then
      update" "if false then
      update"
muta note_con_fonte "((z.v - 'fonte') - 'note' order by z.o)" "(z.v - 'note' order by z.o)"
muta note_con_commento "((z.v - 'fonte') - 'note' order by z.o)" "(z.v - 'fonte' order by z.o)"
muta note_di_un_altro_testo "and public.sp_tronca_md(public.sp_scaletta_md(v_sc, v_org), 'scaletta') = v_sez ->> 'scaletta' then" "then"
muta note_sempre "v_note boolean := false" "v_note boolean := true"
muta testo_cifre "  if w ~ '[0-9](?:[^[:alnum:]×]{0,3}[0-9]){6,}' then return null; end if;" ""
muta testo_date_perse "  w := regexp_replace(v, " "  w := v || regexp_replace(v, "
muta testo_domini "  v := regexp_replace(v, '\\m[a-z0-9-]+(?:\\.[a-z0-9-]+)*\\.[a-z]{2,24}[/?#]" "  w := regexp_replace(v, '\\m[a-z0-9-]+(?:\\.[a-z0-9-]+)*\\.[a-z]{2,24}[/?#]"
muta testo_codici "|targ[ah]e?|password|psw|pwd|allerg[a-z]*" ""
muta testo_pin "or v ~* '\\m(?:pin|cod|" "or v ~* '\\m(?:pinx|codx|"
muta note_spente "v_note and 'note' = any(c.parti)" "v_note"
muta solo_note "p <@ array['nomi', 'note']::text[]" "p <@ array['nomi']::text[]"
muta testo_porte "(?:porta|portone|" "(?:portax|portonex|"
muta testo_giorni_veri "(?:[1-9]|[12][0-9]|3[01])(?:, ?" "[0-9]{1,2}(?:, ?"
muta testo_serrature "|\\m(?:cancello|allarme" "|\\m(?:cancellox|allarme"
muta testo_targa_vecchia "or v ~ '\\m[A-Z]{2} ?[0-9]{5,6}\\M'" ""
muta testo_anni_attaccati "'(?<![0-9][^[:alnum:]]{0,3})\\m(?:[0-9]{1,2} [0-9]{1,2} 20" "'\\m(?:[0-9]{1,2} [0-9]{1,2} 20"
muta testo_targa "[ ./-]?[0-9]{3}[ ./-]?[a-z]{2}" "[0-9]{3}[a-z]{2}"
muta togli_senza_conto "'inviti_aperti', (select count(*)" "'inviti_apertix', (select count(*)"
# corse
CORSE=1
muta corsa_ventunesimo "  perform pg_advisory_xact_lock(hashtextextended('cnd-account:' || v_uid::text, 0));
  perform pg_advisory_xact_lock(hashtextextended('cnd:' || p_id::text, 0));
" ""
muta corsa_accetta "  perform pg_advisory_xact_lock(hashtextextended('cnd:' || v_c.project_id::text, 0));
" ""
# anteprima prima dell'invito (0163)
muta anteprima_a_tutti "p.id = p_progetto and p.user_id = p_uid and p.deleted_at is null;
  if not found then return jsonb_build_object('ok', false, 'errore', 'non_trovato'); end if;
  if p_come is not null" "p.id = p_progetto and p.deleted_at is null;
  if not found then return jsonb_build_object('ok', false, 'errore', 'non_trovato'); end if;
  if p_come is not null"
muta anteprima_cestino "p.id = p_progetto and p.user_id = p_uid and p.deleted_at is null;
  if not found then return jsonb_build_object('ok', false, 'errore', 'non_trovato'); end if;
  if p_come is not null" "p.id = p_progetto and p.user_id = p_uid;
  if not found then return jsonb_build_object('ok', false, 'errore', 'non_trovato'); end if;
  if p_come is not null"
muta anteprima_spenta "v_parti is null or not public.cnd_attivo_per(p_uid)" "v_parti is null"
muta anteprima_parti_libere "v_parti text[] := public.cnd_parti(p_parti); v_doc jsonb; v_a jsonb; v_i integer; c record;
begin
  if p_uid is null" "v_parti text[] := coalesce(p_parti, '{palco}'); v_doc jsonb; v_a jsonb; v_i integer; c record;
begin
  if p_uid is null"
muta anteprima_senza_invito "c.livello, v_parti, c.ancora, c.ancora_gruppo, 'anteprima'" "c.livello, v_parti, v_doc ->> 'active', '', 'anteprima'"
muta invito_senza_impronta "if p_visto is not null and p_visto is distinct from public.cnd_visto(p_id, v_a ->> 'id', v_parti)" "if false"
muta cambia_senza_impronta "if p_visto is not null and p_visto is distinct from public.cnd_visto(v_prog, v_anc, v_parti)" "if false"
muta impronta_senza_salvataggio "p.id, extract(epoch from p.updated_at), coalesce(s.revisione, -1)" "p.id, coalesce(s.revisione, -1)"
muta impronta_senza_scheda "extract(epoch from p.updated_at), coalesce(s.revisione, -1)," "extract(epoch from p.updated_at),"
muta impronta_senza_spazi "z.spazio || z.versione, ',' order by z.spazio) from public.stageplot_spazi z where z.project_id = p.id" "z.spazio, ',' order by z.spazio) from public.stageplot_spazi z where z.project_id = p.id"
muta impronta_senza_versione "where z.project_id = p.id), ''), coalesce(p_ancora, '')," "where z.project_id = p.id), ''),"
muta impronta_senza_parti ", array_to_string(p_parti, ','))" ")"
muta titolo_al_browser "jsonb_agg((z.x - 'titolo') - 'luogo' order by z.o)" "jsonb_agg(z.x - 'luogo' order by z.o)"
muta luogo_al_browser "jsonb_agg((z.x - 'titolo') - 'luogo' order by z.o)" "jsonb_agg(z.x - 'titolo' order by z.o)"
muta titoli_grezzi_agli_utenti "if f.proname in ('cnd_miei', 'cnd_chi', 'cnd_invita', 'cnd_cambia') then" "if f.proname in ('cnd_miei', 'cnd_miei_per', 'cnd_chi', 'cnd_invita', 'cnd_cambia') then"
muta impronta_agli_utenti "if f.proname in ('cnd_miei', 'cnd_chi', 'cnd_invita', 'cnd_cambia') then" "if f.proname in ('cnd_miei', 'cnd_visto', 'cnd_chi', 'cnd_invita', 'cnd_cambia') then"
muta ritorno_incompleto "--     public.cnd_invita(uuid, text, text, text[], text), public.cnd_cambia(uuid, text, text[], text);" "--     public.cnd_invita(uuid, text, text, text[], text);"
muta anteprima_agli_utenti "if f.proname in ('cnd_miei', 'cnd_chi', 'cnd_invita', 'cnd_cambia') then" "if f.proname in ('cnd_miei', 'cnd_chi', 'cnd_invita', 'cnd_cambia', 'cnd_anteprima') then"
muta corpo_agli_utenti "if f.proname in ('cnd_miei', 'cnd_chi', 'cnd_invita', 'cnd_cambia') then" "if f.proname in ('cnd_miei', 'cnd_chi', 'cnd_invita', 'cnd_cambia', 'cnd_corpo') then"
muta anteprima_altra_versione "return public.cnd_corpo(p_progetto, 'guarda', v_parti, v_a ->> 'id'," "return public.cnd_corpo(p_progetto, 'guarda', v_parti, null,"
muta nome_prima_di_accettare "'nome', case when c.stato = 'attivo' then public.cnd_titolare(c.user_id) ->> 'nome' end" "'nome', (select u.raw_user_meta_data ->> 'full_name' from auth.users u where lower(u.email) = c.email)"
# collaboratori salvati e mail d'invito (0166)
CORSE=""
INVITI=1
muta rubrica_di_altri "from public.stageplot_collaboratori c where c.user_id = v_uid;" "from public.stageplot_collaboratori c;"
muta rubrica_correggi_altrui "if not exists (select 1 from public.stageplot_collaboratori c where c.id = p_id and c.user_id = v_uid)" "if not exists (select 1 from public.stageplot_collaboratori c where c.id = p_id)"
muta rubrica_togli_altrui "delete from public.stageplot_collaboratori c where c.id = p_id and c.user_id = v_uid;" "delete from public.stageplot_collaboratori c where c.id = p_id;"
muta rubrica_spenta "if not public.cnd_attivo_per(v_uid) then return jsonb_build_object('ok', false, 'errore', 'condivisi_spenti'); end if;" ""
muta rubrica_oauth "declare v_uid uuid := public.mcp_uid_app(); v jsonb" "declare v_uid uuid := auth.uid(); v jsonb"
muta rubrica_tetto ">= 200 then return" ">= 2000 then return"
muta visto_di_altri "where p.id = new.project_id and c.user_id = p.user_id and c.email = new.email;" "where p.id = new.project_id and c.email = new.email;"
muta mail_nasce_accesa "values ('condivisi_mail', 0)" "values ('condivisi_mail', 1)"
muta mail_in_prova_a_tutti "when 2 then exists (select 1 from public.stageplot_condivisi_prova a where a.user_id = p_uid)" "when 2 then true"
muta mail_senza_condivisi "select public.cnd_attivo_per(p_uid) and case" "select case"
muta mail_di_altri "where x.id = p_invito and p.user_id = p_uid and" "where x.id = p_invito and"
muta mail_non_invitato "and x.stato = 'invitato' and x.scade_il > now()" "and x.scade_il > now()"
muta mail_spenta "if not public.cnd_mail_attiva_per(p_uid) then" "if false then"
muta mail_presto "interval '10 minutes') then" "interval '0 minutes') then"
muta mail_tetto_account "i.creata_il > now() - interval '1 day') >= 20" "i.creata_il > now() - interval '1 day') >= 2000"
muta mail_tetto_sito "i.creata_il > now() - interval '1 day') >= 40 then" "i.creata_il > now() - interval '1 day') >= 4000 then"
muta mail_tetto_indirizzo "interval '1 day') >= 3 then" "interval '1 day') >= 3000 then"
muta mail_blocco_ignorato "where n.impronta = v_imp and (n.titolare is null or n.titolare = p_uid))" "where false)"
muta mail_basta_non_per_tutti "(n.titolare is null or n.titolare = p_uid)" "n.titolare = p_uid"
muta rifiuto_non_ricordato "if new.stato = 'rifiutato' then" "if false then"
muta basta_senza_firma "or p_codice is distinct from public.cnd_mail_codice(left(p_codice, 64))" ""
muta registro_mai_potato "delete from public.stageplot_mail_inviate i where" "delete from public.stageplot_mail_inviate i where false and"
muta blocchi_potati "return a + b;" "delete from public.stageplot_mail_no; return a + b;"
muta inviti_tabelle_aperte "execute format('revoke all on table public.%I from public, anon, authenticated, service_role', t);" "execute format('revoke all on table public.%I from public, anon', t);"
muta inviti_senza_rls "execute format('alter table public.%I enable row level security', t);" ""
muta inviti_funzioni_aperte "execute format('revoke all on function %s from public, anon, authenticated, service_role', f.firma);" "execute format('revoke all on function %s from anon', f.firma);"
muta mail_agli_utenti "then execute format('grant execute on function %s to service_role', f.firma); end if;" "then execute format('grant execute on function %s to service_role, authenticated', f.firma); end if;"
muta account_rubrica_dimenticata "     and not exists (select 1 from public.stageplot_collaboratori where user_id = p_uid)
" ""
muta varianti_non_unite "split_part(split_part(lower(btrim(p_email)), '@', 1), '+', 1) as l" "split_part(lower(btrim(p_email)), '@', 1) as l"
muta gmail_punti "then replace(l, '.', '') || '@gmail.com'" "then l || '@gmail.com'"
muta indirizzo_con_link "or split_part(c.email, '@', 1) ~ '\\+.*\\.'" ""
muta dieci_minuti_per_invito "(i.invito = p_invito or (i.titolare = p_uid and i.impronta = v_imp))" "i.invito = p_invito"
muta no_di_prima_superati "and x.risposto_il > c.risposto_il" "and false"
muta no_di_prima_sempre_persi "and x.risposto_il > c.risposto_il" ""
muta no_di_prima_altro_titolare "where q.user_id = p.user_id and x.stato in" "where x.stato in"
muta no_di_prima_gia_dentro "and x.risposto_il <= c.risposto_il and (x.stato = 'attivo'" "and false and (x.stato = 'attivo'"
muta falso_rifiuto "and x.stato = 'attivo' and x.id <> new.id) then return new; end if;" "and false) then return new; end if;"
muta cancella_rubrica_di_tutti "delete from public.stageplot_collaboratori c where c.email = p_email
" "delete from public.stageplot_collaboratori c where c.email is distinct from p_email
"
muta cancella_indirizzo_resta "delete from public.stageplot_collaboratori c where c.email = p_email
" "delete from public.stageplot_collaboratori c where c.user_id = p_uid
"
muta scarico_rubriche_altrui "from public.stageplot_collaboratori c where c.user_id = p_uid
" "from public.stageplot_collaboratori c
"
muta cancella_pezzi_aperti "
                              'account_cancella_passo_collaboratori', 'account_cancella_scarico_collaboratori') loop" " 'cnd_mail_basta') loop"
INVITI=""
echo "mutazioni viste: $VISTE su $TOT"
exit $RESULT
