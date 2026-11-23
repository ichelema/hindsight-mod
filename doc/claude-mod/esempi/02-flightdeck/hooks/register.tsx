// flightdeck: cruscotto di osservabilità della sessione.
//
// QUESTO è l'unico file che vede `$`. Il resto è diviso così:
//
//   core/*   funzioni pure da dati a dati (buffer, percentili, filtri, percorsi)
//   views/*  funzioni pure da (costruttori, modello) a elementi
//   questo   l'adattatore: legge e scrive lo stato, collega gli eventi, passa
//            alle viste i costruttori di `$.ui.resolve(e)` e le azioni
//
// Il motivo non è estetico. Il validatore statico accetta `$` solo come
// argomento di funzioni di primo livello dello stesso file, quindi tutto ciò
// che tocca `$` deve stare qui; tutto il resto, non vedendolo mai, si prova con
// test puri e non può fare I/O per costruzione.
//
// Verità dei dati: `$.state` (versionato, sopravvive al ricaricamento a caldo).
// Le variabili di modulo servono SOLO per ciò che può andare perso senza danno
// (il Timer, rifatto a ogni session.start); niente conteggi in variabili.

import { atom, derive, read, update } from 'claude-code'
import type { EngineInterface, Register, Timer, ToolCallResult } from 'claude-code'

import { HELP_TEXT, parseCommand } from './core/command'
import { bandStats, effectiveNow, paneStats } from './core/compute'
import { readConfig, type Config } from './core/config'
import { agentNote, describeCall, stepNote, usageNote } from './core/describe'
import {
  cycle,
  findEntry,
  isKind,
  isOutcome,
  nextWindow,
  preferencesOf,
  sanitizeView,
  toggleSelected,
  visibleEntries,
} from './core/filter'
import { stampOf, windowLabel } from './core/format'
import { layoutFor } from './core/layout'
import {
  DEFAULT_META,
  DEFAULT_VIEW,
  EMPTY_LIVE,
  EMPTY_RING,
  KINDS,
  LIMITS,
  OUTCOMES,
  type Draft,
  type FlightLive,
  type FlightOutcome,
  type FlightView,
} from './core/model'
import { normalizeExportPath } from './core/path'
import { appendEntry, clearRing, endLive, lastId, pruneLive, startLive } from './core/ring'
import { MAX_OWN_SNAPSHOT_BYTES, buildSnapshot, isOwnSnapshot, serializeSnapshot } from './core/snapshot'
import { bandView } from './views/band'
import { desktopView, mobileView, terminalView, vscodeView } from './views/pane'
import { MSG } from './views/text'
import type { Actions, PaneModel } from './views/types'

const PANE = 'flightdeck'
const COMMAND = 'flightdeck'

// --- Stato ------------------------------------------------------------------
// `plugin` e `key` sono letterali nel sorgente (il validatore li legge qui) e
// corrispondono alle chiavi dichiarate in types/index.d.ts.
const ringAtom = atom({ plugin: 'flightdeck', key: 'ring' } as const, EMPTY_RING)
const liveAtom = atom({ plugin: 'flightdeck', key: 'live' } as const, EMPTY_LIVE)
const viewAtom = atom({ plugin: 'flightdeck', key: 'view' } as const, DEFAULT_VIEW)
const metaAtom = atom({ plugin: 'flightdeck', key: 'meta' } as const, DEFAULT_META)

// Valori derivati: `read` rieseguirà la funzione solo se la versione di una
// sorgente è cambiata. Un pannello fermo non ricalcola percentili.
const paneNumbers = derive([ringAtom, viewAtom, metaAtom] as const, (ring, view, meta) => paneStats(ring, view, meta))
const bandNumbers = derive([ringAtom, viewAtom, metaAtom] as const, (ring, view, meta) => bandStats(ring, view, meta))

// --- Utilità ----------------------------------------------------------------

const describeError = (error: unknown): string => (error instanceof Error ? error.message : String(error))

/**
 * Esegue un lavoro di sola osservazione senza mai far fallire l'evento che lo
 * ha causato: un errore finisce nel log di debug e basta. Un cruscotto che
 * rompe la chiamata che osserva è peggio di nessun cruscotto.
 */
