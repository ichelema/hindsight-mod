import { describe, expect, test } from 'bun:test'
import { type BankConfig, bankEvent, bankUrl, encodeBank, remoteIdentity, resolveBanks, slugOf } from '../../src/core/banks'
import { CATALOG } from '../../src/core/config'
import type { SessionPort, SessionRepo } from '../../src/ports/ports'

const TRINITY_SSH = 'git@github.com:ichelema/Trinity.git'

describe('identità di un remote', () => {
  test.each([
    [TRINITY_SSH, 'github.com/ichelema/trinity'],
    ['https://github.com/ichelema/Trinity.git', 'github.com/ichelema/trinity'],
    ['https://github.com/ichelema/Trinity', 'github.com/ichelema/trinity'],
    ['ssh://git@github.com:22/ichelema/Trinity.git', 'github.com/ichelema/trinity'],
    ['https://user@GitHub.com:8443/IcheLema/Trinity.git/', 'github.com/ichelema/trinity'],
    ['git://github.com/ichelema/trinity', 'github.com/ichelema/trinity'],
    ['  git@GITHUB.com:Ichelema/Trinity.git//  ', 'github.com/ichelema/trinity'],
    ['github.com/ichelema/trinity', 'github.com/ichelema/trinity'],
    ['/srv/Git/Trinity.git', '/srv/git/trinity'],
    ['file:///srv/Git/Trinity', 'file:///srv/git/trinity'],
    ['', ''],
    [' / ', ''],
  ])('%p → %p', (remote, identity) => {
    expect(remoteIdentity(remote)).toBe(identity)
  })
})

describe('slug', () => {
  test.each<[SessionRepo, string]>([
    [{ root: '/w/trinity', remote: TRINITY_SSH }, 'Trinity'],
    [{ root: '/w/x', remote: 'https://github.com/o/mio-repo' }, 'mio-repo'],
    [{ root: '/w/x', remote: 'https://github.com/o/mio-repo.git/' }, 'mio-repo'],
    [{ root: '/w/x', remote: 'git@host:repo.git' }, 'repo'],
    [{ root: '/w/cartella', remote: '' }, 'cartella'],
    [{ root: '/w/cartella/', remote: null }, 'cartella'],
    [{ root: '/w/cartella', remote: 'https://host/o/.git' }, 'cartella'],
    [{ root: 'C:\\w\\cartella\\', remote: null }, 'cartella'],
    [{ root: '/w/a\\b', remote: null }, 'a\\b'],
    [{ root: 'C:\\', remote: null }, ''],
    [{ root: 'C:/', remote: null }, ''],
    [{ root: '/', remote: null }, ''],
    [{ root: '/C:', remote: null }, 'C:'],
  ])('%p → %p', (repo, slug) => {
    expect(slugOf(repo)).toBe(slug)
  })
})

describe('codifica del nome del bank', () => {
  test.each([
    ['mio progetto', 'mio%20progetto'],
    ['città', 'citt%C3%A0'],
    ['repo.git?token=x', 'repo.git%3Ftoken%3Dx'],
    ['a/b', 'a%2Fb'],
    ['(x)', '%28x%29'],
    ["!'*", '%21%27%2A'],
    ['A-z_0.9~', 'A-z_0.9~'],
    ['\ud800', '%EF%BF%BD'],
  ])('%p → %p', (name, encoded) => {
    expect(encodeBank(name)).toBe(encoded)
  })

  test('URL: api_base senza / finali + /banks/ + nome codificato', () => {
    expect(bankUrl('http://127.0.0.1:8888/v1/default//', 'mio progetto')).toBe('http://127.0.0.1:8888/v1/default/banks/mio%20progetto')
    expect(bankUrl('http://h/v1/default', 'trinity-project')).toBe('http://h/v1/default/banks/trinity-project')
  })
})

