/* Mutazioni del filtro e della porta della condivisione: ognuna toglie UNA difesa dal codice della funzione e le prove Deno devono diventare ROSSE.
   Prima, le prove sul codice vero devono essere verdi. Uso: node supabase/tests/condivisi/mutazioni-filtro.mjs [nome | inizio*]   (serve deno). PARTE=k/n ne fa una su n: la CI le divide */
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { spawn } from "node:child_process";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../../.."), solo = process.argv[2];
const F = "condivisi.ts", P = "condivisi-porta.ts", S = "project-sharing.ts", I = "immagine-pulita.ts", G = "scheda-filtro.js";
const M = [
  /* Le regole del primo giudizio sulle sole cifre (telefoni separati, targhe di una volta, cifre a capo) non hanno più una mutazione: dalla 706 ogni testo passa anche dal secondo,
     che si ferma su qualunque cifra. Restano, e le loro prove anche; toglierne una da sola non cambia che cosa esce. */
  /* scelta della versione */
  ["versione_piu_alta", S, "(scelta && numero < scelta.numero)", "scelta"], ["versione_altra_alternativa", S, "varianteDi(v, i) !== gruppo || ", ""], ["versione_riserva", S, 'ancoraGruppo ?? "";\n  let', '"";\n  let'],
  ["versione_pari_numero", S, "numero < scelta.numero", "numero <= scelta.numero"],
  /* valori */
  ["numeri_senza_tetto", F, "&& Math.abs(x) <= tetto", ""], ["scelte_libere", F, 'typeof x === "string" && ammesse.includes(x) ? x', 'typeof x === "string" ? x'], ["colori_liberi", F, "&& /^#[0-9a-f]{6}$/i.test(x)", ""],
  ["codici_liberi", F, "if (/^g?i\\d{1,6}$/.test(s)) return s;", "return s;"], ["tipo_sconosciuto", F, "Object.hasOwn(TIPI, it.type) ? it.type : null", "true ? it.type : null"],
  ["microfono_libero", F, "/^[A-Za-z]{1,2}-?\\d{2,4}[A-Za-z]{0,3}$/.test(it.mic) && ", ""], ["microfono_targa", F, " && !riservatoQui(it.mic)", ""],
  /* etichette e nomi */
  ["etichetta_sempre", F, "if (riconosciuta(t, tipo)) return t;", "return t;"], ["etichetta_senza_filtro", F, "(nomi ? scrittaLibera(x) : null)", "(nomi ? String(x) : null)"], ["scritta_solo_primo_giudizio", F, "return t === null ? null : fogliNorm(String(x))", "return t === null ? String(x) : fogliNorm(String(x))"], ["cognome_su_chiunque", F, "if (!r || !diPersona(tipo)) return true;", "return true;"],
["iniziale_col_punto", F, "if (/^(i{1,3}|iv|v|vi)\\.+$/i.test(w)) return true;", ""], ["iniziale_davanti", F, " || (i < g.length - 1 && !/^(violin[oi]|vln|vl|\\d+)\\.?$/i.test(g[i + 1]))", ""], ["iniziale_mai", F, "if (iniziale(etichetta)) return false;", ""],
  ["nome_minuscolo", F, "(w !== w.toUpperCase() && w !== w.toLowerCase()) || ", ""],
  ["parola_fuori_elenco", F, "P_RUOLI.has(w))) return false;", "P_RUOLI.has(w))) continue;"], ["parola_incoerente", F, "if (b.split(\" \").some((w) => !coerente(w, tipo))) return false;", ""],
  ["punto_iniziale", F, " || /\\./.test(s.replace(/\\bD\\.I\\.(?=\\s|$)/g, \"DI\"))", ""], ["di_minuscolo", F, '(g[i] !== "DI" || persone ||', "(persone ||"], ["di_sulle_persone", F, '(g[i] !== "DI" || persone ||', '(g[i] !== "DI" ||'], ["di_maiuscolo", F, " || (s === s.toUpperCase() && !/^di/.test(tipo))", ""],
  ["sinistra_davanti", F, "(i === 0 && persone) || ", ""], ["sinistra_dopo_cognome", F, " || (persone && p.some((x) => Object.hasOwn(COGNOMI, x)))", ""],
  ["ruolo_e_cognome", F, "if (p.some((w) => P_RUOLI.has(w)) && p.some(strumento)) return false;", ""], ["nome_proprio", F, "return !p.some((w) => NOMI_PROPRI.has(w)) ||", "return true ||"],
  ["nome_proprio_doppio", F, " && new Set(p.filter((w) => NOMI_PROPRI.has(w))).size === 1", ""], ["nome_senza_numero", F, "(/\\d/.test(etichetta) || diPersona(tipo) && ", "(true || diPersona(tipo) && "], ["tom_da_solo", F, ' && b !== "tom")', ")"],
  ["molti_numeri", F, "return n > 3 ? null : p.join", "return p.join"], ["numeri_lunghi", F, "if (!/^(\\d{1,2}|i{1,3}|iv|v|vi)$/", "if (!/^(\\d+|i{1,3}|iv|v|vi)$/"], ["sigla_libera", F, "if (a === it.abbr) o.abbr = a;", "o.abbr = it.abbr;"],
  ["persona_senza_nomi", F, "nomi ? pulito(x, max, { persona: true }) ?? undefined : undefined", "pulito(x, max, { persona: true }) ?? undefined"], ["persona_senza_filtro", F, "nomi ? pulito(x, max, { persona: true }) ?? undefined : undefined", "nomi ? String(x ?? \"\") || undefined : undefined"],
  ["casella_di_testo", F, 'if (eTesto(it) && (!nomi || typeof it.label !== "string" || scrittaLibera(it.label) === null)) return null;', ""], ["casella_senza_filtro", F, ' || scrittaLibera(it.label) === null)) return null;', ")) return null;"],
  ["scritta_nelle_forme", F, 'const s = nomi && typeof f.s === "string"', 'const s = typeof f.s === "string"'], ["zona_libera", F, "((nomi ? scrittaLibera(l) : null) ?? \"\")", "(scrittaLibera(l) ?? \"\")"], ["zona_nomi_senza_filtro", F, "((nomi ? scrittaLibera(l) : null) ?? \"\")", "(nomi ? String(l) : \"\")"], ["forma_senza_filtro", F, "scrittaLibera(f.s) : null", "f.s : null"], ["etichette_non_forzate", F, ': "strumento";\n  if (eRec(stato.stage))', ': String(stato.etichette);\n  if (eRec(stato.stage))'],
  ["elemento_intero", F, "const o: Rec = { type: tipo };", "const o: Rec = { ...it, type: tipo };"], ["stato_intero", F, "const o: Rec = {}, codice = rinomina();", "const o: Rec = { ...stato }, codice = rinomina();"], ["venue_intera", F, "const v: Rec = { enabled: true", "const v: Rec = { ...stato.venue, enabled: true"],
  ["pezzi_interi", F, "const p: Rec = {};\n    for (const k of VALORI.parti)", "const p: Rec = { ...it.parts };\n    for (const k of VALORI.parti)"], ["blocchi_interi", F, 'const r: Rec = {}; for (const k of ["x", "y", "w", "d", "h"])', 'const r: Rec = { ...b }; for (const k of ["x", "y", "w", "d", "h"])'], ["cust_intero", F, "o.cust = { nome:", "o.cust = { ...it.cust, nome:"],
  /* planimetria */
  ["planimetria_spenta", F, "if (!eRec(scelta.stato.venue) || scelta.stato.venue.enabled === false) return null;", 'if (!eRec(scelta.stato.venue)) scelta.stato.venue = {};'], ["planimetria_di_altri", F, "projectVenueForPublicShare(p, documento, scelta.id)", "projectVenueForPublicShare(p, documento)"],
  ["planimetria_vecchia", F, "&& documento.variants.length === 1", ""], ["planimetria_intera", F, "const o: Rec = { _dataUrl: pulita };", "const o: Rec = { ...img, _dataUrl: pulita };"],
  ["planimetria_coi_metadati", F, "const o: Rec = { _dataUrl: pulita };", "const o: Rec = { _dataUrl: img._dataUrl };"], ["planimetria_illeggibile", F, "if (!pulita) return null;", ""],
  ["jpeg_dopo_la_fine", I, "      break;\n    }\n    if (m === 0x01", "      out.push(b.subarray(i)); break;\n    }\n    if (m === 0x01"],
  ["jpeg_anteprima", I, 'm === 0xe0 ? new Uint8Array([0xff, 0xe0, 0, 16, ...b.subarray(i + 4, i + 16), 0, 0]) : b.subarray(i, fine)', "b.subarray(i, fine)"], ["jpeg_verso_perso", I, "if (dritta === 1) dritta = verso(dati.subarray(6));", ""],
  ["webp_senza_disegno", I, "if (!out.some((p) => /^VP8[ L]$/.test(lettere(p, 0, 4)))) return null;", ""], ["webp_testata", I, "out[estesa][8] &= ~0x0c;", ""],
    /* rilettura indipendente: importi, recapiti, titoli */
    ["profilo_chiocciola", F, "/(^|[\\s(,;:])@[\\w.]{3,}/.test(t) || ", ""], 
  ["importi_puntati", G, "if(/\\d[.,]\\d{1,3}\\s?(k|mila|mille|milion[ei])(?![A-Za-zÀ-ÿ])/i.test(t)) return true;", ""], ["numero_senza_unita", F, "|(?:\\d{1,2}|1[0-2]\\d)\\s?(?:canali|ch|linee|channels?|inputs?))(?![A-Za-zÀ-ÿ])", "|\\d{1,3})(?![A-Za-zÀ-ÿ])"], ["cognome_e_numero", F, "P_VOCI.has(p) ? 20 : 0;", "P_VOCI.has(p) ? 99 : 0;"], ["numero_dopo_qualunque_parola", F, "P_VOCI.has(p) ? 20 : 0;", "P_VOCI.has(p) ? 20 : 99;"],
  ["numero_prima_di_parola", F, "|\\s*[a-zà-ÿ+€$£\\d]|\\s*[Ee]", "|\\s*[Ee]"], ["numero_all_ora", F, "(?![\\d%€$£+\\/]|", "(?![\\d%€$£+]|"], ["titolo_codice", F, "(CODICE.test(t) || VARCO.test(t)", "(VARCO.test(t)"], ["titolo_varco", F, " || VARCO.test(t)", ""], ["titolo_conto", F, " || CONTO_TITOLO.test(t)) return null;", ") return null;"], ["varco_libero", F, "(?!\\s+(?:liber|gratuit))", ""], ["baci_giudizio", F, " && !/^[^\\d]*\\b24 ?(?:\\.?000|mila) baci\\b[^\\d]*$/i.test(t)", " && !/baci/i.test(t)"], ["titolo_soldi", F, "|| SOLDI_TITOLO.test(t) ", ""], ["titolo_tondo", F, " || TONDO.test(senzaVite(t))) &&", ") &&"], ["vite_tonde", F, "+a % 10 && ", ""], ["vite_vicine", F, "+b - +a >= 20 && ", ""], ["vite_mai", F, "TONDO.test(senzaVite(t))", "TONDO.test(t)"], ["paga_lui", F, "|lui|lei|loro|noi|io)\\s*$", ")\\s*$"], ["coda_senza_chi", F, " && !CODA_SENZA_CHI.test(m[2].trim())", ""], ["a_carico_di_chiunque", F, "(?=\\s*(?:[,;.)]|$))/gi", "/gi"],
  ["chi_offre", F, "else if (chiOffre(t, opz?.dove)) return null;", ""], ["chi_offre_in_breve", F, " || (dove === \"pasti\" || CIBO.test(t)) && CHI_OFFRE_PASTO.test(t);", ";"], ["chi_offre_pasti", F, "(dove === \"pasti\" || CIBO.test(t))", "CIBO.test(t)"], ["chi_offre_ovunque", F, "(dove === \"pasti\" || CIBO.test(t)) &&", ""], ["chi_offre_riga_orari", F, " && !(CIBO.test(insieme) && CHI_OFFRE_PASTO.test(t))", ""], ["a_carico_col_cibo", F, "CIBO.test(testo) ? \"\" : \"materiali\"", "\"materiali\""], ["a_carico_mai", F, "CIBO.test(testo) ? \"\" : \"materiali\"", "\"\""], ["chi_offre_lui", F, "\\b(lui|lei|loro|io|noi|voi|paga|", "\\b(paga|"], ["chi_offre_e_la_cena", F, "const senza = senzaChiOffre(riga); if", "const senza = riga; if"], ["chi_offre_numero", F, "const senza = senzaChiOffre(riga); if (senza !== riga && !fogliNumeroVago(senza))", "const senza = senzaChiOffre(riga); if (senza !== riga)"],
  ["iva", F, "if (/\\b(iva|IVA)\\b|\\b[iI]\\.\\s?[vV]\\.\\s?[aA]\\b|\\+\\s?Iva\\b/.test(t)) return true;", ""], ["telefono_come_data", F, "if (/\\b(tel|cell|cellulare|telefono|phone|chiama)\\b[.:\\s]*\\+?\\d/i.test(t)) return true;", ""], ["posta_fra_parentesi", F, "|[(\\[]\\s?a\\s?[)\\]]\\s?\\S+\\.[a-z]{2,}", ""], ["posta_attaccata", F, "|[\\w.][(\\[]\\s?a\\s?[)\\]][\\w.]", ""], ["posta_at", F, "|[(\\[]\\s?(?:at|chiocciola)\\s?[)\\]]", ""], ["profilo_a_parole", F, "if (/\\b(ig|insta|telegram|skype)\\b\\s*:?\\s*[\\w.]{3,}/i.test(t)) return true;", ""],
  ["opera_ovunque", F, "if (titolo) t = t.replace(/", "t = t.replace(/"], ["opera_di_chiunque", F, "(?<=\\b(?:mozart|scarlatti)\\b.*)\\bK", "\\bK"],
  ["jpeg_ogni_segmento", I, "} else if (!(m >= 0xe0 && m <= 0xef) && m !== 0xfe) return null;", "} else out.push(b.subarray(i, fine));"], ["jpeg_adobe", I, ' && n === 14 :', " :"], ["png_ogni_blocco", I, "if (Object.hasOwn(PNG, tipo) && n <= PNG[tipo]) ", ""], ["png_coda", I, " && n <= PNG[tipo]) ", ") "], ["webp_ogni_blocco", I, '["VP8 ", "VP8L", "VP8X", "ALPH", "ICCP"].includes(tipo) && (', "("],
  ["gif_ogni_estensione", I, "if (b[i + 1] === 0xf9 && f - i === 8) ", ""], ["gif_coda", I, " && f - i === 8) ", ") "], ["pezzi_senza_tetto", I, "if (p.length > MAX_PEZZI) return null;", ""], ["domanda_aperta", F, " || DOMANDA.test(t)) return null;", ") return null;"], ["ora_provvisoria", F, " || /\\d[:.][0-5]\\d|\\b(?:ore|alle) \\d/i.test(t) && PROVVISORIA.test(t);", ";"], ["ora_due_scritte", F, "[,(]?\\\\s*(?:anzi|ma|vs)\\\\b|", ""],
  ["ora_fra_parentesi", F, "|\\\\(\\\\s*(?:[01]?\\\\d|2[0-3])[:.][0-5]\\\\d)", ")"], ["ora_sulle", F, "(?:ca\\\\.|sulle)", "(?:ca\\\\.)"], ["blocco_domande", F, "domand[ae] apert|da chiedere\\b|da decidere\\b|", ""],
  ["pasto_altre_parole", F, "|(?:si )?mangi(?:a|are|amo|ano)|a tavola", ""], ["pasto_verbi", F, "|cen(?:are|ano|iamo)|pranz(?:are|ano|iamo|etto)", ""], ["pasto_nel_titolo", F, "vieta(titolo) ? null : pulito", "false ? null : pulito"],
  ["pasto_nel_luogo", F, "if (!vieta(ev.luogo)) metti", "metti"], ["pasto_nel_titolo_con_pasti", F, "!conPasti && (pastoConOrario(x) || suoConOrario(segni, x));", "pastoConOrario(x);"], ["pasto_negli_inviti", F, 'Array.isArray(v.parti) && v.parti.includes("pasti")', "true"],
  ["pasto_nel_nome_versione", F, "!aperti && (pastoConOrario(scelta.nome) ||", "!aperti && (false ||"], ["pasto_titolo_del_palco", F, 'for (const k of ["titolo", "variante"]) if (pastoConOrario(testa[k]) ||', 'for (const k of ["titolo", "variante"]) if (false ||'], ["pasto_persona", F, ', "persona", "perChi", "rfChi"]', "]"],
  ["pasto_titolo_con_anno", F, "/\\d{1,2}[:.]\\d\\d|\\b(?:alle|ore|h)", "/\\d|\\b(?:alle|ore|h)"], ["chi_anticipa", F, "|anticipa(?:no)?|scontrin[oi] a|intestat[oaie]|intestare", ""], ["png_profilo", I, "sRGB: 1,", "sRGB: 1, iCCP: Infinity,"],
  ["ora_in_dubbio", F, "oraInDubbio(t) || DOMANDA", "DOMANDA"],
  ["ora_in_dubbio_domanda", F, "(?:\\\\?|(?:/|", "(?:(?:/|"],
  ["ora_in_dubbio_circa", F, "\\\\(?(?:circa|ca\\\\.|about)(?![a-z])|", ""],
  ["ora_in_dubbio_verso", F, "(?:verso|circa|intorno", "(?:circa|intorno"],
  ["ora_in_dubbio_misure", F, "(?!\\\\d|[ ]?(?:m|metri|km|min|minuti|persone|posti|kg)\\\\b)", "(?!\\\\d)"],
  ["ora_in_dubbio_non_e_titolo", F, '.replace(ORA_IN_DUBBIO, " ")', ""],
  ["nome_e_cifra", F, "sotto || !c && NOME_E_CIFRA(v.titolo.trim()) || ", "sotto || "], ["titoli_grezzi", F, "titolo: e.titolo }; metti", "titolo: v.titolo }; metti"], ["luoghi_grezzi", F, 'metti(o, "luogo", e.luogo); return o;', 'metti(o, "luogo", v.luogo); return o;'],
  ["titoli_ogni_valore", P, "if (q.miei === true) {", "if (q.miei) {"], ["titoli_non_contati", P, 'const no = await conta(deps, "cndr:", uid, RINFRESCHI_ORA); if (no) return no;\n      const m', "const m"], ["titoli_di_chi_chiede", P, 'deps.rpc("cnd_miei_per", { p_uid: uid })', 'deps.rpc("cnd_miei_per", { p_uid: q.p_uid ?? uid })'],
  /* scheda */
  ["ora_col_testo", F, 'if (pieno(r.quando)) conto.n++; }', 'if (pieno(r.quando)) { conto.n++; o.ora = r.quando; } }'], ["cosa_grezza", F, "if (cosa !== null) o.cosa = cosa;", "if (r.cosa) o.cosa = r.cosa;"], ["riga_che_sparisce", F, "return piano.filter((r) => {", "return piano.filter((r) => pulito(r.cosa, 300) !== null).filter((r) => {"],
  ["chi_senza_nomi", F, 'if (nomi) metti(o, "chi", cella(r.chi', 'metti(o, "chi", cella(r.chi'], ["scaletta_chi", F, 'if (nomi) metti(o, "chi", cella(v.chi', 'metti(o, "chi", cella(v.chi'], ["scaletta_colonna", F, "if (k && !v[k]) v[k] = x; else if", 'if (!v[k ?? "nota"]) v[k ?? "nota"] = x; else if'], ["scaletta_titolo", F, "if (t !== null) o.titolo = t;", "if (v.titolo) o.titolo = v.titolo;"],
  ["cella_grezza", F, "const t = pulito(x, max);\n  if (t !== null &&", "const t = String(x);\n  if (t !== null &&"], ["cella_da_sola", F, '!insieme || !riservatoQui(insieme + ": " + t)', "true"], ["conteggio", F, "conto.n++;\n  return undefined;", "return undefined;"],
  ["voci_blocco", F, "if (!ok && (!cibo || titolo", "if (false && (!cibo || titolo"], ["voci_sotto_titolo", F, "if (ok && !blocco && !persona && !vieta)", "if (ok && !persona && !vieta)"], ["voce_col_nome", F, "nascosta: true }; if (nota) o.etichetta = et;", "nascosta: true }; o.etichetta = et;"],
  ["voci_nomi", F, "const persona = !nomi && (", "const persona = false && ("], ["voci_elenco_di_nomi", F, "|| elenco.si && !eLuogo(et, elenco.n)", ""], ["voci_hotel", F, "(n === 1 && /^(hotel", "(/^(hotel"], ["voci_gruppo_senza_nomi", F, "!!corpo && (soloGruppo(et) || ", "!!corpo && (false || "],
  ["voci_livello", F, "livello <= blocco.livello && (!blocco.titolo", "(!blocco.titolo"], ["voci_titolo_riapre", F, "(!blocco.titolo || ", "(true || "], ["voci_subito_sotto", F, "blocco.righe > 0 && (blocco.dentro", "(blocco.dentro"], ["voci_senza_vuota", F, "blocco.dentro || vuota && !punto", "true"], ["voci_punto_dopo_vuota", F, "vuota && !punto", "vuota"],
  ["voci_gruppo_riapre", F, "!ok || !nota || soloGruppo(et) ? false", "!ok || !nota ? false"], ["voci_rango", F, "!blocco.rango || rango <= blocco.rango", "true"], ["voci_sotto_cancelletto", F, "blocco.rango > 0 ? false", "false ? false"], ["voci_ignota_riapre", F, "!ok || !nota ||", "!ok ||"],
  ["voci_argomento", F, "const ok = !argomento && ", "const ok = "], ["riga_sciolta", F, "!!celle || !PAROLE_VOCE", "!!celle || false && !PAROLE_VOCE"], ["riga_sciolta_maiuscola", F, "|| /\\s[\"'«(]?[A-ZÀ-Ý]/.test(t))", ")"], ["accanto_alle_chiavi", F, "if (cosa === null && ARGOMENTO.test(intera))", "if (false)"],
  ["file_non_crescenti", F, "+v > +n[i - 1]", "true"], ["innocui_codice", F, "if (CODICE.test(x)) return x;\n  let t = senzaDate", "let t = senzaDate"], ["date_anno_ovunque", F, "if (titolo) t = t.replace(new RegExp(prima", "t = t.replace(new RegExp(prima"], ["file_oltre_31", F, "(cose || +v <= 31) && ", ""], ["file_con_zero", F, 'v[0] !== "0" && ', ""],
  ["blocco_nuovo", F, "(!blocco || apre && ", "(!blocco || false && "], ["blocco_rango_basso", F, "rango > 0 && rango <= blocco.rango)))", "rango > 0)))"], ["blocco_titolo_sciolto", F, " || !blocco.titolo || blocco.dentro) && livello", ") && livello"], ["blocco_dopo_elenco", F, "!blocco.titolo || blocco.dentro) && livello", "!blocco.titolo) && livello"], ["attesa_argomento", F, "!cibo && !ARGOMENTO.test(t) &&", "!cibo &&"], ["locale_due_nomi", F, "(?!.* e )", ""], ["date_vere", F, "(?:0?[1-9]|1[0-2])[ ./", "\\\\d{1,2}[ ./"], ["mese_anno_antico", F, "(?:19|20)\\\\d\\\\d\" + dopo", "\" + anno + dopo"], ["blocco_rimando", F, "(argomento || cibo) && RIMANDO.test(corpo)", "false"], ["attesa_chiude", F, "apre = !attesa && ", "apre = "], ["voci_locale", F, " && !LOCALE.test(corpo)", ""],
    ["voci_etichetta_libera", F, "const nota = !!et && voceNota(et)", "const nota = !!et"],
  ["cosa_letta_filtrata", F, 'const intera = String(r.cosa ?? "");', 'const intera = cosa ?? "";'], ["tabella_ignota", F, "const sicura = tabellaNota(testo),", "const sicura = true,"], ["riga_aperta", F, "if (!c || c.length !== 5 && !SEPARATORE(c)) return false;", "if (!c) return true; if (c.length !== 5 && !SEPARATORE(c)) return false;"],
  ["note_scaletta", F, "if (conNote) metti(o, \"nota\", cella(v.nota", "if (true) metti(o, \"nota\", cella(v.nota"], ["celle_orari", F, "!c || c.length !== 5 && !SEPARATORE(c)", "!c"], ["celle_scaletta", F, "if (c && (c.length !== col.length || !vista", "if (c && (!vista"], ["scaletta_riga_aperta", F, "if (!c && conBarra(riga)) aperta = true;", ""], ["scaletta_a_capo", F, "aperta = c.length !== col.length; conto.n", "conto.n"], ["orari_barra", F, "return !conBarra(riga);", "return true;"],
  ["testata_orari", F, " || testata(c) || cima)", " || cima)"], ["testata_scaletta", F, "testata(c) || COLONNE", "COLONNE"], ["scaletta_chi_senza_testata", F, 'v.chi = ""; if (conNote) v.nota', "if (conNote) v.nota"],
  ["barra_unicode", F, "[|¦│┃", "[|"], ["barra_tab", F, "▏▕\\t]", "▏▕]"], ["barra_escape", F, '(riga.startsWith("|") ? riga.replace', '(true ? riga.replace'], ["barra_punto_virgola", F, "/(;\\S[^;]*){3}/.test(riga) || ", ""], ["barra_finale", F, "/\\\\\\|\\s*$/.test(riga) ? null : ", ""],
  ["orari_sotto", F, "if (sotto) coperte.add(r);", ""], ["orari_rimando", F, "pieno(x) && !RIMANDO.test(String(x))", "pieno(x)"], ["orari_sotto_una_cella", F, "detto(r.chi) && detto(r.dove)", "detto(r.chi) || detto(r.dove)"], ["testata_su_riga_vera", F, "!/\\d/.test(c[0]) && (TESTATE", "(TESTATE"], ["orari_prima_riga", F, "testata(c) || cima)", "testata(c))"], ["stacco_a_meta", F, "dopo.some((x) => x) && !NUMERO.test(c[0]) ||", "dopo.some((x) => x) ||"], ["testata_numero", F, "COLONNE[0][1].test(c[0].toLowerCase()) || ", ""], ["scaletta_sotto", F, 'TOLTI.test(v.titolo ?? "")', "false"], ["scaletta_sotto_celle", F, 'v.chi = v.nota = ""; }\n    if (t', '}\n    if (t'],
  ["paga_tolto", F, "const senza = fogliSenzaPaga(riga) as string;", "const senza = riga;"], ["paga_numero_vago", F, "fogliSenzaPaga(riga) as string; if (senza !== riga && !fogliNumeroVago(senza))", "fogliSenzaPaga(riga) as string; if (senza !== riga)"], ["paga_non_contata", F, "if (tolto) conto.n++;", ""], ["voci_barra", F, "else if (conBarra(riga)) aperta = true;", ""], ["voci_celle", F, "aperta = celle.length !== larga;", "aperta = false;"], ["voci_a_capo", F, "conBarra(riga) || aperta)", "conBarra(riga))"], ["scaletta_colonne_ignote", F, "(ignota || pieno", "(pieno"], ["scaletta_due_testi", F, " || !nomi && c.filter((x) => pieno(x) && !NUMERO.test(x)).length > 1", ""],
  ["scaletta_senza_trattini", F, "c.filter(pieno).length > 1 && c.every((x, j) => !pieno(x) || colonne[j])", "false"], ["scaletta_una_parola", F, "c.filter(pieno).length > 1 && c.every(", "c.every("], ["note_senza_via", F, "d.scaletta_note === true", "true"], ["note_sempre_scaletta", F, 'parti.has("note") && d.scaletta_note', "d.scaletta_note"], ["note_sempre_orari", F, 'nomi, chiedi, c, parti.has("note"), aperti, righe?.orari, segni)', 'nomi, chiedi, c, true, aperti, righe?.orari, segni)'], ["note_orari_ignorate", F, 'if (conNote) metti(o, "nota", cella(r.appunto', 'if (true) metti(o, "nota", cella(r.appunto'],
  ["alfabeti", F, "if (!SOLO_LATINE.test(etichetta) || riservatoQui(etichetta)) return false;", "if (riservatoQui(etichetta)) return false;"], ["cifre_straniere", F, "if (/(?![0-9])\\p{Nd}/u.test(u)) return true;", ""],   ["cifre_senza_date", F, "cifre = t.replace(", "cifre = t || t.replace("], ["posta_a_parole", F, "/\\S\\s+(at|chiocciola)\\s+\\S+\\.[a-z]{2,}/i.test(t) || ", ""],   ["salute", F, "(!titolo && SALUTE.test(t))", "false"],   ["titolo_versione", F, "o.titolo = (nomi && pulito(stato.titolo, 120, { titolo: true }))", "o.titolo = pulito(stato.titolo, 120, { titolo: true })"], ["nome_versione", F, "return t !== null && (nomi ||", "return t !== null && (true ||"], ["soldi_nel_titolo", F, "|| riservatoQui(opz?.persona ? senzaCognomi(t) : t, opz?.titolo === true)", ""],
  /* risposta */
  ["nomi_sempre", F, 'nomi = parti.has("nomi")', "nomi = true"], ["parte_spenta", F, "if (!parti.has(p)) return;", ""], ["palco_spento", F, 'if (parti.has("palco")) {', "{"], ["nascoste_a_tutti", F, "if (conNascoste) {", "{"], ["titolo_grezzo", F, "null : pulito(titolo, 120, { titolo: true }))", "null : String(titolo))"],
  ["data_discorde", F, "if (ev.data_da_chiarire === true)", "if (false)"], ["ora_discorde", F, "if (ev.ora_da_chiarire === true)", "if (false)"], ["luogo_grezzo", F, "pulito(ev.luogo, 120) ?? undefined", "ev.luogo"], ["segno_nudo", F, "return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, \"0\")).join(\"\");", "return delDatabase;"],
  /* porta */
  ["senza_token", P, 'if (!jwt) return json({ error: "non_autenticato" }, 401);', ""], ["oauth", P, "if (oauth) return oauth;", ""], ["utente_nullo", P, 'if (!uid || !UUID.test(uid)) return json({ error: "non_autenticato" }, 401);', "if (!uid) return nonTrovato();"], ["utente_dalla_richiesta", P, "const args = { p_uid: uid,", "const args = { p_uid: q.p_uid ?? uid,"],
  ["contatore_che_lascia_passare", P, "return riprova(); }\n  return data > max", "return null; }\n  return data > max"], ["senza_limite", P, 'return data > max ? json({ error: "troppe_richieste" }, 429) : null;', "return null;"], ["limite_aggirabile", P, 'const no = await conta(deps, "cnd:", uid, LETTURE_ORA); if (no) return no;   //', "//"], ["contatore_comune", P, "encode(prefisso + uid)", "encode(prefisso)"],
  ["errore_come_404", P, "dati: \" + d.error.message); return riprova(); }", 'dati: " + d.error.message); return nonTrovato(); }'], ["segno_senza_appartenenza", P, 'if (typeof s.data !== "string") return nonTrovato();', ""], ["dati_negati", P, "if (!dati || dati.ok !== true || typeof dati.segno !== \"string\") return nonTrovato();", "if (!dati) return nonTrovato();"],
  ["prova_come_a_tutti", P, "come, come !== null);", "come, true);"], ["messaggio_nel_registro", P, "e instanceof Error ? e.name :", "e instanceof Error ? e.message :"], ["si_conserva", P, "private, no-store, max-age=0", "public, max-age=60"], ["404_diverso", P, "|| (come !== null && !UUID.test(come))) return nonTrovato();", '|| (come !== null && !UUID.test(come))) return json({ error: "dati_non_validi" }, 404);'],
  /* 30/12: una parte spenta non esce nemmeno dalle altre */
  ["pasto_negli_orari", F, "piano.filter((r) => { if (!spenta(r)) return true;", "piano.filter((r) => { if (r) return true;"], ["pasto_tolto_non_contato", F, "if (!spenta(r)) return true; conto.n++; return false;", "if (!spenta(r)) return true; return false;"],
  ["pasto_solo_se_tabella_nota", F, ": [r.cosa, r.chi, r.dove, r.appunto]).some(eUnPasto));", ": [r.cosa]).some(eUnPasto));"], ["pasto_toglie_le_prove", F, "E_PASTO.test(t) && !ALTRO_IMPEGNO.test(t)", "E_PASTO.test(t)"],
  ["pasto_nella_cosa", F, "!vietaCosa(r.cosa) ? pulito", "true ? pulito"], ["prove_prima_di_cena", F, '(pastoConOra(x) || NOMINA_PASTO.test(piega(String(x ?? "")).replace(RISPETTO_AL_PASTO, " ")))', '(pastoConOra(x) || nominaPasto(x))'], ["pasto_nelle_celle", F, "\"\", r) : nominaPasto(x) || !!segni", "\"\", r) : !!segni"],
  ["pasto_in_scaletta", F, "if (!conPasti && !pieno(v.n) && SOLO_PASTO", "if (false && SOLO_PASTO"], ["brano_che_si_chiama_cena", F, "!conPasti && !pieno(v.n) && SOLO_PASTO", "!conPasti && SOLO_PASTO"], ["titolo_con_l_ora_del_pasto", F, "(pastoConOra(v.titolo) || suoConOra", "(suoConOra"],
  ["nota_con_l_ora_del_pasto", F, "!conPasti && (pastoConOra(x) || !!segni &&", "!conPasti && (!!segni &&"], ["pasto_in_logistica", F, "const cibo = !conPasti && eUnPasto(et || t)", "const cibo = false"], ["pasto_dentro_una_voce", F, "vieta = !conPasti && pastoConOra(t) || ", "vieta = "],
  ["righe_sotto_i_pasti", F, "(argomento || cibo) && RIMANDO", "argomento && RIMANDO"], ["pasto_sul_palco", F, "palcoPerCollaboratore(aperti ? scelta.stato : statoSenzaPasti(scelta.stato, segni), nomi)", "palcoPerCollaboratore(scelta.stato, nomi)"], ["pasto_nelle_zone", F, 'via(z, ["label"])', "z"],
  ["pasto_nei_disegni", F, 'via(f, ["s"])', "f"], ["parole_dell_app", F, "PIANO_PASTI.source.replace(/^\\\\b\\(|\\)\\\\b$/g, \"\")", '"xyz"'], ["chi_se_ne_occupa", F, 'INCARICO.test(String(x ?? "")) || nomeNelTesto(x)', "nomeNelTesto(x)"], ["nome_nella_frase", F, 'INCARICO.test(String(x ?? "")) || nomeNelTesto(x)', 'INCARICO.test(String(x ?? ""))'],
  ["voci_di_servizio", F, "montacarichi,bagno,bagni,pioggia,autostrada,riscaldamento,facchini,transenne,navetta,", ""], ["accordatura_senza_fine", F, "44\\d(?=\\s*(?:hz)?\\s*(?:[.,;]|$))", "44\\d"], ["mic_senza_seguito", F, "\\d{1,2}(?= (?:in mano|su asta)\\b)", "\\d{1,3}"],
  ["sig_neri", F, "if (TITOLO_PERSONA.test(s)) return true;", ""], ["nome_di_luogo", F, "return !luogo;", "return true;"], ["luogo_per_sempre", F, "&& !/^['’.]$/.test(w)) luogo = false;", "&& !/^['’.]$/.test(w)) luogo = luogo;"], ["nome_che_e_parola", F, "return !luogo && maiuscola(w) && BATTESIMO_E_PAROLA", "return false && BATTESIMO_E_PAROLA"],
  /* un pasto per alcune persone (0168) */
  ["segnati_ignorati", F, "const segni = pasti && d.pasti_solo === true ?", "const segni = false ?"], ["segnati_fuori_dai_pasti", F, "aperti = pasti && !segni;", "aperti = pasti;"],
  ["segnati_omonimi", F, "|| x.giorno === \"?\")).length > 1);", "|| x.giorno === \"?\")).length > 9);"], ["segnati_omonimi_solo_di_qua", F, ")), inOrari].some((l) =>", "))].some((l) =>"],
  ["segnati_omonimi_giorno_ignoto", F, ' || x.giorno === "?")).length', ")).length"], ["segnati_gruppo_in_chi", F, "return chi && !/^(tutti", "return false && !/^(tutti"],
  ["segnati_persone_sono_un_gruppo", F, "|\\d+( (persone|pax|coperti))?)$/.test(chi)", ")$/.test(chi)"],
  ["segnati_orari_con_giorno_a_parole", F, "if (giorno === \"?\" || quando && !/^[\\d ]+$/.test((oggi ? quando.replace(oggi, \" \") : quando).trim())) return false;", "if (giorno === \"?\") return false;"],
  ["segnati_giorno_del_concerto_nell_ora", F, '(oggi ? quando.replace(oggi, " ") : quando).trim()', "quando.trim()"],
  ["segnati_riga_con_data_altrove", F, "if (giorno === \"?\" || quando && !/^[\\d ]+$/.test((oggi ? quando.replace(oggi, \" \") : quando).trim())) return false;", "if (quando && !/^[\\d ]+$/.test((oggi ? quando.replace(oggi, \" \") : quando).trim())) return false;"],
  ["segnati_riga_con_giorno_nelle_celle", F, "const g = giornoDi(giorni(righeOrari[r.n as number] ?? \"\")), su", "const g = giornoDi(giorni(String(r.cosa))), su"],
  ["segnati_gruppo_nelle_celle", F, "if (altroChi(dentro, nome) || ", "if ("], ["segnati_seconda_ora_nelle_celle", F, " || oreIn(dentro).some((o) => !o.includes(ora) && !o.includes(String(r.fine)))", ""],
  ["segnati_ora_di_un_altro", F, " || oraDiUnAltro(nome, ora) ||", " ||"],
  ["segnati_intestazione_di_giorno", F, "sezione[sezione.length - 1] = g; }", "}"], ["segnati_data_nella_voce", F, "if (!g || g.size > 1) return false;\n    const suo", "if (!g) return false;\n    const suo"],
  ["segnati_giorno_a_parole", F, "return GIORNO_A_PAROLE.test(parole) || GIORNO_PUNTATO.test(resto) ? null : date;", "return GIORNO_PUNTATO.test(resto) ? null : date;"],
  ["segnati_data_puntata", F, "return GIORNO_A_PAROLE.test(parole) || GIORNO_PUNTATO.test(resto) ? null : date;", "return GIORNO_A_PAROLE.test(parole) ? null : date;"],
  ["segnati_data_iso", F, '.replace(/(?<!\\d)\\d{4}-(\\d\\d)-(\\d\\d)(?!\\d)/g, " $2/$1 ")', ""],
  ["segnati_vie_con_mese", F, "(via|viale|v\\\\.le|piazza", "(viamai|piazza"],
  ["segnati_civico_con_barra", F, ".replace(/\\b(via|viale|piazza|piazzale|corso|largo|vicolo)\\s+[^,;|\\d]", ".replace(/\\b(viamai)\\s+[^,;|\\d]"],
  ["segnati_nota_di_conferma", F, "|chiamat[oaie]|entro)\\s+(il\\s+)?", "|chiamat[oaie]|entro)\\s+(mai\\s+)"], ["segnati_ora_col_punto", F, '"$1$2:$3");', '"$1$2.$3");'],
  ["segnati_voce_datata_senza_data", F, "if (giorno) return segnato(giorno, nome, false);", "if (giorno) return segnato(giorno, nome, giorno === casa);"],
  ["segnati_orari_datati_senza_data", F, " && !datate.has(casa + \"|\" + nome)) ||", ") ||"],
  ["segnati_nomi_in_logistica", F, "|| !!fuori && fuori.pasto(riga);", ";"],
  ["segnati_altro_nella_riga", F, "(mia ? segni!.altro(String(x ?? \"\"), \"\", r) : nominaPasto(x)", "(mia ? false : nominaPasto(x)"], ["segnati_altro_nella_voce", F, " || !!segni && segni.altro(corpo, nomePasto(et)) ||", " ||"],
  ["segnati_altro_gruppo_nel_testo", F, "return altroChi(t, nome) || oreIn(t)", "return oreIn(t)"], ["segnati_seconda_ora_nel_testo", F, "oreIn(t).length > 1 || ", ""],
  ["segnati_altra_occasione", F, "fuoriNome(t, OCCASIONE, nome) || nelPosto(", "nelPosto("], ["segnati_dalle_alle", F, '"ore $1").replace', '"ore $1 alle 23:59").replace'],
  ["segnati_cosa_coperta", F, "!conPasti && !mia && (pastoConOra(x)", "!conPasti && (pastoConOra(x)"], ["segnati_voci_altrui", F, "if (cibo || altrui) { conto.n++; continue; }", "if (cibo) { conto.n++; continue; }"],
  ["segnati_righe_con_barra", F, "if (segni) continue; righe?.push(n)", "righe?.push(n)"], ["segnati_coperte", F, "!!segni && sicura && !coperte.has(r) &&", "!!segni &&"],
  ["segnati_giorno_ereditato", F, "|| sopraOrari[r.n as number] || \"\";", "|| \"\";"], ["segnati_giorno_discorde", F, "pieno(r.giorno) && su && su !== g ? \"?\" : g;", "g;"],
  ["segnati_intestazione_che_continua", F, ": conGiorno(r) || !NON_PASTI.has(nome)) {", ": !NON_PASTI.has(nome)) {"], ["segnati_giorno_a_parole_in_ora", F, ".replace(/\\|/g, \" \") : r ? [r.quando, pasto", ".replace(/\\|/g, \" \") : r ? [\"\", pasto"],
  /* terza rilettura (01/01) */
  
  ["segnati_mese_scritto", F, "const inCifre = (x: string) => x.replace(", "const inCifre = (x: string) => x; const nonUsata = (x: string) => x.replace("],
  ["segnati_due_set", F, "/^set$/i.test(m) && Number(g) < 4 ? t :", "false ? t :"],
  ["segnati_il_giorno", F, "if ([...resto.matchAll(IL_GIORNO)].some(", "if (false && [...resto.matchAll(IL_GIORNO)].some("],
  ["segnati_il_giorno_del_concerto", F, "IL_GIORNO)].some((m) => m[1].padStart(2, \"0\") !== casa.slice(0, 2))", "IL_GIORNO)].some(() => true)"],
  ["segnati_settimana_e_il_suo_numero", F, "GIORNO_E_NUMERO)].some((m) => m[1].padStart(2, \"0\") !== casa.slice(0, 2))", "GIORNO_E_NUMERO)].some(() => true)"],
  ["segnati_conferma_senza_mese", F, "|chiamat[oaie]|entro)\\s+il\\s+\\d{1,2}(?![\\d:./])/gi, \" \")", "|chiamat[oaie]|entro)\\s+ilmai\\s+\\d{1,2}(?![\\d:./])/gi, \" \")"],
  ["segnati_giorno_abbreviato_inglese", F, "|mon|tues?|wed|thu|thurs?|fri|sat|sun|january", "|january"],
  ["segnati_secondo_giorno", F, "|(prim|second|terz|quart|ultim)[oa] (giorno|giornata|data)", ""],
  ["segnati_giorno_numerato", F, "|\\\\d+[oa]? (giorno|giornata|data)|", "|"],
  ["segnati_sabato_inglese", F, "\"sabato|sab|saturday|sat\"]", "\"sabato|sab\"]"],
  ["segnati_giorno_in_nota", F, "conGiorno(r.appunto) ? r.appunto : \"\"", "\"\""],
  ["segnati_giorno_in_cosa", F, "pasto && !conGiorno(r.cosa) ? \"\" : r.cosa,", "\"\","],
  
  
  
  ["segnati_giorno_nei_pasti", F, "if (pasto ? !m?.[2] && g !== \"\" && (!oreIn(r).length || /[\\d:.)h][\\s|]*$/.test(r)) : g === \"\" ? conGiorno(r) : conGiorno(r) || !NON_PASTI.has(nome)) {", "if (pasto && !m?.[2] && g !== \"\") {"],
  
  ["segnati_pasto_non_e_intestazione", F, "const m = voceDi(r), g = giornoDi(giorni(r)), nome = nomePasto(m?.[1] ?? r.replace(/^[-*•#\\s]+/, \"\")), pasto = eUnPasto(", "const m = voceDi(r), g = giornoDi(giorni(r)), nome = nomePasto(m?.[1] ?? r.replace(/^[-*•#\\s]+/, \"\")), pasto = false && eUnPasto("],
  ["segnati_nota_non_e_intestazione", F, "conGiorno(r) || !NON_PASTI.has(nome)) {", "true) {"],
  ["segnati_insolito_nelle_celle", F, "(ciboStrano(x) || segni.nomina(x) || segni.racconta(x)));", "(ciboStrano(x) || segni.racconta(x)));"],
  
  ["segnati_impegno_non_e_pasto", F, ".replace(new RegExp(ALTRO_IMPEGNO, \"g\"), \" \")", ""],
  ["segnati_gruppo_con_un_pasto", F, ".every((w) => ACCANTO.has(w))", ".some((w) => ACCANTO.has(w))"],
  
  
  
  
  
  ["segnati_rovescia_tutto", F, 'return "si";\n      /* «Partenza', 'return "si"; if (sicura && !eUnPasto(r.cosa)) return "si";\n      /* «Partenza'],
  ["segnati_rovescia_sconosciuta_legge", F, '" "))) ? "via" : "copri";', '" "))) ? "via" : "si";'],
  ["segnati_rovescia_copri_legge_la_cosa", F, '!coperte.has(r) && giudizio.get(r) !== "copri" && !vietaCosa', "!coperte.has(r) && !vietaCosa"],
  ["segnati_rovescia_copri_legge_il_posto", F, '|| coperte.has(r) || giudizio.get(r) === "copri") {', "|| coperte.has(r)) {"],
  ["segnati_rovescia_ora_sua", F, "return oraSua && !(sicura && altraGente) || suoPosto ||", "return suoPosto ||"],
  ["segnati_rovescia_posto", F, "!(sicura && altraGente) || suoPosto ||", "!(sicura && altraGente) ||"],
  ["segnati_rovescia_nome_in_cosa", F, "const certo = sicura && !ha(r.cosa, daNome) && certa", "const certo = sicura && certa"],
  ["segnati_rovescia_partenza_sparisce", F, "if (sicura && !oraSua && IMPEGNO_CERTO", "if (false && IMPEGNO_CERTO"],
  ["segnati_rovescia_parole_del_nome", F, ".filter((w) => !paroleNomi.has(w)).join", ".join"],
  ["segnati_rovescia_cibo", F, "return !CIBO_INSOLITO.test(t);", "return true;"],
  ["segnati_rovescia_gruppo_all_ora", F, "ws.length > 0 && !oraSua &&", "ws.length > 0 &&"],
  ["segnati_rovescia_persona_in_chi", F, "nominaChi: (x) => ha(x, daNome, BATTESIMO)", "nominaChi: (x) => ha(x, daNome)"],
  ["segnati_rovescia_pasto_in_chi", F, "nominaPasto(r.chi) || ciboStrano(r.chi) ||", "ciboStrano(r.chi) ||"],
  ["segnati_rovescia_dieta", F, "!nonUnPasto(x.nome) && !(x.dieta && !x.ore.size)", "!nonUnPasto(x.nome)"],
  ["segnati_rovescia_impegni_nuovi", F, "(arriv[oi]|accordatura|allestimento|", "("],
  /* ora e posto dei pasti non segnati, ovunque siano scritti */
  ["racconta_via", F, "(suoPosto || INTERVALLO.test(cosa))", "INTERVALLO.test(cosa)"], ["racconta_posto_generico", F, "|| doveUguale(r) && !(certo", "|| false && !(certo"],
  ["racconta_cibo_certo", F, " && !parlaDiCibo(r.cosa))", ")"], ["segnati_gente_nel_posto", F, 'piega(t).replace(NON_MANGIANO, " ")', "piega(t)"], ["segnati_intestazione_con_ora", F, "(!oreIn(r).length || /[\\d:.)h][\\s|]*$/.test(r))", "!oreIn(r).length"], ["segnati_famiglia_di", F, "(?!(?:di|del|della|dello|dei|e|con|a|al|alla|in|da|dal|ore|alle)\\\\b)", ""], ["segnati_ora_circa", F, "|\\s*(?:in punto|precise|circa|ca\\b|o'clock)", ""], ["segnati_h_in_fondo", F, "^(?:\\s?h(?![a-z])|\\s*(?:in", "^(?:\\s*(?:in"], ["segnati_acqua", F, '.replace(/\\b(?:acqua|bevand[ae])\\b/gi, " "))', ")"], ["segnati_ora_h30", F, "|\\s?h\\s?|\\s+e\\s+|", "|\\s+e\\s+|"],
  ["racconta_pasto_in_chi", F, '|| (nominaPasto(r.chi) || ha(r.chi, daNome, oraSua || suoPosto ? undefined : BATTESIMO)) && (oraSua || suoPosto)) return "via";', ') return "via";'],
  ["racconta_cosa", F, "(racconta(r.cosa) || oraSua && PAUSA.test(cosa))", "(oraSua && PAUSA.test(cosa))"], ["racconta_nota", F, "(ciboStrano(x) || segni.nomina(x) || segni.racconta(x)));", "(ciboStrano(x) || segni.nomina(x)));"], ["racconta_chi", F, "segni.nominaChi(r.chi) || segni.racconta(r.chi))", "segni.nominaChi(r.chi))"],
  ["racconta_dove_persona", F, "(segni.racconta(r.dove, true) || segni.doveUguale(r) ||", "(segni.racconta(r.dove) || segni.doveUguale(r) ||"],
  ["racconta_note_scaletta", F, "(nominaPasto(x) || ciboStrano(x) || segni.nomina(x) || segni.racconta(x))) || !nomi", "(nominaPasto(x) || ciboStrano(x) || segni.nomina(x))) || !nomi"], ["racconta_titolo_scaletta", F, "segni.racconta(v.titolo.replace(/^\\s*\\d{1,3}[.)]\\s/, \"\"), false, pieno(v.n) || /^\\s*\\d/.test(v.titolo)) || ", ""],
  ["racconta_brano_col_numero", F, "!pieno(v.n) && !/^\\s*\\d/.test(v.titolo) && (nominaPasto", "(nominaPasto"],
  ["racconta_logistica", F, "|| fuori.racconta(riga, true) ||", "||"], ["racconta_logistica_persona", F, "fuori.racconta(riga, true)", "fuori.racconta(riga)"], ["racconta_logistica_pasto", F, "fuori.racconta(riga, true) || nominaPasto(t));", "fuori.racconta(riga, true));"],
  ["racconta_solo_orari", F, "...piano.filter((r, k) => (eUnPasto(r.cosa)", "...piano.filter((r, k) => false && (eUnPasto(r.cosa)"], ["racconta_riga_che_si_nasconde_da_sola", F, '&& !IMPEGNO_CERTO.test(piega(String(r.cosa ?? ""))) || nomi.has', "|| nomi.has"],
  ["racconta_ore", F, " || oreIn(String(x)).flat().some((o) => forse.has(o)))", ")"], ["racconta_mezzogiorno", F, ".replace(/\\b(?:mezzogiorno|noon|midday)\\b/gi, \"ore 12\")", ""], ["racconta_posto_intero", F, "[...nomiAltrui, ...frasi]", "[...nomiAltrui]"],
  ["racconta_nome_intero", F, "[...nomiAltrui, ...frasi]", "[...frasi]"], ["racconta_dentro_il_mio", F, "|| nelPosto(t, false, libere) || altroPosto", "|| altroPosto"], ["racconta_altro_turno", F, " || ALTRO_TURNO.test(piega(t))", ""],
  ["rilettura_impegno_sparisce", F, "doveUguale(r) && !(certo && !PAUSA.test(cosa) && !parlaDiCibo(r.cosa))", "doveUguale(r)"], ["rilettura_intervallo_resta", F, "certo && !PAUSA.test(cosa) &&", "certo &&"],
  ["rilettura_dove_uguale_esce", F, "(segni.racconta(r.dove, true) || segni.doveUguale(r) ||", "(segni.racconta(r.dove, true) ||"], 
  ["rilettura_ora_con_la_virgola", F, "|[.,;'’]|", "|[.;'’]|"], ["rilettura_altra_gente", F, ' || fuoriNome(piega(t).replace(NON_MANGIANO, " "), ALTRA_GENTE, nome)', ""],
  ["rilettura_palco_racconta", F, " || !!segni && /[a-z]{2}|:/i.test(String(r[k])) && segni.racconta(r[k])", ""],
  ["racconta_segno_col_giorno", F, "return segnato(giorno, nome, (giorno === \"\" || giorno === casa) && !datate.has(casa + \"|\" + nome)) ||", "return segnatiNomi.has(nome) ||"],
  ["racconta_parole_vaghe", F, "&& !VAGHE.has(w) &&", "&&"], ["racconta_cena_dopo_concerto", F, "insolite.length || NOMINA_PASTO.test(x.nome) ?", "insolite.length ?"], ["racconta_lista_vuota", F, "d.pasti_accesi === true && !(r.pasti", "!(r.pasti"],
  ["segnati_settimana_e_numero", F, "if (casa && [...resto.matchAll(GIORNO_E_NUMERO)]", "if (false && [...resto.matchAll(GIORNO_E_NUMERO)]"],
  ["segnati_martedi_non_e_marzo", F, "MESI_EN.replace(\"|mar|\", \"|\")", "MESI_EN"],
  ["segnati_ora_e_martedi", F, "(?!\\\\.?\\\\s*\\\\d{1,2}/)", ""],
  ["segnati_pasto_che_comincia_col_giorno", F, " && !conGiorno(r.cosa) ? \"\" :", " ? \"\" :"],
  ["segnati_luogo_accanto", F, "if (segni && !mia && cosa === null &&", "if (false && cosa === null &&"],
  ["segnati_insolito_in_logistica", F, "|| fuori.nomina(riga) ||", "||"],
  ["segnati_insolito_nella_scaletta", F, "(nominaPasto(x) || ciboStrano(x) || segni.nomina(x) || segni.racconta(x))) || !nomi", "(nominaPasto(x) || ciboStrano(x) || segni.racconta(x))) || !nomi"],
  ["segnati_insolito_nel_titolo_del_brano", F, "pastoConOra(v.titolo) || suoConOra(segni, v.titolo) ||", "pastoConOra(v.titolo) ||"],
  ["segnati_insolito_nel_titolo", F, "(pastoConOrario(x) || suoConOrario(segni, x));", "pastoConOrario(x);"],
  ["segnati_insolito_nella_versione", F, "(pastoConOrario(scelta.nome) || suoConOrario(segni, scelta.nome))", "pastoConOrario(scelta.nome)"],
  ["segnati_insolito_sul_palco", F, "if (pastoConOra(r[k]) || suoConOra(segni, r[k]) ||", "if (pastoConOra(r[k]) ||"],
  ["segnati_insolito_nel_titolo_del_palco", F, "if (pastoConOrario(testa[k]) || suoConOrario(segni, testa[k]))", "if (pastoConOrario(testa[k]))"],
  ["segnati_altri_gruppi", F, "|orchestrali|coristi|", "|"],
  ["segnati_ora_pm", F, "([ap])\\.?m\\b\\.?/gi", "([ap])\\.?mai\\b\\.?/gi"],
  ["segnati_dalle_senza_fine", F, "(?:or[ae]|alle|dalle|delle|le|h|at", "(?:or[ae]|alle|le|h|at"],
  ["segnati_per_le_otto_persone", F, "!CONTA_ALTRO.test(dopo) && (", "("],
  ["segnati_spazi_lenti", F, '.replace(/\\s+/g, " ")   // prima di tutto', "// prima di tutto"],
  ["segnati_titolo_in_elenco", F, " && v.pasti_solo !== true, null", ", null"],
  /* «solo dove è segnato»: ciò che nei Pasti non è una riga segnata è segreto */
  ["regola_intervallo", F, "(suoPosto || INTERVALLO.test(cosa))", "suoPosto"],
  ["regola_pausa_coperta", F, "racconta(r.cosa) || oraSua && PAUSA.test(cosa)", "racconta(r.cosa)"],
  ["regola_ore_possibili", F, "const possibili = oreIn(x.testo, true)", "const possibili = oreIn(x.testo)"],
  ["regola_ore_incerte_coprono", F, "ore: impegno(x) ? new Set<string>() : x.ore", "ore: x.ore"],
  ["regola_ora_del_concerto", F, ".filter((o) => !(impegno(x) && o === oraConcerto))", ""],
  ["regola_due_letture", F, "[o, ...(due && o > 0 && o < 12 ? [o + 12] : [])]", "[o]"],
  ["regola_in_lettere", F, "(w) => String(IN_LETTERE.indexOf(w.toLowerCase()) + 1)", "(w) => w"],
  ["regola_fascia_inizio", F, "if (!larga) t = t.replace(/\\bdalle", "if (false) t = t.replace(/\\bdalle"],
  ["regola_quattro_cifre", F, "if (c.length === 4 && ", "if (false && "],
  ["regola_data_ambigua", F, ".filter((x) => !lontano(x))", ""],
  ["regola_civico", F, "(?:\\\\s+\\\\d{1,4}(?!\\\\d|[:.]\\\\d))?\"", "\""],
  ["regola_dove_a_un_altra_ora", F, "|| !inPasti.some((x) => x.nome === nome)) ? String", "|| true) ? String"],
  ["regola_coda_della_voce", F, "if (altro(x.corpo, x.nome)) {", "if (false) {"],
  ["regola_battesimo", F, "nomiPosto.has(w) && (nome ||", "nomiPosto.has(w) && (true ||"],
  ["regola_battesimo_mai", F, "nomiPosto.has(w) && (nome || /^(da|dal|dalla)$/.test(ws[k - 1] ?? \"\"))", "false"],
  ["regola_fascia_della_riga", F, "(t, da) => da === ora ? da : t", "(t, da) => t"],
  ["regola_giorno_fascia", F, "if (r.giorno && !(segni && !giornoMese(r.giorno)))", "if (r.giorno)"],
  ["regola_cibo_in_chi", F, "nominaPasto(r.chi) || ciboStrano(r.chi) ||", "nominaPasto(r.chi) ||"],
  ["regola_cibo_nelle_note", F, "(ciboStrano(x) || segni.nomina(x) || segni.racconta(x)));", "(segni.nomina(x) || segni.racconta(x)));"],
  ["regola_titolo_altra_ora", F, "(altraOra || vieta(titolo) ? null", "(vieta(titolo) ? null"],
  ["regola_posto_al_posto_del_nome", F, "x.resto && !UN_LOCALE.test(x.nome) &&", "x.resto &&"],
  /* settima rilettura */
  ["sett_giorno_vicino_mai", F, "const vicini = casa && settimana ?", "const vicini = false ?"],
  ["sett_giorno_di_una_nota", F, "\n  .replace(COL_GIORNO_DI_UNA_NOTA, \" \")", ""],
  ["sett_giorno_attaccato", F, "[\\\\s-]{0,3}(?:of", "\\\\s+(?:of"],
  ["sett_giorno_puntato_con_anno", F, "(?:\\.(?:20)?\\d\\d)?|(?:1[3-9]", "|(?:1[3-9]"],
  ["sett_giorno_barra_larga", F, ".replace(/(?<!\\d)(\\d{1,2})\\s\\/\\s?(0[1-9])(?!\\d|[:.]\\d)/g, \"$1/$2\")", ""],
  ["sett_giorno_d2", F, "if (/^D\\d$/.test(chi.trim())) sopra = \"?\"; else if", "if"],
  ["sett_giorno_colonne_scambiate", F, "|| !letta && !nominaPasto(t) ? t", "? t"],
  ["sett_sua_senza_ora", F, "if (!x.ore.has(String(r.ora || \"\")) || inPasti", "if (inPasti"],
  ["sett_sua_in_un_altro_posto", F, " || pieno(r.dove) && !condivide(r.dove, suoi(x.corpo, x.nome)[0])) return false;", ") return false;"],
  ["sett_sua_due_volte", F, "if (sua) return piano.filter((x) => suaVoce(x) === sua).length === 1;", "if (sua) return true;"],
  ["sett_sua_di_un_gruppo", F, "&& !altroChi(in_piu, \"\")", ""],
  ["sett_sua_con_la_nota", F, "...(sua ? [] : [r.appunto", "...([r.appunto"],
  ["sett_altrove_e_altra_ora", F, " || altroveEdOra(r, nome, ora)) return", ") return"],
  ["sett_altro_posto_nella_voce", F, "|| altroPosto(t, sue) ||", "||"],
  ["sett_altro_posto_suo", F, "&& !sue.has(radice(piega(m[2])))", ""],
  ["sett_altro_posto_vicino", F, ".some((m) => !m[1] && ", ".some((m) => "],
  ["sett_omonimo_vuoto", F, "inPasti.filter((x) => !x.sciolta && (x.ore.size ||", "inPasti.filter((x) => !x.sciolta && (true ||"],
  ["sett_omonimo_sciolto", F, "inPasti.filter((x) => !x.sciolta && (", "inPasti.filter((x) => ("],
  ["sett_locale_di_parole_comuni", F, "      || comuni.some((p) =>", "      || [].some((p: string) =>"],
  ["sett_locale_solo_dopo_da", F, "|| nome && t.trim()", "|| t.trim()"],
  ["sett_locale_del_teatro", F, "!ws.every((w) => IN_TEATRO.has(w) ||", "!ws.every((w) =>"],
  ["sett_altra_gente", F, "oraSua && !(sicura && altraGente) ||", "oraSua ||"],
  ["sett_altra_gente_tutti", F, "|| TUTTA_LA_GENTE.has(w))", "|| false)"],
  ["sett_altra_gente_sempre", F, "return g.length > 0 && !g.some(", "return !g.some("],
  ["sett_ore_di_una_nota", F, ".replace(NON_QUANDO, \" \")", ""],
  ["sett_logistica_con_un_ora", F, "oreIn(riga).length > 0 && !IMPEGNO_CERTO", "false && !IMPEGNO_CERTO"],
  ["sett_logistica_conosciuta", F, " && !DI_LOGISTICA.test(piega(riga))", ""],
  ["sett_hotel_dove_si_dorme", F, "[pubblico, ...alloggio]", "[pubblico]"],
  ["sett_brano_numerato", F, "(!brano || dopoUn(ws.slice(0, k)))", "true"],
  ["sett_brano_mai", F, "(!brano || dopoUn(ws.slice(0, k)))", "!brano"],
  ["sett_scritta_chi_mangia", F, " || !!segni && mangiaUnGruppo(r[k])", ""],
  ["sett_titolo_chi_mangia", F, "mangiaUnGruppo(titolo) || ", ""],
  ["sett_nota_si_mangia", F, "|| ciboStrano(r.appunto)) && !piega", "|| false) && !piega"],
  ["sett_nota_si_mangia_in_teatro", F, " && !piega(String(r.dove)).split(\" \").every((w) => IN_TEATRO.has(w))", ""],
  ["sett_ora_all_inglese", F, "(larga || Number(c) < 8)", "larga"],
  ["sett_ora_con_lo_spazio", F, "|\\s(?=[0-5][05](?!\\d))", ""],
  ["proposta_resto_del_testo", "proposte.ts", '!(c === "testo" && stessoResto)', '!(c === "testo" && (voluto.persone ?? voluto.fornitore) !== undefined)'],
];
const T = mkdtempSync(join(tmpdir(), "cnd-mut-")); process.on("exit", () => rmSync(T, { recursive: true, force: true }));
function albero(nome) {
  const d = join(T, nome); mkdirSync(join(d, "supabase/functions"), { recursive: true });
  cpSync(join(ROOT, "supabase/functions/_shared"), join(d, "supabase/functions/_shared"), { recursive: true, filter: (f) => !/\/fixtures(\/|$)/.test(f) });
  cpSync(join(ROOT, "test/fixtures/condivisi"), join(d, "test/fixtures/condivisi"), { recursive: true }); cpSync(join(ROOT, "deno.lock"), join(d, "deno.lock"));
  return d;
}
/* --no-check: conta che cosa FA il codice mutato, non se ha ancora i tipi giusti */
const prova = (d) => new Promise((ok) => { const c = spawn("deno", ["test", "--no-check", "--lock=deno.lock", "--frozen", "--allow-read=supabase", "supabase/functions/_shared/condivisi.test.ts", "supabase/functions/_shared/condivisi-pasti.test.ts", "supabase/functions/_shared/proposte.test.ts", "supabase/functions/_shared/condivisi-porta.test.ts", "supabase/functions/_shared/immagine-pulita.test.ts"], { cwd: d, env: { ...process.env, NO_COLOR: "1" } });
  let t = ""; c.stdout.on("data", (x) => t += x); c.stderr.on("data", (x) => t += x); c.on("close", (codice) => ok({ codice, t })); });
