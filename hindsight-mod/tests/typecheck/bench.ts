// Typecheck dei moduli del benchmark (spec/benchmark/spec.md §1): tsc li controlla in mise run test-mod da qui, perché
// il tsconfig della mod include tests ma non src; nessuno lo esegue.
export { parseArgs } from '../../src/core/bench/args'
export { readJev2 } from '../../src/core/bench/dataset'
export { readGold } from '../../src/core/bench/filtro'
export { markdownFiltro, riepilogoFiltro } from '../../src/core/bench/filtro-report'
export { gateRow } from '../../src/core/bench/gate'
export { misura } from '../../src/core/bench/metrics'
export { readGoldRecall, recallRow } from '../../src/core/bench/recall'
export { markdownRecall, riepilogoRecall } from '../../src/core/bench/recall-report'
export { markdown, riepilogo } from '../../src/core/bench/report'
export { main } from '../../src/core/bench/run'
