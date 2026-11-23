// Il nucleo puro: nessun motore, nessun `$`. Sono funzioni da dati a dati,
// quindi i test sono tabelle di ingressi e uscite.

import { expect, test } from 'claude-code/testing'
import { BLOCKS, barsRaster, barsSvg, packCells, resample, sparkline, toBase64 } from '../hooks/core/chart'
import { HELP_TEXT, parseCommand } from '../hooks/core/command'
import { bandStats, effectiveNow, paneStats, statsEntries } from '../hooks/core/compute'
import { DEFAULT_EXPORT_PATH, readConfig } from '../hooks/core/config'
import { agentNote, basename, describeCall, hostOf, programOf, stepNote, usageNote } from '../hooks/core/describe'
import { cycle, findEntry, matchesView, nextWindow, preferencesOf, sanitizeView, tableRows, toggleSelected, visibleEntries } from '../hooks/core/filter'
import { clip, cleanText, formatAge, formatCount, formatMs, formatPercent, formatRate, isoOf, stampOf, windowLabel } from '../hooks/core/format'
import { layoutFor } from '../hooks/core/layout'
import { DEFAULT_VIEW, EMPTY_RING, LIMITS, type Draft, type FlightEntry, type FlightRing, type FlightView } from '../hooks/core/model'
import { normalizeExportPath } from '../hooks/core/path'
import { appendEntry, clearRing, endLive, lastId, pruneLive, startLive } from '../hooks/core/ring'
import { buildSnapshot, serializeSnapshot } from '../hooks/core/snapshot'
import { MIN_RATE_SPAN_MS, aggregate, percentile } from '../hooks/core/stats'
import { fitSegments, kpiSegments, outcomeColor, rowLine, textBar } from '../hooks/views/rows'

const NOW = 1_000_000

const draft = (over: Partial<Draft> = {}): Draft => ({ at: NOW, kind: 'tool', name: 'Bash', ms: 100, outcome: 'ok', note: '', agent: '', ...over })

function ringOf(drafts: Draft[], capacity = 1000): FlightRing {
  return drafts.reduce((ring, one) => appendEntry(ring, one, capacity), EMPTY_RING)
}

const entry = (over: Partial<FlightEntry> = {}): FlightEntry => ({ id: 1, ...draft(), ...over })

// --- Buffer ad anello ------------------------------------------------------------

test('ring: gli id sono progressivi e i contatori seguono tipo ed esito', () => {
  const ring = ringOf([
    draft(),
    draft({ outcome: 'error' }),
    draft({ outcome: 'denied' }),
    draft({ kind: 'turn', name: 'turn' }),
    draft({ kind: 'agent', name: 'Explore' }),
    draft({ kind: 'step', name: 'm' }),
  ])
  expect(ring.items.map(one => one.id)).toEqual([1, 2, 3, 4, 5, 6])
  expect(ring.totals).toEqual({ tools: 3, toolErrors: 1, toolDenied: 1, turns: 1, agents: 1, steps: 1 })
  expect(lastId(ring)).toBe(6)
  expect(lastId(EMPTY_RING)).toBe(0)
})

test('ring: oltre la capacità escono le voci più vecchie e dropped lo dice; capacità 1 regge', () => {
  const ring = ringOf([draft({ name: 'a' }), draft({ name: 'b' }), draft({ name: 'c' }), draft({ name: 'd' })], 3)
  expect(ring.items.map(one => one.name)).toEqual(['b', 'c', 'd'])
  expect(ring.dropped).toBe(1)
  expect(ring.totals.tools).toBe(4)
  const tiny = ringOf([draft({ name: 'a' }), draft({ name: 'b' })], 1)
  expect(tiny.items.map(one => one.name)).toEqual(['b'])
  expect(tiny.dropped).toBe(1)
  // Capacità assurda (0, negativa, frazionaria) viene portata a un valore sensato, mai una voce persa a caso.
  expect(ringOf([draft(), draft()], 0).items).toHaveLength(1)
})

test('ring: appendEntry non muta l\'ingresso (serve a `update`, che può rieseguirla)', () => {
  const before = ringOf([draft()])
  const snapshot = JSON.stringify(before)
  appendEntry(before, draft(), 10)
  expect(JSON.stringify(before)).toBe(snapshot)
})

test('ring: clearRing azzera storia e contatori ma conserva seq', () => {
  const cleared = clearRing(ringOf([draft(), draft()]))
  expect(cleared).toEqual({ seq: 2, dropped: 0, totals: EMPTY_RING.totals, items: [] })
  expect(appendEntry(cleared, draft(), 10).items[0]?.id).toBe(3)
})

