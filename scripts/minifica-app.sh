#!/usr/bin/env bash
# L7.4 (23/12/2026): minifica app.js SOLO per il deploy. Toglie spazi e commenti (--minify-whitespace), NON rinomina niente:
# i nomi globali usati dagli onclick dell'HTML e da window.* restano uguali. Il file del repo non cambia (i test ne leggono il testo).
# Uso:  scripts/minifica-app.sh <cartella-di-uscita>   → <cartella>/app.js (minificato) e <cartella>/app.js.map (source map)
# esbuild è a versione E hash fissati (scripts/esbuild-deploy/package-lock.json, installato con `npm ci --ignore-scripts`).
set -euo pipefail
RADICE="$(cd "$(dirname "$0")/.." && pwd)"
USCITA="${1:?uso: scripts/minifica-app.sh <cartella-di-uscita>}"
ESB="$RADICE/scripts/esbuild-deploy"
if [ ! -x "$ESB/node_modules/.bin/esbuild" ]; then
  npm ci --prefix "$ESB" --ignore-scripts --no-audit --no-fund >&2
fi
VERSIONE="$("$ESB/node_modules/.bin/esbuild" --version)"
[ "$VERSIONE" = "0.28.2" ] || { echo "esbuild $VERSIONE: atteso 0.28.2" >&2; exit 1; }
mkdir -p "$USCITA"
cp "$RADICE/app.js" "$USCITA/app.js"
# dentro la cartella di uscita: la source map cita «app.js», non un percorso del Mac o del runner
( cd "$USCITA" && "$ESB/node_modules/.bin/esbuild" app.js --minify-whitespace --charset=utf8 --sourcemap=external --outfile=app.js --allow-overwrite --log-level=warning )
echo "app.js minificato: $(wc -c < "$USCITA/app.js") byte, gzip $(gzip -6c "$USCITA/app.js" | wc -c) byte (esbuild $VERSIONE)" >&2
