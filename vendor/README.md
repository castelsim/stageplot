# vendor/

Dipendenze di terzi self-hosted (audit S4): servite da stageplot.it, non da CDN esterni.
Elimina la dipendenza runtime da terzi (rischio supply-chain + privacy) e permette una CSP
più stretta (niente `cdn.jsdelivr.net` in `script-src`).

## supabase.min.js

- **Pacchetto:** `@supabase/supabase-js` (build UMD)
- **Versione:** 2.110.0
- **Fonte:** https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.110.0/dist/umd/supabase.min.js
- **Scaricato:** 2026-07-02
- **SHA-256:** `fdd149b3183cbc9b80e622a85d8960267a2160cc94d978bc19367f35e4041b87`

### Come aggiornare (manuale, volutamente)

Gli aggiornamenti sono manuali per scelta: nessuna nuova versione entra in produzione da sola.

```
curl -sL "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.<NUOVA>/dist/umd/supabase.min.js" -o vendor/supabase.min.js
shasum -a 256 vendor/supabase.min.js   # aggiorna l'hash qui sopra
```

Dopo l'aggiornamento: `node build.mjs` e ritestare login + salvataggio cloud nel browser.

## qrcode.min.js

Generazione **locale** del QR nella modale Condividi (prima era `api.qrserver.com`: l'URL di
condivisione — token incluso — veniva inviato a un servizio terzo). Caricata **on-demand** alla
prima apertura della modale da `loadQrLib()`.

- **Pacchetto:** `qrcode-generator` (Kazuhiko Arase, MIT)
- **Versione:** 1.4.4
- **Fonte:** https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/qrcode.min.js
- **Scaricato:** 2026-07-02 (rimossa la riga `sourceMappingURL` finale: puntava a jsdelivr)
- **SHA-256:** `d58d7bd2bec6b3fb587b15b3c98c762e23ec0063da38633334f6aece37206ed6`

### Come aggiornare

```
curl -sL "https://cdn.jsdelivr.net/npm/qrcode-generator@1.<NUOVA>/qrcode.min.js" -o vendor/qrcode.min.js
# rimuovere l'eventuale riga sourceMappingURL, poi:
shasum -a 256 vendor/qrcode.min.js   # aggiorna l'hash qui sopra
```

Dopo: ritestare "Condividi → Mostra QR" nel browser (con e senza login).

## clipper.min.js

Le operazioni **Unisci in una forma / Sottrai / Interseca** di «Crea elemento» (Contorni, Piano 2, 20/10/2026).
Caricata **on-demand** al primo uso da `custCaricaClipper()` (come `loadQrLib()`), nel precache di `sw.js`.
Scelta perché lavora a coordinate **intere** (algoritmo di Vatti): niente errori di virgola mobile sui casi degeneri.

- **Pacchetto:** `clipper-lib` (Angus Johnson, port JavaScript di Timo; Boost Software License 1.0; dentro, JSBN di Tom Wu)
- **Versione:** 6.4.2 (`ClipperLib.version` = `6.4.2.2`)
- **Fonte:** https://cdn.jsdelivr.net/npm/clipper-lib@6.4.2/clipper.min.js (minificazione automatica di jsDelivr di `clipper.js`)
- **Scaricato:** 2026-10-20. Il file minificato non ha l'intestazione con la licenza e ha una riga `sourceMappingURL` finale
  (puntava a jsDelivr): la riga è **tolta** e in cima è **rimessa l'intestazione** di
  https://cdn.jsdelivr.net/npm/clipper-lib@6.4.2/clipper.js (righe 1–65: copyright e licenza, che la Boost chiede di tenere).
- **SHA-256** (della nostra copia, non di quella di jsDelivr: i file minificati al volo possono cambiare):
  `1b0a942d1e924f474ff0f04db219fd091a2526eb7c1094100a58536e543e1132`

### Come aggiornare