test('righe in corso: startLive sostituisce la stessa chiave, endLive restituisce lo stesso array se non c\'era, pruneLive toglie gli orfani', () => {
  const row = (key: string, at: number) => ({ key, kind: 'tool' as const, name: 'Bash', at, agent: '' })
  const live = startLive(startLive([], row('a', NOW)), row('b', NOW))
  expect(startLive(live, row('a', NOW + 5)).map(one => `${one.key}:${one.at}`)).toEqual(['b:' + NOW, 'a:' + (NOW + 5)])
  expect(endLive(live, 'zzz')).toBe(live)
  expect(endLive(live, 'a').map(one => one.key)).toEqual(['b'])
  expect(pruneLive(live, NOW + 1000)).toBe(live)
  expect(pruneLive(live, NOW + LIMITS.liveMaxAgeMs + 1)).toEqual([])
  // Il numero di righe in corso ha un tetto.
  const many = Array.from({ length: 50 }, (_, i) => row(`k${i}`, NOW)).reduce(startLive, [] as ReturnType<typeof startLive>)
  expect(many).toHaveLength(LIMITS.liveMax)
})

// --- Statistiche ------------------------------------------------------------------

test('percentile: nearest-rank, liste vuote, un solo valore e q fuori scala', () => {
  const ten = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]
  expect(percentile(ten, 0.5)).toBe(5)
  expect(percentile(ten, 0.95)).toBe(10)
  expect(percentile(ten, 0)).toBe(1)
  expect(percentile(ten, 7)).toBe(10)
  expect(percentile(ten, -1)).toBe(1)
  expect(percentile([42], 0.95)).toBe(42)
  expect(percentile([], 0.5)).toBe(0)
})

const OPTIONS = { now: NOW, windowMs: 5 * 60_000, buckets: 5, topN: 3 }

test('aggregate: conteggi, tasso d\'errore, p50/p95 e classifica deterministica', () => {
  const items = [
    entry({ id: 1, name: 'Bash', ms: 100 }),
    entry({ id: 2, name: 'Bash', ms: 300, outcome: 'error' }),
    entry({ id: 3, name: 'Read', ms: 10 }),
    entry({ id: 4, name: 'Edit', ms: 50, outcome: 'denied' }),
    entry({ id: 5, name: 'Bash', ms: 200 }),
  ]
  const stats = aggregate(items, OPTIONS)
  expect(stats).toMatchObject({ count: 5, errors: 1, denied: 1, errorRate: 0.2, p50: 100, p95: 300, max: 300 })
  // Più usati prima; a parità il nome in ordine alfabetico (Edit prima di Read).
  expect(stats.perName.map(one => `${one.name}:${one.count}`)).toEqual(['Bash:3', 'Edit:1', 'Read:1'])
  expect(stats.perName[0]).toMatchObject({ errors: 1, totalMs: 600, p50: 200, p95: 300 })
})

test('aggregate: durata 0 = non misurata, esclusa dai percentili ma non dai conteggi', () => {
  const stats = aggregate([entry({ ms: 0 }), entry({ id: 2, ms: 80 })], OPTIONS)
  expect(stats.count).toBe(2)
  expect(stats.p50).toBe(80)
})

test('aggregate: la finestra scarta il vecchio; con windowMs 0 prende tutto il buffer', () => {
  const old = entry({ id: 1, at: NOW - 10 * 60_000 })
  const fresh = entry({ id: 2, at: NOW - 1000 })
  expect(aggregate([old, fresh], OPTIONS).count).toBe(1)
  expect(aggregate([old, fresh], { ...OPTIONS, windowMs: 0 }).count).toBe(2)
})

test('aggregate: una chiamata lunga partita prima di altre (ordine di conclusione) conta come la più vecchia', () => {
  const long = entry({ id: 2, at: NOW - 100_000, ms: 90_000 })
  const short = entry({ id: 1, at: NOW - 10_000, ms: 50 })
  // Nel buffer `short` precede `long` (finita prima): il tasso usa l'INIZIO più vecchio.
  const stats = aggregate([short, long], OPTIONS)
  expect(stats.perMinute).toBe((2 * 60_000) / 100_000)
})

