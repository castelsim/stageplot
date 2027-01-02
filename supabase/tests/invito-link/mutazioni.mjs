// Ogni regola della 0169 rotta di proposito deve far diventare rosso il banco. Uso: node supabase/tests/invito-link/mutazioni.mjs  (serve Docker; PARTE=1/3 per dividere)
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const QUI = fileURLToPath(new URL(".", import.meta.url)), MIG = join(QUI, "../../migrations"), F = "0169_condivisi_link.sql";
const ROTTURE = [
  ["chi guarda col link deve essere in prova", "and (c.link or public.cnd_attivo_per(p_utente)))", "and public.cnd_attivo_per(p_utente))"],
  ["chi guarda per indirizzo non deve più essere in prova", "and (c.link or public.cnd_attivo_per(p_utente)))", ")"],
  ["il titolare spento non conta", "if not found or c.deleted_at is not null or c.stato in ('tolto', 'rifiutato') or not public.cnd_attivo_per(c.titolare) then return jsonb_build_object('ok', false, 'errore', 'non_valido'); end if;\n  if p_uid = c.titolare", "if not found or c.deleted_at is not null or c.stato in ('tolto', 'rifiutato') then return jsonb_build_object('ok', false, 'errore', 'non_valido'); end if;\n  if p_uid = c.titolare"],
  ["il titolare accetta il proprio", "if c.titolare = p_uid then return jsonb_build_object('ok', false, 'errore', 'tuo'); end if;", ""],
  ["senza indirizzo confermato", "where u.id = p_uid and u.email_confirmed_at is not null;", "where u.id = p_uid;"],
  ["si accetta dopo la scadenza", "if c.stato = 'scaduto' or c.scade_il <= now() then return jsonb_build_object('ok', false, 'errore', 'scaduto'); end if;\n  -- chi è già", "if c.stato = 'scaduto' then return jsonb_build_object('ok', false, 'errore', 'scaduto'); end if;\n  -- chi è già"],
  ["annullato resta buono", "c.deleted_at is not null or c.stato in ('tolto', 'rifiutato') or not public.cnd_attivo_per(c.titolare) then return jsonb_build_object('ok', false, 'errore', 'non_valido'); end if;\n  if c.titolare", "c.deleted_at is not null or not public.cnd_attivo_per(c.titolare) then return jsonb_build_object('ok', false, 'errore', 'non_valido'); end if;\n  if c.titolare"],
  ["il già dentro consuma il link", "if exists (select 1 from public.stageplot_condivisi y where y.project_id = v_prog and y.user_id = p_uid and y.stato = 'attivo') then return jsonb_build_object('ok', true, 'progetto', v_prog); end if;", ""],
  ["l'invito per indirizzo resta aperto", "and y.email = v_mail and y.stato in ('invitato', 'attivo') returning y.id)", "and y.email = v_mail and y.stato = 'attivo' returning y.id)"],
  ["due insieme senza lucchetto", "  perform pg_advisory_xact_lock(hashtextextended('cnd:' || v_prog::text, 0));\n  select x.id, x.stato, x.user_id, x.scade_il, p.user_id as titolare, p.deleted_at into c", "  select x.id, x.stato, x.user_id, x.scade_il, p.user_id as titolare, p.deleted_at into c"],
  ["sette giorni diventano trenta", "now() + interval '7 days')\n    returning", "now() + interval '30 days')\n    returning"],
  ["il tetto dei 20 salta", "c.stato in ('invitato', 'attivo')) >= 20", "c.stato in ('invitato', 'attivo')) >= 200"],
  ["si copia quello di un altro", "where x.id = p_id and x.link and p.user_id = p_uid and p.deleted_at is null;", "where x.id = p_id and x.link and p.deleted_at is null;"],
  ["si crea sul concerto di un altro", "where p.id = p_progetto and p.user_id = p_uid and p.deleted_at is null) then", "where p.id = p_progetto and p.deleted_at is null) then"],
  ["le porte aperte al browser", "execute format('revoke all on function %s from public, anon, authenticated', f.firma);", "execute format('grant execute on function %s to authenticated', f.firma);"],
  ["il link può proporre", "check (not link or livello = 'guarda');", "check (true);"],
  ["l'app vede gli inviti in attesa", "and y.scade_il > now() and not y.link);", "and y.scade_il > now());"],
  ["il nome dato all'app si perde", "then coalesce(y.etichetta, public.cnd_titolare(y.user_id) ->> 'nome') end,", "then public.cnd_titolare(y.user_id) ->> 'nome' end,"],
  ["account cancellato: il nome resta", "new.email := null; new.etichetta := null; new.codice_impronta := null;", "new.email := null;"],
  ["dopo un mese il nome resta", "set email = null, user_id = null, etichetta = null, codice_impronta = null\n", "set email = null, user_id = null\n"],
  ["usato diventa scaduto", "if c.stato in ('attivo', 'uscito') then return jsonb_build_object('ok', true, 'stato', 'usato'); end if;", ""],
  ["il concerto esce prima dell'accesso", "return jsonb_build_object('ok', true, 'stato', 'aperto', 'parti', to_jsonb(c.parti));", "return jsonb_build_object('ok', true, 'stato', 'aperto', 'parti', to_jsonb(c.parti), 'progetto', c.project_id);"],
];
const [n, di] = (process.env.PARTE || "1/1").split("/").map(Number);
const originale = readFileSync(join(MIG, F), "utf8");
const dir = mkdtempSync(join(tmpdir(), "invito-link-mut-"));
cpSync(MIG, dir, { recursive: true });
let male = 0;
for (const [i, [nome, a, b]] of ROTTURE.entries()) {
  if (i % di !== n - 1) continue;
  if (originale.split(a).length !== 2) { console.log("NON APPLICABILE " + nome); male++; continue; }
  writeFileSync(join(dir, F), originale.replace(a, () => b));
  const r = spawnSync("sh", [join(QUI, "banco.sh")], { env: { ...process.env, M: dir, SOLO_SQL: "1" }, encoding: "utf8" });
  const rossa = r.status !== 0 || !/INVITO_LINK_SQL_OK/.test(r.stdout);
  console.log((rossa ? "rossa      " : "SOPRAVVIVE ") + nome);
  if (!rossa) male++;
}
rmSync(dir, { recursive: true, force: true });
if (male) { console.error(male + " rotture non colte"); process.exit(1); }
console.log("INVITO_LINK_MUTAZIONI_OK");
