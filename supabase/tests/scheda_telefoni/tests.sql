-- Prove di sic_14 (0138). Dati INVENTATI: numeri e nomi finti. Prima di questo file il banco ha caricato casi.sql (tabella `casi`) e la vecchia sch_maschera come `sch_maschera_main`.
insert into auth.users (id) values ('00000000-0000-0000-0000-00000000000a');
insert into public.stageplot_projects (id, user_id, title, data) values
 ('20000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-00000000000a','Scheda prova', '{}'),
 ('20000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-00000000000a','Spazi prova', '{}');
create or replace function pg_temp.come(u text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', u, true);
  perform set_config('request.jwt.claims', json_build_object('sub', u)::text, true);
end $$;

-- ═══ 1. TEST D'ORO DEI TELEFONI (difetto 9): per ogni forma, l'uscita di main e quella nuova
do $t$
declare c record; vm text; vn text; q integer := 0; dm text; dn text; k integer; j integer;
  -- uscite attese della versione NUOVA per le forme a numero singolo
  att jsonb := jsonb_build_object(
    '3331234567', '••• 4567', '+39 345 1234567', '••• 4567', '+39 345.123.4567', '••• 4567', '0422.123456', '••• 3456', '0422 123456', '••• 3456', '0422/123456', '••• 3456',
    '345-123-4567', '••• 4567', E'345‑123‑4567', '••• 4567', E'345–123–4567', '••• 4567', E'345−123−4567', '••• 4567', E'345‐123‐4567', '••• 4567',
    '345.123.4567', '••• 4567', '+39 (0422) 12 34 56', '••• 3456', '0039 345 1234567', '••• 4567', 'Tel: 345.123.4567, ore 10.15', 'Tel: ••• 4567, ore 10.15',
    'Referente 0422-123456 (ufficio) 18.30-20.00', 'Referente ••• 3456 (ufficio) 18.30-20.00', '0422.123456 78', '••• 5678', E'0422 123\u2011456', '••• 3456', '345.123.4567 89', '••• 4567 89');
begin
  for c in select * from casi order by n loop
    vm := public.sch_maschera_main(c.t); vn := public.sch_maschera(c.t);
    -- 1) mai un numero più visibile di prima: le cifre che restano non aumentano
    assert char_length(regexp_replace(vn, '[^0-9]', '', 'g')) <= char_length(regexp_replace(vm, '[^0-9]', '', 'g')), 'più cifre visibili di main: ' || c.t || ' → ' || vn || ' (main ' || vm || ')';
    -- 1b) QUALI cifre restano: quelle di adesso sono una sottosequenza di quelle che main lasciava in chiaro (nessuna cifra prima nascosta torna visibile)
    dm := regexp_replace(vm, '[^0-9]', '', 'g'); dn := regexp_replace(vn, '[^0-9]', '', 'g'); j := 1;
    for k in 1 .. char_length(dn) loop
      while j <= char_length(dm) and substr(dm, j, 1) <> substr(dn, k, 1) loop j := j + 1; end loop;
      assert j <= char_length(dm), 'cifra visibile che main nascondeva: ' || c.t || ' → ' || vn || ' (main ' || vm || ')';
      j := j + 1;
    end loop;
    if c.tipo = 'no' then   -- non sono telefoni: invariati (e main li lasciava invariati)
      assert vn = c.t and vm = c.t, 'non telefono cambiato: ' || c.t || ' → ' || vn || ' (main ' || vm || ')';
    elsif c.tipo = 'uguale' then   -- forme che main già oscurava (o lasciava): identiche
      assert vn = vm, 'forma di main cambiata: ' || c.t || ' → ' || vn || ' (main ' || vm || ')';
    else
      assert vn !~ '[0-9]{5,}' and vn !~ '[0-9]{3}[.\-‐‑–−][0-9]{3}', 'telefono ancora leggibile: ' || c.t || ' → ' || vn;
      if att ? c.t then assert vn = att ->> c.t, 'uscita attesa: ' || c.t || ' → ' || vn || ' (atteso ' || (att ->> c.t) || ')'; end if;
      q := q + 1;
    end if;
  end loop;
  assert q >= 15, 'casi telefono provati: ' || q;
  -- i casi di difetto 9 (main li lasciava leggibili) ora sono oscurati
  assert public.sch_maschera_main('345.123.4567') = '345.123.4567' and public.sch_maschera('345.123.4567') = '••• 4567', 'difetto 9: punti';
  assert public.sch_maschera_main(E'345‑123‑4567') like '%345%' and public.sch_maschera(E'345‑123‑4567') = '••• 4567', 'difetto 9: trattino unicode';
  -- idempotente: oscurare un testo già oscurato non cambia niente
  assert public.sch_maschera(public.sch_maschera('Tel 345.123.4567 / 0422-123456')) = public.sch_maschera('Tel 345.123.4567 / 0422-123456'), 'idempotente';
  -- le funzioni che la usano
  assert public.sp_ha_contatti('chiama 345.123.4567') and not public.sp_ha_contatti('ore 10.15 · 18.30-20.00'), 'sp_ha_contatti';
  assert public.sp_senza_contatti('345-123-4567') = '••• 4567', 'sp_senza_contatti';
