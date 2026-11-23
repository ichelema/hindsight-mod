// Percorsi e glob: il terreno su cui poggia ogni regola. Test puri (nessun `$`).

import { expect, test } from 'claude-code/testing'
import { compileGlob, matchGlob } from '../hooks/core/glob'
import { classifyLoose, classifyPath, detectPlatform, isInside, normalizePath } from '../hooks/core/paths'
import type { PathEnv } from '../hooks/core/paths'

const WIN: PathEnv = { platform: 'win32', cwd: 'C:\\Users\\Me\\proj', home: 'C:\\Users\\Me' }
const NIX: PathEnv = { platform: 'posix', cwd: '/home/u/proj', home: '/home/u' }

const winHome = normalizePath(WIN.home, WIN, null)
const nixHome = normalizePath(NIX.home, NIX, null)

test('percorsi: Windows ammette \\, /, maiuscole diverse e .. senza cambiare posto', () => {
  const a = normalizePath('C:\\Users\\Me\\proj\\src\\..\\a.txt', WIN)
  const b = normalizePath('c:/users/me/PROJ/a.txt', WIN)
  expect(a.ok).toBe(true)
  expect(a.abs).toBe('C:/Users/Me/proj/a.txt')
  expect(a.segments).toEqual(b.segments)
  expect(a.root).toBe(b.root)
  // I percorsi relativi partono dalla cwd, e `..` oltre la radice si ferma alla radice.
  expect(normalizePath('..\\..\\..\\..\\x', WIN).abs).toBe('C:/x')
})

test('percorsi: forme Windows particolari (UNC, \\\\?\\, MSYS, flussi NTFS, punti finali)', () => {
  expect(normalizePath('\\\\server\\share\\dir\\f.txt', WIN).abs).toBe('//server/share/dir/f.txt')
  expect(normalizePath('\\\\?\\C:\\Users\\Me\\f', WIN).abs).toBe('C:/Users/Me/f')
  expect(normalizePath('\\\\?\\UNC\\srv\\sh\\f', WIN).abs).toBe('//srv/sh/f')
  expect(normalizePath('/c/Users/Me/.ssh/id_rsa', WIN).abs).toBe('C:/Users/Me/.ssh/id_rsa')
  const stream = normalizePath('C:\\Users\\Me\\proj\\a.txt::$DATA', WIN)
  expect(stream.abs).toBe('C:/Users/Me/proj/a.txt')
  expect(stream.stream).toBe(':$DATA')
  // Windows ignora punti e spazi finali: ".env." e ".env " sono ".env".
  expect(normalizePath('C:\\Users\\Me\\proj\\.env.', WIN).abs).toBe('C:/Users/Me/proj/.env')
  expect(normalizePath('C:\\Users\\Me\\proj\\.env ', WIN).abs).toBe('C:/Users/Me/proj/.env')
})

test('percorsi: cio\' che non si sa collocare e\' "non ok", mai "dentro"', () => {
  const cases: Array<[string, string]> = [
    ['D:file.txt', 'drive-relative'],
    ['\\\\.\\pipe\\x', 'device-path'],
    ['C:\\Users\\Me\\CON', 'device-name'],
    ['C:\\PROGRA~1\\x', 'short-name'],
    ['%SOMETHING%\\x', 'unexpanded-variable'],
    ['$FOO/x', 'unexpanded-variable'],
    ['$(pwd)/x', 'unexpanded-variable'],
    ['~otheruser/x', 'unknown-home'],
    ['', 'empty'],
    ['a\u0000b', 'control-chars'],
  ]
  for (const [raw, problem] of cases) {
    const p = normalizePath(raw, WIN)
    expect(p.ok).toBe(false)
    expect(p.problem).toBe(problem)
  }
  expect(normalizePath('~/x', { ...NIX, home: '' }).problem).toBe('unknown-home')
  expect(normalizePath('x'.repeat(5000), NIX).problem).toBe('too-long')
})

test('percorsi: variabili note e tilde si espandono', () => {
  expect(normalizePath('~/.ssh/id_rsa', NIX).abs).toBe('/home/u/.ssh/id_rsa')
  expect(normalizePath('$HOME/.aws/credentials', NIX).abs).toBe('/home/u/.aws/credentials')
  expect(normalizePath('${HOME}/x', NIX).abs).toBe('/home/u/x')
  expect(normalizePath('%USERPROFILE%\\.ssh\\config', WIN).abs).toBe('C:/Users/Me/.ssh/config')
  expect(normalizePath('$env:USERPROFILE\\x', WIN).abs).toBe('C:/Users/Me/x')
  expect(normalizePath('~\\x', WIN).abs).toBe('C:/Users/Me/x')
})

test('percorsi: isInside confronta per segmenti interi, non per prefisso di stringa', () => {
  const root = normalizePath('/home/u/proj', NIX)
  expect(isInside(normalizePath('/home/u/proj/src/a.ts', NIX), root)).toBe(true)
  expect(isInside(normalizePath('/home/u/proj', NIX), root)).toBe(true)
  expect(isInside(normalizePath('/home/u/proj-evil/a', NIX), root)).toBe(false)
  expect(isInside(normalizePath('/home/u/proj/../other', NIX), root)).toBe(false)
  // Su Windows le maiuscole non contano e le unita' sono radici diverse.
  const wroot = normalizePath('C:\\Users\\Me\\proj', WIN)
  expect(isInside(normalizePath('c:/USERS/me/Proj/x', WIN), wroot)).toBe(true)
  expect(isInside(normalizePath('D:\\Users\\Me\\proj\\x', WIN), wroot)).toBe(false)
  expect(isInside(normalizePath('D:x', WIN), wroot)).toBe(false)
})

