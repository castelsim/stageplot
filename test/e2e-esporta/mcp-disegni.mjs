/* Le sagome che il server MCP usa per C24 (`supabase/functions/_shared/mcp-disegni.json`) combaciano ancora con i disegni dell'app? (28/12/2026)
   Se cambia il disegno di un tipo e il file non si rigenera, il connettore controlla i nomi contro una sagoma vecchia senza che nessuno lo sappia.
   Uso: node test/e2e-esporta/mcp-disegni.mjs   ·   per rimettere a posto: node --experimental-strip-types scripts/mcp-disegni.mjs */
import { spawnSync } from "../aiuti/processi.mjs";
import { fileURLToPath } from "node:url";
const r = spawnSync(process.execPath, ["--experimental-strip-types", fileURLToPath(new URL("../../scripts/mcp-disegni.mjs", import.meta.url)), "--controlla"], { stdio: "inherit", timeout: 600000 });
process.exit(r.status ?? 1);
