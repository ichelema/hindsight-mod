import { expect, mock, test } from 'claude-code/testing'

const PANE = { title: 'Pulse', isFocused: false, bodyColumns: 40, placement: 'inline', scroll: { offset: 0, bodyRows: 6 }, view: {} } as const
const MOUNT = { plugin: 'pulse', component: 'Pane', requestId: 'pulse', props: PANE } as const

test('pulse: the timer feeds the pane, a Raster on the terminal and text elsewhere', async ($, on) => {
  const clock = mock.clock(on)
  on('session.start', () => ({ cwd: '/' }))
  on('command.register', () => ({ value: undefined }) as never)
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true } as never)
  const terminal = await $.ui.mount({ ...MOUNT, surface: 'terminal' })
  expect(await terminal.find({ type: 'Text', text: /Waiting/ })).toBeDefined()
  await clock.advance(1500)
  expect(await terminal.find({ type: 'Raster' })).toBeDefined()
  expect(await terminal.find({ type: 'Text', text: '3 samples' })).toBeDefined()
  const desktop = await $.ui.mount({ ...MOUNT, surface: 'desktop' })
  expect(await desktop.find({ type: 'Raster' })).toBeUndefined()
  await terminal.unmount()
  await desktop.unmount()
})