async function guard($: EngineInterface, label: string, work: () => Promise<unknown>): Promise<void> {
  try {
    await work()
  } catch (error) {
    try {
      $.ui.log(`flightdeck: ${label}: ${describeError(error)}`, { to: 'debug' })
    } catch {
      // Neanche il log è disponibile (sessione in chiusura): non c'è altro da fare.
    }
  }
}

const toolOutcome = (ran: ToolCallResult): FlightOutcome => (ran.deny !== undefined ? 'denied' : ran.isError === true ? 'error' : 'ok')

const turnOutcome = (reason: 'answer' | 'aborted' | 'refusal' | 'error'): FlightOutcome =>
  reason === 'answer' ? 'ok' : reason === 'aborted' ? 'aborted' : 'error'

// --- Scritture di stato --------------------------------------------------------
// Tutte passano da `update`: legge, applica la funzione qui, scrive con
// ifVersion e riprova se nel frattempo è cambiato qualcosa. Due eventi che
// finiscono insieme non si cancellano a vicenda.

async function beginLive($: EngineInterface, row: FlightLive): Promise<void> {
  await update($, liveAtom, rows => startLive(rows, row))
}

/** Registra una voce conclusa e toglie la riga "in corso" corrispondente. */
async function finish($: EngineInterface, cfg: Config, draft: Draft, liveKey: string | undefined): Promise<void> {
  await update($, ringAtom, ring => appendEntry(ring, draft, cfg.ringSize))
  if (liveKey !== undefined) await update($, liveAtom, rows => endLive(rows, liveKey))
}

/** Preferenze (filtri, finestra): cambiano lo stato E si ricordano in $.store per le sessioni future. */
async function patchPrefs($: EngineInterface, change: (view: FlightView) => FlightView): Promise<void> {
  const next = await update($, viewAtom, change)
  await $.store.set('prefs', preferencesOf(next))
}

/** Selezione e pausa: solo stato di sessione, mai in $.store (indicano id che domani non esistono). */
async function patchSelection($: EngineInterface, change: (view: FlightView) => FlightView): Promise<void> {
  await update($, viewAtom, change)
}

async function clearAll($: EngineInterface): Promise<void> {
  await update($, ringAtom, ring => clearRing(ring))
  await update($, liveAtom, () => [])
  await update($, viewAtom, view => ({ ...view, selectedId: null, freezeId: null }))
  await update($, metaAtom, meta => ({ ...meta, armedClearAt: 0 }))
}

// --- Avvio e timer ---------------------------------------------------------------

/** Il comando `/flightdeck`: si registra a ogni session.start (ripeterlo dopo un ricaricamento è innocuo). */
async function registerCommand($: EngineInterface): Promise<void> {
  await $.command.register({
    name: COMMAND,
    description: MSG.commandDescription,
    argumentHint: MSG.commandHint,
    // Si può aprire il pannello anche mentre il modello lavora: è proprio allora che serve.
    immediate: true,
  })
}

/**
 * Prepara lo stato di sessione, in modo IDEMPOTENTE: ogni passo guarda prima
 * cosa c'è già. Serve in due punti:
 *  - session.start, che si ripete a ogni ricaricamento a caldo del plugin con lo
 *    stato di sessione ancora al suo posto (non deve sovrascriverlo);
 *  - dopo /clear, /resume e fork, dove NON scatta session.start ma la
 *    sessione riparte da capo (qui deve rimetterlo in piedi).
 */
async function initState($: EngineInterface): Promise<void> {
  // Preferenze: se la vista non è mai stata scritta, parte da quelle salvate.
  // `ifVersion` fa perdere la gara a chi arriva secondo, senza sovrascrivere.
  const heldView = await $.state.get({ plugin: 'flightdeck', key: 'view' } as const)
  if (heldView.value === undefined) {
    const saved = sanitizeView(await $.store.get('prefs'))
    await $.state.set({ plugin: 'flightdeck', key: 'view' } as const, saved, { ifVersion: heldView.version })
  }

  // L'istante di inizio si scrive una volta sola; un ricaricamento non lo sposta.
  const now = await $.clock.now()
  const heldMeta = await $.state.get({ plugin: 'flightdeck', key: 'meta' } as const)
  if (heldMeta.value === undefined || heldMeta.value.startedAt === 0) {
    await $.state.set(
      { plugin: 'flightdeck', key: 'meta' } as const,
      { ...(heldMeta.value ?? DEFAULT_META), startedAt: now, now },
      { ifVersion: heldMeta.version },
    )
  }
}