const base = await prova(albero("base"));
if (base.codice) { console.log("base ROSSA: le mutazioni non dicono niente\n" + base.t.slice(-600)); process.exit(1); }
let viste = 0, tot = 0; const [parte, parti] = (process.env.PARTE ?? "0/1").split("/").map(Number), coda = M.filter((m, i) => i % parti === parte).filter((m) => !solo || (solo.endsWith("*") ? m[0].startsWith(solo.slice(0, -1)) : m[0] === solo));
async function operaio() {
  for (let m; (m = coda.shift());) {
    const [nome, f, a, b] = m, d = albero(nome), p = join(d, "supabase/functions/_shared", f), s = readFileSync(p, "utf8"); tot++;
    if (s.split(a).length !== 2) { console.log(`${nome}: NON APPLICABILE (${s.split(a).length - 1} volte)`); continue; }
    writeFileSync(p, s.replace(a, () => b));
    const r = await prova(d), rotta = /SyntaxError|not a module|Module not found/.test(r.t);
    if (r.codice && !rotta) viste++; else console.log(`${nome}: ${rotta ? "NON COMPILA" : "VERDE (la mutazione NON è stata vista)"}`);
    rmSync(d, { recursive: true, force: true });
  }
}
await Promise.all([1, 2, 3, 4].map(operaio));
console.log(`mutazioni viste: ${viste} su ${tot}`);
process.exit(viste === tot ? 0 : 1);
