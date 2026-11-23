// Il nucleo "di dominio": impostazioni, sezioni del system prompt, catalogo, statistiche,
// cache, decisioni sul prompt e testi del comando. Tutto puro, valori letterali.

import { describe, expect, test } from 'claude-code/testing'
import type { PromptComposeSection } from 'claude-code'
import {
  MAX_INDEX_ITEMS, buildIndex, macroNameOf, parseFileQuery, parseMacroFile, parseSnippets, suggestFilePrefix,
  suggestFiles, suggestNamed,
} from '../hooks/core/catalog'
import type { FsEntryLite } from '../hooks/core/catalog'
import { cleanDirty, findBody, isIndexFresh, mergeDirty, putBody, EMPTY_CACHE, INDEX_TTL_MS, MAX_BODIES } from '../hooks/core/cache'
import { formatList, formatStats, insertionText, parseSubcommand, parseTarget } from '../hooks/core/commands'
import { OWN_PREFIX, SECTION_ID, applyMode, buildSection, isCacheFresh, isEligible } from '../hooks/core/conventions'
import { DEFAULTS, conventionsKey, limitsOf, readSettings } from '../hooks/core/settings'
import { EMPTY_USAGE, MAX_USAGE_ENTRIES, parseSnapshot, recordUsage, toSnapshot } from '../hooks/core/stats'
import { isHumanOrigin, looksLikeSlashCommand, shouldExpand, summarize } from '../hooks/core/submit'
import { clampText, firstLine, fnv1a, formatBytes, normalizeNewlines, sanitizeForDisplay, sliceLines } from '../hooks/core/text'

const sec = (id: string, scope: 'shared' | 'session' = 'session', text = id): PromptComposeSection => ({ id, text, scope })

describe('settings', () => {
  test('senza valori: i default; con valori validi: quelli', () => {
    expect(readSettings({})).toEqual({ settings: DEFAULTS, issues: [] })
    const r = readSettings({ mode: 'replace', macrosDir: '  tools/macros  ', maxDepth: 5, showSummary: false })
    expect(r.settings.mode).toBe('replace')
    expect(r.settings.macrosDir).toBe('tools/macros')
    expect(r.settings.maxDepth).toBe(5)
    expect(r.settings.showSummary).toBe(false)
    expect(r.issues).toEqual([])
  })

  test('valori sbagliati: tornano al default e diventano avvisi leggibili, mai eccezioni', () => {
    const r = readSettings({ mode: 'bogus', conventionsFile: '   ', maxFiles: 'many', expandPrompts: 'yes', maxExpansions: Number.NaN })
    expect(r.settings.mode).toBe(DEFAULTS.mode)
    expect(r.settings.conventionsFile).toBe(DEFAULTS.conventionsFile)
    expect(r.settings.maxFiles).toBe(DEFAULTS.maxFiles)
    expect(r.settings.expandPrompts).toBe(true)
    expect(r.issues).toHaveLength(5)
    expect(r.issues[0]).toContain('mode')
  })

  test('i numeri si riportano nell\'intervallo del manifest', () => {
    const r = readSettings({ maxDepth: 99, maxFileChars: 3, maxExpansions: 12.9, conventionsMaxChars: -5 })
    expect(r.settings.maxDepth).toBe(8)
    expect(r.settings.maxFileChars).toBe(500)
    expect(r.settings.maxExpansions).toBe(12)
    expect(r.settings.conventionsMaxChars).toBe(500)
    expect(r.issues).toHaveLength(4)
  })

  test('conventionsKey cambia solo con file e tetto; limitsOf riporta i limiti', () => {
    const a = conventionsKey(DEFAULTS)
    expect(conventionsKey({ ...DEFAULTS, mode: 'replace', maxDepth: 2 })).toBe(a)
    expect(conventionsKey({ ...DEFAULTS, conventionsFile: 'AGENTS.md' })).not.toBe(a)
    expect(conventionsKey({ ...DEFAULTS, conventionsMaxChars: 9000 })).not.toBe(a)
    expect(limitsOf({ ...DEFAULTS, maxFiles: 2 })).toMatchObject({ maxFiles: 2, maxDepth: 3, maxInputChars: 100_000, maxTokens: 200 })
  })
})