describe('risoluzione dei bank', () => {
  const defaults: BankConfig = {
    core_bank: CATALOG.core_bank.def,
    core_repo: CATALOG.core_repo.def,
    retain_bank: CATALOG.retain_bank.def,
    recall_banks: CATALOG.recall_banks.def,
  }
  const session = (repo: SessionRepo | null | Error): SessionPort & { calls: number } => {
    const s = {
      calls: 0,
      root: async () => '/sessione',
      repo: async () => {
        s.calls++
        if (repo instanceof Error) throw repo
        return repo
      },
    }
    return s
  }
  const resolve = (repo: SessionRepo | null | Error, cfg: Partial<BankConfig> = {}) =>
    resolveBanks({ ...defaults, ...cfg }, session(repo))

  test('repo con origin: auto è lo slug, core il core_bank', async () => {
    expect(await resolve({ root: '/w/x', remote: 'git@github.com:o/mio-repo.git' })).toEqual({
      retain_bank: 'mio-repo',
      recall_banks: ['mio-repo', 'trinity-project'],
      slug: 'mio-repo',
      identity: 'github.com/o/mio-repo',
      repo: 'git',
    })
  })

  test('fuori da git auto è il core', async () => {
    expect(await resolve(null)).toEqual({ retain_bank: 'trinity-project', recall_banks: ['trinity-project'], slug: null, identity: null, repo: 'none' })
  })

  test('repo() che rifiuta: core per questa risoluzione, senza memoria del risultato', async () => {
    const s = session(new Error('git muto'))
    expect(await resolveBanks(defaults, s)).toEqual({ retain_bank: 'trinity-project', recall_banks: ['trinity-project'], slug: null, identity: null, repo: 'error' })
    s.repo = async () => ({ root: '/w/x', remote: 'https://github.com/o/y' })
    expect((await resolveBanks(defaults, s)).retain_bank).toBe('y')
  })

  test('un repo() per risoluzione, mai git né cache dello slug', async () => {
    const s = session({ root: '/w/x', remote: null })
    await resolveBanks(defaults, s)
    await resolveBanks(defaults, s)
    expect(s.calls).toBe(2)
  })

  test('remote vuoto: lo slug è il nome della cartella root', async () => {
    expect((await resolve({ root: '/w/cartella', remote: null })).retain_bank).toBe('cartella')
    expect((await resolve({ root: 'C:\\', remote: null })).retain_bank).toBe('trinity-project')
  })

  test('guardia: Trinity in SSH o HTTPS va nel core, Trinity di un altro owner nel suo bank', async () => {
    expect((await resolve({ root: '/w/trinity', remote: TRINITY_SSH })).retain_bank).toBe('trinity-project')
    expect((await resolve({ root: '/w/t', remote: 'https://github.com/ichelema/trinity' })).retain_bank).toBe('trinity-project')
    expect((await resolve({ root: '/w/t', remote: 'git@github.com:altro/Trinity.git' })).retain_bank).toBe('Trinity')
  })

  test('con core_repo vuoto la guardia non scatta', async () => {
    expect((await resolve({ root: '/w/trinity', remote: TRINITY_SSH }, { core_repo: '' })).retain_bank).toBe('Trinity')
    expect((await resolve({ root: '/w/cartella', remote: null }, { core_repo: '  ' })).retain_bank).toBe('cartella')
  })

  test('core_repo si confronta per identità', async () => {
    const r = await resolve({ root: '/w/t', remote: 'https://gitlab.com/a/b' }, { core_repo: 'git@GitLab.com:A/B.git' })
    expect(r.retain_bank).toBe('trinity-project')
  })

  test('nome → bank: trim, vuoto o core → core_bank, altri nomi invariati', async () => {
    const repo = { root: '/w/x', remote: 'https://github.com/o/x' }
    expect((await resolve(repo, { retain_bank: '  mio bank  ' })).retain_bank).toBe('mio bank')
    expect((await resolve(repo, { retain_bank: '' })).retain_bank).toBe('trinity-project')
    expect((await resolve(repo, { retain_bank: ' core ' })).retain_bank).toBe('trinity-project')
    expect((await resolve(repo, { retain_bank: ' auto ', core_bank: 'nucleo' })).retain_bank).toBe('x')
    expect((await resolve(repo, { retain_bank: 'Auto' })).retain_bank).toBe('Auto')
  })

  test('bank di lettura: via vuoti e doppioni, nell ordine; lista vuota → core', async () => {
    const repo = { root: '/w/x', remote: 'https://github.com/o/x' }
    expect((await resolve(repo, { recall_banks: ['core', 'auto', 'x', ' ', 'b', 'trinity-project', 'b'] })).recall_banks)
      .toEqual(['trinity-project', 'x', 'b'])
    expect((await resolve(repo, { recall_banks: [] })).recall_banks).toEqual(['trinity-project'])
    expect((await resolve({ root: '/w/trinity', remote: TRINITY_SSH }, { recall_banks: ['auto', 'core'] })).recall_banks)
      .toEqual(['trinity-project'])
  })
})

describe('evento bank', () => {
  test.each([
    ['ftp://deploy:segretoSEGRETO99@host/o/r', 'ftp://host/o/r'],
    ['deploy:pa/ssword12@host/o/r', 'host/o/r'],
    ['ssword12@host/o/r', 'host/o/r'],
    ['repo.git?token=abcdefghijklmnop', 'repo.git'],
    ['host/o/r#frammento', 'host/o/r'],
    ['github.com/o/mio-repo', 'github.com/o/mio-repo'],
  ])('%p → %p nel log', (value, logged) => {
    const e = bankEvent({ retain_bank: value, recall_banks: [value, 'core'], slug: value, identity: value, repo: 'git' })
    expect(e).toEqual({ retain_bank: logged, recall_banks: [logged, 'core'], slug: logged, identity: logged, repo: 'git' })
  })

  test('slug e identità null restano null', () => {
    const b = { retain_bank: 'trinity-project', recall_banks: ['trinity-project'], slug: null, identity: null, repo: 'none' } as const
    expect(bankEvent(b)).toEqual(b)
  })
})