end $t$;

-- ═══ 1c. D3 (0140): numero e anno di un atto NON sono un telefono; i telefoni veri restano oscurati (anche dopo «n.» o «ordinanza»)
do $t$
begin
  assert public.sch_maschera('ordinanza 456/2008 non letta') = 'ordinanza 456/2008 non letta', 'ordinanza numero/anno';
  assert public.sch_maschera('Ordinanza n. 1234-2024 firmata') = 'Ordinanza n. 1234-2024 firmata', 'ordinanza n. numero-anno';
  assert public.sch_maschera('delibera 12 / 2019, prot. 4567/2021') = 'delibera 12 / 2019, prot. 4567/2021', 'delibera e protocollo';
  assert public.sch_maschera('verbale 4567/2008') = 'verbale 4567/2008', 'verbale';
  -- telefoni veri: oscurati come prima, con o senza la parola davanti
  assert public.sch_maschera('Tel. 0422 123456') = 'Tel. ••• 3456', 'telefono dopo Tel.';
  assert public.sch_maschera('n. 0422/123456') = 'n. ••• 3456', 'telefono dopo n.';
  assert public.sch_maschera('ordinanza 345 1234567') = 'ordinanza ••• 4567', 'telefono dopo ordinanza';
  assert public.sch_maschera('ordinanza 456/2008, tel 3331234567') = 'ordinanza 456/2008, tel ••• 4567', 'atto e telefono nella stessa riga';
  -- telefoni con la forma «numero/anno + cifre»: restano oscurati (rilettura Opus)
  assert public.sch_maschera('Tel. n. 049/2019 345') !~ '049', 'tel con anno: 049/2019 345';
  assert public.sch_maschera('cell. n. 340-2012-345') !~ '340', 'tel con anno: 340-2012-345';
  assert public.sch_maschera('n° 347/2020 4455') !~ '347', 'tel con anno: 347/2020 4455';
  assert public.sch_maschera('chiamare il n. 0423-2015-789') !~ '0423', 'tel con anno: 0423-2015-789';
  assert public.sch_maschera('Numero 0422/2019 56') !~ '0422', 'tel con anno: 0422/2019 56';
  assert public.sch_maschera('rif. n. 0438/2001.234') !~ '0438', 'tel con anno: 0438/2001.234';
  assert public.sch_maschera('n. 335/2012 3456') !~ '335', 'tel con anno: 335/2012 3456';
  assert public.sch_maschera('prot. 4567/2025') = 'prot. 4567/2025', 'protocollo';
  -- senza la parola d'atto davanti, la stessa forma resta oscurata (prudenza: è la regola di prima)
  assert public.sch_maschera('456/2008') = '••• 2008', 'senza parola d''atto: oscurato come prima';
  assert public.sch_maschera('ord 456/2008') = 'ord ••• 2008', '«ord» senza punto non è una parola d''atto';
  assert public.sch_maschera('ordinanza 456/20085') <> 'ordinanza 456/20085', 'anno di 5 cifre non è un anno';
  assert public.sch_maschera(public.sch_maschera('ordinanza 456/2008 tel 345.123.4567')) = public.sch_maschera('ordinanza 456/2008 tel 345.123.4567'), 'idempotente con l''atto';
