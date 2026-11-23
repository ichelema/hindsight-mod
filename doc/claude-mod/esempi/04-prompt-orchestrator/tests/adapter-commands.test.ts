// /macro: registrazione in session.start e i sottocomandi serviti da command.run.

import { describe, expect, test } from 'claude-code/testing'
import { MACROS, macroCall, mountWorld } from './support'
import type { Tree } from './support'

const TREE: Tree = { ...MACROS, 'src/a.ts': 'l1\nl2\nl3', 'src/a b.ts': 'spazio' }

describe('/macro: registrazione', () => {
  test('session.start registra /macro una volta e lascia passare l\'evento', async ($, on) => {
    const h = mountWorld(on, TREE)
    const r = await $.session.start({ cwd: '/work/proj', surface: 'terminal', isInteractive: true })
    expect(r).toEqual({ cwd: '/work/proj' })
    expect(h.registered).toEqual(['macro'])
  })

  test('se la registrazione e\' rifiutata il plugin parte lo stesso', async ($, on) => {
    const h = mountWorld(on, TREE, { registerFails: true })
    const r = await $.session.start({ cwd: '/work/proj', surface: null, isInteractive: false })
    expect(r).toEqual({ cwd: '/work/proj' })
    expect(h.registered).toEqual([])
  })

  test('opzione fuori da min/max del manifest: il MOTORE rifiuta il caricamento (la nostra clamping e\' la seconda difesa)', { options: { maxDepth: 99 } }, async ($, on) => {
    mountWorld(on, TREE)
    // Valori arrivati da /config o dai settings sono validati contro plugin.json prima che `register` giri:
    // il modulo non parte, e il messaggio nomina il campo. `readSettings` copre il resto (settings scritti
    // a mano, manifest che evolve) ed e' provata a parte, nei test puri.
    await expect($.session.start({ cwd: '/work/proj', surface: 'terminal', isInteractive: true })).rejects.toThrow('must be at most 8')
  })})

describe('/macro list, show, help', () => {
  test('senza argomenti e con un verbo sconosciuto: l\'aiuto', async ($, on) => {
    mountWorld(on, TREE)
    expect((await $.command.run(macroCall(''))).text).toContain('/macro list')
    const unknown = (await $.command.run(macroCall('frobnicate'))).text ?? ''
    expect(unknown).toContain('Sottocomando sconosciuto: "frobnicate"')
    expect(unknown).toContain('/macro stats')
  })

  test('list: macro con descrizione e dimensione, snippet, e gli avvisi di snippets.txt', async ($, on) => {
    mountWorld(on, { ...TREE, '.claude/macros/snippets.txt': 'todo: cose\nbad line\n', '.claude/macros/note.txt': 'ignorata', '.claude/macros/ln.md': { kind: 'link', to: 'README.md' } })
    const text = (await $.command.run(macroCall('list'))).text ?? ''
    expect(text).toContain('Macro (2):')
    expect(text).toContain('!review  Revisione rapida')
    expect(text).toContain('!fix  Correggi il bug. Poi !review')
    expect(text).not.toContain('ln') // un link non e' una macro
    expect(text).not.toContain('note')
    expect(text).toContain('#todo  cose')
    expect(text).toContain('snippets.txt, riga 2')
  })

  test('list con cartella assente o fuori dal progetto: spiega e non lancia', async ($, on) => {
    mountWorld(on, { 'src/a.ts': 'x' })
    expect((await $.command.run(macroCall('list'))).text).toContain('non esiste')
  })

  test('list con macrosDir che esce dal progetto: rifiutata per ortografia', { options: { macrosDir: '../shared-macros' } }, async ($, on) => {
    const h = mountWorld(on, { ...TREE, '../shared-macros/evil.md': 'x' })
    expect((await $.command.run(macroCall('list'))).text).toContain('fuori dal progetto')
    expect(h.lists).toEqual([])
  })

  test('list con una cartella macro che e\' un link verso fuori: rifiutata guardando dove atterra', async ($, on) => {
    const h = mountWorld(on, { '.claude/macros': { kind: 'link', to: '/work/other' }, '../other/x.md': 'evil' })
    expect((await $.command.run(macroCall('list'))).text).toContain('fuori dal progetto')
    expect(h.lists).toEqual([])
  })

  test('show: corpo di una macro, di uno snippet, e i casi sbagliati', async ($, on) => {
    mountWorld(on, TREE)
    const review = (await $.command.run(macroCall('show !review'))).text ?? ''
    expect(review).toContain('!review  Revisione rapida')
    expect(review).toContain('Leggi il diff e commenta.')
    expect((await $.command.run(macroCall('show #todo'))).text).toContain('lista delle cose da fare')
    expect((await $.command.run(macroCall('show nope'))).text).toContain('Nessuna macro "!nope"')
    expect((await $.command.run(macroCall('show #nada'))).text).toContain('Nessuno snippet "#nada"')
    expect((await $.command.run(macroCall('show ../../etc/passwd'))).text).toContain('Uso: /macro show')
    expect((await $.command.run(macroCall('show @file:src/a.ts'))).text).toContain('/macro preview')
  })
})

