// Parti del pannello comuni a tutte le superfici.
//
// Sono funzioni che ricevono i costruttori (`kit`) e il modello, e restituiscono
// un elemento. Le superfici le compongono (pane.tsx). `h` e `Fragment` sono
// globali del motore: il JSX non importa nulla e non ha pragma.
//
// Regole di disegno che qui si rispettano:
//  - ogni elemento interattivo ha una `key` unica nell'albero;
//  - un Button contiene solo stringhe e Text (qualunque altro elemento lo
//    farebbe scartare: l'intero hook verrebbe saltato);
//  - nessuna scrittura di stato: tutto ciò che cambia passa da `m.actions`,
//    chiusure che girano solo quando la persona preme.

import type { RenderElement } from 'claude-code'
import { clip, formatAge, formatMs, isoOf, windowLabel } from '../core/format'
import { barsRaster, barsSvg, resample, sparkline } from '../core/chart'
import { KINDS, OUTCOMES } from '../core/model'
import { fitSegments, kpiSegments, outcomeColor, outcomeTag, rowText, scopeLabel, textBar } from './rows'
import { KIND_LABEL, OUTCOME_LABEL, T } from './text'
import type { BaseKit, DesktopKit, PaneModel, RichKit, TerminalKit } from './types'

/** Due righe: titolo con ambito e pausa, poi i KPI che stanno in larghezza. */
export function headerBlock(kit: BaseKit, m: PaneModel): RenderElement {
  const { Box, Text } = kit
  const segments = fitSegments(kpiSegments(m.stats, m.live), m.layout.width)
  const kind = m.view.kind === 'all' ? KIND_LABEL.tool ?? 'tool' : KIND_LABEL[m.view.kind] ?? m.view.kind
  return (
    <Box flexDirection="column">
      <Box columnGap={2}>
        <Text bold>{T.title}</Text>
        <Text dimColor>{scopeLabel(kind, m.view.windowMin)}</Text>
        {m.isFrozen ? <Text color="warning">{T.paused}</Text> : null}
      </Box>
      <Box columnGap={2}>
        {segments.map(one => (
          <Text bold={one.bold} dimColor={one.dim} color={one.color}>
            {one.text}
          </Text>
        ))}
      </Box>
    </Box>
  )
}

/** Il grafico in puro testo: la versione che funziona ovunque e il ripiego degli altri. */
export function sparkBlock(kit: BaseKit, m: PaneModel): RenderElement {
  const { Box, Text } = kit
  const room = Math.max(8, m.layout.width - 14)
  const line = sparkline(resample(m.stats.buckets, room))
  return (
    <Box columnGap={1}>
      <Text color={m.stats.errors > 0 ? 'warning' : 'success'}>{line}</Text>
      <Text dimColor>{windowLabel(m.view.windowMin)}</Text>
    </Box>
  )
}

/** Terminale: Raster a barre con ottavi di cella; se manca (o non entra) torna al testo. */
export function rasterBlock(kit: TerminalKit, m: PaneModel): RenderElement {
  const { Box, Text, Raster } = kit
  if (m.layout.chartRows === 0 || typeof Raster !== 'function') return sparkBlock(kit, m)
  const caption = `max ${Math.max(0, ...m.stats.buckets.map(one => one.total))}/${formatMs(m.stats.bucketMs)}`
  const barWidth = m.layout.barWidth
  const room = Math.max(1, Math.floor((m.layout.width - [...caption].length - 2) / barWidth))
  const chart = barsRaster(resample(m.stats.buckets, room), m.layout.chartRows, barWidth)
  return (
    <Box columnGap={1}>
      <Raster key="chart" columns={chart.columns} rows={chart.rows} cells={chart.cells} />
      <Text dimColor>{caption}</Text>
    </Box>
  )
}

/** Desktop: Svg con testo alternativo; se manca torna al testo. */
export function svgBlock(kit: DesktopKit, m: PaneModel): RenderElement {
  const { Box, Text, Svg } = kit
  if (m.layout.compact || typeof Svg !== 'function') return sparkBlock(kit, m)
  const pixels = Math.min(520, m.layout.width * 7)
  const chart = barsSvg(m.stats.buckets, pixels, 56, `finestra ${windowLabel(m.view.windowMin)}`)
  return (
    <Box columnGap={1}>
      <Svg key="chart" source={chart.source} alt={chart.alt} width={chart.width} height={chart.height} />
      <Text dimColor>{windowLabel(m.view.windowMin)}</Text>
    </Box>
  )
}

/** Classifica degli strumenti: nome, barra proporzionale, conteggio, p95, errori. */
export function toolsBlock(kit: BaseKit, m: PaneModel): RenderElement | null {
  const { Box, Text } = kit
  const top = m.stats.perName.slice(0, m.layout.toolLines)
  if (top.length === 0) return null
  const peak = Math.max(1, ...top.map(one => one.count))
  const cells = m.layout.width >= 80 ? 12 : 8
  return (
    <Box flexDirection="column">
      <Text dimColor>{T.tools}</Text>
      {top.map(one => (
        <Box columnGap={1}>
          <Text>{clip(one.name, m.layout.nameCols).padEnd(m.layout.nameCols)}</Text>
          <Text color="success">{textBar(one.count / peak, cells)}</Text>
          <Text>{String(one.count).padStart(4)}</Text>
          <Text dimColor>p95 {formatMs(one.p95)}</Text>
          {one.errors > 0 ? <Text color="error">{one.errors} err</Text> : null}
        </Box>
      ))}
    </Box>
  )
}

const KIND_OPTIONS = ['all', ...KINDS].map(value => ({ value, label: KIND_LABEL[value] ?? value }))
const OUTCOME_OPTIONS = ['all', ...OUTCOMES].map(value => ({ value, label: OUTCOME_LABEL[value] ?? value }))

