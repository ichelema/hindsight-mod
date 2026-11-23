import { expect, test } from 'claude-code/testing'

// Ogni test avvia una sessione isolata; `on` simula cio' che sta "a valle" (il motore).
test('/scheletro mostra i contatori iniziali', async ($, on) => {
  on('session.start', () => ({ cwd: '/work' }))
  on('command.register', () => ({ value: undefined }) as never)
  await $.session.start({ surface: 'terminal', isInteractive: true, cwd: '/work' })
  const answer = await $.command.run({ command: 'scheletro', args: '' } as never)
  expect(answer.text).toBe('Bash: 0 chiamate, 0 negate (max 3)')
})

test('Bash e negato oltre maxBash (opzione sovrascritta)', { options: { maxBash: 1 } }, async ($, on) => {
  on('tool.call', () => ({ result: 'ok' }))
  expect(await $.tool.call({ tool: 'Bash', command: 'ls' })).toMatchObject({ result: 'ok' })
  expect(await $.tool.call({ tool: 'Bash', command: 'ls' })).toEqual({
    deny: 'scheletro-minimo: chiamata Bash negata',
  })
})

test('rm -rf / e sempre negato', async ($, on) => {
  on('tool.call', () => ({ result: 'ok' }))
  expect(await $.tool.call({ tool: 'Bash', command: 'rm -rf /' })).toEqual({
    deny: 'scheletro-minimo: chiamata Bash negata',
  })
})