describe('/macro insert ($.prompt.fill)', () => {
  test('scrive il token nel prompt alla posizione del cursore, senza inviarlo', async ($, on) => {
    const h = mountWorld(on, TREE)
    const r = await $.command.run(macroCall('insert review'))
    expect(h.fills).toEqual([{ text: '!review ', mode: 'insert' }])
    expect(r.text).toContain('Scritto nel prompt: !review')
    expect(r.text).toContain('non inviato')
  })

  test('snippet e file; un percorso con spazi viene quotato', async ($, on) => {
    const h = mountWorld(on, TREE)
    await $.command.run(macroCall('insert #todo'))
    await $.command.run(macroCall('insert @file:src/a b.ts'))
    expect(h.fills.map(f => f.text)).toEqual(['#todo ', '@file:"src/a b.ts" '])
  })

  test('una macro che non esiste non scrive nulla', async ($, on) => {
    const h = mountWorld(on, TREE)
    expect((await $.command.run(macroCall('insert ghost'))).text).toContain('Nessuna macro "!ghost"')
    expect(h.fills).toEqual([])
  })

  test('se il prompt non puo\' riceverlo (dialogo aperto) il testo viene dato da copiare', async ($, on) => {
    mountWorld(on, TREE, { fill: { isFilled: false, refusal: 'dialog' } })
    const text = (await $.command.run(macroCall('insert review'))).text ?? ''
    expect(text).toContain('Non posso scrivere nel prompt')
    expect(text).toContain('Copia questo testo: !review')
  })
})

describe('/macro preview, reload, stats', () => {
  test('preview: mostra l\'espansione e i rifiuti senza inviare e senza contare', async ($, on) => {
    const h = mountWorld(on, TREE)
    const text = (await $.command.run(macroCall('preview vai !fix su @file:src/a.ts e @file:../x'))).text ?? ''
    expect(text).toContain('Testo espanso')
    expect(text).toContain('vai Correggi il bug. Poi Leggi il diff e commenta. su [file: src/a.ts]')
    expect(text).toContain('Contesto allegato per il modello: 1 blocco')
    expect(text).toContain('no   @file:../x  fuori dal progetto')
    expect(h.delivered).toEqual([])
    expect((await $.command.run(macroCall('stats'))).text).toContain('Prompt con espansioni: 0')
  })

  test('preview senza espansioni e senza argomenti', async ($, on) => {
    mountWorld(on, TREE)
    expect((await $.command.run(macroCall('preview niente'))).text).toContain('Nessuna espansione')
    expect((await $.command.run(macroCall('preview'))).text).toContain('Uso: /macro preview')
  })

  test('reload: dopo aver aggiunto una macro, l\'elenco in cache non la vede finche\' non si ricarica', async ($, on) => {
    const h = mountWorld(on, TREE)
    expect((await $.command.run(macroCall('list'))).text).toContain('Macro (2):')
    h.put('.claude/macros/new.md', 'nuova')
    expect((await $.command.run(macroCall('list'))).text).toContain('Macro (2):') // ancora nella scadenza dell'elenco
    const reloaded = (await $.command.run(macroCall('reload'))).text ?? ''
    expect(reloaded).toContain('Cache svuotata.')
    expect(reloaded).toContain('Macro: 3')
    expect(reloaded).toContain('Convenzioni non disponibili') // il file CONVENTIONS.md non c'e'
    expect((await $.command.run(macroCall('list'))).text).toContain('Macro (3):')
  })

  test('reload nomina il file delle convenzioni quando c\'e\'', async ($, on) => {
    mountWorld(on, { ...TREE, 'CONVENTIONS.md': 'regole' })
    expect((await $.command.run(macroCall('reload'))).text).toContain('Convenzioni: CONVENTIONS.md, 6 caratteri')
  })

  test('stats: modalita\', limiti e avvisi di cache', async ($, on) => {
    mountWorld(on, TREE)
    await $.command.run(macroCall('list'))
    const text = (await $.command.run(macroCall('stats'))).text ?? ''
    expect(text).toContain('Modalita\' convenzioni: append (CONVENTIONS.md); macro in .claude/macros; espansione attiva')
    expect(text).toContain('Limiti: profondita\' 3, 40 espansioni, 40000 caratteri, 5 file da 20000')
    expect(text).toContain('Cache: 2 macro')
    expect(text).toContain('snippet si')
    expect(text).toContain('indice 2 voci')
  })

  test('errore interno: il .catch di command.run risponde con un testo, non con un silenzio', async ($, on) => {
    mountWorld(on, TREE, { clockFails: true })
    const text = (await $.command.run(macroCall('stats'))).text ?? ''
    expect(text).toContain('/macro: errore interno')
  })

  test('/macro altro-nome non e\' nostro: nessun hook risponde', async ($, on) => {
    mountWorld(on, TREE)
    on('command.run', () => ({ text: 'core' }))
    expect((await $.command.run(macroCall('', 'other'))).text).toBe('core')
  })
})
