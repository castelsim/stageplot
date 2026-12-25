-- 0128 — sic_10: pulizie del database dopo l'audit di sicurezza del 25/12/2026 (B12, B13, B14, B15, B17). Numero PROVVISORIO: lo rinumera la regia al merge.
--
-- B12  `mcp_link_vivo_pulisci` (0115): da «tolgo i campi vietati» a «tengo SOLO i campi ammessi». Un campo privato aggiunto in futuro allo stato del
--      progetto non finisce più in un'immagine pubblica. La lista = ogni chiave di primo livello che l'app conosce oggi (stato iniziale + normalizeState)
--      meno le cinque che il link non porta mai (contacts, techContact, pdfHeader, orari, scaletta): il disegno resta IDENTICO a prima per ogni progetto
--      di oggi, cambia solo il comportamento davanti a una chiave nuova (scartata finché qualcuno non la aggiunge qui, di proposito).
-- B13  `mcp_chiave_apri` (0102): un account in `mcp_bloccati` (0112) non tiene più la chiave `spk_` (risposta identica: `chiave_non_valida`).
-- B14  policy senza controllo di appartenenza: `stageplot_item_contacts` (0016) e `stageplot_dept_assign` (0017): il contatto dev'essere della propria rubrica;
--      `orc_production_repertoire_staff` (0044) e `orc_musician_repertoire_staff` (0043): la voce di repertorio dev'essere della stessa organizzazione;
--      `orc_ev_staff` (0057) e `orc_pf_staff` (0051): l'autore, se scritto, dev'essere chi scrive (il client oggi lo lascia vuoto: vuoto resta ammesso).
-- B15  `stageplot_projects.share_token`: vincolo di formato (`^[A-Za-z0-9_-]{22,64}$`), aggiunto NOT VALID e validato subito (oggi 38 token, tutti UUID da 36 caratteri).
-- B17  `mcp_render_conta_per` (0114): gli account creati da meno di 7 giorni hanno un tetto globale a parte (`render_tetto_nuovi`, metà del globale = 16):
--      4 account gratuiti nuovi non possono più esaurire i 32 disegni al giorno degli altri. Contatore `n` in `mcp_render_nuovi`.
--
-- PARTE DALL'ULTIMA DEFINIZIONE di ogni funzione/policy (0102, 0114, 0115, 0016, 0017, 0043, 0044, 0051, 0057). Permessi rimessi identici.
-- RITORNO INDIETRO: ripetere le definizioni di 0102 (`mcp_chiave_apri`), 0114 (`mcp_render_conta_per`), 0115 (`mcp_link_vivo_pulisci`), le policy di 0016/0017/0043/0044/0051/0057,
--   `alter table public.stageplot_projects drop constraint if exists stageplot_projects_share_token_fmt;`, `delete from public.mcp_render_nuovi where chiave = 'n';`,
--   ripristinare il check `^(g|r|v|u:[0-9a-f-]{36})$` e `delete from public.mcp_impostazioni where chiave = 'render_tetto_nuovi';`.
set lock_timeout = '5s';

-- ═══════════════════════════════════════════════════════════════ B12 — lista dei campi ammessi
create or replace function public.mcp_link_vivo_pulisci(p_state jsonb)
returns jsonb language plpgsql immutable security definer set search_path = '' as $$
declare
  v jsonb;
  v_ammessi text[] := array['items','cab','stage','elec','venue','mond','titolo','luogo','printFrame','lights','production','inputs','rider','evDate','customModels',
    'outputs','status','variante','pa','dmx','cambi','approval','evTime','versione','storico','cosaCambiato','allegatiRichiesti','shareOpts','nataDa','buses','dotazioni',
    'pdfEsportato','latiTeatro','etichette','coloreFamiglie','sonorizzazione','sicurezzaSito','pdfPesi','luci','lookDefault','funzioniAutore','docUnits','docLang','zonaGap',
    'statoDoc','quoteDaTerra','pedMisure','pdfOrganico','organicoOrdine','misureStile','tipoEvento','statusAt','netRed','spNav','rfShow','pdfHeaderOff','ordineAuto',
    'namesMode','dv','_v','zones','pdfPages','nome','layerAudio','layerPower'];
begin
  if jsonb_typeof(p_state) is distinct from 'object' then return '{}'::jsonb; end if;
  select coalesce(jsonb_object_agg(k.key, k.value), '{}'::jsonb) into v from jsonb_each(p_state) k where k.key = any (v_ammessi);
  if jsonb_typeof(v -> 'approval') = 'object' then v := jsonb_set(v, '{approval}', (v -> 'approval') - 'by'); end if;
  if coalesce(v ->> 'etichette', '') not in ('persona', 'entrambi') and jsonb_typeof(v -> 'items') = 'array' then
    v := jsonb_set(v, '{items}', coalesce((select jsonb_agg(case when jsonb_typeof(e) = 'object' then e - 'persona' else e end order by o)
                                             from jsonb_array_elements(v -> 'items') with ordinality as t(e, o)), '[]'::jsonb));
  end if;
  return v;
