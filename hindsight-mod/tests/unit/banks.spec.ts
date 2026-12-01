import { describe, expect, test } from 'bun:test'
import { type BankConfig, type Banks, bankEvent, bankUrl, encodeBank, hideSlug, remoteIdentity, resolveBanks, slugOf } from '../../src/core/banks'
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
    [{ root: '\\\\server\\share\\', remote: null }, ''],
    [{ root: '\\\\server\\share', remote: null }, ''],
    [{ root: '\\\\server\\share\\repo', remote: null }, 'repo'],
    [{ root: '\\\\?\\UNC\\server\\share\\', remote: null }, ''],
    [{ root: '\\\\?\\UNC\\server\\share\\repo', remote: null }, 'repo'],
    [{ root: '//server/share', remote: null }, ''],
    [{ root: '//server/share/repo', remote: null }, 'repo'],
    [{ root: '///w/repo', remote: null }, 'repo'],
    [{ root: '\\\\?\\C:\\', remote: null }, ''],
    [{ root: '\\\\?\\C:\\repo', remote: null }, 'repo'],
    // ADR 0029: . e .. valgono come uno slug vuoto; ... resta un nome.
    [{ root: '/w/cartella', remote: 'https://host/o/.' }, 'cartella'],
    [{ root: '/w/cartella', remote: 'https://host/o/..' }, 'cartella'],
    [{ root: '/w/cartella', remote: 'https://host/o/..git/' }, 'cartella'],
    [{ root: '/w/cartella', remote: 'git@host:o/...git' }, 'cartella'],
    [{ root: '/w/cartella', remote: 'https://host/o/...' }, '...'],
    // Lo stesso per il nome della cartella: una radice non canonica non dà un nome.
    [{ root: '/w/..', remote: null }, ''],
    [{ root: '/w/cartella/.', remote: 'https://host/o/..' }, ''],
    [{ root: 'C:\\w\\..', remote: null }, ''],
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
      cwd: async () => '/sessione',
      surfaces: async () => [],
      git: async () => ({ branch: '', commit: '' }),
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

  test('ADR 0029: con un remote che finisce in . o .. l URL interpretato indirizza ancora un bank', async () => {
    for (const remote of ['https://host/o/.', 'https://host/o/..', 'git@host:o/...git']) {
      const { retain_bank } = await resolve({ root: '/w/cartella', remote })
      expect(new URL(`${bankUrl('http://h/v1/default', retain_bank)}/memories/recall`).pathname).toBe('/v1/default/banks/cartella/memories/recall')
    }
    // Senza un nome valido nemmeno dalla cartella (radice non canonica o di un volume) auto vale il core.
    for (const repo of [{ root: '/w/..', remote: null }, { root: '/w/cartella/.', remote: 'https://host/o/..' }, { root: '/', remote: 'https://host/o/.' }]) {
      const b = await resolve(repo)
      expect([b.retain_bank, ...b.recall_banks]).toEqual(['trinity-project', 'trinity-project'])
    }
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
  const resolveFor = (remote: string, cfg: Partial<BankConfig> = {}) =>
    resolveBanks(
      { core_bank: 'trinity-project', core_repo: 'github.com/ichelema/trinity', retain_bank: 'auto', recall_banks: ['auto', 'core'], ...cfg },
      { root: async () => '/w', repo: async () => ({ root: '/w/r', remote }), surfaces: async () => [], cwd: async () => '/w', git: async () => ({ branch: '', commit: '' }) },
    )

  test.each([
    'ftp://deploy:FAKE_DEMO_3619@host/o/r.git',
    'ftp://FAKE_DEMO_3619@host/o/r.git',
    'https://deploy:pa/FAKE_DEMO_3619@host/o/r.git',
    'https://deploy:p@FAKE_DEMO_3619@host/o/r.git',
    'https://host/o/repo.git?token=FAKE_DEMO_3619',
    'https://host/o/r.git?src=/&token=FAKE_DEMO_3619',
    'https://host/o/r.git?a=@b&token=FAKE_DEMO_3619',
    'https://host/o/r.git#FAKE_DEMO_3619',
    'https://host/o/r.git;token=FAKE_DEMO_3619',
  ])('%p: niente credenziali nell evento, segnaposto al posto dei campi del remote', async remote => {
    const e = bankEvent(await resolveFor(remote, { recall_banks: ['auto', 'core', 'team@west'] }))
    expect(JSON.stringify(e)).not.toContain('FAKE_DEMO_3619')
    expect(e).toMatchObject({ retain_bank: '[REDACTED]', slug: '[REDACTED]', identity: '[REDACTED]', repo: 'git' })
    expect(e.recall_banks).toEqual(['[REDACTED]', 'trinity-project', 'team@west'])
  })

  test('un remote senza credenziali residue passa invariato, anche con l utente tolto dal §7', async () => {
    for (const remote of ['git@github.com:o/mio-repo.git', 'https://user:segreto@github.com/o/mio-repo.git', 'ssh://git@host:22/o/mio-repo']) {
      const b = await resolveFor(remote)
      expect(bankEvent(b)).toEqual(b)
      expect(b.slug).toBe('mio-repo')
    }
  })

  test('i nomi della config restano letterali e distinti: @, ? e # non si tagliano', async () => {
    const b = await resolveFor('https://github.com/o/x', { retain_bank: 'team@west', recall_banks: ['team@west', 'west', 'release?candidate', 'release', 'C#', 'C'] })
    expect(bankEvent(b)).toEqual(b)
    expect(b.recall_banks).toEqual(['team@west', 'west', 'release?candidate', 'release', 'C#', 'C'])
  })

  // Compromesso voluto: una @ che il §7 non toglie basta per il segnaposto, anche senza password.
  test('un remote non riconosciuto con @ va nel log come segnaposto anche senza credenziali', async () => {
    const e = bankEvent(await resolveFor('git+ssh://git@github.com/o/mio.git'))
    expect(e).toMatchObject({ retain_bank: '[REDACTED]', slug: '[REDACTED]', identity: '[REDACTED]' })
  })

  test('fuori da git l evento è invariato', () => {
    const b: Banks = { retain_bank: 'trinity-project', recall_banks: ['trinity-project'], slug: null, identity: null, repo: 'none' }
    expect(bankEvent(b)).toEqual(b)
  })
})

describe('slug nascosto in un testo del log (hideSlug)', () => {
  test('toglie la forma vera e quella codificata, anche con gli escape minuscoli', () => {
    expect(hideSlug('repo a?b=c, bank a%3Fb%3Dc e a%3fb%3dc', 'a?b=c')).toBe('repo [REDACTED], bank [REDACTED] e [REDACTED]')
  })

  test('uno slug che sta dentro il segnaposto non lo rompe, nemmeno con più slug', () => {
    expect(hideSlug('nel repo red, branch master', 'red')).toBe('nel repo [REDACTED], branch master')
    expect(hideSlug('nel repo act e red', 'act', 'red')).toBe('nel repo [REDACTED] e [REDACTED]')
  })

  test('i caratteri speciali dello slug valgono alla lettera', () => {
    expect(hideSlug('a.b axb a+b', 'a.b')).toBe('[REDACTED] axb a+b')
    expect(hideSlug('(x)|y$ resta', '(x)|y$')).toBe('[REDACTED] resta')
  })
})
