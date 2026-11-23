// Il cuore dei tool: dall'input grezzo del modello alla risposta, passando da
// validazione, livello, tetti, conferma, esecuzione e audit. NON conosce `$`: tutto
// cio che tocca il motore (stato di sessione, dialogo, orologio) arriva dalle
// `Ports`, che l'adapter costruisce. Cosi ogni ramo si prova con porte finte.
//
// Ordine delle difese, dal meno al piu costoso:
//   1. tool sconosciuto / livello non sufficiente   (nessuno stato toccato)
//   2. tetto di chiamate per turno                   (anche l'input invalido conta: anti-loop)
//   3. validazione rigorosa dell'input               (il modello e non fidato)
//   4. versione dello schema dello store
//   5. redazione dei segreti                         (prima di mostrare o salvare qualsiasi cosa)
//   6. conferma alla persona                         (solo dove la politica la chiede)
//   7. esecuzione, poi audit                         (l'audit non puo mai rompere la risposta)

import type { BrokerGrants, BrokerTurn } from '../../types/index'
import { buildAudit } from './audit'
import type { AuditActor, AuditEntry, AuditOutcome } from './audit'
import { addItems, checkItem, loadChecklist, summarizeLists } from './checklist'
import { LIMITS } from './config'
import type { BrokerConfig } from './config'
import { ensureSchema, forgetNote, listNotes, readNote, saveNote, searchNotes, touchNote } from './notes'
import type { Note } from './notes'
import { capProblem, confirmation, levelProblem, readReply } from './policy'
import { redactForLog, redactSecrets } from './redact'
import { renderAdded, renderChecklist, renderForgot, renderListSummaries, renderNoteList, renderSaved, renderSearch } from './render'
import { toolById } from './specs'
import type { Access } from './specs'
import { KEY } from './storage'
import type { Storage } from './storage'
import { clip, errorText, fitJsonBytes, oneLine } from './text'
import { parseArgs, previewOf } from './validate'
import type { Parsed } from './validate'

/** Tutto cio che il core chiede al mondo esterno. L'adapter le implementa con `$`. */
export type Ports = {
  storage: Storage
  now: () => number
  /** Conta la chiamata nel turno corrente e restituisce i contatori aggiornati. */
  bump: (access: Access) => Promise<BrokerTurn>
  grants: () => Promise<BrokerGrants>
  grantWrites: () => Promise<void>
  /** Dialogo alla persona. Rifiuta se nessuno puo rispondere (senza interfaccia) o se il dialogo viene chiuso. */
  ask: (question: string, options: string[]) => Promise<string>
  audit: (entry: AuditEntry) => Promise<void>
  /** Dopo una nota NUOVA: l'adapter decide se etichettarla (budget, interattivo) e lo fa in background. */
  afterSave: (note: Note) => void
}

export type CallInput = { tool: string; raw: unknown; actor: AuditActor }
export type Outcome = { kind: 'result'; text: string } | { kind: 'deny'; text: string }

const result = (text: string): Outcome => ({ kind: 'result', text })
const deny = (text: string): Outcome => ({ kind: 'deny', text })

/** Nomi dei campi ricevuti (mai i valori): e tutto cio che si scrive nell'audit di un input invalido. */
function fieldNames(raw: unknown): string {
  if (typeof raw !== 'object' || raw === null) return typeof raw
  return `fields: ${Object.keys(raw).slice(0, 8).join(',')}`
}

type Prepared = { parsed: Parsed; masked: string[]; refusal?: string }

/** Redazione dei segreti sul testo che verrebbe salvato. `reject` rifiuta, `mask` sostituisce. */
function prepare(parsed: Parsed, config: BrokerConfig): Prepared {
  const hits: string[] = []
  const scan = (text: string): string => {
    const found = redactSecrets(text)
    for (const kind of found.hits) if (!hits.includes(kind)) hits.push(kind)
    return found.text
  }
  let out: Parsed = parsed
  if (parsed.tool === 'project_memory_save') {
    // La maschera [REDACTED:...] puo essere piu lunga di cio che sostituisce: si rientra nei limiti DOPO.
    out = { tool: parsed.tool, args: { ...parsed.args, text: fitJsonBytes(clip(scan(parsed.args.text), LIMITS.noteChars), LIMITS.noteBytes) } }
  } else if (parsed.tool === 'checklist_add') {
    out = { tool: parsed.tool, args: { ...parsed.args, items: parsed.args.items.map(item => clip(scan(item), 200)) } }
  }
  if (hits.length > 0 && config.redaction === 'reject') {
    return { parsed, masked: hits, refusal: `refused: the text looks like it contains secrets (${hits.join(', ')}). Rewrite it without keys, tokens or passwords and call again.` }
  }
  return { parsed: out, masked: hits }
}

/** Nome del bersaglio da mostrare nel dialogo: breve, su una riga, senza segreti. */
function targetOf(parsed: Parsed, existing: Note | undefined): string {
  if (parsed.tool === 'project_memory_forget' && existing !== undefined) return `[${existing.id}] "${oneLine(existing.text, 60)}"`
  return `${parsed.tool}: ${previewOf(parsed)}`
}

