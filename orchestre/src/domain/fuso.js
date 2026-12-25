/* Fuso orario di Orchestre: tutte le date e gli orari si mostrano e si inseriscono in ora italiana,
   qualunque sia il fuso del dispositivo (collaudo 25/12/2026, #5). Puro: solo Intl, si prova in Node. */
export const TZ = "Europe/Rome";
const OPZ = { timeZone: TZ };
const valido = (iso) => { if (!iso) return null; const d = new Date(iso); return isNaN(d) ? null : d; };
export function dataIt(iso) {
  const d = valido(iso); if (!d) return "";
  return d.toLocaleDateString("it-IT", { ...OPZ, day: "2-digit", month: "2-digit", year: "numeric" });
}
export function dataOraIt(iso, conGiorno = false) {
  const d = valido(iso); if (!d) return "";
  return d.toLocaleString("it-IT", { ...OPZ, ...(conGiorno ? { weekday: "short" } : {}), day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
}
export function oraIt(iso) {
  const d = valido(iso); if (!d) return "";
  return d.toLocaleTimeString("it-IT", { ...OPZ, hour: "2-digit", minute: "2-digit" });
}
const parti = (d) => {
  const o = {};
  for (const p of new Intl.DateTimeFormat("en-GB", { ...OPZ, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" }).formatToParts(d)) o[p.type] = p.value;
  return o;
};
/* istante → valore per <input type="datetime-local"> nell'ora di Roma */
export function toLocalInput(iso) {
  const d = valido(iso); if (!iso || !d) return "";
  const p = parti(d);
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
}
/* valore di <input type="datetime-local"> (ora di Roma) → istante ISO; null se vuoto o non valido */
export function fromLocalInput(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(String(s || ""));
  if (!m) return null;
  const muro = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]);
  /* si toglie lo scarto di Roma in quel momento; due passaggi coprono anche il cambio dell'ora legale */
  let t = muro;
  for (let n = 0; n < 2; n++) {
    const p = parti(new Date(t));
    const visto = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second);
    t += muro - visto;
  }
  const out = new Date(t);
  return isNaN(out) ? null : out.toISOString();
}
