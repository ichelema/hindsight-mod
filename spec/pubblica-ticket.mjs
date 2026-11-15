#!/usr/bin/env bun
// Pubblica su Linear i ticket di un giro di /trinity:to-tickets.
//
//   bun spec/pubblica-ticket.mjs <cartella>             controlla soltanto (nessuna scrittura)
//   bun spec/pubblica-ticket.mjs <cartella> --pubblica  crea issue e archi di blocco
//
// <cartella> contiene manifest.json ({ milestones, tickets: [{ n, title, parent, milestone,
// interactive, blockers }] }, in ordine di dipendenza) e body/<n>.md. Nei corpi `{{n}}` indica un
// ticket nuovo del giro: lo script lo sostituisce con l'identificatore creato. Un ticket citato prima
// di esistere entra come titolo e, quando tutti esistono, lo script riscrive il corpo. Lo stato va in
// stato.json dopo ogni scrittura, così un secondo lancio riprende senza doppioni.
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";

const TEAM = "cfd58b01-0302-4be7-ae36-813de0c11a23";
const PROJECT = "c9f36579-3c05-414d-9219-080c5d36f82b";
const READY = "ba027ec8-8bc0-4d25-a8e2-af45ad65eb9e";
const TODO = "be4960e3-b4d1-4188-8e2c-d85885a1ca84";
const INTERATTIVO = "Interattivo: richiede l'utente, il loop non lo prende.";

const [dir, flag] = process.argv.slice(2);
if (!dir) throw new Error("uso: bun spec/pubblica-ticket.mjs <cartella> [--pubblica]");
const pubblica = flag === "--pubblica";
const { milestones, tickets } = JSON.parse(readFileSync(join(dir, "manifest.json"), "utf8"));
const statoPath = join(dir, "stato.json");
const stato = existsSync(statoPath) ? JSON.parse(readFileSync(statoPath, "utf8")) : { issues: {}, archi: [] };
const salva = () => writeFileSync(statoPath, JSON.stringify(stato, null, 2) + "\n");

