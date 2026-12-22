-- 0106 · Contatori anonimi degli errori del browser (22/12/2026, lotto 3 della revisione di qualità, A5-01).
-- File preparato: NON applicato. Lo lancia Simone (`supabase db push --linked --dry-run` prima, poi senza `--dry-run`),
-- poi il deploy `supabase functions deploy track-landing --project-ref vsodplqkuvnsdiikvmjb --use-api`.
-- Ordine: PRIMA questa migrazione, POI la funzione, POI il sito (altrimenti i colpi escono 204 e si perdono, senza danno).
--
-- COSA. Un contatore GIORNALIERO per tipo di errore × build × famiglia di browser × sistema. Risponde a: «un iOS vecchio o un
-- salvataggio che fallisce, su quale browser, da quale versione del sito?». Oggi nessun errore arriva a nessuno.
--
-- COSA NON È. Nessun testo dell'errore, nessun URL, nessun IP, nessun user agent grezzo, nessun identificatore del progetto o
-- della persona, nessuna riga per evento. Stesso modello di uso_counters (0093): nessuna policy, il browser NON scrive;
-- scrive solo la Edge Function track-landing con la service key, dopo aver ricondotto ogni valore a un elenco chiuso.
-- Il giorno lo mette il server. «build» = i primi 12 caratteri esadecimali del commit pubblicato (schema fisso, non testo libero).
-- Righe massime per giorno e build: 6 tipi × 6 browser × 6 sistemi = 216.

create table if not exists public.errori_counters (
  day date not null,
  tipo text not null,
  build text not null,
  browser text not null,
  os text not null,
  count int not null default 0,
  primary key (day, tipo, build, browser, os)
);
alter table public.errori_counters enable row level security;
-- come feedback e uso_counters (0100): nessun permesso di tabella al browser, nemmeno con le grant di serie di Supabase; scrive solo la funzione con la service key.
revoke all on table public.errori_counters from anon, authenticated;

alter table public.errori_counters drop constraint if exists errori_counters_shape;
alter table public.errori_counters
  add constraint errori_counters_shape
    check (
      tipo in ('js_error', 'promise', 'salvataggio_fallito', 'librerie_pdf', 'png', 'quota_locale')
      and build ~ '^[0-9a-f]{7,12}$'
      and browser in ('chrome', 'safari', 'firefox', 'edge', 'samsung', 'altro')
      and os in ('ios', 'android', 'mac', 'windows', 'linux', 'altro')
      and count >= 0
    );

-- Seconda serratura dei token OAuth (0104 § 6): ogni tabella di public ha `o3_oauth_nega` RESTRICTIVE; una tabella nata dopo la 0104 la vuole (lo verifica il test rls-difese-oauth).
drop policy if exists o3_oauth_nega on public.errori_counters;
create policy o3_oauth_nega on public.errori_counters as restrictive for all to authenticated
  using (not coalesce((select auth.jwt()) ? 'client_id', false))
  with check (not coalesce((select auth.jwt()) ? 'client_id', false));

-- Incremento atomico di oggi; il giorno lo decide il server.
create or replace function public.errore_counter_hit(p_tipo text, p_build text, p_browser text, p_os text)
returns void
language plpgsql
security definer
set search_path = pg_catalog
as $$
begin
  insert into public.errori_counters as c (day, tipo, build, browser, os, count)
  values (current_date, p_tipo, p_build, p_browser, p_os, 1)
  on conflict (day, tipo, build, browser, os)
  do update set count = c.count + 1;
end;
$$;

revoke execute on function public.errore_counter_hit(text, text, text, text) from public, anon, authenticated;
grant execute on function public.errore_counter_hit(text, text, text, text) to service_role;

-- Come si leggono i numeri (ops/misure-errori.py, dal dump del backup):
--   errori 7 giorni per browser:  select browser, os, tipo, sum(count) from public.errori_counters
--                                 where day > current_date - 7 group by 1,2,3 order by 4 desc;
-- Rollback: drop function public.errore_counter_hit(text,text,text,text); drop table public.errori_counters;
