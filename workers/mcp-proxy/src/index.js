import { gestisciFile, gestisciRender } from "./render.js";
import { gestisciRobots, gestisciVivo } from "./vivo.js";
import { asProprio, gestisciToken, METADATA_AS, prmConAs } from "./token.js";

// Proxy trasparente verso UN solo upstream fisso. Mai URL dal client, mai log.
const UPSTREAM = "https://vsodplqkuvnsdiikvmjb.supabase.co/functions/v1/mcp";
const PRM = "/.well-known/oauth-protected-resource";
// RFC 9116: canale per segnalare vulnerabilità. Stessa casella pubblica della guida del connettore; Expires da rinnovare ogni anno (il test lo ricorda).
export const SECURITY_TXT = [
  "Contact: mailto:info@stageplot.it",
  "Expires: 2027-12-25T00:00:00.000Z",
  "Preferred-Languages: it, en",
  "Canonical: https://mcp.stageplot.it/.well-known/security.txt",
  "Policy: https://stageplot.it/en/guide/connector/",
  "",
].join("\n");
const GUIDA_IT = "https://stageplot.it/guida/connettore/", GUIDA_EN = "https://stageplot.it/en/guide/connector/";
const METODI = new Set(["POST", "GET", "DELETE", "OPTIONS"]);

// L2d: il ping che tiene calda la funzione `mcp` (toglie l'avvio a freddo di ~1,5 s nelle ore di concerto). Una GET SENZA credenziali e SENZA percorso né query verso
// l'upstream fisso: la funzione risponde 405 prima di toccare il database (20-60 ms). Solo dalle 08:00 alle 02:00 di Roma (ora legale compresa: il cron gira ogni 5 minuti
// e il filtro è qui, in codice, perché un cron è in UTC). Una riga di log: stato e tempo. Mai contenuti, mai intestazioni.
export function inFinestraPing(ms) {
  const ora = Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Rome", hour: "2-digit", hourCycle: "h23" }).format(new Date(ms)));
  return ora >= 8 || ora < 2;
}
export async function ping(deps) {
  if (!inFinestraPing(deps.ora())) return null;
  const t0 = deps.ora();
  let stato = "errore";
  try { const r = await deps.fetch(UPSTREAM, { method: "GET", redirect: "manual" }); stato = String(r.status); try { await r.body?.cancel(); } catch { /* già chiuso */ } } catch { /* rete: solo «errore» */ }
  deps.log?.("ping: " + stato + " " + Math.max(0, Math.round(deps.ora() - t0)) + "ms");
  return stato;
}