// --- controlli: tutti prima di qualsiasi scrittura ---
const errori = [];
const visti = new Set();
const corpi = {};
for (const t of tickets) {
  const p = join(dir, "body", `${t.n}.md`);
  if (!existsSync(p)) { errori.push(`${t.n}: manca ${p}`); visti.add(t.n); continue; }
  const body = readFileSync(p, "utf8");
  corpi[t.n] = body;
  if (!milestones[t.milestone]) errori.push(`${t.n}: milestone ${t.milestone} sconosciuta`);
  for (const s of ["## Parent", "## Blocked by"]) if (!body.includes(s)) errori.push(`${t.n}: manca «${s}»`);
  if (!body.split("\n", 1)[0].startsWith("## Parent") && body.split("\n", 1)[0] !== INTERATTIVO)
    errori.push(`${t.n}: la prima riga non è «## Parent» né la riga Interattivo`);
  if (body.includes(INTERATTIVO) !== t.interactive) errori.push(`${t.n}: riga Interattivo ${t.interactive ? "assente" : "presente"}`);
  if (!(body.split("## Parent", 2)[1] ?? "").split(/\n## /)[0].includes(t.parent)) errori.push(`${t.n}: ## Parent non cita ${t.parent}`);
  // Il Blocked by del corpo deve dire gli stessi blocchi del manifest.
  const sezione = (body.split("## Blocked by")[1] ?? "").split(/\n## /)[0];
  const nelCorpo = new Set([...sezione.matchAll(/\{\{(\d+)\}\}|\b(ICH-\d+)\b/g)].map((m) => (m[1] ? Number(m[1]) : m[2])));
  const attesi = new Set(t.blockers);
  if (nelCorpo.size !== attesi.size || [...attesi].some((b) => !nelCorpo.has(b)))
    errori.push(`${t.n}: Blocked by del corpo ${JSON.stringify([...nelCorpo])} ≠ manifest ${JSON.stringify(t.blockers)}`);
  for (const m of body.matchAll(/\{\{(\d+)\}\}/g))
    if (!tickets.some((x) => x.n === Number(m[1]))) errori.push(`${t.n}: {{${m[1]}}} non è un ticket del giro`);
  for (const b of t.blockers) if (typeof b === "number" && !visti.has(b)) errori.push(`${t.n}: il blocco ${b} viene dopo`);
  visti.add(t.n);
}
if (errori.length) { console.error(errori.join("\n")); process.exit(1); }

// --- Linear ---
const CLI = join(process.env.TRINITY_PLUGIN_DIR, "skills/linear/scripts/linear.py");
const varsPath = join(dir, "variabili.json");
function linear(kind, doc, variables) {
  writeFileSync(varsPath, JSON.stringify(variables));
  const r = Bun.spawnSync(["python", CLI, kind, doc, "--variables", `@${varsPath}`], { stderr: "pipe" });
  if (r.exitCode !== 0) throw new Error(`linear ${kind} fallita: ${r.stderr.toString()}`);
  return JSON.parse(r.stdout.toString());
}
const uuidEsterni = {};
function uuid(b) {
  if (typeof b === "number") return stato.issues[b].id;
  if (!uuidEsterni[b]) {
    const issue = linear("query", "query($id: String!) { issue(id: $id) { id identifier } }", { id: b }).issue;
    if (issue?.identifier !== b) throw new Error(`issue ${b} non trovata`);
    uuidEsterni[b] = issue.id;
  }
  return uuidEsterni[b];
}
// Funzione come secondo argomento: in una stringa di sostituzione `$` è un segnaposto.
const titolo = Object.fromEntries(tickets.map((t) => [t.n, t.title]));
const sostituisci = (body) =>
  body.replace(/\{\{(\d+)\}\}/g, (_, n) => stato.issues[n]?.identifier ?? `«${titolo[n]}»`);
const inAvanti = (body) => [...body.matchAll(/\{\{(\d+)\}\}/g)].some((m) => !stato.issues[m[1]]);

// Un arco tolto dal manifest dopo una corsa a metà resta su Linear: lo script lo dice, non lo cancella.
for (const a of stato.archi) {
  const [b, n] = a.split("→");
  if (!tickets.some((t) => String(t.n) === n && t.blockers.map(String).includes(b))) console.warn(`attenzione: l'arco ${a} è su Linear ma non più nel manifest`);
}
const hash = (body) => new Bun.CryptoHasher("sha256").update(body).digest("hex");
// Tutti i blocchi esterni prima della prima scrittura: un ICH-NNN sbagliato ferma la corsa subito.
if (pubblica) for (const t of tickets) for (const b of t.blockers) if (typeof b === "string") uuid(b);

for (const t of tickets) {
  const fatto = stato.issues[t.n];
  console.log(`${t.n} ${fatto?.identifier ? `già ${fatto.identifier}` : fatto ? "da riconciliare" : "da creare"} · ${t.milestone} · ${t.parent} · ${t.interactive ? "interattivo" : "loop"} · ← ${t.blockers.join(", ")} · ${t.title}`);
  if (!pubblica) continue;
  // L'UUID nasce e va nello stato prima della richiesta: dopo una risposta persa, il lancio dopo
  // trova la issue con quell'UUID invece di crearne un'altra.
  if (!fatto) { stato.issues[t.n] = { id: crypto.randomUUID(), identifier: null }; salva(); }
  if (!stato.issues[t.n].identifier) {
    const esiste = linear("query", "query($id: ID) { issues(filter: { id: { eq: $id } }) { nodes { identifier } } }", { id: stato.issues[t.n].id }).issues.nodes[0];
    if (esiste) Object.assign(stato.issues[t.n], { identifier: esiste.identifier, provvisorio: true });
  }
  if (!stato.issues[t.n].identifier) {
    const input = {
      id: stato.issues[t.n].id, teamId: TEAM, projectId: PROJECT, projectMilestoneId: milestones[t.milestone], title: t.title,
      description: sostituisci(corpi[t.n]), labelIds: [READY], stateId: TODO, priority: 3,
    };
    const r = linear("mutation", "mutation($input: IssueCreateInput!) { issueCreate(input: $input) { success issue { id identifier url } } }", { input });
    if (!r.issueCreate?.success) throw new Error(`${t.n}: issueCreate senza success`);
    Object.assign(stato.issues[t.n], { identifier: r.issueCreate.issue.identifier, provvisorio: inAvanti(corpi[t.n]), hash: hash(corpi[t.n]) });
    salva();
    console.log(`   creato ${r.issueCreate.issue.identifier} ${r.issueCreate.issue.url}`);
  }
  // Archi che Linear ha già, per una risposta persa al lancio prima.
  const daFare = t.blockers.filter((b) => !stato.archi.includes(`${b}→${t.n}`));
  const presenti = new Set(daFare.length === 0 ? [] : linear("query",
    "query($id: String!) { issue(id: $id) { inverseRelations(first: 100) { nodes { type issue { id } } } } }",
    { id: stato.issues[t.n].id }).issue.inverseRelations.nodes.filter((r) => r.type === "blocks").map((r) => r.issue.id));
  for (const b of daFare) {
    const chiave = `${b}→${t.n}`;
    if (presenti.has(uuid(b))) { stato.archi.push(chiave); salva(); continue; }
    const r = linear("mutation", "mutation($input: IssueRelationCreateInput!) { issueRelationCreate(input: $input) { success } }",
      { input: { type: "blocks", issueId: uuid(b), relatedIssueId: stato.issues[t.n].id } });
    if (!r.issueRelationCreate?.success) throw new Error(`arco ${chiave} senza success`);
    stato.archi.push(chiave);
    salva();
  }
}
// Secondo passo: i corpi creati con un titolo al posto di un ticket non ancora creato, e quelli che
// la bozza ha cambiato dopo la creazione (corsa a metà, poi correzione).
for (const t of pubblica ? tickets : []) {
  if (!stato.issues[t.n].provvisorio && stato.issues[t.n].hash === hash(corpi[t.n])) continue;
  const r = linear("mutation", "mutation($id: String!, $input: IssueUpdateInput!) { issueUpdate(id: $id, input: $input) { success } }",
    { id: stato.issues[t.n].id, input: { description: sostituisci(corpi[t.n]) } });
  if (!r.issueUpdate?.success) throw new Error(`${t.n}: issueUpdate senza success`);
  Object.assign(stato.issues[t.n], { provvisorio: false, hash: hash(corpi[t.n]) });
  salva();
  console.log(`   corpo completo ${stato.issues[t.n].identifier}`);
}
if (!pubblica) console.log(`\ncontrolli superati: ${tickets.length} ticket. Per pubblicare aggiungi --pubblica.`);
