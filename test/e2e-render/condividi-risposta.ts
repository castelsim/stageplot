// La risposta VERA di condiviso-leggi (stesso filtro) su dati finti, per test/e2e-render/condividi.mjs. stdin = DatiGrezzi, stdout = quello che riceve il browser.
// Delle proposte sono veri il controllo dell'invio, le righe che si possono proporre e il confronto con ciò che il collaboratore aveva davanti; il database è finto (quello vero: supabase/tests/proposte).
import { rispostaCollaboratore, titoliPerCollaboratore } from "../../supabase/functions/_shared/condivisi.ts";
import { leggiInvio, righeProponibili, traduci, vistaCollaboratore, vistaTitolare } from "../../supabase/functions/_shared/proposte.ts";
const d = JSON.parse(await new Response(Deno.stdin.readable).text());
function manda() {
  const q = leggiInvio(d.manda); if (!q || q === "testo") return { errore: q ?? "richiesta" };
  const sua = vistaCollaboratore(q.concerto, d.dati); if (!sua) return { errore: "senza_giorno" };
  const suo = vistaTitolare(q.concerto, sua.giorno, d.dati.sezioni); return { messaggio: q.messaggio, voci: q.voci.map((v) => traduci(v, sua, suo)) };
}
console.log(JSON.stringify(d.miei ? titoliPerCollaboratore(d.miei) : d.manda ? manda() : d.righe ? righeProponibili(d.righe, d.dati) : rispostaCollaboratore(d.dati, d.segno, d.nascoste)));