test('aggregate: il tasso al minuto ha un tratto minimo (3 chiamate in un secondo non sono 180/min)', () => {
  const stats = aggregate([entry({ at: NOW - 500 }), entry({ id: 2, at: NOW - 400 }), entry({ id: 3, at: NOW - 100 })], OPTIONS)
  expect(stats.perMinute).toBe((3 * 60_000) / MIN_RATE_SPAN_MS)
  expect(aggregate([], OPTIONS)).toMatchObject({ count: 0, errorRate: 0, perMinute: 0, p50: 0, p95: 0, max: 0 })
})

test('aggregate: gli intervalli del grafico sommano a count e le voci ai bordi vengono saturate, non scartate', () => {
  const items = [
    entry({ id: 1, at: NOW - 5 * 60_000 }),
    entry({ id: 2, at: NOW - 150_000, outcome: 'error' }),
    entry({ id: 3, at: NOW }),
    entry({ id: 4, at: NOW + 500 }),
  ]
  const stats = aggregate(items, OPTIONS)
  expect(stats.buckets).toHaveLength(5)
  expect(stats.buckets.reduce((sum, one) => sum + one.total, 0)).toBe(stats.count)
  expect(stats.buckets[2]).toEqual({ total: 1, errors: 1 })
  expect(stats.buckets[4]?.total).toBe(2)
})

// --- Derivati dallo stato ------------------------------------------------------------

test('compute: con "tutti i tipi" i KPI misurano gli strumenti, e il filtro per esito non vale per i KPI', () => {
  const items = [entry({ id: 1 }), entry({ id: 2, outcome: 'error' }), entry({ id: 3, kind: 'turn', name: 'turn', ms: 90_000 })]
  const view: FlightView = { ...DEFAULT_VIEW, outcome: 'error' }
  expect(statsEntries(items, view).map(one => one.id)).toEqual([1, 2])
  expect(statsEntries(items, { ...view, kind: 'turn' }).map(one => one.id)).toEqual([3])
  const ring = ringOf(items.map(({ id: _id, ...rest }) => rest))
  expect(paneStats(ring, view, { now: NOW, startedAt: 0, beats: 0, armedClearAt: 0 }).errorRate).toBe(0.5)
  // La banda guarda sempre agli strumenti, qualunque filtro abbia il pannello.
  expect(bandStats(ring, { ...view, kind: 'turn' }, { now: NOW, startedAt: 0, beats: 0, armedClearAt: 0 }).count).toBe(2)
})

test('compute: effectiveNow prende il più recente tra l\'orologio del timer e la fine delle voci', () => {
  expect(effectiveNow(0, [])).toBe(0)
  expect(effectiveNow(500, [entry({ at: 100, ms: 50 })])).toBe(500)
  expect(effectiveNow(100, [entry({ at: 1000, ms: 250 })])).toBe(1250)
})

// --- Filtri -------------------------------------------------------------------------

test('filtri: matchesView per tipo, esito e testo (nome o dettaglio, senza maiuscole)', () => {
  const one = entry({ name: 'Bash', note: 'Git' })
  expect(matchesView(one, DEFAULT_VIEW)).toBe(true)
  expect(matchesView(one, { ...DEFAULT_VIEW, kind: 'turn' })).toBe(false)
  expect(matchesView(one, { ...DEFAULT_VIEW, outcome: 'error' })).toBe(false)
  expect(matchesView(one, { ...DEFAULT_VIEW, text: 'git' })).toBe(true)
  expect(matchesView(one, { ...DEFAULT_VIEW, text: '  BASH ' })).toBe(true)
  expect(matchesView(one, { ...DEFAULT_VIEW, text: 'npm' })).toBe(false)
})

test('filtri: la tabella mostra l\'ultima parte e, in pausa, si ferma all\'id di pausa', () => {
  const items = Array.from({ length: 10 }, (_, i) => entry({ id: i + 1, name: i % 2 === 0 ? 'Bash' : 'Read' }))
  expect(tableRows(items, DEFAULT_VIEW, 3).map(one => one.id)).toEqual([8, 9, 10])
  expect(tableRows(items, { ...DEFAULT_VIEW, text: 'read' }, 10).map(one => one.id)).toEqual([2, 4, 6, 8, 10])
  expect(tableRows(items, { ...DEFAULT_VIEW, freezeId: 6 }, 3).map(one => one.id)).toEqual([4, 5, 6])
  expect(visibleEntries(items, { ...DEFAULT_VIEW, freezeId: 6 })).toHaveLength(6)
  expect(tableRows(items, DEFAULT_VIEW, 0)).toEqual([])
  expect(tableRows(items, DEFAULT_VIEW, 99999)).toHaveLength(10)
})

