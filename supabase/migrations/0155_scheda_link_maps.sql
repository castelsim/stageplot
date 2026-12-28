-- 0155 (28/12/2026) — i link di Google Maps nella scheda evento restano apribili. Solo `sch_maschera`.
--
-- Le coordinate di un link («?q=45.12345,11.98765», «/@45.12345,11.98765,17z», «!3d45.12345!4d11.98765») hanno 7+ cifre con punti, cioè la forma di un telefono: uscivano come
-- «?q=••• 2345,••• 8765», il link non si apriva più e un testo riscritto così veniva rifiutato. Ora, SOLO dentro un link di Google Maps (host in elenco chiuso), si lasciano leggibili la coppia
-- latitudine,longitudine, i campi !1d…!4d e gli identificativi del luogo (0x…, cid=…). Tutto il resto resta com'era:
--   · un telefono dentro il link («?q=0422123456»), attaccato al link o accanto al link: oscurato;
--   · le stesse coordinate fuori da un link, o in un link di altri siti: oscurate come prima.
-- Cambia nello stesso modo l'uscita di chi chiama `sch_maschera` (lettura e ricerca della scheda, prossimi eventi, controlla evento, `sp_ha_contatti`, `sp_senza_contatti`).
--
-- Resta fuori: negli spazi dedicati un link con «/@lat,lng» è ancora preso per un'email (regola della 0125, non di `sch_maschera`).
--
-- RITORNO INDIETRO (nessun dato cambia; stessa firma, permessi e grant restano; nessuna Edge Function da toccare):
--   rieseguire `sch_maschera` della 0140, dalla riga `create or replace` (non quella citata nel commento in testa) al primo `end $$;`.
set lock_timeout = '5s';

