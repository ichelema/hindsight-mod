// Pura: memoria di progetto sopra uno Storage in memoria (nessun motore).

import { expect, test } from 'claude-code/testing'
import { LIMITS, worstCaseBytes } from '../hooks/core/config'
import { ensureSchema, listNotes, loadNotes, noteId, normalizeForId, pickEvictions, saveNote, searchNotes, setTopic, touchNote, SCHEMA_VERSION } from '../hooks/core/notes'
import type { Note } from '../hooks/core/notes'
import { KEY } from '../hooks/core/storage'
import { memoryStorage } from './helpers'

const NOW = 1_760_000_000_000
const save = (storage: ReturnType<typeof memoryStorage>, text: string, extra: Partial<{ kind: Note['kind']; tags: string[]; pinned: boolean }> = {}, at = NOW, maxNotes = 200) =>
  saveNote(storage, { text, kind: extra.kind ?? 'note', tags: extra.tags ?? [], pinned: extra.pinned ?? false }, { now: at, maxNotes, by: 'model' })

test('saving the same text twice is one note: same id, refreshed, no duplicate key', async () => {
  const storage = memoryStorage()
  const first = await save(storage, 'Use pnpm, not npm.')
  const again = await save(storage, '  use   PNPM, not npm. ', { tags: ['tooling'] }, NOW + 5000)
  if (first.kind !== 'created' || again.kind !== 'refreshed') throw new Error(`unexpected ${first.kind}/${again.kind}`)
  expect(again.note.id).toBe(first.note.id)
  expect(again.note.id).toBe(noteId(normalizeForId('Use pnpm, not npm.')))
  expect(again.note.tags).toEqual(['tooling'])
  expect(again.note.updatedAt).toBe(NOW + 5000)
  expect(again.note.createdAt).toBe(NOW)
  expect((await storage.keys()).filter(key => key.startsWith('n:'))).toHaveLength(1)
})

test('refresh keeps the pin, merges tags up to six and upgrades the kind only when one is given', async () => {
  const storage = memoryStorage()
  await save(storage, 'Releases go out on Tuesday', { kind: 'convention', tags: ['a', 'b', 'c', 'd'], pinned: true })
  const again = await save(storage, 'Releases go out on Tuesday', { kind: 'note', tags: ['d', 'e', 'f', 'g'] }, NOW + 1)
  if (again.kind !== 'refreshed') throw new Error('should refresh')
  expect(again.note.kind).toBe('convention')
  expect(again.note.pinned).toBe(true)
  expect(again.note.tags).toEqual(['a', 'b', 'c', 'd', 'e', 'f'])
})

test('over the cap the least-used unpinned notes go first, pinned ones never, and the cap holds', async () => {
  const storage = memoryStorage()
  for (let i = 0; i < 5; i += 1) await save(storage, `note number ${i} about topic${i}`, { pinned: i === 0 }, NOW + i, 5)
  // la nota 1 e la piu vecchia non fissata, ma la nota 2 non e mai stata usata e la 1 si: esce la 2
  const { notes } = await loadNotes(storage)
  const byText = (needle: string): Note => notes.find(note => note.text.includes(needle)) as Note
  await touchNote(storage, byText('number 1').id, NOW + 10)
  const sixth = await save(storage, 'note number 5 about topic5', {}, NOW + 20, 5)
  if (sixth.kind !== 'created') throw new Error('should create')
  expect(sixth.evicted).toBe(1)
  const after = (await loadNotes(storage)).notes.map(note => note.text)
  expect(after).toHaveLength(5)
  expect(after.some(text => text.includes('number 0'))).toBe(true) // fissata: resta
  expect(after.some(text => text.includes('number 1'))).toBe(true) // usata: resta
  expect(after.some(text => text.includes('number 2'))).toBe(false) // mai usata, la piu vecchia: esce
})

test('when every note is pinned a new one is refused with a message, not silently dropped', async () => {
  const storage = memoryStorage()
  for (let i = 0; i < 3; i += 1) await storage.set(KEY.note(`aaaa${i}`), { id: `aaaa${i}`, text: `pinned ${i}`, kind: 'note', tags: [], pinned: true, topic: null, by: 'model', createdAt: NOW, updatedAt: NOW, usedAt: 0, uses: 0 })
  const out = await save(storage, 'one more note please', {}, NOW, 3)
  expect(out).toEqual({ kind: 'full', message: expect.stringContaining('memory is full') })
  expect((await storage.keys()).filter(key => key.startsWith('n:'))).toHaveLength(3)
})

test('the model cannot pin everything: past half of the cap the note is saved unpinned and says so', async () => {
  const storage = memoryStorage()
  const results = []
  for (let i = 0; i < 4; i += 1) results.push(await save(storage, `pinned attempt ${i} alpha`, { pinned: true }, NOW + i, 4))
  const downgraded = results.filter(result => result.kind === 'created' && result.pinDowngraded)
  expect(downgraded).toHaveLength(2)
  expect((await loadNotes(storage)).notes.filter(note => note.pinned)).toHaveLength(2)
})

