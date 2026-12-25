import { assert, assertEquals } from "jsr:@std/assert@1";
import { type Deps, gestisciMcp } from "./mcp-server.ts";
import { CATALOGO, tipoLeggibile, TIPI_SOLO_LETTURA, tipoSoloLettura } from "./mcp-documento.ts";

// C7 (25/12/2026): catalogo completo in LETTURA (difetto 3 del rapporto MCP). In scrittura niente cambia: i creabili restano quelli del catalogo.
const CHIAVE = "spk_" + "ab12".repeat(16);
const ID = "5d0c0000-0000-4000-8000-000000000000";
const post = (corpo: unknown) => new Request("https://funzioni.example.invalid/functions/v1/mcp", { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream", Authorization: "Bearer " + CHIAVE }, body: JSON.stringify(corpo) });
// deno-lint-ignore no-explicit-any
async function leggi(r: Response): Promise<any> { const t = await r.text(); const l = t.split("\n").find((x) => x.startsWith("data:")); return JSON.parse(l ? l.slice(5) : t); }
const chiama = async (deps: Deps, nome: string, args: Record<string, unknown>) => {
  const j = await leggi(await gestisciMcp(post({ jsonrpc: "2.0", id: 7, method: "tools/call", params: { name: nome, arguments: args } }), deps));
  const testo = j.result?.content?.[0]?.text as string ?? "";
  let d; try { d = JSON.parse(testo); } catch { d = { errore: testo }; }
  return { errore: !!j.result?.isError, d, sc: j.result?.structuredContent };
};
const base = (extra: Partial<Deps> = {}): Deps => ({ creaProgetto: () => Promise.reject(new Error("non atteso")), elenco: () => Promise.reject(new Error("non atteso")), leggi: () => Promise.reject(new Error("non atteso")), ...extra } as Deps);

Deno.test("C7: leggi_progetto dà il tipo vero di luci, corrente, impianto e quinte; «altro» solo per ciò che l'app non conosce", async () => {
  const tipi = ["violoncello", "testamobile", "parluci", "quinta", "presa16", "truss", "sub218", "mixer", "inventato_x"];
  const elementi = tipi.map((tipo, i) => ({ id: "i" + (i + 1), tipo, x: 100 * (i + 1), y: 200, rot: 0, w: 50, d: 40 }));
  const r = await chiama(base({ leggi: () => Promise.resolve({ ok: true, id: ID, titolo: "T", scene: [{ id: "V1", elementi, elementi_totali: elementi.length, palco: { w: 1200, d: 800 } }] }) }), "leggi_progetto", { id: ID });
  assertEquals(r.errore, false);
  const el = (r.d.scene ?? [r.d.scena])[0].elementi;
  assertEquals(el.map((e: { tipo: string }) => e.tipo), [...tipi.slice(0, 8), "altro"]);
  assertEquals(el[1].dati_utente, undefined, "un tipo vero non porta tipo_originale");
  assertEquals(el[8].dati_utente.tipo_originale, "inventato_x");
});

Deno.test("C7: in SCRITTURA niente cambia: tipi_elemento elenca solo i creabili (con il conto dei soli-lettura) e crea_progetto rifiuta una luce", async () => {
  assert(tipoLeggibile("testamobile") && tipoSoloLettura("testamobile") && !(("testamobile") in CATALOGO));
  assert(!tipoSoloLettura("violoncello") && tipoLeggibile("violoncello") && !tipoLeggibile("inventato_x"));
  assert(TIPI_SOLO_LETTURA > 100, "oltre cento tipi in più, solo lettura");
  const t = await chiama(base(), "tipi_elemento", { cerca: "testamobile, moving head, truss" });
  assertEquals(t.d.tipi.length, 0);
  assertEquals(t.d.tipi_solo_lettura, TIPI_SOLO_LETTURA);
  const c = await chiama(base(), "crea_progetto", { titolo: "x", elementi: [{ tipo: "testamobile", x: 100, y: 100 }] });
  assertEquals(c.errore, true);
});

Deno.test("C7: controlla_disposizione non cambia (un tipo solo-lettura resta rifiutato in ingresso)", async () => {
  const r = await chiama(base(), "controlla_disposizione", { elementi: [{ tipo: "parluci", x: 100, y: 100 }] });
  assertEquals(r.errore, true);
});

// ── additività: tools/list di C7 contro quello di prima (fixture pre-C7): ingressi identici, uscite con le stesse proprietà e gli stessi `required`, in più solo il facoltativo
import PRE from "./fixtures/mcp-tools-list-pre-c7.json" with { type: "json" };
import { ingressoSoloAggiunte, nomiOggi, oggi, senzaAggiunti, USCITA_NON_CONFRONTABILE } from "./mcp-n12-compat.ts";
// deno-lint-ignore no-explicit-any
const aggiunta = (v: any, n: any, p: string): void => {
  if (v?.properties || n?.properties) {
    for (const r of v.required ?? []) assert((n.required ?? []).includes(r), `${p}: «${r}» non più obbligatorio`);
    for (const r of n.required ?? []) assert((v.required ?? []).includes(r), `${p}: nuovo campo obbligatorio «${r}»`);
    for (const [k, x] of Object.entries(v.properties ?? {})) aggiunta(x, n.properties?.[k], `${p}.${k}`);
  } else if (v?.items) aggiunta(v.items, n.items, p + "[]");
  else assertEquals(JSON.stringify(n), JSON.stringify(v), `${p}: il tipo è cambiato`);
};
Deno.test("C7: tools/list è un'aggiunta pura a prima (ingressi uguali, uscite solo con campi facoltativi in più), e cresce meno di 2 KB", async () => {
  const j = await leggi(await gestisciMcp(post({ jsonrpc: "2.0", id: 1, method: "tools/list" }), base()));
  const nuovo = j.result.tools as { name: string; inputSchema: unknown; outputSchema: unknown }[];
  const vecchio = PRE.tools as typeof nuovo;
  assertEquals(senzaAggiunti(nuovo).map((t) => t.name).sort(), nomiOggi(vecchio));   // N12_sem_3: tre strumenti tolti, i loro schemi si confrontano con quelli del sostituto
  for (const v of vecchio) {
    const n = nuovo.find((t) => t.name === oggi(v.name))!;
    // C6 (25/12/2026): le DESCRIZIONI dei campi possono cambiare (il testo verso il modello); tipi, campi e obbligatori dell'ingresso no
    assertEquals(ingressoSoloAggiunte(v.inputSchema, n.inputSchema, v.name + ":ingresso"), [], `${v.name}: ingresso cambiato`);
    if (!USCITA_NON_CONFRONTABILE.includes(v.name)) aggiunta(v.outputSchema, n.outputSchema, v.name);
  }
  assert(JSON.stringify(nuovo).length - JSON.stringify(vecchio).length < 2048, "tools/list cresce meno di 2 KB");
  assert(Object.keys(nuovo.find((t) => t.name === "tipi_elemento")!.outputSchema as { properties: object }).length > 0);
});

// ── D1: gli elementi letti si possono riusare? un tipo solo-lettura ha un messaggio chiaro, non «unknown tipo»
Deno.test("C7-D1: crea_progetto e controlla_disposizione dicono «read-only type» per organohammond, musViolino1, vln1x2, testamobile, pedanaarco; un tipo inventato resta «unknown tipo»", async () => {
  for (const k of ["organohammond", "musViolino1", "vln1x2", "testamobile", "pedanaarco"]) {
    if (k === "vln1x2" || k === "organohammond") assert(tipoSoloLettura(k) || k in CATALOGO);
    if (!tipoSoloLettura(k)) continue;
    for (const nome of ["controlla_disposizione", "crea_progetto"]) {
      const r = await chiama(base(), nome, { titolo: "x", elementi: [{ tipo: k, x: 100, y: 100 }] });
      assertEquals(r.errore, true);
      assert(JSON.stringify(r.d).includes(`read-only type \\"${k}\\": the connector can read it but cannot create or check it; leave it out`) || JSON.stringify(r.d).includes(`read-only type "${k}"`), nome + " " + k + " " + JSON.stringify(r.d).slice(0, 300));
    }
  }
  const r = await chiama(base(), "crea_progetto", { titolo: "x", elementi: [{ tipo: "inventato_x", x: 100, y: 100 }] });
  assert(JSON.stringify(r.d).includes("unknown tipo"));
});

// ── D3: tipi_elemento con `cerca` mostra i tipi solo-lettura trovati
Deno.test("C7-D3: `cerca` che trova solo tipi in sola lettura li mette in `solo_lettura` (nome, nome_en, categoria) e il termine non è «senza_esito»", async () => {
  const r = await chiama(base(), "tipi_elemento", { cerca: "moving head, hammond, zzzfoo" });
  assertEquals(r.errore, false);
  const sl = r.d.solo_lettura as { tipo: string; nome: string; categoria: string }[];
  assert(Array.isArray(sl) && sl.length > 0 && sl.every((x) => x.nome && x.categoria && tipoSoloLettura(x.tipo)));
  assert(sl.some((x) => x.tipo === "organohammond") && sl.some((x) => x.tipo === "testamobile"));
  assertEquals(r.d.senza_esito, ["zzzfoo"]);
  const senza = await chiama(base(), "tipi_elemento", {});
  assertEquals(senza.d.solo_lettura, undefined, "senza cerca niente solo_lettura");
});

// ── D4: controlla_evento conta una pedanaarco (tipo solo-lettura) nel punto delle pedane
Deno.test("C7-D4: controlla_evento: una `pedanaarco` sul palco conta nel punto P7 delle pedane (palco_pedane)", async () => {
  const ev = { id: ID, titolo: "Concerto", luogo: "Teatro", data: "2026-12-30", ora: "21:00", sezioni: {}, scena: { id: "V1", elementi: [{ id: "i1", tipo: "pedanaarco", x: 600, y: 200, rot: 0, w: 600, d: 150 }], elementi_totali: 1, palco: { w: 1200, d: 800 } } };
  const r = await chiama(base({ controllo: () => Promise.resolve({ ok: true, eventi: [ev], altri: 0 }), adesso: () => new Date("2026-12-26T10:00:00+01:00") } as Partial<Deps>), "controlla_evento", { id: ID });
  assertEquals(r.errore, false, JSON.stringify(r.d).slice(0, 300));
  assert(JSON.stringify(r.d).includes('"palco_pedane":1'), JSON.stringify(r.d).slice(0, 600));
});