describe('conventions: politica delle sezioni di prompt.compose', () => {
  const engine = [sec('intro', 'shared'), sec('tone', 'shared'), sec('env', 'session')]
  const mine = buildSection('CONVENTIONS.md', 'Use tabs.', false)

  test('append: in coda, scope session, dopo tutte le shared', () => {
    const r = applyMode(engine, mine, 'append')
    expect(r.action).toBe('added')
    expect(r.sections.map(s => s.id)).toEqual(['intro', 'tone', 'env', SECTION_ID])
    expect(r.sections.at(-1)?.scope).toBe('session')
    expect(engine).toHaveLength(3) // l'ingresso non si modifica
  })

  test('append con sezione nostra gia\' presente: la lascia com\'e\'', () => {
    const old = sec(SECTION_ID, 'session', 'OLD')
    const r = applyMode([...engine, old], mine, 'append')
    expect(r.action).toBe('kept')
    expect(r.sections.at(-1)?.text).toBe('OLD')
  })

  test('replace: aggiunge se manca, altrimenti sostituisce sul posto conservando posizione e scope', () => {
    expect(applyMode(engine, mine, 'replace').action).toBe('added')
    const withOld = [sec('intro', 'shared'), sec(SECTION_ID, 'shared', 'OLD'), sec('env', 'session')]
    const r = applyMode(withOld, mine, 'replace')
    expect(r.action).toBe('replaced')
    expect(r.sections.map(s => s.id)).toEqual(['intro', SECTION_ID, 'env'])
    expect(r.sections[1]?.scope).toBe('shared') // lo scope originale resta: l'ordine shared -> session non si rompe
    expect(r.sections[1]?.text).toBe(mine.text)
  })

  test('strip toglie solo le sezioni con il nostro prefisso; off non tocca niente', () => {
    const all = [...engine, sec(SECTION_ID), sec(`${OWN_PREFIX}other`), sec('acme:policy')]
    const r = applyMode(all, undefined, 'strip')
    expect(r.action).toBe('removed')
    expect(r.sections.map(s => s.id)).toEqual(['intro', 'tone', 'env', 'acme:policy'])
    expect(applyMode(engine, undefined, 'strip').action).toBe('untouched')
    expect(applyMode(all, mine, 'off')).toEqual({ sections: all, action: 'untouched' })
  })

  test('senza sezione disponibile append e replace non cambiano nulla', () => {
    expect(applyMode(engine, undefined, 'append')).toEqual({ sections: engine, action: 'untouched' })
  })

  test('isEligible: --bare vuole una riga sola; buildSection segnala il troncamento', () => {
    expect(isEligible(['bare'])).toBe(false)
    expect(isEligible(['lean'])).toBe(true)
    expect(buildSection('a.md', 'x', true).text).toContain('truncated')
    expect(buildSection('a.md', 'x', false).text).not.toContain('truncated')
    expect(buildSection('a.md', 'x', false).text).toContain('`a.md`')
  })

  test('isCacheFresh: serve l\'accordo su impostazioni, percorso reale, mtime e dimensione', () => {
    const entry = { settingsKey: 'k', realPath: '/p/a.md', mtimeMs: 5, size: 10 }
    const probe = { realPath: '/p/a.md', mtimeMs: 5, size: 10 }
    expect(isCacheFresh(entry, probe, 'k')).toBe(true)
    expect(isCacheFresh(entry, { ...probe, mtimeMs: 6 }, 'k')).toBe(false)
    expect(isCacheFresh(entry, { ...probe, size: 11 }, 'k')).toBe(false)
    expect(isCacheFresh(entry, probe, 'other')).toBe(false)
    expect(isCacheFresh(entry, { ...probe, realPath: '/q/a.md' }, 'k')).toBe(false)
    expect(isCacheFresh(null, probe, 'k')).toBe(false)
  })
})