/**
 * Un battito del timer: fa avanzare "adesso" per chi disegna e ripulisce le
 * righe orfane. Scrive SOLO se c'è chi può vederlo (pannello aperto, qualcosa
 * in corso, una conferma da far scadere): a pannello chiuso e sessione
 * quieta un battito non costa nemmeno un ridisegno. Il disegno non può
 * chiamare il clock, quindi è questo timer a pubblicare l'ora in `meta.now`.
 */
async function tick($: EngineInterface): Promise<void> {
  await guard($, 'tick', async () => {
    const now = await $.clock.now()
    const isOpen = (await $.ui.panes()).some(pane => pane.id === PANE)
    const running = await read($, liveAtom)
    const kept = pruneLive(running, now)
    if (kept !== running) await update($, liveAtom, rows => pruneLive(rows, now))

    const meta = await read($, metaAtom)
    const hasExpired = meta.armedClearAt > 0 && now - meta.armedClearAt >= LIMITS.clearConfirmMs
    if (!isOpen && kept.length === 0 && !hasExpired) return
    await update($, metaAtom, held => ({
      ...held,
      now,
      beats: held.beats + 1,
      armedClearAt: hasExpired ? 0 : held.armedClearAt,
    }))
  })
}

// --- Pannello e comandi ------------------------------------------------------------

async function togglePane($: EngineInterface, want: 'open' | 'close' | 'toggle'): Promise<string> {
  const isOpen = (await $.ui.panes()).some(pane => pane.id === PANE)
  if (isOpen && want !== 'open') {
    await $.ui.close({ id: PANE })
    return MSG.closed
  }
  if (!isOpen && want === 'close') return MSG.closed
  // Aperto da un comando o da una pressione: è una richiesta della persona, quindi
  // il pannello viene piazzato a qualunque larghezza (un'apertura "non richiesta" ne chiede 144).
  const opened = await $.ui.open({ id: PANE, title: MSG.paneTitle, focus: true })
  return opened.isPlaced ? MSG.opened : MSG.waiting(opened.reason)
}

/**
 * Un file che esiste si sovrascrive solo se è uno snapshot di flightdeck. Il
 * percorso lo sceglie una persona, ma un errore di battitura (`package.json`)
 * non deve costare un file: meglio un rifiuto che spiega.
 * Restituisce il motivo del rifiuto, o undefined se si può scrivere.
 */
async function refusalToOverwrite($: EngineInterface, path: string): Promise<string | undefined> {
  if (!(await $.fs.exists(path))) return undefined
  const info = await $.fs.stat(path)
  if (info.kind !== 'file') return MSG.notAFile(path)
  if (info.size > MAX_OWN_SNAPSHOT_BYTES) return MSG.notOurs(path)
  return isOwnSnapshot(await $.fs.read(path)) ? undefined : MSG.notOurs(path)
}

type Exported = { ok: true; path: string; entries: number; message: string } | { ok: false; message: string }

/** Scrive lo snapshot. Non lancia: restituisce l'esito, chi chiama lo mostra come crede. */
async function exportSnapshot($: EngineInterface, cfg: Config, override: string | undefined): Promise<Exported> {
  try {
    const now = await $.clock.now()
    const checked = normalizeExportPath(override ?? cfg.exportPath, stampOf(now))
    if (!checked.ok) return { ok: false, message: MSG.exportFailed(checked.reason) }
    const refusal = await refusalToOverwrite($, checked.path)
    if (refusal !== undefined) return { ok: false, message: MSG.exportFailed(refusal) }

    const [ring, live, view, meta, stats] = await Promise.all([
      read($, ringAtom),
      read($, liveAtom),
      read($, viewAtom),
      read($, metaAtom),
      read($, paneNumbers),
    ])
    const surface = (await $.session.surface()) ?? 'unknown'
    const text = serializeSnapshot(buildSnapshot({ now: effectiveNow(Math.max(meta.now, now), ring.items), startedAt: meta.startedAt, surface, view, ring, live, stats }))
    await $.fs.write(checked.path, text)
    const cwd = await $.session.cwd()
    const where = /^([A-Za-z]:)?\//.test(checked.path) ? checked.path : `${cwd.replaceAll('\\', '/').replace(/\/$/, '')}/${checked.path}`
    return { ok: true, path: where, entries: ring.items.length, message: MSG.exported(where, ring.items.length) }
  } catch (error) {
    return { ok: false, message: MSG.exportFailed(describeError(error)) }
  }
}

