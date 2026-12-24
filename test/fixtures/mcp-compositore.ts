// Prova engines.test.mjs: compone con `_shared/mcp-compositore.ts` (Deno) le formazioni che il test confronta poi con i builders veri dell'app.
// Legge da stdin un elenco di richieste `componi_formazione`; scrive su stdout l'elenco degli esiti (più i millisecondi di ogni composizione).
import { componiFormazione } from "../../supabase/functions/_shared/mcp-compositore.ts";

const testo = await new Response(Deno.stdin.readable).text();
const richieste = JSON.parse(testo) as Parameters<typeof componiFormazione>[0][];
console.log(JSON.stringify(richieste.map((r) => { const t0 = performance.now(); const e = componiFormazione(r); return { ...e, _ms: performance.now() - t0 }; })));
