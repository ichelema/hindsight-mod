// La banda sopra il prompt: una riga di riepilogo.
//
// Regole di una banda (AbovePrompt):
//  - la risposta di un hook SOSTITUISCE quella dei plugin che stanno dopo: per
//    non cancellarli si mette `await next(e)` tra i figli di un Box (`below`);
//  - se c'è un sondaggio (`hasSurvey`) la banda si fa da parte e restituisce
//    solo `below`: il sondaggio è una domanda alla persona, ha la precedenza;
//  - si dimensiona su `bodyColumns` (non su `viewport.columns`) e occupa UNA riga:
//    un albero più largo verrebbe ritagliato dal motore a metà parola.

import type { RenderChildren, RenderElement } from 'claude-code'
import { resample, sparkline } from '../core/chart'
import { fitSegments, kpiSegments } from './rows'
import { T } from './text'
import type { BandModel, BaseKit } from './types'

const MAX_SPARK = 12
const MIN_SPARK = 4

export type BandBudget = { label: string; sparkCells: number; kpiWidth: number }

/**
 * Come si divide la larghezza. Colonne fisse: pallino + spazio (2), spazio e
 * bottone (1 + "f: " + etichetta). Il resto va, nell'ordine, alla sparkline
 * (da 4 a 12 caselle) e ai KPI; se non basta si perde prima la sparkline.
 */
export function bandBudget(width: number): BandBudget {
  const label = width >= 60 ? T.title : 'fd'
  const rest = width - 2 - (1 + 3 + label.length)
  const sparkCells = rest >= 24 ? MAX_SPARK : rest >= 12 ? Math.max(MIN_SPARK, Math.floor(rest / 3)) : 0
  const kpiWidth = Math.max(0, rest - sparkCells - (sparkCells > 0 ? 1 : 0))
  return { label, sparkCells, kpiWidth }
}

export function bandView(kit: BaseKit, m: BandModel, below: RenderChildren): RenderElement {
  const { Box, Text, Button } = kit
  const budget = bandBudget(m.width)
  const segments = fitSegments(kpiSegments(m.stats, m.live), budget.kpiWidth, 1)
  const isBusy = m.isWorking || m.live.length > 0
  return (
    <Box flexDirection="column">
      {below}
      <Box columnGap={1} width={m.width}>
        <Text color={isBusy ? 'suggestion' : 'inactive'}>{isBusy ? '●' : '○'}</Text>
        {budget.sparkCells > 0 ? (
          <Text color={m.stats.errors > 0 ? 'warning' : 'success'}>{sparkline(resample(m.stats.buckets, budget.sparkCells))}</Text>
        ) : null}
        {budget.kpiWidth > 0
          ? segments.map(one => (
              <Text bold={one.bold} dimColor={one.dim} color={one.color}>
                {one.text}
              </Text>
            ))
          : null}
        <Button key="band:toggle" plain hotkey="f" label={budget.label} onPress={() => m.actions.toggle()} />
      </Box>
    </Box>
  )
}