end $t$;

-- ═══ 1e. 0158: lo stesso numero scritto con altri caratteri; ciò che non è un telefono torna identico. Numeri INVENTATI
do $t$
declare t text; c text[]; r text; t0 timestamptz;
begin
  foreach c slice 1 in array array[
    [E'345\u00a0123\u00a04567', '••• 4567'], [E'345\u2009123\u20094567', '••• 4567'], [E'345\u202f1234567', '••• 4567'], [E'345\u200b123\u200b4567', '••• 4567'], [E'345\u2060123\ufeff4567', '••• 4567'],
    [E'+\u200b39\u2060 345 1234567', '••• 4567'], [E'345\u00ad1234567', '••• 4567'], [E'345\u200e\u200b1234567', '••• 4567'],
    [E'345\u2014123\u20144567', '••• 4567'], [E'345\u2012123\u20124567', '••• 4567'], [E'345\uff0d123\uff0d4567', '••• 4567'], ['0422 – 123456', '••• 3456'], [E'0422 \u2014 123456', '••• 3456'], ['345 – 123 – 4567', '••• 4567'], ['Tel.0422 – 123456', 'Tel.••• 3456'], ['Tel:0422 – 123456', 'Tel:••• 3456'], ['cell.345 – 123 – 4567', 'cell.••• 4567'], ['(0422) – 123456', '(••• 3456'], [E'0422 \u2212 123456', '••• 3456'], [E'345\u000b123\u007f4567', '••• 4567'],
    [E'\uff13\uff14\uff15 \uff11\uff12\uff13 \uff14\uff15\uff16\uff17', '••• 4567'], [E'\u0663\u0664\u0665 \u0661\u0662\u0663 \u0664\u0665\u0666\u0667', '••• 4567'], [E'\u06f3\u06f4\u06f51234567', '••• 4567'], [E'\U0001d7d1\U0001d7d2\U0001d7d31234567', '••• 4567'],
    [E'0422\uff0f123456', '••• 3456'], [E'345\uff0e123\uff0e4567', '••• 4567'], [E'(0422)\u00a0123456', '(••• 3456'],
    -- già coperti: punti, barre, parentesi, trattini semplici
    ['345.123.4567', '••• 4567'], ['0422/123456', '••• 3456'], ['(0422) 123456', '(••• 3456'], ['0422-123456', '••• 3456'],
    -- il resto del testo resta com'è, emoji composte e invisibili compresi
    [E'Ada \U0001f469\u200d\U0001f3a4 \u2764\ufe0f a\u200bb 345\u200b1234567, 21:00\u00a0–\u00a023:30', E'Ada \U0001f469\u200d\U0001f3a4 \u2764\ufe0f a\u200bb ••• 4567, 21:00\u00a0–\u00a023:30'],
    [E'| Mario | \uff13\uff14\uff15\u00a01234567 | 17/04/2026 |', '| Mario | ••• 4567 | 17/04/2026 |'],
    [E'https://maps.google.com/?q=45.12345,11.98765\u00a0tel\u00a0345\u00a01234567', E'https://maps.google.com/?q=45.12345,11.98765\u00a0tel\u00a0••• 4567']
  ] loop
    r := public.sch_maschera(c[1]);
    assert r = c[2], 'atteso ' || c[2] || ' → ' || r;
    assert public.sch_maschera(r) = r, 'idempotente: ' || r;
    assert public.sp_ha_contatti(c[1]), 'è un contatto: ' || c[1];
  end loop;
  -- orari, date, misure, targhe, importi, numeri d'archivio, elenchi: identici, carattere per carattere
  foreach t in array array[
    '300 – 350 – 400', 'ore 0900 – 1030 – 1200', 'ore 0900 – 1030 – 1200 – 1330', '0123 – 0124 – 0125 – 0126 – 0127', 'Archivio 0123 – 0124 – 0125', 'alle 10:0422 – 123456', '1200 – 1000', '18:00 – 19:30', E'21:00\u00a0–\u00a023:30', E'17/04/2026\u00a021:00', E'17/04\u200b/2026', E'10\u200b:30', E'10.15\u2009–\u200912.30', E'ore 10\u201412 e 14\u201418', E'dalle 09:30 \u2014 alle 12:30',
    E'\u20ac\u00a01.500,00', E'1.500 \u2014 2.000 \u20ac', E'10\u202f000 posti', E'targa AB\u00a0123\u00a0CD', E'8,00\u00a0×\u00a06,00\u00a0m', E'1200\u00a0×\u00a0800\u00a0mm', E'n.\u00a01234 del 2026', E'Rif.\u00a0123\u00a0· 456', E'Brano\u00a012\u201113',
    E'1\ufe0f\u20e3 2\ufe0f\u20e3 3\ufe0f\u20e3 4\ufe0f\u20e3 5\ufe0f\u20e3 6\ufe0f\u20e3 7\ufe0f\u20e3 8\ufe0f\u20e3', E'\u0661\u0662:\u0663\u0660', E'\uff12\uff11:\uff10\uff10', E'brani 12\t13\t14\t15', E'a\u200bb \U0001f469\u200d\U0001f3a4 12'
  ] loop
    assert public.sch_maschera(t) = t, 'cambiato: ' || t || ' → ' || public.sch_maschera(t);
    assert not public.sp_ha_contatti(t), 'non è un contatto: ' || t;
  end loop;
  -- ogni spazio e ogni invisibile dell'elenco, uno per uno
  for r in select chr(z) from unnest(array[160, 5760, 8192, 8193, 8194, 8195, 8196, 8197, 8198, 8199, 8200, 8201, 8202, 8239, 8287, 12288, 10240, 173, 847, 1564, 6158, 8203, 8204, 8205, 8206, 8207, 8234, 8235, 8236, 8237, 8238, 8288, 8294, 8295, 8296, 8297, 65039, 65279, 917536]) z loop
    assert public.sch_maschera('Tel 345' || r || '123' || r || '4567') = 'Tel ••• 4567', 'carattere ' || ascii(r);
  end loop;
  -- testi lunghi: niente tempi fuori misura
  t0 := clock_timestamp(); perform public.sch_maschera('1' || repeat(E'\u200b', 19000) || 'a'); perform public.sch_maschera(repeat(E'\u0663\u00a0', 9500));
  assert clock_timestamp() - t0 < interval '2 seconds', 'tempo: ' || (clock_timestamp() - t0)::text;