/** Filtri con Select e Input (terminale, desktop, vscode). L'Input applica con Invio: niente scritture a ogni tasto. */
export function richFilters(kit: RichKit, m: PaneModel): RenderElement {
  const { Box, Select, Input } = kit
  return (
    <Box columnGap={2} flexWrap="wrap">
      <Select key="filter:kind" label={T.filterKind} options={KIND_OPTIONS} value={m.view.kind} onSelect={value => m.actions.setKind(value)} />
      <Select
        key="filter:outcome"
        label={T.filterOutcome}
        options={OUTCOME_OPTIONS}
        value={m.view.outcome}
        onSelect={value => m.actions.setOutcome(value)}
      />
      <Input
        key="filter:text"
        label={T.filterText}
        placeholder={T.filterTextHint}
        value={m.view.text}
        submitLabel={T.apply}
        onSubmit={value => m.actions.setText(value)}
      />
    </Box>
  )
}

/** Mobile: niente Input né Select, quindi due bottoni che fanno girare le opzioni. */
export function cycleFilters(kit: BaseKit, m: PaneModel): RenderElement {
  const { Box, Button } = kit
  return (
    <Box columnGap={2} flexWrap="wrap">
      <Button key="filter:kind" plain hotkey="k" label={`${T.filterKind}: ${KIND_LABEL[m.view.kind] ?? m.view.kind}`} onPress={() => m.actions.cycleKind()} />
      <Button
        key="filter:outcome"
        plain
        hotkey="o"
        label={`${T.filterOutcome}: ${OUTCOME_LABEL[m.view.outcome] ?? m.view.outcome}`}
        onPress={() => m.actions.cycleOutcome()}
      />
    </Box>
  )
}

/** Barra dei comandi. Tasti singoli: valgono mentre il pannello ha il focus (mai le cifre, che il prompt vuoto intercetterebbe). */
export function toolbarBlock(kit: BaseKit, m: PaneModel): RenderElement {
  const { Box, Button } = kit
  return (
    <Box columnGap={2} flexWrap="wrap">
      <Button key="act:freeze" plain hotkey="p" label={m.isFrozen ? T.resume : T.pause} onPress={() => m.actions.toggleFreeze()} />
      <Button key="act:window" plain hotkey="w" label={`${T.window} ${windowLabel(m.view.windowMin)}`} onPress={() => m.actions.cycleWindow()} />
      <Button key="act:export" plain hotkey="e" label={T.export} onPress={() => m.actions.exportSnapshot()} />
      <Button key="act:clear" plain hotkey="c" label={m.isClearArmed ? T.clearConfirm : T.clear} onPress={() => m.actions.clear()} />
      <Button key="act:close" plain hotkey="q" label={T.close} onPress={() => m.actions.close()} />
    </Box>
  )
}

/** La tabella: cresce solo in coda, quindi una riga già disegnata non cambia posto. */
export function tableBlock(kit: BaseKit, m: PaneModel): RenderElement {
  const { Box, Text, Button } = kit
  if (m.buffered === 0) return <Text dimColor>{T.empty}</Text>
  if (m.rows.length === 0) return <Text dimColor>{T.noMatch}</Text>
  const hidden = m.matching - m.rows.length
  return (
    <Box flexDirection="column">
      <Text dimColor>
        {T.timeline} {m.matching}
        {hidden > 0 ? ` (+${hidden})` : ''}
        {m.dropped > 0 ? ` · ${T.dropped} ${m.dropped}` : ''}
      </Text>
      {m.rows.map(one => {
        const row = rowText(one, m.now, m.layout)
        const isSelected = one.id === m.view.selectedId
        return (
          <Button key={`row:${one.id}`} plain onPress={() => m.actions.select(one.id)}>
            <Text bold={isSelected}>{isSelected ? '▸' : ' '}</Text>
            <Text dimColor>{row.age}</Text>
            <Text color={outcomeColor(one.outcome)}> {row.tag} </Text>
            <Text bold={isSelected}>{row.name}</Text>
            <Text dimColor>{row.ms}</Text>
            <Text dimColor> {row.note}</Text>
          </Button>
        )
      })}
    </Box>
  )
}

/** Dettaglio della voce selezionata. Se è uscita dal buffer lo dice, senza scrivere stato dal disegno. */
export function detailBlock(kit: BaseKit, m: PaneModel): RenderElement | null {
  const { Box, Text, Button } = kit
  if (m.view.selectedId === null) return null
  const one = m.selected
  const width = Math.max(10, m.layout.width - 2)
  if (one === undefined) {
    return (
      <Box columnGap={2}>
        <Text color="warning">{T.evicted}</Text>
        <Button key="detail:close" plain hotkey="x" label={T.deselect} onPress={() => m.actions.select(null)} />
      </Box>
    )
  }
  return (
    <Box flexDirection="column">
      <Box columnGap={2}>
        <Text bold>{`#${one.id} ${clip(one.name, width - 20)}`}</Text>
        <Text color={outcomeColor(one.outcome)}>{outcomeTag(one.outcome)}</Text>
        <Button key="detail:close" plain hotkey="x" label={T.deselect} onPress={() => m.actions.select(null)} />
      </Box>
      <Text dimColor>{clip(`${one.kind} · ${formatMs(one.ms)} · ${formatAge(one.at, m.now)} · ${isoOf(one.at)}`, width)}</Text>
      {one.agent !== '' ? <Text dimColor>{clip(`agente ${one.agent}`, width)}</Text> : null}
      {one.note !== '' ? <Text>{clip(one.note, width)}</Text> : null}
    </Box>
  )
}
