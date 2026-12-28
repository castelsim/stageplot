import { assert, assertEquals } from "jsr:@std/assert@1";
import { ID, type Scena, mondo, deps, type Json, tool, anteprima, items } from "./mcp-modifica-banco.ts";

/* PROVA CASUALE (seme fisso): storie con spostamenti, aggiunte, rimozioni, cambi, annulli, ripristini, cambio di scena, versioni, alternative e ritocchi a mano.
 * La verità si tiene a parte, mentre la storia si fa: le mosse e le aggiunte scritte e non annullate. Si richiede una di quelle, riscritta in altro modo:
 * lo strumento deve CHIEDERE (mai scrivere in silenzio). Si richiede anche una misura mai usata: non deve chiedere niente di già fatto. */
const caso = (seme: number) => () => { seme = (seme + 0x6D2B79F5) | 0; let t = Math.imul(seme ^ (seme >>> 15), 1 | seme); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
/** PM16: `quante` storie dal seme `seme`. Divisa in quattro file (28/12/2026): `deno test --parallel` lavora per file, e da sola teneva ferma la suite oltre due minuti. */
export async function storieCasuali(seme: number, quante: number) {
  const r = caso(seme), intero = (a: number, b: number) => a + Math.floor(r() * (b - a + 1)), uno = <T>(l: T[]) => l[intero(0, l.length - 1)], segno = () => uno([-1, 1]);
  const mescola = <T>(l: T[]) => l.map((v) => [r(), v] as const).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
  const TUTTI = ["i10", "i11", "i20", "i21", "i24", "i30", "i31", "i32"];
  const sbagli: string[] = [];
  let ripetute = 0, nuove = 0;
  for (let n = 0; n < quante; n++) {
    const m = mondo(), d = deps(m), storia: string[] = [], vere: { op: Record<string, unknown>; punto: number }[] = [];
    for (const e of items(m)) if (TUTTI.includes(e.id as string)) { e.x = Number(e.x) + uno([0, 0.5, 0.49, -0.5, 0.25]); e.y = Number(e.y) + uno([0, 0.5, -0.49]); }
    let ultimo: number | undefined;
    const scrivi = async (ops: Record<string, unknown>[], extra: Record<string, unknown> = {}) => {
      let p = (await anteprima(d, ops, extra)).j.anteprima;
      if (!p) return;
      const voluta = p.conferma === "serve_ancora" ? { ancora: true } : {};
      if (p.conferma === "serve_ancora") p = (await anteprima(d, ops, { ...extra, ancora: true })).j.anteprima;
      const w = await tool(d, "modifica_palco", { id: ID, scena: p.scena_id, operazioni: ops, conferma: p.conferma, confermato_dalla_persona: true, ...extra, ...voluta });
      if (w.errore || typeof w.j.punto !== "number") return;
      storia.push(JSON.stringify(ops) + (extra.nuova_versione ? " (versione)" : extra.alternativa ? " (alternativa)" : ""));
      ultimo = w.j.punto;
      for (const op of ops) if (op.op === "aggiungi" || Number(op.dx) || Number(op.dy)) vere.push({ op, punto: w.j.punto });
    };
    const extra = () => r() < 0.12 && m.scene.length < 5 ? (r() < 0.5 ? { nuova_versione: true } : { alternativa: "A" + m.scene.length }) : {};
    let fotografia: Scena[] | undefined;
    for (let k = intero(1, 3); k > 0; k--) {
      const tipo = intero(0, 9);
      if (tipo <= 4 || !vere.length) {
        const ids = mescola(TUTTI).slice(0, intero(1, 3)), dx = r() < 0.75 ? segno() * intero(1, 90) : 0, dy = !dx || r() < 0.4 ? segno() * intero(1, 90) : 0;
        await scrivi(r() < 0.5 ? [{ op: "sposta", id: ids, dx, dy }] : ids.map((id) => ({ op: "sposta", id, dx, dy })), extra());
      } else if (tipo === 5) await scrivi([{ op: "aggiungi", tipo: "wedge", x: intero(2, 14) * 100, y: intero(5, 10) * 100 }], extra());
      else if (tipo === 6 && ultimo !== undefined) { const p = ultimo; ultimo = undefined; if (!(await tool(d, "modifica_palco", { id: ID, annulla: p })).errore) { for (let i = vere.length - 1; i >= 0; i--) if (vere[i].punto === p) vere.splice(i, 1); storia.push("annulla"); } }
      else if (tipo === 7) { if (fotografia) { m.scene = structuredClone(fotografia); if (!m.scene.some((x) => x.id === m.attiva)) m.attiva = m.scene[0].id; storia.push("ripristino"); } else fotografia = structuredClone(m.scene); }
      else if (tipo === 8 && m.scene.length > 1) { m.attiva = uno(m.scene).id; storia.push("scena " + m.attiva); }
      else if (r() < 0.5) { const e = items(m).find((x) => x.id === uno(TUTTI)); if (e) { e.y = Number(e.y) + uno([-3, 3, 40]); storia.push("a mano " + e.id); } }
      else await scrivi([{ op: "cambia", id: "i70", etichetta: "B" + intero(1, 999) }]);
    }
    if (!vere.length) continue;
    // la richiesta ripetuta: la stessa mossa o aggiunta, scritta in un altro modo
    const v = uno(vere).op;
    let ops: Record<string, unknown>[];
    if (v.op === "aggiungi") ops = [{ ...v, ...(r() < 0.5 ? { rot: 360 } : {}) }];
    else {
      const ids = [v.id].flat() as string[], dx = Number(v.dx) || 0, dy = Number(v.dy) || 0, id = uno(ids), modo = intero(0, 4), mosso = () => uno([0, 0.3, -0.3]);
      ops = modo === 0 ? [{ op: "sposta", id: ids, dx: dx && dx + mosso(), dy: dy && dy + mosso() }]
        : modo === 1 ? mescola(ids.map((i) => ({ op: "sposta", id: i, dx, dy })))
        : modo === 2 ? [{ op: "sposta", id, dx: Math.trunc(dx / 3), dy: Math.trunc(dy / 3) }, { op: "sposta", id, dx: dx - Math.trunc(dx / 3), dy: dy - Math.trunc(dy / 3) }]
        : modo === 3 && dx && dy ? [{ op: "sposta", id, dx }]
        : [{ op: "sposta", id, dx, dy }, { op: "cambia", id: "i70", etichetta: "Z" }];
    }
    const a = await anteprima(d, ops);
    if (a.errore) continue;   // l'elemento non c'è più su questa scena: non si scrive niente
    ripetute++;
    const si = a.j.anteprima.chiedi.some((c: Json) => c.codice === "gia_fatta");
    if (!si || a.j.anteprima.conferma !== "serve_ancora") sbagli.push(`#${n} IN SILENZIO: ${storia.join(" | ")} → ${JSON.stringify(ops)}`);
    else {
      const prima = m.scritture, w = await tool(d, "modifica_palco", { id: ID, scena: a.j.anteprima.scena_id, operazioni: ops, conferma: a.j.anteprima.conferma, confermato_dalla_persona: true });
      if (m.scritture !== prima || w.j.codice !== "gia_fatta") sbagli.push(`#${n} SCRITTA senza risposta: ${storia.join(" | ")} → ${JSON.stringify(ops)}`);
    }
    const nuova = await anteprima(d, [{ op: "sposta", id: uno(TUTTI), dx: segno() * intero(200, 260) }]);
    if (!nuova.errore) { nuove++; if (nuova.j.anteprima.chiedi.some((c: Json) => c.codice === "gia_fatta")) sbagli.push(`#${n} DOMANDA A VUOTO: ${storia.join(" | ")} → ${JSON.stringify(nuova.j.anteprima.chiedi)}`); }
  }
  assert(ripetute > quante * 0.75 && nuove > quante * 0.75, ripetute + "/" + nuove);
  assertEquals(sbagli.slice(0, 5), [], `${sbagli.length} sbagli su ${ripetute} ripetute`);
}
