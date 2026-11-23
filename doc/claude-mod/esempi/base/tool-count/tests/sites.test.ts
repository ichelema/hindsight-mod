import { expect, test } from 'claude-code/testing'

test('sites: wrap a finished Bash row, replace a task notification, leave the spinner to the engine', async ($, on) => {
  on('ui.render', () => ({ type: 'engine', ref: 0 }))
  for (const surface of ['terminal', 'desktop'] as const) {
    const bash = await $.ui.mount({
      plugin: 'tool-count', surface, component: 'ToolUse', requestId: 'tu1',
      props: { tool_use_id: 'tu1', tool: 'Bash', input: { command: 'ls -la' }, isRunning: false, isErrored: false, isInterrupted: false },
    })
    expect(await bash.find({ type: 'Text', text: '6 chars of shell' })).toBeDefined()
    expect(JSON.stringify(await bash.drawn())).toContain('"type":"engine"')

    const note = await $.ui.mount({
      plugin: 'tool-count', surface, component: 'UserMessage', requestId: 'm1',
      props: { text: 'x', origin: { kind: 'task-notification' }, isExpanded: false, task: { id: 'a1', status: 'completed' } },
    })
    expect(await note.find({ type: 'Text', text: 'task a1: completed' })).toBeDefined()

    const full = await $.ui.mount({
      plugin: 'tool-count', surface, component: 'UserMessage', requestId: 'm2',
      props: { text: 'x', origin: { kind: 'task-notification' }, isExpanded: true },
    })
    expect(await full.drawn()).toEqual({ type: 'engine', ref: 0 })

    const spinner = await $.ui.mount({
      plugin: 'tool-count', surface, component: 'Spinner', requestId: 'agent1',
      props: { word: 'Baking', message: null, suffix: '…', mode: 'thinking' },
    })
    expect(((await spinner.drawn()) as { type: string }).type).toBe('engine')
  }
})
