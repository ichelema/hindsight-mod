// prompt.mention (controllo, fail-closed) e prompt.autocomplete (suggerimenti, non bloccante).

import { describe, expect, test } from 'claude-code/testing'
import { autocomplete, MACROS, mountWorld } from './support'
import type { Tree } from './support'

const TREE: Tree = {
  ...MACROS,
  'src/a.ts': 'x', 'src/b.ts': 'y', 'src/deep/c.ts': 'z', 'README.md': 'r', '.env': 'T=1', '.env.example': 'T=',
  '.ssh/id_rsa': 'KEY', 'notes.txt': { kind: 'link', to: '.ssh/id_rsa' },
}

const mention = (path: string) => ({ mention: path, path })

describe('prompt.mention: guardia sui file sensibili', () => {
  test('file normale e modello (.env.example) passano al motore', async ($, on) => {
    mountWorld(on, TREE)
    expect(await $.prompt.mention(mention('/work/proj/src/a.ts'))).toEqual({ type: 'file' })
    expect(await $.prompt.mention(mention('/work/proj/.env.example'))).toEqual({ type: 'file' })
  })

  test('.env, chiavi e cartelle sensibili sono negati', async ($, on) => {
    mountWorld(on, TREE)
    for (const p of ['/work/proj/.env', '/work/proj/.ssh/id_rsa', '/work/proj/deploy/server.pem']) {
      const r = await $.prompt.mention(mention(p))
      expect(r).toHaveProperty('deny')
    }
  })

  test('maiuscole e backslash (percorsi alla Windows) non aggirano la guardia', async ($, on) => {
    mountWorld(on, TREE)
    for (const p of ['/work/proj/.ENV', '/work/proj/.Env.Local', '/work/proj/.SSH/ID_RSA', 'C:\\Users\\me\\.aws\\credentials', '.\\.ssh\\id_rsa', '/work/proj/DEPLOY/Server.PEM']) {
      expect(await $.prompt.mention(mention(p))).toHaveProperty('deny')
    }
  })

  test('fuori dal progetto: ~/.ssh e simili sono negati per sola ortografia, senza toccare il disco', async ($, on) => {
    const h = mountWorld(on, TREE)
    const r = await $.prompt.mention(mention('/home/me/.ssh/id_rsa'))
    expect(r).toHaveProperty('deny')
    expect(h.stats).toEqual([])
  })

  test('un link dall\'aspetto innocuo che atterra su una chiave si nega guardando dove arriva', async ($, on) => {
    mountWorld(on, TREE)
    const r = await $.prompt.mention(mention('/work/proj/notes.txt'))
    expect(r).toHaveProperty('deny')
  })

  test('guardMentions=false: l\'hook non esiste', { options: { guardMentions: false } }, async ($, on) => {
    mountWorld(on, TREE)
    expect(await $.prompt.mention(mention('/work/proj/.env'))).toEqual({ type: 'file' })
  })

  test('fail-closed: se la guardia si rompe, la menzione si nega (.catch)', async ($, on) => {
    mountWorld(on, TREE)
    const r = await $.prompt.mention({ mention: 'x', path: 42 as never })
    expect(r).toEqual({ deny: 'prompt-orchestrator: controllo della menzione non riuscito' })
  })
})

describe('prompt.autocomplete: suggerimenti', () => {
  test('!pre: macro che iniziano per il prefisso, con la descrizione letta dal file', async ($, on) => {
    mountWorld(on, TREE)
    const r = await autocomplete($, '!re')
    expect(r.suggestions).toEqual([{ text: '!review ', label: '!review', description: 'Revisione rapida' }])
  })

  test('! da solo: tutte le macro in ordine di nome', async ($, on) => {
    mountWorld(on, TREE)
    const r = await autocomplete($, '!')
    expect(r.suggestions.map(s => s.text)).toEqual(['!fix ', '!review '])
  })

  test('#pre: snippet con la prima riga come descrizione', async ($, on) => {
    mountWorld(on, TREE)
    const r = await autocomplete($, '#to')
    expect(r.suggestions).toEqual([{ text: '#todo ', label: '#todo', description: 'lista delle cose da fare' }])
  })

  test('@ e @fi portano a @file: senza toccare il disco', async ($, on) => {
    const h = mountWorld(on, TREE)
    expect((await autocomplete($, '@')).suggestions.map(s => s.text)).toEqual(['@file:'])
    expect((await autocomplete($, '@fi')).suggestions.map(s => s.text)).toEqual(['@file:'])
    expect(h.stats).toEqual([])
  })

  test('@file: elenca la radice (cartelle prima; nascosti e sensibili mai) e una sottocartella', async ($, on) => {
    mountWorld(on, TREE)
    const root = await autocomplete($, '@file:')
    expect(root.suggestions.map(s => s.text)).toEqual(['@file:src/', '@file:README.md'])
    const src = await autocomplete($, '@file:src/')
    expect(src.suggestions.map(s => s.text)).toEqual(['@file:src/deep/', '@file:src/a.ts', '@file:src/b.ts'])
    const filtered = await autocomplete($, '@file:src/b')
    expect(filtered.suggestions.map(s => s.text)).toEqual(['@file:src/b.ts'])
  })

  test('percorsi ostili nel token: nessun suggerimento e nessun accesso al disco', async ($, on) => {
    const h = mountWorld(on, TREE)
    for (const token of ['@file:../', '@file:src/../../', '@file:src\\', '@file:/etc/', '@file:C:', '@file:~/', `@file:${'a/'.repeat(200)}`]) {
      expect((await autocomplete($, token)).suggestions).toEqual([])
    }
    expect(h.lists).toEqual([])
  })

  test('le righe del motore vengono prima delle nostre', async ($, on) => {
    mountWorld(on, TREE, { engineSuggestions: [{ text: '!engine' }] })
    const r = await autocomplete($, '!re')
    expect(r.suggestions.map(s => s.text)).toEqual(['!engine', '!review '])
  })

  test('cartella macro assente: nessun suggerimento e nessuna eccezione (non e\' bloccante)', async ($, on) => {
    mountWorld(on, { 'src/a.ts': 'x' })
    expect((await autocomplete($, '!re')).suggestions).toEqual([])
  })

  test('un token che non inizia per ! # @ non raggiunge nemmeno il nostro hook', async ($, on) => {
    const h = mountWorld(on, TREE)
    expect((await autocomplete($, 'review')).suggestions).toEqual([])
    expect(h.stats).toEqual([])
  })

  test('autocomplete=false: nessun suggerimento nostro', { options: { autocomplete: false } }, async ($, on) => {
    mountWorld(on, TREE)
    expect((await autocomplete($, '!re')).suggestions).toEqual([])
  })
})
