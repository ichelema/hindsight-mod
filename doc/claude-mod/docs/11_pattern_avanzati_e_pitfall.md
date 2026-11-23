# 11 - Pattern avanzati e pitfall per mod complesse

Versione di riferimento: Claude Code 2.1.296 (2026-10-10)

Fonti: note di ricerca EN `06_community_examples.md`, `07_practices_testing_security_windows.md`, `05_announcements_changelog_ecosystem.md`, `02_events_and_hooks.md`, `03_dollar_api_namespaces.md`; skill bundled `plugin-authoring` della 2.1.296 (`/tmp/claude-0/bundled-skills/2.1.296/d257a2c36078599ff721618fb350d59a/plugin-authoring/`: `reference.md` 215 righe, `types/claude-code.d.ts` 21.537 righe, `examples/`); documentazione ufficiale `code.claude.com/docs/en/plugins/mods/*`; repository della community letti in clone (vedi file 12); esperimenti propri eseguiti il 2026-10-10 sulla build 2.1.296 (Linux) con `claude plugin validate`, `claude plugin test`, `claude -p` e `tsc -p` su plugin di prova.

**Leggimi prima**

- A cosa serve: architetture che reggono una mod grande (nucleo puro, adattatori, daemon, ledger) e catalogo dei difetti con sintomo, causa e rimedio.
- Quando leggerlo: prima di progettare una mod con più di un evento o più di qualche centinaio di righe, e quando qualcosa si comporta in modo inatteso.
- Prerequisiti: 01-04. Per scegliere cosa costruire: 13.

Scopo: dare a un agente AI le architetture che reggono una mod grande (migliaia di righe, molti eventi, stato, UI, tool, subagenti) e il catalogo dei difetti misurati, con sintomo, causa e rimedio, in modo da scrivere la mod giusta al primo tentativo.

## Indice

