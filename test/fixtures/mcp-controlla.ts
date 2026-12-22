// Prova engines.test.mjs: esegue `_shared/mcp-controlli.ts` (Deno) sui documenti che il test passa. Legge da stdin un elenco di
// ingressi di `controlla`, scrive su stdout l'elenco degli esiti. Nessuna rete, nessuna scrittura.
import { controlla, type InputControllo } from "../../supabase/functions/_shared/mcp-controlli.ts";

const testo = await new Response(Deno.stdin.readable).text();
const ingressi = JSON.parse(testo) as InputControllo[];
console.log(JSON.stringify(ingressi.map((i) => controlla(i))));
