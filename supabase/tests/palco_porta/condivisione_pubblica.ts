// La planimetria scritta dalla 0149 deve arrivare anche a chi apre il link pubblico: si passa alla funzione vera (sola lettura).
// Uso: deno run --allow-read condivisione_pubblica.ts <venue_image.json> <scena>...
import { projectVenueForPublicShare } from "../../functions/_shared/project-sharing.ts";

const [file, ...scene] = Deno.args;
const venue = Deno.readTextFileSync(file).trim();
for (const id of scene) {
  const fuori = projectVenueForPublicShare(venue, {}, id);
  const img = typeof fuori === "string" ? JSON.parse(fuori) : null;
  if (!img || typeof img._dataUrl !== "string" || !img._dataUrl) {
    console.error(`ERROR: link pubblico senza planimetria per ${id}: ${JSON.stringify(fuori)?.slice(0, 120)}`);
    Deno.exit(1);
  }
}
