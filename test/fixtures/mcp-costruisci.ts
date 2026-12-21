// Prova engines.test.mjs: costruisce con `_shared/mcp-documento.ts` (Deno) i documenti che il test passa poi ai motori veri
// dell'app. Legge da stdin un elenco di richieste `crea_progetto`, scrive su stdout l'elenco degli esiti.
import { costruisciDocumento } from "../../supabase/functions/_shared/mcp-documento.ts";

const testo = await new Response(Deno.stdin.readable).text();
const richieste = JSON.parse(testo) as Parameters<typeof costruisciDocumento>[0][];
console.log(JSON.stringify(richieste.map((r) => costruisciDocumento(r))));
