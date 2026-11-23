// Contratto dello stato: dichiara la forma di ogni chiave di PluginState.
// Il file deve esportare solo tipi. Il nome della chiave deve coincidere con il campo "name" di plugin.json.
declare module 'claude-code' {
  interface PluginState {
    'scheletro-minimo': { bashCalls: number; denied: number }
  }
}
