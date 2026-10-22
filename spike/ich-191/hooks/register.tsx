import type { EngineInterface, Register } from 'claude-code'

// Spike ICH-191, usa-e-getta. Scrive solo nel proprio $.store; di Hindsight usa solo il recall, che legge.
// Domanda 1 (solo con SPIKE-Q1 on): ogni sessione scrive WRITES chiavi sue e incrementa un contatore condiviso.
// Domanda 2: SPIKE-GATE arma un gate lanciato senza await a turn.complete.
// Domanda 3: SPIKE-ASK apre al turno dopo una domanda finta, come farebbe il gate: nel pannello se Claude
// Code lo colloca, se no nella fascia sopra il prompt; con "wrap" la fascia disegna anche ciò che sta sotto,
// con "band" il pannello non collocato si chiude subito.
// Domanda 4: SPIKE-RACE (porte di prova), SPIKE-SLEEP (budget) e SPIKE-RECALL (recall vero).
// Domanda 5: session.end salva una coda finta di TAIL_BYTES e poi un marcatore.
// Domanda 6: registra isInteractive, surface e agentId di ogni turno.
// Gate A: SPIKE-EXIT (/exit), SPIKE-WAIT (clic dentro prompt.submit), /spike-panel, cwd e radici in start-<sid>.
const WRITES = 40
const TAIL_BYTES = 60_000
const RECALL_URL = 'http://127.0.0.1:8888/v1/default/banks/trinity-project/memories/recall'
// Corpo del recall delle registrazioni della baseline (fixtures/hs-golden/), senza query e ora.
const RECALL_BODY = {
  budget: 'mid',
  max_tokens: 2048,
  tags: ['claude-code'],
  tags_match: 'any',
  types: ['observation', 'world', 'experience'],
  include: { entities: null },
  min_scores: { reranker: 0.45 },
}
const RECALL_RACE_MS = 5000
const WAIT_MS = 60_000
const ASK_PANE = 'spike-consenso'
const PANEL = 'spike-pannello'

// band: se il pannello non è collocato lo chiude subito, così un clic sulla fascia non lo fa comparire.
type Ask = { at: number; sid: string; mode: 'solo' | 'wrap' | 'band'; where: 'pane' | 'band'; answer?: string; drawn?: true }
type Ui = ReturnType<EngineInterface['ui']['resolve']>
let armed: Ask['mode'] | undefined
let ask: Ask | undefined

const sidOf = async ($: EngineInterface) => (await $.session.id()).slice(0, 8)

const count = (text: string) => {
  try {
    return (JSON.parse(text) as { results?: unknown[] }).results?.length ?? null
  } catch {
    return null
  }
}

// Chiude anche un pannello che aspettava senza essere disegnato.
async function answer($: EngineInterface, cur: Ask, value: string) {
  if (cur.answer) return
  cur.answer = value
  await $.store.set(`answer-${cur.sid}-${cur.at}`, { value, where: cur.where, ms: (await $.clock.now()) - cur.at })
  await $.ui.close({ id: ASK_PANE }).catch(() => undefined)
  $.ui.invalidate('ui.render')
}