export async function handleToolCall(config: BrokerConfig, input: CallInput, ports: Ports): Promise<Outcome> {
  const def = toolById(input.tool)
  const at = ports.now()
  const record = async (outcome: AuditOutcome, summary: string, why = ''): Promise<void> => {
    try {
      await ports.audit(buildAudit({ at, tool: input.tool, access: def?.access ?? 'unknown', outcome, actor: input.actor, summary, why }))
    } catch {
      // Il registro e un servizio: se fallisce si perde una riga, non la risposta.
    }
  }

  try {
    if (def === undefined) return deny(`unknown tool '${oneLine(input.tool, 40)}'`)

    const blocked = levelProblem(config.level, def.access)
    if (blocked !== undefined) {
      await record('denied', fieldNames(input.raw), blocked)
      return deny(blocked)
    }

    const turn = await ports.bump(def.access)
    const capped = capProblem(turn, config, def.access)
    if (capped !== undefined) {
      await record('denied', fieldNames(input.raw), capped)
      return deny(capped)
    }

    const checked = parseArgs(def.id, input.raw)
    if (!checked.ok) {
      await record('invalid', fieldNames(input.raw), checked.error)
      return deny(`invalid input: ${checked.error}`)
    }

    const schema = await ensureSchema(ports.storage, at)
    if (!schema.ok) {
      await record('error', 'schema', schema.reason)
      return deny(schema.reason)
    }

    const prepared = prepare(checked.parsed, config)
    const parsed = prepared.parsed
    if (prepared.refusal !== undefined) {
      await record('denied', previewOf(parsed), 'secrets detected')
      return deny(prepared.refusal)
    }

    // Una cancellazione di una nota che non esiste non merita un dialogo: si risponde subito.
    const existing = parsed.tool === 'project_memory_forget' ? readNote(await ports.storage.get(KEY.note(parsed.args.id))) : undefined
    if (parsed.tool === 'project_memory_forget' && existing === undefined) {
      await record('ok', previewOf(parsed), 'no such note')
      return result(`No note with id '${parsed.args.id}'. Use project_memory_search or project_memory_list to find ids.`)
    }

    const asked = confirmation(config, def.access, await ports.grants(), redactForLog(targetOf(parsed, existing)).text, parsed.tool === 'project_memory_forget' ? parsed.args.reason : '')
    if (asked.needed) {
      if (input.actor === 'agent') {
        const why = 'this action needs the user\'s confirmation and a subagent cannot ask; do it from the main conversation'
        await record('denied', previewOf(parsed), why)
        return deny(why)
      }
      let answer: string
      try {
        answer = await ports.ask(asked.question, asked.options)
      } catch {
        const why = 'no one is available to confirm (headless run, or the dialog was dismissed): nothing was changed'
        await record('denied', previewOf(parsed), why)
        return deny(why)
      }
      const reply = readReply(answer, asked)
      if (reply === 'no') {
        await record('denied', previewOf(parsed), 'declined by the user')
        return deny('the user declined this action. Do not retry it unless they ask for it.')
      }
      if (reply === 'grant') await ports.grantWrites()
    }

    const done = await execute(parsed, existing, prepared.masked, config, ports, at)
    await record(done.kind === 'result' ? 'ok' : 'denied', previewOf(parsed), done.kind === 'deny' ? done.text : prepared.masked.length > 0 ? `masked: ${prepared.masked.join(',')}` : '')
    return done
  } catch (error) {
    const why = errorText(error)
    await record('error', fieldNames(input.raw), why)
    return deny(`the broker failed on this call (${why}). Nothing was confirmed as saved.`)
  }
}

async function execute(parsed: Parsed, existing: Note | undefined, masked: string[], config: BrokerConfig, ports: Ports, at: number): Promise<Outcome> {
  const { storage } = ports
  switch (parsed.tool) {
    case 'project_memory_save': {
      const saved = await saveNote(storage, parsed.args, { now: at, maxNotes: config.maxNotes, by: 'model' })
      if (saved.kind === 'full' || saved.kind === 'error') return deny(saved.message)
      if (saved.kind === 'created') ports.afterSave(saved.note)
      return result(renderSaved(saved, masked))
    }
    case 'project_memory_search': {
      const found = await searchNotes(storage, parsed.args)
      // L'uso alimenta la compattazione (le note mai lette escono per prime).
      await Promise.all(found.hits.map(hit => touchNote(storage, hit.note.id, at)))
      return result(renderSearch(found, parsed.args.query))
    }
    case 'project_memory_list':
      return result(renderNoteList(await listNotes(storage, parsed.args), parsed.args.offset))
    case 'project_memory_forget': {
      const gone = existing === undefined ? undefined : await forgetNote(storage, existing.id)
      return result(gone === undefined ? `Note '${parsed.args.id}' was already gone.` : renderForgot(gone))
    }
    case 'checklist_add': {
      const added = await addItems(storage, parsed.args.list, parsed.args.items, at)
      if (added.kind === 'error') return deny(added.message)
      return result(renderAdded(added.added.length, added.duplicates, added.overflow, added.list, added.added.map(item => item.id)))
    }
    case 'checklist_check': {
      const checked = await checkItem(storage, parsed.args.list, parsed.args.id, parsed.args.done, at)
      if (checked.kind === 'missing-list') return result(`No checklist named '${parsed.args.list}'. checklist_list shows the existing ones.`)
      if (checked.kind === 'missing-item') return result(`No item '${parsed.args.id}' in '${parsed.args.list}'. checklist_list shows the item ids.`)
      const left = checked.list.items.filter(item => !item.done).length
      return result(`Marked [${checked.item.id}] ${checked.item.done ? 'done' : 'open'} in '${parsed.args.list}'. ${left} item(s) still open.`)
    }
    case 'checklist_list': {
      if (parsed.args.list === undefined) return result(renderListSummaries(await summarizeLists(storage)))
      const list = await loadChecklist(storage, parsed.args.list)
      return result(list === undefined ? `No checklist named '${parsed.args.list}'.` : renderChecklist(list, parsed.args.includeDone))
    }
  }
}
