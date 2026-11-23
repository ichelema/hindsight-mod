import { atom, read, update } from 'claude-code'
import type { Register } from 'claude-code'
import type { Turn } from '../types'
const last = atom({ plugin: 'turn-band', key: 'last' } as const, null)
const isHidden = atom({ plugin: 'turn-band', key: 'isHidden' } as const, false)
export const register: Register = on => {
  let startedAt = 0
  let tools = 0
  on('prompt.submit', async ($, e, next) => {
    startedAt = await $.clock.now()
    tools = 0
    return next(e)
  })
  on('tool.call', ($, e, next) => ((tools += 1), next(e)))
  on('turn.complete', async ($, e, next) => {
    const seconds = Math.round(((await $.clock.now()) - startedAt) / 1000)
    const turn: Turn = { seconds, tools }
    await update($, last, () => turn)
    return next(e)
  })
  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const below = await next(e) // what the plugins after this one (or the engine) draw
    const turn = await read($, last)
    if (e.props.hasSurvey || turn === null || (await read($, isHidden))) return below
    const { Box, Text, Button } = $.ui.resolve(e)
    return (
      <Box flexDirection="column">
        {below}
        <Box columnGap={1} width={e.props.bodyColumns}>
          <Text dimColor wrap="truncate-end">
            Last turn: {turn.seconds}s, {turn.tools} tool calls
          </Text>
          <Button key="hide" label="Hide" plain hotkey="h" onPress={() => update($, isHidden, () => true)} />
        </Box>
      </Box>
    )
  })
}