1. Come leggere questo file (marcatori di affidabilita, regole d'oro)
2. Tabella decisionale: problema -> pattern
3. Pattern avanzati P1-P16 (ognuno con esempio corto e originale)
4. Catalogo dei pitfall misurati (PF-01 ... PF-70)
5. Checklist "prima di scrivere una mod complessa"
6. Checklist "prima di rilasciarla"
7. Lacune e punti da verificare
8. Riferimenti incrociati

---

## 1. Come leggere questo file

### 1.1 Marcatori di affidabilita

| Marcatore | Significato |
|---|---|
| [verificato 2.1.296] | Eseguito dall'autore di questa KB sulla build 2.1.296 (Linux) il 2026-10-10: output di `claude plugin validate`, `claude plugin test`, `claude -p`, `tsc -p`. Su Windows non e stato possibile eseguire nulla. |
| [doc ufficiale] | Scritto nelle pagine `code.claude.com/docs/en/plugins/mods/*`, nella skill bundled della 2.1.296 o nel `claude-code.d.ts` della 2.1.296, letto ma non rieseguito. |
| [osservato nel repo X] | Letto nel codice o nei documenti di progettazione del repository X (clone del 2026-10-10); non rieseguito. Le misure degli autori (cache, latenze, race) valgono per le loro build (2.1.270-2.1.295). |
| [terze parti] | Affermazione di blog, articoli o fornitori; non riprodotta. |
| [dedotto] | Inferenza dell'autore di questa KB, coerente con le fonti ma non provata. |

Se due fonti divergono vince la build 2.1.296 (d.ts bundled e comportamento misurato), poi la skill bundled, poi la documentazione online, poi i repo, infine i blog.

### 1.2 Regole d'oro per una mod complessa

1. Tutto il codice che tocca `$` sta in UN file (l'adapter, di solito `hooks/register.ts` o `.tsx`). Tutto il resto e puro: funzioni da dati a dati, senza `$`, senza orologio, senza I/O. Il validatore statico non segue `$` attraverso un `import` [verificato 2.1.296].
2. Ogni hook che puo rifiutare qualcosa (`tool.call`, `tool.check`, `prompt.submit`, `config.set`, `plugin.register`, `command.run`, chiamate `$`) dichiara la sua postura di fallimento: con `.catch` fail-closed, oppure senza `.catch` e fail-open per scelta documentata. Mai per dimenticanza.
3. Giudica PRIMA di chiamare `next(e)`. Un `deny` dopo `next(e)` su `config.set`, `state.set`, `env.set`, `agent.spawn` o un drop di `prompt.submit` e un guasto dell'hook, non un rifiuto [doc ufficiale, CHANGELOG 2.1.290 e 2.1.292].
4. Niente stato in variabili di modulo se deve sopravvivere: ricarica a caldo, `/reload-plugins`, `/clear`, `/resume`, `/branch` lo azzerano. Usa `$.state` (sessione, reattivo) e `$.store` (persistente, condiviso tra processi) [doc ufficiale].
5. Una `ui.render` non fa I/O e non scrive: legge solo `$.state` e restituisce un albero o `next(e)`.
6. Ogni attesa lunga (modello, rete, processo, umano) e una gara con una scadenza; ogni funzione che puo fallire ha un percorso di degrado.
7. Misura prima di credere: `claude plugin validate` (riga `calls:` e `gatingHooks`), `claude plugin test`, `tsc -p`, `--debug-file`. Il `.d.ts` scritto dalla tua build vince su pagine e README.

---

## 2. Tabella decisionale: problema -> pattern

| Se devi... | Usa | Sezione |
|---|---|---|
| Riutilizzare logica su piu eventi e testarla senza il motore | Nucleo puro + adapter unico (host binder) | P1 |
| Tenere una lista di cose in corso (agenti, shell, job) e disegnarla | Registry in `$.state` + viste pure | P2 |
| Far crescere molte regole/sotto-funzioni senza toccare gli hook | Facciata a passi (`check` fail-closed, `watch` fail-open) | P3 |
| Decidere allow/deny/drop/ask con escalation | Verdetti puri + scala di rifiuti | P4 |
| Limitare concorrenza o budget con chiamate parallele | Prenotazione atomica prima del verdetto | P5 |
| Usare SQLite, embedding, file watcher, calcolo pesante | Daemon sidecar via `$.process.run` + `$.http.fetch` | P6 |
| Far agire il modello sul tuo sistema | Tool con livelli di controllo e tetto per turno | P7 |
| Disegnare senza rischiare di rompere la sessione | Wrapper `ui.render` | P8 |
| Girare su terminale, desktop, VS Code, `-p` | Degrado per superficie | P9 |
| Chiedere conferma a un umano che potrebbe non esserci | Politica headless per `$.ui.ask` | P10 |
| Chiamare il modello con una scadenza | Gara con scadenza attorno a `$.model.fork` | P11 |
| Un guardiano deve decidere anche quando il suo codice e rotto | Istantanea "mirror" per `.catch` | P12 |
| Cambiare il formato dei dati salvati tra versioni | Migrazioni di schema | P13 |
| Provare che regge input malevoli | Test ostili | P14 |
| Guardare percorsi su Windows e Linux | Guardia di percorsi con allow-list su `realPath` | P15 |
| Ripristinare lo stato dopo reload, `/clear`, `/resume` | Ripristino da `$.store` | P16 |

---

## 3. Pattern avanzati

Convenzioni degli esempi: sono originali, scritti per questa KB (nessun codice copiato dai repo della community, le cui licenze differiscono); tutti i frammenti di questa sezione sono stati validati con `claude plugin validate` e `tsc -p` sulla 2.1.296, e dove indicato eseguiti con `claude plugin test` [verificato 2.1.296]. Il plugin di prova ha `hooks/hooks.json` = `{"description":"...","modules":["./register.ts"]}`.

### P1 - Nucleo puro sincrono + adapter unico (host binder)

Quando: sempre, appena la mod supera ~300 righe o ha piu di due eventi.

Regola: il validatore segue `$` solo dentro funzioni top-level DELLO STESSO file. Se vuoi codice puro importato che "usi" il sistema, passagli un oggetto `Host` di funzioni freccia costruito dentro l'hook: ogni chiamata resta scritta per intero come `$.noun.method(...)`, quindi il validatore la vede e la elenca in `calls:` [verificato 2.1.296]. I repo rabe, devtools, usage-guard, flightdeck e le mod built-in convergono su questa forma [osservato nel repo lorenzh/rabe, NMenzel/claude-devtools-mod, rbartoli/agent-usage-guard, scasella/claude-flightdeck].

```ts
// hooks/core/gate.ts - puro: nessun `$`, nessun orologio, nessun I/O
export type Host = {
  now: () => Promise<number>
  run: (argv: readonly string[]) => Promise<{ exitCode: number; stdout: string }>
  log: (text: string) => void
}

export async function isDirty(h: Host): Promise<boolean> {
  const r = await h.run(['git', 'status', '--porcelain'])
  h.log(`git status exit=${r.exitCode} at ${await h.now()}`)
  return r.exitCode === 0 && r.stdout.trim() !== ''
}
```

```ts
// hooks/register.ts - l'unico file che tocca `$`
import type { Register } from 'claude-code'
import { isDirty } from './core/gate'

export const register: Register = on => {
  on('turn.complete', async ($, e, next) => {
    const host = {
      now: () => $.clock.now(),
      run: (argv: readonly string[]) => $.process.run(argv),
      log: (text: string) => $.ui.log(text, { to: 'debug' }),
    }
    if (await isDirty(host)) $.ui.status('working tree dirty')
    return next(e)
  })
}
```

Output di `claude plugin validate` [verificato 2.1.296]: `hooks: turn.complete` e, fra le `calls:`, `$.clock.now`, `$.process.run`, `$.ui.log`, `$.ui.status` (insieme alle chiamate degli altri hook del modulo).

Variante usata dal built-in `diff`: l'host si costruisce UNA volta in `session.start` dai `$` di quell'hook, ogni membro scritto `$.noun.metodo(...)`, e viene riusato da hook successivi, timer e pressioni; `session.start` lo ricostruisce dopo ogni ricarica [osservato nel repo anthropics/claude-code, `mods/diff/hooks/host/host.ts`: "The engine as `session.start` bound it from its `$`, each member spelled `$.noun.event(...)` there; used by every later hook, timer and press"]. Anche code-modernization ha un `hooks/host.ts` [osservato nel repo anthropics/claude-plugins-official].

Errori tipici: passare `$` a una funzione importata (rifiutato, vedi PF-01); salvare `$` o `$.ui` in una variabile (PF-02); costruire l'host a livello di modulo (`$` esiste solo dentro un hook: se vuoi riusarlo da timer o pressioni, costruiscilo in `session.start` e ricostruiscilo a ogni `session.start`, come fa `diff`).

### P2 - Registry in `$.state` + viste pure

Quando: tracci elementi vivi (agenti, shell, job, task) e li mostri in fascia o pannello.

Regola: la sorgente (hook) trasforma eventi in elementi; il registry sta in `$.state` (versionato, reattivo, con CAS `ifVersion`); le viste sono funzioni pure `stato -> descrizione` e l'adapter le disegna. Un `read($, atom)` dentro `ui.render` iscrive il sito: una `update` ridisegna solo i lettori, nessuna `$.ui.invalidate` manuale [doc ufficiale]. Il contratto del tipo sta in `types/index.d.ts`, dichiarato nel manifest con `"types": "./types/index.d.ts"` [verificato 2.1.296: `validate` stampa `types ./types/index.d.ts declares state: kb-f.items`]. Architettura di riferimento: "Sources watch hooks and files and turn them into items. The registry holds the items in `$.state`. The band and the pane draw the items." [osservato nel repo lorenzh/rabe, docs/architecture.md].

```ts
// types/index.d.ts - contratto (nessun import)
export type Item = { id: string; kind: 'agent' | 'shell'; startedAt: number; endedAt?: number }
declare module 'claude-code' {
  interface PluginState { 'kb-f': { items: Item[] } }
}
```

```ts
// hooks/core/registry.ts - puro, limitato, testabile
import type { Item } from '../../types'
export const CAP = 200
export function start(items: readonly Item[], item: Item): Item[] {
  return [...items.filter(i => i.id !== item.id), item].slice(-CAP)
}
export const finish = (items: readonly Item[], id: string, at: number): Item[] =>
  items.map(i => (i.id === id && i.endedAt === undefined ? { ...i, endedAt: at } : i))
export function summary(items: readonly Item[]): string | null {
  const running = items.filter(i => i.endedAt === undefined).length
  return items.length === 0 ? null : `${running} running, ${items.length - running} done`
}
```

```ts
// nell'adapter (stesso file in cui sta l'atom):
const items = atom({ plugin: 'kb-f', key: 'items' } as const, [])
on('agent.spawn', async ($, e, next) => {
  const at = await $.clock.now()
  await update($, items, list => start(list, { id: e.tool_use_id, kind: 'agent', startedAt: at }))
  const result = await next(e)
  await update($, items, list => finish(list, e.tool_use_id, at))
  return result
})
```

Regole collegate: i riferimenti `{ plugin, key }` e gli `atom` si scrivono con letterali NEL file che li usa [doc ufficiale; osservato nel repo lorenzh/rabe]; ogni elenco ha un tetto (`CAP`) e viene ripulito quando un elemento esce; la lista non si riordina mentre un pannello e aperto (ordine di fuoco append-only) e i pulsanti distruttivi richiedono un "arm" legato al bersaglio [osservato nel repo lorenzh/rabe]. Una scrittura da timer "salta gli hook `state.set` del proprio plugin" [osservato nel repo lorenzh/rabe].

### P3 - Facciata a passi (stepped facade)

Quando: la mod raccoglie molte regole/funzioni piccole (guardie, watcher, avvisi) e vuoi che ogni contributo sia dato + funzione senza mai vedere `$` o `next`.

Regola: un solo punto di registrazione per evento; ogni "mod interna" e un `Step { name, when?, run }`; la semantica di fallimento e ASIMMETRICA di proposito: un passo `check` che fallisce rifiuta la chiamata, un passo `watch` che fallisce viene saltato e registrato [osservato nel repo mertkayacs/ultramod: "A step that fails refuses the call" per `check`, "a step that fails is skipped" per `watch`].

```ts
// hooks/core/facade.ts - puro
export type Api = { now: () => Promise<number>; log: (text: string) => void }
export type Step<E> = { name: string; when?: (e: E) => boolean; run: (api: Api, e: E) => string | null | Promise<string | null> }

export async function check<E>(steps: readonly Step<E>[], api: Api, e: E): Promise<string | null> {
  for (const s of steps) {
    if (s.when && !s.when(e)) continue
    try {
      const why = await s.run(api, e)
      if (why !== null) return `${s.name}: ${why}`
    } catch (err) {
      return `${s.name}: failed (${String(err)})` // fail-closed
    }
  }
  return null
}
export async function watch<E>(steps: readonly Step<E>[], api: Api, e: E): Promise<void> {
  for (const s of steps) {
    try { if (!s.when || s.when(e)) await s.run(api, e) } catch (err) { api.log(`${s.name} skipped: ${String(err)}`) }
  }
}
```

Adapter (verificato: `validate` mostra `gating hook with .catch: tool.call`, il test `WebFetch` rifiutato passa):

```ts
on('tool.call', async ($, e, next) => {
  const api = { now: () => $.clock.now(), log: (t: string) => $.ui.log(t, { to: 'debug' }) }
  const why = await check(CHECKS, api, e)
  if (why !== null) return { deny: `my-mod: ${why}` }
  await watch(WATCHERS, api, e)
  return next(e)
}).catch(($, e, next) => (next.called ? next(e) : { deny: 'my-mod: its guard failed.' }))
```

Nota: la facciata di ultramod ha 213 righe di `register.tsx` per dieci sotto-mod; le sotto-mod non importano mai `claude-code` [osservato nel repo mertkayacs/ultramod].

### P4 - Verdetti puri e scala di rifiuti (denial ladder)

Quando: una politica deve dire `allow`, `deny`, `drop` o `ask`, e cambiare tono se l'agente insiste.

Regola: la politica e una funzione pura `(stato, config) -> { verdetto, statoSuccessivo }`; i verdetti sono dati (`{ kind: 'allow' | 'deny' | 'drop' | 'ask', ... }`), non effetti; l'adapter li traduce nel vocabolario di rifiuto dell'evento (`{ deny }` a `tool.call`/`agent.spawn`, drop a `prompt.submit`, `{ decision: 'deny' }` a `tool.check`, `{ isOffered: false }` a `agent.offer`). La scala: i primi rifiuti spiegano, i successivi vietano di riprovare, poi si scala all'umano o a un fusibile che ferma l'agente [osservato nel repo rbartoli/agent-usage-guard: verdetti `allow | deny | drop | ask`, "denial ladder with an agent fuse", core "no I/O, no clock, no dependencies"; le chiamate sono memorizzate come impronte FNV-1a, non come contenuto].

```ts
// hooks/core/verdict.ts - puro
export type Verdict =
  | { kind: 'allow' }
  | { kind: 'deny'; reason: string }
  | { kind: 'ask'; question: string }

import type { Gate } from '../../types'            // { inflight: number; denials: number }
export const EMPTY: Gate = { inflight: 0, denials: 0 }

export function ladder(denials: number): Verdict {
  if (denials < 2) return { kind: 'deny', reason: 'Over the limit. Wait for a running call to finish.' }
  if (denials < 4) return { kind: 'deny', reason: 'Still over the limit. Do not retry; tell the user.' }
  return { kind: 'ask', question: 'The agent keeps hitting the limit. Allow one more call?' }
}

// Verdetto e prenotazione nascono dallo stesso passo puro (usato da P5).
export function admit(g: Gate, max: number): { verdict: Verdict; next: Gate } {
  if (g.inflight >= max) return { verdict: ladder(g.denials), next: { ...g, denials: g.denials + 1 } }
  return { verdict: { kind: 'allow' }, next: { inflight: g.inflight + 1, denials: 0 } }
}
export const release = (g: Gate): Gate => ({ ...g, inflight: Math.max(0, g.inflight - 1) })
```

Errori tipici: restituire il rifiuto dopo `next(e)` (PF-32); un `reason` sopra 4.096 caratteri viene tagliato [doc ufficiale: "kept up to its first 4096"]; dimenticare che un rifiuto con `reason` e rilettura da parte del modello: scrivilo per il modello (azione consigliata, non gergo).

### P5 - Prenotazione atomica prima del verdetto

Quando: vuoi un tetto di concorrenza o di budget con chiamate parallele (batch di cinque spawn contro un limite di quattro).

Regola: verdetto e prenotazione devono nascere nello stesso passo atomico, altrimenti due chiamate leggono lo stesso "libero" e passano entrambe. Hai due forme: (a) passo sincrono su variabili di modulo (usage-guard: `reserveStart` nello stesso passo sincrono del verdetto; sufficiente per contatori transitori) [osservato nel repo rbartoli/agent-usage-guard]; (b) CAS su `$.state`: `update()` rilegge e riprova su un mancato `ifVersion`, quindi il callback decide su esattamente lo stato che poi scrive [doc ufficiale; verificato 2.1.296]. Rilascia SEMPRE in `finally`.

```ts
const gate = atom({ plugin: 'kb-patterns', key: 'gate' } as const, EMPTY)

on('tool.call', { tool: 'Bash' }, async ($, e, next) => {
  let verdict = { kind: 'allow' } as Verdict
  await update($, gate, g => {            // si ripete su CAS mancato: verdict riflette lo stato scritto
    const r = admit(g, Number(options.maxInflight))
    verdict = r.verdict
    return r.next
  })
  if (verdict.kind === 'deny') return { deny: verdict.reason }
  if (verdict.kind === 'ask') {
    const answer = await $.ui.ask(verdict.question, ['Allow once', 'Refuse']).catch(() => 'Refuse')
    if (answer !== 'Allow once') return { deny: 'Refused by the user.' }
    await update($, gate, g => ({ ...g, inflight: g.inflight + 1, denials: 0 }))
  }
  try {
    return await next(e)
  } finally {
    await update($, gate, release)        // sempre: anche se next(e) lancia
  }
}).catch(($, e, next) => (next.called ? next(e) : { deny: 'kb-patterns: its guard failed.' }))
```

Test [verificato 2.1.296]: con `{ options: { maxInflight: 1 } }`, uno stub `tool.call` che attende una promise tiene la prima chiamata in volo; la seconda riceve `{ deny: 'Over the limit. Wait for a running call to finish.' }`; dopo il rilascio la terza passa. Lo stesso schema vale per `agent.spawn` (il cui input porta `subagentType`, `fork`, `isTeammate` e `workflow`; `agentId` e solo nel risultato) ma il test kit non riesce a sollevare un subagente reale [osservato nel repo scasella/claude-flightdeck].

Errori tipici: dopo `next(e)` su `agent.spawn` un `{ deny }` non e un rifiuto ma un guasto dell'hook (PF-32); rilascio dimenticato dopo un'eccezione (contatore che "perde" posti); reset del contatore a ogni `turn.start` se il tetto e "per turno" (vedi P7).

### P6 - Daemon sidecar

Quando: servono SQLite, embedding, file watching, parsing pesante o librerie npm: il modulo non ha Node, ne `process`, ne `fetch`, ne bundle di dipendenze [verificato 2.1.296: sono `undefined` `process`, `Buffer`, `require`, `fetch`, `Bun`, `WebAssembly`].

Regola: "The module has no Node and no SQLite, so the daemon does every write." Gli hook parlano con un processo locale via `$.http.fetch` (POST), lo avviano su richiesta con `$.process.run`, con raffreddamento e un solo nuovo tentativo; ogni richiesta e in gara con una scadenza; il modulo non blocca mai il turno se il daemon manca [osservato nel repo lossless-claude/lcm, hooks/lcm-hooks.ts: avvio on-demand con cooldown, un retry su connection refused, log una sola volta per rotta mancante, scoperta di porta e token leggendo file sotto la home del prodotto]. Rischio: `$.process.run` + `$.http.fetch` e la combinazione che Pluto Security segnala come ad alto rischio; fissa (pin/hash) il binario del daemon e non scaricare ed eseguire codice [terze parti: Pluto Security].

```ts
// hooks/core/sidecar.ts - puro: la rete e l'avvio sono iniettati
export type Reply = { ok: boolean; status: number; text: string }
export type Net = { now: () => Promise<number>; post: (path: string, body: string) => Promise<Reply>; start: () => Promise<void> }
export type Memo = { lastStart: number }

export async function callDaemon(net: Net, memo: Memo, path: string, body: unknown, cooldownMs: number): Promise<Reply | null> {
  const send = () => net.post(path, JSON.stringify(body))
  try { return await send() } catch { /* non raggiungibile: forse non avviato */ }
  const t = await net.now()
  if (t - memo.lastStart < cooldownMs) return null   // appena tentato: degrada
  memo.lastStart = t
  await net.start().catch(() => undefined)
  try { return await send() } catch { return null }
}
```

```ts
// adapter (turn.complete): host binder + gara con scadenza (P11)
const net = {
  now: () => $.clock.now(),
  post: (path: string, body: string) =>
    $.http.fetch(`http://127.0.0.1:7777${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body }),
  start: async () => { await $.process.run(['kb-daemon', 'start', '--detach']) },
}
const after = (ms: number, fn: () => void) => $.clock.after(ms, fn)
await withDeadline(callDaemon(net, memo, '/ingest', { answer: e.answer }, 30_000), 2_000, after).catch(() => undefined)
```

Test [verificato 2.1.296]: stub `http.fetch` che risponde `{ deny: 'ECONNREFUSED' }` finche non si e chiamato `process.run`, poi `{ value: { status: 200, ok: true, headers: {}, text: '{}' } }`; si asserisce la sequenza `['fetch', 'kb-daemon start --detach', 'fetch']`. Per simulare un errore di `$.x.y` restituisci `{ deny }`; uno stub che lancia viene saltato e produce "no implementation" (PF-47).

Verifiche da fare sul daemon: versione delle rotte (negozia, non assumere), token di bearer letto da file non in chiaro nei log, durata massima del long poll (l'host limita `$.http.fetch`, corpo 4 MiB [doc ufficiale, CHANGELOG 2.1.296]), arresto pulito a `session.end` (la catena `session.end` ha 1,5 s totali).

Su Windows [dedotto]: `$.process.run` prende un array argv e nessuna shell; per analogia con gli hook exec-form servono eseguibili veri (`node.exe`, `git.exe`), non shim `.cmd`; avvia il daemon con `['node', 'C:/.../daemon.js']`.

### P7 - Tool richiamabili dal modello, con livelli di controllo e tetto per turno

Quando: vuoi che il modello consulti o comandi la tua mod ("capability broker", console controllabile, inbox umano).

Regola: `$.tool.register` in `session.start` (ri-registra a ogni avvio: l'engine ritira i tool non ri-registrati dopo reload o resume, PF-27); nome `mcp__<plugin>__<name>`; `isDeferred: false` se il modello deve vederlo subito; `tool.call` con matcher sul nome COMPLETO serve il risultato; ogni azione ha una classe (`read | write | network | install | spend | delete`) decisa una volta nei dati e mappata a un livello utente (`off | read | write | manage | full`); un tetto di chiamate per turno; ogni chiamata e registrata; il file che risponde a `tool.call` per quei nomi e UNO solo [osservato nel repo ruvnet/ruflo, plugins/ruflo-console/hooks/model-tools.ts: `modelControl` `off|read|write|manage|full`, `modelConfirm` `ask|auto`, `MAX_CALLS_PER_TURN = 40`; osservato nel repo tzafrir/human-in-the-loop: `assign_task`, `list_tasks`, `withdraw_task`, resi non-differiti con `tool.describe` `isDeferred: false`].

```ts
// core/levels.ts - puro
export type Level = 'off' | 'read' | 'write'
const RANK: Record<Level, number> = { off: 0, read: 1, write: 2 }
export const NEEDS: Record<string, Level> = { status: 'read', note: 'write' }   // classe = dato

export function refusal(level: Level, action: string, used: number, cap: number): string | null {
  const need = NEEDS[action]
  if (need === undefined) return `unknown action "${action}"`
  if (used >= cap) return `call cap (${cap} per turn) reached`
  if (RANK[level] < RANK[need]) return `"${action}" needs control level ${need}; the user set ${level}`
  return null
}
```

```ts
// adapter
on('turn.start', async ($, e, next) => { await update($, calls, () => 0); return next(e) })

on('tool.call', { tool: 'mcp__kb-b__ops' }, async ($, e, next) => {
  const used = await update($, calls, n => n + 1)
  const why = refusal(options.level as Level, String(e.action), used - 1, Number(options.perTurnCap))
  if (why !== null) return { deny: `kb-b: ${why}` }
  return { result: 'ok' }                   // risposta al posto di next(e): e il tool a rispondere
}).catch(($, e, next) => (next.called ? next(e) : { deny: 'kb-b: its tool guard failed.' }))
```

Test [verificato 2.1.296]: con `level = read` la chiamata `{ tool: 'mcp__kb-b__ops', action: 'note' }` riceve `{ deny: 'kb-b: "note" needs control level write; the user set read' }`; con `perTurnCap = 2` la terza chiamata riceve `{ deny: 'kb-b: call cap (2 per turn) reached' }`.

Regole di sicurezza: gli argomenti del modello sono dati non fidati (non interpolarli in argv oltre posizioni fisse); le azioni `spend|delete|install|network` passano da `$.ui.ask` o richiedono livello alto; il livello lo sceglie l'utente tramite `userConfig` o pannello, mai il modello; il tool NON deve permettere al modello di alzare il proprio livello. Un `userConfig` di tipo `string` con `options` diventa un selettore nel menu di configurazione [doc ufficiale].

### P8 - Wrapper `ui.render`

Quando: ogni `ui.render`, sempre.

Regola: un albero non valido non viene disegnato (il motore disegna il proprio e logga `ui.render (<Component>): a hook returned a tree that does not validate`), un albero valido che lancia durante il disegno costa il solo sito [doc ufficiale]; comunque cattura tu l'errore, logga con `{ to: 'debug' }` e ritorna `next(e)`. Un hook NON puo essere avvolto da una funzione di ordine superiore: `on('x', guarded(fn))` e rifiutato con "the hook is not a function literal or the name of one" [verificato 2.1.296]; il wrapper e quindi una funzione top-level DELLO STESSO file a cui passi `$`.

```tsx
// stesso file dell'adapter
async function safely<E, R>($: EngineInterface, e: E, next: (e: E) => Promise<R>, build: () => Promise<R>): Promise<R> {
  try {
    return await build()
  } catch (err) {
    $.ui.log(`kb-b: render failed: ${String(err)}`, { to: 'debug' })
    return next(e)
  }
}

on('ui.render', { component: 'AbovePrompt' }, ($, e, next) =>
  safely($, e, next, async () => {
    const wanted = await read($, fallback)           // lettura = iscrizione al sito
    if (!wanted || e.props.hasSurvey) return next(e)
    const { Box, Text, Button } = $.ui.resolve(e)
    return (
      <Box>
        <Text dimColor>kb-b: the pane is not visible here </Text>
        <Button key="hide" label="Hide" onPress={() => update($, fallback, () => false)} />
      </Box>
    )
  }),
)
```

`claude plugin validate` stampa `$.ui.log (via safely)` [verificato 2.1.296]; `tsc -p` passa con `import type { EngineInterface, Register } from 'claude-code'` e la firma generica sopra (con `next: (e: E) => R` il tipo diventa `Promise<Promise<...>>`).

Regole di vista: nessuna I/O, nessuna `$.state.set` mentre disegni (vietata); restituisci `next(e)` quando non hai nulla da mostrare; con `e.props.hasSurvey` lascia lo spazio al motore; dimensiona per `e.props.bodyColumns` in `Pane`/`AbovePrompt`; tieni l'albero poco profondo (limite 32 livelli), i testi entro 100.000 caratteri in totale per disegno (la web dice 10.000 per `Code` e `Markdown`: vince la build) e l'invalidazione sotto 10/s (30/s per pannello e fascia visibili) [doc ufficiale]; i pulsanti ricevono `key` e le azioni distruttive vanno armate [osservato nel repo lorenzh/rabe]. Un pannello che legge solo istantanee di `$.state` e fluido; uno che fa I/O nel render "sembrava bloccato" [osservato nel repo cablate/ctx-handoff-mod, decisione del 2026-10-06].

### P9 - Degrado per superficie

Quando: la mod deve funzionare (o tacere bene) su terminale, desktop, VS Code, mobile (Remote Control), `claude -p`/SDK.

Regola: [doc ufficiale] disegno solo nel terminale e nella tab Code del desktop; in VS Code, `-p`, SDK e sessioni cloud gli hook girano ma nulla viene disegnato; nelle sessioni WSL del desktop non si caricano plugin. Gli insiemi di elementi differiscono per superficie (`Raster` e `Image` solo terminale, `Svg` solo desktop, `Client` non su VS Code/mobile, `Input`/`Select` non su mobile) e `$.ui.resolve(e)` restituisce la tabella della superficie di `e.surface`. Un pannello aperto "non richiesto" ha bisogno di 144 colonne (110 dopo la prima apertura manuale), sotto `isPlaced: false` [doc ufficiale e d.ts]. Quindi: (1) una azione dell'utente apre i pannelli; (2) se `isPlaced` e falso, mostra un riepilogo in fascia `AbovePrompt` o un toast; (3) ripiega su testo dove manca un elemento; (4) non dedurre la superficie: leggi `e.surface` e `$.session.surfaces()` (che puo essere vuota, issue #99401).

```ts
on('command.run', { command: 'panel' }, async $ => {
  const opened = await $.ui.open({ id: 'panel', title: 'Panel' })
  if (opened.isPlaced) return { text: 'Panel opened.' }
  await update($, fallback, () => true)   // la fascia (P8) mostra cio che il pannello non puo
  return { text: `The pane waits (${opened.reason}); the band shows a summary.` }
})
```

Test [verificato 2.1.296]: con stub `ui.open` che risponde `{ value: { isPlaced: false, reason: 'terminal too narrow' } }` il comando risponde col motivo; `$.ui.mount({ plugin, surface: 'terminal', component: 'AbovePrompt', requestId, props: { hasSurvey: false } })` e poi `await ui.find({ type: 'Text', text: '...' })`. `find` e ASINCRONA: senza `await` l'asserzione `toBeDefined()` passa sempre (PF-49). Cicla i test su `['terminal', 'desktop'] as const` [doc ufficiale]. Esempio di matrice di compatibilita: [osservato nel repo hellosverre/claude-skins, docs/compat.md].

### P10 - Politica headless per `$.ui.ask`

Quando: una guardia vuole una conferma umana.

Regola: `$.ui.ask` rifiuta (reject) se l'utente chiude la finestra ("Chat about this") e in una esecuzione `-p` perche non c'e nessuno cui chiedere; in `-p` l'errore reale e `HooksError: <plugin>: $.tool.call: no tool named "AskUserQuestion" in this session`, con `isInteractive: false` nell'input di `session.start` [verificato 2.1.296]. Quindi ogni attesa umana ha (a) una politica headless esplicita (`deny`, `allow`, `record-only`) e (b) un `try/catch` che NON ricade su "consenti". Il tempo passato dentro `$.ui.ask` non conta nel budget di 10 s dell'hook [doc ufficiale].

```ts
// funzione top-level dello stesso file: `$` puo entrarvi
async function hold($: EngineInterface, question: string, headless: 'deny' | 'allow'): Promise<boolean> {
  try {
    return (await $.ui.ask(question, ['Proceed', 'Cancel'])) === 'Proceed'
  } catch {
    return headless === 'allow'   // chiusa dall'utente, oppure nessuno da interpellare (-p)
  }
}
```

Alternative per aspettare un umano, in ordine di preferenza: `$.ui.ask` (migliore), una lista in sospeso con pulsanti e riga di stato (devtools), polling con `$.process.run(["sleep", ...])` (primo esempio Anthropic, funziona ma e un workaround) [osservato nel repo NMenzel/claude-devtools-mod e anthropics/claude-code-playground, blast-radius]. Politiche headless osservate in devtools: `reject` oppure `record-only`.

### P11 - Gara con scadenza attorno a `$.model.fork`

Quando: chiami `$.model.fork` (o qualsiasi cosa senza annullamento) da un hook con un limite di tempo.

Regola: `$.model.fork({ prompt })` accetta soltanto `{ prompt }`, non ha tool, non ha parametro di annullamento e non ha `signal`; ritorna sempre un risultato (`isAnswered` + `text` + `usage`, oppure `reason`: `nothing-to-fork`, `api-error`, `empty-reply`, `aborted`). Dopo `/clear` o in una sessione nuova prima della prima risposta ritorna `nothing-to-fork`. Con un contesto da 800k token un fork ha impiegato circa 28 s [osservato nel repo cablate/ctx-handoff-mod, 2.1.292-2.1.295]. `$.model.complete` invece accetta `options.signal` e un `timeoutMs` [doc ufficiale, d.ts]. Quindi la scadenza per un fork e una gara con `$.clock.after`; il timer e iniettato, cosi il codice e testabile con `mock.clock`.

```ts
// hooks/core/deadline.ts - puro
type Timer = { cancel: () => void }
export type After = (ms: number, fn: () => void) => Timer
export type Raced<T> = { late: false; value: T } | { late: true }

export function withDeadline<T>(work: Promise<T>, ms: number, after: After): Promise<Raced<T>> {
  return new Promise((resolve, reject) => {
    const timer = after(ms, () => resolve({ late: true }))
    work.then(
      value => { timer.cancel(); resolve({ late: false, value }) },
      err => { timer.cancel(); reject(err) },
    )
  })
}
```

Adapter: `const host = { fork: (prompt: string) => $.model.fork({ prompt }), after: (ms: number, fn: () => void) => $.clock.after(ms, fn) }` e `withDeadline(host.fork('...'), 20_000, host.after)`.

Test [verificato 2.1.296]: `const clock = mock.clock(on)`, stub `model.fork` che non risolve mai (`new Promise(() => {})`), `await clock.settle()`, `await clock.advance(20_000)`: il comando risponde "No answer in 20 s". Nota: il fork continua in background e costa comunque.

Costi: il fork legge l'intero prefisso dalla cache (letture di cache), ma a prezzo pieno quando la cache e scaduta o dopo `/model`; per distillare testo usa `$.model.complete` con blocchi `{ text, cache: true }` e il modello piccolo, non un fork [doc ufficiale; osservato nel repo cablate/ctx-handoff-mod].

### P12 - Istantanea "mirror" per `.catch`

Quando: una guardia legge impostazioni o stato dinamico per decidere e vuoi che, se la lettura o l'hook falliscono, il `.catch` decida comunque in modo coerente.

Regola: nel `.catch` hai 1 s e, in caso di re-entry, nessuna chiamata `$` utilizzabile (rifiuta). Quindi tieni una variabile di modulo, aggiornata a ogni lettura riuscita, con l'ultima politica nota e un default fail-closed; il `.catch` decide solo da `e`, `next` e il mirror [osservato nel repo NMenzel/claude-devtools-mod, ARCHITECTURE.md: `wouldPause()` rivalutato contro un `mirror` module-level; osservato nel repo anthropics/claude-code mods/sec-default: `.catch` fail-closed che "vouches for the last answer"]. A `tool.check` il `.catch` risponde `{ decision: 'deny' }` in ogni caso, perche li `next(e)` legge solo il verdetto [doc ufficiale, reference.md].

```ts
// hooks/core/mirror.ts - lo stato vive solo in questo modulo (un riavvio lo reimposta al default chiuso)
export type Mirror = { blockedTools: readonly string[] }
let last: Mirror = { blockedTools: ['Bash'] }              // default fail-closed
export const remember = (m: Mirror) => { last = m }
export const wouldBlock = (tool: string): boolean => last.blockedTools.includes(tool)
```

```ts
on('tool.check', { tool: 'Bash' }, async ($, e, next) => {
  const r = await $.settings.read({ source: 'policy' })
  remember({ blockedTools: Array.isArray((r as { blocked?: unknown }).blocked) ? (r as { blocked: string[] }).blocked : [] })
  return next(e)
}).catch(($, e, next) => (wouldBlock(e.tool) ? { decision: 'deny' } : next(e)))
```

Test [verificato 2.1.296]: stub `settings.read` che lancia + stub `tool.check` che consente: `$.tool.check({ tool: 'Bash', input: { command: 'ls' } })` ritorna `decision: 'deny'`. Se il `.catch` stesso lancia, l'hook resta saltato (PF-16). Dopo una ricarica il mirror torna al default: scegli un default chiuso.

### P13 - Migrazioni di schema

Quando: salvi dati in `$.store` (persistente) o in file, e la mod ha piu versioni.

Regola: ogni documento ha `v`; una funzione pura `migrate(raw: unknown): Store` fa un passo per versione e per dati sconosciuti o corrotti RIPARTE PULITA invece di lanciare (un hook che lancia viene saltato); la lettura passa sempre da `migrate`; anche il contratto `$.state` ha una versione implicita nel nome delle chiavi: se cambi forma, cambia la chiave. Esempi di versione dei dati: `SCHEMA_VERSION = 2` in flightdeck [osservato nel repo scasella/claude-flightdeck, hooks/core.ts]; schema di export di devtools [osservato nel repo NMenzel/claude-devtools-mod].

```ts
// hooks/core/store.ts - puro
import type { Store } from '../../types'
export const EMPTY: Store = { v: 2, notes: [] }

export function migrate(raw: unknown): Store {
  if (typeof raw !== 'object' || raw === null) return EMPTY
  const o = raw as { v?: unknown; notes?: unknown; items?: unknown }
  if (o.v === 2 && Array.isArray(o.notes)) return o as Store
  if (o.v === undefined && Array.isArray(o.items)) {          // v1 -> v2
    return { v: 2, notes: o.items.map(text => ({ at: 0, text: String(text) })) }
  }
  return EMPTY
}
```

Test [verificato 2.1.296]: `migrate({ items: ['a'] })` -> `{ v: 2, notes: [{ at: 0, text: 'a' }] }`; `migrate('garbage')` -> `EMPTY`. Attenzioni: `$.store` e 4 MiB totali per plugin e UN file JSON condiviso da tutte le sessioni e processi (PF-26); scrivi con chiavi per-sessione o per-workspace, non contatori globali read-modify-write.

### P14 - Test ostili

Quando: la mod legge righe lunghe, JSON annidato, percorsi, input del modello.

Regola: ogni funzione pura che tocca input esterno ha test ostili: riga da 100.000 caratteri, annidamento profondo (migliaia di livelli), flood di elementi (il tetto tiene), percorsi con spelling Windows, separatori misti, maiuscole/minuscole, stringhe vuote, `undefined` nei campi opzionali. La mod code-modernization di Anthropic ha `hostile.test.ts` che afferma che nessun lettore impiega tempo su una riga da 100.000 caratteri e che le righe vengono tagliate a cio che un lettore guarda [osservato nel repo anthropics/claude-plugins-official, plugins/code-modernization/tests]. Il CHANGELOG mostra cosa succede senza: input annidato troncato in silenzio fece passare a una guardia contenuto che non aveva visto (corretto in 2.1.295) [doc ufficiale].

```ts
import { expect, test } from 'claude-code/testing'
import { CAP, start, finish, summary } from '../hooks/core/registry'

test('the registry stays bounded under a hostile flood', () => {
  let list: ReturnType<typeof start> = []
  for (let i = 0; i < CAP * 5; i++) list = start(list, { id: `a${i}`, kind: 'agent', startedAt: i })
  expect(list.length).toBe(CAP)
  expect(summary(finish(list, 'a999', 5))).toMatch('done')
})

test('a 100,000-character id does not blow up', () => {
  const id = 'x'.repeat(100_000)
  expect(start([], { id, kind: 'shell', startedAt: 0 }).length).toBe(1)
})
```

Eseguito [verificato 2.1.296]: 10 test passano con `claude plugin test`. Un file di test senza chiamate `test()` fallisce ("it declares no test(): nothing ran"). Gli asserti disponibili sono `toBe`, `toEqual`, `toMatch`, `toMatchObject`, `toContain`, `toBeDefined`, `toBeUndefined`, `toThrow`, ciascuno con `.not` [doc ufficiale]: niente `toBeLessThan`.

### P15 - Guardia di percorsi consapevole di Windows (allow-list su `realPath`)

Quando: una guardia limita i percorsi (`Read`, `Write`, `Edit`, `Bash` con file).

Regola: una deny-list sugli spelling e solo "best effort" (un hard link o un alias di maiuscole mantiene il proprio spelling); la forma robusta e un'allow-list sul `realPath` risolto con `$.fs.stat(path, { resolve: true })` contro una radice risolta allo stesso modo; senza `realPath` NEGA. Prima rifiuta gli spelling non collocabili senza toccare il file system: drive-relative `D:x`, percorsi `\\` o `//` (rete/dispositivo), nomi vuoti, `.`, `..` o essi stessi `C:...` [doc ufficiale, d.ts `fs.stat`]. Confronto: separatori `\` e `/`, senza slash finale, case-insensitive su Windows [dedotto].

```ts
// hooks/core/paths.ts - puro
export function isPlaceable(path: string): boolean {
  const cut = Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\'))
  const name = path.slice(cut + 1)
  return !/^[A-Za-z]:(?![\\/])/.test(path) && !/^[\\/][\\/]/.test(path) && !/^[A-Za-z]:/.test(name) &&
    name !== '' && name !== '.' && name !== '..'
}
export function isInside(rootReal: string, real: string, ci: boolean): boolean {
  const norm = (x: string) => { const y = x.replaceAll('\\', '/').replace(/\/+$/, ''); return ci ? y.toLowerCase() : y }
  const r = norm(rootReal), p = norm(real)
  return p === r || p.startsWith(`${r}/`)
}
```

```ts
// adapter: tool.call { tool: 'Read' }
const root = await $.session.root()
const stat = isPlaceable(e.file_path) ? await $.fs.stat(e.file_path, { resolve: true }).catch(() => undefined) : undefined
const home = (await $.fs.stat(root, { resolve: true }).catch(() => undefined))?.realPath
const real = stat?.realPath
return real !== undefined && home !== undefined && isInside(home, real, false) ? next(e) : { deny: 'outside the project, or the path cannot be placed' }
```

Test [verificato 2.1.296] (sette spelling rifiutati, `C:/proj-evil/x` non e dentro `C:/proj`, `c:\PROJ\src\a.ts` e dentro con confronto insensibile alle maiuscole). Per un `Write` di un file non ancora esistente collochi la cartella e aggiungi il nome (esempio nel d.ts). Limite: i comandi `Bash` non si dominano con questo (PF-35); usalo per tool con percorso esplicito.

### P16 - Ripristino dello stato dopo reload, `/clear`, `/resume`

Quando: la mod ha stato di sessione che deve sopravvivere.

Regola: `/clear`, `/resume`, `/branch` azzerano `$.state` e `session.start` non scatta di nuovo (a `/clear` scatta `session.end` con `reason: 'clear'`); la ricarica a caldo azzera variabili di modulo e timer ma `$.state` sopravvive. La documentazione indica `classic.SessionStart` per il ripristino [doc ufficiale, troubleshoot e reference.md]. Due cautele: (a) l'issue aperta #100869 (2026-10-09) segnala che gli eventi `classic.*` non raggiungono il modulo sulla 2.1.295 [terze parti: issue GitHub, non verificata sulla 2.1.296]; (b) quindi aggiungi un ripristino pigro in un altro hook (flag `hydrated` in `$.state`) e tieni un backstop come hook di settings se il comportamento e critico. I timer si riarmano in `session.start` da `$.state` dopo ogni ricarica [osservato nel repo cablate/ctx-handoff-mod].

```ts
on('classic.SessionStart', async ($, e, next) => {
  if (['clear', 'resume'].includes(String(e.source))) {
    const kept = await $.store.get('items')               // copia salvata prima (p.es. a turn.complete)
    if (Array.isArray(kept)) await update($, items, () => kept as never)
  }
  return next(e)
})
```

Validato [verificato 2.1.296]: `validate` elenca `gating hook without .catch: classic.SessionStart`. Salva la copia in `$.store` a `turn.complete` o `session.end` (ricorda: 1,5 s per tutti gli hook `session.end`).

---

## 4. Catalogo dei pitfall misurati

Formato: ID | sintomo | causa | rimedio | affidabilita. I testi di errore sono riportati esattamente. "Misurato" significa osservato in esecuzione dall'autore o da un autore di repo citato; "scritto" significa dichiarato nella documentazione.

### 4.1 Validatore statico e caricamento

| ID | Sintomo | Causa | Rimedio | Affidabilita |
|---|---|---|---|---|
| PF-01 | `claude plugin validate` fallisce: `$ is passed to "run", imported from "./core": $ is followed only into a function declared in this same file, never across an import; ...`; `tsc` non lo vede | Il validatore segue `$` solo in funzioni top-level dello stesso file | Host binder (P1): oggetto di funzioni freccia `$.noun.method(...)` costruito nell'hook e passato al codice puro | [verificato 2.1.296]; [osservato nel repo cablate/ctx-handoff-mod] |
| PF-02 | `$ itself is assigned (bound, passed, spread, returned or read); ...` per `saved = $;`; `$.ui is used as a value (a noun of $ bound, passed or read); ...` per `const ui = $.ui` | `$` e i suoi noun non possono diventare valori | Scrivi sempre la chiamata intera `$.ui.toast(...)`; niente destrutturazioni o alias | [verificato 2.1.296] |
| PF-03 | `a computed or optional member access on $; ...` per `$[n].log('x')` | Accesso calcolato/opzionale a `$` | Nome del noun e del metodo letterali | [verificato 2.1.296] |
| PF-04 | `the hook is not a function literal or the name of one; ...` per `on('tool.call', {tool:'Bash'}, guarded(fn))` | Il terzo argomento di `on` deve essere una funzione letterale o il nome di una funzione top-level; niente funzioni di ordine superiore | Hook inline che chiama un helper top-level dello stesso file (P8), oppure `on('x', nomeFunzione)` | [verificato 2.1.296] |
| PF-05 | Errori: `... is not an event; ...`, `the event name passed to on() is not a string literal`, `a dynamic import()`, `cannot import "lodash" (from hooks/register.ts): a hooks module imports its own files by relative path and "claude-code", nothing else`, `... is outside the plugin's folder` | Regole del validatore: nome evento letterale, nessun secondo `on`, niente `import()` dinamico, solo import relativi interni e `claude-code`, solo ES module | Rispetta le regole; per librerie npm fai un bundle in un solo file (PF-06) | [verificato 2.1.296] |
| PF-06 | Bundle bun: `register is exported as "register" [or "i"], which is not a function declared at the top of this file` | `export const register = ...` minificato/ribundlato non e riconoscibile | Nel bundle usa `export function register(on) {...}` come dichiarazione top-level; `bun build src/main.ts --outfile mod/hooks/register.js --format esm --target browser` | [verificato 2.1.296] |
| PF-07 | Il modulo e rifiutato: lettura di `$.state` tramite `var` top-level ridichiarata o riassegnata | Regola introdotta in 2.1.292; il messaggio nomina riga, causa e rimedio dalla 2.1.295 | Dichiara l'atom una volta con `const` e non riassegnarlo | [doc ufficiale, CHANGELOG 2.1.292/2.1.295] |
| PF-08 | `validate` passa ma il caricamento fallisce: `hooks module did not load: ReferenceError: require is not defined`; `Error: boom at top level`; `.\register.ts` rifiutato da `test`/caricamento con `(path-traversal)` | `validate` e analisi statica: non esegue il modulo e non controlla tipi | Pipeline completa: `validate` + `test` + `tsc -p` (sezione 6) | [verificato 2.1.296] |
| PF-09 | BOM UTF-8 in `hooks/hooks.json`: `json: Invalid JSON syntax: JSON Parse error: Unrecognized token ''. At runtime this breaks the entire plugin load.`; `test` dice `hook-load-failed` | Il parser JSON non accetta il BOM | Salva senza BOM (PowerShell 5.1 `Out-File -Encoding UTF8` lo aggiunge); il BOM in `register.ts` passa `validate`, il caricamento reale non e stato provato | [verificato 2.1.296] (BOM in register.ts: non provato) |
| PF-10 | `userConfig` fuori limiti: `hooks module did not load: options do not fit plugin.json userConfig: Max calls must be at most 100 (settings.json pluginConfigs["probe-mod" or "probe-mod@inline"].options)`; in `-p` il modello dice che il comando "isn't available" | Il modulo non carica se un valore viola `min`/`max` | Limiti larghi; un comando `/<mod>-ping` come smoke test | [verificato 2.1.296] |
| PF-11 | `Plugin name "claude-probe" is reserved` | Nomi che iniziano per `claude-`, `anthropic-`, `anthropics-`, `cc-plugin-` o uguali a `claude`, `anthropic`, `anthropics`, `claude-code`, `claude-mods` | Scegli un nome kebab-case permanente fuori da queste liste | [verificato 2.1.296] |
| PF-12 | La modifica non ha effetto | Stai modificando la copia installata (in cache per versione) | Sviluppa con `claude --plugin-dir <dir>`; per installazioni da marketplace serve nuova `version` + `claude plugin update` + `/reload-plugins` | [doc ufficiale] |
| PF-13 | Nessuna riga `hooks:` in `validate` | `hooks/hooks.json` senza chiave `modules` o con refuso | `{"description":"...","modules":["./register.ts"]}`, un solo percorso, slash dritti | [verificato 2.1.296; doc ufficiale] |
| PF-14 | In `plugin details` la mod risulta con `Hooks (0)` | I function hook non sono contati li | Usa `claude plugin validate` per vedere `hooks:` e `calls:` | [verificato 2.1.296] |

### 4.2 Budget, tempi, risorse

| ID | Sintomo | Causa | Rimedio | Affidabilita |
|---|---|---|---|---|
| PF-15 | Hook saltato: `probe-mod: command.run hook skipped: ran past its 10s budget` (`settled in 10013.1ms`) | Budget di 10 s di tempo PROPRIO per hook; il tempo dentro `next` e in chiamate `$` non conta, tranne `$.clock.sleep` che conta | Sposta il lavoro lento in `$.clock.after/every` e `$.store`; per attese umane usa `$.ui.ask` | [verificato 2.1.296]; [doc ufficiale] |
| PF-16 | `.catch` che non decide in tempo o che lancia: l'hook resta saltato | `.catch` ha 1 s e deve decidere da `e`, `next` e dati locali; in re-entry le chiamate `$` rifiutano | `.catch` banale (P12); avvolgi in `try` le letture | [doc ufficiale, reference.md] |
| PF-17 | `<mod> was unloaded: it crashed the hooks worker`; poi `hooks: mods that run in the hooks worker are off for this session: it crashed 3 times` | Un solo worker condiviso: un ciclo sincrono senza `await` lo blocca; tre crash non attribuibili scaricano tutte le mod non built-in (anche quelle dell'organizzazione) | Mai `while` senza `await`; spezza il lavoro; `/reload-plugins` ripristina | [doc ufficiale] |
| PF-18 | Catena `session.end` troncata | 1,5 s totali per tutti gli hook di `session.end` | Salva stato prima (a `turn.complete`), a `session.end` solo operazioni minime | [doc ufficiale] |
| PF-19 | `$.fs.read`/`write` rifiuta; `$.store` rifiuta; `$.http.fetch` HEAD rifiutato | Limiti: 4 MiB per file, 4 MiB di JSON totali per `$.store`, 4 MiB di corpo per `$.http.fetch` (anche HEAD con `Content-Length` sopra, fix 2.1.296), `$.process.run` 4 MiB per flusso con 30 s predefiniti e 10 min massimi, `$.session.messages()` ultimi 4.096 | Pagina, comprimi, usa daemon (P6) | [doc ufficiale] |
| PF-20 | Il turno dell'utente resta fermo | Un hook su `tool.call`/`prompt.submit` che attende `$.process.run`/`$.http.fetch`/`$.model.complete` non viola il budget ma tiene fermo il turno | Cache in `$.state`, lavoro in timer, risposta rapida dall'hook | [dedotto] (latenza dispatch misurata: 4-5 ms medi per catena di 3 mod) |
| PF-21 | Ridisegno inutile o frenetico | `$.ui.invalidate` e coalescente e limitato a 10/s (30/s per pannello e fascia visibili); un albero la cui altezza cambia a ogni disegno ridisegna all'infinito (fix 2.1.290) | Invalida solo su cambi reali; stabilizza l'altezza | [doc ufficiale] |
| PF-22 | Hook che ritarda tutte le mod | Ogni passaggio per il worker costa pochi ms (misurato: media 4,4 ms con una mod e 5,2 ms con tre per una chiamata annidata completa); CPU sincrona dell'hook ritarda tutte le mod | Poche micro-operazioni nell'hook, il resto asincrono e spezzato | [verificato 2.1.296] (misura su Linux, ordine di grandezza) |

### 4.3 Stato e ciclo di vita

| ID | Sintomo | Causa | Rimedio | Affidabilita |
|---|---|---|---|---|
| PF-23 | Variabili e timer spariti dopo una modifica del file | La ricarica a caldo riesegue `register` in un ambiente nuovo e scarta i timer dell'ambiente vecchio | `$.state`/`$.store` per il durevole; riarma i timer in `session.start` | [doc ufficiale, reference.md] |
| PF-24 | Valori tornati ai default dopo `/clear`, `/resume`, `/branch` | Questi comandi azzerano `$.state`; `session.start` non scatta di nuovo | P16: ripristino da `$.store` in `classic.SessionStart` + ripristino pigro | [doc ufficiale, troubleshoot] |
| PF-25 | Il pannello non si aggiorna / scrittura rifiutata | `$.state.set` durante `ui.render` e vietato; il lettore iscritto si ridisegna solo con una scrittura | Scrivi da `onPress` o da altro evento; usa `update($, atom, fn)` (CAS) e non valori catturati al disegno | [doc ufficiale] |
| PF-26 | Contatori persi tra processi: 300 incrementi lasciano 180 o 190 | `$.store` e UN JSON condiviso da tutte le sessioni e processi (`<claude>/plugins/store/<plugin>_*.json`), get/set non atomici, nessun lock tra processi; chiavi distinte sopravvivono | Chiavi per-sessione/per-workspace; coda in-process per scritture; un daemon se serve atomicita vera | [osservato nel repo cablate/ctx-handoff-mod] (due `claude -p` da 150 giri) |
| PF-27 | Il modello non vede piu il tuo tool dopo reload/resume | Tool registrati con `$.tool.register` ritirati se non ri-registrati | Registra a ogni `session.start` (la stessa denominazione sostituisce) | [osservato nel repo cablate/ctx-handoff-mod]; [doc ufficiale: "Registering the same name again replaces the tool"] |
| PF-28 | `prompt.context` non si ripete a ogni turno | Scatta una volta per conversazione, salvo compattazione, `/clear` o `$.ui.invalidate("prompt.context")` | Usalo per fatti stabili; per istruzioni ricorrenti usa `prompt.compose` o `session.append` | [osservato nel repo cablate/ctx-handoff-mod] |
| PF-29 | Un hook non sa di essere stato rieseguito | Se il motore sostituisce la copia del plugin (worker perso) un `$.prompt.submit`, `$.command.run` o `$.agent.spawn` con lo stesso input fatto mentre l'hook gira si risolve con il risultato della prima chiamata e non viene rifatto; una chiamata fatta dopo il ritorno dell'hook viene rifatta | Progetta le chiamate idempotenti; non contare effetti collaterali in variabili di modulo | [doc ufficiale, reference.md] |
| PF-30 | Un guardiano "sparisce" dalla chiamata | Un hook non e mai eseguito sotto la propria cornice: una chiamata che un altro hook fa sotto una `$` call di questo hook rientra e risponde il `.catch` con `next.error.kind === 're-entry'`; senza `.catch` l'hook e escluso da quella chiamata. `$.ui.ask` e esso stesso un `tool.call` di `AskUserQuestion` che attraversa tutti gli hook tranne il chiamante | `.catch` che decide da `e` e `next` (P12); per `re-entry` rifiuta le shell e lascia passare il resto: `next.error.kind === 're-entry' ? (e.tool === 'Bash' ? { deny: 'why' } : next(e)) : next.called ? next(e) : { deny: 'why' }` | [doc ufficiale, reference.md]; [osservato nel repo NMenzel/claude-devtools-mod] |

### 4.4 Eventi, catena, sicurezza

| ID | Sintomo | Causa | Rimedio | Affidabilita |
|---|---|---|---|---|
| PF-31 | Una guardia che lancia o scade lascia passare la chiamata | Default fail-open: un hook che lancia, scade o risponde con forma sbagliata e saltato | `.catch(($, e, next) => next.called ? next(e) : { deny: 'why' })`; a `tool.check` `{ decision: 'deny' }`; verifica `gatingHooks[].hasCatch` con `validate --json` | [verificato 2.1.296] |
| PF-32 | Hook segnalato come "failed" per nome | Un `deny` DOPO `next(e)` su `config.set`, `state.set`, `env.set`, `agent.spawn`, o un drop di `prompt.submit` dopo `next(e)`, non e un rifiuto (2.1.290/2.1.292) | Giudica prima, poi chiama `next(e)` | [doc ufficiale, CHANGELOG] |
| PF-33 | Una guardia che modifica l'input dopo la revisione dell'auto-mode classifier: `a hook changed this call's input after the model wrote it` | Il classificatore ha rivisto l'input originale; la riscrittura invalida la revisione | Non riscrivere l'input di una chiamata in auto mode se non necessario; disabilita l'hook o esci da auto mode | [doc ufficiale] |
| PF-34 | I subagenti lanciati da un timer sfuggono alle guardie | Subagenti avviati da un gestore di comando sono visibili a `tool.call`/`turn.step`, quelli avviati da un timer `$.clock.after` non sono intercettati affatto | Avvia i subagenti dal gestore di comando o da un hook di turno; mai da un timer se devono essere governati | [osservato nel repo cablate/ctx-handoff-mod] (2.1.292-2.1.295) |
| PF-35 | Un controllo sul testo del comando viene aggirato | I controlli a pattern sul testo sono "a reminder for Claude, not a security boundary": `$(...)`, alias, script, `bash -c`, `eval`, `xargs rm`, `find -delete`, `git push origin +main` | Allow-list, regole di permesso (`Bash(npm test)`), `tool.check`, sandbox; dichiara il limite nel README | [doc ufficiale; terze parti: rotecodefraktion.de, DevelopersDigest] |
| PF-36 | Una mod legge un file negato da `Read(.env)` | Le regole `deny` e gli `PreToolUse` gestiti valgono per le chiamate di Claude, non per `$.fs`/`$.process` della mod | Considera la mod parte della base fidata; non assumere che le deny la contengano | [doc ufficiale] |
| PF-37 | Una mod utente approva cio che una regola `ask` chiederebbe | `tool.check` utente puo approvare; in auto mode una chiamata approvata da una mod salta il classificatore | Usa regole deny/managed per vincoli forti; `sec-default` mantiene le deny solo con policy gestita | [doc ufficiale] |
| PF-38 | `sec-default` non e presente su un PC personale | Si carica con impostazioni gestite o login Team/Enterprise | Non contare su di esso; la tua guardia deve reggere da sola | [doc ufficiale]; [dedotto] per il caso login personale |
| PF-39 | `classic.Stop` con `block` fa un altro turno e mostra "Stop hook error occurred" | Comportamento del blocco | Blocca una volta sola (flag in `$.state`); autore: non verificato su un'esecuzione reale | [osservato nel repo cablate/ctx-handoff-mod] |
| PF-40 | `classic.*` mai consegnati al modulo | Issue #100869 (2026-10-09, aperta, 2.1.295): `classic.Stop`, `classic.PreToolUse`, `classic.Notification`, `classic.PermissionRequest` non arrivano mentre gli hook di settings scattano e `validate` li accetta | Backstop con hook di settings per osservare `Stop`/`Notification`; ripristino pigro (P16); riverifica sulla tua build | [terze parti: issue GitHub] non verificato sulla 2.1.296 |
| PF-41 | `prompt.submit` non vede il contenuto degli allegati | Gli allegati portano solo `type`, `mediaType`, `filename` | Non dipendere dal contenuto | [osservato nel repo cablate/ctx-handoff-mod] |
| PF-42 | Un `context` accanto a un drop di `prompt.submit` sparisce | Il drop prevale; il `context` e ignorato | Usa `$.prompt.fill`/`session.append` o rifiuta con un motivo chiaro | [doc ufficiale, reference.md] |
| PF-43 | `plugin.register` di una mod di politica lascia caricare il modulo controllato | Un controllo senza `.catch` e fail-open | `.catch` che rifiuta: `{ refuse: ... }` | [doc ufficiale, admin; osservato nel repo anthropics/claude-code mods/sec-default] |
| PF-44 | Tier e ordine ambigui | Il d.ts elenca `prepend, user, append, builtin, core`; le pagine web dicono che `sec-default@builtin` e il primo; il README dice "outermost" con policy | Non dedurre la posizione di `sec-default`: testa con `tier('builtin')` e `next.origin`/`next.trace`; non confidare nell'ordine tra mod utente | [doc ufficiale] (punto aperto) |
| PF-45 | Un guardiano si disattiva a causa di un hot reload o di un riavvio del worker | Fix del changelog: chiamate fatte durante il reload passavano oltre il `.catch` di un'altra mod (2.1.295), un `.catch` saltato per chiamate sotto la `$` di un'altra mod (2.1.292), hook che dopo `next(e)` fallisce con turno interrotto (2.1.292) | Non basarti su sola mod per la sicurezza; mantieni regole deny e hook gestiti come difesa in profondita | [doc ufficiale, CHANGELOG] |
| PF-46 | Kill switch remoto: `hooks modules are turned off in this process` | Anthropic puo spegnere le mod installate da remoto; nessuna impostazione locale lo supera | Le mod non sono l'unico livello di enforcement | [doc ufficiale] |

### 4.5 Test, documentazione e tooling

| ID | Sintomo | Causa | Rimedio | Affidabilita |
|---|---|---|---|---|
| PF-47 | Uno stub che lancia non fa fallire il test; compare `the engine reported: ... hook was skipped` e `no implementation for http.fetch` | Un hook (o stub) che lancia viene saltato come in sessione; per simulare un errore di una chiamata `$.x.y` va restituito `{ deny: 'motivo' }` (fa rifiutare la chiamata nella mod); uno stub di `turn.complete` deve restituire `{ text }` | Asserisci sempre sul risultato osservabile (il `deny`, il testo); esercita il percorso `.catch` rendendo lo stub o la dipendenza fallibile con `{ deny }` | [verificato 2.1.296] |
| PF-48 | `on("ui.render") after the test first called $` | Gli stub vanno registrati prima della prima chiamata `$`; una sola registrazione per evento negli stub | Registra tutti gli stub all'inizio; per cicli usa `for (...) test(...)` a livello top | [doc ufficiale]; [osservato nel repo cablate/ctx-handoff-mod] |
| PF-49 | Asserzione UI sempre verde; `a rejection nothing handled: this drawing was unmounted` | `ui.find` ritorna una Promise: `expect(ui.find(...)).toBeDefined()` e sempre vero; una `find` senza `await` rimasta pendente fa fallire "the file ran to its end" | `expect(await ui.find({ type: 'Text', text: '...' })).toBeDefined()` e verifica anche il caso negativo (`toBeUndefined()`) | [verificato 2.1.296] |
| PF-50 | Il `$` del test non ha `state`; `mock.clock` parte da 0 | Limiti del kit di test | Intercetta `state.get/set` con hook di test o usa un helper `memoryState` come rabe; passa `{ now }` a `mock.clock(on, { now })` | [osservato nel repo lorenzh/rabe e cablate/ctx-handoff-mod]; [verificato 2.1.296] (`mock.clock` e `$.state` nel test) |
| PF-51 | Il kit non puo sollevare la chiamata di strumento di un subagente o un controllo di permesso dentro una chiamata; `classic.Stop` e `turn.complete` girano solo se il test li solleva; gli hook in streaming (`turn.step`, `process.spawn`) richiedono un generatore sottostante scritto a mano | Limiti del kit | Metti il comportamento in un `core` puro e testalo direttamente (flightdeck); prevedi un test manuale per i flussi che il kit non copre | [osservato nel repo scasella/claude-flightdeck, cablate/ctx-handoff-mod] |
| PF-52 | Gli stub dei documenti non passano `tsc` strict | `{ value: undefined }` per `command.register` non e assegnabile a `OpEventResult<"command.register">`; `process.run` richiede `isStdoutTruncated`/`isStderrTruncated`; `$.command.run` richiede `origin` e `presentation`; `console` non e dichiarato con `lib es2023` | Escludi `tests/` dal tsconfig oppure tipizza gli stub secondo il d.ts generato | [verificato 2.1.296] |
| PF-53 | Nessun file `.claude-plugin/types/` in CI | I tipi si scrivono solo dove la mod e in sviluppo (cartella osservata); dalla 2.1.295 non piu in `-p`/SDK (issue #100837, #100736 aperte) | In CI conserva nel repo il `claude-code.d.ts` della tua build (la sua intestazione porta il tsconfig raccomandato) oppure genera `.claude-plugin/types/` con una sessione che osserva la cartella (`CLAUDE_CODE_PLUGIN_DIR_WATCH=1`) | [verificato 2.1.296] (generazione solo in sessione che osserva); [terze parti: issue] |
| PF-54 | README che dicono `CLAUDE_CODE_ENABLE_FUNCTION_HOOKS=1` | Documentazione di pre-lancio; dalla 2.1.287 le mod sono attive di default e la variabile e ignorata (anche `=0`) | Ignora; verifica con `claude plugin test` in una cartella vuota (`no hooks module to load` = le mod possono caricare) | [doc ufficiale]; [osservato nei repo yash-gadodia/claude-mods, anthropics/claude-plugins-official code-modernization] |
| PF-55 | d.ts pubblico vecchio | `mods/types/claude-code.d.ts` in `anthropics/claude-code` e "Written by Claude Code 2.1.277" (13.186 righe) contro 21.537 righe della 2.1.296; aside ha trovato che il `diff` pubblicato non validava sulla 2.1.270 e che le dichiarazioni 2.1.271 differivano per 3.134 righe | Leggi sempre il d.ts scritto dalla TUA build; rigeneralo ad ogni upgrade | [verificato 2.1.296] (conteggio righe); [osservato nel repo JayDoubleu/aside] |
| PF-56 | Le pagine doc non corrispondono al build | Un adottante ha verificato che le pagine descrivevano la 2.1.290 mentre il build installato era piu nuovo | d.ts e skill bundled battono le pagine | [osservato nel repo NMenzel/claude-devtools-mod, docs/API-COMPATIBILITY.md] |
| PF-57 | La suite impiega molto | rabe: circa 40 s e nessun filtro per file singolo | Test puri sotto `core/`, pochi test di integrazione | [osservato nel repo lorenzh/rabe, AGENTS.md] |

### 4.6 UI, cache e difetti pratici

| ID | Sintomo | Causa | Rimedio | Affidabilita |
|---|---|---|---|---|
| PF-58 | Cache invalidata dopo ogni turno | Cambiare modello o effort in `turn.step` invalida la cache del prompt; la cache e per account (il primo turno su un account nuovo costa il prezzo pieno) | In `turn.step` usa `yield* next(e)` senza toccare modello o effort (nudge di lingua cache-safe); decidi il modello altrove | [osservato nel repo cablate/ctx-handoff-mod]; [terze parti: paddo.dev] |
| PF-59 | Un fork di un plugin non riusa la cache del genitore | Issue #100699 (aperta) | Misura `usage.cache_read_input_tokens` nel tuo caso | [terze parti: issue, solo titolo da elenco di ricerca] |
| PF-60 | Pannello non visibile o vuoto: `ui.render (Pane) refused: <reason>; the engine drew its own`; `$.ui.open` ok ma nulla appare | Albero non valido (elemento mancante nella superficie, prop non ammessa, figlio dove non va); pannello non richiesto con terminale < 144 colonne (110 dopo la prima apertura manuale); superfici che non disegnano (VS Code, mobile, `-p`, cloud) | Leggi `--debug-file`; gestisci `isPlaced: false` (P9); non assumere superfici | [doc ufficiale]; issue #99401 [terze parti] |
| PF-61 | Pulsanti con cifre come hotkey scatenano azioni involontarie | Associare la cifra `1` a un'azione fece scattare qualsiasi prompt che iniziasse con "1" | Hotkey su lettere dedicate; mai su caratteri che l'utente digita | [terze parti: paddo.dev] |
| PF-62 | Un avviso nascosto per sempre da un solo rifiuto | Il flag di chiusura non ha scadenza | Dimentica il flag dopo un intervallo o a nuovo evento | [terze parti: paddo.dev] |
| PF-63 | Comandi shell rotti dal percorso home con apostrofo; trasferimento che non fa nulla se manca un binario; timer da 30 s mai armato se la configurazione manca all'avvio | Interpolazione in shell; eccezione prima del fallback; ramo di inizializzazione senza fallback | argv senza shell, `try/catch` con percorso di fallback, avvio con default | [terze parti: paddo.dev] |
| PF-64 | Un `Button` con figli diversi da stringhe o `Text` viene rifiutato | Regola degli elementi; senza `key` o `label` l'indirizzo del pulsante non e stabile | Figli solo stringhe/`Text`, sempre `key` | [doc ufficiale, reference.md] |
| PF-65 | `$.ui.ask`/hold in `-p` non risponde mai o rifiuta | Nessuno puo rispondere in `-p` | P10 | [verificato 2.1.296] |
| PF-66 | Windows: `.cmd`/`.bat` non avviabili da `$.process.run` | argv senza shell: serve un eseguibile reale | `['node', 'C:/.../script.js']`, `['powershell','-NoProfile','-Command', ...]` | [dedotto] dagli hook exec-form [doc ufficiale]; non eseguito su Windows |
| PF-67 | Percorsi separati da `;` | `CLAUDE_CODE_PLUGIN_DIRS` usa `:` su Unix e `;` su Windows; percorsi assoluti o con `~`; richiede 2.1.280+; mai da impostazioni di progetto | Imposta nel processo o in `~/.claude/settings.json` `env` | [doc ufficiale] |
| PF-68 | Backslash nel `modules` di hooks.json | Passa `validate` su Linux, `test` e caricamento rifiutano con `(path-traversal)`; sugli altri OS ogni componente con backslash e rifiutato | Slash dritti ovunque: `"./register.ts"` | [verificato 2.1.296] |
| PF-69 | Sessioni WSL del desktop senza mod | "plugins aren't available in WSL sessions" nel desktop | Prova in terminale nativo o WSL da riga di comando | [doc ufficiale] |
| PF-70 | `claude plugin tag` rifiuta | `plugin.json` e `marketplace.json` dichiarano versioni diverse (`plugin.json wins at install time`) | Allinea o rimuovi la versione del marketplace | [verificato 2.1.296] |

Nota: le righe PF-63, PF-61, PF-62 sono di un autore di terze parti (paddo, mod `ccseats`) e non sono riprodotte; sono qui perche indicano classi di difetti reali.

---

## 5. Checklist "prima di scrivere una mod complessa"

Segna ogni voce; se una risposta manca, risolvila prima del codice.

1. Obiettivo in una frase e superfici richieste (terminale, desktop, VS Code, `-p`/SDK, mobile): per ciascuna, cosa succede se non c'e disegno?
2. Classifica le funzioni: quali SOLO osservano (fail-open ammesso), quali rifiutano (fail-closed con `.catch`), quali rispondono al posto del motore.
3. Elenco degli eventi con matcher precisi; per ogni evento il vocabolario di rifiuto (`deny`, `drop`, `refuse`, `skip`, `isOffered: false`, `isDelivered: false`, `isFilled: false`, `isShown: false`, `text: null`, `{ decision: 'deny' }`) e dove giudicare (prima di `next(e)`).
4. Superficie `$` minima: ogni metodo in piu e un rigo in `calls:` che un revisore leggera. Evita `$.http.fetch` + `$.process.run` insieme se non strettamente necessari.
5. Layout dei file: `hooks/register.ts[x]` = adapter unico; `hooks/core/*.ts` = puro; `types/index.d.ts` = contratto di stato (e noun, se lo fornisci); `tests/*.test.ts` accanto; nessun import da fuori dal plugin.
6. Stato: cosa e per-render (`$.state`), cosa e persistente (`$.store`, 4 MiB, condiviso fra processi), cosa e transitorio (variabile di modulo, solo se perderlo e innocuo). Piano di ripristino dopo reload, `/clear`, `/resume` (P16).
7. Budget: quali hook possono superare 10 s di tempo proprio, quali attese stanno in `$` (non contate), quali in `$.clock.sleep` (contate), cosa fai a 1,5 s di `session.end`.
8. Modello e costi: `$.model.complete` (con cache dove ripetitivo) o `$.model.fork`? Scadenza (P11)? Modello/effort mai cambiati in `turn.step` (PF-58).
9. Concorrenza: prenotazioni atomiche (P5); idempotenza delle chiamate ripetute da un worker sostituito (PF-29).
10. Postura di sicurezza: cosa succede con kill switch, `allowManagedModsOnly`, `sec-default` assente; la mod non e l'unico livello di enforcement (PF-46).
11. Test plan: unit su `core/`, test d'integrazione col kit, test ostili (P14), test per ogni `.catch`; elenco di cio che il kit NON puo coprire (PF-51).
12. Compatibilita: build di riferimento dichiarata nel README, `claude --version` registrato, il d.ts della propria build come fonte, politica di aggiornamento (file 10 e sezione "come aggiornare questa KB" del file 14).
13. Windows: slash dritti nei JSON, nessun BOM, percorsi con spelling Windows (P15), argv senza shell, niente `.cmd` (PF-66), `;` in `CLAUDE_CODE_PLUGIN_DIRS`.
14. Packaging: nome permanente non riservato (PF-11), `version` in `plugin.json`, `userConfig` con limiti larghi, `dependencies` se consumi un noun altrui.
15. Telemetria/privacy: cosa registri, dove, per quanto; niente segreti in log; redazione prima di scrivere.

---

## 6. Checklist "prima di rilasciarla"

Esegui nell'ordine; ogni comando e di questa build.

1. `claude --version` (registrala nel README, es. "testata su 2.1.296").
2. `claude plugin validate --strict <dir>` (se non dichiari `version`, senza `--strict`); leggi `hooks:`, `calls:`, `env reads/writes:`, `state reads/writes:`; ogni riga deve essere giustificata.
3. `claude plugin validate --json <dir>`: nessun `gatingHooks[].hasCatch === false` che non sia voluto. Verifica `success: true`.
4. `claude plugin test <dir>`: tutto verde; nessun `the engine reported:` inatteso; i test dei `.catch` esistono.
5. `tsc -p <dir>` con il tsconfig generato (e `tests/` escluso o tipizzato, PF-52).
6. Prova di caricamento reale: `claude -p "/<mod>-ping" --plugin-dir <dir> --debug-file mod.log`, poi cerca `<mod>@inline`, `hook failed`, `did not load` nel log.
7. Prova interattiva con `--plugin-dir` in un terminale largo (>= 144 colonne) e uno stretto: fascia, pannello, fallback `isPlaced: false` (P9).
8. Prova headless: `-p` con le guardie e `$.ui.ask` (P10).
9. Prova di ricarica: modifica un file, controlla che stato e timer si ripristinino; `/clear` e `/resume` (P16).
10. Prova di stress: input ostili (P14), flood di eventi, batch parallelo contro le prenotazioni (P5).
11. Prova su Windows reale: PowerShell/CMD con `claude --plugin-dir C:\dev\mod`; `claude plugin validate`, `claude plugin test`; verifica BOM e slash; `$.process.run` con eseguibili reali.
12. README: riga di installazione `/plugin install <mod> --marketplace <owner>/<repo>`, versione testata, tabella delle capacita (`calls:` e `hooks:` incollati da `validate`), limiti noti (quali superfici non disegnano), avvertenza sulla sicurezza (mod non in sandbox).
13. Packaging: `.claude-plugin/marketplace.json` con una voce `"source": "./"`, stesso `name` di `plugin.json`; `claude plugin validate .`; `claude plugin tag --dry-run`; poi `claude plugin tag --push`.
14. Esclusioni dal pacchetto: `.claude-plugin/types/` (rigenerata), `node_modules`, scratch, log.
15. Rilascio: versione bumpata (altrimenti gli utenti restano sulla copia in cache), annota nel CHANGELOG la compatibilita con le versioni di Claude Code.
16. Dopo il rilascio: ripeti 2-5 a ogni nuova versione di Claude Code (il rilascio e quasi giornaliero; vedi file 10) e confronta il d.ts nuovo con il precedente (file 14).

---

## 7. Lacune e punti da verificare

- Nessun pitfall di questa KB e stato eseguito su Windows. Tutto il lato Windows (`$.process.run` con `.cmd`, BOM in `register.ts`, percorsi con lettera di unita, `CLAUDE_CODE_PLUGIN_DIRS` con `;`) e [doc ufficiale] o [dedotto].
- Le misure degli autori dei repo (cache, latenza del fork, race su `$.store`, subagenti da timer) sono su build 2.1.270-2.1.295: potrebbero non valere piu sulla 2.1.296 (le misure pre-lancio di `aside` sono su 2.1.270).
- Gli esperimenti di questo file coprono validazione, test e `claude -p` di un plugin di prova; non ho eseguito sessioni interattive (fascia/pannello disegnati), ne prove di `sec-default`, `allowManagedModsOnly`, kill switch o crash del worker: sono dalla documentazione.
- L'issue #100869 (`classic.*` non consegnati) e altre (#100837, #100699, #100929, #99401) sono note per titolo o pagina letta il 2026-10-10: stato successivo sconosciuto.
- La posizione di `sec-default` fra i tier resta ambigua tra pagine web e d.ts (PF-44).
- Non ho verificato il comportamento di `$.http.fetch` su "connection refused" (assunto come rifiuto della promise: [dedotto]; il test usa `{ deny }`).
- Le righe PF-61 ... PF-63 sono di terze parti, non riprodotte.
- Gli esempi di questo file sono originali e brevi; non sostituiscono la lettura dell'architettura dei repo di riferimento (file 12).

## 8. Riferimenti incrociati

- Architettura e vocabolario generale: [01_panoramica_architettura.md](01_panoramica_architettura.md)
- Manifest, `userConfig`, `dependencies`, `types`: [02_struttura_plugin_manifest_userconfig.md](02_struttura_plugin_manifest_userconfig.md)
- Eventi, matcher, catena, `.catch`, tier, vocabolario di rifiuto: [03_eventi_e_catena_middleware.md](03_eventi_e_catena_middleware.md)
- Namespace `$` (modello, processi, rete, store, tool, agenti): [04_api_dollar_namespaces.md](04_api_dollar_namespaces.md)
- Elementi, siti di rendering, superfici, pannelli: [05_ui_rendering.md](05_ui_rendering.md)
- `$.state`, `$.store`, contratti e noun: [06_stato_store_contratti_noun.md](06_stato_store_contratti_noun.md)
- `validate`, `test`, kit, debug: [07_test_validazione_debug.md](07_test_validazione_debug.md)
- Sicurezza e governance (sec-default, kill switch, Pluto): [08_sicurezza_e_governance.md](08_sicurezza_e_governance.md)
- Packaging, distribuzione e Windows: [09_packaging_distribuzione_windows.md](09_packaging_distribuzione_windows.md)
- Changelog e compatibilita: [10_changelog_e_compatibilita.md](10_changelog_e_compatibilita.md)
- Repo e mod di riferimento (dove guardare per ogni pattern): [12_repository_e_mod_di_riferimento.md](12_repository_e_mod_di_riferimento.md)
- Idee per mod complesse che usano questi pattern: [13_idee_per_mod_complesse.md](13_idee_per_mod_complesse.md)
- Bibliografia e aggiornamento della KB: [14_fonti_e_bibliografia.md](14_fonti_e_bibliografia.md)
- Esempi eseguibili in questa KB (corrispondenza verificata con una ricerca testuale nei sorgenti il 2026-10-10; per il dettaglio apri i file): [../esempi/base/](../esempi/base/) (struttura minima: `00-scheletro-minimo`, `turn-band`, `notes`, `tool-count`, `pulse`; al momento della verifica la cartella era vuota, popolata in seguito), [../esempi/01-policy-guard/](../esempi/01-policy-guard/) (P1, P4, P10, P12 `mirror`, P13 `ledger`, P15 `realPath`, P16 `classic.SessionStart`), [../esempi/02-flightdeck/](../esempi/02-flightdeck/) (P2 con `ifVersion`, P8, P9 con `isPlaced`), [../esempi/03-tools-agents-broker/](../esempi/03-tools-agents-broker/) (P7 `$.tool.register`, P10, P11 `deadline`, P13 `notes`/`storage`), [../esempi/04-prompt-orchestrator/](../esempi/04-prompt-orchestrator/) (P15 `realPath`, P16 `classic.SessionStart`), [../esempi/05-noun-platform/](../esempi/05-noun-platform/) (P13 `schema`, noun in `engine.create`, contratti)
