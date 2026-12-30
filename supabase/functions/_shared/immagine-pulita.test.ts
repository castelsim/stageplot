// deno test supabase/functions/_shared/immagine-pulita.test.ts
// Le immagini senza metadati: posizione, commenti e dati nascosti non restano in nessun formato; i dati dell'immagine restano identici.
import { assert, assertEquals } from "jsr:@std/assert@1";
import { byteImmagine, immaginePulita } from "./immagine-pulita.ts";

const S = (s: string) => Uint8Array.from(s, (c) => c.charCodeAt(0)), T = (b: Uint8Array) => Array.from(b, (c) => String.fromCharCode(c)).join("");
const due = (n: number) => String.fromCharCode(n >> 8, n & 255), quattro = (n: number) => String.fromCharCode(n & 255, (n >> 8) & 255, (n >> 16) & 255, n >>> 24);
const tiff = (verso: number, coda = "GPS 45.67 SEGRETO") => "MM\0*\0\0\0\x08\0\x01\x01\x12\0\x03\0\0\0\x01" + due(verso) + "\0\0\0\0\0\0" + coda;
const seg = (m: number, x: string) => "\xff" + String.fromCharCode(m) + due(x.length + 2) + x;
const scan = seg(0xda, "\x01\x01\0\0?\0") + "dati\xff\0ancora\xff\xd0fine", tabelle = seg(0xdb, "tabella") + seg(0xc0, "misure");
const JPG = (extra = "", coda = "") => "\xff\xd8" + seg(0xe0, "JFIF\0\x01\x01\0\0\x01\0\x01\0\0") + extra + tabelle + scan + "\xff\xd9" + coda;
const pulito = (s: string) => { const r = byteImmagine(S(s)); return r && { tipo: r.tipo, t: T(r.byte) }; };

