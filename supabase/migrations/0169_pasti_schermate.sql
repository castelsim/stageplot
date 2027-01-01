-- 0169 — Un pasto per alcune persone: ciò che serve alle schermate (01/01/2027). Sta tutto dietro `condivisi_pasti` (0168), che resta SPENTO.
-- Specifica: analisi/2026-12-31_RUOLI_PROPOSTE/PROGETTO.md § 10 bis.
--
--   1. invito, cambio e anteprima portano già la posizione di «Pasti»: nessun istante in cui chi è su «dove è segnato» vede tutti i pasti, e la mail parte col titolo giusto;
--   2. un tocco sul nome, dal pasto: se quella persona aveva «Pasti» spento passa a «dove è segnato», e i segni di prima non tornano;
--   3. la rubrica e «Rifai l'invito» ricordano la posizione;
--   4. cancellato un pasto il suo segno cade: rifatto con lo stesso nome è un pasto nuovo e non lo vede nessuno. Vale da ogni porta, MCP compreso;
--   5. `cnd_chi` dice se l'interruttore è acceso per il proprietario: il sito disegna i nomi solo allora.
--
-- Le firme di oggi non cambiano: quelle nuove hanno `p_solo` in più, senza valore di serie, e il sito di oggi non le chiama.
-- ORDINE DI PUBBLICAZIONE: db push, poi la funzione `condiviso-leggi`, poi il sito, e SOLO DOPO l'interruttore.
-- Ritorno completo: queste righe, poi si rilanciano 0166 (`cnd_rubrica`, `cnd_rubrica_visto`) e 0168 (`cnd_chi`).
--   RITORNO: drop trigger if exists cnd_pasti_spariti on public.stageplot_scheda_sezioni;
--   RITORNO: drop function public.cnd_pasti_spariti();
--   RITORNO: drop function public.cnd_pasto_scritto(text, text);
--   RITORNO: drop function public.cnd_invita(uuid, text, text, text[], text, boolean);
--   RITORNO: drop function public.cnd_cambia(uuid, text, text[], text, boolean);
--   RITORNO: drop function public.cnd_anteprima(uuid, uuid, text[], uuid, boolean);
--   RITORNO: drop function public.cnd_rubrica_salva(uuid, text, text, text[], boolean);
--   RITORNO: drop function public.cnd_pasto_tocca(uuid, jsonb, boolean);
set lock_timeout = '5s';

-- ═══════════════════════════════════════════════ 1. la rubrica ricorda la posizione di «Pasti»
alter table public.stageplot_collaboratori add column if not exists pasti_solo boolean not null default false;

create or replace function public.cnd_rubrica()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_uid uuid := public.mcp_uid_app(); v jsonb := '[]'::jsonb; v_su boolean;
begin
  if v_uid is null then return jsonb_build_object('ok', false, 'errore', 'non_autenticato'); end if;
  v_su := public.cnd_attivo_per(v_uid);
  if v_su then
    select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'nome', c.nome, 'email', c.email, 'parti', to_jsonb(c.parti), 'pasti_solo', c.pasti_solo) order by c.usato_il desc, c.nome, c.id), '[]'::jsonb) into v
      from public.stageplot_collaboratori c where c.user_id = v_uid;
  end if;
  return jsonb_build_object('ok', true, 'attivo', v_su, 'mail', public.cnd_mail_attiva_per(v_uid), 'collaboratori', v);
end $$;

-- «che cosa vedeva l'ultima volta» comprende la posizione. Con «Pasti» spento non c'è niente da ricordare
create or replace function public.cnd_rubrica_visto()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.email is not null and new.stato in ('invitato', 'attivo') then
    update public.stageplot_collaboratori c set parti = new.parti, pasti_solo = new.pasti_solo and 'pasti' = any(new.parti), usato_il = clock_timestamp()
      from public.stageplot_projects p where p.id = new.project_id and c.user_id = p.user_id and c.email = new.email;
  end if;
  return new;
end $$;
drop trigger if exists cnd_rubrica_visto on public.stageplot_condivisi;
create trigger cnd_rubrica_visto after insert or update of parti, pasti_solo on public.stageplot_condivisi for each row execute function public.cnd_rubrica_visto();