test('filtri: la tabella cresce solo in coda (prefisso invariato quando arriva una voce)', () => {
  const base = Array.from({ length: 5 }, (_, i) => entry({ id: i + 1 }))
  const before = tableRows(base, DEFAULT_VIEW, 100).map(one => one.id)
  const after = tableRows([...base, entry({ id: 6 })], DEFAULT_VIEW, 100).map(one => one.id)
  expect(after.slice(0, before.length)).toEqual(before)
})

test('filtri: sanitizeView riporta ai predefiniti i campi sbagliati e non ripristina selezione e pausa', () => {
  expect(sanitizeView(undefined)).toEqual(DEFAULT_VIEW)
  expect(sanitizeView('x')).toEqual(DEFAULT_VIEW)
  expect(sanitizeView({ kind: 'dragone', outcome: 3, text: 9, windowMin: 99 })).toEqual(DEFAULT_VIEW)
  const ok = sanitizeView({ kind: 'tool', outcome: 'error', text: 'x'.repeat(100), windowMin: 15, selectedId: 7, freezeId: 9 })
  expect(ok).toMatchObject({ kind: 'tool', outcome: 'error', windowMin: 15, selectedId: null, freezeId: null })
  expect(ok.text).toHaveLength(40)
  expect(preferencesOf({ ...DEFAULT_VIEW, selectedId: 3, freezeId: 4 })).toEqual({ kind: 'all', outcome: 'all', text: '', windowMin: 5 })
})

test('filtri: cycle, finestra successiva e selezione alternata', () => {
  expect(cycle(['a', 'b', 'c'], 'c')).toBe('a')
  expect(cycle(['a', 'b', 'c'], 'zzz')).toBe('a')
  expect([5, 15, 60, 0, 1].map(nextWindow)).toEqual([15, 60, 0, 1, 5])
  expect(toggleSelected(3, 3)).toBeNull()
  expect(toggleSelected(null, 3)).toBe(3)
  expect(toggleSelected(2, 3)).toBe(3)
  expect(findEntry([entry({ id: 4 })], 4)?.id).toBe(4)
  expect(findEntry([entry({ id: 4 })], 9)).toBeUndefined()
  expect(findEntry([], null)).toBeUndefined()
})

// --- Percorso di esportazione -----------------------------------------------------------

const STAMP = '20261010-101500'
const okPath = (raw: string): string => {
  const result = normalizeExportPath(raw, STAMP)
  if (!result.ok) throw new Error(`atteso ok, ottenuto: ${result.reason}`)
  return result.path
}
const whyNot = (raw: string): string => {
  const result = normalizeExportPath(raw, STAMP)
  if (result.ok) throw new Error(`atteso errore, ottenuto: ${result.path}`)
  return result.reason
}

test('percorso: barre rovesciate, lettera di unità, virgolette, spazi e segnaposto {stamp}', () => {
  expect(okPath('C:\\Dati\\fd.json')).toBe('C:/Dati/fd.json')
  expect(okPath('"c:\\Documenti e file\\fd"')).toBe('C:/Documenti e file/fd.json')
  expect(okPath("  'out/snap-{stamp}.json'  ")).toBe(`out/snap-${STAMP}.json`)
  expect(okPath('.claude/flightdeck/snapshot-{stamp}.json')).toBe(`.claude/flightdeck/snapshot-${STAMP}.json`)
  expect(okPath(DEFAULT_EXPORT_PATH)).toBe(`.claude/flightdeck/snapshot-${STAMP}.json`)
  expect(okPath('/var/log/fd')).toBe('/var/log/fd.json')
  expect(okPath('a//b///c.JSON')).toBe('a/b/c.JSON')
  expect(okPath('./x/./y.json')).toBe('x/y.json')
})

test('percorso: una cartella (barra finale) o la sola radice prendono un nome di file predefinito', () => {
  expect(okPath('out/')).toBe(`out/flightdeck-${STAMP}.json`)
  expect(okPath('C:\\Dati\\')).toBe(`C:/Dati/flightdeck-${STAMP}.json`)
  expect(okPath('C:/')).toBe(`C:/flightdeck-${STAMP}.json`)
  expect(okPath('./')).toBe(`flightdeck-${STAMP}.json`)
})

