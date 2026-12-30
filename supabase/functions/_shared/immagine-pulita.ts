// supabase/functions/_shared/immagine-pulita.ts
//
// Toglie da un'immagine tutto ciò che non serve a vederla (posizione GPS, data e modello del telefono, commenti, anteprime) prima di darla a un collaboratore.
// Si copiano solo i pezzi di un elenco, byte per byte: l'immagine non si ricomprime. Dei dati EXIF resta il solo verso di rotazione, o le foto girate si
// vedrebbero storte. Se il file non si legge fino in fondo la risposta è null: meglio nessuna planimetria che una con dentro un indirizzo.
type Pezzo = Uint8Array;
/** Oltre questi pezzi non è una foto: è un file fatto per occupare memoria. */
const MAX_PEZZI = 20_000;
const lettere = (b: Uint8Array, i: number, n: number) => String.fromCharCode(...b.subarray(i, i + n));
const unisci = (p: Pezzo[]): Uint8Array | null => { if (p.length > MAX_PEZZI) return null; const o = new Uint8Array(p.reduce((n, x) => n + x.length, 0)); let i = 0; for (const x of p) { o.set(x, i); i += x.length; } return o; };

/** Il verso (2-8) scritto in un blocco TIFF; 1 = dritta o non si sa. */
function verso(b: Uint8Array): number {
  if (b.length < 14) return 1;
  const v = new DataView(b.buffer, b.byteOffset, b.length), le = lettere(b, 0, 2) === "II";
  if (!le && lettere(b, 0, 2) !== "MM") return 1;
  const ifd = v.getUint32(4, le); if (ifd + 2 > b.length) return 1;
  const n = v.getUint16(ifd, le);
  for (let k = 0; k < n; k++) {
    const p = ifd + 2 + k * 12; if (p + 12 > b.length) return 1;
    if (v.getUint16(p, le) === 0x0112) { const x = v.getUint16(p + 8, le); return x >= 2 && x <= 8 ? x : 1; }
  }
  return 1;
}
/** Un blocco TIFF con dentro soltanto il verso. */
const soloVerso = (x: number) => new Uint8Array([0x4d, 0x4d, 0, 42, 0, 0, 0, 8, 0, 1, 0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, x, 0, 0, 0, 0, 0, 0]);

function jpeg(b: Uint8Array): Uint8Array | null {
  const out: Pezzo[] = [b.subarray(0, 2)]; let i = 2, visto = false, dritta = 1;
  while (i + 4 <= b.length) {
    if (b[i] !== 0xff || out.length > MAX_PEZZI) return null;
    const m = b[i + 1];
    if (m === 0xff) { i++; continue; }   // riempitivo
    if (m === 0xd9) {   // fine: quello che segue (un video, un'altra foto) non esce
      break;
    }
    if (m === 0x01 || (m >= 0xd0 && m <= 0xd8)) return null;
    const n = b[i + 2] * 256 + b[i + 3], fine = i + 2 + n; if (n < 2 || fine > b.length) return null;
    const dati = b.subarray(i + 4, fine);
    if (m === 0xe1 && lettere(dati, 0, 6) === "Exif\0\0") { if (dritta === 1) dritta = verso(dati.subarray(6)); }
    else if (m === 0xe0 ? lettere(dati, 0, 5) === "JFIF\0" : m === 0xe2 ? lettere(dati, 0, 12) === "ICC_PROFILE\0" : m === 0xee ? lettere(dati, 0, 5) === "Adobe" && n === 14 : m >= 0xc0 && m <= 0xdf) {
      /* la testata JFIF può portare un'anteprima: se ne tiene la parte fissa, con anteprima vuota */
      out.push(m === 0xe0 ? new Uint8Array([0xff, 0xe0, 0, 16, ...b.subarray(i + 4, i + 16), 0, 0]) : b.subarray(i, fine));
      if (m === 0xe0 && n < 16) return null;
    } else if (!(m >= 0xe0 && m <= 0xef) && m !== 0xfe) return null;   // un segmento che non si conosce
    i = fine;
    if (m === 0xda) {   // i dati dell'immagine, fino al prossimo segmento vero
      let j = i; while (j + 1 < b.length && !(b[j] === 0xff && b[j + 1] !== 0 && b[j + 1] !== 0xff && !(b[j + 1] >= 0xd0 && b[j + 1] <= 0xd7))) j++;
      if (j + 1 >= b.length) j = b.length;   // file tronco: il browser lo mostra lo stesso
      out.push(b.subarray(i, j)); i = j; visto = true;
    }
  }
  if (!visto) return null;
  out.push(new Uint8Array([0xff, 0xd9]));
  if (dritta !== 1) { const t = soloVerso(dritta); out.splice(1, 0, new Uint8Array([0xff, 0xe1, 0, 8 + t.length, 0x45, 0x78, 0x69, 0x66, 0, 0, ...t])); }
  return unisci(out);
}