create or replace function public.cnd_rubrica_salva(p_id uuid, p_nome text, p_email text, p_parti text[], p_solo boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v jsonb := public.cnd_rubrica_salva(p_id, p_nome, p_email, p_parti);
begin
  if v -> 'ok' = 'true'::jsonb and p_solo is not null then
    update public.stageplot_collaboratori c set pasti_solo = p_solo and 'pasti' = any(coalesce(c.parti, '{}')) where c.id = (v ->> 'id')::uuid and c.user_id = public.mcp_uid_app();
  end if;
  return v;
end $$;

-- ═══════════════════════════════════════════════ 2. invito, cambio e anteprima con la posizione di «Pasti»
-- una chiamata = una transazione: fuori di qui nessuno vede il momento in mezzo. Se il secondo passo dice di no si torna indietro, e si risponde quel no
create or replace function public.cnd_invita(p_id uuid, p_email text, p_livello text, p_parti text[], p_visto text, p_solo boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v jsonb; v_s jsonb;
begin
  if p_solo is null then return jsonb_build_object('ok', false, 'errore', 'dati_non_validi'); end if;
  begin
    v := public.cnd_invita(p_id, p_email, p_livello, p_parti, p_visto);
    if v -> 'ok' is distinct from 'true'::jsonb or not p_solo then return v; end if;
    v_s := public.cnd_pasti_solo((v ->> 'id')::uuid, true);
    if v_s -> 'ok' is distinct from 'true'::jsonb then raise exception using errcode = 'CND01'; end if;
    return v;
  exception when sqlstate 'CND01' then return v_s;
  end;
end $$;
create or replace function public.cnd_cambia(p_id uuid, p_livello text, p_parti text[], p_visto text, p_solo boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v jsonb; v_s jsonb;
begin
  if p_solo is null then return jsonb_build_object('ok', false, 'errore', 'dati_non_validi'); end if;
  begin
    v := public.cnd_cambia(p_id, p_livello, p_parti, p_visto);
    if v -> 'ok' is distinct from 'true'::jsonb then return v; end if;
    v_s := public.cnd_pasti_solo(p_id, p_solo);
    if v_s -> 'ok' is distinct from 'true'::jsonb then raise exception using errcode = 'CND01'; end if;
    return v;
  exception when sqlstate 'CND01' then return v_s;
  end;
end $$;
-- «come lo vede», con la posizione scelta e non ancora salvata. Chi non è ancora invitato non ha segni: nessun pasto
create or replace function public.cnd_anteprima(p_uid uuid, p_progetto uuid, p_parti text[], p_come uuid, p_solo boolean)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v jsonb := public.cnd_anteprima(p_uid, p_progetto, p_parti, p_come);
begin
  if v -> 'ok' is distinct from 'true'::jsonb or p_solo is null then return v; end if;
  return jsonb_build_object('pasti_segnati', '[]'::jsonb) || v || jsonb_build_object('pasti_solo', p_solo);
end $$;

-- ═══════════════════════════════════════════════ 3. un tocco sul nome, dal pasto
-- `p_pasti` = lo stesso pasto com'è scritto negli Orari e in Pasti: [{"nome": "Cena", "giorno": "17/01"|null}], tutti o nessuno.
-- Chi aveva «Pasti» spento passa a «dove è segnato» e vede questo pasto solo. Chi li vede tutti non si tocca da qui: si cambia in «Condividi»
create or replace function public.cnd_pasto_tocca(p_invito uuid, p_pasti jsonb, p_vede boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := public.mcp_uid_app(); c record; z jsonb; v jsonb;
begin
  if v_uid is null then return jsonb_build_object('ok', false, 'errore', 'non_autenticato'); end if;
  if p_vede is null or jsonb_typeof(p_pasti) is distinct from 'array' then return jsonb_build_object('ok', false, 'errore', 'dati_non_validi'); end if;
  if jsonb_array_length(p_pasti) not between 1 and 4 or exists (select 1 from jsonb_array_elements(p_pasti) x where jsonb_typeof(x) <> 'object' or jsonb_typeof(x -> 'nome') is distinct from 'string') then
    return jsonb_build_object('ok', false, 'errore', 'dati_non_validi'); end if;
  select x.id, x.parti, x.pasti_solo into c from public.stageplot_condivisi x join public.stageplot_projects p on p.id = x.project_id
   where x.id = p_invito and p.user_id = v_uid and p.deleted_at is null and x.stato in ('invitato', 'attivo') for update of x;
  if c.id is null then return jsonb_build_object('ok', false, 'errore', 'non_trovato'); end if;
  if 'pasti' = any(c.parti) and not c.pasti_solo then return jsonb_build_object('ok', false, 'errore', 'tutti'); end if;
  begin   -- interruttore, nomi e tetto li guarda `cnd_pasto_vede`: un suo no annulla anche questo
    if p_vede and not 'pasti' = any(c.parti) then
      update public.stageplot_condivisi x set parti = public.cnd_parti(x.parti || array['pasti']), pasti_solo = true, pasti_segnati = '[]'::jsonb, versione = x.versione + 1,
             pasti_ristretti_il = clock_timestamp() where x.id = c.id;
    end if;
    for z in select x from jsonb_array_elements(p_pasti) x loop
      v := public.cnd_pasto_vede(c.id, z ->> 'nome', p_vede, z ->> 'giorno');
      if v -> 'ok' is distinct from 'true'::jsonb then raise exception using errcode = 'CND01'; end if;
    end loop;
  exception when sqlstate 'CND01' then return v;
  end;
  return v;
end $$;

-- ═══════════════════════════════════════════════ 4. cancellato il pasto, cade il segno
-- il pasto c'è ancora se una riga dice tutte le parole del suo nome: nel dubbio il segno resta, e con lui chi lo vedeva già
create or replace function public.cnd_pasto_scritto(p_nome text, p_testo text)
returns boolean language sql immutable set search_path = '' as $$
  select exists (select 1 from regexp_split_to_table(coalesce(p_testo, ''), '\n') r
                  where string_to_array(p_nome, ' ') <@ string_to_array(public.cnd_pasto_nome(r), ' '))
$$;
create or replace function public.cnd_pasti_spariti()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_id uuid := case when tg_op = 'DELETE' then old.project_id else new.project_id end; v_testo text;
begin
  if (case when tg_op = 'DELETE' then old.sezione else new.sezione end) not in ('pasti', 'convocazioni') then return null; end if;
  if not exists (select 1 from public.stageplot_condivisi c where c.project_id = v_id and c.pasti_segnati <> '[]'::jsonb) then return null; end if;
  select string_agg(s.testo, E'\n') into v_testo from public.stageplot_scheda_sezioni s where s.project_id = v_id and s.sezione in ('pasti', 'convocazioni');
  update public.stageplot_condivisi c set versione = c.versione + 1,
         pasti_segnati = (select coalesce(jsonb_agg(z.v order by z.o), '[]'::jsonb) from jsonb_array_elements(c.pasti_segnati) with ordinality z(v, o) where public.cnd_pasto_scritto(z.v ->> 'nome', v_testo))
   where c.project_id = v_id and exists (select 1 from jsonb_array_elements(c.pasti_segnati) z where not public.cnd_pasto_scritto(z ->> 'nome', v_testo));
  return null;
exception when others then return null;   -- la scheda si salva sempre: un segno rimasto è meno grave di un orario perso
end $$;
drop trigger if exists cnd_pasti_spariti on public.stageplot_scheda_sezioni;
create trigger cnd_pasti_spariti after update of testo or delete on public.stageplot_scheda_sezioni for each row execute function public.cnd_pasti_spariti();

-- ═══════════════════════════════════════════════ 5. chi ha accesso: la stessa della 0168, con `pasti` = i nomi sui pasti sono accesi per chi guarda
create or replace function public.cnd_chi(p_progetto uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_uid uuid := public.mcp_uid_app(); v_doc jsonb; v_out jsonb;
begin
  if v_uid is null then return jsonb_build_object('ok', false, 'errore', 'non_autenticato'); end if;
  select p.data into v_doc from public.stageplot_projects p where p.id = p_progetto and p.user_id = v_uid and p.deleted_at is null;
  if not found then return jsonb_build_object('ok', false, 'errore', 'non_trovato'); end if;
  select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'email', c.email, 'nome', case when c.stato = 'attivo' then public.cnd_titolare(c.user_id) ->> 'nome' end, 'livello', c.livello, 'parti', to_jsonb(c.parti), 'versione', c.versione,
           'pasti_solo', c.pasti_solo, 'pasti_segnati', c.pasti_segnati,
           'stato', case when c.stato = 'invitato' and c.scade_il <= now() then 'scaduto' else c.stato end,
           'creato_il', c.creato_il, 'scade_il', c.scade_il, 'risposto_il', c.risposto_il, 'chiuso_il', c.chiuso_il,
           -- quale versione vede (§ 6). `null` = la sua alternativa non c'è più: vede «sta sistemando il palco» e il titolare lo deve sapere
           'vede', case when c.stato in ('invitato', 'attivo') then (select case when s.x is null then null else (s.x - 'stato') - 'gruppo' end from (select public.cnd_scelta(v_doc, c.ancora, c.ancora_gruppo) x) s) end)
           order by c.creato_il desc, c.id), '[]'::jsonb) into v_out
    from (select * from public.stageplot_condivisi y where y.project_id = p_progetto order by (y.stato in ('invitato', 'attivo')) desc, y.creato_il desc limit 200) c;
  return jsonb_build_object('ok', true, 'attivo', public.cnd_attivo_per(v_uid), 'pasti', public.cnd_pasti_attivo_per(v_uid), 'condivisi', v_out);
end $$;

-- ═══════════════════════════════════════════════ 6. permessi (le funzioni ridefinite tengono i loro)
do $r$ declare f record; begin
  for f in select p.oid::regprocedure as firma, p.proname, p.pronargs from pg_proc p where p.pronamespace = 'public'::regnamespace
              and (p.proname in ('cnd_pasto_scritto', 'cnd_pasti_spariti', 'cnd_pasto_tocca') or (p.proname, p.pronargs) in (('cnd_invita', 6), ('cnd_cambia', 5), ('cnd_anteprima', 5), ('cnd_rubrica_salva', 5))) loop
    execute format('revoke all on function %s from public, anon, authenticated, service_role', f.firma);
    if f.proname in ('cnd_invita', 'cnd_cambia', 'cnd_rubrica_salva', 'cnd_pasto_tocca') then execute format('grant execute on function %s to authenticated', f.firma); end if;
    if f.proname = 'cnd_anteprima' then execute format('grant execute on function %s to service_role', f.firma); end if;
  end loop;
end $r$;
