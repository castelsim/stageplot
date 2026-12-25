-- 0137 (PROVVISORIO: il numero definitivo lo dà l'ordine di merge) — MCP C4: ricerche e filtri (difetti 7 e 8 del rapporto del 25/12/2026).
--
--  Difetto 7 · `pe_filtra` (prossimi_eventi, `cerca`):
--    · un NUMERO in `cerca` (una cifra o più) si confronta per UGUAGLIANZA con la colonna N° della scaletta («7» = brano 7, non «17» né «7:00»); nelle altre sezioni
--      è un numero intero a sé nella riga (non dentro un altro numero);
--    · le parole di un solo carattere si scartavano in silenzio e, se non ne restava nessuna, tornava la sezione intera come se fosse filtrata: ora la risposta porta
--      `ignorato: true` (e `pe_eventi_per` lo passa come `filtro_ignorato: true` nella sezione: campo NUOVO e facoltativo);
--  Difetto 8 · `sch_cerca_per` (cerca_schede):
--    · il NOME della sezione (Mixerini, Convocazioni…) conta come testo cercabile, ma una parola del solo titolo del progetto NON fa trovare la sezione (altrimenti ogni
--      sezione del progetto sarebbe un risultato): serve almeno una parola nel testo della sezione, oppure tutte le parole nel nome della sezione;
--    · zero risultati con più parole → ripiego «almeno una parola» con `parziale: true`;
--    · più di 6 parole → errore chiaro `forma_non_valida` (prima: taglio silenzioso → 0 risultati);
--    · il limite `quante` si applica DOPO l'ordinamento (data dell'evento, poi ultima modifica), non prima. Corpo in `sch_cerca_corpo` (interna).
--  Stesse firme, stessi permessi (la `create or replace` li conserva); `pe_eventi_per` è la definizione della 0121 con UNA sola riga in più (`filtro_ignorato`).
--
-- RITORNO INDIETRO (in quest'ordine; si parte dalle ULTIME definizioni, che sono quelle già in produzione):
--   1. `pe_filtra`   → rimettere la definizione di `supabase/migrations/0121_mcp_prossimi_eventi.sql` righe 23-57;
--   2. `pe_eventi_per`→ rimettere la definizione di `supabase/migrations/0121_mcp_prossimi_eventi.sql` righe 60-128 (la differenza è la sola riga `'filtro_ignorato'`);
--   3. `sch_cerca_per` → rimettere la definizione di `supabase/migrations/0118_scheda_cerca_radice.sql` righe 25-49;
--   4. `drop function public.sch_cerca_corpo(uuid, text[], integer, boolean);`
--   (la Edge Function `mcp` di prima ignora i campi nuovi: non serve toglierla prima.)
set lock_timeout = '5s';

-- ═══════════════════════════════════════════════ 1. il filtro delle righe (prossimi_eventi)
create or replace function public.pe_filtra(p_testo text, p_sezione text, p_cerca text, p_tel boolean)
returns jsonb language plpgsql immutable set search_path = '' as $$
declare
  v_masc text := case when coalesce(p_tel, false) then coalesce(p_testo, '') else public.sch_maschera(coalesce(p_testo, '')) end;
  v_rad text[]; v_num text[];                                   -- parole (radice) e numeri interi chiesti
  v_righe text[] := string_to_array(v_masc, E'\n');
  v_tab boolean := public.sch_colonne(p_sezione) is not null;
  v_out text[] := '{}'; v_corpo text[] := '{}'; v_trovate text[] := '{}';
  v_i integer; v_riga text; v_conf text; v_testa integer := 0; v_ok boolean; v_x text; v_c text[];
  v_chiesto boolean := btrim(coalesce(p_cerca, '')) <> '';
begin
  select coalesce(array_agg(public.sch_radice(x)) filter (where x !~ '^[0-9]+$' and char_length(x) >= 2), '{}'),
         coalesce(array_agg(coalesce(nullif(ltrim(x, '0'), ''), '0')) filter (where x ~ '^[0-9]+$'), '{}')
    into v_rad, v_num
    from (select x from unnest(regexp_split_to_array(btrim(coalesce(p_cerca, '')), '[\s,;]+')) x where x <> '' limit 6) q;
  -- le righe che non sono la tabella della sezione: intestazione = la prima riga di tabella e il suo separatore `|---|---|`
  for v_i in 1 .. coalesce(cardinality(v_righe), 0) loop
    v_riga := v_righe[v_i];
    if v_tab and v_testa < 2 and public.sch_celle(v_riga) is not null and (v_testa = 0 or v_riga ~ '^\s*\|[\s:|-]+\|\s*$') then
      v_out := v_out || v_riga; v_testa := v_testa + 1; continue;
    end if;
    if btrim(v_riga) = '' then continue; end if;
    v_corpo := v_corpo || v_riga;
  end loop;
  if cardinality(v_rad) = 0 and cardinality(v_num) = 0 then
    -- niente da cercare: il testo com'è. Se qualcosa era stato chiesto ma non è utilizzabile (una lettera sola) lo si DICE: `ignorato`, mai l'aria di un filtro riuscito
    return jsonb_build_object('testo', array_to_string(v_out || v_corpo, E'\n'), 'righe', cardinality(v_corpo), 'senza_esito', false, 'ignorato', v_chiesto);
  end if;
  if cardinality(v_corpo) = 0 then   -- sezione vuota: niente da filtrare
    return jsonb_build_object('testo', array_to_string(v_out, E'\n'), 'righe', 0, 'senza_esito', false, 'ignorato', false);
  end if;
  foreach v_riga in array v_corpo loop
    v_conf := public.sch_fold(case when coalesce(p_tel, false) then v_riga else regexp_replace(v_riga, '••• [0-9]{4}', ' ', 'g') end);
    v_ok := false;
    foreach v_x in array v_rad loop if strpos(v_conf, v_x) > 0 then v_ok := true; end if; end loop;
    foreach v_x in array v_num loop
      if p_sezione = 'scaletta' and v_tab then
        v_c := public.sch_celle(v_riga);   -- il numero è il N° del brano: uguaglianza con la PRIMA cella (anche «07» o «7.»)
        if v_c is not null and cardinality(v_c) >= 1 and v_c[1] ~ ('^0*' || v_x || '\.?$') then v_ok := true; end if;
      elsif v_conf ~ ('(^|[^0-9])0*' || v_x || '([^0-9]|$)') then
        v_ok := true;                       -- altre sezioni: il numero intero come parola a sé («7» non è dentro «17» o «2027»)
      end if;
    end loop;
    if v_ok then v_trovate := v_trovate || v_riga; end if;
  end loop;
  if cardinality(v_trovate) = 0 then
    return jsonb_build_object('testo', array_to_string(v_out || v_corpo, E'\n'), 'righe', cardinality(v_corpo), 'senza_esito', true, 'ignorato', false);
  end if;
  return jsonb_build_object('testo', array_to_string(v_out || v_trovate, E'\n'), 'righe', cardinality(v_trovate), 'senza_esito', false, 'ignorato', false);
end $$;

-- ═══════════════════════════════════════════════ 2. pe_eventi_per: com'era nella 0121, più `filtro_ignorato`
create or replace function public.pe_eventi_per(p_uid uuid, p_dal date, p_al date, p_sezione text, p_cerca text, p_tel boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_sez text; v_q text := left(btrim(regexp_replace(coalesce(p_cerca, ''), '[[:cntrl:]]', ' ', 'g')), 60); v_tel boolean := coalesce(p_tel, false);
  v_eventi jsonb := '[]'::jsonb; v_tutti jsonb; v_in integer; v_sd integer; v_rec jsonb; r record; v_sezione jsonb; v_f jsonb; v_s record; v_o jsonb;
begin
  if p_dal is null or p_al is null or p_dal > p_al or p_al - p_dal > 30 then
    return jsonb_build_object('ok', false, 'errore', 'forma_non_valida', 'elenco', jsonb_build_array('finestra: da 1 a 31 giorni'));
  end if;
  if p_sezione is not null then
    v_sez := public.sch_sezione(p_sezione);
    if v_sez is null then return jsonb_build_object('ok', false, 'errore', 'forma_non_valida', 'elenco', jsonb_build_array('sezione sconosciuta')); end if;
  end if;
  if v_q <> '' and v_sez is null then
    return jsonb_build_object('ok', false, 'errore', 'forma_non_valida', 'elenco', jsonb_build_array('cerca richiede sezione'));
  end if;

  -- UNA sola lettura dei documenti del titolare (la parte pesante): per ogni progetto l'evento (regola della 0119) e il luogo; il resto si ricava da questo elenco leggero
  select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'titolo', p.title, 'agg', p.updated_at, 'ev', e.ev,
                  'luogo', coalesce(nullif(public.sch_t(public.ev_stato_attivo(p.data) -> 'luogo', 120), ''),
                                    (regexp_match(i.testo, '^[ \t]*Luogo[ \t]*:[ \t]*(.+?)[ \t]*$', 'ni'))[1]))), '[]'::jsonb)
    into v_tutti
    from public.stageplot_projects p
    left join public.stageplot_scheda_sezioni i on i.project_id = p.id and i.sezione = 'info'
    cross join lateral (select public.ev_evento(p.data, i.testo) as ev) e
   where p.user_id = p_uid and p.deleted_at is null;

  select count(*) filter (where public.ev_in_finestra(x.ev, p_dal, p_al)),
         count(*) filter (where x.ev ->> 'data' is null and x.ev -> 'date_discordi' is null)
    into v_in, v_sd
    from jsonb_to_recordset(v_tutti) as x(id uuid, titolo text, agg timestamptz, ev jsonb, luogo text);

  -- gli eventi nella finestra, in ordine di data e di ora (senza ora in fondo al giorno); date discordi: per l'ordine conta la data che cade nella finestra
  for r in
    select x.id, x.titolo, x.ev, x.luogo
      from jsonb_to_recordset(v_tutti) as x(id uuid, titolo text, agg timestamptz, ev jsonb, luogo text)
     where public.ev_in_finestra(x.ev, p_dal, p_al)
     order by coalesce((x.ev ->> 'data')::date, (select min(d) from unnest(array[(x.ev #>> '{date_discordi,documento}')::date, (x.ev #>> '{date_discordi,scheda}')::date]) d where d between p_dal and p_al)), coalesce(x.ev ->> 'ora', '99:99'), x.id
     limit 10
  loop
    v_sezione := null;
    if v_sez is not null then
      -- come `leggi_scheda`: la scheda si apre alla prima richiesta (proprietario e Cestino li ricontrolla `sch_assicura`)
      if public.sch_assicura(p_uid, r.id) then
        select s.versione, s.testo into v_s from public.stageplot_scheda_sezioni s where s.project_id = r.id and s.sezione = v_sez;
        if found then
          v_f := public.pe_filtra(v_s.testo, v_sez, v_q, v_tel);
          v_sezione := jsonb_build_object('sezione', v_sez, 'nome', public.sch_nome(v_sez), 'versione', v_s.versione, 'righe', v_f -> 'righe',
                                          'testo', v_f ->> 'testo', 'filtro_senza_esito', case when (v_f ->> 'senza_esito')::boolean then true end,
                                          'filtro_ignorato', case when (v_f ->> 'ignorato')::boolean then true end);
        end if;
      end if;
    end if;
    v_o := r.ev || jsonb_build_object('id', r.id, 'titolo', case when v_tel then r.titolo else public.sch_maschera(r.titolo) end,
                   'luogo', case when v_tel then r.luogo else public.sch_maschera(r.luogo) end, 'sezione', v_sezione);
    v_eventi := v_eventi || jsonb_build_array(v_o);
  end loop;

  -- i 5 progetti senza data più recenti: aggiornati nei 30 giorni prima di `dal` (ora di Roma: nessun orologio)
  select coalesce(jsonb_agg(jsonb_build_object('id', z.id, 'titolo', case when v_tel then z.titolo else public.sch_maschera(z.titolo) end, 'aggiornato_il', z.agg)
                            order by z.agg desc, z.id), '[]'::jsonb)
    into v_rec
    from (select x.id, x.titolo, x.agg from jsonb_to_recordset(v_tutti) as x(id uuid, titolo text, agg timestamptz, ev jsonb, luogo text)
           where x.ev ->> 'data' is null and x.ev -> 'date_discordi' is null
             and x.agg >= (p_dal::timestamp at time zone 'Europe/Rome') - interval '30 days'
           order by x.agg desc, x.id limit 5) z;

  return jsonb_build_object('ok', true, 'eventi', jsonb_strip_nulls(v_eventi), 'altri', greatest(v_in - 10, 0),
                            'senza_data', jsonb_build_object('totale', v_sd, 'recenti', v_rec));
end $$;

-- ═══════════════════════════════════════════════ 3. cerca_schede
-- corpo comune: p_tutte = ogni parola deve esserci (nel testo della sezione, nel suo nome); false = ne basta una (ripiego)
create or replace function public.sch_cerca_corpo(p_uid uuid, p_tok text[], p_q integer, p_tutte boolean)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', y.project_id, 'progetto', y.title, 'data', y.data, 'sezione', y.sezione,
        'nome', public.sch_nome(y.sezione), 'estratto', y.estratto) order by y.chiave desc nulls last, y.aggiornato_il desc), '[]'::jsonb)
  from (
    select z.project_id, z.title, z.sezione, z.aggiornato_il, z.data, z.chiave,
           case when public.sch_colonne(z.sezione) is not null and z.pos > 0 then
                  left(coalesce((regexp_match(substr(z.m, 1, z.pos - 1), '[^' || E'\n' || ']*$'))[1], '') || coalesce((regexp_match(substr(z.m, z.pos), '^[^' || E'\n' || ']*'))[1], ''), 400)
                else replace(substr(z.m, greatest(1, case when z.pos > 0 then z.pos - 60 else 1 end), 160), E'\n', ' ') end as estratto
      from (
        select b.project_id, b.title, b.sezione, b.aggiornato_il, b.m, b.data,
               case when b.data is not null then substr(b.data, 7, 4) || substr(b.data, 4, 2) || substr(b.data, 1, 2) end as chiave,
               coalesce((select min(strpos(b.f, t)) from unnest(p_tok) t where strpos(b.f, t) > 0), 0) as pos
          from (
            select s.project_id, p.title, s.sezione, s.aggiornato_il, public.sch_maschera(s.testo) as m, public.sch_fold(public.sch_maschera(s.testo)) as f,
                   public.sch_fold(s.testo) as ft, public.sch_fold(public.sch_nome(s.sezione) || ' ' || s.sezione) as nome,
                   public.sch_fold(p.title) as titolo,
                   (select (regexp_match(i.testo, 'Data:\s*([0-9]{2}/[0-9]{2}/[0-9]{4})'))[1] from public.stageplot_scheda_sezioni i
                     where i.project_id = s.project_id and i.sezione = 'info') as data
              from public.stageplot_scheda_sezioni s join public.stageplot_projects p on p.id = s.project_id
             where s.user_id = p_uid and p.user_id = p_uid and p.deleted_at is null) b
         where case when p_tutte then
                 -- ogni parola nel testo, nel nome della sezione o nel titolo; ma almeno una nel testo, oppure tutte nel nome (il titolo da solo non basta: ogni sezione del progetto sarebbe un risultato)
                 not exists (select 1 from unnest(p_tok) t where strpos(b.ft, t) = 0 and strpos(b.nome, t) = 0 and strpos(b.titolo, t) = 0)
                 and (exists (select 1 from unnest(p_tok) t where strpos(b.ft, t) > 0)
                      or not exists (select 1 from unnest(p_tok) t where strpos(b.nome, t) = 0))
               else exists (select 1 from unnest(p_tok) t where strpos(b.ft, t) > 0) end
         order by case when b.data is not null then substr(b.data, 7, 4) || substr(b.data, 4, 2) || substr(b.data, 1, 2) end desc nulls last, b.aggiornato_il desc
         limit p_q) z
  ) y
$$;
revoke all on function public.sch_cerca_corpo(uuid, text[], integer, boolean) from public, anon, authenticated;
grant execute on function public.sch_cerca_corpo(uuid, text[], integer, boolean) to service_role;

create or replace function public.sch_cerca_per(p_uid uuid, p_parole text, p_quante integer)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_tok text[]; v_n integer; v_q integer := least(greatest(coalesce(p_quante, 10), 1), 20); v_r jsonb;
begin
  select coalesce(array_agg(public.sch_radice(x)), '{}'), count(*) into v_tok, v_n
    from unnest(regexp_split_to_array(lower(btrim(coalesce(p_parole, ''))), '\s+')) x where char_length(x) >= 2;
  if v_n > 6 then
    return jsonb_build_object('ok', false, 'errore', 'forma_non_valida', 'elenco', jsonb_build_array('parole: al massimo 6 (cerca meno parole)'));
  end if;
  if cardinality(v_tok) = 0 or char_length(coalesce(p_parole, '')) > 100 then
    return jsonb_build_object('ok', false, 'errore', 'forma_non_valida', 'elenco', jsonb_build_array('parole: da 2 a 100 caratteri'));
  end if;
  v_r := public.sch_cerca_corpo(p_uid, v_tok, v_q, true);
  if jsonb_array_length(v_r) = 0 and cardinality(v_tok) > 1 then
    v_r := public.sch_cerca_corpo(p_uid, v_tok, v_q, false);   -- ripiego: almeno una parola, dichiarato
    return jsonb_build_object('ok', true, 'risultati', v_r, 'parziale', jsonb_array_length(v_r) > 0);
  end if;
  return jsonb_build_object('ok', true, 'risultati', v_r);
end $$;
