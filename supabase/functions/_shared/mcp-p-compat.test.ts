import { assert, assertEquals } from "jsr:@std/assert@1";
import PRIMA from "./fixtures/mcp-tools-list-pre-p0.json" with { type: "json" };
import OGGI from "./fixtures/mcp-tools-list-main.json" with { type: "json" };
import { ingressoSoloAggiunte, uscitaSoloAggiunte } from "./mcp-n12-compat.ts";

// Lotti P0-P3 (25/12/2026): i client tengono in memoria lo schema di quando si sono collegati (incidente #443). `pre-p0` = `tools/list` di prima
// di questi lotti (ramo della #490); `main` = quello di oggi (mcp-c1 garantisce che il server lo pubblica byte per byte).
// deno-lint-ignore no-explicit-any
type T = { name: string; inputSchema: any; outputSchema?: any; annotations?: unknown };

Deno.test("P0-P3: nessuno strumento sparisce, le annotazioni restano, ingressi e uscite possono solo crescere", () => {
  const oggi = new Map((OGGI.tools as unknown as T[]).map((t) => [t.name, t]));
  assertEquals((OGGI.tools as unknown as T[]).map((t) => t.name), (PRIMA.tools as unknown as T[]).map((t) => t.name));
  const errori: string[] = [];
  for (const p of PRIMA.tools as unknown as T[]) {
    const o = oggi.get(p.name)!;
    assertEquals(o.annotations, p.annotations, p.name);
    errori.push(...ingressoSoloAggiunte(p.inputSchema, o.inputSchema, p.name));
    if (p.outputSchema) errori.push(...uscitaSoloAggiunte(p.outputSchema, o.outputSchema, p.name));
  }
  assert(errori.length === 0, errori.join("\n"));
});