/** I blocchi che servono a vederla, con la lunghezza massima di quelli che ne hanno una: niente testo in coda a un numero. Senza iCCP: il profilo porta un nome scritto a mano. */
const PNG: Record<string, number> = { IHDR: 13, PLTE: 768, IDAT: Infinity, IEND: 0, tRNS: 256, gAMA: 4, cHRM: 32, sRGB: 1, cICP: 4, sBIT: 4, bKGD: 6, pHYs: 9 };
function png(b: Uint8Array): Uint8Array | null {
  const out: Pezzo[] = [b.subarray(0, 8)], v = new DataView(b.buffer, b.byteOffset, b.length); let i = 8;
  while (i + 12 <= b.length) {
    const n = v.getUint32(i), tipo = lettere(b, i + 4, 4), fine = i + 12 + n; if (fine > b.length) return null;
    if (Object.hasOwn(PNG, tipo) && n <= PNG[tipo]) out.push(b.subarray(i, fine));
    if (tipo === "IEND") return n ? null : unisci(out);
    if (out.length > MAX_PEZZI) return null;
    i = fine;
  }
  return null;
}

function webp(b: Uint8Array): Uint8Array | null {
  const v = new DataView(b.buffer, b.byteOffset, b.length), out: Pezzo[] = []; let i = 12, dritta = 1, estesa = -1;
  const fineTutto = Math.min(b.length, 8 + v.getUint32(4, true));
  while (i + 8 <= fineTutto) {
    if (out.length > MAX_PEZZI) return null;
    const tipo = lettere(b, i, 4), n = v.getUint32(i + 4, true), fine = i + 8 + n + (n & 1); if (i + 8 + n > b.length) return null;
    if (tipo === "EXIF") { const d = b.subarray(i + 8, i + 8 + n); dritta = verso(lettere(d, 0, 6) === "Exif\0\0" ? d.subarray(6) : d); }
    else if (["VP8 ", "VP8L", "VP8X", "ALPH", "ICCP"].includes(tipo) && (tipo !== "VP8X" || n === 10)) { const p = new Uint8Array(8 + n + (n & 1)); p.set(b.subarray(i, i + 8 + n)); if (tipo === "VP8X") estesa = out.length; out.push(p); }
    i = fine;
  }
  /* un'immagine animata non ha un disegno suo, solo fotogrammi con altri blocchi dentro: non esce */
  if (!out.some((p) => /^VP8[ L]$/.test(lettere(p, 0, 4)))) return null;
  if (estesa >= 0) out[estesa][8] &= ~0x0c;   // non dichiara più EXIF né XMP
  if (dritta !== 1 && estesa >= 0) { const t = soloVerso(dritta), p = new Uint8Array(8 + t.length); p.set([0x45, 0x58, 0x49, 0x46, t.length, 0, 0, 0]); p.set(t, 8); out[estesa][8] |= 0x08; out.push(p); }
  const corpo = unisci(out); if (!corpo) return null;
  const testa = new Uint8Array(12); testa.set(b.subarray(0, 12)); new DataView(testa.buffer).setUint32(4, 4 + corpo.length, true);
  return unisci([testa, corpo]);
}

function gif(b: Uint8Array): Uint8Array | null {
  const tavola = (x: number) => x & 0x80 ? 3 * 2 ** ((x & 7) + 1) : 0;
  let i = 13 + tavola(b[10]); if (i > b.length) return null;
  const out: Pezzo[] = [b.subarray(0, i)]; let visto = false;
  const blocchi = (j: number) => { while (j < b.length && b[j]) j += b[j] + 1; return j < b.length ? j + 1 : -1; };
  while (i < b.length) {
    if (b[i] === 0x3b || out.length > MAX_PEZZI) break;
    if (b[i] === 0x21) { const f = blocchi(i + 2); if (f < 0) return null; if (b[i + 1] === 0xf9 && f - i === 8) out.push(b.subarray(i, f)); i = f; }   // resta solo la trasparenza: via commenti, testi e dati dei programmi
    else if (b[i] === 0x2c) { if (i + 10 > b.length) return null; const f = blocchi(i + 11 + tavola(b[i + 9])); if (f < 0) return null; out.push(b.subarray(i, f)); i = f; visto = true; }
    else return null;
  }
  return visto ? unisci([...out, new Uint8Array([0x3b])]) : null;
}

/** I byte dell'immagine senza altro dentro, col suo tipo vero (dai primi byte, non da quello dichiarato). */
export function byteImmagine(b: Uint8Array): { tipo: string; byte: Uint8Array } | null {
  const fatto = (tipo: string, byte: Uint8Array | null) => byte ? { tipo, byte } : null;
  if (b.length < 16) return null;
  if (b[0] === 0xff && b[1] === 0xd8) return fatto("image/jpeg", jpeg(b));
  if (lettere(b, 0, 8) === "\x89PNG\r\n\x1a\n") return fatto("image/png", png(b));
  if (lettere(b, 0, 4) === "RIFF" && lettere(b, 8, 4) === "WEBP") return fatto("image/webp", webp(b));
  if (/^GIF8[79]a$/.test(lettere(b, 0, 6))) return fatto("image/gif", gif(b));
  return null;
}
/** Da `data:image/…;base64,…` alla stessa immagine senza metadati, o null. */
export function immaginePulita(url: string): string | null {
  try {
    const s = atob(url.slice(url.indexOf(",") + 1)), b = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i);
    const r = byteImmagine(b); if (!r) return null;
    let t = ""; for (let i = 0; i < r.byte.length; i += 0x8000) t += String.fromCharCode(...r.byte.subarray(i, i + 0x8000));
    return "data:" + r.tipo + ";base64," + btoa(t);
  } catch { return null; }
}