create or replace function public.sch_maschera(p text)
returns text language plpgsql immutable set search_path = '' as $$
declare
  v_copia text := p; pat text[] := array[
    '\+?[0-9][0-9 /()‐‑-]{5,}[0-9]',
    '(?:\+[0-9]{1,3} )?[0-9]{2,6}([.‐‑–−-])[0-9]{2,10}(?:\1[0-9]{2,10}){0,4}'];
  v_dat text := '[0-9]{1,4}[/.][0-9]{1,2}[/.][0-9]{2,4}|[0-9]{4}-[0-9]{2}-[0-9]{2}';
  v_atto text := '(?<=\m(?:ordinanza|ord\.|delibera|decreto|determina|verbale|protocollo|prot\.|n\.|n°|nr\.|numero|autorizzazione|pratica|permesso|licenza)[ ]{0,2})[0-9]{2,5} ?[/-] ?(?:19|20)[0-9]{2}(?![ ]{0,2}[/.‐‑–−-]?[ ]{0,2}[0-9])';
  -- 0155: solo gli host di Google Maps, chiusi (dopo l'host niente altre lettere, punti o «@»: «maps.google.com.altro.it» non vale); il link finisce al primo spazio, virgoletta, barra di tabella o parentesi. I link corti (maps.app.goo.gl) non hanno coordinate: non servono qui
  v_link text := 'https?://(?:(?:www\.)?google\.(?:com|it)/maps|maps\.google\.(?:com|it))(?![a-z0-9.:@-])[^[:space:]<>"|)\]]*';
  -- dentro il link si coprono SOLO: la coppia latitudine,longitudine (gradi veri, senza zero davanti: «02.…» è un prefisso), i campi !1d…!4d, gli identificativi 0x… e cid=…
  v_coord text := '(?<![0-9.])-?(?:[1-8]?[0-9]|90)\.[0-9]{3,15}(?:,|%2C)(?:%20|\+)?-?(?:1[0-7][0-9]|180|[1-9]?[0-9])\.[0-9]{3,15}(?![0-9])|![1-4]d-?[0-9]{1,8}\.[0-9]{3,20}(?![0-9])|0x[0-9a-f]{8,16}(?![0-9a-f])|(?<=[?&]cid=)[0-9]{16,20}(?![0-9])';
  u text; q integer; us integer; ue integer;
  a integer[] := '{}'; b integer[] := '{}'; ms integer[] := '{}'; me integer[] := '{}';
  x text; s integer; e integer; pos integer; k integer; cs integer; ce integer; v_out text := ''; cur integer := 1; d text;
begin
  if p is null or p = '' then return p; end if;
  -- 0155: le coordinate di un link di Google Maps non sono un telefono. Si coprono con «#» della stessa lunghezza, come le date qui sotto; ogni altra cifra del link (anche un telefono) resta esposta alle forme
  if p ~* 'google\.' then
    pos := 1;
    loop
      us := regexp_instr(v_copia, v_link, pos, 1, 0, 'i'); exit when us = 0;
      ue := least(regexp_instr(v_copia, v_link, pos, 1, 1, 'i'), us + 2000);   -- un link vero è più corto; oltre resta oscurato, come prima
      u := substr(v_copia, us, ue - us); q := 1;
      loop
        s := regexp_instr(u, v_coord, q, 1, 0, 'i'); exit when s = 0;
        e := regexp_instr(u, v_coord, q, 1, 1, 'i');
        u := overlay(u placing repeat('#', e - s) from s for e - s); q := e;
      end loop;
      v_copia := overlay(v_copia placing u from us for ue - us); pos := ue;
    end loop;
  end if;
  -- le date si coprono con «#» della STESSA lunghezza: le posizioni restano quelle del testo vero
  pos := 1;
  loop
    s := regexp_instr(v_copia, v_dat, pos, 1, 0); exit when s = 0;
    e := regexp_instr(v_copia, v_dat, pos, 1, 1);
    v_copia := overlay(v_copia placing repeat('#', e - s) from s for e - s); pos := e;
  end loop;
  -- D3 (0140): «ordinanza 456/2008», «delibera n. 123-2024»: numero e anno di un atto NON sono un telefono. Si coprono come le date, ma solo se la parola che li annuncia
  -- (ordinanza, delibera, n., prot.…) li precede subito, il numero ha 2-5 cifre e il secondo gruppo è un anno 19xx/20xx isolato: un telefono vero («0422 123456») non ha questa forma.
  pos := 1;
  loop
    s := regexp_instr(v_copia, v_atto, pos, 1, 0, 'i'); exit when s = 0;
    e := regexp_instr(v_copia, v_atto, pos, 1, 1, 'i');
    v_copia := overlay(v_copia placing repeat('#', e - s) from s for e - s); pos := e;
  end loop;
  -- ogni forma: gli intervalli con 7+ cifre
  foreach x in array pat loop
    pos := 1;
    loop
      s := regexp_instr(v_copia, x, pos, 1, 0); exit when s = 0;
      e := regexp_instr(v_copia, x, pos, 1, 1);
      if char_length(regexp_replace(substr(v_copia, s, e - s), '[^0-9]', '', 'g')) >= 7 then a := a || s; b := b || e; end if;
      pos := e;
    end loop;
  end loop;
  if cardinality(a) = 0 then return p; end if;
  -- unione degli intervalli che si sovrappongono (una forma lunga non deve mangiare l'inizio di un'altra e lasciare cifre in chiaro)
  for k in select z.i from unnest(a) with ordinality z(v, i) order by z.v, b[z.i] desc loop
    if cardinality(ms) > 0 and a[k] < me[cardinality(me)] then
      me[cardinality(me)] := greatest(me[cardinality(me)], b[k]);
    else ms := ms || a[k]; me := me || b[k]; end if;
  end loop;
  for k in 1 .. cardinality(ms) loop
    d := regexp_replace(substr(p, ms[k], me[k] - ms[k]), '[^0-9]', '', 'g');
    v_out := v_out || substr(p, cur, ms[k] - cur) || '••• ' || right(d, 4); cur := me[k];
  end loop;
  return v_out || substr(p, cur);
end $$;
