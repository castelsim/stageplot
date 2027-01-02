#!/usr/bin/env bash
# Giro dei banchi di prova nel browser per le PULL REQUEST (23/12/2026). Lo lancia .github/workflows/e2e-browser.yml; in locale:
#   REVIEW_DIR=<cartella con playwright> bash test/e2e-esporta/ci.sh
#
# PERCHÉ: questi banchi sono nati «fuori dalla CI» (hanno bisogno di Chromium e di Playwright, che stanno fuori dal repo) e per questo, il 23/12,
# cinque erano rossi su `main` da 3-10 giorni senza che nessuno se ne accorgesse (alternative, m3, primopasso, scarica-link, prova).
# Qui girano in parallelo (3 alla volta: sono lenti per le attese, non per il processore) e il passo è rosso se ne cade anche uno solo.
# Ogni banco usa una copia dell'albero servita come https://stageplot.it, con la rete esterna bloccata e solo dati finti.
#
# Per aggiungere un banco: ha `process.exit(ko ? 1 : 0)`, importa `./comune.mjs`, non tocca la rete e non scrive fuori da $TMPDIR.
set -u
cd "$(dirname "$0")/../.."
# Di serie: i sei che erano rossi o coprono la barra e il telefono, più i banchi brevi (≤ 70 s). Misurati il 23/12 sul Mac: ≈ 570 s di banco in
# totale, ≈ 200 s con 3 alla volta. Restano fuori (100-135 s l'uno: finestra-ui, matrice, invitocasa, pulsanti, sagoma, schermi, esporta-semplice; tacca solo a mano: emula gli inset via CDP):
# si lanciano con E2E_TUTTI=1 (anche dal pulsante «Run workflow», input «tutti»). m3-progetti vuole i progetti veri del collaudo: solo sul Mac.
BASE="alternative m3 primopasso scarica-link prova intestazione mobile-esporta ui2-telefono primopasso2 importa pronto correzioni ricerca scala-inspector quota15 tabelle wedge-taglie margine-pdf inglese tavola-testata tavola-finestre tavola-pannello tavola-avvisi tavola-liste ritocchi tavola-selezione tavola-colonna"
LUNGHI="finestra-ui matrice invitocasa pulsanti sagoma schermi esporta-semplice"
BASE="$BASE icone-dopo"   # icons.js lento, bloccato o troncato (27/12/2026)
BASE="$BASE mcp-disegni"   # sagome del controllo dei nomi del connettore MCP uguali ai disegni dell'app (28/12/2026)
BASE="$BASE pagina-selettore"   # «‹ Pag 2/2 ›» intero sotto l'anteprima (28/12/2026)
BASE="$BASE registro-server"   # «Chi ha quale versione» contro le funzioni SQL vere, in memoria (28/12/2026)
BASE="$BASE tastiera"   # scorciatoie: menu e finestre aperti, ⌘Z nei campi, progetto bloccato, Spazio (28/12/2026)
BASE="$BASE invii-riquadro"   # il riquadro «L'hai mandato a qualcuno?» se ne va da solo, toccando altrove, con Chiudi ed Esc (29/12/2026)
BASE="$BASE avvisi-chiudi"   # «Chiudi» in parole negli avvisi che avevano la sola ✕ (29/12/2026)
BASE="$BASE linguetta-produzione"   # «Produzione» c’è da qualunque strada si apra il progetto, e sparisce sul progetto nuovo (30/12/2026)
BASE="$BASE condividi-foglio"   # dal telefono il foglio della Produzione si condivide, la casella di sezione prende tutte le righe (2/1/2027)
BASE="sola-lettura $BASE"   # chi può solo guardare (e progetto bloccato, versione chiusa) non cambia il palco con nessun gesto (31/12/2026). In TESTA: è il più lungo, se parte per ultimo allunga il job
if [ "${E2E_TUTTI:-0}" = "1" ]; then BASE="$BASE $LUNGHI"; fi
BANCHI=(${E2E_BANCHI:-$BASE})
OUT="${TMPDIR:-/tmp}/e2e-esporta-ci"; rm -rf "$OUT"; mkdir -p "$OUT"
export E2E_SOLO_CHROMIUM=1   # in CI c'è solo Chromium (scala-inspector prova anche WebKit sul Mac)
export LARGHEZZE="${LARGHEZZE:-1024,1100,1180,1366,1440,1920}"   # intestazione: 6 larghezze (le 15 complete durano 3-4 minuti)

giro() {
  local b="$1" s e c
  s=$(date +%s)
  node "test/e2e-esporta/$b.mjs" > "$OUT/$b.txt" 2>&1; c=$?
  e=$(date +%s)
  echo "$c $((e - s)) $b" > "$OUT/$b.esito"
}
export -f giro; export OUT
printf '%s\n' "${BANCHI[@]}" | xargs -P "${E2E_PARALLELI:-3}" -I{} bash -c 'giro {}'

rosso=0
for b in "${BANCHI[@]}"; do
  read -r c sec _ < "$OUT/$b.esito" 2>/dev/null || { c=99; sec=0; }
  if [ "$c" = "0" ]; then echo "ok    $b (${sec}s)"; else
    rosso=1; echo "ROSSO $b (uscita $c, ${sec}s) — righe che non tornano:"
    grep -E "✗|KO|Error|Timeout" "$OUT/$b.txt" | head -12 | sed 's/^/        /'
  fi
done
exit $rosso