```
curl -sL "https://cdn.jsdelivr.net/npm/clipper-lib@<VERSIONE>/clipper.min.js" -o /tmp/c/clipper.min.js
curl -sL "https://cdn.jsdelivr.net/npm/clipper-lib@<VERSIONE>/clipper.js" -o /tmp/c/clipper.js
# intestazione di clipper.js (fino alla riga prima di "(function ()") + clipper.min.js SENZA la riga sourceMappingURL:
{ sed -n '1,/^(function ()/p' /tmp/c/clipper.js | sed '$d'; grep -v sourceMappingURL /tmp/c/clipper.min.js; } > vendor/clipper.min.js
shasum -a 256 vendor/clipper.min.js   # aggiorna l'hash qui sopra (il test di engines lo confronta)
```

Dopo: `node test/engines.test.mjs` (le booleane girano sulla libreria vera nel sandbox) e una prova nel browser.

## pdf.min.js

Librerie per l'export PDF, **estratte dal monolite** (erano inline in `index.html`, ~449 KB parsati
a ogni avvio) e caricate **on-demand al primo export** da `loadJsPDF()` (audit P1). Bundle unico:
jsPDF prima, svg2pdf.js dopo (dipende da jsPDF).

- **Pacchetti:** `jspdf` 4.2.1 (MIT) + `svg2pdf.js` 2.9.0 (MIT) (concatenati)
- **Fonte:** `npm pack` → `dist/jspdf.umd.min.js` e `dist/svg2pdf.umd.min.js`. Tolte le righe `sourceMappingURL`
  (puntavano a file che non pubblichiamo); davanti a svg2pdf è **rimessa la licenza** del pacchetto, che il file
  minificato 2.9.0 non porta.
- **Aggiornato:** 2026-12-07 (prima: jsPDF 2.5.1 + svg2pdf.js 2.2.3)
- **SHA-256:** `1efef1d37b992c95f1cbc6e0c95f0f96ece1b39000d64b306d677a395dba710b`

