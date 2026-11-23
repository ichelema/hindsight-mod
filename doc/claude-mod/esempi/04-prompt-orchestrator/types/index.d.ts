// Contratto dello stato di sessione ($.state) di prompt-orchestrator.
//
// Perche' un contratto: `claude plugin validate` confronta ogni `{ plugin, key }`
// usato nel modulo con questo file e rifiuta chiavi non dichiarate. Tutti i valori
// sono dati JSON semplici (niente Map/Set/undefined): attraversano il confine verso
// l'host e sopravvivono all'hot reload del modulo, ma si azzerano su /clear,
// /resume e /branch (per questo c'e' il ripristino da `$.store`, vedi register.ts).
//
// I nomi esportati iniziano per `PromptOrchestrator` (convenzione dei contratti).
//
// Il contratto deve essere AUTOCONTENUTO: nessun `import`, `require` o `reference`
// (il validatore lo rifiuta). Per questo `Shaped` non si importa da 'claude-code':
// qui sotto se ne dichiara l'equivalente strutturale, che il motore riconosce
// ugualmente (`Shaped<T>` e' solo `{ shape, value }`).

/** Valore etichettato con un tag di forma: vedi la chiave `cache` in fondo. */
export type PromptOrchestratorShaped<T> = { shape: string; value: T }

/** Una riga di statistiche d'uso: chiave `macro:nome`, `snippet:nome` o `file:percorso`. */
export type PromptOrchestratorUsageEntry = {
  key: string
  count: number
  /** Millisecondi dall'epoca dell'ultimo uso. */
  lastAt: number
}

/** Quanto e' stato espanso finora (cumulativo per progetto, persistito in $.store). */
export type PromptOrchestratorUsage = {
  /** Ordinate dalla piu' recente; lista limitata (vedi core/stats.ts). */
  entries: PromptOrchestratorUsageEntry[]
  /** Prompt in cui almeno un token e' stato espanso. */
  prompts: number
  /** Token lasciati letterali (ciclo, fuori progetto, troppo grande, ...). */
  skipped: number
  /** Da quale evento classic.SessionStart e' stato ripristinato l'ultimo snapshot. */
  restoredFrom: 'none' | 'startup' | 'resume' | 'clear' | 'fork' | 'compact'
  /** Quando (ms epoca); 0 = mai ripristinato. */
  restoredAt: number
}

/** Che cosa ha fatto l'ultimo prompt.compose con la sezione delle convenzioni. */
export type PromptOrchestratorSections = {
  at: number
  mode: string
  /** Id delle sezioni del system prompt dopo il nostro intervento, in ordine. */
  ids: string[]
  action: 'added' | 'replaced' | 'kept' | 'removed' | 'untouched' | 'unavailable'
  /** Il file di convenzioni usato (percorso relativo al progetto), se c'e'. */
  source: string
  chars: number
  isTruncated: boolean
  /** Perche' la sezione manca (file assente, troppo grande, fuori dal progetto...); '' se tutto e' andato bene. */
  note: string
}

/** Cache del file di convenzioni: valida finche' mtime, dimensione e impostazioni coincidono. */
export type PromptOrchestratorConventionsEntry = {
  /** Impronta delle impostazioni che influenzano il testo (percorso, tetto). */
  settingsKey: string
  rel: string
  realPath: string
  mtimeMs: number
  size: number
  text: string
  isTruncated: boolean
}

/** Corpo di una macro in cache, valido finche' mtime e dimensione coincidono. */
export type PromptOrchestratorBodyEntry = {
  /** Cartella reale da cui viene: se `macrosDir` cambia, le macro omonime non si confondono. */
  real: string
  name: string
  mtimeMs: number
  size: number
  body: string
  description: string
}

/** Contenuto di snippets.txt in cache. */
export type PromptOrchestratorSnippetsEntry = {
  real: string
  mtimeMs: number
  size: number
  /** Coppie [nome, testo]. Array e non Map: solo JSON, niente chiavi pericolose. */
  items: [string, string][]
  errors: string[]
}

/** Elenco dei file macro (risultato di $.fs.list) con una scadenza breve. */
export type PromptOrchestratorIndexEntry = {
  /** La cartella come si ricava dalle impostazioni (chiave della cache: cambia se cambia `macrosDir`). */
  dir: string
  /** Il suo percorso reale (link risolti), verificato dentro il progetto: e' da qui che si legge. */
  real: string
  at: number
  items: { name: string; file: string; size: number; mtimeMs: number }[]
  /** Il file snippets.txt, se la cartella ne ha uno regolare. */
  snippets: { file: string; size: number; mtimeMs: number } | null
  isCapped: boolean
}

export type PromptOrchestratorCache = {
  /** Percorso reale della radice del progetto, memorizzato per non rifare lo stat. */
  rootReal: { root: string; real: string } | null
  conventions: PromptOrchestratorConventionsEntry | null
  bodies: PromptOrchestratorBodyEntry[]
  snippets: PromptOrchestratorSnippetsEntry | null
  index: PromptOrchestratorIndexEntry | null
}

declare module 'claude-code' {
  interface PluginState {
    'prompt-orchestrator': {
      usage: PromptOrchestratorUsage
      sections: PromptOrchestratorSections | null
      /**
       * Dato DERIVATO e legato alla forma del codice: `Shaped` lo etichetta con un
       * tag (`atom(..., { shape })` in register.ts). Se una nuova versione del modulo
       * cambia la struttura della cache e cambia il tag, il valore vecchio (che
       * l'hot reload ha conservato) viene letto come assente invece di rompere il
       * codice nuovo. `usage` e `sections` non ne hanno bisogno: si ricostruiscono
       * dallo snapshot di $.store, che ha una sua versione (`v`).
       */
      cache: PromptOrchestratorShaped<PromptOrchestratorCache>
    }
  }
}
