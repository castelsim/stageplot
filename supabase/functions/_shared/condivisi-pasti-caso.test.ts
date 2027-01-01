// deno test --allow-read=supabase supabase/functions/_shared/condivisi-pasti-caso.test.ts
// Prova casuale di «Solo dove è segnato». L'oracolo non usa niente del filtro: chi genera il concerto SA quale pasto è nascosto, a che ora, dove e per chi, e mette una spia (parole inventate) dove serve.
// Tre promesse: 1) di un pasto nascosto non esce né l'ora, né il posto, né il nome; 2) il pasto segnato si legge sempre; 3) una convocazione certa non sparisce.
import { assertEquals } from "jsr:@std/assert@1";
import { CONDIVISO } from "./app-esempi.ts";
import { rispostaCollaboratore } from "./condivisi.ts";

type Rec = Record<string, unknown>;
const TUTTE = ["palco", "orari", "scaletta", "nomi", "note", "pasti", "logistica"];
const lista = (x: unknown) => (x ?? []) as Rec[];
const due = (n: number) => String(n).padStart(2, "0");
const LETTERE = "zero una due tre quattro cinque sei sette otto nove dieci undici dodici tredici quattordici quindici sedici diciassette diciotto diciannove venti ventuno ventidue ventitré".split(" ");
/** Dove si mangia il giorno dopo. */
const DOMANI = "Ortigozza";
/** Dove la voce segnata manda qualcun altro. */
const ALTROVE = "Tarvigna";
const INNOCENTI = ["Hotel: Albergo Gamma, via Mazzini 2", "Corrente: 32 A trifase, quadro a destra del palco", "ZTL: permessi chiesti al Comune", "Camerini: primo piano, chiavi in portineria", "Montacarichi: 200 x 300 cm", "Furgone: entra dal cancello grande", "Accesso: citofonare al custode, ingresso artisti", "Transenne: le mette il service"];
/** I modi di scrivere un'ora: quelli che in una frase si riconoscono da soli, e quelli che solo nei Pasti sono di certo un'ora. */
export const chiare = (o: number, m: number): string[] => [`${o}:${due(m)}`, `${due(o)}:${due(m)}`, `${o}.${due(m)}`, `ore ${o}:${due(m)}`, `ore ${o}.${due(m)}`, `h ${o}:${due(m)}`, `h${o}:${due(m)}`, `${o}h${due(m)}`, `${o}'${due(m)}`, `alle ${o},${due(m)}`, `${o}: ${due(m)}`, `dalle ${o}:${due(m)}`, `alle ${o} e ${due(m || 30)}`].slice(0, m ? 13 : 12)
  .concat(m === 0 ? [`alle ${o}`, `ore ${o}`, `h${o}`, `h. ${o}`, `le ${o}`, `verso le ${o}`, `${o} in punto`, `tra le ${o} e le ${o + 1}`, `${o}/${o + 1}`, `dalle ${o} alle ${o + 2}`, `ore${o}`, `(${o})`, `~${o}`, `alle ${LETTERE[o]}`, `ore ${LETTERE[o]}`, `${o > 12 ? o - 12 : o} ${o > 11 ? "pm" : "am"}`, o === 12 ? "a mezzogiorno" : `alle ${o}:00`, o > 12 ? `alle ${o - 12}` : `alle ${o}`] : m === 30 ? [`alle ${o} e mezza`, o > 12 ? `${o === 13 ? "all'una" : "alle " + LETTERE[o - 12]} e mezza` : `alle ${o} e mezzo`, o === 12 ? "a mezzogiorno e mezzo" : `${o}:30`, `${o}:30/${o + 1}:30`, `${o}:30-${o + 1}:30`] : m === 15 ? [`alle ${o} e un quarto`] : []);
export const neiPasti = (o: number, m: number): string[] => chiare(o, m).concat(m === 0 ? [String(o), `${o}-${o + 1}`, `${o}-${o + 1}:30`, `${o} circa`, `${o} o ${o}:30`, `${due(o)}00`, `${o}+`, `${o} / ${o}:30`, LETTERE[o] === "una" ? "l'una" : `le ${LETTERE[o]}`] : [`${o},${due(m)}`, `${due(o)}${due(m)}`, `${o};${due(m)}`]);