> Nota: l'export PDF richiede che `/vendor/pdf.min.js` sia raggiungibile (lo è su stageplot.it).
> Un `index.html` aperto isolato da `file://` offline non potrà esportare in PDF (l'editing sì).

### Come aggiornare

```
npm pack jspdf@<NUOVA> svg2pdf.js@<NUOVA>      # in una cartella vuota, poi scompattare ognuno nella sua
{ echo '/* jsPDF <V> + svg2pdf.js <V> — self-hosted, caricato on-demand al primo export (audit P1). Vedi vendor/README.md */'
  grep -v '^//# sourceMappingURL=' <jspdf>/package/dist/jspdf.umd.min.js; echo
  echo '/**'; echo ' * svg2pdf.js <V>'; sed 's/^/ * /; s/ *$//' <svg2pdf>/package/LICENSE; echo ' */'
  grep -v '^//# sourceMappingURL=' <svg2pdf>/package/dist/svg2pdf.umd.min.js; } > vendor/pdf.min.js
shasum -a 256 vendor/pdf.min.js   # aggiorna l'hash qui sopra (il test di engines lo confronta)
```

Dopo: `node test/engines.test.mjs`, **confronto dei PDF prima/dopo** nel browser (disegno, liste, palco per esterni,
planimetria, ripiego raster) e bump della cache in `sw.js` se è un aggiornamento di sicurezza.

### Vulnerabilità chiuse il 2026-12-07

jsPDF 4.2.1 chiude gli avvisi pubblicati dal 2023 al 2026-12-07 per `jspdf` (elenco: https://github.com/parallax/jsPDF/security/advisories),
fra cui CVE-2025-29907 (ReDoS da data-URL, l'unica già annotata qui), CVE-2025-57810, CVE-2026-24133 e CVE-2026-25535
(blocco da immagini preparate). L'app usa solo `addImage` e `output`/`save`: non usa `addJS`, AcroForm, annotazioni,
`html()` né le opzioni `*newwindow` degli altri avvisi.

Restano comunque le due barriere sulla planimetria (difesa in profondità): il `_dataUrl` è sempre prodotto da
`canvas.toDataURL`, e `safeVenueDataUrl` impone l'allowlist `^data:image/(png|jpe?g|webp|gif);base64,…`.

## pdfjs/ (pdf.min.mjs + pdf.worker.min.mjs)

Importa un **PDF come sfondo della Planimetria** (19/11/2026): la pagina scelta si disegna in un canvas e da lì
segue la strada delle immagini (ricompressione, scala a 2 punti, opacità, rotazione). Il PDF **non** viene salvato
né caricato altrove: resta nel browser, nel progetto entra solo l'immagine. Caricata **on-demand** al primo PDF
da `venueCaricaPdfJs()` (`<script type="module">`: si pubblica su `globalThis.pdfjsLib`); non è nel precache (1,8 MB):
il service worker la tiene dopo il primo uso, offline da lì. La CSP non cambia: script e worker (modulo) sono di
`'self'` (`worker-src` ricade su `script-src`); `isEvalSupported:false` resta, perché la CSP non ha `'unsafe-eval'`.

- **Pacchetto:** `pdfjs-dist` (Mozilla, Apache License 2.0; testo in `vendor/pdfjs/LICENSE.txt`)
- **Versione:** 4.10.38, build **legacy** (per i browser non recentissimi)
- **Fonte:** `npm pack pdfjs-dist@4.10.38` → `legacy/build/pdf.min.mjs` e `legacy/build/pdf.worker.min.mjs`, senza modifiche
- **Aggiornato:** 2026-12-07 (prima: 3.11.174)
- **SHA-256 `pdf.min.mjs`:** `44ec6f011027ee77791386b66c14876a5fc29e20bf0433c07c6726fff7212b72`
- **SHA-256 `pdf.worker.min.mjs`:** `bd88805178a26c729db8c0107a5b630cb900ec070f4d8c7529a3e45530afd41d`
- **Avvisi:** chiude CVE-2024-4367 (GHSA-wgrm-67xf-hhpq, corretta dalla 4.2.67). CVE-2026-16633 (GHSA-hq66-cqwq-w95j)
  riguarda le versioni **dalla 5.6.83** alla 6.2.107: la 4.x ne è fuori.
- **Perché non la 6.x:** chiede Chrome 125 / Safari 18 anche nella build legacy (FAQ di pdf.js), e toglie `destroy()`
  sul documento. Salendo di ramo, andare **almeno alla 6.2.108**.

### Come aggiornare

```
npm pack pdfjs-dist@<NUOVA>      # in una cartella vuota
cp package/legacy/build/pdf.min.mjs package/legacy/build/pdf.worker.min.mjs vendor/pdfjs/ && cp package/LICENSE vendor/pdfjs/LICENSE.txt
shasum -a 256 vendor/pdfjs/*.mjs   # aggiorna gli hash qui sopra
```

Libreria e worker devono essere **la stessa versione**; i nomi dei file sono gli stessi fra una versione e l'altra,
quindi va alzata la cache in `sw.js` (se no può uscire libreria nuova con worker vecchio). Dopo: provare nel browser
un PDF a una pagina, uno a più pagine, uno con password.

## barlow/ (carattere della veste «Tavola», lotto 3)

- **Famiglia:** Barlow 1.208, pesi 400 · 500 · 600 · 700 (woff2)
- **Licenza:** SIL Open Font License 1.1 (`barlow/OFL.txt`), senza Reserved Font Name
- **Fonte:** repository ufficiale https://github.com/jpt/barlow (`fonts/woff2/`), scaricato il 2026-12-25
- **SHA-256:**
  - `Barlow-Bold.woff2`: `5c5c34f0624bf0b164412db94dac2aee11defccc6f374d426501218ab097a01c`
  - `Barlow-Medium.woff2`: `026d66f2f95c28f8da01f432139c3d68c2f0b96961a3e3a7ccb884e7f640aaba`
  - `Barlow-Regular.woff2`: `2904d763039d78176366e8e32c2c8cebecf2da19e249a7c077cd8c8a736c5cd4`
  - `Barlow-SemiBold.woff2`: `444b951177325b7a2f1ee61412a0d66c04d0e1ee438ef14430025f1b128d557f`
  - `OFL.txt`: `186d750eb496a4c17a76385f82be6aea2ac1cf2de074a811d63786cf374ea73f`
- Il browser scarica solo i pesi usati, e solo con la veste accesa (`@font-face` in `src/veste-tavola.css`); il service worker li tiene in cache come il resto di `vendor/`.
