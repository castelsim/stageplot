-- 0170 — Le proposte dei collaboratori: ciò che serve alle schermate (01/01/2027). Sta tutto dietro `condivisi_proposte` (0167), che resta SPENTO.
-- Specifica: analisi/2026-12-31_RUOLI_PROPOSTE/PROGETTO.md.
--
--   1. «Va bene» su una modifica entrata da sola: il proprietario l'ha vista e non gliela si mostra più (resta nella storia e nel concerto);
--   2. l'elenco del proprietario porta anche ciò che serve alla porta per dire prima, e non dopo il tocco, che la riga nel frattempo è cambiata;
--   3. `cnd_miei` dice `proposte: true` solo a interruttore acceso per chi chiede: il sito disegna ruoli e proposte solo allora. Da spento la risposta è quella di prima.
--
-- ORDINE DI PUBBLICAZIONE: db push, poi la funzione `proposte`, poi il sito, e SOLO DOPO l'interruttore.
-- Ritorno completo: queste righe, poi si rilanciano 0167 (`prp_elenco`) e 0169 (`cnd_miei`).
--   RITORNO: drop function public.prp_vista(uuid);
--   RITORNO: alter table public.stageplot_proposte drop column vista_il;
set lock_timeout = '5s';

alter table public.stageplot_proposte add column if not exists vista_il timestamptz;

create or replace function public.prp_vista(p_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := public.mcp_uid_app(); v_id uuid;
begin
  if v_uid is null then return jsonb_build_object('ok', false, 'errore', 'non_autenticato'); end if;
  if not public.prp_attivo_per(v_uid) then return jsonb_build_object('ok', false, 'errore', 'spento'); end if;
  update public.stageplot_proposte x set vista_il = coalesce(x.vista_il, now()) from public.stageplot_projects p
   where x.id = p_id and p.id = x.project_id and p.user_id = v_uid and p.deleted_at is null and x.stato = 'entrata' returning x.id into v_id;
  return case when v_id is null then jsonb_build_object('ok', false, 'errore', 'non_trovato') else jsonb_build_object('ok', true) end;
end $$;

-- come nella 0167, più `interno` (solo di quelle in attesa: lo usa la porta, che non lo fa uscire) e senza le entrate già viste
create or replace function public.prp_elenco(p_progetto uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_uid uuid := public.mcp_uid_app(); v_out jsonb;
begin
  if v_uid is null then return jsonb_build_object('ok', false, 'errore', 'non_autenticato'); end if;
  if not exists (select 1 from public.stageplot_projects p where p.id = p_progetto and p.user_id = v_uid and p.deleted_at is null) then return jsonb_build_object('ok', false, 'errore', 'non_trovato'); end if;
  if not public.prp_attivo_per(v_uid) then return jsonb_build_object('ok', false, 'errore', 'spento'); end if;
  select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id', m.id, 'invio', m.invio, 'stato', m.stato, 'nome', coalesce(m.base ->> 'titolo', m.base ->> 'nome', m.nome),
             'campi', to_jsonb(m.campi), 'prima', coalesce(m.base - 'omonime', m.prima), 'voluto', m.voluto, 'messaggio', m.messaggio, 'altra_ora', m.altra_ora, 'creata_il', m.creata_il, 'decisa_il', m.decisa_il,
             'chi', coalesce(m.chi ->> 'nome', m.chi ->> 'email'), 'condiviso', m.condiviso_id, 'annullabile', case when m.stato = 'entrata' then m.annulla is not null end,
             'interno', case when m.stato = 'in_attesa' then jsonb_build_object('gesto', m.gesto, 'base', m.base, 'riga_titolare', m.riga_titolare, 'giorno', m.giorno) end))
           order by (m.stato = 'in_attesa') desc, m.creata_il desc), '[]'::jsonb) into v_out
    from (select x.*, public.cnd_titolare(c.user_id) as chi from public.stageplot_proposte x join public.stageplot_condivisi c on c.id = x.condiviso_id
           where x.project_id = p_progetto and x.stato not in ('ritirata', 'chiusa') and not (x.stato = 'entrata' and x.vista_il is not null) order by (x.stato = 'in_attesa') desc, x.creata_il desc limit 200) m;
  return jsonb_build_object('ok', true, 'proposte', v_out, 'auto', (select coalesce(jsonb_agg(c.id order by c.id), '[]'::jsonb) from public.stageplot_condivisi c
    where c.project_id = p_progetto and c.auto_accetta));
end $$;

create or replace function public.cnd_miei()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v jsonb := public.cnd_miei_per(public.mcp_uid_app()); k text;
begin
  foreach k in array array['inviti', 'concerti'] loop
    if v ? k then v := jsonb_set(v, array[k], (select coalesce(jsonb_agg(((z.x - 'titolo') - 'luogo') - 'pasti_solo' order by z.o), '[]'::jsonb) from jsonb_array_elements(v -> k) with ordinality z(x, o))); end if;
  end loop;
  return v || case when public.cnd_pasti_attivo_per(public.mcp_uid_app()) then '{"pasti": true}'::jsonb else '{}'::jsonb end
           || case when public.prp_attivo_per(public.mcp_uid_app()) then '{"proposte": true}'::jsonb else '{}'::jsonb end;
end $$;

-- le funzioni ridefinite tengono i loro permessi
revoke all on function public.prp_vista(uuid) from public, anon, authenticated, service_role;
grant execute on function public.prp_vista(uuid) to authenticated;
