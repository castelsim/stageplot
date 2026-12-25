// Prova engines.test.mjs: `romaGMA` di `_shared/roma.ts` su un elenco di istanti ISO (stdin) → elenco di testi (stdout).
import { romaGMA } from "../../supabase/functions/_shared/roma.ts";
const istanti = JSON.parse(await new Response(Deno.stdin.readable).text()) as string[];
console.log(JSON.stringify(istanti.map((i) => romaGMA(i) ?? null)));
