// Rotture provocate: ognuna guasta una protezione in una COPIA di `supabase/` e il banco deve diventare rosso. Prima si controlla che la copia intatta sia verde.
// Uso: node supabase/tests/proposte/mutazioni.mjs   (serve Docker e Deno)   ·   PARTE=0/4 fa solo un quarto delle rotture (in CI vanno in parallelo)
import { spawnSync } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const base = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const SQL = "migrations/0167_proposte.sql", PURE = "functions/_shared/proposte.ts", PORTA = "functions/_shared/proposte-porta.ts";
/* [nome, file, testo com'è, testo guasto] — il testo «com'è» deve esserci, altrimenti la rottura non prova niente ed è rossa lei */
const ROTTURE = [
  ["prp_applica aperta a chiunque sia entrato", SQL, "if f.proname in ('prp_elenco',", "if f.proname in ('prp_applica', 'prp_elenco',"],
  ["un guardiano propone", SQL, "if c.livello <> 'propone' then", "if false then", true],   // il controllo sta in due funzioni: via tutti e due
  ["interruttore generale ignorato", SQL, "then 'spento' end", "then null end"],
  ["parte spenta: le proposte restano aperte", SQL, "and not x.parti <@ new.parti", "and false"],
  ["tolto: resta acceso «accetta da sole»", SQL, "if v_motivo is not null or new.livello = 'guarda' then new.auto_accetta := false; end if;", ""],
  ["«mie» mostra anche le parti spente", SQL, "case when m.parti <@ m.ora_vede", "case when true"],
  ["«Annulla» senza confronto", SQL, "where not exists (select 1 from jsonb_array_elements(c -> 'voci') z(x) where z.x = f.voce)", "where false"],
  ["«Accetta» sul concerto di un altro", SQL, "where x.id = p_id and p.user_id = v_uid and p.deleted_at is null for update of x;\n  if r.id is null then return jsonb_build_object('ok', false, 'errore', 'non_trovato'); end if;\n  if not public.prp_attivo_per(v_uid) then return jsonb_build_object('ok', false, 'errore', 'spento'); end if;\n  if r.stato <> 'in_attesa'", "where x.id = p_id and p.deleted_at is null for update of x;\n  if r.id is null then return jsonb_build_object('ok', false, 'errore', 'non_trovato'); end if;\n  if r.stato <> 'in_attesa'"],
  ["per conto del proprietario senza diventarlo", SQL, "perform set_config('request.jwt.claim.sub', r.titolare::text, true);\n  perform set_config('request.jwt.claims', json_build_object('sub', r.titolare, 'role', 'authenticated')::text, true);\n  v_orari", "v_orari"],
  ["ciò che vedeva non si controlla", PURE, "if (!uguali(q.prima, adesso, k))", "if (false)"],
  ["la riga coperta si propone", PURE, "|| mia.coperta", ""],
  ["cambiato nel frattempo: scrive lo stesso", PURE, "if ((dubbia || !uguali(adesso, p.base, guardati)) && !(confermo && uguali(confermo, adesso, k)))", "if (false)"],
  ["si scrive sulla riga del codice, chiunque sia", PURE, "const trovata = ritrova(t, pasto, p.base, p.riga_titolare);", "const rr = (pasto ? t.vista.pasti : t.vista.orari).find((r) => r.id === p.riga_titolare); const trovata = rr ? { riga: rr, dubbia: false } : null;"],
  ["il giorno non conta", PURE, "const tutte = omonime(t, pasto, base), identiche", "const tutte = (pasto ? t.vista.pasti : t.vista.orari).filter((r) => r[pasto ? \"nome\" : \"titolo\"] === base[pasto ? \"nome\" : \"titolo\"]), identiche"],
  ["passano i segni che girano la riga", PURE, "\\p{Cc}\\p{Cf}\\p{Zl}\\p{Zp}", "\\p{Cc}"],
  ["la nuova richiesta ritira quella che si sta accettando", SQL, "where x.condiviso_id = c.id and x.stato = 'in_attesa' and (x.presa_il is null or x.presa_il < now() - interval '30 seconds')", "where x.condiviso_id = c.id and x.stato = 'in_attesa'"],
  ["tolto mentre si accetta: risulta non scritta", SQL, "or r.stato in ('ritirata', 'chiusa') and r.presa_il is not null", ""],
  ["accettata una, via anche il campo che non c'entra", SQL, "if x.condiviso_id = v.condiviso_id and x.creata_il > v.creata_il then", "v_resto := '{}';\n    if x.condiviso_id = v.condiviso_id and x.creata_il > v.creata_il then"],
  ["la riga senza collegamento blocca l'elenco", SQL, "v_base := nullif(v -> 'base', 'null'::jsonb);", "v_base := v -> 'base';"],
  ["sostituisce senza guardare quale riga è", SQL, "and x.riga_titolare = v ->> 'riga_titolare'\n                         and public.prp_chi_riga(x.base) = public.prp_chi_riga(v_base));", "and x.nome = v ->> 'nome');"],
  ["la parte decisa sparisce", SQL, "if cardinality(v_comuni) > 0 then", "if false then"],
  ["entra da sola senza il modo di rimettere com'era", SQL, "or jsonb_typeof(p_annulla) is distinct from 'array'", ""],
  ["account cancellato: spariscono anche le modifiche entrate nel concerto", SQL, "c.user_id = p_uid\n     and x.stato not in ('accettata', 'entrata', 'annullata') and", "c.user_id = p_uid\n     and"],
  ["account cancellato: il passo tocca le proposte di tutti", SQL, "where c.id = x.condiviso_id and c.user_id = p_uid\n     and x.stato", "where c.id = x.condiviso_id\n     and x.stato"],
  ["account cancellato: i messaggi restano", SQL, "and c.user_id = p_uid and x.messaggio is not null", "and c.user_id = p_uid and false"],
  ["account cancellato: toglie quella che si sta accettando", SQL, "c.user_id = p_uid\n     and x.stato not in ('accettata', 'entrata', 'annullata') and (x.presa_il is null or x.presa_il < now() - interval '30 seconds');", "c.user_id = p_uid\n     and x.stato not in ('accettata', 'entrata', 'annullata');"],
  ["account cancellato: resta la proposta mandata all'ultimo", SQL, "delete from public.stageplot_proposte x where x.condiviso_id = old.id and x.stato", "delete from public.stageplot_proposte x where false and x.condiviso_id = old.id and x.stato"],
  ["account cancellato: il trigger toglie le modifiche entrate", SQL, "where x.condiviso_id = old.id and x.stato not in ('accettata', 'entrata', 'annullata') and", "where x.condiviso_id = old.id and"],
  ["lo scarico prende le proposte di tutti", SQL, "where c.user_id = p_uid\n  ), viste", "where true\n  ), viste"],
  ["lo scarico dà il nome di una riga che non si vede più", SQL, "'voluto', m.voluto, 'messaggio', m.messaggio)) || coalesce(v.v", "'voluto', m.voluto, 'nome', m.nome, 'messaggio', m.messaggio)) || coalesce(v.v"],
  ["i pezzi della cancellazione li chiama chiunque", SQL, "p.proname in ('account_cancella_passo_proposte', 'account_cancella_scarico_proposte')", "false"],
];
/* un pasto per alcune persone (0168): LOTTO=pasti, stesso banco con la 0168 sopra */
const M8 = "migrations/0168_pasti_per_persona.sql";
const ROTTURE_PASTI = [
  ["segni sull'invito di un altro", M8, "where x.id = p_invito and p.user_id = v_uid and p.deleted_at is null", "where x.id = p_invito and p.deleted_at is null", true],
  ["«solo» a interruttore spento", M8, "if p_solo and not public.cnd_pasti_attivo_per(v_uid) then", "if false then"],
  ["segno a interruttore spento", M8, "if p_vede and not public.cnd_pasti_attivo_per(v_uid) then", "if false then"],
  ["di serie acceso", M8, "('condivisi_pasti', 0)", "('condivisi_pasti', 1)"],
  ["togliere un segno non ricorda la stretta", M8, "case when not p_vede and x.pasti_solo then clock_timestamp()", "case when false then clock_timestamp()"],
  ["«mie» mostra ciò che si vedeva prima", M8, "and (not m.solo or m.ristretti is null or m.creata_il > m.ristretti)", ""],
  ["il browser dell'invitato sa di essere su «solo»", M8, " - 'pasti_solo'", ""],
  ["il filtro non riceve i segni", M8, "|| public.cnd_pasti_di(v_riga);", ";"],
  ["nome salvato com'è scritto", M8, "v_nome := public.cnd_pasto_nome(p_nome);", "v_nome := lower(p_nome);"],
  ["senza giorno si toglie solo il segno senza data", M8, "else v_giorno is null or z.v ->> 'giorno' is null or z.v ->> 'giorno' = v_giorno end", "else z.v ->> 'giorno' is not distinct from v_giorno end"],
  ["un segno non cambia la versione", M8, "set pasti_segnati = v_dopo, versione = x.versione + 1,", "set pasti_segnati = v_dopo,"],
  ["segni senza tetto", M8, "> 40 then", "> 4000 then"],
  ["i segni di chiunque leggibili da chi è entrato", M8, "if f.proname in ('cnd_pasti_solo', 'cnd_pasto_vede') then", "if f.proname in ('cnd_pasti_di', 'cnd_pasti_solo', 'cnd_pasto_vede') then"],
  ["la mail d'invito non sa di «solo»", M8, "'pasti_solo', c.pasti_solo, 'scade_il'", "'scade_il'"],
  ["account cancellato: restano scritti i suoi pasti", M8, "where (c.user_id = p_uid or c.email = p_email) and c.pasti_segnati <>", "where c.user_id = p_uid and c.pasti_segnati <>"],
  ["account cancellato: via i segni di tutti", M8, "where (c.user_id = p_uid or c.email = p_email) and c.pasti_segnati <>", "where c.pasti_segnati <>"],
  ["il passo dei pasti lo chiama chiunque", M8, "'cnd_pasto_vede', 'account_cancella_passo_pasti') loop", "'cnd_pasto_vede') loop"],
  ["il ritorno indietro lascia i pasti", M8, "set parti = public.cnd_parti(array_remove(parti, 'pasti')), versione", "set versione"],
];
/* ciò che serve alle schermate (0169): LOTTO=schermate */
const M9 = "migrations/0169_pasti_schermate.sql";
const ROTTURE_SCHERMATE = [
  ["l'invito nasce su «tutti»", M9, "v_s := public.cnd_pasti_solo((v ->> 'id')::uuid, true);", "v_s := v;"],
  ["l'invito rifiutato resta", M9, "if v_s -> 'ok' is distinct from 'true'::jsonb then raise exception using errcode = 'CND01'; end if;\n    return v;\n  exception when sqlstate 'CND01' then return v_s;", "if v_s -> 'ok' is distinct from 'true'::jsonb then return v_s; end if;\n    return v;\n  exception when sqlstate 'CND01' then return v_s;", true],
  ["l'anteprima usa la posizione salvata", M9, "|| v || jsonb_build_object('pasti_solo', p_solo, 'pasti_accesi', true);", "|| jsonb_build_object('pasti_solo', p_solo, 'pasti_accesi', true) || v;"],
  ["a interruttore spento la porta dice che i pasti sono accesi", M9, "|| case when public.cnd_pasti_attivo_per(p.user_id) then", "|| case when true then"],
  ["a interruttore acceso la porta non lo sa", M9, "|| case when public.cnd_pasti_attivo_per(p.user_id) then", "|| case when false then"],
  ["il tocco sull'invito di un altro", M9, "where x.id = p_invito and p.user_id = v_uid and p.deleted_at is null", "where x.id = p_invito and p.deleted_at is null"],
  ["dal pasto si restringe chi li vede tutti", M9, "if 'pasti' = any(c.parti) and not c.pasti_solo then", "if false then"],
  ["da «spento» tornano i segni di prima", M9, "pasti_solo = true, pasti_segnati = '[]'::jsonb, versione", "pasti_solo = true, versione"],
  ["da «spento» si passa a «tutti»", M9, "x.parti || array['pasti']), pasti_solo = true,", "x.parti || array['pasti']), pasti_solo = false,"],
  ["un no lascia «Pasti» acceso", M9, "if v -> 'ok' is distinct from 'true'::jsonb then raise exception using errcode = 'CND01'; end if;\n      -- un foglio rimasto", "if v -> 'ok' is distinct from 'true'::jsonb then return v; end if;\n      -- un foglio rimasto"],
  ["il pasto rifatto lo vede chi vedeva quello di prima", M9, "create trigger cnd_pasti_spariti after update of testo or delete on", "create trigger cnd_pasti_spariti after delete on"],
  ["tolta la sezione restano i segni", M9, "after update of testo or delete on", "after update of testo on"],
  ["cancellato un pasto cadono tutti i segni", M9, "where public.cnd_pasto_scritto(z.v, v_scritti, v_casa))", "where false)"],
  ["rinominato un pasto resta il segno di prima", M9, "else r.nome = p_segno ->> 'nome' end", "else string_to_array(p_segno ->> 'nome', ' ') <@ string_to_array(r.nome, ' ') end"],
  ["tolto un pasto di un altro giorno il suo segno resta", M9, "and (r.giorno = '?' or", "and (true or"],
  ["il pasto del concerto scritto con la data perde il segno", M9, "or p_segno ->> 'giorno' = any(p_casa))", ")"],
  ["si segna un pasto che non c'è più", M9, "if p_vede and not exists (select 1 from public.cnd_pasti_scritti(", "if false and not exists (select 1 from public.cnd_pasti_scritti("],
  ["togliendo la cena di domani si toglie anche quella di stasera", M9, "if v_resta <> '[]'::jsonb then", "if false then"],
  ["il giorno di una riga non vale per quelle sotto", M9, "' | ')), ''), v_sopra) end", "' | ')), ''), '') end"],
  ["un civico vale come un giorno", M9, "\\d{1,4}/[a-z1-9](?![a-z[:digit:]])', ' ', 'gi')", "\\d{1,4}/zzz', ' ', 'gi')"],
  ["una conferma vale come un giorno", M9, "chiamat)[oaie]|entro)\\s+", "chiamat)zzz|zzz)\\s+"],
  ["un telefono vale come un giorno", M9, "(?:/\\d{2,4})?(?!\\d)', 'g') m)", "', 'g') m)"],
  ["una riga libera che nomina il pasto tiene il segno", M9, "when r.largo then starts_with(r.nome || ' ', (p_segno ->> 'nome') || ' ')", "when r.largo then strpos(r.nome, p_segno ->> 'nome') > 0"],
  ["un segno rovinato ferma la scheda", M9, "exception when others then return null;", "exception when sqlstate 'CND01' then return null;"],
  ["la rubrica dimentica la posizione", M9, "insert or update of parti, pasti_solo on", "insert or update of parti on"],
  ["la rubrica ricorda «dove è segnato» a pasti spenti", M9, "set pasti_solo = p_solo and 'pasti' = any(coalesce(c.parti, '{}'))", "set pasti_solo = p_solo"],
  ["il sito crede l'interruttore acceso", M9, "case when public.cnd_pasti_attivo_per(public.mcp_uid_app()) then", "case when true then"],
  ["l'anteprima la chiama chiunque", M9, "'cnd_rubrica_salva', 'cnd_pasto_tocca') then execute", "'cnd_rubrica_salva', 'cnd_anteprima', 'cnd_pasto_tocca') then execute"],
];
/* ciò che serve alle schermate delle proposte: la 0170 e le voci nuove della porta */
const M10 = "migrations/0170_proposte_schermate.sql";
const ROTTURE_PROPOSTE_SCHERMATE = [
  ["«Va bene» sulla modifica nel concerto di un altro", M10, "and p.user_id = v_uid and p.deleted_at is null and x.stato", "and p.deleted_at is null and x.stato"],
  ["«Va bene» chiude anche quelle da decidere", M10, "and x.stato = 'entrata' returning", "returning"],
  ["«Va bene» a interruttore spento", M10, "if not public.prp_attivo_per(v_uid) then return jsonb_build_object('ok', false, 'errore', 'spento'); end if;\n  update", "update"],
  ["le entrate già viste restano in elenco", M10, "and not (x.stato = 'entrata' and x.vista_il is not null)", ""],
  ["il sito crede le proposte accese", M10, "case when public.prp_attivo_per(public.mcp_uid_app()) then", "case when true then"],
  ["«Va bene» lo chiama chiunque", M10, "grant execute on function public.prp_vista(uuid) to authenticated;", "grant execute on function public.prp_vista(uuid) to anon, authenticated;"],
  ["ciò che è interno esce", PORTA, "if (!eRec(interno)) return p;", "if (interno) return { ...p, interno };"],
  ["le righe coperte si propongono dalla pagina", PURE, "if (!p || x.coperta || (p.sez", "if (!p || (p.sez"],
  ["il posto dei pasti è sbagliato di uno", PURE, "pasto ? piene[p.n] : p.n - 2", "pasto ? piene[p.n] : p.n - 1"],
  ["«Un'altra ora» segna senza scrivere quella", PORTA, 'campi: ["ora"], voluto: { ora: altraOra }', "campi: p.campi, voluto: p.voluto"],
  ["«Un'altra ora» risulta accettata", PORTA, 'altraOra !== null ? { p_id: id, p_stato: "altra_ora", p_altra_ora: altraOra } : {', "{"],
  ["a interruttore spento il ruolo è quello scritto", M10, "x.livello = 'propone' and not public.prp_attivo_per(p.user_id)", "false"],
  ["il ruolo guarda l'invitato e non il proprietario", M10, "not public.prp_attivo_per(p.user_id) then 'guarda'", "not public.prp_attivo_per(x.user_id) then 'guarda'"],
  ["la scheda di una proposta è sempre Orari", M10, "case when m.gesto ->> 'pasto' = 'true' then 'pasti' else 'orari' end", "'orari'"],
  ["una sua modifica già entrata risulta cambiata", PURE, '&& !(c === "testo" && campiDelTesto)', ""],
  ["«era già così» detto di un'omonima", PURE, "&& omonime(sua, pasto, mia).length < 2 ?", "|| true ?"],
  ["«Un'altra ora» ritirata mentre si scrive", M10, "if p_stato in ('accettata', 'altra_ora') then\n    if not", "if p_stato = 'accettata' then\n    if not"],
  ["senza le intestazioni del sito", PORTA, "headers: { ...CORS_CONDIVISO, ", "headers: { "],
];
const LOTTO = process.env.LOTTO ?? "proposte", PASTI = LOTTO === "pasti", TUTTE = PASTI ? ROTTURE_PASTI : LOTTO === "schermate" ? ROTTURE_SCHERMATE : LOTTO === "proposte_schermate" ? ROTTURE_PROPOSTE_SCHERMATE : ROTTURE;
function banco(dir) {
  return spawnSync("sh", [join(dir, `tests/${LOTTO}/banco.sh`)], { encoding: "utf8", timeout: 300_000, env: { ...process.env, AL_PRIMO_ROSSO: "1", ...(LOTTO === "proposte" ? {} : { SENZA_BASE: "1" }) } });
}
function copia() {
  const t = mkdtempSync(join(tmpdir(), "prp-"));
  cpSync(base, join(t, "supabase"), { recursive: true });
  return t;
}
const intatta = copia(), v = banco(join(intatta, "supabase"));
rmSync(intatta, { recursive: true, force: true });
if (v.status !== 0) { console.error("la copia intatta è rossa: le rotture non direbbero niente\n" + v.stdout.slice(-4000) + v.stderr.slice(-4000)); process.exit(1); }
let vive = 0;
const [parte, parti] = (process.env.PARTE ?? "0/1").split("/").map(Number);
const MIE = TUTTE.filter((_, i) => i % parti === parte);
for (const [nome, file, com, guasto, tutti] of MIE) {
  const t = copia(), f = join(t, "supabase", file), s = readFileSync(f, "utf8");
  if (s.split(com).length !== (tutti ? 3 : 2)) { console.error(`✗ ${nome}: il testo da guastare c'è ${s.split(com).length - 1} volte`); vive++; rmSync(t, { recursive: true, force: true }); continue; }
  writeFileSync(f, tutti ? s.replaceAll(com, () => guasto) : s.replace(com, () => guasto));
  const r = banco(join(t, "supabase"));
  rmSync(t, { recursive: true, force: true });
  if (r.status === 0) { console.error(`✗ ${nome}: il banco resta verde`); vive++; } else console.log(`✓ ${nome}`);
}
if (vive) process.exit(1);
console.log(`${LOTTO.toUpperCase()}_MUTAZIONI_OK ${MIE.length} di ${TUTTE.length}`);