export default {
  async scheduled(_evento, _env, ctx) {
    const lavoro = ping({ fetch: (...a) => fetch(...a), ora: () => Date.now(), log: (riga) => console.error(riga) });
    if (ctx && typeof ctx.waitUntil === "function") ctx.waitUntil(lavoro); else await lavoro;
  },
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === "/.well-known/openai-apps-challenge") {
      if (request.method !== "GET") return new Response("Method Not Allowed", { status: 405, headers: { Allow: "GET" } });
      const tok = env && env.OPENAI_CHALLENGE;
      if (!tok) return new Response("Not Found", { status: 404 });
      return new Response(tok, { status: 200, headers: { "content-type": "text/plain; charset=utf-8" } });
    }

    if (url.pathname === "/.well-known/security.txt") {
      if (request.method !== "GET" && request.method !== "HEAD") return new Response("Method Not Allowed", { status: 405, headers: { Allow: "GET, HEAD" } });
      return new Response(request.method === "HEAD" ? null : SECURITY_TXT, { status: 200, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "public, max-age=3600" } });
    }

    // I metadata RFC 9728 NON si fabbricano qui: li dà la funzione (fonte unica: authorization_servers, resource, scopes). Il Worker
    // li prende dall'upstream fisso e li rende identici; nessuna intestazione del client passa.
    if (url.pathname === PRM) {
      if (request.method !== "GET") return new Response("Method Not Allowed", { status: 405, headers: { Allow: "GET" } });
      const up = await fetch(UPSTREAM + PRM, { method: "GET", headers: { accept: "application/json" }, redirect: "manual" });
      const headers = { "content-type": "application/json", "access-control-allow-origin": "*" };
      if (up.status === 200) headers["cache-control"] = "public, max-age=300";
      else headers["cache-control"] = "no-store";
      if (up.status === 200 && asProprio(env)) { const testo = await up.text(); return new Response(prmConAs(testo) ?? testo, { status: 200, headers }); }
      return new Response(up.body, { status: up.status, headers });
    }
    // P7: metadata del nostro server di autorizzazione, solo a interruttore acceso (spento = 404 come prima)
    if (url.pathname === "/.well-known/oauth-authorization-server" && asProprio(env)) {
      if (request.method !== "GET") return new Response("Method Not Allowed", { status: 405, headers: { Allow: "GET" } });
      return new Response(JSON.stringify(METADATA_AS), { status: 200, headers: { "content-type": "application/json", "access-control-allow-origin": "*", "cache-control": "public, max-age=300" } });
    }
    // P7: risponde anche a interruttore spento: chi si è collegato mentre era acceso deve poter rinnovare
    if (url.pathname === "/oauth/token") return gestisciToken(request, { fetch: (...a) => fetch(...a), log: (riga) => console.error(riga) });
    // ogni altro percorso sotto /.well-known/ (anche con suffisso) non esiste qui: mai inoltrato alla funzione
    if (url.pathname.startsWith("/.well-known/")) return new Response("Not Found", { status: 404 });

    // L2e: il link vivo (/s/<codice>) e il robots.txt sono di QUESTO Worker, mai inoltrati alla funzione.
    if (url.pathname === "/robots.txt") return gestisciRobots(request);
    if (url.pathname.startsWith("/s/")) {
      return gestisciVivo(request, env || {}, {
        fetch: (...a) => fetch(...a),
        anon: env && env.SUPABASE_ANON_KEY,
        puppeteer: async () => (await import("@cloudflare/puppeteer")).default,
        ora: () => Date.now(),
        log: (riga) => console.error(riga),
      });
    }
    // L2b: il disegno e il file scaricabile sono di QUESTO Worker, mai inoltrati alla funzione.
    if (url.pathname === "/_render" || url.pathname.startsWith("/f/")) {
      const deps = {
        fetch: (...a) => fetch(...a),
        anon: env && env.SUPABASE_ANON_KEY,
        puppeteer: async () => (await import("@cloudflare/puppeteer")).default,   // solo quando serve il browser (cache mancata)
        ora: () => Date.now(),
        log: (riga) => console.error(riga),
      };
      return url.pathname === "/_render" ? gestisciRender(request, env || {}, deps) : gestisciFile(request, env || {}, deps);
    }

    if (!METODI.has(request.method)) {
      return new Response("Method Not Allowed", { status: 405, headers: { Allow: "POST, GET, DELETE, OPTIONS" } });
    }

    // Una persona che apre l'indirizzo del connettore nel browser vedeva un 405 in JSON: la si porta alla guida. Solo la radice, solo una GET che chiede una pagina
    // (`text/html`) senza credenziali e senza flusso MCP: un client MCP chiede `text/event-stream` o `application/json` e passa come prima.
    const accetta = request.headers.get("accept") || "";
    if (request.method === "GET" && url.pathname === "/" && accetta.includes("text/html") && !accetta.includes("text/event-stream") && !request.headers.has("authorization")) {
      const italiano = /^\s*it\b/i.test(request.headers.get("accept-language") || "");
      return new Response(null, { status: 302, headers: { location: italiano ? GUIDA_IT : GUIDA_EN, vary: "Accept, Accept-Language", "cache-control": "no-store" } });
    }

    // Upstream fisso: si passa solo la query string, mai host o percorso scelti dal client.
    const target = UPSTREAM + url.search;
    const init = {
      method: request.method,
      headers: request.headers,
      body: request.method === "POST" || request.method === "DELETE" ? request.body : undefined,
      redirect: "manual",
    };
    const t0 = Date.now();
    const up = await fetch(target, init);
    // L2d: Server-Timing (solo il tempo dell'upstream, fino alle intestazioni): niente dati, niente percorsi. Il corpo passa com'è (anche i flussi).
    const h = new Headers(up.headers);
    h.append("server-timing", "fn;dur=" + Math.max(0, Date.now() - t0));
    // sic_4: i cookie dell'upstream non arrivano mai al client (il Worker non ne ha bisogno e un cookie su mcp.stageplot.it sarebbe un'identità in più)
    h.delete("set-cookie");
    return new Response(up.body, { status: up.status, statusText: up.statusText, headers: h });
  },
};