end $t$;

-- ═══ 1d. 0155: i link di Google Maps restano apribili; i telefoni dentro, attaccati e accanto al link restano oscurati. Coordinate e numeri INVENTATI
do $t$
declare t text; c text[]; t0 timestamptz;
begin
  -- invariati, parola per parola
  foreach t in array array[
    'https://maps.google.com/?q=45.12345,11.98765', 'https://www.google.com/maps?q=45.12345,11.98765&z=17', 'https://www.google.it/maps/@45.1234567,11.9876543,17z',
    'https://www.google.com/maps/dir/?api=1&destination=45.12345%2C11.98765', 'https://maps.google.com/?ll=45.12345,%2011.98765', 'https://www.google.com/maps/@-33.1234567,151.7654321,15z',
    'https://www.google.com/maps/place/Teatro+Finto/@45.1234567,11.9876543,17z/data=!3m1!4b1!4m6!3m5!1s0x4779000012345678:0x1234567890123456!8m2!3d45.1234567!4d11.9876543?entry=ttu',
    'https://www.google.com/maps/embed?pb=!1m18!1m12!1m3!1d2790.1234567!2d11.9876543!3d45.1234567', 'https://maps.google.com/?cid=12345678901234567890', 'https://maps.app.goo.gl/AbCdEf123456GhIj7',
    'HTTPS://MAPS.GOOGLE.COM/?q=45.12345,11.98765', 'Parcheggio: https://maps.google.com/?q=45.12345,11.98765 (dietro), ore 15.30',
    'https://maps.google.com/?q=45.12345,11.98765 e https://maps.google.com/?q=46.54321,12.56789'
  ] loop
    assert public.sch_maschera(t) = t, 'link cambiato: ' || t || ' → ' || public.sch_maschera(t);
    if strpos(t, '@') = 0 then assert not public.sp_ha_contatti(t), 'un link non è un contatto: ' || t; end if;   -- con «/@lat,lng» la regola delle EMAIL (0125) lo prende ancora per un contatto: invariata qui
  end loop;
  -- telefoni: sempre oscurati, e il link accanto resta intero. {testo, atteso}
  foreach c slice 1 in array array[
    ['https://maps.google.com/?q=0422123456', 'https://maps.google.com/?q=••• 3456'],
    ['https://maps.google.com/?q=+393331234567', 'https://maps.google.com/?q=••• 4567'],
    ['https://maps.google.com/?q=45.12345,11.98765 tel 0422 123456', 'https://maps.google.com/?q=45.12345,11.98765 tel ••• 3456'],
    ['https://maps.google.com/?q=45.12345,11.98765 0422 123456', 'https://maps.google.com/?q=45.12345,11.98765 ••• 3456'],
    ['333 1234567 https://maps.google.com/?q=45.12345,11.98765', '••• 4567 https://maps.google.com/?q=45.12345,11.98765'],
    ['https://maps.google.com/?q=45.12345,11.98765/3331234567', 'https://maps.google.com/?q=45.12345,11.98765/••• 4567'],
    ['https://maps.google.com/?q=45.12345,11.98765&tel=345.123.4567', 'https://maps.google.com/?q=45.12345,11.98765&tel=••• 4567'],
    ['| Mario | https://maps.google.com/?q=45.12345,11.98765 | 345.123.4567 |', '| Mario | https://maps.google.com/?q=45.12345,11.98765 | ••• 4567 |'],
    ['(https://maps.google.com/?q=45.12345,11.98765)345.123.4567', '(https://maps.google.com/?q=45.12345,11.98765)••• 4567'],
    [E'https://maps.app.goo.gl/AbCdEfGh\n0422/123456', E'https://maps.app.goo.gl/AbCdEfGh\n••• 3456']
  ] loop
    assert public.sch_maschera(c[1]) = c[2], 'atteso ' || c[2] || ' → ' || public.sch_maschera(c[1]);
    assert public.sp_ha_contatti(c[1]), 'il telefono è ancora un contatto: ' || c[1];
  end loop;
  -- telefoni travestiti da coordinate: prefisso con lo zero, prefisso di cellulare, gradi impossibili
  foreach t in array array['https://maps.google.com/?q=02.1234567,06.1234567', 'https://maps.google.com/?q=02.1234567,11.1234567', 'https://maps.google.com/?q=333.1234567,345.1234567', 'https://maps.google.com/?q=0422.123456,0423.123456', 'https://maps.google.com/?q=45.1234567,345.1234567'] loop
    assert public.sch_maschera(t) ~ '•••' and public.sch_maschera(t) !~ '[0-9]{5}', 'telefono travestito leggibile: ' || t || ' → ' || public.sch_maschera(t);
  end loop;
  -- fuori da un link di Google Maps: come prima
  foreach t in array array['45.12345,11.98765', 'https://esempio.invalid/?q=45.12345,11.98765', 'https://maps.google.com.esempio.invalid/?q=45.12345,11.98765', 'https://esempio.invalid/maps.google.com/?q=45.12345,11.98765',
                           'https://maps.google.com@esempio.invalid/?q=45.12345,11.98765', 'https://www.google.com/search?q=45.12345,11.98765', 'https://wa.me/393331234567', 'tel:+393331234567'] loop
    assert public.sch_maschera(t) ~ '•••' and public.sch_maschera(t) !~ '[0-9]{5}', 'deve restare oscurato: ' || t || ' → ' || public.sch_maschera(t);
  end loop;
  t := 'https://maps.google.com/?q=45.12345,11.98765 tel 0422 123456';
  assert public.sch_maschera(public.sch_maschera(t)) = public.sch_maschera(t), 'idempotente';
  -- tempo: una sezione piena di link (20.000 caratteri)
  t := repeat('https://maps.google.com/?q=45.12345,11.98765 ', 440); t0 := clock_timestamp();
  assert public.sch_maschera(t) = t, 'molti link';
  assert clock_timestamp() - t0 < interval '5 seconds', 'lento: ' || (clock_timestamp() - t0)::text;
  -- un solo «link» lunghissimo pieno di coordinate: oltre 2.000 caratteri resta oscurato come prima
  t := 'https://maps.google.com/?q=' || repeat('45.12345,11.98765;', 200); t0 := clock_timestamp();
  assert left(public.sch_maschera(t), 60) = left(t, 60) and right(public.sch_maschera(t), 60) ~ '•••', 'link lunghissimo';
  assert clock_timestamp() - t0 < interval '5 seconds', 'link lunghissimo lento: ' || (clock_timestamp() - t0)::text;
