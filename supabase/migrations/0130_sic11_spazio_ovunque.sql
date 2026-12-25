-- 0130 (numero PROVVISORIO: il definitivo lo dà la regia all'ordine di merge) — Spazio contato OVUNQUE (audit 25/12/2026, lotto sic_11).
--
-- PERCHÉ: il tetto dei 300 MB (0124) pesa solo `stageplot_projects`; il disco si riempie anche da altre porte, e un disco pieno mette il database in sola lettura per TUTTI.
--  1. tabelle libere (rubrica, richieste ai tecnici, profili musicista, tabelle `orc_*`): testo e jsonb senza limite  → tetto di BYTE per riga + 5000 contatti per account;
--  2. la cronologia del palco (0127) stava fuori dal contatore (BLOCCA l'accensione di `palco_storico`)           → i suoi byte entrano in `stageplot_spazio`;
--  3. segnalazioni: istantanea fino a 1 MB, nessuna retention                                                      → tetto di riga + azzeramento di istantanee e contesto dopo N giorni (PARAMETRO);
--  13. il ripristino dal Cestino aggirava i 500 progetti vivi                                                      → il tetto vale anche quando `deleted_at` torna null;
--  16. storico della scheda/degli spazi mai potato                                                                  → ultime 200 revisioni per sezione, nella purga notturna;
--  5 (lato DB). bucket `orc-files`: solo il percorso limitava                                                       → al massimo 20 file per utente (21 oggetti: la foto sostituita ne ha un attimo due) e solo con un profilo musicista.
--
-- SCELTA: i tetti di riga sono TRIGGER, non CHECK. Un CHECK convalida le righe già esistenti (la migrazione fallirebbe se una riga vecchia è grossa) o, se NOT VALID, blocca ogni UPDATE
-- di quella riga; il trigger guarda solo le scritture NUOVE e lascia passare un UPDATE che non fa crescere la riga. Misura: `octet_length(riga::text)` (identica per NEW e OLD).
-- Nessun dato di produzione è stato toccato per scegliere i numeri: sono larghi (sotto), il massimo reale per tabella va letto con la query in fondo alla PR.
--
-- DECIDE SIMONE: quanto tenere le istantanee delle segnalazioni. Di serie la purga è SPENTA (`mcp_impostazioni('feedback_snapshot_giorni')` = 0); quando decide, `update … set valore = 90` (consiglio) la accende, senza migrazione.
--
-- RITORNO INDIETRO (in testa, come da regola):
--   drop trigger if exists riga_tetto on public.<tabella>;  (per ogni tabella dell'elenco qui sotto)  drop function if exists public.riga_tetto_trg();
--   drop trigger if exists stageplot_contacts_righe_trg on public.stageplot_contacts; drop function if exists public.stageplot_contacts_righe();
--   drop trigger if exists palco_spazio_ins on public.stageplot_palco_storico; drop trigger if exists palco_spazio_del on public.stageplot_palco_storico;
--   drop function if exists public.palco_spazio_ins(), public.palco_spazio_del();
--   rimettere `stageplot_spazio_trg()`, `stageplot_spazio_ricalcola()` della 0124, `stageplot_projects_quota()` + trigger (solo insert) della 0071, `stageplot_purge_expired()` della 0127;
--   alter function public.sch_ripristina_per_int(uuid,uuid,integer,text,text,text,boolean) rename to sch_ripristina_per (dopo drop della funzione-guardia con lo stesso nome);  rilanciare `select public.stageplot_spazio_ricalcola()` della 0124 (senza la cronologia) per riallineare il contatore;
--   policy `orc_files_owner_all` della 0048 (drop policy orc_files_owner_ins/_sel/_upd/_del; drop function public.orc_files_puo_caricare());  delete from public.mcp_impostazioni where chiave = 'feedback_snapshot_giorni';
begin;
set local lock_timeout = '5s';

-- ═══════════════════════════ 1. tetto di byte per riga (generico)
create or replace function public.riga_tetto_trg()
returns trigger language plpgsql set search_path = '' as $$
declare v_max integer := tg_argv[0]::integer; v_n integer := octet_length(new::text);   -- stessa misura (testo) per NEW e OLD: pg_column_size conterebbe NEW non compresso e OLD compresso
begin
  -- una riga già grossa (scritta prima di questa regola) si può ancora correggere: basta che non cresca
  if tg_op = 'UPDATE' and v_n <= octet_length(old::text) then return new; end if;
  if v_n > v_max then
    raise exception using errcode = '54000',
      message = format('stageplot: dati troppo grandi per %s (massimo %s KB per riga)', tg_table_name, v_max / 1024);
  end if;
  return new;
end $$;
revoke all on function public.riga_tetto_trg() from public, anon, authenticated;

do $$
declare r record;
begin
  -- (tabella, KB). Larghi di proposito: un testo vero sta sotto di un ordine di grandezza; servono a fermare i MEGAbyte.
  for r in select * from (values
      ('stageplot_contacts', 32), ('stageplot_item_contacts', 8), ('stageplot_dept_assign', 8),
      ('sp_requests', 256), ('sp_request_versions', 256), ('sp_request_events', 64),
      ('orc_musician_profiles', 128), ('orc_musicians', 128), ('orc_musician_repertoire', 16), ('orc_musician_exclusions', 16),
      ('orc_profiles', 16), ('pro_profili', 64), ('orc_consents', 8), ('orc_files', 16),
      ('orc_evaluations', 64), ('orc_performance_feedback', 64), ('orc_productions', 256), ('orc_production_dates', 16),
      ('orc_staffing_roles', 16), ('orc_organizations', 64), ('orc_repertoire', 16), ('orc_profile_repertoire', 16), ('orc_role_requirements', 8),
      ('feedback', 1024)                                   -- misurato come testo (la Edge Function misura 256 KB di testo); sopra 1 MB è un abuso
    ) as v(t, kb) loop
    if to_regclass('public.' || r.t) is null then continue; end if;
    execute format('drop trigger if exists riga_tetto on public.%I', r.t);
    execute format('create trigger riga_tetto before insert or update on public.%I for each row execute function public.riga_tetto_trg(%L)', r.t, (r.kb * 1024)::text);
  end loop;
end $$;

-- rubrica: al massimo 5000 contatti per account (la 0071 conta i progetti, non i contatti)
create or replace function public.stageplot_contacts_righe()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if (select count(*) from (select 1 from public.stageplot_contacts c where c.user_id = new.user_id limit 5000) x) >= 5000 then
    raise exception using errcode = '54000', message = 'stageplot: troppi contatti in rubrica (5000): elimina quelli che non servono';
  end if;
  return new;
end $$;
revoke all on function public.stageplot_contacts_righe() from public, anon, authenticated;
drop trigger if exists stageplot_contacts_righe_trg on public.stageplot_contacts;
create trigger stageplot_contacts_righe_trg before insert on public.stageplot_contacts for each row execute function public.stageplot_contacts_righe();

-- ═══════════════════════════ 13. i 500 progetti vivi valgono anche al ripristino dal Cestino
create or replace function public.stageplot_projects_quota()
returns trigger language plpgsql set search_path = public as $$
declare n int;
begin
  if current_user <> 'authenticated' then return new; end if;
  -- solo quando la riga DIVENTA viva: INSERT, o UPDATE che porta deleted_at da valorizzato a null
  if tg_op = 'UPDATE' and not (old.deleted_at is not null and new.deleted_at is null) then return new; end if;
  select count(*) into n from (
    select 1 from public.stageplot_projects p
    where p.user_id = new.user_id and p.deleted_at is null and p.id <> new.id limit 500
  ) x;
  if n >= 500 then
    raise exception using errcode = '54000',
      message = 'stageplot: troppi progetti su questo account (500): elimina quelli che non servono';
  end if;
  return new;
end $$;
revoke all on function public.stageplot_projects_quota() from public, anon, authenticated;
drop trigger if exists stageplot_projects_quota_trg on public.stageplot_projects;
create trigger stageplot_projects_quota_trg before insert or update of deleted_at on public.stageplot_projects
  for each row execute function public.stageplot_projects_quota();

-- ═══════════════════════════ 2. la cronologia del palco entra nel contatore di spazio
-- Regole: i suoi byte si sommano ai progetti nello stesso `stageplot_spazio`. La cronologia CEDE il passo ai progetti:
--  · un punto che farebbe superare il tetto si scarta subito (il salvataggio dell'editor passa comunque: il trigger della 0127 non fa mai fallire un salvataggio);
--  · se è un progetto a non entrare, prima di rifiutarlo si libera la cronologia dell'account (è una copia di comodo, il documento no).
create or replace function public.palco_spazio_ins()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_tot bigint;
begin
  insert into public.stageplot_spazio as s (user_id, bytes) values (new.user_id, new.byte)
    on conflict (user_id) do update set bytes = s.bytes + new.byte returning s.bytes into v_tot;
  if v_tot > public.stageplot_spazio_tetto() then
    delete from public.stageplot_palco_storico where id = new.id;     -- il delete scala i byte (trigger sotto)
  end if;
  return null;
end $$;
revoke all on function public.palco_spazio_ins() from public, anon, authenticated;
drop trigger if exists palco_spazio_ins on public.stageplot_palco_storico;
create trigger palco_spazio_ins after insert on public.stageplot_palco_storico for each row execute function public.palco_spazio_ins();

create or replace function public.palco_spazio_del()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.stageplot_spazio set bytes = greatest(0, bytes - old.byte) where user_id = old.user_id;
  return null;
end $$;
revoke all on function public.palco_spazio_del() from public, anon, authenticated;
drop trigger if exists palco_spazio_del on public.stageplot_palco_storico;
create trigger palco_spazio_del after delete on public.stageplot_palco_storico for each row execute function public.palco_spazio_del();

-- il trigger dei progetti (0124), identico tranne il blocco «libera la cronologia prima di rifiutare»
create or replace function public.stageplot_spazio_trg()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_nuovo bigint;
  v_vecchio bigint := 0;
  v_delta bigint;
  v_tot bigint;
  v_tetto bigint := public.stageplot_spazio_tetto();
begin
  if tg_op = 'UPDATE' then
    if new.user_id is not distinct from old.user_id
       and new.data is not distinct from old.data
       and new.thumbnail is not distinct from old.thumbnail
       and new.venue_image::text is not distinct from old.venue_image::text then
      return new;
    end if;
    v_vecchio := public.stageplot_peso(old.data, old.thumbnail, old.venue_image::text);
    if new.user_id is distinct from old.user_id then
      update public.stageplot_spazio set bytes = greatest(0, bytes - v_vecchio) where user_id = old.user_id;
      v_vecchio := 0;
    end if;
  end if;
  v_nuovo := public.stageplot_peso(new.data, new.thumbnail, new.venue_image::text);
  v_delta := v_nuovo - v_vecchio;
  if v_delta = 0 then return new; end if;

  insert into public.stageplot_spazio as s (user_id, bytes) values (new.user_id, greatest(v_delta, 0))
    on conflict (user_id) do update set bytes = greatest(0, s.bytes + v_delta)
    returning s.bytes into v_tot;

  if v_delta > 0 and v_tot > v_tetto then
    -- la cronologia cede il passo: se liberandola si rientra, il salvataggio passa
    delete from public.stageplot_palco_storico where user_id = new.user_id;
    select s.bytes into v_tot from public.stageplot_spazio s where s.user_id = new.user_id;
  end if;
  if v_delta > 0 and v_tot > v_tetto then
    raise exception using errcode = '54000',
      message = format('stageplot: spazio dell''account esaurito (%s MB): svuota il Cestino o togli le planimetrie che non usi',
                       v_tetto / (1024 * 1024));
  end if;
  return new;
end $$;
revoke all on function public.stageplot_spazio_trg() from public, anon, authenticated;

-- il ricalcolo ora somma anche la cronologia
create or replace function public.stageplot_spazio_ricalcola()
returns void language sql security definer set search_path = '' as $$
  insert into public.stageplot_spazio (user_id, bytes)
    select u.user_id, sum(u.b) from (
      select p.user_id, public.stageplot_peso(p.data, p.thumbnail, p.venue_image::text)::bigint as b from public.stageplot_projects p
      union all
      select h.user_id, h.byte::bigint from public.stageplot_palco_storico h
    ) u group by u.user_id
  on conflict (user_id) do update set bytes = excluded.bytes;
$$;
revoke all on function public.stageplot_spazio_ricalcola() from public, anon, authenticated;
grant execute on function public.stageplot_spazio_ricalcola() to service_role;

-- partenza: i byte di oggi (la cronologia è spenta di serie, quindi di norma vuota). I trigger sopra sono già vivi: sotto il lucchetto niente sfugge al conto.
lock table public.stageplot_projects in share row exclusive mode;
lock table public.stageplot_palco_storico in share row exclusive mode;
select public.stageplot_spazio_ricalcola();

-- ═══════════════════════════ 3 + 16. purga notturna: istantanee delle segnalazioni e storico della scheda
insert into public.mcp_impostazioni (chiave, valore) values ('feedback_snapshot_giorni', 0) on conflict (chiave) do nothing;   -- 0 = purga SPENTA di serie. DECIDE SIMONE: per quanti giorni tenere le istantanee (consiglio 90): update public.mcp_impostazioni set valore = 90 where chiave = 'feedback_snapshot_giorni';

create or replace function public.stageplot_purge_expired()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare a int; f int; l int; bp int; bi int; bt int; pp int := 0; fs int := 0; ss int := 0; g int;
begin
  delete from public.analytics_events  where created_at   < now() - interval '30 days';
  get diagnostics a = row_count;
  delete from public.feedback_throttle where window_start < now() - interval '7 days';
  get diagnostics f = row_count;
  delete from public.landing_throttle  where window_start < now() - interval '7 days';
  get diagnostics l = row_count;
  update public.bgl_prenotazioni p
     set nome = null, cognome = null, email = null, email_norm = null, token_hash = null, ip_hash = null,
         anonimizzata_il = now()
    from public.bgl_eventi e
   where p.evento_id = e.id and p.anonimizzata_il is null and e.inizio < now() - interval '30 days';
  get diagnostics bp = row_count;
  update public.bgl_prenotazioni p set ip_hash = null
    from public.bgl_eventi e
   where p.evento_id = e.id and p.ip_hash is not null and e.inizio < now() - interval '1 day';
  get diagnostics bi = row_count;
  delete from public.bgl_throttle where window_start < now() - interval '7 days';
  get diagnostics bt = row_count;
  begin pp := public.palco_storico_pota(); exception when others then pp := -1; end;
  -- segnalazioni: la riga resta (testo, stato, risposta), l'istantanea del progetto e il contesto tecnico no. SPENTA di serie (valore 0): la accende Simone.
  -- Le segnalazioni «elemento» (hint) portano l'elemento in revisione in `tech_context`: non si toccano.
  begin
    select coalesce((select i.valore from public.mcp_impostazioni i where i.chiave = 'feedback_snapshot_giorni'), 0) into g;
    if g > 0 then
      update public.feedback fb set project_snapshot = null, tech_context = '{}'::jsonb
       where fb.created_at < now() - make_interval(days => g) and coalesce(fb.hint, '') <> 'elemento'
         and (fb.project_snapshot is not null or fb.tech_context <> '{}'::jsonb);
      get diagnostics fs = row_count;
    end if;
  exception when others then fs := -1; end;
  -- storico della scheda e degli spazi: ultime 200 revisioni per progetto e sezione
  begin
    delete from public.stageplot_scheda_storico h
     where h.id in (select r.id from (select s.id, row_number() over (partition by s.project_id, s.sezione order by s.id desc) as rn
                                        from public.stageplot_scheda_storico s) r where r.rn > 200);
    get diagnostics ss = row_count;
  exception when others then ss := -1; end;
  return jsonb_build_object('analytics_events', a, 'feedback_throttle', f, 'landing_throttle', l,
    'bgl_anonimizzate', bp, 'bgl_impronte', bi, 'bgl_throttle', bt, 'palco_storico_potati', pp,
    'feedback_istantanee_tolte', fs, 'scheda_storico_potato', ss);
end;
$$;
revoke all on function public.stageplot_purge_expired() from public, anon, authenticated;
grant execute on function public.stageplot_purge_expired() to service_role;

-- ═══════════════════════════ 5 (lato DB). bucket `orc-files`: solo con un profilo musicista e al massimo 20 file per utente (21 oggetti: la foto sostituita ne ha un attimo due)
drop policy if exists orc_files_owner_all on storage.objects;
drop policy if exists orc_files_owner_ins on storage.objects;
drop policy if exists orc_files_owner_sel on storage.objects;
drop policy if exists orc_files_owner_upd on storage.objects;
drop policy if exists orc_files_owner_del on storage.objects;
-- il conteggio sta in una funzione DEFINER senza parametri (usa auth.uid(): nessun oracolo su altri utenti): dentro la policy una select su storage.objects rientrerebbe nella policy stessa («infinite recursion»)
create or replace function public.orc_files_puo_caricare()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.orc_musician_profiles p where p.user_id = auth.uid())
     -- 21 e non 20: la foto si sostituisce caricando la nuova PRIMA di togliere la vecchia (orchestre/src/api/applications.js)
     and (select count(*) from (select 1 from storage.objects o
                                 where o.bucket_id = 'orc-files' and (storage.foldername(o.name))[1] = 'profiles' and (storage.foldername(o.name))[2] = auth.uid()::text limit 21) x) < 21
$$;
revoke all on function public.orc_files_puo_caricare() from public, anon;
grant execute on function public.orc_files_puo_caricare() to authenticated, service_role;
create policy orc_files_owner_ins on storage.objects for insert to authenticated
  with check (bucket_id = 'orc-files' and (storage.foldername(name))[1] = 'profiles' and (storage.foldername(name))[2] = auth.uid()::text
              and public.orc_files_puo_caricare());
create policy orc_files_owner_sel on storage.objects for select to authenticated
  using (bucket_id = 'orc-files' and (storage.foldername(name))[1] = 'profiles' and (storage.foldername(name))[2] = auth.uid()::text);
create policy orc_files_owner_upd on storage.objects for update to authenticated
  using (bucket_id = 'orc-files' and (storage.foldername(name))[1] = 'profiles' and (storage.foldername(name))[2] = auth.uid()::text)
  with check (bucket_id = 'orc-files' and (storage.foldername(name))[1] = 'profiles' and (storage.foldername(name))[2] = auth.uid()::text);
create policy orc_files_owner_del on storage.objects for delete to authenticated
  using (bucket_id = 'orc-files' and (storage.foldername(name))[1] = 'profiles' and (storage.foldername(name))[2] = auth.uid()::text);

-- ═══════════════════════════ 16 bis. il ripristino non scende sotto la revisione più vecchia rimasta
-- Dopo la potatura a 200, chiedere una revisione più vecchia di quella minima tenuta farebbe leggere «nessuna riga» = testo vuoto e SVUOTEREBBE la sezione.
-- La funzione della 0125 resta com'è (con un altro nome); questa, con la stessa firma e gli stessi permessi, rifiuta prima.
alter function public.sch_ripristina_per(uuid, uuid, integer, text, text, text, boolean) rename to sch_ripristina_per_int;
create or replace function public.sch_ripristina_per(p_uid uuid, p_id uuid, p_revisione integer, p_sezione text, p_fonte text, p_client text, p_puo boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_min integer;
begin
  -- solo per un progetto dell'utente (per gli altri risponde la funzione interna, «non_trovato»); sezione sconosciuta: la rifiuta la funzione interna
  if p_revisione is not null and p_revisione >= 1
     and exists (select 1 from public.stageplot_projects pr where pr.id = p_id and pr.user_id = p_uid) then
    select min(m.minima) into v_min from (
      select min(h.revisione) as minima from public.stageplot_scheda_storico h
       where h.project_id = p_id and (p_sezione is null or h.sezione = p_sezione)
       group by h.sezione having count(*) >= 200
    ) m;
    if v_min is not null and p_revisione < v_min then
      return jsonb_build_object('ok', false, 'errore', 'revisione_non_trovata', 'motivo', 'revisione_troppo_vecchia', 'revisione_minima', v_min);
    end if;
  end if;
  return public.sch_ripristina_per_int(p_uid, p_id, p_revisione, p_sezione, p_fonte, p_client, p_puo);
end $$;
revoke all on function public.sch_ripristina_per(uuid, uuid, integer, text, text, text, boolean) from public, anon, authenticated;
revoke all on function public.sch_ripristina_per_int(uuid, uuid, integer, text, text, text, boolean) from public, anon, authenticated;
grant execute on function public.sch_ripristina_per(uuid, uuid, integer, text, text, text, boolean) to service_role;
grant execute on function public.sch_ripristina_per_int(uuid, uuid, integer, text, text, text, boolean) to service_role;

commit;