end $$;
revoke all on function public.mcp_link_vivo_pulisci(jsonb) from public, anon, authenticated;
grant execute on function public.mcp_link_vivo_pulisci(jsonb) to service_role;

-- ═══════════════════════════════════════════════════════════════ B13 — la chiave non sopravvive al blocco
create or replace function public.mcp_chiave_apri(p_chiave text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_imp text;
  v_ch public.mcp_chiavi%rowtype;
  v_min timestamptz := date_trunc('minute', now());
  v_n integer;
  v_giorno bigint;
begin
  if p_chiave is null or char_length(p_chiave) < 20 or char_length(p_chiave) > 200 or left(p_chiave, 4) <> 'spk_' then
    return jsonb_build_object('ok', false, 'errore', 'chiave_non_valida');
  end if;
  v_imp := encode(sha256(convert_to(p_chiave, 'utf8')), 'hex');
  select * into v_ch from public.mcp_chiavi c
    where c.impronta = v_imp and c.revocata_il is null and (c.scade_il is null or c.scade_il > now());
  if not found or not exists (select 1 from public.mcp_abilitati a where a.user_id = v_ch.user_id)
     or exists (select 1 from public.mcp_bloccati b where b.user_id = v_ch.user_id) then   -- sic_10 B13: un account bloccato non tiene la chiave
    return jsonb_build_object('ok', false, 'errore', 'chiave_non_valida');
  end if;

  -- frequenza: la riga si scrive anche se la richiesta viene rifiutata
  insert into public.mcp_uso (chiave_id, minuto, n) values (v_ch.id, v_min, 1)
    on conflict (chiave_id, minuto) do update set n = public.mcp_uso.n + 1
    returning n into v_n;
  delete from public.mcp_uso where chiave_id = v_ch.id and minuto < now() - interval '2 days';
  select coalesce(sum(u.n), 0) into v_giorno from public.mcp_uso u where u.chiave_id = v_ch.id and u.minuto > now() - interval '24 hours';
  update public.mcp_chiavi set usata_il = now() where id = v_ch.id;
  if v_n > 60 or v_giorno > 2000 then
    return jsonb_build_object('ok', false, 'errore', 'troppe_richieste');
  end if;
  return jsonb_build_object('ok', true, 'user_id', v_ch.user_id);
end $$;
revoke all on function public.mcp_chiave_apri(text) from public, anon, authenticated;
grant execute on function public.mcp_chiave_apri(text) to service_role;   -- come ogni funzione chiusa ad anon/authenticated (il test «execute ridato a service_role» lo pretende)

-- ═══════════════════════════════════════════════════════════════ B14 — appartenenza nelle policy di scrittura
drop policy if exists item_contacts_own on public.stageplot_item_contacts;
create policy item_contacts_own on public.stageplot_item_contacts
  for all using (auth.uid() = user_id)
  with check (auth.uid() = user_id
    and exists (select 1 from public.stageplot_contacts c where c.id = contact_id and c.user_id = auth.uid()));

drop policy if exists dept_assign_own on public.stageplot_dept_assign;
create policy dept_assign_own on public.stageplot_dept_assign
  for all using (auth.uid() = user_id)
  with check (auth.uid() = user_id
    and exists (select 1 from public.stageplot_contacts c where c.id = contact_id and c.user_id = auth.uid()));

drop policy if exists orc_production_repertoire_staff on public.orc_production_repertoire;
create policy orc_production_repertoire_staff on public.orc_production_repertoire
  for all using (public.orc_is_staff(public.orc_production_org(production_id)))
  with check (public.orc_is_staff(public.orc_production_org(production_id))
    and exists (select 1 from public.orc_repertoire r where r.id = repertoire_id and r.org_id = public.orc_production_org(production_id)));

drop policy if exists orc_musician_repertoire_staff on public.orc_musician_repertoire;
create policy orc_musician_repertoire_staff on public.orc_musician_repertoire
  for all using (public.orc_is_staff(public.orc_musician_org(musician_id)))
  with check (public.orc_is_staff(public.orc_musician_org(musician_id))
    and exists (select 1 from public.orc_repertoire r where r.id = repertoire_id and r.org_id = public.orc_musician_org(musician_id)));

drop policy if exists orc_ev_staff on public.orc_evaluations;
create policy orc_ev_staff on public.orc_evaluations for all
  using (public.orc_is_staff(org_id))
  with check (
    public.orc_is_staff(org_id)
    and (application_id is null or org_id = public.orc_application_org(application_id))
    and (musician_id   is null or org_id = public.orc_musician_org(musician_id))
    and (author_id is null or author_id = auth.uid())
  );

drop policy if exists orc_pf_staff on public.orc_performance_feedback;
create policy orc_pf_staff on public.orc_performance_feedback for all
  using (public.orc_is_staff(org_id))
  with check (public.orc_is_staff(org_id)
    and org_id = public.orc_production_org(production_id)
    and org_id = (select m.org_id from public.orc_musicians m where m.id = musician_id)
    and (author_id is null or author_id = auth.uid()));

-- ═══════════════════════════════════════════════════════════════ B15 — formato del share_token
alter table public.stageplot_projects drop constraint if exists stageplot_projects_share_token_fmt;
alter table public.stageplot_projects add constraint stageplot_projects_share_token_fmt
  check (share_token is null or share_token ~ '^[A-Za-z0-9_-]{22,64}$') not valid;
alter table public.stageplot_projects validate constraint stageplot_projects_share_token_fmt;

-- ═══════════════════════════════════════════════════════════════ B17 — tetto a parte per gli account nuovi
alter table public.mcp_render_nuovi drop constraint if exists mcp_render_nuovi_chiave_check;
alter table public.mcp_render_nuovi add constraint mcp_render_nuovi_chiave_check check (chiave ~ '^(g|r|v|n|u:[0-9a-f-]{36})$');
insert into public.mcp_impostazioni (chiave, valore) values ('render_tetto_nuovi', 16) on conflict (chiave) do nothing;

create or replace function public.mcp_render_conta_per(p_uid uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_giorno date := (now() at time zone 'UTC')::date;
  v_glob integer := coalesce((select valore from public.mcp_impostazioni where chiave = 'render_tetto_globale'), 32);
  v_acc integer := coalesce((select valore from public.mcp_impostazioni where chiave = 'render_tetto_account'), 10);
  v_ris integer := coalesce((select valore from public.mcp_impostazioni where chiave = 'render_riserva'), 30);
  v_nuo integer := coalesce((select valore from public.mcp_impostazioni where chiave = 'render_tetto_nuovi'), 16);
  v_nuovo boolean := exists (select 1 from auth.users u where u.id = p_uid and u.created_at > now() - interval '7 days');
  v_n integer;
  v_k text := 'u:' || p_uid::text;
begin
  delete from public.mcp_render_nuovi where giorno < v_giorno - 2;

  if exists (select 1 from public.mcp_abilitati a where a.user_id = p_uid) then
    if v_ris <= 0 then return jsonb_build_object('ok', false, 'errore', 'limite_servizio'); end if;
    insert into public.mcp_render_nuovi as c (giorno, chiave, n) values (v_giorno, 'r', 1)
      on conflict (giorno, chiave) do update set n = c.n + 1 where c.n < v_ris
      returning c.n into v_n;
    if v_n is null then return jsonb_build_object('ok', false, 'errore', 'limite_servizio'); end if;
    return jsonb_build_object('ok', true, 'riserva', true);
  end if;

  -- 1) la quota dell'account (10)
  if v_acc <= 0 then return jsonb_build_object('ok', false, 'errore', 'troppe_richieste'); end if;
  insert into public.mcp_render_nuovi as c (giorno, chiave, n) values (v_giorno, v_k, 1)
    on conflict (giorno, chiave) do update set n = c.n + 1 where c.n < v_acc
    returning c.n into v_n;
  if v_n is null then return jsonb_build_object('ok', false, 'errore', 'troppe_richieste'); end if;

  -- 2) account creato da meno di 7 giorni: il suo tetto comune (16), che lascia gli altri 16 del globale a chi c'è già
  if v_nuovo then
    v_n := null;
    if v_nuo > 0 then
      insert into public.mcp_render_nuovi as c (giorno, chiave, n) values (v_giorno, 'n', 1)
        on conflict (giorno, chiave) do update set n = c.n + 1 where c.n < v_nuo
        returning c.n into v_n;
    end if;
    if v_n is null then
      update public.mcp_render_nuovi set n = n - 1 where giorno = v_giorno and chiave = v_k and n > 0;
      return jsonb_build_object('ok', false, 'errore', 'limite_servizio');
    end if;
  end if;

  -- 3) il tetto globale (32): se è pieno, si restituiscono i conti presi (account e, se nuovo, tetto dei nuovi)
  v_n := null;
  if v_glob > 0 then
    insert into public.mcp_render_nuovi as c (giorno, chiave, n) values (v_giorno, 'g', 1)
      on conflict (giorno, chiave) do update set n = c.n + 1 where c.n < v_glob
      returning c.n into v_n;
  end if;
  if v_n is null then
    update public.mcp_render_nuovi set n = n - 1 where giorno = v_giorno and chiave = v_k and n > 0;
    if v_nuovo then update public.mcp_render_nuovi set n = n - 1 where giorno = v_giorno and chiave = 'n' and n > 0; end if;
    return jsonb_build_object('ok', false, 'errore', 'limite_servizio');
  end if;
  return jsonb_build_object('ok', true, 'riserva', false);
end $$;
revoke all on function public.mcp_render_conta_per(uuid) from public, anon, authenticated;
grant execute on function public.mcp_render_conta_per(uuid) to service_role;
