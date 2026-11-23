// Lettura difensiva di `options` (userConfig). Il motore le valida gia contro
// plugin.json, ma il modulo non si fida: un valore fuori forma torna al predefinito
// e i numeri vengono sempre riportati nell'intervallo.

export type Level = 'off' | 'read' | 'write'
export type ConfirmMode = 'never' | 'destructive' | 'writes'
export type RedactionMode = 'mask' | 'reject'
export type ReviewerOffer = 'command-only' | 'model'

export type BrokerConfig = {
  level: Level
  confirm: ConfirmMode
  maxCallsPerTurn: number
  /** Derivato: un terzo delle chiamate (almeno 1). Le scritture sono il rischio, non le letture. */
  maxWritesPerTurn: number
  maxNotes: number
  redaction: RedactionMode
  autoLabel: boolean
  modelBudget: number
  modelDeadlineMs: number
  reviewerModel: string
  reviewerOffer: ReviewerOffer
  maxReviewers: number
}

/** Costanti non configurabili: cambiarle e una decisione di progetto, non di preferenza. */
export const LIMITS = {
  /** Lunghezza massima di una nota (caratteri) e peso massimo del suo testo scritto come JSON (byte UTF-8). */
  noteChars: 2000,
  noteBytes: 2400,
  /** Tetto assoluto per le voci di audit mantenute (potatura per chiave). */
  auditEntries: 500,
  /** Ogni quante scritture di audit si pota. */
  auditTrimEvery: 25,
  /** Voci per lista e liste massime della checklist. */
  checklistItemsPerList: 50,
  checklistLists: 10,
  /** Un job reviewer senza turn.complete dopo tanto smette di contare come attivo. */
  staleJobMs: 30 * 60_000,
  /** Quanti job recenti tenere in `$.state`. */
  jobsKept: 20,
  /** Budget complessivo di sicurezza sotto il tetto di 4 MiB del $.store. */
  storeSoftBytes: 2 * 1024 * 1024,
} as const

/**
 * Peso massimo teorico del `$.store` per una configurazione. Il tetto del motore e 4 MiB e lo store non
 * ha CAS: invece di misurare a ogni scrittura (costoso e comunque corribile) si limita OGNI contributo,
 * e questo numero dimostra che la somma dei massimi sta sotto il tetto.
 */
export function worstCaseBytes(maxNotes: number): number {
  const noteOverhead = 400 // id, tipo, 6 tag, argomento, autore, tempi, nomi dei campi
  const auditEntry = 1100 // 120+160 caratteri a 3 byte, piu campi fissi
  const checklistItem = 700 // 200 caratteri a 3 byte, piu campi fissi
  const notes = maxNotes * (LIMITS.noteBytes + noteOverhead)
  const audit = (LIMITS.auditEntries + LIMITS.auditTrimEvery) * auditEntry
  const lists = LIMITS.checklistLists * LIMITS.checklistItemsPerList * checklistItem
  return notes + audit + lists
}

const LEVELS: readonly Level[] = ['off', 'read', 'write']
const CONFIRMS: readonly ConfirmMode[] = ['never', 'destructive', 'writes']
const REDACTIONS: readonly RedactionMode[] = ['mask', 'reject']
const OFFERS: readonly ReviewerOffer[] = ['command-only', 'model']
const REVIEWER_MODELS: readonly string[] = ['inherit', 'haiku', 'sonnet', 'opus']

export const DEFAULT_CONFIG: BrokerConfig = {
  level: 'write',
  confirm: 'destructive',
  maxCallsPerTurn: 15,
  maxWritesPerTurn: 5,
  maxNotes: 200,
  redaction: 'mask',
  autoLabel: true,
  modelBudget: 20,
  modelDeadlineMs: 8000,
  reviewerModel: 'sonnet',
  reviewerOffer: 'command-only',
  maxReviewers: 2,
}

function pick<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return allowed.find(candidate => candidate === value) ?? fallback
}

function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback
  return Math.min(max, Math.max(min, Math.round(value)))
}

/** Costruisce la configurazione effettiva da `options` (qualunque forma). */
export function parseConfig(options: Readonly<Record<string, unknown>>): BrokerConfig {
  const maxCallsPerTurn = clampInt(options.maxCallsPerTurn, 3, 100, DEFAULT_CONFIG.maxCallsPerTurn)
  return {
    level: pick(options.level, LEVELS, DEFAULT_CONFIG.level),
    confirm: pick(options.confirm, CONFIRMS, DEFAULT_CONFIG.confirm),
    maxCallsPerTurn,
    maxWritesPerTurn: Math.max(1, Math.floor(maxCallsPerTurn / 3)),
    maxNotes: clampInt(options.maxNotes, 20, 1000, DEFAULT_CONFIG.maxNotes),
    redaction: pick(options.redaction, REDACTIONS, DEFAULT_CONFIG.redaction),
    autoLabel: typeof options.autoLabel === 'boolean' ? options.autoLabel : DEFAULT_CONFIG.autoLabel,
    modelBudget: clampInt(options.modelBudget, 0, 200, DEFAULT_CONFIG.modelBudget),
    modelDeadlineMs: clampInt(options.modelDeadlineSec, 2, 60, DEFAULT_CONFIG.modelDeadlineMs / 1000) * 1000,
    reviewerModel: pick(options.reviewerModel, REVIEWER_MODELS, DEFAULT_CONFIG.reviewerModel),
    reviewerOffer: pick(options.reviewerOffer, OFFERS, DEFAULT_CONFIG.reviewerOffer),
    maxReviewers: clampInt(options.maxReviewers, 1, 5, DEFAULT_CONFIG.maxReviewers),
  }
}