/**
 * Le azioni che le viste chiamano. Sono chiusure su `$` create QUI: la vista
 * non vede mai `$`, ma una pressione può comunque scrivere stato. Girano nel
 * gestore della pressione, mai durante il disegno (dove una scrittura sarebbe
 * rifiutata); ognuna usa `update`, quindi legge il valore del momento della
 * pressione e non quello catturato quando l'albero è stato disegnato.
 */
function makeActions($: EngineInterface, cfg: Config): Actions {
  const run = (label: string, work: () => Promise<unknown>): void => {
    void guard($, label, work)
  }
  return {
    setKind: value => run('setKind', () => patchPrefs($, view => ({ ...view, kind: value === 'all' || isKind(value) ? value : view.kind }))),
    setOutcome: value =>
      run('setOutcome', () => patchPrefs($, view => ({ ...view, outcome: value === 'all' || isOutcome(value) ? value : view.outcome }))),
    setText: value => run('setText', () => patchPrefs($, view => ({ ...view, text: value.slice(0, 40) }))),
    cycleKind: () => run('cycleKind', () => patchPrefs($, view => ({ ...view, kind: cycle(['all', ...KINDS], view.kind) }))),
    cycleOutcome: () => run('cycleOutcome', () => patchPrefs($, view => ({ ...view, outcome: cycle(['all', ...OUTCOMES], view.outcome) }))),
    cycleWindow: () => run('cycleWindow', () => patchPrefs($, view => ({ ...view, windowMin: nextWindow(view.windowMin) }))),
    select: id => run('select', () => patchSelection($, view => ({ ...view, selectedId: id === null ? null : toggleSelected(view.selectedId, id) }))),
    toggleFreeze: () =>
      run('toggleFreeze', async () => {
        const ring = await read($, ringAtom)
        await patchSelection($, view => ({ ...view, freezeId: view.freezeId === null ? lastId(ring) : null }))
      }),
    exportSnapshot: () =>
      run('export', async () => {
        const result = await exportSnapshot($, cfg, undefined)
        $.ui.toast(result.message)
      }),
    // Distruttiva, quindi in due tempi: la prima pressione arma, la seconda (entro 5 s) conferma.
    clear: () =>
      run('clear', async () => {
        const now = await $.clock.now()
        const meta = await read($, metaAtom)
        if (meta.armedClearAt > 0 && now - meta.armedClearAt < LIMITS.clearConfirmMs) {
          await clearAll($)
          $.ui.toast(MSG.cleared)
        } else {
          await update($, metaAtom, held => ({ ...held, now, armedClearAt: now }))
          $.ui.toast(MSG.armed)
        }
      }),
    close: () => run('close', () => $.ui.close({ id: PANE })),
  }
}

// --- Modulo ----------------------------------------------------------------------------

