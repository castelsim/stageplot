/* Il filtro VERO del server (`_shared/condivisi.ts`) su un elenco di stati: legge JSON da stdin, scrive JSON. Lo usa test/e2e-render/condivisi.mjs. */
import { palcoPerCollaboratore } from "../../supabase/functions/_shared/condivisi.ts";
const stati = JSON.parse(await new Response(Deno.stdin.readable).text()) as Record<string, unknown>[];
await Deno.stdout.write(new TextEncoder().encode(JSON.stringify(stati.map((s) => ({ con: palcoPerCollaboratore(s, true), senza: palcoPerCollaboratore(s, false) })))));
