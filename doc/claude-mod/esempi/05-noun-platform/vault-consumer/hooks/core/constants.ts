// Costanti della cache. Nessun import: è il livello più basso del core puro.

/** Namespace del vault in cui vivono i risultati. Il nome è parte del contratto con eventuali policy. */
export const NAMESPACE = 'toolcache'

/** Forma del valore salvato in ogni voce (`CacheEntry.v`): una voce di altra versione vale come assente. */
export const ENTRY_VERSION = 1

/** Major del contratto `$.vault` che questa mod sa usare (`VaultInfo.apiVersion`). */
export const SUPPORTED_API_MAJOR = 1

/** Un input canonico più lungo di così non si mette in cache: la chiave sarebbe solo una scusa per un blob. */
export const MAX_CANONICAL_INPUT_BYTES = 2048

/** Errori consecutivi del vault dopo i quali la cache si spegne per il resto della sessione. */
export const FAILURE_LIMIT = 3

/** Spazio lasciato nel valore per la cornice della voce (strumento, input canonico, istante). */
export const ENTRY_FRAME_BYTES = MAX_CANONICAL_INPUT_BYTES + 512

/**
 * Chiavi che il motore aggiunge all'input di `tool.call` ma che non appartengono alla chiamata:
 * identificano QUESTA richiesta (id, subagente) e cambiano a ogni giro, quindi non vanno nella chiave.
 */
export const ENVELOPE_KEYS = ['tool', 'tool_use_id', 'agentId', 'requestMeta', 'consent'] as const

/** Strumenti che parlano con la rete: una scrittura locale non li rende stantii, scadono solo per TTL. */
export const NETWORK_TOOLS = ['WebFetch', 'WebSearch'] as const

/** Strumenti che non toccano né file né stato esterno: non invalidano nulla anche se non sono "di sola lettura". */
export const NEUTRAL_TOOLS = ['TodoWrite', 'AskUserQuestion', 'ExitPlanMode'] as const

/** Default delle opzioni (devono coincidere con `userConfig` in plugin.json). */
export const DEFAULTS = {
  mode: 'cache',
  ttlSeconds: 120,
  cacheTools: 'Grep,Glob,WebFetch',
  maxResultBytes: 32_768,
  annotate: true,
} as const
