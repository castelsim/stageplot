-- 0152 · palco_consegne_mie: quali versioni di un MIO progetto sono già state consegnate, secondo il server.
--
-- L'app, per decidere se una versione si può riportare indietro, guardava solo il documento. Il server guarda anche due cose che l'app non può leggere:
-- i PDF fatti dall'assistente (`mcp_palco_esportazioni`) e i link vivi (`mcp_link_vivi`). Senza, «Annulla» e «Ripristina» potevano riscrivere sul posto una versione consegnata.
-- Sola lettura, solo id di scena in uscita, nessuna regola nuova: sono `palco_esportata_scena` e `palco_condivisa_scena` della 0149.
-- Chiede la 0149. Da sola non cambia nulla per nessuno: la chiama solo l'app con il pannello di lavoro acceso.
-- Ritorno indietro: `supabase/tests/palco_consegne/ritorno_indietro.sql` (provato in CI).
create or replace function public.palco_consegne_mie(p_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_uid uuid := public.mcp_uid_app(); v_data jsonb;   -- i token OAuth sono respinti dentro `mcp_uid_app`
begin
  if v_uid is null then return jsonb_build_object('ok', false, 'errore', 'sessione_richiesta'); end if;
  select p.data into v_data from public.stageplot_projects p where p.id = p_id and p.user_id = v_uid and p.deleted_at is null;
  if not found then return jsonb_build_object('ok', false, 'errore', 'non_trovato'); end if;
  return jsonb_build_object('ok', true, 'fisse', coalesce((
    select jsonb_agg(z.val ->> 'id' order by z.o)
      from jsonb_array_elements(case when jsonb_typeof(v_data -> 'variants') = 'array' then v_data -> 'variants' else '[]'::jsonb end) with ordinality z(val, o)
     where jsonb_typeof(z.val) = 'object' and z.val ->> 'id' is not null
       and (public.palco_esportata_scena(p_id, z.val ->> 'id', coalesce(z.val -> 'state', '{}'::jsonb)) or public.palco_condivisa_scena(p_id, v_data, z.val ->> 'id'))), '[]'::jsonb));
end $$;

revoke all on function public.palco_consegne_mie(uuid) from public, anon;
grant execute on function public.palco_consegne_mie(uuid) to authenticated, service_role;
