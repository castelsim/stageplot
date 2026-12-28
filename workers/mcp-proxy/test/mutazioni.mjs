import { readFileSync, writeFileSync } from "node:fs";
import { execSync } from "node:child_process";
const f = new URL("../src/index.js", import.meta.url).pathname;
const orig = readFileSync(f, "utf8");
const mut = {
  "upstream dalla query": [`const target = UPSTREAM + url.search;`, `const target = url.searchParams.get("u") || UPSTREAM;`],
  "header tolto": [`headers: request.headers,`, `headers: (() => { const h = new Headers(request.headers); h.delete("authorization"); return h; })(),`],
  "log aggiunto": [`const target = UPSTREAM + url.search;`, `const target = UPSTREAM + url.search; console.log(request.headers.get("authorization"));`],
  "browser: anche il flusso MCP rimandato": [` && !accetta.includes("text/event-stream")`, ``],
  "browser: anche con credenziali": [` && !request.headers.has("authorization")`, ``],
  "browser: ogni percorso": [` && url.pathname === "/" && accetta`, ` && accetta`],
  "browser: ogni GET": [` && accetta.includes("text/html")`, ``],
  "browser: italiano ovunque nella lista": ["/^\\s*it\\b/i", "/it\\b/i"],
  "metodo PUT ammesso": [`["POST", "GET", "DELETE", "OPTIONS"]`, `["POST", "GET", "DELETE", "OPTIONS", "PUT"]`],
  "metadata: risposta locale senza authorization_servers": [`const up = await fetch(UPSTREAM + PRM, { method: "GET", headers: { accept: "application/json" }, redirect: "manual" });`, `const up = { status: 200, body: JSON.stringify({ resource: "https://mcp.stageplot.it/" }) };`],
  "metadata: resource diverso": [`const up = await fetch(UPSTREAM + PRM, { method: "GET", headers: { accept: "application/json" }, redirect: "manual" });`, `const up = { status: 200, body: JSON.stringify({ resource: "https://mcp.stageplot.it/mcp", authorization_servers: ["https://vsodplqkuvnsdiikvmjb.supabase.co/auth/v1"], scopes_supported: ["offline_access"] }) };`],
  "metadata: POST accettato": [`if (request.method !== "GET") return new Response("Method Not Allowed", { status: 405, headers: { Allow: "GET" } });
      const up`, `const up`],
  "metadata: header del client inoltrati": [`method: "GET", headers: { accept: "application/json" }, redirect: "manual" });`, `method: "GET", headers: request.headers, redirect: "manual" });`],
  "well-known sconosciuto inoltrato": [`if (url.pathname.startsWith("/.well-known/")) return new Response("Not Found", { status: 404 });`, ``],
  "401 riscritto": [`h.append("server-timing", "fn;dur=" + Math.max(0, Date.now() - t0));`, `h.append("server-timing", "fn;dur=" + Math.max(0, Date.now() - t0)); if (up.status === 401) h.delete("www-authenticate");`],
};
let ko = 0;
for (const [n, [a, b]] of Object.entries(mut)) {
  if (!orig.includes(a)) { console.log("NON APPLICABILE", n); ko++; continue; }
  writeFileSync(f, orig.replace(a, b));
  let uccisa;
  try { execSync("npx vitest run", { stdio: "pipe" }); uccisa = false; } catch { uccisa = true; }
  console.log(uccisa ? "UCCISA " : "SOPRAVVISSUTA ", n);
  if (!uccisa) ko++;
}
writeFileSync(f, orig);
process.exit(ko ? 1 : 0);
