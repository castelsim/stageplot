-- Professionisti, campo «sito»: la 0109 aveva ricostruito pro_link_chk partendo dalla 0097 e aveva perso la difesa B5 della 0100
-- (niente `" ' < >` nel link, che finisce in una pagina). Qui il vincolo torna completo: https senza spazi né caratteri da HTML,
-- al massimo 200 caratteri, niente wa.me / t.me, niente numeri di 7 cifre o più (anche separate). Regola del client in professionisti/src/valida.js.
-- A 23/12/2026 la raccolta è chiusa (0105) e non ci sono schede: il vincolo si controlla su tutte le righe.
alter table public.pro_profili drop constraint if exists pro_link_chk;
alter table public.pro_profili add constraint pro_link_chk check (
  link is null or (
    link ~ '^https://[^[:space:]"''<>]+$'
    and char_length(link) <= 200
    and link !~* '^https://([^/?#@]*@)?(www\.)?(wa\.me|t\.me)([/:?#]|$)'
    and link !~ '[0-9]([[:space:]./()+-]*[0-9]){6,}'
  )
);
