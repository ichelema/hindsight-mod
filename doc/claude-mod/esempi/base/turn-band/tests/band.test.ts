import { expect, mock, test } from 'claude-code/testing'

const BAND = { hasSurvey: false, isWorking: false, maxRows: 8, bodyColumns: 80, scroll: { offset: 0, bodyRows: 8 }, view: {} } as const

test('band: stays out of the way until a turn has completed, then wraps the rest', async ($, on) => {
  mock.clock(on)
  on('ui.render', () => ({ type: 'engine', ref: 0 }))
  on('turn.complete', () => ({ text: '' }))
  const quiet = await $.ui.mount({ plugin: 'turn-band', surface: 'terminal', component: 'AbovePrompt', props: BAND })
  expect(await quiet.drawn()).toEqual({ type: 'engine', ref: 0 })
  await $.turn.complete({ turnId: 't1', reason: 'answer', answer: 'done' } as never)
  const shown = await $.ui.mount({ plugin: 'turn-band', surface: 'terminal', component: 'AbovePrompt', props: BAND })
  expect(await shown.find({ type: 'Text', text: /Last turn/ })).toBeDefined()
  expect(JSON.stringify(await shown.drawn())).toContain('"type":"engine"')
  await shown.press({ key: 'hide' })
  expect(await shown.find({ type: 'Text', text: /Last turn/ })).toBeUndefined()
})
