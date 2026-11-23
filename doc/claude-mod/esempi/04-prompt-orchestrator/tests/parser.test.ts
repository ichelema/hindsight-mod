// Parser dei token: puro, nessun motore. Si prova la sintassi, i casi che NON devono
// essere token e la resistenza a testi ostili.

import { describe, expect, test } from 'claude-code/testing'
import { tokenize } from '../hooks/core/parser'
import type { Token } from '../hooks/core/parser'

const kinds = (ts: readonly Token[]): string[] => ts.map(t => t.kind)
/** Senza escape, i token ricompongono esattamente l'input. */
const rebuilt = (ts: readonly Token[]): string => ts.map(t => (t.kind === 'text' ? t.text : t.raw)).join('')

describe('tokenize: sintassi', () => {
  test('riconosce macro, snippet e file con intervallo di righe', () => {
    const { tokens, count } = tokenize('run !Review on @file:src/a.ts#L10-20 and #todo')
    expect(count).toBe(3)
    expect(kinds(tokens)).toEqual(['text', 'macro', 'text', 'file', 'text', 'snippet'])
    expect(tokens[1]).toEqual({ kind: 'macro', name: 'review', raw: '!Review' }) // il nome si porta in minuscolo
    expect(tokens[3]).toEqual({ kind: 'file', path: 'src/a.ts', range: { from: 10, to: 20 }, raw: '@file:src/a.ts#L10-20' })
    expect(tokens[5]).toEqual({ kind: 'snippet', name: 'todo', raw: '#todo' })
  })

  test('percorso tra virgolette con spazi e riga singola', () => {
    const { tokens } = tokenize('leggi @file:"my docs/a b.md"#L3 ora')
    expect(tokens[1]).toEqual({ kind: 'file', path: 'my docs/a b.md', range: { from: 3, to: 3 }, raw: '@file:"my docs/a b.md"#L3' })
  })

  test('la punteggiatura di frase non fa parte del token', () => {
    const { tokens } = tokenize('vedi @file:a.ts. Poi (!review), infine #todo!')
    const named = tokens.filter((t): t is Exclude<Token, { kind: 'text' }> => t.kind !== 'text')
    expect(named.map(t => (t.kind === 'file' ? t.path : t.name))).toEqual(['a.ts', 'review', 'todo'])
    expect(rebuilt(tokens)).toBe('vedi @file:a.ts. Poi (!review), infine #todo!')
  })

  test('tutto cio\' che somiglia a un token ma non lo e\' resta testo', () => {
    const input = '#123 #L10 #L10-20 wow! a@b.c http://x.dev/#top !5 !rèview @file: x !-x'
    const { tokens, count } = tokenize(input)
    expect(count).toBe(0)
    expect(tokens).toEqual([{ kind: 'text', text: input }])
  })

  test('l\'escape con la barra rende il segno testo letterale', () => {
    const { tokens, count } = tokenize('\\!review \\#todo \\@file:a.ts')
    expect(count).toBe(0)
    expect(rebuilt(tokens)).toBe('!review #todo @file:a.ts')
  })

  test('blocchi di codice recintati e codice in linea sono inerti', () => {
    const input = '```sh\n!review #todo @file:a\n```\n!review `!x #y` ok'
    const { tokens } = tokenize(input)
    expect(tokens.filter(t => t.kind !== 'text').map(t => t.raw)).toEqual(['!review'])
    expect(rebuilt(tokens)).toBe(input)
  })

  test('un blocco recintato mai chiuso copre il resto del testo', () => {
    const { count } = tokenize('prima !a\n```\n!b !c #d')
    expect(count).toBe(1)
  })

  test('maxTokens: oltre il tetto il resto resta testo', () => {
    const { tokens, count, isCapped } = tokenize('!a !a !a !a !a !a', 3)
    expect(count).toBe(3)
    expect(isCapped).toBe(true)
    expect(tokens.filter(t => t.kind === 'macro')).toHaveLength(3)
    expect(rebuilt(tokens)).toBe('!a !a !a !a !a !a')
  })
})

describe('tokenize: input ostili', () => {
  test('piogge di backtick spaiati restano lineari e non perdono testo', () => {
    // Serie di lunghezze diverse: nessuna si chiude, e ogni ricerca di chiusura sarebbe O(n).
    const chunks: string[] = []
    for (let i = 0; i < 6000; i++) chunks.push('`'.repeat((i % 37) + 1) + 'x')
    const input = chunks.join(' !m ')
    const { tokens } = tokenize(input, 50)
    expect(rebuilt(tokens)).toBe(input)
  })

  test('un milione di caratteri senza segni, e centomila segni isolati', () => {
    expect(tokenize('a'.repeat(1_000_000)).tokens).toHaveLength(1)
    const bangs = tokenize('!'.repeat(100_000))
    expect(bangs.count).toBe(0)
    const hashes = tokenize('# '.repeat(50_000))
    expect(hashes.count).toBe(0)
  })

  test('nomi lunghissimi e percorsi tra virgolette senza chiusura', () => {
    expect(tokenize(`!${'a'.repeat(5000)}`).count).toBe(0)
    expect(tokenize(`@file:"${'p'.repeat(5000)}`).count).toBe(0)
    expect(tokenize(`@file:"${'p/'.repeat(300)}"`).count).toBe(0) // oltre il tetto per un percorso quotato
  })

  test('caratteri di controllo e invisibili nei nomi non producono token', () => {
    expect(tokenize('!re\u0000view').tokens.some(t => t.kind === 'macro' && t.name === 're')).toBe(false)
    expect(tokenize('#to\u202edo').count).toBe(0)
    const { tokens } = tokenize('@file:a\u001b[2Jb.ts')
    const file = tokens.find(t => t.kind === 'file')
    // Il token e' riconosciuto (il parser non giudica i percorsi): sara' `resolveProjectPath` a rifiutarlo.
    expect(file?.kind === 'file' ? file.path : '').toContain('\u001b')
  })

  test('riferimenti a righe non sono snippet, anche con maiuscole diverse', () => {
    expect(tokenize('vedi #l5 e #L5-9').count).toBe(0)
  })
})