describe('catalog', () => {
  const file = (name: string, size = 10): FsEntryLite => ({ name, kind: 'file', size, mtimeMs: 1, isLink: false })

  test('macroNameOf: solo .md con nome valido, in minuscolo', () => {
    expect(macroNameOf('Review.MD')).toBe('review')
    expect(macroNameOf('fix-bug_2.md')).toBe('fix-bug_2')
    for (const bad of ['readme.txt', '2fast.md', '.hidden.md', 'a b.md', 'a.b.md', '.md', `${'x'.repeat(70)}.md`]) {
      expect(macroNameOf(bad)).toBeUndefined()
    }
  })

  test('buildIndex: scarta link, cartelle e nomi invalidi; in conflitto di maiuscole vince il nome minore; ordina', () => {
    const r = buildIndex([
      file('b.md'), file('A.md'), file('a.MD'), file('notes.txt'),
      { name: 'dir.md', kind: 'dir', size: 0, mtimeMs: 0, isLink: false },
      { name: 'link.md', kind: 'other', size: 0, mtimeMs: 0, isLink: true },
    ])
    expect(r.items.map(i => `${i.name}=${i.file}`)).toEqual(['a=A.md', 'b=b.md'])
    expect(r.isCapped).toBe(false)
  })

  test('buildIndex: una cartella con migliaia di file viene troncata', () => {
    const many = Array.from({ length: MAX_INDEX_ITEMS + 50 }, (_, i) => file(`m${String(i).padStart(4, '0')}.md`))
    const r = buildIndex(many)
    expect(r.items).toHaveLength(MAX_INDEX_ITEMS)
    expect(r.isCapped).toBe(true)
  })

  test('parseMacroFile: intestazione desc, CRLF, BOM e corpo senza a-capo finale', () => {
    const r = parseMacroFile('﻿<!-- desc: Revisione  rapida -->\r\n\r\nLeggi il diff.\r\nPoi commenta.\r\n\r\n')
    expect(r).toEqual({ body: 'Leggi il diff.\nPoi commenta.', description: 'Revisione  rapida' })
    expect(parseMacroFile('Prima riga utile\nseconda').description).toBe('Prima riga utile')
    expect(parseMacroFile('\n\n  \n').body).toBe('')
  })

  test('parseSnippets: commenti, righe sbagliate come avvisi, duplicati, valori vuoti', () => {
    const r = parseSnippets('// commento\nTodo: lista cose\r\nbad line\nempty:\ntodo = rifatto\n\nok2: x')
    expect(r.items).toEqual([['todo', 'rifatto'], ['ok2', 'x']])
    expect(r.errors).toHaveLength(3)
    expect(r.errors.join('|')).toContain('riga 3')
    expect(r.errors.join('|')).toContain('ridefinisce')
  })

  test('suggestNamed: prefisso prima, poi "contiene"; tetto di 8; segno nel testo', () => {
    const items = ['review', 'rebase', 'prereview', 'x1', 'x2', 'x3', 'x4', 'x5', 'x6', 'x7', 'x8'].map(name => ({ name, description: `d-${name}` }))
    expect(suggestNamed('!re', items).map(s => s.text)).toEqual(['!review ', '!rebase ', '!prereview '])
    expect(suggestNamed('#x', items)).toHaveLength(8)
    expect(suggestNamed('!', items)).toHaveLength(8)
    expect(suggestNamed('!re/../', items)).toEqual([])
    expect(suggestNamed('@x', items)).toEqual([])
  })

  test('suggestFilePrefix: "@" e "@fi" portano a "@file:"', () => {
    expect(suggestFilePrefix('@')[0]?.text).toBe('@file:')
    expect(suggestFilePrefix('@fi')[0]?.text).toBe('@file:')
    expect(suggestFilePrefix('@file:')).toEqual([])
    expect(suggestFilePrefix('@x')).toEqual([])
  })

  test('parseFileQuery: rifiuta tutto cio\' che non e\' un percorso relativo semplice', () => {
    expect(parseFileQuery('@file:src/co')).toEqual({ dir: 'src/', prefix: 'co' })
    expect(parseFileQuery('@file:')).toEqual({ dir: '', prefix: '' })
    for (const bad of ['@file:../x', '@file:a/../b', '@file:./a', '@file:/etc/p', '@file:a\\b', '@file:C:x', '@file:~/x', '@file:a\u001bb', `@file:${'a'.repeat(400)}`, '@fil']) {
      expect(parseFileQuery(bad)).toBeUndefined()
    }
  })

  test('suggestFiles: cartelle prima, nascosti e sensibili mai (salvo prefisso "."), link esclusi', () => {
    const entries: FsEntryLite[] = [
      file('zeta.ts'), file('alpha.ts'), file('.env'), file('.gitignore'), file('server.pem'),
      { name: 'src', kind: 'dir', size: 0, mtimeMs: 0, isLink: false },
      { name: '.ssh', kind: 'dir', size: 0, mtimeMs: 0, isLink: false },
      { name: 'ln', kind: 'other', size: 0, mtimeMs: 0, isLink: true },
    ]
    expect(suggestFiles({ dir: '', prefix: '' }, entries).map(s => s.text)).toEqual(['@file:src/', '@file:alpha.ts', '@file:zeta.ts'])
    const dotted = suggestFiles({ dir: '', prefix: '.' }, entries).map(s => s.text)
    expect(dotted).toEqual(['@file:.gitignore']) // .env e .ssh restano nascosti anche se richiesti
  })
})

