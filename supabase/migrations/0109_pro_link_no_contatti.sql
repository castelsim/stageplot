-- Professionisti, campo «sito»: niente scorciatoie verso un numero o una chat privata (ok di Simone 22/12/2026).
-- Oltre a https:// e 200 caratteri (0097), il link non può essere wa.me, t.me né contenere un numero di 7 cifre o più
-- (anche separate da punti, trattini, parentesi o «+»). Stessa regola di professionisti/src/valida.js.
-- Il vincolo si controlla su tutte le righe: a 23/12/2026 la raccolta è chiusa (0105) e non ci sono schede.
alter table public.pro_profili drop constraint if exists pro_link_chk;
alter table public.pro_profili add constraint pro_link_chk check (
  link is null or (
    link ~ '^https://[^[:space:]]+$'
    and char_length(link) <= 200
    and link !~* '^https://([^/?#@]*@)?(www\.)?(wa\.me|t\.me)([/:?#]|$)'
    and link !~ '[0-9]([[:space:]./()+-]*[0-9]){6,}'
  )
);
