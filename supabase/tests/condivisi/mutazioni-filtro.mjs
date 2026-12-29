/* Mutazioni del filtro e della porta della condivisione: ognuna toglie UNA difesa dal codice della funzione e le prove Deno devono diventare ROSSE.
   Prima, le prove sul codice vero devono essere verdi. Uso: node supabase/tests/condivisi/mutazioni-filtro.mjs [nome]   (serve deno; circa un minuto) */
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { spawn } from "node:child_process";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../../.."), solo = process.argv[2];
const F = "condivisi.ts", P = "condivisi-porta.ts", S = "project-sharing.ts";
const M = [
  /* scelta della versione */
  ["versione_piu_alta", S, "(scelta && numero < scelta.numero)", "scelta"], ["versione_altra_alternativa", S, "varianteDi(v, i) !== gruppo || ", ""], ["versione_riserva", S, 'ancoraGruppo ?? "";\n  let', '"";\n  let'],
  ["versione_pari_numero", S, "numero < scelta.numero", "numero <= scelta.numero"],
  /* valori */
  ["numeri_senza_tetto", F, "&& Math.abs(x) <= tetto", ""], ["scelte_libere", F, 'typeof x === "string" && ammesse.includes(x) ? x', 'typeof x === "string" ? x'], ["colori_liberi", F, "&& /^#[0-9a-f]{6}$/i.test(x)", ""],
  ["codici_liberi", F, "if (/^g?i\\d{1,6}$/.test(s)) return s;", "return s;"], ["tipo_sconosciuto", F, "Object.hasOwn(TIPI, it.type) ? it.type : null", "true ? it.type : null"],
  ["microfono_libero", F, "/^[A-Za-z]{1,2}-?\\d{2,4}[A-Za-z]{0,3}$/.test(it.mic) && ", ""], ["microfono_targa", F, " && !riservatoQui(it.mic)", ""],
  /* etichette e nomi */
  ["etichetta_sempre", F, "if (riconosciuta(t, tipo)) return t;", "return t;"], ["etichetta_senza_filtro", F, "nomi && t.length <= 200 && !riservatoQui(senzaCognomi(x))", "nomi"], ["etichetta_di_altra_famiglia", F, '&& !(TIPI[tipo]?.cat === "Persone e voci" && b === "viola")', ""],
  ["molti_numeri", F, "return n > 3 ? null : p.join", "return p.join"], ["numeri_lunghi", F, "/^(\\d{1,2}|i{1,3}|iv|v|vi)$/", "/^(\\d+|i{1,3}|iv|v|vi)$/"], ["sigla_libera", F, "if (a === it.abbr) o.abbr = a;", "o.abbr = it.abbr;"],
  ["persona_senza_nomi", F, "nomi ? pulito(x, max, { persona: true }) ?? undefined : undefined", "pulito(x, max, { persona: true }) ?? undefined"], ["persona_senza_filtro", F, "nomi ? pulito(x, max, { persona: true }) ?? undefined : undefined", "nomi ? String(x ?? \"\") || undefined : undefined"],
  ["casella_di_testo", F, 'if (eTesto(it) && (!nomi || typeof it.label !== "string" || riservatoQui(it.label))) return null;', ""], ["casella_senza_filtro", F, ' || riservatoQui(it.label))) return null;', ")) return null;"],
  ["scritta_nelle_forme", F, 'const s = nomi && typeof f.s === "string"', 'const s = typeof f.s === "string"'], ["zona_libera", F, "(nomi || (SOLO_LATINE.test(l) && RUOLI.has(base(l) ?? \"-\")))", "true"], ["zona_alfabeti", F, "SOLO_LATINE.test(l) && ", ""], ["zona_senza_filtro", F, "l && !riservatoQui(l) &&", "l &&"], ["etichette_non_forzate", F, ': "strumento";\n  if (eRec(stato.stage))', ': String(stato.etichette);\n  if (eRec(stato.stage))'],
  ["elemento_intero", F, "const o: Rec = { type: tipo };", "const o: Rec = { ...it, type: tipo };"], ["stato_intero", F, "const o: Rec = {}, codice = rinomina();", "const o: Rec = { ...stato }, codice = rinomina();"], ["venue_intera", F, "const v: Rec = { enabled: true", "const v: Rec = { ...stato.venue, enabled: true"],
  ["pezzi_interi", F, "const p: Rec = {};\n    for (const k of VALORI.parti)", "const p: Rec = { ...it.parts };\n    for (const k of VALORI.parti)"], ["blocchi_interi", F, 'const r: Rec = {}; for (const k of ["x", "y", "w", "d", "h"])', 'const r: Rec = { ...b }; for (const k of ["x", "y", "w", "d", "h"])'], ["cust_intero", F, "o.cust = { nome:", "o.cust = { ...it.cust, nome:"],
  /* planimetria */
  ["planimetria_spenta", F, "if (!eRec(scelta.stato.venue) || scelta.stato.venue.enabled === false) return null;", 'if (!eRec(scelta.stato.venue)) scelta.stato.venue = {};'], ["planimetria_di_altri", F, "projectVenueForPublicShare(p, documento, scelta.id)", "projectVenueForPublicShare(p, documento)"],
  ["planimetria_vecchia", F, "&& documento.variants.length === 1", ""], ["planimetria_qualunque", F, "png|jpe?g|webp|gif);base64,", "png|jpe?g|webp|gif|svg\\+xml);base64,"], ["planimetria_intera", F, "const o: Rec = { _dataUrl: img._dataUrl };", "const o: Rec = { ...img };"],
  /* scheda */
  ["ora_col_testo", F, 'if (pieno(r.quando)) conto.n++; }', 'if (pieno(r.quando)) { conto.n++; o.ora = r.quando; } }'], ["cosa_grezza", F, "if (cosa !== null) o.cosa = cosa;", "if (r.cosa) o.cosa = r.cosa;"], ["riga_che_sparisce", F, "{ prudente: true }) as Rec[])", "{ prudente: true }) as Rec[]).filter((r) => pulito(r.cosa, 300) !== null)"],
  ["chi_senza_nomi", F, 'if (nomi) metti(o, "chi", cella(r.chi', 'metti(o, "chi", cella(r.chi'], ["scaletta_chi", F, 'if (nomi) metti(o, "chi", cella(v.chi', 'metti(o, "chi", cella(v.chi'], ["scaletta_colonna", F, "?? null); return;", '?? "nota"); return;'], ["scaletta_titolo", F, "if (t !== null) o.titolo = t;", "if (v.titolo) o.titolo = v.titolo;"],
  ["cella_grezza", F, "const t = pulito(x, max);\n  if (t !== null &&", "const t = String(x);\n  if (t !== null &&"], ["cella_da_sola", F, '!insieme || !riservatoQui(insieme + ": " + t)', "true"], ["conteggio", F, "conto.n++;\n  return undefined;", "return undefined;"],
  ["voci_blocco", F, "if (!ok && (!blocco ||", "if (false && (!blocco ||"], ["voci_sotto_titolo", F, "if (ok && !blocco && !persona)", "if (ok && !persona)"], ["voce_col_nome", F, "nascosta: true }; if (nota) o.etichetta = et;", "nascosta: true }; o.etichetta = et;"],
  ["voci_nomi", F, "const persona = !nomi && (", "const persona = false && ("], ["voci_elenco_di_nomi", F, "|| elenco.si && !eLuogo(et, elenco.n)", ""], ["voci_hotel", F, "(n === 1 && /^(hotel", "(/^(hotel"], ["voci_gruppo_senza_nomi", F, "!!corpo && (soloGruppo(et) || ", "!!corpo && (false || "],
  ["voci_livello", F, "livello <= blocco.livello && (!blocco.titolo", "(!blocco.titolo"], ["voci_titolo_riapre", F, "(!blocco.titolo || ", "(true || "], ["voci_subito_sotto", F, "blocco.righe > 0 && (blocco.dentro", "(blocco.dentro"], ["voci_senza_vuota", F, "blocco.dentro || vuota && !punto", "true"], ["voci_punto_dopo_vuota", F, "vuota && !punto", "vuota"],
  ["voci_gruppo_riapre", F, "!ok || !nota || soloGruppo(et) ? false", "!ok || !nota ? false"], ["voci_rango", F, "!blocco.rango || rango <= blocco.rango", "true"], ["voci_sotto_cancelletto", F, "blocco.rango > 0 ? false", "false ? false"], ["voci_ignota_riapre", F, "!ok || !nota ||", "!ok ||"],
  ["voci_argomento", F, "const ok = !argomento && ", "const ok = "], ["riga_sciolta", F, "!!celle || !PAROLE_VOCE", "!!celle || false && !PAROLE_VOCE"], ["riga_sciolta_maiuscola", F, "|| /\\s[\"'«(]?[A-ZÀ-Ý]/.test(t))", ")"], ["accanto_alle_chiavi", F, "if (cosa === null && ARGOMENTO.test(intera))", "if (false)"],
  ["file_non_crescenti", F, "+v > +n[i - 1]", "true"], ["date_codice", F, "if (CODICE.test(x)) return x;", ""], ["date_anno_ovunque", F, "if (titolo) t = t.replace", "t = t.replace"], ["file_oltre_31", F, "(cose || +v <= 31) && ", ""], ["file_con_zero", F, 'v[0] !== "0" && ', ""],
  ["blocco_nuovo", F, "(!blocco || apre && ", "(!blocco || false && "], ["blocco_rango_basso", F, "rango > 0 && rango <= blocco.rango)))", "rango > 0)))"], ["blocco_titolo_sciolto", F, " || !blocco.titolo || blocco.dentro) && livello", ") && livello"], ["blocco_dopo_elenco", F, "!blocco.titolo || blocco.dentro) && livello", "!blocco.titolo) && livello"], ["attesa_argomento", F, "!argomento && !ARGOMENTO.test(t) &&", "!argomento &&"], ["locale_due_nomi", F, "(?!.* e )", ""], ["date_vere", F, "(?:0?[1-9]|1[0-2])[ ./", "\\\\d{1,2}[ ./"], ["mese_anno_antico", F, "(?:19|20)\\\\d\\\\d\" + dopo", "\" + anno + dopo"], ["blocco_rimando", F, "argomento && RIMANDO.test(corpo)", "false"], ["attesa_chiude", F, "apre = !attesa && ", "apre = "], ["voci_locale", F, " && !LOCALE.test(corpo)", ""],
  ["file_attaccate", F, "t.replace(/(?<!\\d[^\\p{L}\\d]{0,3})(", "t.replace(/("],
  ["voci_etichetta_libera", F, "const nota = !!et && voceNota(et)", "const nota = !!et"],
  ["cosa_letta_filtrata", F, 'const intera = String(r.cosa ?? "");', 'const intera = cosa ?? "";'], ["tabella_ignota", F, "const sicura = tabellaNota(testo);", "const sicura = true;"], ["riga_aperta", F, "if (!c || c.length !== 5 && !SEPARATORE(c)) return false;", "if (!c) return true; if (c.length !== 5 && !SEPARATORE(c)) return false;"],
  ["note_scaletta", F, "if (conNote) metti(o, \"nota\", cella(v.nota", "if (true) metti(o, \"nota\", cella(v.nota"], ["celle_orari", F, "!c || c.length !== 5 && !SEPARATORE(c)", "!c"], ["celle_scaletta", F, "if (c && c.length !== col.length) {", "if (false) {"], ["note_senza_via", F, "d.scaletta_note === true", "true"], ["note_sempre_scaletta", F, 'parti.has("note") && d.scaletta_note', "d.scaletta_note"], ["note_sempre_orari", F, 'nomi, chiedi, c, parti.has("note"))', "nomi, chiedi, c, true)"], ["note_orari_ignorate", F, 'if (conNote) metti(o, "nota", cella(r.appunto', 'if (true) metti(o, "nota", cella(r.appunto'],
  ["alfabeti", F, "if (!SOLO_LATINE.test(etichetta) || riservatoQui(etichetta)) return false;", "if (riservatoQui(etichetta)) return false;"], ["cifre_straniere", F, "if (/(?![0-9])\\p{Nd}/u.test(u)) return true;", ""], ["cifre_separate", F, "/\\d([^\\p{L}\\d×]{0,3}\\d){6,}/u.test(cifre) ||", ""],
  ["cifre_senza_date", F, "cifre = t.replace(", "cifre = t || t.replace("], ["posta_a_parole", F, "/\\S\\s+(at|chiocciola)\\s+\\S+\\.[a-z]{2,}/i.test(t) || ", ""], ["targhe_vecchie", F, " || /\\b[A-Z]{2}\\s?\\d{5,6}\\b/.test(t)) return true;", ") return true;"],
  ["a_capo", F, 'fogliNorm(u).replace(/\\s+/g, " ");\n  if (fogliRiservato', "fogliNorm(u);\n  if (fogliRiservato"], ["salute", F, "(!titolo && SALUTE.test(t))", "false"], ["forma_compatta", F, 'senzaDate(String(x ?? "").normalize("NFKC"), titolo)', 'senzaDate(String(x ?? ""), titolo)'],
  ["titolo_versione", F, "o.titolo = (nomi && pulito(stato.titolo, 120, { titolo: true }))", "o.titolo = pulito(stato.titolo, 120, { titolo: true })"], ["nome_versione", F, "return t !== null && (nomi ||", "return t !== null && (true ||"], ["soldi_nel_titolo", F, "|| riservatoQui(opz?.persona ? senzaCognomi(t) : t, opz?.titolo === true)", ""],
  /* risposta */
  ["nomi_sempre", F, 'nomi = parti.has("nomi")', "nomi = true"], ["parte_spenta", F, "if (!parti.has(p)) return;", ""], ["palco_spento", F, 'if (parti.has("palco")) {', "{"], ["nascoste_a_tutti", F, "if (conNascoste) r", "r"], ["titolo_grezzo", F, 'pulito(d.titolo, 120, { titolo: true }) ?? "Concerto"', "String(d.titolo)"],
  ["data_discorde", F, "if (ev.data_da_chiarire === true)", "if (false)"], ["ora_discorde", F, "if (ev.ora_da_chiarire === true)", "if (false)"], ["luogo_grezzo", F, "pulito(ev.luogo, 120) ?? undefined", "ev.luogo"], ["segno_nudo", F, "return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, \"0\")).join(\"\");", "return delDatabase;"],
  /* porta */
  ["senza_token", P, 'if (!jwt) return json({ error: "non_autenticato" }, 401);', ""], ["oauth", P, "if (oauth) return oauth;", ""], ["utente_nullo", P, 'if (!uid || !UUID.test(uid)) return json({ error: "non_autenticato" }, 401);', "if (!uid) return nonTrovato();"], ["utente_dalla_richiesta", P, "const args = { p_uid: uid,", "const args = { p_uid: q.p_uid ?? uid,"],
  ["contatore_che_lascia_passare", P, "return riprova(); }\n  return data > max", "return null; }\n  return data > max"], ["senza_limite", P, 'return data > max ? json({ error: "troppe_richieste" }, 429) : null;', "return null;"], ["limite_aggirabile", P, 'const no = await conta(deps, "cnd:", uid, LETTURE_ORA); if (no) return no;   //', "//"], ["contatore_comune", P, "encode(prefisso + uid)", "encode(prefisso)"],
  ["errore_come_404", P, "dati: \" + d.error.message); return riprova(); }", 'dati: " + d.error.message); return nonTrovato(); }'], ["segno_senza_appartenenza", P, 'if (typeof s.data !== "string") return nonTrovato();', ""], ["dati_negati", P, "if (!dati || dati.ok !== true || typeof dati.segno !== \"string\") return nonTrovato();", "if (!dati) return nonTrovato();"],
  ["prova_come_a_tutti", P, "come !== null));", "true));"], ["messaggio_nel_registro", P, "e instanceof Error ? e.name :", "e instanceof Error ? e.message :"], ["si_conserva", P, "private, no-store, max-age=0", "public, max-age=60"], ["404_diverso", P, "|| (come !== null && !UUID.test(come))) return nonTrovato();", '|| (come !== null && !UUID.test(come))) return json({ error: "dati_non_validi" }, 404);'],
];
const T = mkdtempSync(join(tmpdir(), "cnd-mut-")); process.on("exit", () => rmSync(T, { recursive: true, force: true }));
function albero(nome) {
  const d = join(T, nome); mkdirSync(join(d, "supabase/functions"), { recursive: true });
  cpSync(join(ROOT, "supabase/functions/_shared"), join(d, "supabase/functions/_shared"), { recursive: true, filter: (f) => !/\/fixtures(\/|$)/.test(f) });
  cpSync(join(ROOT, "test/fixtures/condivisi"), join(d, "test/fixtures/condivisi"), { recursive: true }); cpSync(join(ROOT, "deno.lock"), join(d, "deno.lock"));
  return d;
}
/* --no-check: conta che cosa FA il codice mutato, non se ha ancora i tipi giusti */
const prova = (d) => new Promise((ok) => { const c = spawn("deno", ["test", "--no-check", "--lock=deno.lock", "--frozen", "--allow-read=supabase", "supabase/functions/_shared/condivisi.test.ts", "supabase/functions/_shared/condivisi-porta.test.ts"], { cwd: d, env: { ...process.env, NO_COLOR: "1" } });
  let t = ""; c.stdout.on("data", (x) => t += x); c.stderr.on("data", (x) => t += x); c.on("close", (codice) => ok({ codice, t })); });
const base = await prova(albero("base"));
if (base.codice) { console.log("base ROSSA: le mutazioni non dicono niente\n" + base.t.slice(-600)); process.exit(1); }
let viste = 0, tot = 0; const coda = M.filter((m) => !solo || m[0] === solo);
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
