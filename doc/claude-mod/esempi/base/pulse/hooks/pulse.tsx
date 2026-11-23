import { atom, read, update } from 'claude-code'
import type { Register } from 'claude-code'
const PANE = 'pulse'
const samples = atom({ plugin: 'pulse', key: 'samples' } as const, [])
const BLOCKS = '▁▂▃▄▅▆▇█'
// One row of cells, row-major [codePoint, foreground, background] u32 triplets, base64.
const cellsOf = (values: readonly number[]) => {
  const words = new Uint32Array(values.length * 3)
  values.forEach((v, i) => words.set([BLOCKS.codePointAt(v) ?? 0x2581, 0xff8800, 0x01000000], i * 3))
  return btoa(String.fromCharCode(...new Uint8Array(words.buffer)))
}
export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({ name: 'pulse', description: 'Open the pulse pane' })
    // Timers belong to session.start: they end with the module, and start again on reload.
    $.clock.every(500, () => update($, samples, s => [...s, Math.floor(Math.random() * 8)].slice(-40)))
    return next(e)
  })
  on('command.run', { command: 'pulse' }, async $ => {
    await $.ui.open({ id: PANE, title: 'Pulse' })
    return { text: 'Pulse pane opened.' }
  })
  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const list = await read($, samples) // subscribes: every update() redraws this pane
    const { Box, Text } = $.ui.resolve(e)
    if (list.length === 0) return <Text dimColor>Waiting for samples…</Text>
    if (e.surface !== 'terminal') {
      return <Text>{list.map(v => BLOCKS[v]).join('')}</Text> // desktop, vscode, mobile: plain text
    }
    const { Raster } = $.ui.resolve(e) // only the terminal's table has Raster
    return (
      <Box flexDirection="column">
        <Raster key="spark" columns={list.length} rows={1} cells={cellsOf(list)} />
        <Text dimColor>{list.length} samples</Text>
      </Box>
    )
  })
}
