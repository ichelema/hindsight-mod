// prompt.compose attraverso il motore di prova: l'adapter con file system in memoria.

import { describe, expect, test } from 'claude-code/testing'
import { CONV, composeInput, macroCall, mountWorld } from './support'

const ID = 'prompt-orchestrator:conventions'

describe('prompt.compose: convenzioni di progetto', () => {
  test('append: la sezione va in coda con scope session, con percorso e contenuto', async ($, on) => {
    const h = mountWorld(on, { [CONV]: '# Regole\r\nUsa le tabulazioni.\r\n' })
    const out = await $.prompt.compose(composeInput())
    expect(out.sections.map(s => s.id)).toEqual(['intro', 'tone', 'env_info_simple', ID])
    const mine = out.sections.at(-1)
    expect(mine?.scope).toBe('session')
    expect(mine?.text).toContain('`CONVENTIONS.md`')
    expect(mine?.text).toContain('# Regole\nUsa le tabulazioni.') // CRLF normalizzato, a-capo finale tolto
    expect(h.reads).toEqual(['/work/proj/CONVENTIONS.md'])
  })

  test('cache: nessuna rilettura finche\' mtime e dimensione coincidono, rilettura quando cambiano', async ($, on) => {
    const h = mountWorld(on, { [CONV]: 'versione uno' })
    await $.prompt.compose(composeInput())
    await $.prompt.compose(composeInput())
    await $.prompt.compose(composeInput())
    expect(h.reads).toHaveLength(1)
    h.put(CONV, 'versione due, piu\' lunga')
    const out = await $.prompt.compose(composeInput())
    expect(h.reads).toHaveLength(2)
    expect(out.sections.at(-1)?.text).toContain('versione due')
  })

  test('file lungo: troncato al tetto e dichiarato nel testo e nello stato', async ($, on) => {
    mountWorld(on, { [CONV]: 'riga di regole\n'.repeat(800) })
    const out = await $.prompt.compose(composeInput())
    const text = out.sections.at(-1)?.text ?? ''
    expect(text).toContain('truncated')
    expect(text.length).toBeLessThan(8000 + 600)
    const stats = await $.command.run(macroCall('stats'))
    expect(stats.text).toContain('(troncati)')
  })

  test('mode off: l\'hook non esiste, nessuna lettura', { options: { mode: 'off' } }, async ($, on) => {
    const h = mountWorld(on, { [CONV]: 'regole' })
    const out = await $.prompt.compose(composeInput())
    expect(out.sections.map(s => s.id)).toEqual(['intro', 'tone', 'env_info_simple'])
    expect(h.reads).toEqual([])
    expect(h.stats).toEqual([])
  })

  test('mode strip: toglie la sezione aggiunta da altri con il nostro prefisso, senza leggere il file', { options: { mode: 'strip' } }, async ($, on) => {
    const h = mountWorld(on, { [CONV]: 'regole' }, {
      engineSections: [
        { id: 'intro', text: 'i', scope: 'shared' },
        { id: ID, text: 'aggiunta da un\'altra istanza', scope: 'session' },
        { id: 'acme:policy', text: 'p', scope: 'session' },
      ],
    })
    const out = await $.prompt.compose(composeInput())
    expect(out.sections.map(s => s.id)).toEqual(['intro', 'acme:policy'])
    expect(h.reads).toEqual([])
    const stats = await $.command.run(macroCall('stats'))
    expect(stats.text).toContain('removed')
  })

  test('mode replace: sostituisce sul posto la sezione gia\' presente, con posizione e scope di prima', { options: { mode: 'replace' } }, async ($, on) => {
    mountWorld(on, { [CONV]: 'NUOVE regole' }, {
      engineSections: [
        { id: 'intro', text: 'i', scope: 'shared' },
        { id: ID, text: 'VECCHIE', scope: 'shared' },
        { id: 'env', text: 'e', scope: 'session' },
      ],
    })
    const out = await $.prompt.compose(composeInput())
    expect(out.sections.map(s => s.id)).toEqual(['intro', ID, 'env'])
    expect(out.sections[1]?.scope).toBe('shared')
    expect(out.sections[1]?.text).toContain('NUOVE regole')
  })

  test('mode append: una sezione nostra gia\' presente resta com\'e\'', async ($, on) => {
    mountWorld(on, { [CONV]: 'NUOVE' }, { engineSections: [{ id: 'intro', text: 'i', scope: 'shared' }, { id: ID, text: 'VECCHIE', scope: 'session' }] })
    const out = await $.prompt.compose(composeInput())
    expect(out.sections.map(s => s.text)).toEqual(['i', 'VECCHIE'])
  })

  test('--bare (trait): il prompt a una riga non riceve nulla e il file non si legge', async ($, on) => {
    const h = mountWorld(on, { [CONV]: 'regole' }, { engineSections: [{ id: 'bare', text: 'one line', scope: 'session' }] })
    const out = await $.prompt.compose(composeInput(['bare']))
    expect(out.sections.map(s => s.id)).toEqual(['bare'])
    expect(h.reads).toEqual([])
  })

  test('file assente: nessuna eccezione, il prompt resta quello del motore e lo stato dice perche\'', async ($, on) => {
    mountWorld(on, {})
    const out = await $.prompt.compose(composeInput())
    expect(out.sections.map(s => s.id)).toEqual(['intro', 'tone', 'env_info_simple'])
    const stats = await $.command.run(macroCall('stats'))
    expect(stats.text).toContain('unavailable')
    expect(stats.text).toContain('not-found')
  })

  test('conventionsFile che esce dal progetto con ..: rifiutato senza toccare il disco', { options: { conventionsFile: '../secret.md' } }, async ($, on) => {
    const h = mountWorld(on, { '../secret.md': 'TOP SECRET' })
    const out = await $.prompt.compose(composeInput())
    expect(out.sections.map(s => s.id)).toEqual(['intro', 'tone', 'env_info_simple'])
    expect(h.reads).toEqual([])
    expect(h.stats).toEqual(['/work/proj']) // solo la radice: il percorso e' stato scartato per ortografia
  })

  test('conventionsFile = .env: file sensibile, mai nel system prompt', { options: { conventionsFile: '.env' } }, async ($, on) => {
    const h = mountWorld(on, { '.env': 'TOKEN=abc' })
    const out = await $.prompt.compose(composeInput())
    expect(out.sections.map(s => s.id)).toEqual(['intro', 'tone', 'env_info_simple'])
    expect(h.reads).toEqual([])
  })

  test('un link simbolico dentro il progetto che punta fuori: si guarda dove atterra, non il nome', async ($, on) => {
    const h = mountWorld(on, { [CONV]: { kind: 'link', to: '/work/secret.md' }, '../secret.md': 'TOP SECRET' })
    const out = await $.prompt.compose(composeInput())
    expect(out.sections.map(s => s.id)).toEqual(['intro', 'tone', 'env_info_simple'])
    expect(h.reads).toEqual([])
    const stats = await $.command.run(macroCall('stats'))
    expect(stats.text).toContain('outside-project')
  })

  test('un link verso un file sensibile DENTRO il progetto atterra su .env e viene rifiutato', async ($, on) => {
    const h = mountWorld(on, { [CONV]: { kind: 'link', to: '.env' }, '.env': 'TOKEN=abc' })
    const out = await $.prompt.compose(composeInput())
    expect(out.sections.map(s => s.id)).toEqual(['intro', 'tone', 'env_info_simple'])
    expect(h.reads).toEqual([])
  })
})

