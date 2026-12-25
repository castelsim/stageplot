\set ON_ERROR_STOP on
create or replace function pg_temp.chk(c boolean, m text) returns void language plpgsql as $$ begin if c is not true then raise exception 'PROVA FALLITA: %', m; end if; end $$;
insert into auth.users (id) values ('00000000-0000-0000-0000-0000000000a1');
insert into public.mcp_abilitati (user_id) values ('00000000-0000-0000-0000-0000000000a1');
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', false);

do $$
declare
  U uuid := '00000000-0000-0000-0000-0000000000a1'; P uuid := '10000000-0000-0000-0000-000000000001';
  r jsonb; k jsonb; kc text; kid uuid; E text := 'condivisione_non_permessa';
begin
  -- ═══ righe preesistenti alla migrazione: spente (anche con scrittura accesa); inserimenti diretti: spenti di serie
  perform pg_temp.chk(public.mcp_permesso('00000000-0000-0000-0000-0000000000b1', null, 'spk_vecchia', 'condivisione') is false, 'chiave esistente: spenta');
  perform pg_temp.chk(public.mcp_permesso('00000000-0000-0000-0000-0000000000b1', 'app-vecchia', null, 'condivisione') is false
    and public.mcp_permesso('00000000-0000-0000-0000-0000000000b1', 'app-vecchia', null, 'scrittura') is true, 'app esistente: condivisione spenta, scrittura com''era');
  perform pg_temp.chk(public.mcp_link_vivo('spk_vecchia', P, 'crea', null) ->> 'errore' = E, 'chiave esistente: crea rifiutato');
  insert into public.mcp_chiavi (user_id, impronta, prefisso, nome) values (U, 'x', 'spk_x', 'diretta');
  insert into public.mcp_permessi (user_id, client_id) values (U, 'app-diretta');
  perform pg_temp.chk((select not condivisione from public.mcp_chiavi where prefisso = 'spk_x') and (select not condivisione from public.mcp_permessi where client_id = 'app-diretta'), 'colonne spente di serie');
  delete from public.mcp_chiavi where prefisso = 'spk_x'; delete from public.mcp_permessi where client_id = 'app-diretta';

  -- ═══ chiave spk_: di serie la condivisione è SPENTA
  select public.mcp_chiave_crea('prova') into k; kc := k ->> 'chiave'; kid := (k ->> 'id')::uuid;
  perform pg_temp.chk((k ->> 'condivisione')::boolean is false, 'chiave nuova: condivisione spenta');
  perform pg_temp.chk((public.mcp_chiavi_mie() -> 'chiavi' -> 0 ->> 'condivisione')::boolean is false, 'chiavi_mie mostra il campo, spento');
  perform pg_temp.chk(public.mcp_permesso(U, null, kc, 'condivisione') is false, 'mcp_permesso: spenta');
  for r in select public.mcp_link_vivo(kc, P, a, null) from unnest(array['crea','rigenera']) a loop
    perform pg_temp.chk(r ->> 'errore' = E, 'chiave senza permesso: crea/rigenera rifiutati');
  end loop;
  perform pg_temp.chk((public.mcp_link_vivo(kc, P, 'leggi', null) ->> 'ok')::boolean, 'chiave senza permesso: leggi libera');
  perform pg_temp.chk((public.mcp_link_vivo(kc, P, 'revoca', null) ->> 'ok')::boolean, 'chiave senza permesso: revoca libera');
  perform pg_temp.chk(public.mcp_scheda_leggi(kc, P, null, true) ->> 'errore' = E, 'chiave senza permesso: telefoni in chiaro rifiutati (scheda)');
  perform pg_temp.chk((public.mcp_scheda_leggi(kc, P, null, false) ->> 'ok')::boolean, 'chiave senza permesso: scheda con telefoni oscurati ok');
  perform pg_temp.chk((public.mcp_scheda_leggi(kc, P) ->> 'ok')::boolean, 'chiave senza permesso: scheda di serie ok');
  perform pg_temp.chk(public.mcp_prossimi_eventi(kc, current_date, current_date, null, null, true) ->> 'errore' = E, 'chiave senza permesso: telefoni rifiutati (eventi)');
  perform pg_temp.chk((public.mcp_prossimi_eventi(kc, current_date, current_date) ->> 'ok')::boolean, 'chiave senza permesso: eventi ok');

  -- accensione dalla funzione dell'app, e solo quel campo si muove
  r := public.mcp_chiave_permessi_imposta(kid, null, null, true);
  perform pg_temp.chk((r ->> 'condivisione')::boolean and (r ->> 'aggiunte')::boolean and not (r ->> 'scrittura')::boolean, 'accesa solo la condivisione, gli altri due invariati');
  perform pg_temp.chk((public.mcp_link_vivo(kc, P, 'crea', null) ->> 'ok')::boolean and (public.mcp_link_vivo(kc, P, 'rigenera', null) ->> 'ok')::boolean, 'chiave con permesso: crea e rigenera passano');
  perform pg_temp.chk((public.mcp_scheda_leggi(kc, P, null, true) -> 'telefoni')::boolean, 'chiave con permesso: telefoni in chiaro passano (scheda)');
  perform pg_temp.chk((public.mcp_prossimi_eventi(kc, current_date, current_date, null, null, true) -> 'telefoni')::boolean, 'chiave con permesso: telefoni passano (eventi)');
  r := public.mcp_chiave_permessi_imposta(kid, true, null, null);
  perform pg_temp.chk((r ->> 'condivisione')::boolean, 'se non lo nomino, la condivisione non si spegne');
  perform pg_temp.chk((public.mcp_chiave_permessi_imposta(kid, null, null, false) ->> 'condivisione')::boolean is false, 'si spegne');
  perform pg_temp.chk(public.mcp_link_vivo(kc, P, 'crea', null) ->> 'errore' = E, 'spenta di nuovo: crea rifiutato');
  -- un'altra chiave dello stesso account non eredita
  k := public.mcp_chiave_crea('seconda', false, true, true);
  perform pg_temp.chk((k ->> 'condivisione')::boolean and public.mcp_permesso(U, null, k ->> 'chiave', 'condivisione'), 'chiave creata con condivisione accesa');
  perform pg_temp.chk(public.mcp_permesso(U, null, kc, 'condivisione') is false, 'la prima resta spenta');
  -- chiave revocata: nessun permesso
  update public.mcp_chiavi set revocata_il = now() where id = kid;
  perform pg_temp.chk(public.mcp_permesso(U, null, kc, 'condivisione') is false, 'chiave revocata: spenta');
  perform pg_temp.chk(public.mcp_permesso(null, null, kc, 'condivisione') is false and public.mcp_permesso(U, null, null, 'condivisione') is false, 'senza account o senza credenziale: spenta');
  perform pg_temp.chk(public.mcp_permesso(U, null, kc, 'altro') is false, 'tipo sconosciuto: falso');

  -- ═══ token OAuth (client_id nel JWT)
  perform set_config('request.jwt.claims', '{"client_id":"app-a","sub":"00000000-0000-0000-0000-0000000000a1"}', false);
  perform pg_temp.chk(public.mcp_utente_link_vivo(P, 'crea') ->> 'errore' = E, 'app senza riga: crea rifiutato');
  perform pg_temp.chk(public.mcp_utente_link_vivo(P, 'rigenera') ->> 'errore' = E, 'app senza riga: rigenera rifiutato');
  perform pg_temp.chk((public.mcp_utente_link_vivo(P, 'leggi') ->> 'ok')::boolean and (public.mcp_utente_link_vivo(P, 'revoca') ->> 'ok')::boolean, 'app senza riga: leggi e revoca liberi');
  perform pg_temp.chk(public.mcp_utente_scheda_leggi(P, null, true) ->> 'errore' = E and public.mcp_utente_prossimi_eventi(current_date, current_date, null, null, true) ->> 'errore' = E, 'app senza riga: telefoni rifiutati');
  perform pg_temp.chk((public.mcp_utente_scheda_leggi(P) ->> 'ok')::boolean and (public.mcp_utente_prossimi_eventi(current_date, current_date) ->> 'ok')::boolean, 'app senza riga: letture normali ok');
  -- l'app imposta i permessi con la sessione normale (niente client_id)
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1"}', false);
  r := public.mcp_permessi_imposta('app-a', null, null, null);
  perform pg_temp.chk((r ->> 'condivisione')::boolean is false and (r ->> 'aggiunte')::boolean, 'riga nuova: condivisione spenta, note accese');
  perform set_config('request.jwt.claims', '{"client_id":"app-a","sub":"00000000-0000-0000-0000-0000000000a1"}', false);
  perform pg_temp.chk(public.mcp_utente_link_vivo(P, 'crea') ->> 'errore' = E, 'app con note accese e condivisione spenta: crea rifiutato (non legge le note)');
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1"}', false);
  r := public.mcp_permessi_imposta('app-c', null, false, true);   -- note spente ma condivisione accesa: i campi sono indipendenti
  perform pg_temp.chk((r ->> 'condivisione')::boolean and not (r ->> 'aggiunte')::boolean, 'app-c: note spente, condivisione accesa');
  perform pg_temp.chk(public.mcp_permesso(U, 'app-c', null, 'condivisione') is true and public.mcp_permesso(U, 'app-c', null, 'aggiunte') is false, 'app-c: i due permessi sono indipendenti');
  r := public.mcp_permessi_imposta('app-a', null, null, true);
  perform pg_temp.chk((r ->> 'condivisione')::boolean, 'accesa per app-a');
  r := public.mcp_permessi_imposta('app-a', true, null, null);
  perform pg_temp.chk((r ->> 'condivisione')::boolean and (r ->> 'scrittura')::boolean, 'app-a: se non nomino la condivisione resta accesa');
  perform pg_temp.chk((public.mcp_permessi_mie() -> 'app' -> 0 ->> 'condivisione')::boolean, 'permessi_mie mostra il campo');
  perform set_config('request.jwt.claims', '{"client_id":"app-a","sub":"00000000-0000-0000-0000-0000000000a1"}', false);
  perform pg_temp.chk((public.mcp_utente_link_vivo(P, 'crea') ->> 'ok')::boolean and (public.mcp_utente_scheda_leggi(P, null, true) -> 'telefoni')::boolean
    and (public.mcp_utente_prossimi_eventi(current_date, current_date, null, null, true) -> 'telefoni')::boolean, 'app-a con permesso: tutto passa');
  -- un'altra app dello stesso account non eredita
  perform set_config('request.jwt.claims', '{"client_id":"app-b","sub":"00000000-0000-0000-0000-0000000000a1"}', false);
  perform pg_temp.chk(public.mcp_utente_link_vivo(P, 'crea') ->> 'errore' = E, 'app-b non eredita da app-a');
  begin
    perform public.mcp_chiavi_mie();
    raise exception 'PROVA FALLITA: il token OAuth ha letto l''elenco delle chiavi';
  exception when sqlstate 'PT403' then null;
  end;
  -- un token OAuth non può accendere nulla (sessione normale richiesta)
  begin
    perform public.mcp_permessi_imposta('app-b', null, null, true);
    raise exception 'PROVA FALLITA: il token OAuth ha cambiato i permessi';
  exception when sqlstate 'PT403' then null;
  end;
  begin
    perform public.mcp_chiave_permessi_imposta(kid, null, null, true);
    raise exception 'PROVA FALLITA: il token OAuth ha cambiato i permessi della chiave';
  exception when sqlstate 'PT403' then null;
  end;

  -- ═══ le firme vecchie non esistono più (nessun doppione ambiguo) e i permessi di esecuzione sono quelli di oggi
  perform pg_temp.chk((select count(*) from pg_proc where proname in ('mcp_permessi_imposta', 'mcp_chiave_permessi_imposta', 'mcp_chiave_crea') and pronamespace = 'public'::regnamespace) = 3, 'una sola firma per funzione');
  perform pg_temp.chk(not has_function_privilege('anon', 'public.mcp_permessi_imposta(text, boolean, boolean, boolean)', 'execute')
    and has_function_privilege('authenticated', 'public.mcp_permessi_imposta(text, boolean, boolean, boolean)', 'execute')
    and has_function_privilege('service_role', 'public.mcp_chiave_crea(text, boolean, boolean, boolean)', 'execute')
    and not has_function_privilege('anon', 'public.mcp_chiave_crea(text, boolean, boolean, boolean)', 'execute')
    and not has_function_privilege('anon', 'public.mcp_chiave_permessi_imposta(uuid, boolean, boolean, boolean)', 'execute'), 'grant/revoke delle firme nuove');
end $$;
