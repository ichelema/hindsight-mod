// Typecheck dei moduli del benchmark (spec/benchmark/spec.md §1): tsc li controlla in mise run test-mod da qui, perché
// il tsconfig della mod include tests ma non src; nessuno lo esegue.
export { parseArgs } from '../../src/core/bench/args'
export { readJev2 } from '../../src/core/bench/dataset'
export { gateRow } from '../../src/core/bench/gate'
export { misura } from '../../src/core/bench/metrics'
export { markdown, riepilogo } from '../../src/core/bench/report'
export { main } from '../../src/core/bench/run'
