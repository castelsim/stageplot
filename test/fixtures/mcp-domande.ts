// Il motore vero di `controlla_evento` per il confronto con l'app: stdin = [{sezioni, data, ora}], stdout = per ogni caso i punti {esito, domanda}.
import { controllaEvento } from "../../supabase/functions/_shared/mcp-punti.ts";

const casi = JSON.parse(await new Response(Deno.stdin.readable).text()) as { sezioni: Record<string, string>; data: string; ora?: string }[];
console.log(JSON.stringify(casi.map((c) => {
  const e = controllaEvento({ id: "x", data: c.data, ora: c.ora ?? null, sezioni: c.sezioni }, "2027-04-01", null);
  return Object.fromEntries(e.punti.map((p) => [p.p, { esito: p.esito, domanda: p.domanda }]));
})));
