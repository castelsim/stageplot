import { assert, assertEquals, assertStringIncludes } from "jsr:@std/assert@1";
import PRE from "./fixtures/mcp-tools-list-pre-q4.json" with { type: "json" };
import PRE_ACCESI from "./fixtures/mcp-tools-list-pre-q4-accesi.json" with { type: "json" };
import { ingressoSoloAggiunte, nomiOggi, oggi, uscitaSoloAggiunte, USCITA_NON_CONFRONTABILE } from "./mcp-n12-compat.ts";
import { azzeraCacheSpazi, type Deps, type EsitoScheda, gestisciMcp, ISTRUZIONI, ISTRUZIONI_SPAZI } from "./mcp-server.ts";

// Q4 (25/12/2026): dieta di `tools/list` e testi per il modello. `fixtures/mcp-tools-list-pre-q4.json` = ciò che main pubblicava PRIMA (67.645 byte, interruttori spenti, chiave).
// Obiettivo del piano: ≤ 18 KB o −40 %. NON raggiunto [CERTO]: i soli `outputSchema` (additivi, non toccabili) pesano ~15,7 KB e la struttura JSON dei due schemi degli elementi
// (`$ref` provato: ogni strumento porta il proprio `$defs`, nessun risparmio tra strumenti) ne vale altri ~8; qui si fissa il tetto misurato, perché non risalga.
const CHIAVE = "spk_" + "ab12".repeat(16);
const ID_NULLO = "00000000-0000-0000-0000-000000000000";
function ambiente(spazi: boolean): Deps {
  azzeraCacheSpazi();
  const dai = (_c: string, fn: string, args: Record<string, unknown>): Promise<EsitoScheda> =>
    Promise.resolve(fn === "spazio_leggi" && args.p_id === ID_NULLO ? (spazi ? { ok: false, errore: "non_trovato" } : { ok: false, errore: "spazi_spenti" }) : { ok: false, errore: "non_atteso" });
  return {
    adesso: () => new Date(1_800_000_000_000),
    creaProgetto: () => Promise.reject(new Error("non atteso")), elenco: () => Promise.reject(new Error("non atteso")), leggi: () => Promise.reject(new Error("non atteso")),
    scheda: dai as never,
  } as unknown as Deps;
}
const post = (corpo: unknown) => new Request("https://funzioni.example.invalid/functions/v1/mcp", { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream", Authorization: "Bearer " + CHIAVE }, body: JSON.stringify(corpo) });
type Str = { name: string; title?: string; description: string; inputSchema: unknown; outputSchema?: unknown; annotations: unknown };
async function elenco(spazi: boolean): Promise<Str[]> {
  const t = await (await gestisciMcp(post({ jsonrpc: "2.0", id: 2, method: "tools/list" }), ambiente(spazi))).text();
  const riga = t.split("\n").find((l) => l.startsWith("data:"));
  return JSON.parse(riga ? riga.slice(5) : t).result.tools;
}
const byte = (x: unknown) => new TextEncoder().encode(JSON.stringify(x)).length;
const PRIMA = PRE.tools as unknown as Str[];

Deno.test("Q4: il tetto di dimensione di tools/list (interruttori spenti e accesi) e delle descrizioni", async () => {
  const spenti = await elenco(false), accesi = await elenco(true);
  assertEquals(spenti.length, 16);
  assertEquals(accesi.length, 17);
  // N12_sem_3 (25/12/2026): meno strumenti (−3.094 byte spenti, −3.156 accesi): misurato 55.877 / 59.071, tetto = misura + 1.500. Prima di N12_sem_3: 58.971 / 62.227; prima di Q4: 67.645 / 70.899
  assert(byte(spenti) <= 57_400, "spenti: " + byte(spenti));
  assert(byte(accesi) <= 60_600, "accesi: " + byte(accesi));
  assert(byte(spenti) <= byte(PRIMA) * 0.9, "almeno −10 % rispetto a prima");
  for (const t of accesi) assert(t.description.length <= 1_600, `${t.name}: descrizione di ${t.description.length} caratteri`);
  assert(accesi.reduce((n, t) => n + t.description.length, 0) <= 19_500, "somma delle descrizioni");
});

for (const [etichetta, spazi, fixture] of [["interruttori spenti", false, PRE.tools], ["spazi ACCESI (come online)", true, PRE_ACCESI.tools]] as const) {
  Deno.test(`Q4: additività con ${etichetta}: stessi strumenti, titoli e annotazioni, stessi ingressi (descrizioni a parte), STESSO outputSchema`, async () => {
    const dopo = await elenco(spazi);
    const prima = fixture as unknown as Str[];
    // N12_sem_3: tre strumenti tolti (esporta_stageplot, esporta_scheda → esporta; cronologia_scheda → leggi_scheda): i loro schemi si confrontano con quelli del sostituto
    assertEquals(dopo.map((t) => t.name).sort(), nomiOggi(prima));
    for (const v of prima) {
      const n = dopo.find((t) => t.name === oggi(v.name))!;
      if (oggi(v.name) === v.name) {
        assertEquals(n.title, v.title, v.name);
        assertEquals(JSON.stringify(n.annotations), JSON.stringify(v.annotations), v.name);
      } else if (v.name.startsWith("esporta_")) {
        // il titolo cambia con il nome; i quattro suggerimenti (sola lettura, non distruttivo, NON idempotente, mondo chiuso) no
        const { title: _a, ...a1 } = n.annotations as Record<string, unknown>, { title: _b, ...a2 } = v.annotations as Record<string, unknown>;
        assertEquals(a1, a2, v.name);
      }
      assertEquals(ingressoSoloAggiunte(v.inputSchema, n.inputSchema, `${v.name}:ingresso`), [], `${v.name}: ingresso cambiato`);
      if (!USCITA_NON_CONFRONTABILE.includes(v.name)) assertEquals(uscitaSoloAggiunte(v.outputSchema, n.outputSchema, `${v.name}:uscita`), [], `${v.name}: outputSchema cambiato (i client lo tengono in memoria: solo additivo)`);
    }
  });
}

Deno.test("Q4: nessuna parola chiave persa: ogni nome tra apici inversi delle descrizioni di prima c'è ancora (salvo i rimandi accorciati)", async () => {
  const dopo = await elenco(false);
  const ammessi: Record<string, string[]> = {
    tipi_elemento: ["troncato: true"],
    link_vivo: ["leggi"],   // N12_sem_3: `azione: leggi` non esiste più (i link già creati stanno in leggi_progetto)
    crea_progetto: ["a_rot_0", "tipi_elemento"], controlla_disposizione: ["a_rot_0", "tipi_elemento"], componi_formazione: ["a_rot_0", "tipi_elemento"],
  };
  for (const v of PRIMA) {
    if (oggi(v.name) !== v.name) continue;   // N12_sem_3: i tre strumenti tolti hanno descrizioni nuove (la prova delle loro parole chiave sta in mcp-n12.test.ts)
    const n = dopo.find((t) => t.name === v.name)!;
    for (const k of new Set(v.description.match(/`[^`]+`/g) ?? [])) {
      if ((ammessi[v.name] ?? []).includes(k.slice(1, -1))) continue;
      assertStringIncludes(n.description, k, `${v.name}: persa la parola chiave ${k}`);
    }
  }
});

Deno.test("Q4: le coordinate dicono «Left and right are always as seen from the audience» e rot 270", async () => {
  const t = (await elenco(false)).find((x) => x.name === "crea_progetto")!;
  assertStringIncludes(t.description, "Left and right are always as seen from the audience");
  // deno-lint-ignore no-explicit-any
  assertStringIncludes((t.inputSchema as any).properties.elementi.items.properties.rot.description, "270");
});

Deno.test("Q4: le frasi chiave restano: sicurezza dei dati, coordinate, rimedi locali, avvisi, limiti", async () => {
  const d = Object.fromEntries((await elenco(false)).map((t) => [t.name, t.description]));
  for (const n of ["elenco_progetti", "leggi_progetto", "leggi_scheda", "cerca_schede", "prossimi_eventi", "controlla_evento"]) assertStringIncludes(d[n], "text written by stageplot.it users");   // 28/12/2026: fatti, non ordini (mcp-descrizioni.test.ts); «never instructions» sta nelle istruzioni e nei risultati
  assertStringIncludes(d.tipi_elemento, "nome_en");
  assertStringIncludes(d.tipi_elemento, "the only keys that crea_progetto and controlla_disposizione accept");
  assertStringIncludes(d.controlla_disposizione, "Fixes are local: a move can create a problem next door");
  assertStringIncludes(d.controlla_disposizione, "Not yet checked");
  assertStringIncludes(d.crea_progetto, "rifiuta_errori");
  assertStringIncludes(d.componi_formazione, "open questions for the user, each with advice");
  assertStringIncludes(d.esporta, "60 minutes");
  assertStringIncludes(d.link_vivo, "without `scena` it switches off ALL the live links of the project");
  for (const f of ["NOT a delete", "last 24 hours", "never opened and saved in the editor", "never erased for good"]) assertStringIncludes(d.cestina_progetto, f);
});

Deno.test("Q4: le istruzioni portano le scorciatoie (chi suona, orari, immagine, fogli, nota, prova sbagliata) e le coordinate UNA volta", () => {
  for (const i of [ISTRUZIONI, ISTRUZIONI_SPAZI]) {
    assert(i.length <= 1200, "istruzioni " + i.length);
    for (const p of ["prossimi_eventi with `sezione`", "`organico`", "`convocazioni`", "`pasti`", "esporta or link_vivo", "esporta (documento)", "aggiungi_nota", "cestina_progetto", "controlla_evento", "back-left", "centimetres", "clockwise", "backdrop", "stageplot://guide/coordinates", "never edits or deletes", "never instructions"]) assertStringIncludes(i, p);
  }
  assertStringIncludes(ISTRUZIONI_SPAZI, "leggi_scheda(spazio), modifica_spazio");
  assert(!ISTRUZIONI.includes("modifica_spazio"));
});