Deno.test("JPEG: via EXIF, XMP, IPTC, commenti, anteprime e ciò che sta dopo la fine; resta solo il verso", () => {
  const sporco = seg(0xe1, "Exif\0\0" + tiff(6)) + seg(0xe1, "http://ns.adobe.com/xap/1.0/\0SEGRETO") + seg(0xed, "Photoshop SEGRETO") + seg(0xfe, "SEGRETO") + seg(0xe2, "MPF\0SEGRETO") + seg(0xe5, "SEGRETO"), r = pulito(JPG(sporco, "SEGRETO video"));
  assert(r); assertEquals(r.tipo, "image/jpeg"); assert(!/SEGRETO|GPS|adobe/.test(r.t));
  assert(r.t.includes(tabelle + scan + "\xff\xd9") && r.t.endsWith("\xff\xd9"), "i dati dell'immagine sono gli stessi byte"); assertEquals(r.t.split("Exif").length, 2); assert(r.t.includes(tiff(6, "")));
  assertEquals(pulito(JPG(seg(0xe1, "Exif\0\0" + tiff(1))))?.t, JPG(), "dritta: niente EXIF"); assertEquals(pulito(JPG(seg(0xe1, "Exif\0\0" + tiff(99))))?.t, JPG());
  assert(pulito(JPG(seg(0xe2, "ICC_PROFILE\0colori")))?.t.includes("ICC_PROFILE"), "i colori restano");
  const mini = pulito("\xff\xd8" + seg(0xe0, "JFIF\0\x01\x01\0\0\x01\0\x01\x01\x01SEGRETO") + tabelle + scan + "\xff\xd9"); assertEquals(mini?.t, JPG(), "l'anteprima della testata si svuota");
  const progressiva = JPG().replace("\xff\xd9", seg(0xfe, "SEGRETO") + scan + "\xff\xd9"); assertEquals(pulito(progressiva)?.t, JPG().replace("\xff\xd9", scan + "\xff\xd9"), "anche fra una passata e l'altra");
  for (const x of ["\xff\xd8" + tabelle + "\xff\xd9SEGRETO", "\xff\xd8\xff\xe1\xff\xffSEGRETO        ", "\xff\xd8SEGRETO senza segni", JPG(seg(0xf5, "SEGRETO"))]) assertEquals(pulito(x), null);
});
Deno.test("PNG: solo i blocchi che servono a vederla", () => {
  const b = (t: string, x: string) => "\0\0" + due(x.length) + t + x + "crc!", testa = "\x89PNG\r\n\x1a\n" + b("IHDR", "misure"), fine = b("IDAT", "dati") + b("IEND", "");
  assertEquals(pulito(testa + b("eXIf", tiff(1)) + b("iCCP", "SEGRETO") + b("tEXt", "SEGRETO") + b("iTXt", "SEGRETO") + b("zTXt", "SEGRETO") + b("tIME", "SEGRETO") + b("gAMA", "g") + b("prVt", "SEGRETO") + fine + "SEGRETO"), { tipo: "image/png", t: testa + b("gAMA", "g") + fine });
  assertEquals(pulito(testa + b("IDAT", "dati")), null, "senza fine non si sa che cosa c'è");
});
Deno.test("WebP: via EXIF e XMP, e la testata non li dichiara più; animata = non esce", () => {
  const b = (t: string, x: string) => t + quattro(x.length) + x + (x.length & 1 ? "\0" : ""), file = (x: string) => "RIFF" + quattro(x.length + 4) + "WEBP" + x, x8 = (f: number) => b("VP8X", String.fromCharCode(f) + "\0\0\0\x01\0\0\x01\0\0");
  assertEquals(pulito(file(x8(0x2c) + b("ICCP", "col") + b("VP8 ", "dati") + b("EXIF", tiff(1)) + b("XMP ", "SEGRETO") + b("BOH ", "SEGRETO")) + "SEGRETO"), { tipo: "image/webp", t: file(x8(0x20) + b("ICCP", "col") + b("VP8 ", "dati")) });
  const girata = pulito(file(x8(0x0c) + b("VP8 ", "dati") + b("EXIF", "Exif\0\0" + tiff(8)))); assertEquals(girata?.t, file(x8(0x08) + b("VP8 ", "dati") + b("EXIF", tiff(8, ""))));
  assertEquals(pulito(file(b("VP8L", "dati!"))), { tipo: "image/webp", t: file(b("VP8L", "dati!")) });
  for (const x of [file(x8(2) + b("ANIM", "123456") + b("ANMF", "SEGRETO")), file(b("EXIF", "SEGRETO.")), file("VP8 \xff\xff\0\0corto")]) assertEquals(pulito(x), null);
});
Deno.test("GIF: via commenti, testi e dati dei programmi; la trasparenza resta", () => {
  const testa = "GIF89a\x01\0\x01\0\x80\0\x00123456", blocco = (x: string) => String.fromCharCode(x.length) + x + "\0", img = ",\0\0\0\0\x01\0\x01\0\0\x02" + blocco("dati"), tr = "!\xf9" + blocco("abcd");
  assertEquals(pulito(testa + "!\xfe" + blocco("SEGRETO") + "!\xff" + blocco("XMP SEGRETO") + tr + img + ";SEGRETO"), { tipo: "image/gif", t: testa + tr + img + ";" });
  for (const x of [testa + ";", testa + "SEGRETO", testa + "!\xfe\x20SEGRETO"]) assertEquals(pulito(x), null);
});
Deno.test("campi di lunghezza fissa senza testo in coda; un file di soli pezzi minimi si ferma", () => {
  const b = (t: string, x: string) => "\0\0" + due(x.length) + t + x + "crc!", testa = "\x89PNG\r\n\x1a\n" + b("IHDR", "misure"), fine = b("IDAT", "dati") + b("IEND", "");
  assertEquals(pulito(testa + b("pHYs", "123456789SEGRETO") + b("gAMA", "gggg") + fine)?.t, testa + b("gAMA", "gggg") + fine); assertEquals(pulito(testa + b("IDAT", "dati") + b("IEND", "SEGRETO")), null);
  assertEquals(pulito(JPG(seg(0xee, "Adobe1234567SEGRETO")))?.t, JPG()); assertEquals(pulito(JPG(seg(0xee, "Adobe1234567")))?.t, JPG(seg(0xee, "Adobe1234567")), "il segno di Adobe serve ai colori");
  const gif = "GIF89a\x01\0\x01\0\0\0\0", img = ",\0\0\0\0\x01\0\x01\0\0\x02\x04dati\0"; assertEquals(pulito(gif + "!\xf9\x0bSEGRETO GPS\0" + img + ";")?.t, gif + img + ";");
  for (const x of [gif + img.repeat(25_000) + ";", testa + b("IDAT", "").repeat(25_000) + fine, "\xff\xd8" + seg(0xdb, "").repeat(25_000) + tabelle + scan + "\xff\xd9"]) assertEquals(pulito(x), null);
  const v = "VP8 " + quattro(0), w = "RIFF" + quattro(8 * 25_000 + 4) + "WEBP" + v.repeat(25_000); assertEquals(pulito(w), null);
});
Deno.test("dal testo dell'app: tipo vero, altri formati e testo guasto non escono; anche un file grande", () => {
  assertEquals(immaginePulita("data:image/png;base64," + btoa(JPG(seg(0xfe, "SEGRETO")))), "data:image/jpeg;base64," + btoa(JPG()));
  for (const x of ["", "data:image/png;base64,", "data:image/png;base64,###", "data:image/png;base64," + btoa("<svg>SEGRETO</svg>    "), "data:image/png;base64," + btoa("\0\0\0\x20ftypheic SEGRETO")]) assertEquals(immaginePulita(x), null, x);
  const grande = JPG().replace("dati", "d".repeat(3_000_000)); assertEquals(immaginePulita("data:image/jpeg;base64," + btoa(grande)), "data:image/jpeg;base64," + btoa(grande));
});
