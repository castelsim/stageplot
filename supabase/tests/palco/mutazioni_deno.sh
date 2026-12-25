#!/bin/sh
# Mutazioni delle prove Deno di E1 (parametro `cronologia` di `leggi_progetto`, campi nuovi di `leggi_progetto`): ognuna rompe UNA regola e `mcp-e1.test.ts` (o i test di forma) deve diventare ROSSO.
# Uso: sh supabase/tests/palco/mutazioni_deno.sh   (dalla radice del repo; i file toccati si rimettono a posto anche se lo script si ferma)
cd "$(dirname "$0")/../../.."
F=supabase/functions/_shared
T="$(mktemp -d)"; cp $F/mcp-server.ts $F/mcp-oauth.ts $F/mcp-schemi.ts "$T/"
ripristina() { cp "$T/mcp-server.ts" $F/mcp-server.ts; cp "$T/mcp-oauth.ts" $F/mcp-oauth.ts; cp "$T/mcp-schemi.ts" $F/mcp-schemi.ts; }
trap 'ripristina; rm -rf "$T"' EXIT INT TERM
RESULT=0
muta() {  # nome, file, testo da cambiare (una volta sola), testo nuovo
  ripristina
  python3 - "$F/$2" "$3" "$4" <<'PY' || { echo "$1: MUTAZIONE NON APPLICABILE"; RESULT=1; return; }
import sys
p, a, b = sys.argv[1:4]
s = open(p, encoding="utf8").read()
assert s.count(a) == 1, (a, s.count(a))
open(p, "w", encoding="utf8").write(s.replace(a, b))
PY
  if deno test --lock=deno.lock --frozen $F/mcp-e1.test.ts $F/mcp-server.test.ts $F/mcp-q1.test.ts $F/mcp-sezioni.test.ts $F/mcp-spazi.test.ts >/dev/null 2>&1; then echo "$1: VERDE (la mutazione NON è stata vista)"; RESULT=1; else echo "$1: rosso, come deve"; fi
}
muta cronologia_spenta_non_gestita mcp-server.ts '  if (r?.errore === "cronologia_spenta") return errore("The stage plot history is not active yet.");' ''
muta riassunto_non_ripulito mcp-server.ts '.map((o) => pulito(o, 100)).filter(Boolean);' '.map((o) => String(o)).filter(Boolean);'
muta riassunto_fuori_da_dati_utente mcp-server.ts 'dati_utente: Object.keys(riassunto).length ? { riassunto } : undefined,' '...(Object.keys(riassunto).length ? { riassunto } : {}),'
muta stato_qualsiasi mcp-server.ts 'stato: sc?.stato === "bozza" || sc?.stato === "chiusa" ? sc.stato : undefined,' 'stato: sc?.stato as string | undefined,'
muta versione_scena_qualsiasi mcp-server.ts '/^[0-9a-f]{12}$/.test(sc.versione_scena) ? sc.versione_scena : undefined' 'true ? sc.versione_scena : undefined'
muta versione_palco_non_controllata mcp-server.ts 'versione_palco: typeof r.versione_palco === "string" && /^[0-9]{10,20}$/.test(r.versione_palco) ? r.versione_palco : undefined,
      scena_attiva' 'versione_palco: r.versione_palco as string | undefined,
      scena_attiva'
muta rpc_sbagliata mcp-oauth.ts 'cliente.rpc("mcp_utente_palco_cronologia", a)' 'cliente.rpc("mcp_utente_scheda_cronologia", a)'
muta nessun_tetto_punti mcp-server.ts '(r.punti as Record<string, unknown>[]).slice(0, 50)' '(r.punti as Record<string, unknown>[])'
muta quante_di_serie_30 mcp-server.ts 'typeof quante === "number" ? quante : 20' 'typeof quante === "number" ? quante : 30'
muta mostra_il_documento mcp-server.ts 'return { storia: compatta({ totale: numero(r.totale), punti }) };' 'return { storia: compatta({ totale: numero(r.totale), punti, documento: r.documento }) };'
# N14: i tre casi del brief
muta parametro_visibile_a_interruttore_spento mcp-server.ts '...(storico ? {
        cronologia: z.boolean()' '...(true ? {
        cronologia: z.boolean()'
muta descrizione_cambia_a_interruttore_spento mcp-server.ts '(storico ? "With `cronologia: true`' '(true ? "With `cronologia: true`'
muta chiave_cronologia_obbligatoria_nello_schema mcp-schemi.ts 'dati_utente: datiUtente.optional() }),
  }).optional(),
});' 'dati_utente: datiUtente.optional() }),
  }),
});'
muta strumento_vecchio_ancora_registrato mcp-server.ts '  server.registerTool("ripristina_scheda", {' '  server.registerTool("cronologia_palco", { description: "old", inputSchema: z.object({}) }, async () => errore("old"));
  server.registerTool("ripristina_scheda", {'
muta sonda_senza_cache mcp-server.ts 'if (cacheStorico && cacheStorico.fino > adesso) return cacheStorico.acceso;' 'if (false && cacheStorico && cacheStorico.fino > adesso) return cacheStorico.acceso;'
muta sonda_senza_porta_vale_acceso mcp-server.ts '  if (!f) return false;
  try {
    const args = { p_id: ID_NULLO, p_quante: 1 };' '  if (!f) return true;
  try {
    const args = { p_id: ID_NULLO, p_quante: 1 };'
muta sonda_errore_vale_acceso mcp-server.ts 'cacheStorico = { acceso, fino: adesso + DURATA_CACHE_SPAZI_MS };
    return acceso;
  } catch { return false; }' 'cacheStorico = { acceso, fino: adesso + DURATA_CACHE_SPAZI_MS };
    return acceso;
  } catch { return true; }'
exit $RESULT
