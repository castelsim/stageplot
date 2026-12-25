-- 0132 — «Professionisti in zona», lotto 2b: l'INTERRUTTORE del banner temporaneo che invita a «Mettersi in elenco».
-- RITORNO INDIETRO (nell'ordine): 1) rimettere `pro_stato()` com'era nella 0105 (senza la chiave `banner`: ripetere la sua `create or replace function public.pro_stato()` con i grant, copiata da 0105_pro_raccolta.sql righe 35-49); 2) `alter table public.pro_config drop column if exists banner_fino;`. Il client ignora l'assenza di `banner`.
--
-- Cosa fa: una colonna nuova in `pro_config`, `banner_fino` (data; NULLA = banner spento, ed è così di serie), e `pro_stato()` che dice `banner`:
-- vero solo se (1) la raccolta è aperta per chi chiama (interruttore acceso oppure account in `anteprima`: il banner non esiste senza la
-- raccolta), (2) la data di oggi è entro `banner_fino` (il banner ha una scadenza per costruzione: dopo quella data si spegne da solo,
-- senza altre migrazioni) e (3) chi chiama non ha già una scheda in elenco (a chi si è già messo in elenco non si chiede di farlo).
-- Il client (index.template.html) mostra un chip piccolo in basso a sinistra solo se `banner === true`.
-- Accendere:  update public.pro_config set banner_fino = date '2027-01-31';   (con `db push` di Simone/regia, DOPO la raccolta aperta)
-- Spegnere:   update public.pro_config set banner_fino = null;
-- Chi lo chiama: SOLO un utente con account (come prima); l'anonimo non ha niente di nuovo. Idempotente.

alter table public.pro_config add column if not exists banner_fino date;

create or replace function public.pro_stato()
returns jsonb language plpgsql stable security definer set search_path = public, pg_temp as $$
declare uid uuid := auth.uid(); c public.pro_config; n integer; racc boolean; ho boolean;
begin
  if uid is null then return jsonb_build_object('ok', false, 'errore', 'non_autenticato'); end if;
  select * into c from public.pro_config where id;
  select count(*) into n from public.pro_profili where not in_pausa;
  racc := coalesce(c.raccolta_aperta, false) or uid = any(coalesce(c.anteprima, '{}'));
  ho := exists (select 1 from public.pro_profili where user_id = uid);
  return jsonb_build_object('ok', true,
    'aperta', coalesce(c.ricerca_aperta, false) or uid = any(coalesce(c.anteprima, '{}')),
    'raccolta', racc,
    'banner', racc and c.banner_fino is not null and current_date <= c.banner_fino and not ho,
    'schede', case when n >= 10 then n else null end);
end $$;
revoke all on function public.pro_stato() from public, anon, authenticated;
grant execute on function public.pro_stato() to authenticated;
grant execute on function public.pro_stato() to service_role;
