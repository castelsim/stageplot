// Prova engines.test.mjs: esegue `_shared/mcp-motore.ts` (Deno) sulle richieste che il test confronta poi con il codice vero dell'app.
// Legge da stdin un elenco di `{ scena, operazioni }` (o `{ basi: [tipi] }`, o `{ scena, mic: id }`), scrive su stdout l'elenco degli esiti. Nessuna rete, nessuna scrittura.
import { applicaOperazioni, baseNome, type Elemento, microfonoGirato } from "../../supabase/functions/_shared/mcp-motore.ts";

type Scena = { items: Elemento[]; stage: { w: number; d: number } };
const girato = (s: Scena, id: string) => microfonoGirato(s.items, s.items.find((e) => e.id === id)!, { w: s.stage.w, d: s.stage.d });

const testo = await new Response(Deno.stdin.readable).text();
const richieste = JSON.parse(testo) as { scena?: unknown; operazioni?: unknown; basi?: string[]; mic?: string }[];
console.log(JSON.stringify(richieste.map((r) => r.basi ? r.basi.map(baseNome) : r.mic ? girato(r.scena as Scena, r.mic) : applicaOperazioni(r.scena, r.operazioni))));