test('percorso: rifiuta rete, risalite, nomi riservati, caratteri non validi, controlli e lunghezza', () => {
  expect(whyNot('')).toContain('vuoto')
  expect(whyNot('   ')).toContain('vuoto')
  expect(whyNot('\\\\server\\share\\x.json')).toContain('rete')
  expect(whyNot('\\\\?\\C:\\x.json')).toContain('rete')
  expect(whyNot('//server/x.json')).toContain('rete')
  expect(whyNot('../fuori.json')).toContain('..')
  expect(whyNot('a/../../b.json')).toContain('..')
  expect(whyNot('C:file.json')).toContain('relativo')
  expect(whyNot('~/fd.json')).toContain('tilde')
  expect(whyNot('out/NUL.json')).toContain('riservato')
  expect(whyNot('con')).toContain('riservato')
  expect(whyNot('com1.txt')).toContain('riservato')
  expect(whyNot('LPT9')).toContain('riservato')
  expect(whyNot('a<b>.json')).toContain('non validi')
  expect(whyNot('a?.json')).toContain('non validi')
  expect(whyNot('cartella /x.json')).toContain('punto o spazio')
  expect(whyNot('x.json.')).toContain('punto o spazio')
  expect(whyNot('a\u0000b.json')).toContain('controllo')
  expect(whyNot('a\nb.json')).toContain('controllo')
  expect(whyNot(`${'a/'.repeat(130)}x.json`)).toContain('240')
  // "comunicazione" non è COM1: il nome riservato è esatto, non un prefisso.
  expect(okPath('comunicazione.json')).toBe('comunicazione.json')
})

// --- Descrizione delle chiamate -----------------------------------------------------------

test('describe: programma di una riga di shell, host di una URL e nome di file di Windows o Unix', () => {
  expect(programOf('git status --short')).toBe('git')
  expect(programOf('FOO=1 BAR=2 npm test')).toBe('npm')
  expect(programOf('sudo env X=1 /usr/bin/curl -s http://x')).toBe('curl')
  expect(programOf('"C:\\Program Files\\nodejs\\node.exe" app.js')).toBe('node.exe')
  expect(programOf('(cd x && ls)')).toBe('cd')
  expect(programOf('')).toBe('')
  expect(hostOf('https://user:pw@Example.COM:8443/a/b?t=1#x')).toBe('example.com')
  expect(hostOf('non-una-url')).toBe('')
  expect(basename('C:\\a\\b\\file.txt')).toBe('file.txt')
  expect(basename('/a/b/')).toBe('b')
  expect(basename('')).toBe('')
})

test('describe: i tre livelli di dettaglio', () => {
  const bash = { command: 'git push --force https://tok@host/x' }
  expect(describeCall('Bash', bash, 'none')).toBe('')
  expect(describeCall('Bash', bash, 'summary')).toBe('git')
  expect(describeCall('Bash', bash, 'full')).toBe('git push --force https://tok@host/x')
  expect(describeCall('Read', { file_path: '/a/b/c.ts' }, 'summary')).toBe('c.ts')
  expect(describeCall('WebFetch', { url: 'https://example.com/x?k=s' }, 'summary')).toBe('example.com')
  expect(describeCall('Grep', { pattern: 'password' }, 'summary')).toBe('')
  expect(describeCall('Grep', { pattern: 'password' }, 'full')).toBe('password')
  expect(describeCall('mcp__srv__tool', { q: 1 }, 'full')).toBe('')
})

test('describe: note di token, agente e passo', () => {
  const usage = { input_tokens: 500, output_tokens: 1500, cache_read_input_tokens: 10_000, cache_creation_input_tokens: 0 }
  expect(usageNote(usage, 'summary')).toBe('11k↓ 1.5k↑ tok')
  expect(usageNote(usage, 'none')).toBe('')
  expect(usageNote(null, 'full')).toBe('')
  expect(agentNote('x'.repeat(100), 'summary')).toHaveLength(40)
  expect(agentNote('x'.repeat(100), 'full')).toHaveLength(80)
  expect(agentNote('ciao', 'none')).toBe('')
  expect(stepNote(2, 'tool_use', usage, 'summary')).toBe('2 strumenti · 11k↓ 1.5k↑ tok · tool_use')
  expect(stepNote(0, null, null, 'summary')).toBe('0 strumenti')
})

// --- Formattazione e testo non fidato ------------------------------------------------------

