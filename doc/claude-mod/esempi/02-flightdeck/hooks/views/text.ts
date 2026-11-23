// Tutte le stringhe visibili in un solo posto: tradurre il cruscotto significa
// cambiare questo file e nient'altro. Il resto del codice usa solo identificatori.

export const T = {
  title: 'flightdeck',
  calls: 'chiamate',
  errors: 'errori',
  denied: 'negate',
  running: 'in corso',
  perMinute: '/min',
  paused: 'IN PAUSA',
  empty: 'Nessuna attività registrata finora. Le chiamate agli strumenti compariranno qui.',
  noMatch: 'Nessuna voce corrisponde ai filtri.',
  timeline: 'timeline',
  tools: 'strumenti',
  detail: 'dettaglio',
  evicted: 'La voce selezionata è uscita dal buffer.',
  filterKind: 'tipo',
  filterOutcome: 'esito',
  filterText: 'cerca',
  filterTextHint: 'nome o dettaglio',
  apply: 'applica',
  pause: 'pausa',
  resume: 'riprendi',
  window: 'finestra',
  export: 'esporta',
  clear: 'svuota',
  clearConfirm: 'svuota: premi ancora',
  close: 'chiudi',
  open: 'apri',
  deselect: 'chiudi dettaglio',
  allKinds: 'tutti i tipi',
  allOutcomes: 'tutti gli esiti',
  dropped: 'scartate',
} as const

export const KIND_LABEL: Record<string, string> = {
  all: T.allKinds,
  tool: 'strumenti',
  turn: 'turni',
  agent: 'agenti',
  step: 'passi',
}

export const OUTCOME_LABEL: Record<string, string> = {
  all: T.allOutcomes,
  ok: 'ok',
  error: 'errore',
  denied: 'negata',
  aborted: 'interrotta',
}

/** Messaggi di comandi e avvisi (toast): anche questi in un posto solo. */
export const MSG = {
  commandDescription: 'Cruscotto della sessione: timeline, p50/p95, errori, throughput',
  commandHint: '[open|close|export [file]|window <min>|clear|status]',
  paneTitle: 'flightdeck',
  opened: 'Pannello flightdeck aperto.',
  closed: 'Pannello flightdeck chiuso.',
  waiting: (reason: string) => `Pannello flightdeck in attesa (${reason}). Allarga il terminale o riapri con /flightdeck.`,
  cleared: 'flightdeck: buffer e contatori azzerati.',
  armed: 'flightdeck: premi ancora "svuota" entro 5 secondi per confermare.',
  exported: (path: string, entries: number) => `flightdeck: snapshot di ${entries} voci scritto in ${path}`,
  notOurs: (path: string) => `${path} esiste già e non è uno snapshot di flightdeck: non lo sovrascrivo`,
  notAFile: (path: string) => `${path} esiste e non è un file`,
  exportFailed: (reason: string) => `flightdeck: esportazione non riuscita: ${reason}`,
  windowSet: (label: string) => `flightdeck: finestra impostata a ${label}.`,
  unknown: (reason: string) => `flightdeck: ${reason}.`,
  internal: 'flightdeck: comando non riuscito (dettagli nel log di debug).',
} as const