test('percorsi: la piattaforma si deduce dalla cwd', () => {
  expect(detectPlatform('C:\\Users\\Me')).toBe('win32')
  expect(detectPlatform('c:/work')).toBe('win32')
  expect(detectPlatform('\\\\server\\share\\x')).toBe('win32')
  expect(detectPlatform('/home/u')).toBe('posix')
})

test('classi di percorso: segreti, config di Claude, sistema, eccezioni "modello"', () => {
  const tags = (raw: string, env: PathEnv, home = env.platform === 'win32' ? winHome : nixHome) => classifyPath(normalizePath(raw, env), { home, self: [] })
  expect(tags('/home/u/.ssh/id_rsa', NIX)).toContain('secret')
  expect(tags('/home/u/proj/.env', NIX)).toEqual(['secret'])
  expect(tags('/home/u/proj/.env.production', NIX)).toContain('secret')
  expect(tags('/home/u/proj/.env.example', NIX)).toEqual([])
  expect(tags('/home/u/proj/certs/server.pem', NIX)).toContain('secret')
  expect(tags('/home/u/proj/certs/server.pem.pub', NIX)).toEqual([])
  expect(tags('/home/u/.claude/settings.json', NIX)).toContain('claude-config')
  expect(tags('/home/u/proj/.mcp.json', NIX)).toContain('claude-config')
  expect(tags('/home/u/proj/.git/hooks/pre-commit', NIX)).toContain('git-internal')
  expect(tags('/etc/passwd', NIX)).toContain('system')
  expect(tags('/home/u/proj/src/a.ts', NIX)).toEqual([])
  expect(tags('C:\\Windows\\System32\\drivers\\etc\\hosts', WIN)).toContain('system')
  expect(tags('c:\\users\\me\\.AWS\\Credentials', WIN)).toContain('secret')
  expect(tags('C:\\Users\\Me\\proj\\Notes.txt', WIN)).toEqual([])
})

test('classi di percorso: policy-self copre la cartella indicata e tutto cio\' che sta sotto', () => {
  const self = [normalizePath('/home/u/.claude/plugins/policy-guard', NIX)]
  const env = { home: nixHome, self }
  expect(classifyPath(normalizePath('/home/u/.claude/plugins/policy-guard/hooks/register.ts', NIX), env)).toContain('policy-self')
  expect(classifyPath(normalizePath('/home/u/.claude/plugins/policy-guard-2/x', NIX), env)).not.toContain('policy-self')
})

test('classi di percorso: anche un percorso non collocabile conserva la classe "per nome"', () => {
  expect(classifyLoose('$FOO/.ssh/id_rsa', 'posix')).toContain('secret')
  expect(classifyLoose('%X%\\.env', 'win32')).toContain('secret')
  expect(classifyLoose('$FOO/readme.md', 'posix')).toEqual([])
})

test('glob: *, **, ?, [..], {a,b} e i quattro modi di ancoraggio', () => {
  const m = (glob: string, raw: string, env: PathEnv = NIX) => {
    const g = compileGlob(glob)
    if ('error' in g) throw new Error(g.error)
    const home = normalizePath(env.home, env, null)
    return matchGlob(g, normalizePath(raw, env), home.ok ? home.segments : null)
  }
  expect(m('*.pem', '/home/u/proj/a/b/c.pem')).toBe(true) // segmento
  expect(m('src/**/*.gen.ts', '/home/u/proj/src/x/y/z.gen.ts')).toBe(true) // suffisso
  expect(m('src/**/*.gen.ts', '/home/u/proj/src/z.gen.ts')).toBe(true)
  expect(m('~/.ssh/**', '/home/u/.ssh/id_rsa')).toBe(true) // home
  expect(m('~/.ssh/**', '/home/other/.ssh/id_rsa')).toBe(false)
  expect(m('/etc/**', '/etc/passwd')).toBe(true) // assoluto
  expect(m('/etc/**', '/var/etc/passwd')).toBe(false)
  expect(m('file?.txt', '/home/u/proj/file1.txt')).toBe(true)
  expect(m('file[0-3].txt', '/home/u/proj/file5.txt')).toBe(false)
  expect(m('file[!0-3].txt', '/home/u/proj/file5.txt')).toBe(true)
  expect(m('*.{pem,key}', '/home/u/proj/a.key')).toBe(true)
  expect(m('*.{pem,key}', '/home/u/proj/a.crt')).toBe(false)
  // Su Windows il confronto ignora le maiuscole.
  expect(m('*:/Windows/**', 'c:\\WINDOWS\\system32\\x', WIN)).toBe(true)
})

test('glob: input ostili sono errori espliciti, mai eccezioni', () => {
  expect('error' in compileGlob('')).toBe(true)
  expect('error' in compileGlob('a'.repeat(400))).toBe(true)
  expect('error' in compileGlob('{' + Array.from({ length: 40 }, (_, i) => `a${i}`).join(',') + '}')).toBe(true)
  // Parentesi non chiuse diventano caratteri letterali, non regex invalide.
  expect('error' in compileGlob('a[b')).toBe(false)
  expect('error' in compileGlob('a{b')).toBe(false)
})