describe('text', () => {
  test('clampText: non spezza coppie surrogate e preferisce la fine riga', () => {
    const r = clampText('ab😀cd', 3, '…')
    expect(r.isTruncated).toBe(true)
    expect(r.text).toBe('ab…') // il taglio cadrebbe in mezzo a 😀: si arretra
    const lines = clampText(`${'x'.repeat(100)}\n${'y'.repeat(50)}`, 120, '[cut]')
    expect(lines.text).toBe(`${'x'.repeat(100)}[cut]`)
    expect(clampText('short', 100, '…')).toEqual({ text: 'short', isTruncated: false, originalChars: 5 })
  })

  test('sliceLines, normalizeNewlines, firstLine, formatBytes, fnv1a', () => {
    expect(sliceLines('a\nb\nc\nd', 2, 3)).toEqual({ text: 'b\nc', first: 2, last: 3, total: 4 })
    expect(sliceLines('a\nb', 5, 9)).toEqual({ text: 'b', first: 2, last: 2, total: 2 })
    expect(normalizeNewlines('﻿a\r\nb\rc')).toBe('a\nb\nc')
    expect(firstLine('\n\n  titolo  \nresto')).toBe('titolo')
    expect(formatBytes(1536)).toBe('1,5 KB')
    expect(formatBytes(-1)).toBe('?')
    expect(fnv1a('abc')).toBe(fnv1a('abc'))
    expect(fnv1a('abc')).not.toBe(fnv1a('abd'))
  })

  test('sanitizeForDisplay: ESC, NUL e invisibili diventano U+FFFD; il layout si puo\' conservare', () => {
    expect(sanitizeForDisplay('a\u001b[31mb\u0000c‮d')).toBe('a�[31mb�c�d')
    expect(sanitizeForDisplay('a\nb\tc')).toBe('a�b�c')
    expect(sanitizeForDisplay('a\nb\tc', true)).toBe('a\nb\tc')
  })
})

