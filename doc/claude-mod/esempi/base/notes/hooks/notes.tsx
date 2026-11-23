import { atom, read, update } from 'claude-code'
import type { Register } from 'claude-code'
const PANE = 'notes'
const items = atom({ plugin: 'notes', key: 'items' } as const, [])
export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({ name: 'notes', description: 'Open the notes pane' })
    return next(e)
  })
  on('command.run', { command: 'notes' }, async $ => {
    const { isPlaced } = await $.ui.open({ id: PANE, title: 'Notes', focus: true, closeOnEscape: true })
    return { text: isPlaced ? 'Notes pane opened.' : 'Notes pane waits for a wider terminal.' }
  })
  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const list = await read($, items)
    const width = e.props.bodyColumns
    if (e.surface === 'mobile') {
      const { Box, Text } = $.ui.resolve(e) // mobile: no Input, no Select
      return <Box flexDirection="column" width={width}>{list.map(note => <Text>{note}</Text>)}</Box>
    }
    const { Box, Text, Button, Input } = $.ui.resolve(e)
    return (
      <Box flexDirection="column" width={width}>
        <Input
          key="new"
          label="Note"
          placeholder="Type, then Enter"
          submitLabel="add"
          value=""
          autoFocus
          onSubmit={text => update($, items, all => (text.trim() ? [...all, text.trim()] : all))}
        />
        {list.map((note, i) => (
          <Box columnGap={1}>
            <Button key={`del:${i}`} label="x" plain onPress={() => update($, items, all => all.filter((_, j) => j !== i))} />
            <Text wrap="truncate-end">{note}</Text>
          </Box>
        ))}
      </Box>
    )
  })
}