describe('prompt.compose: opzioni', () => {
  test('conventionsFile da userConfig: usa AGENTS.md, non CONVENTIONS.md', { options: { conventionsFile: 'AGENTS.md' } }, async ($, on) => {
    const h = mountWorld(on, { 'AGENTS.md': 'regole agenti', [CONV]: 'altre' })
    const out = await $.prompt.compose(composeInput())
    expect(out.sections.at(-1)?.text).toContain('regole agenti')
    expect(h.reads).toEqual(['/work/proj/AGENTS.md'])
  })

  test('conventionsMaxChars da userConfig: tetto piu\' basso, troncamento visibile', { options: { conventionsMaxChars: 500 } }, async ($, on) => {
    mountWorld(on, { [CONV]: 'x'.repeat(2000) })
    const out = await $.prompt.compose(composeInput())
    const text = out.sections.at(-1)?.text ?? ''
    expect(text).toContain('truncated')
    expect(text.length).toBeLessThan(500 + 400)
  })

  test('piu campi di userConfig insieme: file, tetto e modalita\' agiscono tutti', { options: { mode: 'replace', conventionsFile: 'docs/REGOLE.md', conventionsMaxChars: 500 } }, async ($, on) => {
    const old = { id: ID, text: 'vecchia', scope: 'session' as const }
    const h = mountWorld(on, { 'docs/REGOLE.md': 'r'.repeat(1500), [CONV]: 'ignorato' }, {
      engineSections: [{ id: 'intro', text: 'i', scope: 'shared' }, old, { id: 'acme:x', text: 'x', scope: 'session' }],
    })
    const out = await $.prompt.compose(composeInput())
    expect(out.sections.map(s => s.id)).toEqual(['intro', ID, 'acme:x']) // replace: sul posto
    expect(out.sections[1]?.text).toContain('`docs/REGOLE.md`')
    expect(out.sections[1]?.text).toContain('truncated')
    expect(h.reads).toEqual(['/work/proj/docs/REGOLE.md'])
  })

  test('se non si legge la radice (sessione senza cartella) il system prompt non cambia', async ($, on) => {
    mountWorld(on, { [CONV]: 'regole' }, { rootFails: true })
    const out = await $.prompt.compose(composeInput())
    expect(out.sections.map(s => s.id)).toEqual(['intro', 'tone', 'env_info_simple'])
  })
})
