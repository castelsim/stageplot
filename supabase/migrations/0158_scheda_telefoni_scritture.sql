-- 0158 (29/12/2026) — `sch_maschera`: i telefoni si riconoscono comunque siano scritti. Solo questa funzione.
--
-- Un numero incollato da un documento può portarsi dietro spazi, trattini, cifre o caratteri invisibili diversi da quelli della tastiera: la ricerca si fa su una copia del testo in forma semplice.
-- Il testo salvato NON cambia. Un testo senza telefoni torna identico, carattere per carattere; un testo in caratteri semplici dà la stessa uscita di prima.
-- Cambia nello stesso modo l'uscita di chi chiama `sch_maschera` (lettura e ricerca della scheda, prossimi eventi, controlla evento, `sp_ha_contatti`, `sp_senza_contatti`).
--
-- RITORNO INDIETRO (nessun dato cambia; stessa firma, permessi e grant restano; nessuna Edge Function da toccare):
--   rieseguire `sch_maschera` della 0155, da `create or replace` a `end $$;`.
set lock_timeout = '5s';

create or replace function public.sch_maschera(p text)
returns text language plpgsql immutable set search_path = '' as $$
declare
  v_copia text; pat text[] := array[
    '\+?[0-9][0-9 /()‐‑-]{5,}[0-9]',
    '(?:\+[0-9]{1,3} )?[0-9]{2,6}([.‐‑–−-])[0-9]{2,10}(?:\1[0-9]{2,10}){0,4}',
    -- 0158: prefisso, trattino lungo con gli spazi e numero («0422 – 123456»); servono 9 cifre (10 se comincia per 3): «300 – 350 – 400» non è un telefono, né lo è un orario («18:00 – …») o una serie di gruppi da quattro («0900 – 1030 – 1200»)
    '(?<![0-9])(?:0[0-9]{1,3}|3[0-9]{2})\)? {0,2}– {0,2}[0-9]{2,8}(?:[ –]{1,3}[0-9]{2,8}){0,3}'];
  v_dat text := '[0-9]{1,4}[/.][0-9]{1,2}[/.][0-9]{2,4}|[0-9]{4}-[0-9]{2}-[0-9]{2}';
  v_atto text := '(?<=\m(?:ordinanza|ord\.|delibera|decreto|determina|verbale|protocollo|prot\.|n\.|n°|nr\.|numero|autorizzazione|pratica|permesso|licenza)[ ]{0,2})[0-9]{2,5} ?[/-] ?(?:19|20)[0-9]{2}(?![ ]{0,2}[/.‐‑–−-]?[ ]{0,2}[0-9])';
  -- 0155: solo gli host di Google Maps, chiusi (dopo l'host niente altre lettere, punti o «@»: «maps.google.com.altro.it» non vale); il link finisce al primo spazio, virgoletta, barra di tabella o parentesi. I link corti (maps.app.goo.gl) non hanno coordinate: non servono qui
  v_link text := 'https?://(?:(?:www\.)?google\.(?:com|it)/maps|maps\.google\.(?:com|it))(?![a-z0-9.:@-])[^[:space:]<>"|)\]]*';
  -- dentro il link si coprono SOLO: la coppia latitudine,longitudine (gradi veri, senza zero davanti: «02.…» è un prefisso), i campi !1d…!4d, gli identificativi 0x… e cid=…
  v_coord text := '(?<![0-9.])-?(?:[1-8]?[0-9]|90)\.[0-9]{3,15}(?:,|%2C)(?:%20|\+)?-?(?:1[0-7][0-9]|180|[1-9]?[0-9])\.[0-9]{3,15}(?![0-9])|![1-4]d-?[0-9]{1,8}\.[0-9]{3,20}(?![0-9])|0x[0-9a-f]{8,16}(?![0-9a-f])|(?<=[?&]cid=)[0-9]{16,20}(?![0-9])';
  -- 0158: lo stesso numero scritto con altri caratteri. `v` è il testo in cui si CERCA (stessa lunghezza di `q0`, carattere per carattere); `q0` è quello che si RESTITUISCE
  q0 text := p; v text; c0 integer;
  v_inv text := E'\u00AD\u034F\u0600-\u0605\u061C\u06DD\u070F\u0890-\u0891\u08E2\u115F-\u1160\u180B-\u180F\u200B-\u200F\u202A-\u202E\u2060-\u206F\u3164\uFE00-\uFE0F\uFEFF\uFFA0\uFFF9-\uFFFB\U000110BD\U000110CD\U00013430-\U0001343F\U0001BCA0-\U0001BCA3\U0001D173-\U0001D17A\U000E0000-\U000E007F\U000E0100-\U000E01EF';   -- invisibili: categoria Cf, selettori, riempitivi (almeno quelli che il connettore toglie in uscita, `senzaInvisibili`)
  v_da text := E'\u0001\u0002\u0003\u0004\u0005\u0006\u0007\u0008\u000B\u000C\u000E\u000F\u0010\u0011\u0012\u0013\u0014\u0015\u0016\u0017\u0018\u0019\u001A\u001B\u001C\u001D\u001E\u001F\u007F\u00A0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200A\u2028\u2029\u202F\u205F\u3000\u2800\u0080\u0081\u0082\u0083\u0084\u0085\u0086\u0087\u0088\u0089\u008A\u008B\u008C\u008D\u008E\u008F\u0090\u0091\u0092\u0093\u0094\u0095\u0096\u0097\u0098\u0099\u009A\u009B\u009C\u009D\u009E\u009F\u2012\u2014\u2015\uFE58\u2E3A\u2E3B\uFE63\uFF0D\u2043\uFF0B\uFF08\uFF09\uFF0F\u2044\u2215\uFF0E\u2024\u2212'; v_a text := '                                                                                ––––––---+()///..–';   -- spazi, trattini, segni a larghezza intera → la forma semplice
  v_cif text := E'\u0660-\u0669\u06F0-\u06F9\u07C0-\u07C9\u0966-\u096F\u09E6-\u09EF\u0A66-\u0A6F\u0AE6-\u0AEF\u0B66-\u0B6F\u0BE6-\u0BEF\u0C66-\u0C6F\u0CE6-\u0CEF\u0D66-\u0D6F\u0DE6-\u0DEF\u0E50-\u0E59\u0ED0-\u0ED9\u0F20-\u0F29\u1040-\u1049\u1090-\u1099\u17E0-\u17E9\u1810-\u1819\u1946-\u194F\u19D0-\u19D9\u1A80-\u1A89\u1A90-\u1A99\u1B50-\u1B59\u1BB0-\u1BB9\u1C40-\u1C49\u1C50-\u1C59\uA620-\uA629\uA8D0-\uA8D9\uA900-\uA909\uA9D0-\uA9D9\uA9F0-\uA9F9\uAA50-\uAA59\uABF0-\uABF9\uFF10-\uFF19\U000104A0-\U000104A9\U00010D30-\U00010D39\U00010D40-\U00010D49\U00011066-\U0001106F\U000110F0-\U000110F9\U00011136-\U0001113F\U000111D0-\U000111D9\U000112F0-\U000112F9\U00011450-\U00011459\U000114D0-\U000114D9\U00011650-\U00011659\U000116C0-\U000116C9\U000116D0-\U000116D9\U000116DA-\U000116E3\U00011730-\U00011739\U000118E0-\U000118E9\U00011950-\U00011959\U00011BF0-\U00011BF9\U00011C50-\U00011C59\U00011D50-\U00011D59\U00011DA0-\U00011DA9\U00011DE0-\U00011DE9\U00011F50-\U00011F59\U00016130-\U00016139\U00016A60-\U00016A69\U00016AC0-\U00016AC9\U00016B50-\U00016B59\U00016D70-\U00016D79\U0001CCF0-\U0001CCF9\U0001D7CE-\U0001D7D7\U0001D7D8-\U0001D7E1\U0001D7E2-\U0001D7EB\U0001D7EC-\U0001D7F5\U0001D7F6-\U0001D7FF\U0001E140-\U0001E149\U0001E2F0-\U0001E2F9\U0001E4F0-\U0001E4F9\U0001E5F1-\U0001E5FA\U0001E950-\U0001E959\U0001FBF0-\U0001FBF9';   -- le cifre degli altri alfabeti, a gruppi di dieci (0-9)
  v_zeri text := E'\u0660\u06F0\u07C0\u0966\u09E6\u0A66\u0AE6\u0B66\u0BE6\u0C66\u0CE6\u0D66\u0DE6\u0E50\u0ED0\u0F20\u1040\u1090\u17E0\u1810\u1946\u19D0\u1A80\u1A90\u1B50\u1BB0\u1C40\u1C50\uA620\uA8D0\uA900\uA9D0\uA9F0\uAA50\uABF0\uFF10\U000104A0\U00010D30\U00010D40\U00011066\U000110F0\U00011136\U000111D0\U000112F0\U00011450\U000114D0\U00011650\U000116C0\U000116D0\U000116DA\U00011730\U000118E0\U00011950\U00011BF0\U00011C50\U00011D50\U00011DA0\U00011DE0\U00011F50\U00016130\U00016A60\U00016AC0\U00016B50\U00016D70\U0001CCF0\U0001D7CE\U0001D7D8\U0001D7E2\U0001D7EC\U0001D7F6\U0001E140\U0001E2F0\U0001E4F0\U0001E5F1\U0001E950\U0001FBF0';
  v_sep text := E'0-9 +()/.\\-\u0001-\u0008\u000B\u000C\u000E-\u001F\u007F\u0080-\u00A0\u1680\u2000-\u200A\u2028-\u2029\u202F\u205F\u2800\u3000\u2012\u2014\u2015\uFE58\u2E3A\u2E3B\uFE63\uFF0D\u2043\uFF0B\uFF08\uFF09\uFF0F\u2044\u2215\uFF0E\u2024‐‑–−';
  u text; q integer; us integer; ue integer;
  a integer[] := '{}'; b integer[] := '{}'; ms integer[] := '{}'; me integer[] := '{}';
  x text; s integer; e integer; pos integer; k integer; cs integer; ce integer; v_out text := ''; cur integer := 1; d text;
begin
  if p is null or p = '' then return p; end if;
  if p ~ '[^\x09\x0a\x0d\x20-\x7e]' then
    -- gli invisibili si tolgono solo FRA cifre e separatori: emoji composte e altre scritture restano intere
    q0 := regexp_replace(p, '(?<=[' || v_sep || v_cif || '])[' || v_inv || ']+(?=[' || v_sep || v_cif || '])', '', 'g');
    v := translate(q0, v_da, v_a);
    if v ~ ('[' || v_cif || ']') then
      for c0 in select distinct ascii(z) from regexp_split_to_table(regexp_replace(v, '[^' || v_cif || ']', '', 'g'), '') z where z <> '' loop
        v := replace(v, chr(c0), (select (c0 - ascii(w))::text from regexp_split_to_table(v_zeri, '') w where c0 - ascii(w) between 0 and 9));
      end loop;
    end if;
  else v := p; end if;
  v_copia := v;
  -- 0155: le coordinate di un link di Google Maps non sono un telefono. Si coprono con «#» della stessa lunghezza, come le date qui sotto; ogni altra cifra del link (anche un telefono) resta esposta alle forme
  if v ~* 'google\.' then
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
      if char_length(regexp_replace(substr(v_copia, s, e - s), '[^0-9]', '', 'g')) >= (case when x <> pat[3] then 7
           when (s > 2 and substr(v_copia, s - 2, 2) ~ '[0-9][:.,]') or substr(v_copia, s, e - s) ~ '^[0-9]{4} {0,2}– {0,2}[0-9]{4} {0,2}– {0,2}[0-9]{4}$' then 99
           when substr(v_copia, s, 1) = '3' then 10 else 9 end) then a := a || s; b := b || e; end if;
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
    d := regexp_replace(substr(v, ms[k], me[k] - ms[k]), '[^0-9]', '', 'g');
    v_out := v_out || substr(q0, cur, ms[k] - cur) || '••• ' || right(d, 4); cur := me[k];
  end loop;
  return v_out || substr(q0, cur);
end $$;
