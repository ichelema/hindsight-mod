// Il pannello, una vista per superficie.
//
// Ogni superficie ha una tabella di elementi diversa (Elements): Raster solo
// sul terminale, Svg solo sulle superfici remote, Input e Select non su
// mobile. Le quattro funzioni qui sotto sono quindi quattro composizioni delle
// stesse parti (parts.tsx), ognuna con il grafico e i filtri che la sua
// superficie sa disegnare. L'adattatore sceglie quale chiamare con
// `switch (e.surface)`: il compilatore verifica che i costruttori passati
// siano quelli giusti, perché `$.ui.resolve(e)` è tipizzato dal valore di `e.surface`.

import type { RenderElement } from 'claude-code'
import {
  cycleFilters,
  detailBlock,
  headerBlock,
  rasterBlock,
  richFilters,
  sparkBlock,
  svgBlock,
  tableBlock,
  toolbarBlock,
  toolsBlock,
} from './parts'
import type { DesktopKit, MobileKit, PaneModel, TerminalKit, VscodeKit } from './types'

/** Terminale: grafico Raster (ottavi di cella), classifica, filtri con Select e Input. */
export function terminalView(kit: TerminalKit, m: PaneModel): RenderElement {
  const { Box } = kit
  return (
    <Box flexDirection="column">
      {headerBlock(kit, m)}
      {rasterBlock(kit, m)}
      {toolsBlock(kit, m)}
      {richFilters(kit, m)}
      {toolbarBlock(kit, m)}
      <Box flexDirection="column" marginTop={m.layout.compact ? 0 : 1}>
        {tableBlock(kit, m)}
      </Box>
      {detailBlock(kit, m)}
    </Box>
  )
}

/** Desktop: grafico Svg vettoriale, stessa struttura del terminale. */
export function desktopView(kit: DesktopKit, m: PaneModel): RenderElement {
  const { Box } = kit
  return (
    <Box flexDirection="column">
      {headerBlock(kit, m)}
      {svgBlock(kit, m)}
      {toolsBlock(kit, m)}
      {richFilters(kit, m)}
      {toolbarBlock(kit, m)}
      <Box flexDirection="column" marginTop={m.layout.compact ? 0 : 1}>
        {tableBlock(kit, m)}
      </Box>
      {detailBlock(kit, m)}
    </Box>
  )
}

/** VS Code: solo testo per il grafico (sparkline), ma con Select e Input. */
export function vscodeView(kit: VscodeKit, m: PaneModel): RenderElement {
  const { Box } = kit
  return (
    <Box flexDirection="column">
      {headerBlock(kit, m)}
      {sparkBlock(kit, m)}
      {toolsBlock(kit, m)}
      {richFilters(kit, m)}
      {toolbarBlock(kit, m)}
      <Box flexDirection="column" marginTop={m.layout.compact ? 0 : 1}>
        {tableBlock(kit, m)}
      </Box>
      {detailBlock(kit, m)}
    </Box>
  )
}

/** Mobile: solo testo e niente campi: i filtri sono bottoni che fanno girare le opzioni. */
export function mobileView(kit: MobileKit, m: PaneModel): RenderElement {
  const { Box } = kit
  return (
    <Box flexDirection="column">
      {headerBlock(kit, m)}
      {sparkBlock(kit, m)}
      {cycleFilters(kit, m)}
      {toolbarBlock(kit, m)}
      <Box flexDirection="column" marginTop={m.layout.compact ? 0 : 1}>
        {tableBlock(kit, m)}
      </Box>
      {detailBlock(kit, m)}
    </Box>
  )
}
