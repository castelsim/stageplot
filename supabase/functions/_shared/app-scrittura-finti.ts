// supabase/functions/_shared/app-scrittura-finti.ts
//
// SOLO PER LE PROVE: le voci dello spazio `orari` come le mostra la SQL (`sp_orari_mostra`) per righe mai toccate. Codici nell'ordine delle righe.
type Rec = Record<string, unknown>;

export const sch_celle_finto = (riga: string): string[] => riga.trim().replace(/^\||\|$/g, "").replaceAll("\\|", "\u0001").split("|").map((x) => x.replaceAll("\u0001", "|").trim());

export function vociFinte(conv: string, pasti: string): Rec[] {
  let n = 0;
  const out: Rec[] = [];
  for (const testo of conv.split("\n")) {
    n++;
    const c = sch_celle_finto(testo);
    if (!testo.trim() || /^ora$/i.test(c[0]) || c.every((x) => /^:?-+:?$/.test(x))) continue;
    const ora = /^\d\d:\d\d$/.test(c[0]);
    out.push({ id: "o" + n, tipo: "orario", testo, toccata: false, ...(ora ? { ora: c[0] } : c[0] ? { quando: c[0] } : {}), ...Object.fromEntries(["cosa", "chi", "dove", "nota"].flatMap((k, i) => c[i + 1] ? [[k, c[i + 1]]] : [])) });
  }
  for (const testo of pasti.split("\n")) { n++; if (testo.trim()) out.push({ id: "o" + n, tipo: "pasto", testo, toccata: false }); }
  return out;
}
