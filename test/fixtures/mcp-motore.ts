// Prova engines.test.mjs: esegue `_shared/mcp-motore.ts` (Deno) sulle richieste che il test confronta poi con il codice vero dell'app.
// Legge da stdin un elenco di `{ scena, operazioni }` (o `{ basi: [tipi] }`), scrive su stdout l'elenco degli esiti. Nessuna rete, nessuna scrittura.
import { applicaOperazioni, baseNome } from "../../supabase/functions/_shared/mcp-motore.ts";

const testo = await new Response(Deno.stdin.readable).text();
const richieste = JSON.parse(testo) as { scena?: unknown; operazioni?: unknown; basi?: string[] }[];
console.log(JSON.stringify(richieste.map((r) => r.basi ? r.basi.map(baseNome) : applicaOperazioni(r.scena, r.operazioni))));
