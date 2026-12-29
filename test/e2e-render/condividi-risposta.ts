// La risposta VERA di condiviso-leggi (stesso filtro) su dati finti, per test/e2e-render/condividi.mjs. stdin = DatiGrezzi, stdout = quello che riceve il browser.
import { rispostaCollaboratore, titoliPerCollaboratore } from "../../supabase/functions/_shared/condivisi.ts";
const d = JSON.parse(await new Response(Deno.stdin.readable).text());
console.log(JSON.stringify(d.miei ? titoliPerCollaboratore(d.miei) : rispostaCollaboratore(d.dati, d.segno, d.nascoste)));