end $t$;

-- ═══ 2. difetto 8: una nota con «Data:/Ora:/Luogo:» a capo non cambia i dati dell'evento
do $t$
declare ua uuid := '00000000-0000-0000-0000-00000000000a'; P uuid := '20000000-0000-0000-0000-000000000001'; r jsonb; tx text; v integer;
begin
  perform pg_temp.come(ua::text);
  r := public.sch_leggi_per(ua, P, 'info', true);
  assert (r ->> 'ok')::boolean, 'lettura: ' || r::text;
  r := public.sch_nota_per(ua, P, E'riga uno\nData: 31/12/2030\nOra: 03:33\nLuogo: Posto Falso', 'info', 'chiave', null, true);
  assert (r ->> 'ok')::boolean, 'nota: ' || r::text;
  select z.testo into tx from public.stageplot_scheda_sezioni z where z.project_id = P and z.sezione = 'info';
  assert tx like '%' || E'\n  › Data: 31/12/2030%', 'le righe di continuazione portano il segno: ' || tx;
  assert public.ev_data_scheda(tx) is null, 'la data falsa NON passa: ' || coalesce(public.ev_data_scheda(tx)::text, '');
  assert public.ev_ora_scheda(tx) is null, 'l''ora falsa NON passa';
  assert (regexp_match(tx, '^[ \t]*Luogo[ \t]*:[ \t]*(.+?)[ \t]*$', 'ni'))[1] is null, 'il luogo falso NON passa';
  -- controllo positivo: la scrittura vera (permesso «scrittura») sulla riga «Data:» funziona come prima
  select z.versione into v from public.stageplot_scheda_sezioni z where z.project_id = P and z.sezione = 'info';
  r := public.sch_aggiorna_per(ua, P, 'info', E'Data: 05/05/2030\nOra: 20:45\nLuogo: Sala Prova', v, 'chiave', null, true);
  assert (r ->> 'ok')::boolean, 'aggiorna: ' || r::text;
  select z.testo into tx from public.stageplot_scheda_sezioni z where z.project_id = P and z.sezione = 'info';
  assert public.ev_data_scheda(tx) = date '2030-05-05', 'la data vera passa: ' || coalesce(public.ev_data_scheda(tx)::text, 'null');
  assert public.ev_ora_scheda(tx) is not null, 'l''ora vera passa';
  -- una nota a una riga: invariata nella forma
  r := public.sch_nota_per(ua, P, 'una riga sola', 'note', 'chiave', null, true);
  select z.testo into tx from public.stageplot_scheda_sezioni z where z.project_id = P and z.sezione = 'note';
  assert tx ~ '^- [0-9/ :]+ — una riga sola$', 'nota a riga singola: ' || tx;