describe('stats: uso e snapshot', () => {
  const now = 1_000

  test('recordUsage: conta, ordina per recenza, ignora gli "sconosciuti", non si fida dei nomi', () => {
    let u = recordUsage(EMPTY_USAGE, { used: [{ kind: 'macro', name: 'a', chars: 1, depth: 0 }], skipped: [] }, now)
    u = recordUsage(u, {
      used: [{ kind: 'macro', name: 'b', chars: 1, depth: 0 }, { kind: 'macro', name: 'a', chars: 1, depth: 0 }, { kind: 'macro', name: '__proto__', chars: 1, depth: 0 }],
      skipped: [{ kind: 'macro', name: 'zz', reason: 'unknown' }, { kind: 'file', name: 'x', reason: 'sensitive' }],
    }, now + 5)
    expect(u.entries.map(e => `${e.key}:${e.count}`)).toEqual(['macro:__proto__:1', 'macro:a:2', 'macro:b:1'])
    expect(u.prompts).toBe(2)
    expect(u.skipped).toBe(1) // solo `sensitive`
    expect(Object.keys(({} as Record<string, unknown>))).toEqual([]) // nessun inquinamento del prototipo
  })

  test('recordUsage: la lista ha un tetto', () => {
    let u = EMPTY_USAGE
    for (let i = 0; i < MAX_USAGE_ENTRIES + 25; i++) {
      u = recordUsage(u, { used: [{ kind: 'snippet', name: `s${i}`, chars: 1, depth: 0 }], skipped: [] }, now + i)
    }
    expect(u.entries).toHaveLength(MAX_USAGE_ENTRIES)
    expect(u.entries[0]?.key).toBe(`snippet:s${MAX_USAGE_ENTRIES + 24}`)
  })

  test('snapshot: andata e ritorno identici', () => {
    const usage = recordUsage(EMPTY_USAGE, { used: [{ kind: 'macro', name: 'a', chars: 1, depth: 0 }], skipped: [] }, now)
    const sections = { at: 9, mode: 'append', ids: ['x', 'y'], action: 'added' as const, source: 'C.md', chars: 10, isTruncated: false, note: '' }
    const snap = toSnapshot(usage, sections, 77)
    expect(parseSnapshot(JSON.parse(JSON.stringify(snap)))).toEqual(snap)
  })

  test('parseSnapshot: dati rovinati o ostili vengono scartati o ripuliti, mai propagati', () => {
    for (const junk of [undefined, null, 42, 'x', [], {}, { v: 2 }, { v: 1 }, { v: 1, usage: {} }, { v: 1, usage: { entries: 'no' } }]) {
      expect(parseSnapshot(junk)).toBeUndefined()
    }
    const r = parseSnapshot({
      v: 1,
      usage: {
        entries: [
          { key: 'macro:a', count: 2, lastAt: 1 }, { key: 'macro:a', count: 9, lastAt: 2 }, // duplicato
          { key: '', count: 1, lastAt: 1 }, { key: 'x', count: -1, lastAt: 1 }, { key: 'y', count: 1.5, lastAt: 1 },
          { key: 'z', count: 1, lastAt: 'now' }, 'junk', null,
        ],
        prompts: -3, skipped: 'many', restoredFrom: 'mars', restoredAt: Number.NaN,
      },
      sections: { ids: [1, 'ok', 'x'.repeat(500)], mode: 'append', action: 'exploded' },
      savedAt: 'yesterday',
    })
    expect(r?.usage.entries).toEqual([{ key: 'macro:a', count: 2, lastAt: 1 }])
    expect(r?.usage).toMatchObject({ prompts: 0, skipped: 0, restoredFrom: 'none', restoredAt: 0 })
    expect(r?.sections).toBeNull() // azione sconosciuta: la sezione si scarta intera
    expect(r?.savedAt).toBe(0)
  })

  test('parseSnapshot: ids limitati e accorciati', () => {
    const r = parseSnapshot({
      v: 1, usage: { entries: [] },
      sections: { ids: Array.from({ length: 100 }, () => 'i'.repeat(500)), mode: 'm'.repeat(50), action: 'added', source: 's'.repeat(999), chars: 5 },
    })
    expect(r?.sections?.ids).toHaveLength(40)
    expect(r?.sections?.ids[0]).toHaveLength(100)
    expect(r?.sections?.mode).toHaveLength(20)
    expect(r?.sections?.source).toHaveLength(300)
  })
})