test('format: durate, età, percentuali, tassi e conteggi', () => {
  expect([0, -5, Number.NaN, 850, 1250, 10_400, 61_000, 3_700_000].map(formatMs)).toEqual(['-', '-', '-', '850ms', '1.3s', '10s', '1m01s', '1h01m'])
  expect([NOW, NOW - 12_000, NOW - 180_000, NOW - 7_300_000, NOW + 50].map(at => formatAge(at, NOW))).toEqual(['ora', '12s fa', '3m fa', '2h fa', 'ora'])
  expect([0, 0.05, 0.333, 1].map(formatPercent)).toEqual(['0%', '5.0%', '33%', '100%'])
  expect([0, 3.14, 42.4].map(formatRate)).toEqual(['0/min', '3.1/min', '42/min'])
  expect([5, 1500, 25_000].map(formatCount)).toEqual(['5', '1.5k', '25k'])
  expect([0, 5, 60].map(windowLabel)).toEqual(['tutto', '5m', '1h'])
})

test('format: clip e cleanText rimuovono i caratteri di controllo (ESC e BEL fanno rifiutare l\'albero)', () => {
  expect(cleanText('a\u001b[31mb\u0007c\r\nd\te')).toBe('a [31mb c d e')
  expect(clip('abcdefghij', 5)).toBe('abcd…')
  expect(clip('abc', 5)).toBe('abc')
  expect(clip('abc', 1)).toBe('…')
  expect(clip('abc', 0)).toBe('')
  expect(clip('émoji 😀 ok', 8)).toBe('émoji 😀…')
  expect(clip('a\u001bb', 10)).not.toContain('\u001b')
})

test('format: data ISO e stampa in UTC, riproducibili e senza eccezioni su ingressi assurdi', () => {
  expect(isoOf(0)).toBe('1970-01-01T00:00:00.000Z')
  expect(isoOf(Number.NaN)).toBe('1970-01-01T00:00:00.000Z')
  expect(stampOf(1_700_000_000_000)).toBe('20231114-221320')
})

// --- Grafici ------------------------------------------------------------------------------

test('chart: toBase64 coincide con i valori noti (con e senza riempimento)', () => {
  const enc = (text: string) => toBase64(new TextEncoder().encode(text))
  expect([enc(''), enc('M'), enc('Ma'), enc('Man'), enc('Many')]).toEqual(['', 'TQ==', 'TWE=', 'TWFu', 'TWFueQ=='])
})

test('chart: sparkline e resample (le chiamate si sommano, non si perdono)', () => {
  const buckets = [0, 1, 4, 8, 2].map(total => ({ total, errors: 0 }))
  expect(sparkline(buckets)).toBe(`·${BLOCKS[0]}${BLOCKS[3]}${BLOCKS[7]}${BLOCKS[1]}`)
  expect(sparkline([])).toBe('')
  expect(sparkline([{ total: 0, errors: 0 }])).toBe('·')
  const merged = resample(buckets, 2)
  expect(merged.reduce((sum, one) => sum + one.total, 0)).toBe(15)
  expect(merged).toHaveLength(2)
  expect(resample(buckets, 99)).toHaveLength(5)
  expect(resample(buckets, 0)).toHaveLength(1)
})

test('chart: barsRaster produce triple u32 little-endian: ottavi di cella, rosso con errori, righe e colonne esatte', () => {
  const chart = barsRaster([{ total: 8, errors: 0 }, { total: 4, errors: 1 }, { total: 0, errors: 0 }], 2, 2)
  expect(chart).toMatchObject({ columns: 6, rows: 2 })
  const bytes = Uint8Array.from(atob(chart.cells), c => c.charCodeAt(0))
  const view = new DataView(bytes.buffer)
  const cell = (index: number) => ({ cp: view.getUint32(index * 12, true), fg: view.getUint32(index * 12 + 4, true), bg: view.getUint32(index * 12 + 8, true) })
  expect(bytes.length).toBe(6 * 2 * 12)
  // Riga 0 (alta), barra 0 piena (8 su 16 ottavi totali = metà alta): barra al massimo => 16 ottavi.
  expect(cell(0)).toEqual({ cp: BLOCKS.codePointAt(7), fg: 0x3fb950, bg: 0x01000000 })
  // Barra 1 (4/8 del massimo) = 8 ottavi: riga bassa piena, riga alta vuota; ed è rossa.
  expect(cell(2).cp).toBe(0x20)
  expect(cell(6 + 2)).toEqual({ cp: BLOCKS.codePointAt(7), fg: 0xf85149, bg: 0x01000000 })
  // Barra vuota: spazi con il colore predefinito del terminale.
  expect(cell(4)).toEqual({ cp: 0x20, fg: 0x01000000, bg: 0x01000000 })
  // Ogni punto di codice è un carattere BMP largo una colonna.
  for (let i = 0; i < 12; i += 1) expect(cell(i).cp).toBeLessThan(0x10000)
})