test('search ranks tags above words above prefixes, ignores unrelated notes and honours filters', async () => {
  const storage = memoryStorage()
  await save(storage, 'Run the linter before every commit', { tags: ['ci'] }, NOW)
  await save(storage, 'The CI pipeline runs the linter and the tests', {}, NOW + 1)
  await save(storage, 'Lint rules live in the root config', { kind: 'reference' }, NOW + 2)
  await save(storage, 'Completely unrelated gardening advice', {}, NOW + 3)
  const hits = await searchNotes(storage, { query: 'ci linter', kind: undefined, tag: undefined, limit: 5 })
  expect(hits.hits.map(hit => hit.note.text)).toEqual(['Run the linter before every commit', 'The CI pipeline runs the linter and the tests'])
  expect(hits.hits[0]?.score).toBeGreaterThan(hits.hits[1]?.score ?? 0)
  const prefix = await searchNotes(storage, { query: 'lin', kind: undefined, tag: undefined, limit: 5 })
  expect(prefix.total).toBe(3)
  const filtered = await searchNotes(storage, { query: 'lint linter', kind: 'reference', tag: undefined, limit: 5 })
  expect(filtered.hits.map(hit => hit.note.kind)).toEqual(['reference'])
  const none = await searchNotes(storage, { query: 'kubernetes', kind: undefined, tag: undefined, limit: 5 })
  expect(none.total).toBe(0)
  expect(none.noteCount).toBe(4)
})

test('list pages newest first and touch/setTopic update only what they should', async () => {
  const storage = memoryStorage()
  for (let i = 0; i < 4; i += 1) await save(storage, `entry ${i} sample`, {}, NOW + i)
  const page = await listNotes(storage, { kind: undefined, tag: undefined, limit: 2, offset: 1 })
  expect(page.total).toBe(4)
  expect(page.items.map(note => note.text)).toEqual(['entry 2 sample', 'entry 1 sample'])
  const target = page.items[0] as Note
  await touchNote(storage, target.id, NOW + 99)
  expect(await setTopic(storage, target.id, 'testing')).toBe(true)
  expect(await setTopic(storage, target.id, 'docs')).toBe(false) // gia etichettata: non si riscrive
  expect(await setTopic(storage, 'nonexist', 'docs')).toBe(false)
  const stored = (await loadNotes(storage)).notes.find(note => note.id === target.id)
  expect(stored).toMatchObject({ uses: 1, usedAt: NOW + 99, topic: 'testing', text: 'entry 2 sample' })
})

test('migration v0 to v1: the single array becomes one key per note, idempotently', async () => {
  const legacy = [{ text: 'Old note about deploys', tags: ['ops'], at: NOW - 86_400_000 }, 'Plain string note here', { text: 'x' }, 42, { text: 'Old note about deploys' }]
  const storage = memoryStorage({ notes: legacy })
  const first = await ensureSchema(storage, NOW)
  expect(first).toEqual({ ok: true, migrated: 2 })
  const dump = storage.dump()
  expect(dump.notes).toBeUndefined()
  expect(dump.meta).toMatchObject({ v: SCHEMA_VERSION, migratedAt: NOW })
  const { notes } = await loadNotes(storage)
  expect(notes.map(note => note.text).sort()).toEqual(['Old note about deploys', 'Plain string note here'])
  expect(notes.find(note => note.text.startsWith('Old'))).toMatchObject({ tags: ['ops'], createdAt: NOW - 86_400_000, by: 'user' })
  expect(await ensureSchema(storage, NOW + 1)).toEqual({ ok: true, migrated: 0 })
  // un crash tra "note scritte" e "vecchio array cancellato" non duplica nulla alla ripetizione
  await storage.set('notes', legacy)
  await storage.delete('meta')
  expect(await ensureSchema(storage, NOW + 2)).toEqual({ ok: true, migrated: 0 })
  expect((await loadNotes(storage)).notes).toHaveLength(2)
})

test('a store written by a newer schema is left untouched and reported', async () => {
  const storage = memoryStorage({ meta: { v: SCHEMA_VERSION + 1, createdAt: 1 }, 'n:zzzz': { future: true } })
  const before = JSON.stringify(storage.dump())
  const state = await ensureSchema(storage, NOW)
  expect(state).toEqual({ ok: false, reason: expect.stringContaining('newer version') })
  expect(JSON.stringify(storage.dump())).toBe(before)
})

test('corrupt entries are reported apart and are the first to be evicted', async () => {
  const storage = memoryStorage({ 'n:broken': 'not a note', 'n:half': { id: 'half' } })
  const { notes, corruptKeys } = await loadNotes(storage)
  expect(notes).toHaveLength(0)
  expect(corruptKeys.sort()).toEqual(['n:broken', 'n:half'])
  await save(storage, 'a real note about the build', {}, NOW, 2)
  const out = await save(storage, 'another real note on tests', {}, NOW + 1, 2)
  if (out.kind !== 'created') throw new Error('should create')
  expect((await loadNotes(storage)).corruptKeys).toHaveLength(0)
  expect((await loadNotes(storage)).notes).toHaveLength(2)
  expect(pickEvictions([], ['n:x', 'n:y'], 1)).toEqual(['n:x'])
})

test('the byte budget holds by construction at the largest configuration', () => {
  const worst = worstCaseBytes(1000)
  expect(worst).toBeLessThan(4 * 1024 * 1024)
  expect(worst).toBeLessThan(LIMITS.storeSoftBytes * 2)
  // e il caso predefinito lascia ampio margine
  expect(worstCaseBytes(200)).toBeLessThan(1.5 * 1024 * 1024)
})
