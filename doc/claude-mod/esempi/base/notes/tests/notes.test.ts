import { expect, test } from 'claude-code/testing'

const PANE = { title: 'Notes', isFocused: true, bodyColumns: 40, placement: 'inline', scroll: { offset: 0, bodyRows: 10 }, view: {} } as const
const MOUNT = { plugin: 'notes', component: 'Pane', requestId: 'notes', props: PANE } as const

test('notes: add then delete, on every surface that takes input', async $ => {
  for (const surface of ['terminal', 'desktop', 'vscode'] as const) {
    const ui = await $.ui.mount({ ...MOUNT, surface })
    await ui.input({ key: 'new', text: 'milk' })
    expect(await ui.find({ type: 'Text', text: 'milk' })).toBeDefined()
    await ui.press({ key: 'del:0' })
    expect(await ui.find({ type: 'Text', text: 'milk' })).toBeUndefined()
    await ui.unmount()
  }
})

test('notes: mobile draws the list but no field', async $ => {
  const ui = await $.ui.mount({ ...MOUNT, surface: 'mobile' })
  expect(await ui.find({ type: 'Input' })).toBeUndefined()
  await ui.unmount()
})
