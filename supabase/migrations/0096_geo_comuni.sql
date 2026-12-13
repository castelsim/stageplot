-- 0096 — «Professionisti in zona», lotto 1 (1/2): la tabella dei comuni, VUOTA.
--
-- Un comune è un dato pubblico: codice ISTAT, nome, sigla della provincia, regione e il PUNTO del comune (lat/lng, uguale per tutti
-- i suoi abitanti). Serve solo alle funzioni del database (distanza tra due comuni, lotto 3): nessuno la legge direttamente,
-- né l'anonimo né un utente con account. Le righe arrivano da una migrazione generata dallo script
-- `professionisti/dati/genera.mjs` a partire da `professionisti/dati/comuni.csv` (fonte e licenza: scritte nella PR del lotto
-- e nel piede della pagina). Qui solo la struttura, così lo schema si prova e si pubblica senza aspettare i dati.
--
-- Idempotente.

create table if not exists public.geo_comuni (
  istat      text primary key,
  nome       text not null,
  provincia  text not null,
  regione    text not null,
  lat        double precision not null,
  lng        double precision not null,
  constraint geo_comuni_istat_chk     check (istat ~ '^[0-9]{6}$'),
  constraint geo_comuni_nome_chk      check (char_length(btrim(nome)) between 1 and 80),
  constraint geo_comuni_provincia_chk check (provincia ~ '^[A-Z]{2}$'),
  constraint geo_comuni_regione_chk   check (char_length(btrim(regione)) between 1 and 40),
  -- l'Italia sta dentro questo riquadro (isole comprese): un numero fuori è un errore di copia
  constraint geo_comuni_lat_chk       check (lat between 35.0 and 48.0),
  constraint geo_comuni_lng_chk       check (lng between 6.0 and 19.0)
);

alter table public.geo_comuni enable row level security;
-- nessuna policy: neppure chi ha un account la legge; la usano solo funzioni SECURITY DEFINER
revoke all on table public.geo_comuni from public, anon, authenticated;