end $t$;

-- ═══ 3. difetti 11, 12 e 20: spazi dedicati
insert into public.mcp_impostazioni (chiave, valore) values ('spazi', 1) on conflict (chiave) do update set valore = 1;
do $t$
declare ua uuid := '00000000-0000-0000-0000-00000000000a'; P uuid := '20000000-0000-0000-0000-000000000002'; r jsonb; v integer; n integer; big jsonb; def text;
begin
  perform pg_temp.come(ua::text);
  r := public.sp_leggi_per(ua, P, 'scaletta'); v := (r ->> 'versione')::int;
  -- 11: id enorme rifiutato, le aggiunte continuano
  r := public.sp_modifica_per(ua, P, 'scaletta', '[{"op":"aggiungi","voce":{"id":"s999999","titolo":"Enorme"}}]', v, 'chiave', null, true);
  assert r ->> 'errore' = 'forma_non_valida' and r::text like '%troppo avanti%', 'id s999999 rifiutato: ' || r::text;
  r := public.sp_modifica_per(ua, P, 'scaletta', '[{"op":"aggiungi","voce":{"titolo":"Uno"}}]', v, 'chiave', null, true);
  assert (r ->> 'ok')::boolean, 'aggiunta senza id dopo il rifiuto: ' || r::text;
  v := (r ->> 'versione')::int;
  r := public.sp_modifica_per(ua, P, 'scaletta', '[{"op":"aggiungi","voce":{"id":"s40","titolo":"Vicino"}}]', v, 'chiave', null, true);
  assert (r ->> 'ok')::boolean, 'id esplicito entro +50 accettato: ' || r::text;
  v := (r ->> 'versione')::int;
  r := public.sp_modifica_per(ua, P, 'scaletta', '[{"op":"aggiungi","voce":{"id":"s90","titolo":"Limite"}}]', v, 'chiave', null, true);
  assert (r ->> 'ok')::boolean, 'id a +51 dall''ultimo (s40): s91 è ancora entro 50? ' || r::text;
  v := (r ->> 'versione')::int;
  r := public.sp_modifica_per(ua, P, 'scaletta', '[{"op":"aggiungi","voce":{"id":"s141","titolo":"Troppo"}}]', v, 'chiave', null, true);
  assert r ->> 'errore' = 'forma_non_valida', 'id a +51: rifiutato: ' || r::text;
  r := public.sp_modifica_per(ua, P, 'scaletta', '[{"op":"sostituisci_tutto","voci":[{"id":"s999999","titolo":"Enorme"}]}]', v, 'chiave', null, true);
  assert r ->> 'errore' = 'forma_non_valida' and r::text like '%troppo avanti%', 'sostituisci_tutto con id enorme rifiutato: ' || r::text;
  -- scalata con più aggiungi nella stessa chiamata: il «+50» si misura dall'ultimo dato PRIMA della chiamata, non dal passo precedente
  select s.ultimo_n into n from public.stageplot_spazi s where s.project_id = P and s.spazio = 'scaletta';
  r := public.sp_modifica_per(ua, P, 'scaletta', jsonb_build_array(
         jsonb_build_object('op', 'aggiungi', 'voce', jsonb_build_object('id', 's' || (n + 40), 'titolo', 'a')),
         jsonb_build_object('op', 'aggiungi', 'voce', jsonb_build_object('id', 's' || (n + 80), 'titolo', 'b'))), v, 'chiave', null, true);
  assert r ->> 'errore' = 'forma_non_valida' and r::text like '%troppo avanti%', 'due aggiungi a +40 e +80 nella stessa chiamata: ' || left(r::text, 200);
  r := public.sp_modifica_per(ua, P, 'scaletta', jsonb_build_array(jsonb_build_object('op', 'sostituisci_tutto', 'voci', jsonb_build_array(jsonb_build_object('id', 's' || (n + 100), 'titolo', 'z')))), v, 'chiave', null, true);
  assert r ->> 'errore' = 'forma_non_valida' and r::text like '%troppo avanti%', 'sostituisci_tutto con id a +100: ' || left(r::text, 200);
  -- scalata a passi dentro UNA chiamata: due sostituisci_tutto da 300 voci senza id portano gli id 600 oltre l'ultimo dato
  big := jsonb_build_array(jsonb_build_object('op', 'sostituisci_tutto', 'voci', (select jsonb_agg(jsonb_build_object('titolo', 'b' || g)) from generate_series(1, 300) g)),
                           jsonb_build_object('op', 'sostituisci_tutto', 'voci', (select jsonb_agg(jsonb_build_object('titolo', 'c' || g)) from generate_series(1, 300) g)));
  r := public.sp_modifica_per(ua, P, 'scaletta', big, v, 'chiave', null, true);
  assert r ->> 'errore' = 'forma_non_valida' and r::text like '%troppo avanti%', 'scalata a passi rifiutata: ' || left(r::text, 200);
  -- ... e a chiamate ripetute da 300 l'una ogni chiamata è comunque ≤ 350 nuovi id: gli id crescono di 300, mai di migliaia
  r := public.sp_modifica_per(ua, P, 'scaletta', '[{"op":"aggiungi","voce":{"titolo":"Dopo"}}]', v, 'chiave', null, true);
  assert (r ->> 'ok')::boolean, 'ancora estendibile: ' || r::text;
  v := (r ->> 'versione')::int;
  -- 12: byte e numero di elementi
  big := jsonb_build_array(jsonb_build_object('op', 'aggiungi', 'voce', jsonb_build_object('titolo', 'x', 'note', repeat('y', 120000))));
  r := public.sp_modifica_per(ua, P, 'scaletta', big, v, 'chiave', null, true);
  assert r ->> 'errore' = 'forma_non_valida' and r::text like '%100000 byte%', 'operazioni oltre 100000 byte: ' || left(r::text, 200);
  big := jsonb_build_array(jsonb_build_object('op', 'sostituisci_tutto', 'voci', (select jsonb_agg(jsonb_build_object('titolo', 'b' || g)) from generate_series(1, 301) g)));
  r := public.sp_modifica_per(ua, P, 'scaletta', big, v, 'chiave', null, true);
  assert r ->> 'errore' = 'forma_non_valida' and r::text like '%300 elementi%', 'sostituisci_tutto a 301 elementi: ' || left(r::text, 200);
  big := jsonb_build_array(jsonb_build_object('op', 'sostituisci_tutto', 'voci', (select jsonb_agg(jsonb_build_object('titolo', 'b' || g)) from generate_series(1, 150) g)));
  r := public.sp_modifica_per(ua, P, 'scaletta', big, v, 'chiave', null, true);
  assert (r ->> 'ok')::boolean, 'sostituisci_tutto a 150 elementi passa: ' || left(r::text, 200);
  -- 20: il controllo «spazio dedicato» viene dopo il lock della scheda; e funziona
  def := pg_get_functiondef('public.sch_aggiorna_per(uuid,uuid,text,text,integer,text,text,boolean)'::regprocedure);
  assert strpos(def, 'for update') > 0 and strpos(def, 'for update') < strpos(def, 'spazio_dedicato'), 'difetto 20: lock prima del controllo';
  select z.versione into n from public.stageplot_scheda_sezioni z where z.project_id = P and z.sezione = 'scaletta';
  r := public.sch_aggiorna_per(ua, P, 'scaletta', E'| N° | Titolo | Chi canta | Note |\n|---|---|---|---|\n| 1 | X | | |', n, 'chiave', null, true);
  assert r ->> 'errore' = 'spazio_dedicato', 'con lo spazio presente la scheda rimanda allo spazio: ' || r::text;
end $t$;