export const register: Register = (on, options) => {
  const cfg = readConfig(options)
  // L'unica variabile di modulo: l'handle del timer. Si perde a ogni ricaricamento,
  // ed è giusto così: session.start si ripete e lo ricrea.
  let timer: Timer | undefined

  on('session.start', async ($, e, next) => {
    await guard($, 'session.start/command', () => registerCommand($))
    await guard($, 'session.start/state', () => initState($))
    timer?.cancel()
    // Un'esecuzione non interattiva (-p, SDK) non ha pannello da animare: niente timer.
    if (e.isInteractive) timer = $.clock.every(cfg.refreshMs, () => void tick($))
    return next(e)
  }).catch(($, e, next) => next(e))

  // Dopo /clear, /resume e fork il processo continua ma lo stato riparte da capo, e session.start
  // NON si ripete: è la classica SessionStart a dire che la sessione è nuova. Il timer, invece,
  // appartiene al processo e resta com'è.
  on('classic.SessionStart', { source: ['clear', 'resume', 'fork'] }, async ($, e, next) => {
    await guard($, 'SessionStart/state', () => initState($))
    return next(e)
  }).catch(($, e, next) => next(e))

  // session.end scatta anche per /clear e resume (non solo all'uscita): il timer NON si ferma
  // qui, perché dopo un /clear nessun session.start lo farebbe ripartire. Ha 1,5 s in tutto:
  // una sola scrittura, e solo se richiesta.
  on('session.end', async ($, e, next) => {
    if (cfg.exportOnEnd) await guard($, 'session.end', () => exportSnapshot($, cfg, undefined))
    return next(e)
  }).catch(($, e, next) => next(e))

  // --- Registrazione degli eventi. Sono osservatori: ognuno passa SEMPRE per next(e) e,
  // se qualcosa nel nostro codice fallisce, il .catch lascia proseguire la catena.

  on('tool.call', async ($, e, next) => {
    const startedAt = await $.clock.now()
    const agent = e.agentId ?? ''
    await guard($, 'tool.call/begin', () => beginLive($, { key: e.tool_use_id, kind: 'tool', name: e.tool, at: startedAt, agent }))

    const close = async (outcome: FlightOutcome): Promise<void> => {
      const endedAt = await $.clock.now()
      const draft: Draft = {
        at: startedAt,
        kind: 'tool',
        name: e.tool,
        ms: Math.max(0, endedAt - startedAt),
        outcome,
        note: describeCall(e.tool, e, cfg.detail),
        agent,
      }
      await guard($, 'tool.call/end', () => finish($, cfg, draft, e.tool_use_id))
    }

    let ran: ToolCallResult
    try {
      ran = await next(e)
    } catch (error) {
      // Se l'esecuzione sotto di noi ha fallito, la voce si chiude comunque (con esito errore)
      // e l'errore prosegue: non è compito dell'osservatore decidere cosa farne.
      await close('error')
      throw error
    }
    await close(toolOutcome(ran))
    return ran
  }).catch(($, e, next) => next(e))

  on('turn.start', async ($, e, next) => {
    const at = await $.clock.now()
    await guard($, 'turn.start', () => beginLive($, { key: e.turnId, kind: 'turn', name: 'turn', at, agent: '' }))
    return next(e)
  }).catch(($, e, next) => next(e))

  on('turn.complete', async ($, e, next) => {
    const answered = await next(e)
    const endedAt = await $.clock.now()
    const draft: Draft = {
      at: endedAt - e.durationMs,
      kind: 'turn',
      name: e.agentId === undefined ? 'turn' : 'agent turn',
      ms: e.durationMs,
      outcome: turnOutcome(e.reason),
      note: usageNote(e.usage, cfg.detail),
      agent: e.agentId ?? '',
    }
    await guard($, 'turn.complete', () => finish($, cfg, draft, e.turnId))
    return answered
  }).catch(($, e, next) => next(e))

  on('agent.spawn', async ($, e, next) => {
    const startedAt = await $.clock.now()
    const started = await next(e)
    const endedAt = await $.clock.now()
    const draft: Draft = {
      at: startedAt,
      kind: 'agent',
      name: e.subagentType,
      ms: Math.max(0, endedAt - startedAt),
      outcome: started.deny === undefined ? 'ok' : 'denied',
      note: agentNote(e.description, cfg.detail),
      agent: started.agentId ?? '',
    }
    await guard($, 'agent.spawn', () => finish($, cfg, draft, undefined))
    return started
  }).catch(($, e, next) => next(e))

  // turn.step è un evento in streaming: l'hook è un generatore asincrono. Qui si
  // OSSERVA soltanto: si passa tutto com'è (`yield*`) e si guarda il risultato.
  // Non si tocca `model` né `effort`: cambiarli invaliderebbe la cache del prompt.
  on('turn.step', async function* ($, e, next) {
    if (!cfg.trackSteps) return yield* next(e)
    const startedAt = await $.clock.now()
    const response = yield* next(e)
    const endedAt = await $.clock.now()
    const draft: Draft = {
      at: startedAt,
      kind: 'step',
      name: e.model,
      ms: Math.max(0, endedAt - startedAt),
      outcome: response.stopReason === null ? 'aborted' : 'ok',
      note: stepNote(response.toolUses.length, response.stopReason, response.usage, cfg.detail),
      agent: e.agentId ?? '',
    }
    await guard($, 'turn.step', () => finish($, cfg, draft, undefined))
    return response
  }).catch(async function* ($, e, next) {
    return yield* next(e)
  })

  on('command.run', { command: COMMAND }, async ($, e) => {
    const command = parseCommand(e.args)
    switch (command.kind) {
      case 'toggle':
      case 'open':
      case 'close':
        return { text: await togglePane($, command.kind) }
      case 'export': {
        const result = await exportSnapshot($, cfg, command.path)
        return { text: result.message }
      }
      case 'clear':
        await clearAll($)
        return { text: MSG.cleared }
      case 'window':
        await patchPrefs($, view => ({ ...view, windowMin: command.minutes }))
        return { text: MSG.windowSet(windowLabel(command.minutes)) }
      case 'status': {
        const [ring, stats] = await Promise.all([read($, ringAtom), read($, paneNumbers)])
        const p95 = stats.p95
        return { text: `flightdeck: ${stats.count} chiamate, ${stats.errors} errori, p95 ${p95} ms, buffer ${ring.items.length}/${cfg.ringSize}, scartate ${ring.dropped}.` }
      }
      case 'help':
        return { text: command.reason === undefined ? HELP_TEXT : `${MSG.unknown(command.reason)}\n${HELP_TEXT}` }
    }
  }).catch(() => ({ text: MSG.internal }))

  // --- Disegno. Gli hook di ui.render leggono stato (`read` iscrive il disegno ai
  // cambiamenti) e non scrivono mai nulla.

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const [ring, live, view, meta, stats] = await Promise.all([
      read($, ringAtom),
      read($, liveAtom),
      read($, viewAtom),
      read($, metaAtom),
      read($, paneNumbers),
    ])
    const layout = layoutFor({ columns: e.props.bodyColumns, rows: e.props.scroll.bodyRows, hasSelection: view.selectedId !== null })
    const visible = visibleEntries(ring.items, view)
    const model: PaneModel = {
      view,
      stats,
      totals: ring.totals,
      dropped: ring.dropped,
      rows: visible.slice(-layout.tableRows),
      matching: visible.length,
      buffered: ring.items.length,
      selected: findEntry(ring.items, view.selectedId),
      live,
      now: effectiveNow(meta.now, ring.items),
      layout,
      isFrozen: view.freezeId !== null,
      isClearArmed: meta.armedClearAt > 0 && meta.now - meta.armedClearAt < LIMITS.clearConfirmMs,
      actions: makeActions($, cfg),
    }
    // Ogni caso restringe `e.surface`, e con esso il tipo di `$.ui.resolve(e)`: il compilatore
    // impedisce di prendere Raster su desktop o Input su mobile.
    switch (e.surface) {
      case 'terminal':
        return terminalView($.ui.resolve(e), model)
      case 'desktop':
        return desktopView($.ui.resolve(e), model)
      case 'vscode':
        return vscodeView($.ui.resolve(e), model)
      case 'mobile':
        return mobileView($.ui.resolve(e), model)
    }
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    // Quello che disegnano gli altri sotto di noi: va tenuto, la nostra risposta lo sostituirebbe.
    const below = await next(e)
    // Si fa da parte per un sondaggio (ha la precedenza) e quando non c'è spazio per una riga.
    if (!cfg.showBand || e.props.hasSurvey || e.props.maxRows < 1) return below

    const [ring, live, stats] = await Promise.all([read($, ringAtom), read($, liveAtom), read($, bandNumbers)])
    const hasNothingToSay = ring.totals.tools === 0 && ring.totals.turns === 0 && live.length === 0
    if (hasNothingToSay) return below

    return bandView(
      $.ui.resolve(e),
      {
        stats,
        totals: ring.totals,
        live,
        isWorking: e.props.isWorking,
        width: e.props.bodyColumns,
        actions: { toggle: () => void guard($, 'band/toggle', () => togglePane($, 'toggle')) },
      },
      below,
    )
  })
}
