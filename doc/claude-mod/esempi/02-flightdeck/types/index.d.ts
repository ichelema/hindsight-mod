// Contratto dello stato di flightdeck (campo "types" di plugin.json).
//
// Regole del file: solo dichiarazioni di tipo, nessun import, nessun `export {}`.
// `claude plugin validate` confronta le chiavi di $.state usate dal modulo con
// questa interfaccia: una chiave non dichiarata, o scritta con un tipo diverso,
// è un errore a validazione e non a runtime.
//
// Tutto ciò che sta in $.state è JSON puro (niente Date, Map, undefined) e
// sopravvive al ricaricamento a caldo del plugin, ma NON a /clear, /resume e
// /branch: per quello le preferenze vivono anche in $.store (vedi register.tsx).

export type FlightKind = 'tool' | 'turn' | 'agent' | 'step'
export type FlightOutcome = 'ok' | 'error' | 'denied' | 'aborted'

/** Una voce della timeline: un evento concluso, con durata ed esito. */
export type FlightEntry = {
  /** Progressivo monotono assegnato dal buffer (mai riusato dentro la sessione). */
  id: number
  /** Inizio, millisecondi dall'epoca (da $.clock.now, mai da Date.now). */
  at: number
  kind: FlightKind
  /** Nome dello strumento, del tipo di agente o del modello. */
  name: string
  /** Durata in millisecondi; 0 quando non è misurabile. */
  ms: number
  outcome: FlightOutcome
  /** Dettaglio breve, già ridotto secondo l'opzione `detail`. */
  note: string
  /** Identificatore dell'agente che l'ha prodotta; '' per il ciclo principale. */
  agent: string
}

/** Contatori dall'inizio della sessione: non escono dal buffer insieme alle voci. */
export type FlightTotals = {
  tools: number
  toolErrors: number
  toolDenied: number
  turns: number
  agents: number
  steps: number
}

/** Il buffer ad anello: voci più vecchie in testa, la più recente in coda. */
export type FlightRing = {
  /** Ultimo id assegnato. L'id nasce dentro lo stesso write che inserisce la voce. */
  seq: number
  /** Quante voci sono uscite dall'anello per far posto alle nuove. */
  dropped: number
  totals: FlightTotals
  items: FlightEntry[]
}

/** Una chiamata o un turno iniziato e non ancora concluso. */
export type FlightLive = {
  /** tool_use_id o turnId: la chiave con cui la fine rimuove la riga. */
  key: string
  kind: FlightKind
  name: string
  at: number
  agent: string
}

/** Filtri, selezione e preferenze del pannello. Anche copiato in $.store. */
export type FlightView = {
  kind: 'all' | FlightKind
  outcome: 'all' | FlightOutcome
  /** Sottostringa cercata nel nome (senza distinzione tra maiuscole). */
  text: string
  /** Finestra in minuti; 0 = tutto il buffer. */
  windowMin: number
  /** Voce aperta nel dettaglio. */
  selectedId: number | null
  /** Se non null, l'elenco si ferma a questo id (pausa): le righe non scorrono. */
  freezeId: number | null
}

export type FlightMeta = {
  /** "Adesso" come lo ha scritto l'ultimo tick: il disegno non chiama mai il clock. */
  now: number
  /** Primo session.start della sessione (scritto una volta sola, con ifVersion). */
  startedAt: number
  /** Quante volte il timer ha pubblicato un tick (utile in test e diagnosi). */
  beats: number
  /** Istante della prima pressione di "svuota"; 0 = non armato. La seconda, entro 5 s, conferma. */
  armedClearAt: number
}

declare module 'claude-code' {
  interface PluginState {
    flightdeck: {
      ring: FlightRing
      live: FlightLive[]
      view: FlightView
      meta: FlightMeta
    }
  }
}