test('chart: barsRaster rispetta i limiti del Raster (512 colonne, 256 righe) e regge input vuoti', () => {
  const many = Array.from({ length: 1000 }, () => ({ total: 1, errors: 0 }))
  const wide = barsRaster(many, 1000, 2)
  expect(wide.columns).toBeLessThanOrEqual(512)
  expect(wide.rows).toBe(256)
  expect(barsRaster([], 3)).toMatchObject({ columns: 1, rows: 3 })
  expect(packCells([[0x41, 0xff0000, 0x01000000]]).length).toBe(16)
})

test('chart: barsSvg è autonomo, con testo alternativo, dentro i limiti di dimensione e senza script', () => {
  const svg = barsSvg([{ total: 3, errors: 0 }, { total: 0, errors: 0 }, { total: 9, errors: 2 }], 300, 60, 'finestra 5m')
  expect(svg.source.startsWith('<svg xmlns="http://www.w3.org/2000/svg"')).toBe(true)
  expect(svg.source.endsWith('</svg>')).toBe(true)
  expect(svg.source).not.toMatch(/<script|onload|href/i)
  expect(svg.source.match(/<rect /g)).toHaveLength(2)
  expect(svg.source).toContain('#f85149')
  expect(svg.alt).toContain('12 in tutto')
  expect(svg.alt).toContain('2 con errore')
  const huge = barsSvg(Array.from({ length: 3000 }, () => ({ total: 5, errors: 1 })), 100_000, 100_000, 'x')
  expect(huge.source.length).toBeLessThan(131072 * 4)
  expect(huge.width).toBeLessThanOrEqual(1200)
})

// --- Layout e viste (testo) ----------------------------------------------------------------------

test('layout: compatto sotto soglia, righe di tabella entro il budget di caratteri e la selezione ne toglie', () => {
  expect(layoutFor({ columns: 40, rows: 30, hasSelection: false }).compact).toBe(true)
  expect(layoutFor({ columns: 100, rows: 10, hasSelection: false }).compact).toBe(true)
  const roomy = layoutFor({ columns: 120, rows: 40, hasSelection: false })
  expect(roomy).toMatchObject({ compact: false, chartRows: 4, barWidth: 2 })
  const withDetail = layoutFor({ columns: 120, rows: 40, hasSelection: true })
  expect(withDetail.tableRows).toBe(roomy.tableRows - 6)
  const tall = layoutFor({ columns: 200, rows: 200, hasSelection: false })
  expect(tall.tableRows * 200 * 2).toBeLessThanOrEqual(LIMITS.treeChars)
  expect(tall.tableRows).toBeLessThanOrEqual(LIMITS.tableRows)
})

test('layout: valori assurdi (NaN, zero, enormi) producono comunque un layout utilizzabile', () => {
  for (const [columns, rows] of [[Number.NaN, Number.NaN], [0, 0], [-5, -5], [1e9, 1e9]] as const) {
    const layout = layoutFor({ columns, rows, hasSelection: true })
    expect(layout.width).toBeGreaterThanOrEqual(20)
    expect(layout.width).toBeLessThanOrEqual(200)
    expect(layout.tableRows).toBeGreaterThanOrEqual(3)
    expect(layout.nameCols + layout.noteCols).toBeLessThanOrEqual(layout.width)
  }
})

test('viste: righe allineate, segmenti che entrano in larghezza, barre di testo e colori del tema', () => {
  const layout = layoutFor({ columns: 80, rows: 30, hasSelection: false })
  const line = rowLine(entry({ at: NOW - 3000, name: 'Bash', ms: 1250, note: 'git' }), NOW, layout)
  expect(line).toContain('3s fa')
  expect(line).toContain('ok')
  expect(line).toContain('1.3s')
  expect(line.endsWith('git')).toBe(true)
  const segments = kpiSegments(aggregate([entry({ outcome: 'error' }), entry({ id: 2, outcome: 'denied' })], OPTIONS), [])
  expect(segments[0]?.text).toBe('2 chiamate')
  expect(segments.some(one => one.color === 'error')).toBe(true)
  expect(segments.some(one => one.text.includes('negate'))).toBe(true)
  const total = (list: { text: string }[]) => list.reduce((sum, one) => sum + [...one.text].length, 0) + 2 * (list.length - 1)
  for (const width of [8, 20, 40, 100]) {
    const fitted = fitSegments(segments, width)
    expect(fitted.length).toBeGreaterThanOrEqual(1)
    if (fitted.length > 1) expect(total(fitted)).toBeLessThanOrEqual(width)
  }
  expect(textBar(0.5, 10)).toBe('█████░░░░░')
  expect(textBar(7, 4)).toBe('████')
  expect(textBar(Number.NaN, 4)).toBe('░░░░')
  expect(['ok', 'error', 'denied', 'aborted'].map(o => outcomeColor(o as never))).toEqual(['success', 'error', 'warning', 'inactive'])
})