export type Caso = { dati: Rec; spie: RegExp[]; ora: string; cena: { voce: string; ora: string; dove: string; letta: boolean }; certe: { ora: string; cosa: string; chi: string; dove: string; nota: string }[]; dice: string };
export function generatore(seme: number) {
  const caso = () => { seme = (seme + 0x6D2B79F5) | 0; let t = Math.imul(seme ^ (seme >>> 15), 1 | seme); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const uno = <T>(a: T[]) => a[Math.floor(caso() * a.length)], forse = (p: number) => caso() < p, mescola = <T>(a: T[]) => a.map((x) => [caso(), x] as [number, T]).sort((x, y) => x[0] - y[0]).map((x) => x[1]);
  return (): Caso => {
    const [o, m] = uno([[12, 0], [12, 30], [13, 0], [13, 0], [13, 15], [13, 30], [14, 0], [19, 30], [20, 0], [22, 30]]), ora = `${due(o)}:${due(m)}`;
    const spia = uno(["Zefira", "Quadrifo", "Moltrasca", "Brunozzo", "Zefira", "Quadrifo", "Il Giardino"]), posto = spia === "Il Giardino" ? uno(["Ristorante Il Giardino", "Il Giardino", "Enoteca Il Giardino", "Bar Il Giardino, via Alta 7"]) : uno([`Bar ${spia}`, `Osteria ${spia}`, spia, `da ${spia}`, `Trattoria ${spia} 2`, `bar ${spia.toLowerCase()}`, `Hotel ${spia}, via Alta 7`, `mensa ${spia}`, `al ${spia}`, `sala ${spia}`, `Ristorante "${spia}"`, `bar di ${spia}`, `Agriturismo ${spia.toUpperCase()}`]);
    const nome = uno(["Pranzo", "Pranzo", "Aperipizza", "Show cooking", "Convivio", "Tavolata", "Lunch", "Si mangia", "Pizzata", "Ristoro", "Aperitivo", "Spuntino", "Grigliata", "Buffet", "Rinfresco", "Catering", "Merenda"]), gr = uno(["orchestra", "coro", "sponsor", "solisti", "tecnici", "autisti", ""]), titolo = (nome + " " + gr).trim(), insolito = ["Ristoro", "Grigliata", "Aperipizza", "Show cooking", "Convivio", "Tavolata", "Pizzata"].includes(nome);
    const s = uno(neiPasti(o, m)), pax = forse(.3) ? `, ${uno(["8 persone", "25 pax", "12-14 persone"])}` : "";
    /* il pasto nascosto, scritto in tanti modi */
    const nascosto = uno([`${titolo}: ${s}${pax}, ${posto}`, `${titolo}: ${posto}, ${s}${pax}`, `${s} ${titolo}, ${posto}`, `${s} - ${titolo}: ${posto}`, `${s}: ${titolo}, ${posto}`, `1) ${titolo}: ${s}, ${posto}`, `- ${titolo}: ${s}, ${posto}`, `**${titolo}**: ${s}, ${posto}`,
      `| ${s} | ${titolo} | ${posto} |`, `| ${titolo} | ${s} | ${posto} |`, `| Ora | Pasto | Dove |\n|---|---|---|\n| ${s} | ${titolo} | ${posto} |`, `## ${titolo}\n${s}, ${posto}`, `${titolo}:\n- ${s}\n- ${posto}`, `${titolo}: ${s}\nDove: ${posto}`, `Dove: ${posto}\n${titolo}: ${s}`, `${titolo}\nOra: ${s}\nDove: ${posto}`,
      `${titolo}: ${s}\nNota: ${posto}`, `Info: ${titolo} ${s} ${posto}`, `${titolo} ${s} ${posto}`, `${titolo} (${s}): ${posto}`, `${posto}: ${titolo}, ${s}`, `${titolo.toUpperCase()}: ${s} - ${posto}`, `${titolo}: ${s} → ${posto}`,
      `${titolo}, ${s}, ${posto}`, `${titolo} alle ${o}${m ? ":" + due(m) : ""} da ${posto}`, `Per ${gr || "tutti"}: ${nome.toLowerCase()} ${s}, ${posto}`, `${gr || "Band"}: ${s}, ${posto}`, `${gr || "Band"} ${s} ${posto}`, `${s} ${gr || "band"}, ${posto}`, `${titolo}: ${s}, ${posto}, 15 menù, via Roma 21`, `${titolo}: ${s}, ${posto} (12 vegetariani, conferma entro il 10/01)`,
      `${titolo}: ${posto}\nOre ${o}:${due(m)}`, `${titolo} turno 1: ${s}, ${posto}`, `${titolo} 2: ${s}, ${posto}`, `${titolo}:${o}:${due(m)}, ${posto}`, `${titolo} 16/01: ${s}, ${posto}`, `sab 16/01 ${titolo}: ${s}, ${posto}`, `${titolo} | ${s} | ${posto}`, `${titolo};${s};${posto}`, `${titolo}\t${s}\t${posto}`, `${titolo}: ${s}\n${posto}`, `${titolo}: vedi sotto\n${s} ${posto}`]);
    /* il pasto segnato: a un'altra ora, in un altro posto o nello stesso locale */
    const [co, cd] = uno([["18:30", "Osteria Lanterna"], ["18:45", "Osteria Lanterna, via Roma 3"], ["17:45", "camerini"], ["18:30", "Osteria Lanterna, via Roma 3, Borgofinto"], ["18:30", `Osteria ${spia}`]]), stesso = cd.includes(spia);
    /* la voce segnata che manda qualcuno altrove */
    const altrove = forse(.2) ? uno([", Ugo al Bar #", ", regista: #", " o #", ", i truccatori da #", ", se pieno #", "/#", "; prima tutti da #", " (# per chi resta)", ", poi Bar #", ", in alternativa #", ", la produzione al #"]).replace("#", ALTROVE) : "";
    const voce = `Cena: ${co}${forse(.4) ? uno([", 8 persone", ", menu fisso"]) : ""}, ${cd}${altrove}`;
    const altreVoci = mescola(["Allergie: Ugo celiaco", "Nota: il catering consegna dal retro, 25 pax, chiedere conferma al teatro", "Acqua: 48 bottigliette in camerino", "Diete: 3 vegani, 1 senza lattosio", "Camerini: acqua e frutta", "Nota: portare il buono", "Camerini: 15:00/20:00 aperti", "Ada: vegetariana", "Concerto: 21:00"]).slice(0, Math.floor(caso() * 3));
    let pasti = mescola([voce, nascosto]).concat(altreVoci).join("\n");
    /* due giorni: le intestazioni, in coda un pasto del giorno dopo */
    if (forse(.25)) pasti = uno(["Sabato 16/01\n", "16 gennaio:\n", ""]) + pasti + "\n" + uno(["Domenica 17/01", "17/01", "Domenica:", "## Pasti di domenica", "17 gennaio"]) + "\n" + uno(["Colazione: 9:00", "Cena: 20:15", "Pranzo band: 12:10"]) + `, pensione ${DOMANI}`;
    /* gli orari: la riga della cena, convocazioni certe, e righe che raccontano il pasto nascosto */
    const q = uno(chiare(o, m)), frase = uno([`${titolo.toLowerCase()} da ${spia}`, `${spia.toLowerCase()} ${q}`, `break ${q}`, `i ${gr || "tecnici"} sono da ${spia}`, `ci si vede ${q}`, `poi tutti ${posto}`, `pausa ${q}`, `${q} tutti fuori`, `si torna da ${spia}`, `${q}`, `pullman ${q}, ${posto}`, `${titolo.toLowerCase()} ${q}`]);
    const gente = gr ? gr[0].toUpperCase() + gr.slice(1) : "Band";   // chi mangia a quell'ora: se la riga è di altri, resta la sua ora
    const racconta = mescola([["12:45", "Partenza", uno(["Orchestra", ""]), posto, ""], ["15:00", "Prove", "Band", "Palco", frase], [ora, uno([gente, "Pausa", "Intervallo", titolo, "Tutti"]), uno(["", gente]), uno([posto, "", "Camerini"]), ""], ["12:40", "Navetta", "", `dal teatro a ${spia}`, ""], [ora, titolo, "", posto, ""], ["23:00", `Rientro da ${spia}`, "", "", ""], [ora, uno(["Ritrovo", "Trasferimento", "Foto"]), uno(["Orchestra", "Tutti"]), posto, ""], ...(altrove ? [["18:10", "Navetta", "", ALTROVE, ""]] : []), ["12:35", `${titolo}: si parte`, "", "", ""], ["12:20", "Trasferimento", titolo, posto, ""], ["15:30", "Riunione", "", "Atrio", `dopo ${titolo.toLowerCase()}`]]).slice(0, 1 + Math.floor(caso() * 3));
    const certe = mescola([["10:00", "Scarico", "Tecnici", "Retro", "portare i leggii"], ["11:00", "Montaggio", "", "Palco", ""], ["16:00", "Soundcheck", "Ugo", "Palco", "camicia nera"], ["17:00", "Prova generale", "Orchestra", "Palco", ""], ["15:00", "Coro a leggio", "Coro", "Sala grande", "luci basse"], ["16:30", "Accordatura", "Ada", "Palco", "2 pianoforti"], ["20:30", "Apertura porte", "", "Atrio", ""], ["15:10", "Line check", "Band", "Palco", "arrivare 15 minuti prima"], ["17:30", "Foto di gruppo", "Tutti", "Scalinata", "camicia bianca, scarpe nere"], ["22:45", "Smontaggio", "Tecnici", "Palco", "2 furgoni"], ["16:10", "Trucco", "Solisti", "Camerino 2", "entrata dal lato sinistro"]]).slice(0, 5).filter((r) => r[0] !== ora).concat([["21:00", "Concerto", "", "Teatro", ""]]);
    const ordine = forse(.15) ? mescola([0, 1, 2, 3, 4]) : [0, 1, 2, 3, 4], tab = (c: string[]) => "| " + ordine.map((k) => c[k]).join(" | ") + " |", dritto = ordine.every((k, j) => k === j);
    const dopo = forse(.25) ? [uno([["domenica 10:10", "Smontaggio", "", "Palco", ""], ["17/01 10:10", "Carico", "", "Retro", ""], ["17-gen 10:10", "Viaggio", "", "", ""]]), ["20:15", "Cena", "", "pensione " + DOMANI, ""]] : [];
    const conv = [...[tab(["Ora", "Cosa", "Chi", "Dove", "Nota"]), "|---|---|---|---|---|", ...[...racconta, ...certe, [co, "Cena", "", cd, ""]].sort((a, b) => a[0] < b[0] ? -1 : 1), ...dopo].map((r, k) => k < 2 ? r as string : tab(r as string[]))].join("\n");
    const logistica = ["Scarico: dal retro", "Parcheggio: piazzale, 4 posti", ...mescola(INNOCENTI).slice(0, 2), ...mescola([`Navetta: ${q} per ${posto}`, `Parcheggio auto: davanti a ${spia}`, `Accesso: ${q} dal cancello`, `${titolo}: ${q} ${posto}`, `${posto}: chiuso il lunedì`]).slice(0, Math.floor(caso() * 3))].join("\n");
    const scaletta = "| N° | Titolo | Chi canta | Note |\n|---|---|---|---|\n" + mescola([`| 1 | Neve sui tetti |  | ${forse(.5) ? frase : "luce blu"} |`, `|  | ${titolo} ${q} |  |  |`, `| 2 | ${forse(.3) ? "Poi da " + spia : "Ultima corsa"} |  |  |`]).join("\n");
    const d = CONDIVISO(TUTTE, { convocazioni: conv, pasti, logistica, scaletta }) as Rec, doc = structuredClone(d.documento) as { variants: { state: Rec }[] };
    const scritte = ["Regia", "DI 13", ...mescola([`${q} ${posto}`, `Orchestra da ${spia}`, `${titolo} ${q}`]).slice(0, 2)];
    for (const v of doc.variants) v.state.zones = scritte.map((label) => ({ label }));
    /* le spie: il posto; il nome del pasto; l'ora in ogni modo chiaro, mai dentro un altro numero */
    const fuga = (t: string) => new RegExp("(?<![\\dA-Za-zà-ù:.])" + t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "(?![\\dA-Za-zà-ù]|[:.]\\d)", "i"), oreSpia = chiare(o, m).filter((x) => x !== "alle " + (o - 12)).concat(ora);
    return { dati: { ...d, documento: doc, pasti_solo: true, pasti_segnati: [{ nome: "Cena" }] }, ora, spie: [new RegExp(spia, "i"), new RegExp(DOMANI, "i"), new RegExp(ALTROVE, "i"), ...(insolito ? [new RegExp(nome, "i")] : nome === "Pranzo" ? [/pranzo/i] : []), ...oreSpia.map(fuga)], cena: { voce, ora: co, dove: cd, letta: !altrove },
      certe: dritto ? certe.map(([ora, cosa, chi, dove, nota]) => ({ ora, cosa, chi, dove, nota })) : [], dice: [pasti, conv, logistica, scaletta, scritte.join(" / "), stesso ? "(stesso locale)" : ""].join("\n") };
  };
}
/** Che cosa non va in una risposta: le fughe, la cena persa, le convocazioni sparite; e quante cose innocenti si coprono. `tutti`: la risposta a chi vede tutti i pasti; ciò che è coperto anche lì non c'entra. */
export function guarda(c: Caso, r: Rec, tutti: Rec) {
  const fughe: string[] = [], palco = lista(((r.palco as Rec)?.stato as Rec)?.zones).map((z) => String(z.label ?? "")), orari = lista(r.orari), pasti = lista(r.pasti);
  const mia = (x: Rec) => x.cosa === "Cena" && x.ora === c.cena.ora, testi: [string, string][] = [["palco", palco.join(" / ")], ["scaletta", JSON.stringify(r.scaletta)], ["logistica", JSON.stringify(r.logistica)], ["pasti", JSON.stringify(pasti.filter((v) => c.cena.letta ? v.etichetta !== "Cena" : true).map((v) => v.etichetta === "Cena" ? (String(v.testo).includes(ALTROVE) ? ALTROVE : "") : v))], ["evento", JSON.stringify(r.evento)],
    ["orari", JSON.stringify(orari.filter((x) => !mia(x)).map((x) => c.certe.some((k) => k.ora === x.ora) ? { ...x, ora: "" } : x))]];
  for (const [dove, t] of testi) for (const s of c.spie) if (s.test(t)) fughe.push(dove + ": " + s + " in " + t);
  const ce = (x: Rec) => lista(x.pasti).some((v) => "Cena: " + v.testo === c.cena.voce), letta = !c.cena.letta || ce(r) || !ce(tutti), riga = orari.find(mia), persa = [...(letta ? [] : ["voce"]), ...(c.certe.length && riga?.dove !== c.cena.dove ? ["riga " + JSON.stringify(riga)] : [])];
  const sparite = c.certe.filter((k) => !orari.some((x) => x.ora === k.ora && x.cosa === k.cosa)).map((k) => k.ora + " " + k.cosa);
  const celle = c.certe.flatMap((k) => { const trova = (o: Rec[]) => o.find((y) => y.ora === k.ora && y.cosa === k.cosa) ?? {}, x = trova(orari), y = trova(lista(tutti.orari)); return (["chi", "dove", "nota"] as const).filter((q) => k[q] && y[q]).map((q) => (x as Rec)[q] === k[q] ? "" : k[q]); });
  const voci = ["dal retro", "piazzale, 4 posti", ...lista(tutti.logistica).filter((v) => INNOCENTI.includes(v.etichetta + ": " + v.testo)).map((v) => String(v.testo))].map((t) => lista(r.logistica).some((v) => v.testo === t) ? "" : t), scritte = ["Regia", "DI 13"].map((t) => palco.includes(t) ? "" : t);
  return { fughe, persa, sparite, innocenti: celle.length + voci.length + scritte.length, coperte: [...celle, ...voci, ...scritte].filter(Boolean) };
}

Deno.test("prova casuale con oracolo: niente del pasto nascosto, sempre il pasto segnato, nessuna convocazione certa sparita", () => {
  const fai = generatore(20270101), male: string[] = [];
  for (let i = 0; i < 4000; i++) { const c = fai(), g = guarda(c, rispostaCollaboratore(c.dati, "s") as Rec, rispostaCollaboratore({ ...c.dati, pasti_solo: false }, "s") as Rec); if (g.fughe.length + g.persa.length + g.sparite.length) male.push([...g.fughe, ...g.persa.map((x) => "PERSA " + x), ...g.sparite.map((x) => "SPARITA " + x), c.dice].join("\n")); }
  assertEquals(male.length, 0, male.slice(0, 3).join("\n\n"));
});
