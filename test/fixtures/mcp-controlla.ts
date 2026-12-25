// Prova engines.test.mjs: esegue `_shared/mcp-controlli.ts` (Deno) sui documenti che il test passa. Legge da stdin un elenco di
// ingressi di `controlla` (o `{ letto: scena }`: una scena come la dà la RPC, passata da `ingressoDaLettura`), scrive su stdout l'elenco degli esiti. Nessuna rete, nessuna scrittura.
import { controlla, type InputControllo } from "../../supabase/functions/_shared/mcp-controlli.ts";
import { ingressoDaLettura } from "../../supabase/functions/_shared/mcp-lettura.ts";

const testo = await new Response(Deno.stdin.readable).text();
const ingressi = JSON.parse(testo) as (InputControllo | { letto: Parameters<typeof ingressoDaLettura>[0] })[];
console.log(JSON.stringify(ingressi.map((i) => controlla("letto" in i ? ingressoDaLettura(i.letto) : i))));