describe('cache', () => {
  const body = (name: string, n = 10, real = '/m') => ({ real, name, mtimeMs: 1, size: n, body: 'x'.repeat(n), description: name })

  test('putBody: il piu\' recente in testa, rimpiazza lo stesso nome, rispetta i tetti', () => {
    let b = putBody([], body('a'))
    b = putBody(b, body('b'))
    b = putBody(b, body('a', 20))
    expect(b.map(x => x.name)).toEqual(['a', 'b'])
    expect(b[0]?.body).toHaveLength(20)
    let many = b
    for (let i = 0; i < MAX_BODIES + 10; i++) many = putBody(many, body(`n${i}`))
    expect(many).toHaveLength(MAX_BODIES)
    const huge = putBody([body('old')], body('big', 159_995))
    expect(huge.map(x => x.name)).toEqual(['big']) // 'old' non ci sta piu' nei caratteri totali
  })

  test('findBody richiede cartella, nome, mtime e dimensione uguali', () => {
    const b = [body('a')]
    expect(findBody(b, '/m', 'a', 1, 10)).toBeDefined()
    expect(findBody(b, '/other', 'a', 1, 10)).toBeUndefined()
    expect(findBody(b, '/m', 'a', 2, 10)).toBeUndefined()
    expect(findBody(b, '/m', 'a', 1, 11)).toBeUndefined()
  })

  test('mergeDirty riporta solo i campi sporchi e non cancella il lavoro altrui', () => {
    const latest = { ...EMPTY_CACHE, conventions: { settingsKey: 'k', rel: 'C.md', realPath: '/C.md', mtimeMs: 1, size: 1, text: 't', isTruncated: false }, bodies: [body('theirs')] }
    const mine = { ...EMPTY_CACHE, rootReal: { root: '/r', real: '/r' }, bodies: [body('mine')] }
    const dirty = { ...cleanDirty(), rootReal: true, bodies: [{ real: '/m', name: 'mine' }] }
    const merged = mergeDirty(latest, mine, dirty)
    expect(merged.rootReal).toEqual({ root: '/r', real: '/r' })
    expect(merged.conventions).toEqual(latest.conventions) // non era sporco: resta quello di `latest`
    expect(merged.bodies.map(b => b.name)).toEqual(['mine', 'theirs'])
  })

  test('isIndexFresh: stessa cartella e dentro la scadenza; un orologio all\'indietro invalida', () => {
    const idx = { dir: '/m', real: '/m', at: 1000, items: [], snippets: null, isCapped: false }
    expect(isIndexFresh(idx, '/m', 1000 + INDEX_TTL_MS - 1)).toBe(true)
    expect(isIndexFresh(idx, '/m', 1000 + INDEX_TTL_MS)).toBe(false)
    expect(isIndexFresh(idx, '/other', 1000)).toBe(false)
    expect(isIndexFresh(idx, '/m', 999)).toBe(false)
    expect(isIndexFresh(null, '/m', 1000)).toBe(false)
  })
})

describe('submit: chi si espande e come si riassume', () => {
  test('solo le parole della persona: composer, bridge, sdk', () => {
    for (const k of ['composer', 'bridge', 'sdk']) expect(isHumanOrigin(k)).toBe(true)
    for (const k of ['peer', 'task-notification', 'scheduled-trigger', 'plugin', 'channel', 'auto-continuation', '']) expect(isHumanOrigin(k)).toBe(false)
  })

  test('i comandi slash non si espandono, un percorso assoluto che inizia per / si', () => {
    expect(looksLikeSlashCommand('/macro list')).toBe(true)
    expect(looksLikeSlashCommand('  /review !x')).toBe(true)
    expect(looksLikeSlashCommand('/plugin:cmd')).toBe(true)
    expect(looksLikeSlashCommand('/home/me/file.ts !review')).toBe(false)
    expect(shouldExpand('composer', 'fai !review')).toBe(true)
    expect(shouldExpand('composer', 'niente da espandere')).toBe(false)
    expect(shouldExpand('peer', 'fai !review')).toBe(false)
    expect(shouldExpand('composer', '/macro show !review')).toBe(false)
  })

  test('summarize: nulla da dire, solo successi, rifiuti con motivo (ripuliti), tetto raggiunto', () => {
    expect(summarize({ used: [], skipped: [{ kind: 'macro', name: 'x', reason: 'unknown' }], isTruncated: false }).level).toBe('none')
    const ok = summarize({ used: [{ kind: 'macro', name: 'a', chars: 1, depth: 0 }, { kind: 'file', name: 'f', chars: 1, depth: 0 }], skipped: [], isTruncated: false })
    expect(ok).toEqual({ level: 'ok', text: 'prompt-orchestrator: espanse 1 macro, 1 file.' })
    const warn = summarize({
      used: [], isTruncated: true,
      skipped: [
        { kind: 'file', name: '../x', reason: 'outside-project' }, { kind: 'macro', name: 'a', reason: 'cycle' },
        { kind: 'file', name: 'e\u001b[2Jv', reason: 'sensitive' }, { kind: 'snippet', name: 's', reason: 'budget' },
        { kind: 'macro', name: 'q', reason: 'depth' }, { kind: 'macro', name: 'z', reason: 'unknown' },
      ],
    })
    expect(warn.level).toBe('warn')
    expect(warn.text).toContain('@file:../x (fuori dal progetto)')
    expect(warn.text).toContain('!a (ciclo)')
    expect(warn.text).toContain('e altri 1')
    expect(warn.text).not.toContain('\u001b')
    expect(warn.text).toContain('tetti')
  })
})

