#!/bin/sh
# Mutazioni di sic_11 (0130): ogni controllo, tolto, deve far diventare ROSSO il banco. Uso: CONTENITORE=<container con tutte le migrazioni> sh mutazioni.sh
cd "$(dirname "$0")"
C="${CONTENITORE:?serve CONTENITORE}"; U="${UTENTE:-supabase_admin}"
run() { { echo "begin;"; echo "$1"; sed '1,/^begin;$/d' tests.sql; } | docker exec -i "$C" psql -U "$U" -d postgres -v ON_ERROR_STOP=1 -q -At 2>&1 | tail -2; }
base=$(run "select 1;"); echo "base: $base"; case "$base" in *SPAZIO_OVUNQUE_OK*) ;; *) echo "BASE NON VERDE"; exit 1;; esac
ko=0
m() { r=$(run "$2"); case "$r" in *SPAZIO_OVUNQUE_OK*) echo "MUTAZIONE $1: ancora VERDE (test inutile)"; ko=1;; *) echo "mutazione $1: rossa, ok  ($(echo "$r" | head -1 | cut -c1-70))";; esac; }
m "M1 tetto di riga sulla rubrica"      "drop trigger riga_tetto on public.stageplot_contacts;"
m "M2 5000 contatti"                    "drop trigger stageplot_contacts_righe_trg on public.stageplot_contacts;"
m "M3 cronologia fuori dal contatore"   "drop trigger palco_spazio_ins on public.stageplot_palco_storico;"
m "M4 tetto di riga sulle segnalazioni" "drop trigger riga_tetto on public.feedback;"
m "M5 ripristino dal Cestino"           "drop trigger stageplot_projects_quota_trg on public.stageplot_projects; create trigger stageplot_projects_quota_trg before insert on public.stageplot_projects for each row execute function public.stageplot_projects_quota();"
m "M6 policy orc-files (solo percorso)" "drop policy orc_files_owner_ins on storage.objects; create policy orc_files_owner_ins on storage.objects for insert to authenticated with check (bucket_id = 'orc-files' and (storage.foldername(name))[2] = auth.uid()::text);"
[ $ko = 0 ] && echo "MUTAZIONI_OK" || { echo "MUTAZIONI_FALLITE"; exit 1; }
