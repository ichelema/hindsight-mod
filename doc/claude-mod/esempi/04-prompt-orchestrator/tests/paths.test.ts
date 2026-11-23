// Sicurezza dei percorsi: ortografie ostili, stili Windows, confini della radice.

import { describe, expect, test } from 'claude-code/testing'
import { isInsideRoot, relativeUnder, resolveProjectPath, sensitiveReason } from '../hooks/core/paths'

const POSIX = '/work/proj'
const WIN = 'C:\\Users\\me\\proj'

const reason = (root: string, input: string): string => {
  const v = resolveProjectPath(root, input)
  return v.ok ? `ok:${v.rel}` : v.reason
}

describe('resolveProjectPath', () => {
  test('percorsi relativi: normalizzazione di . e .. e doppi separatori', () => {
    const v = resolveProjectPath(POSIX, 'src/./a//b/../c.ts')
    expect(v).toEqual({ ok: true, abs: '/work/proj/src/a/c.ts', rel: 'src/a/c.ts' })
  })

  test('entrambi i separatori valgono come separatori, su qualunque piattaforma', () => {
    expect(reason(POSIX, 'src\\deep\\a.ts')).toBe('ok:src/deep/a.ts')
    expect(reason(WIN, 'src/deep\\a.ts')).toBe('ok:src/deep/a.ts')
  })

  test('.. che esce dalla radice: ogni ortografia', () => {
    for (const p of ['../x', 'a/../../x', 'src/../../etc/passwd', '..\\x', 'a\\..\\..\\x', './../x']) {
      expect(reason(POSIX, p)).toBe('outside')
    }
  })

  test('assoluti: dentro la radice si accettano, fuori no (confine di directory, non di stringa)', () => {
    expect(reason(POSIX, '/work/proj/a.ts')).toBe('ok:a.ts')
    expect(reason(POSIX, '/work/proj-evil/a.ts')).toBe('outside')
    expect(reason(POSIX, '/work/proj/../other/a.ts')).toBe('outside')
    expect(reason(POSIX, '/etc/passwd')).toBe('outside')
  })

  test('Windows: lettera di unita\', maiuscole e separatori misti', () => {
    expect(reason(WIN, 'C:\\Users\\me\\proj\\src\\a.ts')).toBe('ok:src/a.ts')
    expect(reason(WIN, 'c:/users/ME/Proj/a.ts')).toBe('ok:a.ts') // il file system non distingue le maiuscole
    expect(reason(WIN, 'D:\\Users\\me\\proj\\a.ts')).toBe('outside')
    expect(reason(WIN, 'C:\\Windows\\win.ini')).toBe('outside')
    expect(reason(WIN, '/etc/passwd')).toBe('outside') // senza unita' non si sa di quale disco si parli
  })

  test('UNC, percorsi di dispositivo e drive relativi sono rifiutati per ortografia', () => {
    expect(reason(WIN, '\\\\server\\share\\x')).toBe('unc')
    expect(reason(WIN, '//server/share/x')).toBe('unc')
    expect(reason(WIN, '\\\\?\\C:\\Users\\me\\proj\\a.ts')).toBe('unc')
    expect(reason(WIN, '\\\\.\\PhysicalDrive0')).toBe('unc')
    expect(reason(WIN, 'C:a.ts')).toBe('drive-relative')
    expect(reason(WIN, 'D:')).toBe('drive-relative')
    expect(reason(POSIX, '~/.ssh/id_rsa')).toBe('tilde')
  })

  test('caratteri di controllo, invisibili, flussi NTFS e nomi riservati', () => {
    for (const p of ['a\u0000b', 'a\u001b[31mb', 'a\nb', 'a\tb', 'a\u202eb', 'a\u200bb', '\ufeffa']) {
      expect(reason(POSIX, p)).toBe('control-char')
    }
    expect(reason(POSIX, 'file.txt:stream')).toBe('colon')
    expect(reason(POSIX, 'file:///etc/passwd')).toBe('colon')
    for (const p of ['CON', 'src/nul.txt', 'a/COM1/b', 'LPT9.log', 'aux ']) {
      expect(['reserved-name', 'trailing-dot-space']).toContain(reason(POSIX, p))
    }
    expect(reason(POSIX, 'foo.')).toBe('trailing-dot-space')
    expect(reason(POSIX, 'a<b')).toBe('invalid-char')
    expect(reason(POSIX, 'a|b')).toBe('invalid-char')
  })

  test('vuoto, solo spazi, la radice stessa e troppo lungo', () => {
    expect(reason(POSIX, '')).toBe('empty')
    expect(reason(POSIX, '   ')).toBe('empty')
    expect(reason(POSIX, '.')).toBe('empty')
    expect(reason(POSIX, 'a/..')).toBe('empty')
    expect(reason(POSIX, 'a/'.repeat(300))).toBe('too-long')
    expect(reason(POSIX, `${'x'.repeat(256)}.ts`)).toBe('too-long')
  })

  test('radice non valida: relativa o UNC senza condivisione', () => {
    expect(reason('relative/root', 'a.ts')).toBe('bad-root')
    expect(reason('\\\\server', 'a.ts')).toBe('bad-root')
  })
})

describe('relativeUnder / isInsideRoot (percorsi reali)', () => {
  test('confini di segmento, radice stessa, separatori e maiuscole di Windows', () => {
    expect(relativeUnder('/work/proj', '/work/proj')).toBe('')
    expect(relativeUnder('/work/proj', '/work/proj/a/b.ts')).toBe('a/b.ts')
    expect(isInsideRoot('/work/proj', '/work/proj-evil/a')).toBe(false)
    expect(isInsideRoot('/work/proj', '/work')).toBe(false)
    expect(relativeUnder(WIN, 'C:\\USERS\\ME\\PROJ\\Src\\A.ts')).toBe('Src/A.ts') // maiuscole di `real` conservate
    expect(isInsideRoot('C:\\Users\\me\\proj\\', 'c:/users/me/proj/x')).toBe(true)
  })

  test('radici di piattaforme diverse non si confondono; .. in un percorso reale e\' un errore', () => {
    expect(isInsideRoot('/work/proj', 'C:\\work\\proj\\a')).toBe(false)
    expect(isInsideRoot(WIN, '/Users/me/proj/a')).toBe(false)
    expect(isInsideRoot('/work/proj', '/work/proj/../etc/passwd')).toBe(false)
    expect(isInsideRoot('//srv/share/p', '\\\\SRV\\Share\\p\\a.ts')).toBe(true)
    expect(isInsideRoot('/', '/anything/at/all')).toBe(true)
  })
})

describe('sensitiveReason', () => {
  test('segreti noti sono riconosciuti, con qualunque separatore e maiuscola', () => {
    for (const p of ['.env', 'a/.env.local', 'C:\\proj\\.ENV', '.ssh/id_rsa', 'x/.git/config', 'keys/server.PEM', 'infra/prod.tfvars', '.aws\\credentials', 'terraform.tfstate', 'id_ed25519']) {
      expect(sensitiveReason(p)).toBeDefined()
    }
  })

  test('modelli e file normali non sono sensibili', () => {
    for (const p of ['.env.example', '.env.sample', 'src/index.ts', 'README.md', 'docs/ssh-guide.md', '.gitignore', 'environment.ts']) {
      expect(sensitiveReason(p)).toBeUndefined()
    }
  })
})