// --- Comandi, opzioni, snapshot -----------------------------------------------------------------------

test('command: parseCommand riconosce i verbi, il percorso con spazi e le finestre valide', () => {
  expect(parseCommand('')).toEqual({ kind: 'toggle' })
  expect(parseCommand('  OPEN ')).toEqual({ kind: 'open' })
  expect(parseCommand('close')).toEqual({ kind: 'close' })
  expect(parseCommand('export')).toEqual({ kind: 'export', path: undefined })
  expect(parseCommand('export C:\\Miei file\\x.json')).toEqual({ kind: 'export', path: 'C:\\Miei file\\x.json' })
  expect(parseCommand('window 15')).toEqual({ kind: 'window', minutes: 15 })
  expect(parseCommand('window all')).toEqual({ kind: 'window', minutes: 0 })
  expect(parseCommand('window 7')).toMatchObject({ kind: 'help' })
  expect(parseCommand('window')).toMatchObject({ kind: 'help' })
  expect(parseCommand('window abc')).toMatchObject({ kind: 'help' })
  expect(parseCommand('volare')).toEqual({ kind: 'help', reason: 'comando sconosciuto "volare"' })
  expect(HELP_TEXT).toContain('/flightdeck export')
})

test('config: valori mancanti, fuori scala o del tipo sbagliato tornano ai predefiniti o ai limiti', () => {
  expect(readConfig({})).toEqual({ exportPath: DEFAULT_EXPORT_PATH, ringSize: 300, refreshMs: 2000, detail: 'summary', showBand: true, trackSteps: true, exportOnEnd: false })
  expect(readConfig({ ringSize: 5, refreshSeconds: 0.1 })).toMatchObject({ ringSize: 50, refreshMs: 1000 })
  expect(readConfig({ ringSize: 99999, refreshSeconds: 999 })).toMatchObject({ ringSize: 1000, refreshMs: 30_000 })
  expect(readConfig({ ringSize: 'abc', detail: 'tutto', showBand: 'si', exportPath: '  ' })).toMatchObject({ ringSize: 300, detail: 'summary', showBand: true, exportPath: DEFAULT_EXPORT_PATH })
  expect(readConfig({ ringSize: '120', detail: 'full', exportOnEnd: true })).toMatchObject({ ringSize: 120, detail: 'full', exportOnEnd: true })
})

test('snapshot: contiene schema, totali e aggregati; serializeSnapshot taglia le voci vecchie e lo dichiara', () => {
  const ring = ringOf(Array.from({ length: 200 }, (_, i) => draft({ at: NOW + i, name: `Tool${i % 7}`, note: 'n'.repeat(60) })))
  const stats = aggregate(ring.items, { ...OPTIONS, now: NOW + 200 })
  const snap = buildSnapshot({ now: NOW + 200, startedAt: NOW - 1000, surface: 'terminal', view: DEFAULT_VIEW, ring, live: [], stats })
  expect(snap).toMatchObject({ schema: 'flightdeck/1', surface: 'terminal', uptimeMs: 1200, truncated: 0 })
  expect(snap.entries).toHaveLength(200)
  expect(snap.entries[0]?.startedAt).toBe(isoOf(NOW))
  const full = JSON.parse(serializeSnapshot(snap))
  expect(full.entries).toHaveLength(200)
  const cut = JSON.parse(serializeSnapshot(snap, 20_000))
  expect(cut.entries.length).toBeLessThan(200)
  expect(cut.entries.length + cut.truncated).toBe(200)
  // Si tolgono le più vecchie: l'ultima resta.
  expect(cut.entries.at(-1).id).toBe(200)
  expect(JSON.stringify(cut).length).toBeLessThanOrEqual(20_500)
  const empty = buildSnapshot({ now: NOW, startedAt: 0, surface: 'x', view: DEFAULT_VIEW, ring: EMPTY_RING, live: [], stats })
  expect(empty).toMatchObject({ startedAt: null, uptimeMs: 0 })
})