const question = ($: EngineInterface, { Box, Text, Button }: Ui, cur: Ask) => (
  <Box flexDirection="column">
    <Text>ICH-191 · prova del consenso: salvare la memoria finta dello spike?</Text>
    <Box gap={1}>
      <Button key="si" label="Sì" hotkey="1" onPress={() => void answer($, cur, 'si')} />
      <Button key="no" label="No" hotkey="2" onPress={() => void answer($, cur, 'no')} />
    </Box>
  </Box>
)

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    const sid = await sidOf($)
    const repo = await $.session.repo()
    await $.store.set(`start-${sid}`, {
      isInteractive: e.isInteractive,
      surface: e.surface,
      t0: await $.clock.now(),
      cwd: e.cwd,
      root: await $.session.root(),
      sessionCwd: await $.session.cwd(),
      repoRoot: repo?.root ?? null,
      projectDirEnv: (await $.env.get('CLAUDE_PROJECT_DIR')) ?? null,
      pwdEnv: (await $.env.get('PWD')) ?? null,
    })
    // Le code finte delle sessioni chiuse non servono più: lo store resta lontano dai 4 MiB.
    for (const k of await $.store.keys()) if (k.startsWith('tail-')) await $.store.delete(k)
    if ((await $.store.get('q1-armed')) === true) {
      const t0 = await $.clock.now()
      for (let i = 0; i < WRITES; i++) {
        await $.store.set(`w-${sid}-${i}`, i)
        const n = Number((await $.store.get('counter')) ?? 0)
        await $.clock.sleep(5)
        await $.store.set('counter', n + 1)
      }
      await $.store.set(`writes-done-${sid}`, (await $.clock.now()) - t0)
    }
    const r = await next(e)
    await $.command.register({ name: 'spike-panel', description: 'ICH-191: apre il pannello di prova dello spike' })
    return r
  })

  on('prompt.submit', async ($, e, next) => {
    const sid = await sidOf($)
    const at = await $.clock.now()
    // Gate A: quali comandi passano da prompt.submit (solo il nome, mai il testo).
    if (e.command) await $.store.set(`submit-${sid}-${at}`, { command: e.command.name, origin: e.origin.kind })
    // Uno spazio prima del comando, copiato con il prompt, non deve spegnere la prova.
    const m = /^\s*SPIKE-([A-Z0-9]+)(?: ([\s\S]*))?$/.exec(e.text)
    if (!m) return next(e)
    const [, name, rest = ''] = m
    if (name === 'GATE') {
      // Domanda 2: "SPIKE-GATE <porta che non risponde>" arma il gate, "SPIKE-GATE off" lo spegne.
      await $.store.set('gate-armed', rest !== 'off')
      if (rest !== 'off') await $.store.set('gate-hang-port', Number(rest))
      return next(e)
    }
    if (name === 'RACE') {
      // Domanda 4: "SPIKE-RACE <porta che non risponde> <porta chiusa>": race tra $.http.fetch e $.clock.sleep.
      const [hang, closed] = rest.split(' ')
      const before = next.budget.remainingMs
      const results: { target: string; winner: string; t0: number; ms: number }[] = []
      for (const [target, port] of [['hang', hang], ['closed', closed]]) {
        const t0 = await $.clock.now()
        const winner = await Promise.race([
          $.http.fetch(`http://127.0.0.1:${port}/`).then(r => `fetch ${r.status}`, (err: unknown) => `error ${String(err).slice(0, 160)}`),
          $.clock.sleep(800).then(() => 'timeout 800'),
        ])
        results.push({ target: String(target), winner, t0, ms: (await $.clock.now()) - t0 })
      }
      await $.store.set(`race-${sid}`, { at, budgetMs: next.budget.ms, before, remainingMs: next.budget.remainingMs, results })
      return next(e)
    }
    if (name === 'SLEEP') {
      // Domanda 4: un'attesa di $.clock da sola consuma il budget, a differenza di un fetch in volo?
      const ms = Number(rest) || 800
      const before = next.budget.remainingMs
      await $.clock.sleep(ms)
      await $.store.set(`sleep-${sid}`, { at, ms, before, after: next.budget.remainingMs })
      return { drop: 'spike ICH-191: attesa misurata' }
    }
    if (name === 'RECALL') {
      // Domanda 4: "SPIKE-RECALL <etichetta> <query>": il recall vero della baseline, in race con $.clock.sleep.
      const q = /^(\S+) ([\s\S]+)$/.exec(rest)
      if (!q) return { drop: 'spike ICH-191: SPIKE-RECALL <etichetta> <query>' }
      const [, tag, query] = q
      const before = next.budget.remainingMs
      const body = JSON.stringify({ ...RECALL_BODY, query, query_timestamp: new Date(at).toISOString() })
      const t0 = await $.clock.now()
      const result = await Promise.race([
        $.http.fetch(RECALL_URL, { method: 'POST', headers: { 'content-type': 'application/json' }, body }).then(
          async r => ({ kind: 'fetch', status: r.status, ms: (await $.clock.now()) - t0, bytes: r.text.length, results: count(r.text) }),
          async (err: unknown) => ({ kind: 'error', error: String(err).slice(0, 160), ms: (await $.clock.now()) - t0 }),
        ),
        $.clock.sleep(RECALL_RACE_MS).then(() => ({ kind: 'timeout', ms: RECALL_RACE_MS })),
      ])
      await $.store.set(`recall-${tag}`, { sid, at, t0, budgetMs: next.budget.ms, before, after: next.budget.remainingMs, ...result })
      return { drop: 'spike ICH-191: recall misurato' }
    }
    if (name === 'ASK') {
      // Domanda 3: "SPIKE-ASK solo|wrap|band|off [prompt]": la domanda si apre al prossimo turn.complete, senza
      // una richiesta della persona. Il prompt dopo la modalità (per esempio una modifica a un file) fa
      // comparire nello stesso turno la fascia di replay.
      const sp = rest.indexOf(' ')
      const mode = sp < 0 ? rest : rest.slice(0, sp)
      armed = mode === 'off' ? undefined : mode === 'wrap' || mode === 'band' ? mode : 'solo'
      if (mode !== 'off') return next({ ...e, text: sp < 0 ? 'rispondi solo: ok' : rest.slice(sp + 1) })
      ask = undefined
      await $.ui.close({ id: ASK_PANE }).catch(() => undefined)
      $.ui.invalidate('ui.render')
      return { drop: 'spike ICH-191: domanda spenta' }
    }
    if (name === 'WAIT') {
      // Gate A: prompt.submit aspetta il clic. Il tempo dentro $.process.run non consuma il budget di 10 s.
      const before = next.budget.remainingMs
      const r = await $.ui.open({ id: ASK_PANE, title: 'ICH-191 · consenso del recall', focus: true })
      const cur: Ask = { at, sid, mode: 'solo', where: r.isPlaced ? 'pane' : 'band' }
      ask = cur
      $.ui.invalidate('ui.render')
      while (!cur.answer && (await $.clock.now()) - at < WAIT_MS) await $.process.run(['sleep', '0.25'])
      await $.store.set(`wait-${sid}-${at}`, {
        isPlaced: r.isPlaced,
        reason: r.isPlaced ? null : r.reason,
        answer: cur.answer ?? null,
        waitedMs: (await $.clock.now()) - at,
        before,
        after: next.budget.remainingMs,
      })
      if (!cur.answer) await answer($, cur, 'nessuna')
      return next({ ...e, text: rest || 'rispondi solo: ok', context: [...(e.context ?? []), `spike ICH-191: risposta al consenso = ${cur.answer}`] })
    }
    if (name === 'EXIT') {
      // Gate A: "SPIKE-EXIT on" ferma una volta il prossimo /exit con un hook di command.run.
      await $.store.set('exit-armed', rest === 'on')
      return { drop: `spike ICH-191: blocco di /exit ${rest === 'on' ? 'armato' : 'spento'}` }
    }
    if (name === 'Q1') {
      await $.store.set('q1-armed', rest === 'on')
      return { drop: `spike ICH-191: prova della domanda 1 ${rest === 'on' ? 'accesa' : 'spenta'}` }
    }
    return next(e)
  })

  on('command.run', async ($, e, next) => {
    const sid = await sidOf($)
    const at = await $.clock.now()
    // Gate A: quali comandi arrivano a command.run, e da dove.
    await $.store.set(`cmd-${sid}-${at}`, { command: e.command, origin: e.origin.kind, columns: e.presentation.columns, isFullscreen: e.presentation.isFullscreen })
    if (e.command === 'exit' && (await $.store.get('exit-armed')) === true) {
      await $.store.set('exit-armed', false)
      return { text: 'spike ICH-191: /exit fermato una volta. Ripeti /exit per uscire.' }
    }
    if (e.command === 'spike-panel') {
      // Gate A: un pannello aperto da un comando della persona compare a qualsiasi larghezza?
      const r = await $.ui.open({ id: PANEL, title: 'ICH-191 · pannello su richiesta', focus: true })
      await $.store.set(`panel-${sid}-${at}`, {
        isPlaced: r.isPlaced,
        reason: r.isPlaced ? null : r.reason,
        columns: e.presentation.columns,
        isFullscreen: e.presentation.isFullscreen,
      })
      $.ui.invalidate('ui.render')
      return { text: r.isPlaced ? 'ICH-191: pannello collocato' : `ICH-191: pannello non collocato (${r.reason})` }
    }
    return next(e)
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const cur = ask
    if (!cur || cur.answer || cur.where !== 'band' || e.props.hasSurvey) return next(e)
    const below = cur.mode === 'wrap' ? await next(e) : undefined
    if (!cur.drawn) {
      cur.drawn = true
      await $.store.set(`drawn-${cur.sid}-${cur.at}`, {
        component: 'AbovePrompt',
        columns: e.viewport?.columns ?? null,
        bodyColumns: e.props.bodyColumns,
        isWorking: e.props.isWorking,
        mode: cur.mode,
        below: below === undefined ? null : JSON.stringify(below).length,
      })
    }
    const ui = $.ui.resolve(e)
    const q = question($, ui, cur)
    return below ? <ui.Box flexDirection="column">{below}{q}</ui.Box> : q
  })

  on('ui.render', { component: 'Pane' }, async ($, e, next) => {
    if (e.requestId === PANEL) {
      const { Box, Text, Button } = $.ui.resolve(e)
      return (
        <Box flexDirection="column">
          <Text>{`ICH-191 · pannello su richiesta: ${e.props.placement}, ${String(e.viewport?.columns ?? '?')} colonne`}</Text>
          <Button key="chiudi" label="Chiudi" hotkey="c" onPress={() => void $.ui.close({ id: PANEL }).catch(() => undefined)} />
        </Box>
      )
    }
    const cur = ask
    if (e.requestId !== ASK_PANE || !cur || cur.answer) return next(e)
    if (cur.where !== 'pane') {
      // Sotto le 144 colonne il pannello aperto da solo aspettava: adesso Claude Code lo colloca.
      cur.where = 'pane'
      await $.store.set(`moved-${cur.sid}-${cur.at}`, { t: await $.clock.now(), columns: e.viewport?.columns ?? null, placement: e.props.placement })
      $.ui.invalidate('ui.render')
    }
    if (!cur.drawn) {
      cur.drawn = true
      await $.store.set(`drawn-${cur.sid}-${cur.at}`, {
        component: 'Pane',
        columns: e.viewport?.columns ?? null,
        bodyColumns: e.props.bodyColumns,
        placement: e.props.placement,
        mode: cur.mode,
      })
    }
    return question($, $.ui.resolve(e), cur)
  })

  on('ui.press', async ($, e, next) => {
    if (e.plugin !== $.plugin.name) return next(e)
    await $.store.set(`press-${await sidOf($)}-${await $.clock.now()}`, {
      element: e.element,
      component: e.component,
      requestId: e.requestId,
      surface: e.surface,
    })
    return next(e)
  })

  on('turn.complete', async ($, e, next) => {
    const sid = await sidOf($)
    const agentId = 'agentId' in e ? e.agentId : undefined
    const surfaces = await $.session.surfaces()
    await $.store.set(`turn-${sid}-${agentId ?? 'main'}`, { surfaces, reason: e.reason, at: await $.clock.now() })
    if (!agentId && armed) {
      // Domanda 3: come il gate, la domanda si apre qui senza una richiesta della persona.
      const at = await $.clock.now()
      const mode = armed
      armed = undefined
      const r = await $.ui.open({ id: ASK_PANE, title: 'ICH-191 · consenso' })
      if (!r.isPlaced && mode === 'band') await $.ui.close({ id: ASK_PANE }).catch(() => undefined)
      ask = { at, sid, mode, where: r.isPlaced ? 'pane' : 'band' }
      await $.store.set(`ask-${sid}-${at}`, { mode, isPlaced: r.isPlaced, reason: r.isPlaced ? null : r.reason })
      $.ui.invalidate('ui.render')
    }
    // Domanda 2: gate lanciato senza await; la chiave gate-<sid>-<at> registra come finisce.
    if (!agentId && (await $.store.get('gate-armed')) === true) {
      const at = await $.clock.now()
      void Promise.allSettled([
        $.model.complete({ model: 'haiku', prompt: 'Count from 1 to 300, one number per line.', maxTokens: 3000 }),
        $.http.fetch(`http://127.0.0.1:${String((await $.store.get('gate-hang-port')) ?? 18897)}/`),
      ]).then(async ([model, http]) => {
        await $.store.set(`gate-${sid}-${at}`, {
          ms: (await $.clock.now()) - at,
          model: model.status === 'fulfilled' ? { isAnswered: model.value.isAnswered, chars: model.value.isAnswered ? model.value.text.length : 0 } : String(model.reason).slice(0, 160),
          http: http.status === 'fulfilled' ? http.value.status : String(http.reason).slice(0, 160),
        })
      })
    }
    return next(e)
  })

  on('session.end', async ($, e, next) => {
    const sid = await sidOf($)
    const t0 = await $.clock.now()
    const budgetMs = next.budget.ms
    const before = next.budget.remainingMs
    await $.store.set(`tail-${sid}`, { turns: ['x'.repeat(TAIL_BYTES / 3), 'y'.repeat(TAIL_BYTES / 3), 'z'.repeat(TAIL_BYTES / 3)] })
    const savedMs = (await $.clock.now()) - t0
    await $.store.set(`end-${sid}`, { reason: e.reason, at: t0, budgetMs, before, savedMs, after: next.budget.remainingMs })
    return next(e)
  })
}