describe('commands: argomenti e testi', () => {
  test('parseSubcommand: verbi, alias, maiuscole, vuoto e sconosciuto ripulito', () => {
    expect(parseSubcommand('')).toEqual({ name: 'help' })
    expect(parseSubcommand('  LIST ')).toEqual({ name: 'list' })
    expect(parseSubcommand('ls')).toEqual({ name: 'list' })
    expect(parseSubcommand('refresh')).toEqual({ name: 'reload' })
    expect(parseSubcommand('show   !review ')).toEqual({ name: 'show', rest: '!review' })
    expect(parseSubcommand('preview a  b\nc')).toEqual({ name: 'preview', rest: 'a  b\nc' })
    expect(parseSubcommand('rm\u001b -rf')).toEqual({ name: 'unknown', input: 'rm�' })
  })

  test('parseTarget e insertionText', () => {
    expect(parseTarget('Review')).toEqual({ kind: 'macro', name: 'review' })
    expect(parseTarget('!review')).toEqual({ kind: 'macro', name: 'review' })
    expect(parseTarget('#Todo')).toEqual({ kind: 'snippet', name: 'todo' })
    expect(parseTarget('@file:src/a b.ts')).toEqual({ kind: 'file', path: 'src/a b.ts' })
    expect(parseTarget('@src/a.ts')).toEqual({ kind: 'file', path: 'src/a.ts' })
    for (const bad of ['', '   ', 'a/b', '!', '#1', '@', '@file:', '@file:a"b', '!re view', `!${'a'.repeat(80)}`]) {
      expect(parseTarget(bad)).toBeUndefined()
    }
    expect(insertionText({ kind: 'macro', name: 'r' })).toBe('!r ')
    expect(insertionText({ kind: 'snippet', name: 's' })).toBe('#s ')
    expect(insertionText({ kind: 'file', path: 'a b.ts' })).toBe('@file:"a b.ts" ')
  })

  test('formatList e formatStats: stati d\'errore, avvisi e niente caratteri di controllo', () => {
    const base = { dirLabel: '.claude/macros', macros: [], hiddenMacros: 0, snippets: [] as [string, string][], snippetErrors: [], isCapped: false }
    expect(formatList({ ...base, state: 'missing' })).toContain('non esiste')
    expect(formatList({ ...base, state: 'outside' })).toContain('fuori dal progetto')
    const ok = formatList({ ...base, state: 'ok', macros: [{ name: 'r\u001b[0m', description: 'desc', size: 2048 }], hiddenMacros: 3, snippets: [['t', 'testo\ncon a capo']], snippetErrors: ['riga 2: male'] })
    expect(ok).toContain('Macro (4)')
    expect(ok).toContain('e altre 3')
    expect(ok).toContain('riga 2: male')
    expect(ok).not.toContain('\u001b')
    const stats = formatStats({
      now: 100_000, mode: 'append', conventionsFile: 'C.md', macrosDir: '.m', expandPrompts: true, limits: 'L',
      issues: ['mode: valore non valido'], usage: { ...EMPTY_USAGE, restoredFrom: 'clear', restoredAt: 40_000, entries: [{ key: 'file:src/a:b.ts', count: 3, lastAt: 70_000 }] },
      sections: null, cache: { bodies: 1, bodyChars: 10, hasConventions: true, hasSnippets: false, indexItems: 2 },
    })
    expect(stats).toContain('@file:src/a:b.ts  x3  30 s fa') // la chiave si riassembla anche se il percorso contiene ':'
    expect(stats).toContain('ripristinato da $.store dopo clear (1 min fa)')
    expect(stats).toContain('Avvisi di configurazione')
  })
})
