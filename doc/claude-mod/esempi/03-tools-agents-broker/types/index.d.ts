// Contratto dello stato di sessione (`$.state`) del broker.
// Dichiarato qui, richiamato da plugin.json ("types") e importato come tipo da hooks/.
// Regola: in `$.state` vive solo cio che serve alla sessione corrente e deve
// sopravvivere a un hot reload (contatori di turno, job dei subagent, permessi
// concessi). Cio che deve durare oltre la sessione sta in `$.store`.

/** Contatori del turno corrente: azzerati da turn.start/turn.complete del thread principale. */
export type BrokerTurn = { id: string; calls: number; writes: number }

/** Consumo di chiamate al modello della sessione (budget e diagnosi). */
export type BrokerUsage = {
  modelCalls: number
  modelFailures: number
  inputTokens: number
  outputTokens: number
}

/** Permessi che la persona ha concesso "per questa sessione". Mai per le cancellazioni. */
export type BrokerGrants = { writes: boolean }

/** Esito dell'ultima registrazione di tool, agent e comando (idempotente, ripetibile). */
export type BrokerRegistry = {
  /** Nomi brevi dei tool registrati con successo. */
  tools: string[]
  /** Nomi brevi dei tool la cui registrazione e stata rifiutata (si riprova al turno dopo). */
  failed: string[]
  agent: string | null
  command: boolean
  /** Una persona e al prompt? Senza (claude -p) niente conferme e niente etichette automatiche. */
  interactive: boolean
  /** Quando e stata fatta l'ultima registrazione (ms dall'epoca); 0 = mai. */
  at: number
}

/** Un subagent reviewer avviato (o prenotato) dal broker. */
export type BrokerJob = {
  token: string
  agentId: string | null
  status: 'starting' | 'running' | 'done' | 'failed'
  description: string
  startedAt: number
  endedAt: number | null
  summary: string | null
}

/** Quante voci di audit ha scritto questa sessione (serve a scaglionare la potatura). */
export type BrokerAuditCounter = { written: number }

declare module 'claude-code' {
  interface PluginState {
    'tools-agents-broker': {
      turn: BrokerTurn
      usage: BrokerUsage
      grants: BrokerGrants
      registry: BrokerRegistry
      jobs: BrokerJob[]
      audit: BrokerAuditCounter
    }
  }
}
