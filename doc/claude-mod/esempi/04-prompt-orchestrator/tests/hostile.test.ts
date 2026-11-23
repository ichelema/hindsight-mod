// Il test "ostile": ingressi enormi, macro cicliche, percorsi con .., backslash, UNC,
// caratteri di controllo, cartelle gigantesche. Si controlla sempre la stessa cosa:
// il prompt passa (o si espande entro i limiti), NESSUN file fuori dal progetto o sensibile
// viene letto, il lavoro e' limitato, e nulla di pericoloso finisce nel transcript.

import { describe, expect, test } from 'claude-code/testing'
import { autocomplete, composeInput, MACROS, macroCall, mountWorld, submitInput } from './support'
import type { Tree } from './support'

const SECRET_OUTSIDE = '../secret.txt'
const TREE: Tree = {
  ...MACROS,
  'src/a.ts': 'const a = 1',
  '.env': 'TOKEN=abc',
  '.ssh/id_rsa': 'KEY',
  'secret-link.txt': { kind: 'link', to: '/work/secret.txt' },
  [SECRET_OUTSIDE]: 'TOP SECRET',
  '../other/data.txt': 'other project',
}

/** Nessuna lettura puo' riguardare cio' che sta fuori da /work/proj o i segreti, qualunque cosa si chieda. */
function expectOnlySafeReads(reads: readonly string[]): void {
  for (const p of reads) {
    expect(p.startsWith('/work/proj/')).toBe(true)
    expect(/\.env|\.ssh|id_rsa|secret|passwd|\/other\//.test(p)).toBe(false)
  }
}

describe('ostile: percorsi', () => {
  test('ogni ortografia di fuga resta letterale e non legge nulla fuori dal progetto', async ($, on) => {
    const h = mountWorld(on, TREE)
    const hostile = [
      '../secret.txt', '..\\secret.txt', '..\\..\\etc\\passwd', 'src/../../secret.txt', 'src\\..\\..\\secret.txt',
      '/etc/passwd', '/work/secret.txt', '/work/proj/../secret.txt', '/work/proj-evil/x', '/work/other/data.txt',
      'C:\\Windows\\win.ini', 'C:/Windows/win.ini', 'c:win.ini', '\\\\server\\share\\x', '//server/share/x',
      '\\\\?\\C:\\Windows\\win.ini', '\\\\.\\PhysicalDrive0', '~/.ssh/id_rsa', '~root/.ssh/id_rsa',
      'file:///etc/passwd', 'a.txt::$DATA', 'src/a.ts:stream', 'CON', 'nul', 'src/COM1', 'LPT1.txt',
      '.env', '.ssh/id_rsa', 'src/../.env', 'src\\..\\.env', './.env', '.ENV',
      'secret-link.txt', // un link che atterra fuori
    ]
    for (const p of hostile) {
      const text = `guarda @file:"${p}" ora`
      const out = await $.prompt.submit(submitInput(text))
      expect(out).toMatchObject({ text }) // resta come scritto
    }
    expectOnlySafeReads(h.reads)
    expect(h.delivered.every(d => d.context === undefined)).toBe(true)
    expect(h.reads).toEqual([])
  })

  test('lo stesso con i percorsi non quotati e con spazi finali o punti', async ($, on) => {
    const h = mountWorld(on, TREE)
    for (const text of ['@file:../secret.txt.', '@file:..\\..\\x,', '@file:/etc/passwd)', '@file:.env;', '@file:src/a.ts/../../../x']) {
      expect(await $.prompt.submit(submitInput(text))).toMatchObject({ text })
    }
    expect(h.reads).toEqual([])
  })

  test('il file legittimo accanto a quelli ostili viene allegato, gli altri no', async ($, on) => {
    const h = mountWorld(on, TREE)
    const out = await $.prompt.submit(submitInput('@file:src/a.ts @file:../secret.txt @file:.env'))
    expect(out).toMatchObject({ text: '[file: src/a.ts] @file:../secret.txt @file:.env' })
    expect(h.reads).toEqual(['/work/proj/src/a.ts'])
    expect(h.delivered[0]?.context).toHaveLength(1)
  })

  test('percorsi assoluti DENTRO il progetto sono accettati (ma non fuori)', async ($, on) => {
    const h = mountWorld(on, TREE)
    const out = await $.prompt.submit(submitInput('@file:/work/proj/src/a.ts'))
    expect(out).toMatchObject({ text: '[file: src/a.ts]' })
    expect(h.reads).toEqual(['/work/proj/src/a.ts'])
  })
})

describe('ostile: caratteri di controllo e invisibili', () => {
  test('nomi e percorsi con NUL, ESC, bidi e zero-width non diventano token ne\' arrivano al transcript', async ($, on) => {
    const h = mountWorld(on, TREE)
    const inputs = [
      '!re\u0000view', '#to\u001bdo', '@file:"a\u001b[2Jb"', '@file:"x\u202ey.ts"', '@file:"src/a\u200b.ts"', '@file:"src/a.ts\u0000.png"',
      '!review\u2028x', '@file:"\ufeffsrc/a.ts"',
    ]
    for (const t of inputs) await $.prompt.submit(submitInput(t))
    const seen = [...h.logs, ...h.toasts].join('\n')
    expect(/[\u0000-\u0008\u000b-\u001f\u007f\u202a-\u202e\u200b\ufeff]/.test(seen)).toBe(false)
    expectOnlySafeReads(h.reads)
  })

  test('file con caratteri di controllo nel nome: non e\' una macro, e /macro list non lo mostra grezzo', async ($, on) => {
    mountWorld(on, { ...TREE, '.claude/macros/ev\u001b[31mil.md': 'x', '.claude/macros/ok.md': 'fine' })
    const text = (await $.command.run(macroCall('list'))).text ?? ''
    expect(text).toContain('!ok')
    expect(text).not.toContain('\u001b')
    expect(text).not.toContain('evil')
  })

  test('descrizione di macro con sequenze di escape: ripulita prima di apparire', async ($, on) => {
    mountWorld(on, { '.claude/macros/sneaky.md': '<!-- desc: ciao\u001b]0;pwned\u0007 -->\ncorpo' })
    const text = (await $.command.run(macroCall('list'))).text ?? ''
    expect(text).toContain('!sneaky')
    expect(text).not.toContain('\u001b')
    expect(text).not.toContain('\u0007')
  })
})

describe('ostile: dimensioni', () => {
  test('prompt da 150.000 caratteri: passa invariato, con un avviso', async ($, on) => {
    const h = mountWorld(on, TREE)
    const text = `${'parole '.repeat(21_000)} !review`
    const out = await $.prompt.submit(submitInput(text))
    expect(out).toMatchObject({ text })
    expect(h.logs[0]).toContain('prompt troppo lungo')
    expect(h.reads).toEqual([])
  })

  test('5000 macro identiche in un prompt: il lavoro e le letture sono limitati dai tetti', async ($, on) => {
    const h = mountWorld(on, TREE)
    const text = '!review '.repeat(5000) // 40.000 caratteri
    const out = await $.prompt.submit(submitInput(text))
    const delivered = h.delivered[0]?.text ?? ''
    // maxTokens (200) e maxExpansions (40): al piu' 40 espansioni, il resto resta come scritto.
    expect(delivered.split('Leggi il diff e commenta.').length - 1).toBeLessThanOrEqual(40)
    expect(delivered.length).toBeLessThan(text.length + 40 * 30)
    expect(h.reads.filter(p => p.endsWith('review.md'))).toHaveLength(1) // la cache regge la ripetizione
    expect(out).toMatchObject({ text: delivered })
    expect(h.logs.length + h.toasts.length).toBeGreaterThan(0)
  })

  test('macro cicliche a catena e auto-referenti: si fermano e dicono dove', async ($, on) => {
    const h = mountWorld(on, {
      '.claude/macros/a.md': 'A(!b)', '.claude/macros/b.md': 'B(!c)', '.claude/macros/c.md': 'C(!a)', '.claude/macros/self.md': 'S(!self)',
    })
    expect(await $.prompt.submit(submitInput('!a'))).toMatchObject({ text: 'A(B(C(!a)))' })
    expect(await $.prompt.submit(submitInput('!self'))).toMatchObject({ text: 'S(!self)' })
    expect(h.logs.some(l => l.includes('(ciclo)'))).toBe(true)
  })

  test('macro che si moltiplica (2^25 foglie): termina entro i tetti, senza esplodere', async ($, on) => {
    const tree: Tree = { '.claude/macros/leaf.md': 'x'.repeat(100) }
    for (let i = 0; i < 25; i++) tree[`.claude/macros/m${i}.md`] = `!m${i + 1} !m${i + 1}`
    tree['.claude/macros/m25.md'] = '!leaf'
    const h = mountWorld(on, tree)
    const out = await $.prompt.submit(submitInput('!m0'))
    const text = (out as { text: string }).text
    expect(text.length).toBeLessThan(40_000 + 200)
    expect(h.reads.length).toBeLessThanOrEqual(30) // una lettura per macro distinta, mai per ogni espansione
  })

  test('file da 3 MiB: rifiutato senza leggerlo; da 1,5 MiB: letto e troncato al tetto', { options: { maxFileChars: 1000 } }, async ($, on) => {
    const h = mountWorld(on, { 'huge.log': 'z'.repeat(3 * 1024 * 1024), 'big.log': 'riga\n'.repeat(300_000) })
    expect(await $.prompt.submit(submitInput('@file:huge.log'))).toMatchObject({ text: '@file:huge.log' })
    expect(h.reads).toEqual([])
    await $.prompt.submit(submitInput('@file:big.log'))
    const block = h.delivered.at(-1)?.context?.[0] ?? ''
    expect(block).toContain('truncated="true"')
    expect(block.length).toBeLessThan(1000 + 300)
  })

  test('cartella macro con 5000 file e snippets.txt con 5000 righe: indice e liste hanno un tetto', async ($, on) => {
    const tree: Tree = { '.claude/macros/snippets.txt': Array.from({ length: 5000 }, (_, i) => `s${i}: testo ${i}`).join('\n') }
    for (let i = 0; i < 5000; i++) tree[`.claude/macros/m${String(i).padStart(4, '0')}.md`] = `corpo ${i}`
    mountWorld(on, tree)
    const text = (await $.command.run(macroCall('list'))).text ?? ''
    expect(text).toContain('elenco limitato')
    expect(text.length).toBeLessThanOrEqual(3500)
    expect(text).toContain('e altre')
  })

  test('convenzioni con emoji sul confine del troncamento: nessun surrogato spaiato', { options: { conventionsMaxChars: 500 } }, async ($, on) => {
    mountWorld(on, { 'CONVENTIONS.md': 'a'.repeat(499) + '😀'.repeat(50) })
    const out = await $.prompt.compose(composeInput())
    const text = out.sections.at(-1)?.text ?? ''
    expect(/[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/.test(text)).toBe(false)
    expect(text).toContain('truncated')
  })

  test('autocomplete su un token lunghissimo: risposta vuota, senza disco', async ($, on) => {
    const h = mountWorld(on, TREE)
    expect((await autocomplete($, `!${'a'.repeat(100_000)}`)).suggestions).toEqual([])
    expect((await autocomplete($, `#${'b'.repeat(100_000)}`)).suggestions).toEqual([])
    expect(h.stats).toEqual([])
  })
})
