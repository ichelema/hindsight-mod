import { atom, read, update } from 'claude-code'
import type { Register } from 'claude-code'
const calls = atom({ plugin: 'tool-count', key: 'calls' } as const, 0)
export const register: Register = on => {
  on('tool.call', async ($, e, next) => {
    await update($, calls, n => n + 1)
    return next(e)
  })
  // Rewrite: the engine keeps drawing its spinner, with one prop changed.
  on('ui.render', { component: 'Spinner' }, async ($, e, next) => {
    const n = await read($, calls)
    return n === 0 ? next(e) : next({ ...e, props: { ...e.props, suffix: ` · ${n} tool calls…` } })
  })
  // Wrap: the engine's Bash row stays; a dim line goes under it once it ended.
  on('ui.render', { component: 'ToolUse', props: { tool: 'Bash' } }, async ($, e, next) => {
    const row = await next(e)
    if (e.props.isRunning) return row
    const { Box, Text } = $.ui.resolve(e)
    const input = e.props.input as { command?: string }
    return (
      <Box flexDirection="column">
        {row}
        <Text dimColor>  ({(input.command ?? '').length} chars of shell)</Text>
      </Box>
    )
  })
  // Replace: a one-line row for task notifications, the full row under ctrl+o.
  on('ui.render', { component: 'UserMessage', props: { origin: { kind: 'task-notification' } } }, async ($, e, next) => {
    if (e.props.isExpanded) return next(e)
    const { Text } = $.ui.resolve(e)
    return <Text dimColor>task {e.props.task?.id ?? '?'}: {e.props.task?.status ?? 'done'}</Text>
  })
}
