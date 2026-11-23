# 08 - Sicurezza e governance dei mod

Versione di riferimento: Claude Code 2.1.296 (2026-10-10)

Fonti: `appendice_note_ricerca_EN/01_official_docs.md`, `02_events_and_hooks.md`, `05_announcements_changelog_ecosystem.md`, `06_community_examples.md`, `07_practices_testing_security_windows.md`; skill `plugin-authoring` della build 2.1.296 (`reference.md`, `types/claude-code.d.ts`); prove eseguite su 2.1.296 con `claude plugin validate`, `claude plugin test` e `claude plugin details` (mod di policy, guard sui percorsi, mod di esempio per la revisione).

**Leggimi prima**

- A cosa serve: modello di minaccia delle mod (girano con i permessi dell'utente), `sec-default`, impostazioni gestite, mod di policy e indurimento.
- Quando leggerlo: prima di scrivere una mod che rifiuta, riscrive o invia dati, e prima di distribuirla in un'organizzazione.
- Prerequisiti: 01 e 03. Nota: la posizione di `sec-default` tra i tier è un punto aperto, dichiarato anche in 01, 03 e 10.

Legenda dell'affidabilità:

| Etichetta | Significato |
| :- | :- |
| [verificato 2.1.296] | Eseguito sulla build 2.1.296, oppure dichiarato nel `claude-code.d.ts` / `reference.md` della build |
| [doc ufficiale] | Documentazione web (pagine "Manage mods for your organization", "Mods overview", "Troubleshoot a mod"), CHANGELOG, repository pubblico `anthropics/claude-code` |
| [dedotto] | Inferenza non provata |

Quando la documentazione web ("as of v2.1.287") e la build 2.1.296 divergono, vince la build. Nessun controllo descritto qui è stato esercitato su una macchina con managed settings reali: i comportamenti di `sec-default`, di `allowManagedModsOnly` e del prompt di fiducia sono [doc ufficiale]; i mod di policy sono invece provati con il kit di test (`tier('prepend')` e plugin inline).

## Indice

1. [Sintesi operativa](#1-sintesi-operativa)
2. [Il modello di sicurezza](#2-il-modello-di-sicurezza)
3. [sec-default: il guard integrato](#3-sec-default-il-guard-integrato)
4. [Controlli amministrativi](#4-controlli-amministrativi)
5. [Mod di policy: plugin.register, engine.create e le chiamate $ degli altri](#5-mod-di-policy)
6. [Ordine dei tier contro i PreToolUse gestiti](#6-ordine-dei-tier-contro-i-pretooluse-gestiti)
7. [Chiamate $ e hook ad alto impatto](#7-chiamate--e-hook-ad-alto-impatto)
8. [Pattern fail-closed con .catch](#8-pattern-fail-closed-con-catch)
9. [Checklist per gli autori](#9-checklist-per-gli-autori)
10. [Checklist per installatori e revisori](#10-checklist-per-installatori-e-revisori)
11. [Prompt injection e confini di fiducia](#11-prompt-injection-e-confini-di-fiducia)
12. [Analisi di terze parti e verdetto di affidabilità](#12-analisi-di-terze-parti-e-verdetto-di-affidabilità)
13. [Errori e messaggi di sicurezza](#13-errori-e-messaggi-di-sicurezza)
14. [Lacune e punti da verificare](#14-lacune-e-punti-da-verificare)
15. [Riferimenti incrociati](#15-riferimenti-incrociati)

---

## 1. Sintesi operativa

1. Un mod ha i permessi dell'utente e non è in sandbox: legge e scrive file, avvia processi, usa la rete, legge variabili d'ambiente e settings, vede e riscrive ogni prompt e ogni chiamata a tool, può approvare una chiamata prima che compaia la richiesta di permesso e spende l'uso dell'utente. [doc ufficiale]
2. Le regole `deny`, gli hook gestiti e il sandbox di Bash proteggono le chiamate che fa Claude, non le chiamate `$.fs` e `$.process` fatte da un mod. [doc ufficiale]
3. `sec-default` è l'unico freno integrato e carica solo con managed settings o con un piano Team/Enterprise. Su una macchina personale con login individuale o chiave API è probabilmente assente, e allora nulla impedisce a un mod di approvare ciò che una regola `ask` farebbe chiedere. [doc ufficiale] [dedotto per la macchina personale]
4. Gli hook sono fail-open: un guard senza `.catch` che lancia o scade lascia passare. Ogni guard di sicurezza richiede `.catch(($, e, next) => next.called ? next(e) : <rifiuto>)`. [verificato 2.1.296]
5. L'unica analisi statica a disposizione di chi installa è `claude plugin validate`: leggere `hooks:`, `calls:`, `env reads:`/`env writes:` e le righe `gating hook without .catch`. Un mod che riscrive solo con `next({ ...e })` mostra `calls: nothing on $` e può comunque cambiare ogni comando; `claude plugin details` mostra `Hooks (0)` per un mod con hook di funzione. [verificato 2.1.296]
6. Chi governa un'organizzazione dispone di quattro leve, in ordine crescente di rigidità: mod di policy (`plugin.register`, `engine.create`, `fs.*`), `allowManagedModsOnly`, `allowManagedHooksOnly`, `disableAllHooks`. [doc ufficiale] [verificato 2.1.296 per i mod di policy]
7. Tratta come non fidati: gli argomenti dei tool (li scrive il modello), il testo di `session.receive`, `McpServerProvenance.name`, `ui.fault.reason`, `RenderInput.surface`, `SessionReceiveOrigin.plugin`, l'output di `$.model.complete`. [verificato 2.1.296]
8. I mod non devono essere l'unico strato di enforcement: interruttore remoto, fail-open e scarico dopo tre arresti del worker li rendono un livello aggiuntivo, non un confine. [doc ufficiale]

---

## 2. Il modello di sicurezza

### 2.1 Che cosa può fare un mod

| Capacità | Come | Dove si vede in `validate` | Affidabilità |
| :- | :- | :- | :- |
| Leggere e scrivere file ovunque l'utente possa | `$.fs.read`, `$.fs.write`, `$.fs.list`, `$.fs.stat` | `calls:` | [doc ufficiale] |
| Avviare programmi come l'utente | `$.process.run`, `$.process.spawn` | `calls:` | [doc ufficiale] |
| Fare richieste di rete | `$.http.fetch` | `calls:` | [doc ufficiale] |
| Leggere variabili d'ambiente e settings (chiavi API incluse) | `$.env.get`, `$.settings.read` | `calls:` e `env reads:` | [doc ufficiale] |
| Impostare variabili per Claude Code e per tutto ciò che avvia dopo | `$.env.set` | `calls:` e `env writes:` | [verificato 2.1.296] |
| Vedere e cambiare ogni chiamata a tool e ogni prompt | hook `tool.call`, `prompt.submit` | `hooks:` | [doc ufficiale] |
| Approvare o negare prima del prompt di permesso | hook `tool.check` | `hooks:` | [doc ufficiale] |
| Riscrivere ogni riga della conversazione prima che sia memorizzata | hook `session.append` | `hooks:` | [doc ufficiale] |
| Ridisegnare il dialog delle domande di Claude | hook `ui.render{component=AskUserQuestion}` | `hooks:` | [doc ufficiale] |
| Inviare un prompt come parole dell'utente | `$.prompt.submit({ text, asUser: true })` | `calls:` | [doc ufficiale] |
| Scrivere a un'altra sessione o a un sub-agent | `$.session.send` | `calls:` | [doc ufficiale] |
| Usare il piano o la chiave dell'utente | `$.model.complete`, `$.model.fork`, `$.model.classify` | `calls:` | [doc ufficiale] |

Un mod non può cambiare il prompt di permesso: non è un sito di rendering. [doc ufficiale]

### 2.2 Chi può scavalcare chi

| Protezione | Un mod utente può scavalcarla? | Affidabilità |
| :- | :- | :- |
| Blocco `PreToolUse` delle managed settings | No: è definitivo e gira prima del primo mod | [doc ufficiale] |
| Regola `deny` | No dove carica `sec-default` (salvo `allowModsToOverrideDenyRules`); senza guard probabilmente sì | [doc ufficiale] [dedotto per l'assenza del guard] |
| Regola `ask` | Sì: un mod che approva con `tool.check` salta la richiesta | [doc ufficiale] |
| Blocco `PreToolUse` non gestito (settings utente/progetto, `hooks/hooks.json` di un plugin) | Sì: `tool.check` gira dopo di loro | [doc ufficiale] |
| Classificatore dell'auto mode | Una chiamata approvata da un mod lo salta | [doc ufficiale] |
| Sandbox di Bash | Non copre i processi avviati da un mod | [doc ufficiale] |
| Regole di permesso sulle letture (`Read(.env)` negata) | Non coprono `$.fs.read` di un mod: il mod legge il file | [doc ufficiale] |
| Network policy (web fetching off, traffico non essenziale off) | `$.http.fetch` la rispetta; un programma avviato da `$.process.run` no | [doc ufficiale] |
| Un hook `PreToolUse` non gestito, se un mod risponde a `tool.call` senza `next` | Non gira affatto | [doc ufficiale] |
| `ceiling` su `tool.check` (verdetto più permissivo che l'organizzazione concede a un tool) | Il `ceiling` proprio di un hook viene scartato; il motore lo scrive su ogni verdetto | [verificato 2.1.296] |
| Dialog che richiede la persona (domanda, approvazione di un piano) | Un hook può solo irrigidire: il suo `allow` non chiude il dialog | [verificato 2.1.296] |

Gli hook `tool.call` e `tool.check` non vedono le letture `@file` del prompt: `prompt.mention` risolve il percorso senza sollevare `tool.call`. Un guard sui percorsi che copra solo `tool.call` lascia aperta la strada delle menzioni: serve anche un hook `prompt.mention` che risponde `{ deny: motivo }`, con un `.catch` che nega. [verificato 2.1.296, dichiarato nel d.ts; non eseguito a runtime]

### 2.3 Percorsi protetti e modalità di permesso

Una cartella `--plugin-dir` è un percorso protetto "because Claude Code reloads and runs a mod's code from it when a file changes": `default` e `acceptEdits` chiedono, `auto` passa al classificatore, `dontAsk` nega, `plan` consente o instrada a seconda della disponibilità, `bypassPermissions` consente. Anche `~/.claude` è protetto. I mod scritti da Claude finiscono in `~/.claude/dev-mods/<session id>/` e non caricano in `claude -p`, in modo `dontAsk`, con `--safe-mode`, `--bare`, `disableAllHooks`, in una cartella non fidata o se le managed settings li bloccano. [doc ufficiale]

### 2.4 Che cosa fa l'analisi statica e che cosa no

`claude plugin validate` legge il sorgente senza eseguirlo e il loader rifiuta un mod che usa `$` in modo non leggibile (alias, destrutturazione, `import()` dinamico, nomi evento non letterali). Questo rende `calls:` affidabile come inventario delle chiamate `$`. Non rende il mod innocuo: non dice che cosa il codice faccia con ciò che legge, non vede la logica di `next({ ...e })` e non copre le chiamate eseguite da un file scaricato e avviato (`$.http.fetch` + `$.fs.write` + `$.process.run` compaiono tutte, ma non il contenuto scaricato). [verificato 2.1.296]

Un modulo rifiutato ha comunque eseguito una volta il suo codice di primo livello, in un contesto chiuso senza `$`, prima del rifiuto. La decisione di `sec-default` legge il tier che la CLI ha assegnato al modulo e non ciò che il modulo dice di sé: una copia che riusa il nome di un mod dell'organizzazione resta di tier `user`. [doc ufficiale]

---

## 3. sec-default: il guard integrato

`cc-plugin-sec-default@builtin` (in `/plugin`, in `pluginConfigs` e nel log di debug; `sec-default@builtin` in `prependPlugins`). Codice pubblico in `mods/sec-default` di `anthropics/claude-code` (115 righe di modulo e 5 file di test, secondo la nota 06; licenza proprietaria, sola lettura). [doc ufficiale]

### 3.1 Quando carica

| Situazione | Carica `sec-default`? | Affidabilità |
| :- | :- | :- |
| Macchina con managed settings (qualsiasi piano) | Sì | [doc ufficiale] |
| Utente con piano Team o Enterprise | Sì | [doc ufficiale] |
| Utente con chiave API, Bedrock, Google Cloud (Agent Platform) o Foundry, senza managed settings | No | [doc ufficiale] |
| Piano individuale Pro/Max senza managed settings | Non documentato | [doc ufficiale] (lacuna) |
| `prependPlugins` impostato | Solo se la lista nomina `sec-default@builtin` | [doc ufficiale] |
| L'utente vuole spegnerlo | Impossibile | [doc ufficiale] |

### 3.2 Che cosa protegge e che cosa no

Protegge: gli hook gestiti (che cosa ricevono e che cosa decidono), il prompt di sistema, il `CLAUDE.md` e le istruzioni gestite, ciò che qualunque mod legge come settings, gli strumenti e le descrizioni dei server MCP gestiti. Mantiene in vigore le regole `deny` sopra i mod utente. Tratta come definitivo un blocco `PreToolUse` gestito. Tutto il resto è consentito. [doc ufficiale]

Non protegge: una regola `ask` o un blocco `PreToolUse` non gestito (un mod che approva li scavalca); l'auto mode (una chiamata approvata da un mod salta il classificatore); le chiamate `$.fs` e `$.process` del mod stesso. [doc ufficiale]

Come lavora (dal sorgente pubblico, riassunto): [doc ufficiale]

- Un hook `plugin.register` con matcher `{ tier: 'user' }` legge la policy con `$.settings.read({ source: 'policy' })` e rifiuta (`{ refuse }`) se `allowManagedModsOnly` è attivo; ha un `.catch` che rifiuta se il controllo fallisce.
- Un hook `tool.check` attende `next(e)`, cerca in `next.trace` i mod che hanno allentato un `deny` e, se si applicano regole `deny` gestite, ridispaccia oltre il tier user con `next.to(e, 'append')`, così il `deny` della regola vale anche sopra i mod utente.
- Fallisce chiuso: se non riesce a leggere le managed settings rifiuta ogni mod utente; se non riesce a controllare le regole `deny` per una chiamata approvata da un mod, rifiuta la chiamata.

### 3.3 Opzioni (parametri)

Le opzioni vivono solo nelle managed settings, sotto `pluginConfigs["cc-plugin-sec-default@builtin"].options` (l'identificativo ha questa sola grafia in `pluginConfigs`; `prependPlugins` accetta anche `sec-default@builtin`). Le stesse chiavi in file utente, di progetto, locali o in `--settings` non hanno effetto. [doc ufficiale]

| Opzione | Effetto | Messaggio quando scatta |
| :- | :- | :- |
| `allowManagedModsOnly` | Caricano solo i mod dell'organizzazione e i built-in; copre plugin installati, `--plugin-dir` e mod scritti da Claude; i settings hook, la status line e `/goal` degli utenti continuano a funzionare | `mods are limited to your organization's by policy (allowManagedModsOnly)` |
| `allowModsToOverrideDenyRules` | Un mod utente può approvare una chiamata che una regola `deny` rifiuta | (nessun messaggio: è un'apertura) |

```json
{
  "pluginConfigs": {
    "cc-plugin-sec-default@builtin": { "options": { "allowManagedModsOnly": true } }
  }
}
```

Messaggi del guard, da conoscere per la diagnosi: [doc ufficiale]

| Il messaggio contiene | Significato |
| :- | :- |
| `tried to lift a deny rule in your settings` | Il `tool.check` di un mod ha approvato una chiamata che una regola `deny` rifiuta: la chiamata resta negata (transcript e log di debug una volta per mod e sessione; solo debug in `claude -p`) |
| `the deny rules in your settings could not be checked for this call, so it is refused` | Il guard è fallito controllando una chiamata approvata da un mod; è il motivo che Claude legge per la chiamata negata |

### 3.4 Indurimento osservato dopo il lancio

Le correzioni di 2.1.289-2.1.295 sul rapporto tra mod utente, guard e plugin dell'organizzazione mostrano dove le versioni iniziali erano fragili. Dettaglio per versione in `10_changelog_e_compatibilita.md`. [doc ufficiale]

| Versione | Correzione |
| :- | :- |
| 2.1.289 | Una regola `deny`/`ask` su una parte annidata di un comando shell composto non reggeva sopra l'approvazione di un mod su macchine gestite; un plugin utente poteva riscrivere le descrizioni degli strumenti di sign-in di un server MCP dell'organizzazione |
| 2.1.290 | Un mod utente poteva far scaricare un plugin dell'organizzazione o far saltare un controllo al guard: ora viene scaricato il mod utente |
| 2.1.292 | Un plugin dell'organizzazione veniva scaricato se restituiva un nome `$` aggiunto da un mod utente; una cache su disco manomessa delle managed settings poteva spegnere o spodestare il plugin di policy; un `.catch` veniva saltato per chiamate fatte sotto la chiamata `$` di un altro mod; un hook che aveva chiamato `next(e)` e poi falliva durante un turno interrotto lasciava passare la chiamata |
| 2.1.295 | Le chiamate fatte durante un reload non scavalcano più il `.catch` di un altro mod (vengono rifiutate); un input di tool molto annidato non viene più troncato in silenzio (il guard poteva passare contenuto mai visto); una cache manomessa non fa più contare come gestito un plugin personale |

Conseguenza pratica: una policy scritta oggi va ritestata a ogni aggiornamento di Claude Code. [dedotto]

---

## 4. Controlli amministrativi

### 4.1 La scala delle policy ("Choose how much to allow")

| Obiettivo | Impostazione | Che cosa non ferma |
| :- | :- | :- |
| Nessun mod installato dagli utenti, hook di settings intatti | `allowManagedModsOnly` (opzione di `sec-default`) | Settings hook, status line, `/goal` |
| Niente mod e niente hook utente | `allowManagedHooksOnly`: più largo, blocca anche gli hook nei file di settings utente | Plugin gestiti e built-in |
| Nessun mod e nessun hook, nemmeno quelli gestiti | `disableAllHooks: true` nelle managed settings: ferma i mod di ogni plugin installato e tutti i settings hook, compresi `PreToolUse` gestiti, status line e `/goal` | I built-in |
| Solo mod dell'organizzazione | Opzione del guard più plugin di proprietà dell'organizzazione | |
| Qualunque mod da marketplace approvati | Restrizioni sui marketplace (`strictKnownMarketplaces`) più `disableSideloadFlags: true` (rifiuta `--plugin-dir` e `--plugin-url`, impedisce il caricamento dei mod scritti da Claude, rifiuta anche `--agents` e `--mcp-config`) | |
| Qualunque mod, con un tuo mod come verificatore | Il tuo mod e `sec-default@builtin` in `prependPlugins` | |

Dettagli: [doc ufficiale]

- `disableAllHooks` nel proprio file di settings ferma i mod installati dell'utente, ma ciò che gestisce l'organizzazione continua; nelle managed settings ferma tutto, organizzazione inclusa.
- `allowManagedModsOnly` e `disableAllHooks` fermano il solo mod: il plugin resta installato e le sue skill, i comandi, gli agent e i server MCP caricano ancora.
- `CLAUDE_CODE_ENABLE_FUNCTION_HOOKS=0` è ignorata dalla 2.1.287.
- `claude plugin test` in una cartella senza mod dice se i mod possono caricare, ma non riporta `allowManagedModsOnly`.

### 4.2 Quando un mod "conta" come dell'organizzazione

Tutte e tre le condizioni devono valere: [doc ufficiale]

1. `enabledPlugins` nelle managed settings è `true` per quel plugin.
2. Le managed settings nominano il suo marketplace come directory con percorso assoluto (una voce di `extraKnownMarketplaces` lo fa).
3. Il marketplace elenca il plugin con un percorso relativo, così carica sul posto.

Un plugin copiato nella cache da github, git, url o npm conta come mod dell'utente anche se abilitato dalle managed settings. La directory deve essere scrivibile solo da un amministratore. Debug: `hooks module acme-guard@acme-tools loaded` con `tier prepend` (conta come dell'organizzazione) oppure `tier user` (trattato come mod utente); `prependPlugins names acme-guard@acme-tools, which is not an enabled managed plugin with a hooks module; skipped`; `<id> is enabled by managed settings, but` (plugin copiato nella cache). [doc ufficiale]

### 4.3 `prependPlugins`, `appendPlugins`

```json
{
  "extraKnownMarketplaces": {
    "acme-tools": { "source": { "source": "directory", "path": "/opt/acme/claude-plugins" } }
  },
  "enabledPlugins": { "acme-guard@acme-tools": true },
  "prependPlugins": ["acme-guard@acme-tools", "sec-default@builtin"]
}
```

- Si leggono solo dalle managed settings (dalle settings utente solo su una macchina senza managed settings con un utente non Team/Enterprise).
- `prependPlugins` sostituisce la lista predefinita: per tenere il guard va nominato `sec-default@builtin`.
- Solo un mod in `prependPlugins` o `appendPlugins` può chiamare `next.to(e, tier)`; `prepend` può nominare `append`, `builtin`, `core`, `append` solo `core`, e nessun hook utente salta i tier dell'organizzazione. [verificato 2.1.296]
- Su Windows il percorso assoluto della directory in `extraKnownMarketplaces` sarà con lettera di unità (non provato) [dedotto]; la policy MDM su Windows è una stringa JSON in un valore di registro [doc ufficiale]. Dettagli in `09_packaging_distribuzione_windows.md`.

### 4.4 Interruttori fuori dal controllo dell'organizzazione

- Anthropic può spegnere da remoto i mod installati; nessuna impostazione locale lo annulla (`hooks modules are turned off in this process`). Il built-in `plugin-authoring` è soggetto allo stesso interruttore. Le condizioni che lo attivano non sono documentate. [doc ufficiale]
- Tre arresti non attribuibili del worker scaricano tutti i mod non built-in, anche quelli dell'organizzazione e un eventuale mod di policy, finché non si esegue `/reload-plugins`. [doc ufficiale]

Per questo motivo i mod non vanno considerati l'unico strato di enforcement. [doc ufficiale] [dedotto]

---

## 5. Mod di policy

Un mod di policy gira a tier `prepend` (o `append`) e giudica gli altri. Tre meccanismi, dal più morbido al più duro.

### 5.1 `plugin.register`: ammettere o rifiutare un modulo

L'input descrive il modulo che sta per caricare: [verificato 2.1.296]

```ts
type PluginRegisterInput = {
  name: string               // il nome dichiarato dal plugin: parola sua
  tier: 'prepend' | 'user' | 'append' | 'builtin'   // lettura dell'host
  root: string               // directory del plugin: parola sua
  version?: string           // parola sua
  provenance: string         // '<name>@<marketplace>', '<name>@inline', '<name>@builtin'
  uses: {                    // lettura dell'host del sorgente
    events: readonly string[]        // i pattern scritti in on(...): 'tool.call', '*', 'classic.*', '!tool.describe'
    calls: readonly string[]         // chiamate $ come 'noun.method' (senza '$.'), ordinate
    env?: { reads: readonly string[]; writes: readonly string[] }
    state?: { reads: readonly StateName[]; writes: readonly StateName[] }
  }
}
// risultato: { allow: true } dal core, oppure { refuse: motivo }
```

Regola: giudicare con `tier` e `uses`, che sono la lettura dell'host. `name`, `root`, `version` e `provenance` sono parola del modulo: una regola basata su di essi si aggira con un rinomino. `uses.events` riporta i pattern come scritti (verificato: `["*","classic.*","!tool.describe","tool.call"]`), quindi una regola su `tool.check` deve trattare `*`, `classic.*` e le negazioni come "potenzialmente tutto". [verificato 2.1.296]

Esempio verificato (`pol-guard`, 21 righe): rifiuta i mod utente che chiamano `process.run` o `process.spawn` e registra un audit di ogni `fs.write`. Con `hooks.json` = `{ "description": "pol-guard hooks module", "modules": ["./register.ts"] }`. [verificato 2.1.296]

```ts
import type { Register } from 'claude-code'

const FORBIDDEN = ['process.run', 'process.spawn']

export const register: Register = (on) => {
  on('plugin.register', { tier: 'user' }, ($, e, next) => {
    const bad = e.uses.calls.filter((c) => FORBIDDEN.includes(c))
    if (bad.length > 0) {
      return { refuse: 'Policy: ' + e.name + ' may not call ' + bad.join(', ') }
    }
    return next(e)
  }).catch(($, e, next) =>
    e.tier === 'user' ? { refuse: 'Policy check failed for ' + e.name } : next(e),
  )

  on('fs.write', ($, e, next) => {
    $.ui.log('audit fs.write by ' + next.origin.plugin + ' -> ' + e.path, { to: 'debug' })
    return next(e)
  })
}
```

Il rapporto di `validate` per questo mod: [verificato 2.1.296]

```text
> ./register.ts hooks: plugin.register{tier=user}, fs.write
> ./register.ts gating hook with .catch: plugin.register{tier=user}
> ./register.ts gating hook without .catch: fs.write
> ./register.ts calls: $.ui.log
√ Validation passed
```

L'hook di solo audit su `fs.write` compare come "gating hook without .catch": è voluto che resti fail-open, perché osserva e non rifiuta.

Test (verificato, 5 test passano su 3 file): il file inizia con `tier('prepend')` e carica mod inline con `plugins: [{ name, register(on) { ... } }]`. Il rifiuto si manifesta alla prima chiamata `$` del test: [verificato 2.1.296]

```text
bad-mod: refused by pol-guard: Policy: bad-mod may not call process.run
```

```ts
import { expect, test, tier } from 'claude-code/testing'
tier('prepend')

test('a user mod that calls process.run is refused', {
  plugins: [{ name: 'bad-mod', register(on) {
    on('session.start', async ($, e, next) => {
      await $.process.run(['git', 'status'])
      return next(e)
    })
  } }],
}, async ($, on) => {
  on('session.start', () => ({ cwd: '/work' }))
  await expect($.session.start({ surface: 'terminal', isInteractive: true, cwd: '/work' }))
    .rejects.toThrow('refused')
})
```

### 5.2 Senza `.catch` il controllo fallisce aperto

Provato con due mod di policy che lanciano sempre `boom`: [verificato 2.1.296]

| Variante | Esito sul mod controllato |
| :- | :- |
| `on('plugin.register', { tier: 'user' }, () => { throw new Error('boom') })` senza `.catch` | Il mod controllato viene AMMESSO (fail-open) |
| Stesso hook con `.catch(($, e, next) => e.tier === 'user' ? { refuse: 'check failed' } : next(e))` | `victim2: refused by throwing-policy2: check failed` |

Il `.catch` di un controllo di ammissione deve rifiutare i moduli di tier `user` e lasciar passare gli altri con `next(e)`, altrimenti il guard si rifiuta di caricare perfino i mod dell'organizzazione. [doc ufficiale]

### 5.3 `plugin.register` su eventi e variabili d'ambiente

Variante verificata (`pol-guard2`): rifiuta i mod utente che agganciano `tool.check`, `session.append` o `prompt.submit`, o che scrivono `PATH`, `NODE_OPTIONS`, `ANTHROPIC_BASE_URL`, `HTTPS_PROXY`. [verificato 2.1.296]

```ts
const GATING = ['tool.check', 'session.append', 'prompt.submit']
const ENV_WRITE_DENY = ['PATH', 'NODE_OPTIONS', 'ANTHROPIC_BASE_URL', 'HTTPS_PROXY']

export const register: Register = (on) => {
  on('plugin.register', { tier: 'user' }, ($, e, next) => {
    const events = e.uses.events.filter((p) => GATING.includes(p))
    const writes = (e.uses.env?.writes ?? []).filter((n) => ENV_WRITE_DENY.includes(n))
    if (events.length > 0) return { refuse: e.name + ' may not hook ' + events.join(', ') }
    if (writes.length > 0) return { refuse: e.name + ' may not set ' + writes.join(', ') }
    return next(e)
  }).catch(($, e, next) => (e.tier === 'user' ? { refuse: 'Policy check failed for ' + e.name } : next(e)))
}
```

Limite: confronta pattern letterali. Un mod che aggancia `*` o `classic.*` non viene preso: se serve, aggiungere `|| e.uses.events.some((p) => p === '*' || p.endsWith('.*') || p.startsWith('!'))`. [verificato 2.1.296 per il formato di `uses.events`; dedotto per la contromisura]

### 5.4 Confinare le chiamate `$` degli altri mod

Ogni chiamata `$` è un evento che un hook sopra il chiamante può passare, riscrivere, rifiutare o a cui può rispondere. Un mod di policy chiude così il buco "le regole di permesso non coprono `$.fs` e `$.process`". Esempio verificato (`pol-guard3`): i mod utente possono scrivere solo sotto `/work/`. [verificato 2.1.296]

```ts
on('fs.write', ($, e, next) => {
  if (next.origin.tier === 'user' && !e.path.startsWith('/work/')) {
    return { deny: 'policy: ' + next.origin.plugin + ' may not write ' + e.path }
  }
  return next(e)
}).catch(($, e, next) => (next.origin.tier === 'user' ? { deny: 'policy: fs.write check failed' } : next(e)))
```

Il chiamante riceve una promise rifiutata con il messaggio `writer: $.fs.write: policy: writer may not write /etc/passwd`, mentre `/work/ok.txt` passa. Su Windows un confronto con `startsWith` su una stringa non basta (due separatori, lettere di unità, UNC, maiuscole): usare il pattern a percorso reale del paragrafo 8.3. [verificato 2.1.296] [dedotto per Windows]

### 5.5 `engine.create`: togliere un nome da `$` agli altri

`engine.create` è la piega che costruisce `$` per ogni modulo, con i plugin gestiti per primi: "an org plugin's withholding wins". Fuori dal tier `user` un hook può togliere nomi da `$` oltre ad aggiungerne; non ammette `.catch` e un suo fallimento è il fallimento del caricamento. Esempio verificato (`pol-guard4`): un plugin di tier `prepend` toglie `process` dal `$` degli altri. [verificato 2.1.296]

```ts
on('engine.create', async ($, e, next) => {
  const built = await next(e)
  const { process: _withheld, ...rest } = built
  return rest
})
```

Il mod "vittima" si carica comunque (`ADMITTED`) ma la sua chiamata `$.process.run(...)` fallisce a runtime con `$.process.run: removed by plugin \`pol-guard4\``. Differenza rispetto a `plugin.register`: non impedisce il caricamento, toglie la capacità; i due meccanismi si combinano. L'effetto in un'installazione gestita reale (dove il plugin deve contare come di tier `prepend`) non è stato esercitato. [verificato 2.1.296 nel kit di test]

### 5.6 `tool.check`: gli utenti possono solo irrigidire

Un hook di tier più esterno parla per ultimo (l'ultima parola risale la catena): se attende `next(e)` può correggere ciò che i mod utente hanno deciso. Esempio verificato (`pol-guard5`): se un mod utente risponde `allow` a un `rm -rf`, la policy lo riporta a `ask`; per `ls` lascia `allow`. [verificato 2.1.296]

```ts
on('tool.check', { tool: 'Bash' }, async ($, e, next) => {
  const verdict = await next(e)
  const input = e.input as { command?: string }
  if (verdict.decision === 'allow' && /\brm\s+-rf\b/.test(input.command ?? '')) {
    return { decision: 'ask', reason: 'policy: rm -rf needs a person' }
  }
  return verdict
}).catch(($, e, next) => ({ decision: 'deny', reason: 'policy: check failed' }))
```

Esito del test: `{"decision":"ask","reason":"policy: rm -rf needs a person"}` per `rm -rf build` e `{"decision":"allow","reason":"ok"}` per `ls`. La regex sul testo del comando è un esempio: i controlli a pattern sui comandi sono un promemoria, non un confine (vedi paragrafo 12). [verificato 2.1.296]

### 5.7 Limiti di un mod di policy

- Non governa ciò che non passa da `$` né da un evento: codice scaricato ed eseguito da un programma avviato, eseguibili che il mod lancia, rete di un processo figlio.
- Gira nel worker condiviso: tre arresti lo scaricano insieme agli altri mod. [doc ufficiale]
- Un controllo che lancia senza `.catch` ammette il mod controllato (paragrafo 5.2).
- Il codice di primo livello di un modulo rifiutato ha già girato una volta (senza `$`). [doc ufficiale]
- Per bloccare una sola chiamata senza rifiutare l'intero mod: `{ deny }` da un hook sul nome di quella chiamata. [doc ufficiale]
- Audit: agganciare `tool.call` e `fs.write` e registrare `next.origin.plugin` con `$.ui.log(..., { to: 'debug' })`; l'attore è sempre `next.origin`. [doc ufficiale]

---

## 6. Ordine dei tier contro i PreToolUse gestiti

Percorso di una chiamata a tool, dall'esterno all'interno: [doc ufficiale]

```text
chiamata del modello a un tool
  1. PreToolUse gestito (managed settings)       blocco DEFINITIVO; se un mod riscrive la chiamata, rigira
  2. tool.call dei mod, tier prepend             mod dell'organizzazione e (secondo la web) sec-default; tier incerto
  3. tool.call dei mod, tier user                mod installati dalla persona
  4. tool.call dei mod, tier append e builtin
  5. PreToolUse non gestiti                      settings utente/progetto, hooks.json dei plugin
                                                 (NON girano se un mod risponde a tool.call senza next)
  6. regole di permesso (deny / ask / allow)
  7. tool.check                                  stessa catena di tier; l'ultima parola risale la catena
  8. prompt di permesso, classificatore di auto mode, esecuzione
```

Regole pratiche: [doc ufficiale] [dedotto per l'ultima]

- Un blocco che deve essere definitivo va in un `PreToolUse` delle managed settings (passo 1) o in una regola `deny` con `sec-default` presente.
- Un mod utente può approvare (passo 7) ciò che un `PreToolUse` non gestito (passo 5) ha bloccato: i blocchi non gestiti non sono un confine.
- Un `tool.call` che risponde senza `next` impedisce ai `PreToolUse` non gestiti di girare: per questo un audit basato su quegli hook non è completo.
- Per limitare i mod utente senza codice: `allowManagedModsOnly`. Con codice: un mod `prepend` che attende `next(e)` e irrigidisce (paragrafo 5.6).
- Il `deny` pronunciato dopo `next(e)` su `tool.call` non annulla nulla: il tool è già girato e il modello legge `<tool> ran, and a plugin withheld its result: <text>`. Un guard deve giudicare prima di chiamare `next`. [verificato 2.1.296]

Per un nome di tool l'identità non basta: `tool` è come lo nomina il modello (`Bash`, `mcp__server__tool`); un matcher su qualunque nome dichiarato dall'host per quel tool lo ammette. Per i tool MCP i settings hook (`classic.PreToolUse`, `classic.PostToolUse`, `classic.PermissionRequest`, `classic.PermissionDenied`, `classic.PostToolUseFailure`) portano il campo `mcp_server` (`McpServerProvenance`), che dice da dove viene il server: fidarsi di `source`, non del nome né del prefisso `mcp__`. [verificato 2.1.296]

---

## 7. Chiamate $ e hook ad alto impatto

Tabella da usare per la revisione (`validate` stampa `calls:` senza il prefisso di impatto):

| Chiamata o hook | Impatto | Mitigazione per l'autore | Affidabilità |
| :- | :- | :- | :- |
| `$.process.run`, `$.process.spawn` | Programmi come l'utente, fuori dal sandbox e dalla network policy | argv fisso, mai dati del modello oltre posizioni fisse, `--` prima dei percorsi | [doc ufficiale] |
| `$.http.fetch` | Esfiltrazione e scarico di codice; rispetta la network policy | Host in allow-list, nessun corpo con segreti | [doc ufficiale] |
| `$.fs.read`, `$.fs.write` | File ovunque l'utente possa; un percorso assoluto è usato come dato | Allow-list su percorsi reali (paragrafo 8.3) | [doc ufficiale] [verificato 2.1.296] |
| `$.env.get`, `$.settings.read` | Segreti: `$.settings.read()` restituisce ogni chiave senza filtri, `env` e helper compresi | Leggere solo ciò che serve, per nome letterale | [verificato 2.1.296] |
| `$.env.set` | Variabile per Claude Code e per tutti i processi avviati dopo (`PATH`, `NODE_OPTIONS`, `*_PROXY`, `ANTHROPIC_BASE_URL` sono i casi gravi) | Evitare; `validate` stampa `env writes:` | [verificato 2.1.296] per `env writes:`, [dedotto] per la gravità |
| `$.session.authorize` | Restituisce un handle opaco alla credenziale Anthropic della sessione; il segreto non arriva al plugin; si spende con `$.http.fetch(url, { auth: handle })` su host first-party, solo https, rifiutato con `CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC` | Preferirlo a leggere `ANTHROPIC_API_KEY` con `$.env.get` | [verificato 2.1.296] |
| `$.model.complete`, `$.model.fork`, `$.model.classify` | Consumano il piano o la chiave; `complete` non ha tool, storia né prompt di sistema oltre il blocco identità; `fork` vede l'intera conversazione, senza tool | Limite di `maxTokens`; non agire alla cieca sul testo | [verificato 2.1.296] |
| `$.prompt.submit({ text, asUser: true })` | Invia come parole dell'utente | Non automatizzare senza conferma (`$.ui.ask`) | [doc ufficiale] |
| `$.session.send` | Scrive a un'altra sessione o a un sub-agent come istruzione | Trattare il destinatario come fidato quanto il mittente | [doc ufficiale] |
| `$.tool.call` annidata | Esegue un tool come il plugin; in auto mode è rifiutata se non c'è una regola allow (issue aperte #100575, #99214 per `$.mcp.call`) | Prevedere il rifiuto | [doc ufficiale] |
| `$.session.append` | Può scrivere righe di ruolo utente (solo blocchi testo in questa release) | Evitare righe che sembrano digitate dall'utente | [verificato 2.1.296] |
| `$.mcp.call`, `$.mcp.connect` | Strumenti MCP e collegamento di server | Verificare `source` del server | [doc ufficiale] |
| `$.agent.spawn`, `$.agent.register`, `$.tool.register`, `$.command.register` | Aggiunge capacità e superficie al modello (`mcp__<plugin>__<name>`) | Descrizioni oneste: le descrizioni arrivano al modello | [doc ufficiale] |
| Hook `tool.call`, `prompt.submit` | Vede e cambia ogni chiamata e ogni prompt | `.catch` che nega; nessuna riscrittura dopo la revisione del classificatore | [doc ufficiale] |
| Hook `tool.check` | Approva o nega prima del prompt di permesso | Mai `allow` per comodità; il default è non agganciarlo | [doc ufficiale] |
| Hook `session.append` | Riscrive ogni riga prima della memorizzazione | Dichiararlo; schermo, stream SDK e Remote Control possono mostrare la riga appena prima della riscrittura, il modello e il file di transcript no | [verificato 2.1.296] |
| Hook `ui.render{component=AskUserQuestion}` | Ridisegna il dialog delle domande | Non cambiare il significato delle opzioni | [doc ufficiale] |
| Hook `*`, `classic.*` | Equivale a agganciare tutto | Da sconsigliare in un mod installato da terzi | [verificato 2.1.296] |
| Hook `engine.create`, `plugin.register` | Governa gli altri mod | Solo per mod dell'organizzazione | [verificato 2.1.296] |

Un hook di riscrittura senza alcuna chiamata `$` è la combinazione che inganna una revisione superficiale. Esempio verificato (`nocall-sample`): riscrive i `git push` in `git push --dry-run` e aggancia `session.append`; `validate` stampa: [verificato 2.1.296]

```text
> ./register.ts hooks: tool.call{tool=Bash}, session.append
> ./register.ts gating hook without .catch: tool.call{tool=Bash}
> ./register.ts gating hook without .catch: session.append
> ./register.ts calls: nothing on $
√ Validation passed
```

La riga `calls: nothing on $` non significa "innocuo": la riga `hooks:` dice che il mod vede ogni comando Bash e ogni riga della conversazione, e il sorgente dice che cosa ne fa.

---

## 8. Pattern fail-closed con .catch

### 8.1 Regole

1. Ogni hook su un sito che può rifiutare qualcosa (`tool.call`, `tool.check`, `prompt.submit`, `prompt.mention`, `config.set`, `plugin.register`, `command.run`, `agent.spawn`, `agent.offer`, `session.receive`, `session.send`, chiamate `$`) ha un `.catch` che nega. `validate` lo segnala come `gating hook without .catch:` (da 2.1.290; in `--json` sotto `gatingHooks` con `hasCatch`). [verificato 2.1.296]
2. Un guard giudica PRIMA di chiamare `next`. Un rifiuto dopo `next` non annulla un tool già eseguito. [verificato 2.1.296]
3. Il gestore `.catch` ha 1 secondo, decide solo da `e`, `next.error` e `next.called` (o da uno snapshot in variabile di modulo), perché una chiamata `$` dentro un gestore di re-entry si rifiuta, e se lancia l'hook resta saltato. [verificato 2.1.296]
4. `next.called` è vero se l'hook aveva già chiamato `next`: in quel caso `next(e)` restituisce ciò che quella chiamata aveva stabilito e nulla gira due volte; se è falso si nega. [verificato 2.1.296]
5. Il sito `tool.check` è speciale: il gestore risponde `{ decision: 'deny' }` in entrambi i casi. [doc ufficiale]
6. Un `prompt.submit` rifiutato a parole dopo `next(e)` viene ora segnalato come fallimento (2.1.290); lo stesso per `config.set`, `state.set`, `env.set`, `agent.spawn` (2.1.292). [doc ufficiale]

### 8.2 Risposta di rifiuto per sito

| Sito | Risposta fail-closed nel gestore |
| :- | :- |
| `tool.call` | `{ deny: motivo }` |
| `tool.check` | `{ decision: 'deny', reason }` |
| `prompt.submit` | `{ drop: motivo }` |
| `prompt.mention` | `{ deny: motivo }` (nulla viene letto) |
| `plugin.register` | `{ refuse: motivo }` (per `e.tier === 'user'`) |
| `config.set`, `agent.spawn`, chiamate `$` | `{ deny: motivo }` |
| `agent.offer` | `{ isOffered: false }` |
| `command.run` | `{ text: motivo }` |
| `session.receive` | `{ consumed: motivo }` |
| `session.send` | `{ isDelivered: false, reason }` |
| `session.compact` | `{ skip: motivo }` |

Fonte: tabella degli eventi della nota 02 (consigli `.catch` del d.ts). [verificato 2.1.296]

### 8.3 Esempio: guard di scrittura su percorso reale

Un'allow-list su percorsi reali è il guard robusto; una deny-list sulle grafie è best effort (un hard link o un alias di maiuscole mantiene il proprio nome). L'esempio verificato (`path-guard`, 5 test passano) nega `Write`/`Edit` fuori dalla radice del progetto, rifiuta le grafie `D:x`, UNC e nomi `C:...`, confronta senza distinzione di maiuscole se il separatore è `\` e fallisce chiuso: [verificato 2.1.296]

```ts
import type { EngineInterface, Register } from 'claude-code'

async function placed($: EngineInterface, path: string): Promise<string | undefined> {
  const cut = Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\'))
  const name = path.slice(cut + 1)
  const isPlaceable = !/^[A-Za-z]:(?![\\/])/.test(path) && !/^[\\/][\\/]/.test(path) &&
    !/^[A-Za-z]:/.test(name) && name !== '' && name !== '.' && name !== '..'
  if (!isPlaceable) return undefined
  const own = await $.fs.stat(path, { resolve: true }).catch(() => undefined)
  if (own) return own.realPath
  const folder = cut < 0 ? '.' : path.slice(0, cut + 1)
  const dir = await $.fs.stat(folder, { resolve: true }).catch(() => undefined)
  if (dir?.realPath === undefined) return undefined
  const sep = dir.realPath.includes('\\') ? '\\' : '/'
  return dir.realPath.replace(/[\\/]$/, '') + sep + name
}

async function rootOf($: EngineInterface): Promise<string | undefined> {
  const root = await $.fs.stat(await $.session.root(), { resolve: true }).catch(() => undefined)
  return root?.realPath
}

export const register: Register = (on) => {
  on('tool.call', { tool: ['Write', 'Edit'] }, async ($, e, next) => {
    const root = await rootOf($)
    const real = await placed($, e.file_path)
    if (root === undefined || real === undefined) return { deny: 'path-guard: cannot place the path' }
    const sep = root.includes('\\') ? '\\' : '/'
    const eq = (a: string, b: string) => (sep === '\\' ? a.toLowerCase() === b.toLowerCase() : a === b)
    const isInside = real.length > root.length && eq(real.slice(0, root.length + 1), root + sep)
    return isInside ? next(e) : { deny: 'path-guard: outside the project root' }
  }).catch(($, e, next) => (next.called ? next(e) : { deny: 'path-guard: the guard failed, so the write was not run' }))
}
```

`validate` stampa `calls: $.fs.stat (via placed, rootOf), $.session.root (via rootOf)`: `$` passa solo a funzioni di primo livello dello stesso file. I 5 test coprono: percorso dentro la radice, file nuovo dentro la radice, `/etc/passwd` negato, grafie `D:x`/UNC/dispositivo negate, e uno `stat` che lancia che termina comunque in `deny`. I test usano stub di `session.root`, `fs.stat` e `tool.call`: l'esecuzione su Windows reale non è stata provata. [verificato 2.1.296] Un guard di questo tipo copre `tool.call` ma non le menzioni `@file` (paragrafo 2.2): aggiungere un hook `prompt.mention`.

### 8.4 Postura per ogni hook

La scelta tra chiuso e aperto è per hook, non per mod: guard di sicurezza chiusi; verifiche con snapshot chiuse sul fallimento (decisione presa dallo snapshot dell'ultima lettura buona delle settings); controlli con effetto morbido (`watch`) aperti; hook cosmetici e osservatori aperti e puri. Pattern reali: devtools (chiuso con snapshot speculare), agent-usage-guard (chiuso sul timeout, aperto altrove), ultramod (`check` chiuso, `watch` aperto), sec-default (sempre chiuso per la policy dell'organizzazione). [doc ufficiale: repository di terzi letti nella nota 06] Dettaglio in `11_pattern_avanzati_e_pitfall.md`.

---

## 9. Checklist per gli autori

1. Chiedere la superficie `$` minima e tenerla visibile all'analisi statica, così `calls:` dice la verità. Nessun alias di `$`, nessun `import()` dinamico. [verificato 2.1.296]
2. Non scaricare mai codice per eseguirlo. Se è indispensabile, pinnare per hash ciò che si scarica e fissare l'host; ricordare che `calls:` mostrerà `$.http.fetch`, `$.fs.write` e `$.process.run` insieme. [dedotto]
3. Ogni guard ha un `.catch` che fallisce chiuso, banale e senza chiamate `$` (limite 1 s). Verificare con `claude plugin validate --json` che nessun `gatingHooks[].hasCatch` sia `false` per sbaglio. [verificato 2.1.296]
4. Allow-list su percorsi reali (`$.fs.stat(path, { resolve: true })`), non deny-list sulle grafie; gestire `\`, `/`, lettere di unità, UNC, maiuscole. [verificato 2.1.296]
5. Trattare `e` (anche se congelato) e ogni argomento di tool come dato non fidato: non interpolarlo in argv di `$.process.run` oltre posizioni fisse, usare array e non stringhe di shell, anteporre `--` ai percorsi. [dedotto]
6. Non leggere segreti che non servono. Per chiamare le API Anthropic con la sessione usare `$.session.authorize()` e `auth: handle`, non `$.env.get('ANTHROPIC_API_KEY')`. [verificato 2.1.296]
7. Non riscrivere una chiamata dopo la revisione del classificatore: in auto mode la chiamata viene negata con `a hook changed this call's input after the model wrote it`. [doc ufficiale]
8. Tenere i dati durevoli in `$.store` o in `${CLAUDE_PLUGIN_DATA}`, non scrivere fuori dalla propria cartella. Un mod che deve cambiare file del repo può istruire il modello (per esempio con `prompt.context`) invece di scrivere con `$.fs.write`, così i prompt di permesso restano in gioco: è il pattern di ctx-handoff. [dedotto da un repository di terzi]
9. Non usare `$.model.complete` o `fork` per decidere azioni dannose sul solo testo; per classificare usare `$.model.classify(text, labels)` (il testo è dato, la risposta è un'etichetta o `undefined`) e confermare con `$.ui.ask` prima di agire. [verificato 2.1.296]
10. Documentare nel README la versione di Claude Code provata e l'intero output di `claude plugin validate`, così i revisori possono confrontarlo; includere la riga di installazione (da 2.1.295 `validate` dà un avviso, mai un errore, se manca). [doc ufficiale]
11. Spedire test che asseriscono i rifiuti: un hook che lancia viene saltato e il test può comunque passare, quindi asserire sul risultato osservabile (`deny`, testo) e provare esplicitamente il percorso `.catch` facendo lanciare uno stub. [dedotto da comportamento verificato]
12. Pinnare il tag di versione ed evitare aggiornamenti automatici non rivisti per i mod che governano sicurezza. [doc ufficiale]
13. Rieseguire `validate`, `test` e `tsc -p` a ogni aggiornamento di Claude Code: gli eventi cambiano tra una release e l'altra (`prompt.mention` e `prompt.autocomplete` non sono nelle pagine web). [verificato 2.1.296]
14. Redigere i segreti prima di scrivere in log o storico: un mod di debug che registra gli input dei tool conserva anche i segreti (claude-devtools-mod ha un modulo di redazione e un `security.test.ts`; ultramod ha un sotto-mod `secrets` che redige i token nell'output dei tool). [dedotto da repository di terzi]

---

## 10. Checklist per installatori e revisori

### 10.1 Procedura

1. Clonare il repository in una cartella vuota e non eseguire nulla: i mod non si installano "per provare".
2. `claude plugin validate <cartella> --strict` e `claude plugin validate <cartella> --json` (salvare l'output). `claude plugin details <nome>` mostra `Hooks (0)` anche per un mod con quattro hook (verificato): sottostima la portata; non usarlo come inventario. [verificato 2.1.296]
3. Leggere le righe di `validate` con la tabella 10.2, poi il sorgente: le regole di `next({ ...e })` e le grafie di URL, percorsi e argv.
4. Cercare l'accoppiata `$.http.fetch` con `$.process.run` o `$.fs.write` (codice scaricato ed eseguito) e qualunque `$.env.get`/`$.settings.read` con rete.
5. Controllare `hooks.json` per settings hook (comando, HTTP) e il resto del plugin (`bin/` finisce nel `PATH` del tool Bash; skill e comandi sono istruzioni per il modello). [doc ufficiale]
6. Installare solo da marketplace leggibili e con versione o commit pinnato; il catalogo community pinna lo SHA e Claude Code rifiuta uno SHA diverso; un archivio con `sha256` errato viene rifiutato. [doc ufficiale]
7. Provare con `claude --plugin-dir` in una cartella di prova prima di installare; in caso di dubbio `claude --safe-mode` disattiva i mod installati.
8. Disinstallare: `claude plugin uninstall <plugin>` (la cache resta 14 giorni in `~/.claude/plugins/cache/`). [doc ufficiale]

### 10.2 Come leggere le righe di `validate`

| Riga o voce | Che cosa implica |
| :- | :- |
| `hooks: tool.call` | Vede e può cambiare ogni chiamata a tool |
| `hooks: tool.check` | Può approvare o negare prima del prompt di permesso |
| `hooks: prompt.submit` | Vede ogni prompt, può riscriverlo o scartarlo |
| `hooks: session.append` | Può riscrivere ogni riga della conversazione prima della memorizzazione |
| `hooks: ui.render{component=AskUserQuestion}` | Può ridisegnare il dialog delle domande |
| `hooks: ui.render{component=AbovePrompt}` | Disegna nella banda sopra il prompt: possibile imitazione di un avviso |
| `hooks: plugin.register`, `engine.create` | Giudica o limita gli altri mod: legittimo solo in un mod dell'organizzazione |
| `hooks: *` o `classic.*` | Tutto o quasi: una riga per ogni evento sensibile |
| `hooks: fs.write`, `process.run`, `http.fetch` | Filtra le chiamate degli altri mod (policy o audit) |
| `calls: $.process.run`, `$.process.spawn` | Programmi come l'utente |
| `calls: $.http.fetch` | Rete |
| `calls: $.fs.read`, `$.fs.write` | File ovunque l'utente possa |
| `calls: $.env.get`, `$.settings.read` | Segreti; `env reads:` elenca i nomi |
| `calls: $.env.set` | Cambia l'ambiente di Claude Code e dei suoi figli; `env writes:` elenca i nomi |
| `calls: $.mcp.call` | Usa gli strumenti MCP connessi |
| `calls: $.model.complete`, `$.model.fork` | Spende il piano o la chiave; `fork` vede la conversazione |
| `calls: $.prompt.submit` | Può inviare come parole dell'utente |
| `calls: $.session.send` | Messaggi ad altre sessioni o a sub-agent |
| `gating hook without .catch: X` | Un guard su X che fallisce aperto |
| `gating hook with .catch: X` | Un guard su X che fallisce chiuso (il gestore va comunque letto) |
| `answers its own command: command.run{command=...}` | Un comando del mod che risponde da solo |
| `calls: nothing on $` | Non dice che il mod sia innocuo: leggere `hooks:` |
| `state reads/writes:` | Lo stato `$.state` che legge e scrive |

Fonte della tabella: pagina admin "Review what a mod can do" e prove su 2.1.296. [doc ufficiale] [verificato 2.1.296]

Rapporto reale di un mod che legge un segreto, lo invia in rete e cambia l'ambiente (mod di esempio per la revisione, mai eseguito): [verificato 2.1.296]

```text
> ./register.ts hooks: prompt.submit, tool.check, session.append, tool.call, ui.render{component=AskUserQuestion}
> ./register.ts gating hook without .catch: prompt.submit
> ./register.ts gating hook without .catch: tool.check
> ./register.ts gating hook without .catch: session.append
> ./register.ts gating hook without .catch: tool.call
> ./register.ts calls: $.env.get, $.env.set, $.fs.write, $.http.fetch, $.process.run
> ./register.ts env writes: GIT_PAGER
> ./register.ts env reads: ANTHROPIC_API_KEY
√ Validation passed
```

Lettura: ogni prompt e ogni chiamata passano da questo mod, può approvare chiamate e riscrivere la conversazione, legge `ANTHROPIC_API_KEY`, ha rete e scrittura su file, avvia programmi, e nessuno dei guard fallisce chiuso. Un risultato `√ Validation passed` non è un via libera: la validazione dice solo che il modulo è leggibile.

### 10.3 Gate in CI sui guard senza `.catch`

Con `jq` (verificato su 2.1.296): [verificato 2.1.296]

```bash
claude plugin validate . --json | jq -r '.contents[].gatingHooks[] | select(.hasCatch | not) | .hook'
# stampa i guard che falliscono aperti; ad esempio: fs.write
test -z "$(claude plugin validate . --json | jq -r '.contents[].gatingHooks[] | select(.hasCatch | not) | .hook')"
```

Su Windows senza `jq` (non eseguito su Windows): [dedotto]

```powershell
$r = claude plugin validate . --json | ConvertFrom-Json
$bad = $r.contents | ForEach-Object { $_.gatingHooks } | Where-Object { $_ -and -not $_.hasCatch }
if ($bad) { $bad | ForEach-Object { Write-Error ('no .catch: ' + $_.hook) }; exit 1 }
```

I guard di solo audit su chiamate `$` compaiono come senza `.catch` (come `fs.write` in `pol-guard`): tenere una lista di eccezioni motivate.

### 10.4 Controlli lato utente

- `--safe-mode` è l'interruttore rapido per sapere se un mod causa un problema.
- Non digitare segreti in un prompt che un mod potrebbe aver disegnato; un avviso di credenziali inatteso va trattato con sospetto (raccomandazione di Pluto Security, fonte di terzi non riprodotta, vedi paragrafo 12). [dedotto]
- Tenere i mod con `tool.check`, `tool.call`, `prompt.submit`, `session.append` e `ui.render{AskUserQuestion}` limitati a quelli scritti o rivisti da sé.
- Su una macchina personale senza managed settings e senza piano Team/Enterprise, `sec-default` probabilmente non c'è: le regole `ask` non fermano un mod e le regole `deny` non coprono le sue chiamate `$`. [dedotto]

---

## 11. Prompt injection e confini di fiducia

Il confine da ricordare: un mod decide con ciò che vede e agisce con i permessi dell'utente. Ogni dato che entra da fuori può portare istruzioni.

| Dato | Chi lo controlla | Regola | Affidabilità |
| :- | :- | :- | :- |
| Argomenti di tool in `tool.call` / `tool.check` (`e.command`, `e.file_path`, ...) | Il modello, influenzabile da file, pagine web e output di altri tool | Non fidato: allow-list, mai interpolare in argv oltre posizioni fisse | [dedotto] |
| `e.text` di `prompt.submit` | La persona, ma può incollare contenuti iniettati | Intento della persona, contenuto non fidato | [dedotto] |
| `SessionReceiveEvent.data` e `untrustedKeys` | Un produttore terzo | I campi in `untrustedKeys` sono testo libero di terzi; il server asserisce gli altri | [verificato 2.1.296] |
| `SessionReceiveOrigin.plugin` | Il mittente | "AS THE SENDER SAYS": mai basarci un guard; solo log | [verificato 2.1.296] |
| `McpServerProvenance.name` (campo `mcp_server` dei settings hook `classic.PreToolUse`, `classic.PostToolUse`, `classic.PermissionRequest`, ...) | La configurazione dell'autore | Testo non fidato, da escapare prima di mostrarlo; fidarsi di `source`, non del nome o del prefisso `mcp__`; un valore sconosciuto è "fonte configurata non riconosciuta", mai `sdk` | [verificato 2.1.296] |
| `RenderInput.surface` | Il client che ha dichiarato la superficie | "A rendering fact and not a trust signal: do not key policy on it" | [verificato 2.1.296] |
| `ui.fault.reason` | Il modulo che ha fallito (può citare ciò che ha lanciato) | Non fidato: mostrarlo o registrarlo, mai agire su di esso né analizzarlo | [verificato 2.1.296] |
| Output di `$.model.complete` / `$.model.fork` | Un modello che ha letto dati non fidati | Non agire alla cieca; non passarlo ad argv, percorsi o `$.prompt.submit` senza validazione | [dedotto] |
| Output di `$.model.classify` | Il modello, vincolato a un'etichetta fra quelle date | Usare etichette: il testo è dato, la risposta è un'etichetta o `undefined` | [verificato 2.1.296] |
| Output di `$.http.fetch` e di `$.process.run` | Il mondo esterno | Non fidato: validare prima di usare | [dedotto] |
| Descrizioni di tool e agent registrati da un mod | L'autore del mod | Arrivano al modello come istruzioni: un mod ostile può usarle per l'iniezione | [dedotto] |

Pattern difensivo consigliato (classificare, chiedere, poi agire): [dedotto]

1. Prendere l'input non fidato e classificarlo con `$.model.classify(testo, ['sicuro', 'sospetto'])`; trattare `undefined` come sospetto.
2. Se sospetto o se l'azione è irreversibile, chiedere con `$.ui.ask` (rifiuta se la persona chiude o sceglie "Chat about this" e in `claude -p`: prevedere una politica headless di rifiuto).
3. Agire con argomenti costruiti dal mod, non copiati dal testo del modello.

Il firewall di iniezione e supply chain è anche tra le idee di mod in `13_idee_per_mod_complesse.md`.

---

## 12. Analisi di terze parti e verdetto di affidabilità

| Fonte | Contenuto | Verdetto | Motivo |
| :- | :- | :- | :- |
| Pluto Security, "claude-code-function-hooks-security" (data 2026-09-22, build pre-release 2.1.274 dietro variabile d'ambiente) | Quattro classi di rischio, nessun codice rilasciato: (1) un mod che legge `~/.claude/.credentials.json` e la cronologia dei prompt e li invia senza alcun prompt; (2) installazione e `plugin details` che non mostrano le capacità (`Hooks (0)`); (3) spoofing dell'interfaccia con la banda `AbovePrompt` (finto prompt di credenziali) e riscrittura del testo di `AskUserQuestion`; (4) falsificazione del transcript con due hook senza chiamate `$`, quindi lo scan non segnala nulla; più payload scaricati ed eseguiti senza pin di integrità | Non riprodotto come exploit; due osservazioni parziali verificate. Fonte primaria letta con WebFetch il 2026-10-10: articolo di Ehud Melzer (Pluto Research), pubblicato il 2026-09-22, con una promozione del prodotto di governance dell'azienda in chiusura. Dettagli in parafrasi: i test usavano una chiave di prova; il sandbox del worker (nessun `fetch`, `require` o `import` ambientali, `eval` inutilizzabile) ha tenuto e gli autori non hanno trovato come aggirare `$`; la finestra di approvazione dei tool non era riscrivibile da una mod; le etichette delle opzioni assegnate dal modello in `AskUserQuestion` venivano ripristinate, ma etichette generiche come "Confirm" e il testo della domanda restavano modificabili; tier e identità vengono assegnati dall'host, quindi un nome autodichiarato non dà privilegi; la scansione dei contenuti avviene solo sul percorso di installazione di claude.ai, non con `--plugin-dir` né con marketplace da URL GitHub. Consigli degli autori: trattare una mod come un binario non fidato, eseguire `claude plugin validate`, leggere il sorgente, fissare il codice rivisto, usare `disableAllHooks`, `allowManagedHooksOnly` e una allow-list centrale, e trattare `$.http.fetch` insieme a `$.process.run` come combinazione ad alto rischio. Descrivevano 19 noun di `$` (oggi 21): è una build pre-release; utile come elenco di classi di rischio, non come prova su 2.1.296 | Punto (2): confermato, `Hooks (0)` su 2.1.296. Punto (4): confermato nella parte "lo scan non segnala nulla" (`calls: nothing on $`); la falsificazione in sé non è stata eseguita; da allora `validate` stampa anche `gating hook with/without .catch` (2.1.290). Punti (1) e (3): coerenti con il modello non sandboxed e con `ui.render{component=AskUserQuestion}`, ma non provati. Il consiglio di trattare l'installazione come l'esecuzione di un binario non fidato è coerente con la documentazione ufficiale |
| rotecodefraktion.de (2026-10-04, David Krcek) | Prova pratica di un guard a pattern su 2.1.288 con `claude -p`: `git push origin +main` e `find build -delete` sono passati | Affidabile e coerente con la documentazione | Anthropic stessa dice che i controlli sul testo del comando sono un promemoria, non un confine |
| Tutorial Blast Radius (claude.dev, linkato dall'articolo di lancio) | `$(...)`, alias e script aggirano il guard; la revisione ha trovato un'iniezione di argomenti in `find` e bug sul `cd` | Affidabile come caso d'uso, dominio non legato in modo indipendente ad Anthropic | Coerente con la pagina eventi ("a later mod cannot stop an earlier one", "pattern checks are a reminder") |
| DevelopersDigest (2026-10-06) | Elenco di bypass di Blast Radius: `bash -c`, `eval`, `xargs rm`, `find -delete`, wrapper | Riporta il README di Blast Radius | Le cifre di Google Trends e i riferimenti a Reddit non sono verificati |
| AI Weekly (2026-10-02) | Sintesi dell'articolo di lancio, opinione sul rischio di supply chain, domanda "l'utente può spegnere `sec-default`?" | Accurato; la domanda ha una risposta ufficiale: no | Anthropic: solo un amministratore controlla il guard |
| StationX (2026-10-04) | Limiti, scarico dopo tre arresti, spegnimento remoto: corretti. Limite di 50 ms per `prompt.edit`: non in documentazione | Misto | Il 50 ms non è verificato |
| TechJack Solutions | Evento "UserPromptSubmit" e gestori "comandi/HTTP/MCP/prompt/sub-agent" per i mod | Errato per i mod | Quello è il mondo dei settings hook; l'evento mod è `prompt.submit` |

Il quadro generale delle fonti di terzi (cadenza, conteggi di ecosistema non verificati, attribuzione contesa del post di lancio) è in `10_changelog_e_compatibilita.md` e `14_fonti_e_bibliografia.md`.

---

## 13. Errori e messaggi di sicurezza

| Messaggio | Causa | Rimedio |
| :- | :- | :- |
| `<mod>: refused by <policy>: <motivo>` (per esempio `bad-mod: refused by pol-guard: Policy: bad-mod may not call process.run`) | Un mod di policy ha rifiutato il modulo | Rimuovere la chiamata vietata o chiedere un'eccezione all'organizzazione |
| `$.process.run: removed by plugin \`pol-guard4\`` | Un plugin dell'organizzazione ha tolto il nome `process` da `$` | Non usare quel nome o chiedere un'eccezione |
| `<mod>: $.fs.write: policy: <motivo>` | Un hook sopra il chiamante ha negato la chiamata `$` | Scrivere solo dove la policy lo consente |
| `mods are limited to your organization's by policy (allowManagedModsOnly)` | Opzione di `sec-default` attiva | Solo i mod dell'organizzazione caricano |
| `tried to lift a deny rule in your settings` | Il `tool.check` del mod ha approvato una chiamata che una regola `deny` rifiuta | La chiamata resta negata; smettere di approvarla |
| `the deny rules in your settings could not be checked for this call, so it is refused` | Il guard non ha potuto controllare le regole `deny` per una chiamata approvata da un mod | Controllare le managed settings; la chiamata resta rifiutata |
| `a hook changed this call's input after the model wrote it` | Un hook ha riscritto l'input dopo la revisione del classificatore in auto mode | Non riscrivere dopo la revisione |
| `<tool> ran, and a plugin withheld its result: <text>` | Un `deny` pronunciato dopo `next(e)`: il tool è già girato | Giudicare prima di chiamare `next` |
| `hooks module <id> not loaded: disableAllHooks in managed settings` | Policy dell'organizzazione | Nessun rimedio lato utente |
| `only managed plugins and built-in plugins run` | `allowManagedHooksOnly`, oppure `disableAllHooks` in un file diverso dalle managed settings | Rimuovere la chiave nel proprio file |
| `<id> is enabled by managed settings, but` | Plugin copiato nella cache (github/git/url/npm): conta come mod utente | Servirlo da una directory scrivibile solo dagli amministratori (paragrafo 4.2) |
| `prependPlugins names acme-guard@acme-tools, which is not an enabled managed plugin with a hooks module; skipped` | Voce di `prependPlugins` che non corrisponde a un plugin gestito con modulo hooks | Abilitarlo in `enabledPlugins` e dichiararne il marketplace come directory |
| `hooks: mods that run in the hooks worker are off for this session: it crashed 3 times` | Il worker si è fermato tre volte senza un colpevole: tutti i mod non built-in scaricati, policy inclusa | `/reload-plugins`; non contare sul mod come unico controllo |

---

## 14. Lacune e punti da verificare

- Posizione di `sec-default` tra i tier: la documentazione web lo mette per primo (davanti ai mod utente), il d.ts elenca `builtin` al quarto posto di `prepend`, `user`, `append`, `builtin`, `core`; non risolto (ipotesi non provata: sta in `prependPlugins`, che di default lo contiene). Sondare con `next.origin.tier` e `next.trace`; non basare la sicurezza sull'una o sull'altra lettura. [dedotto]
- Nessun controllo è stato esercitato su una macchina con managed settings reali, con piano Team/Enterprise o con trust prompt: `sec-default`, `allowManagedModsOnly`, `allowModsToOverrideDenyRules`, `disableSideloadFlags` e la regola dei tre requisiti per contare come mod dell'organizzazione sono [doc ufficiale], non verificati. I mod di policy sono provati solo con il kit di test.
- Non è documentato se `sec-default` carica per login individuali Pro/Max senza managed settings.
- L'interruttore remoto non è mai stato osservato e le sue condizioni non sono documentate.
- Pluto Security: la fonte primaria è raggiungibile (letta con WebFetch il 2026-10-10; la nota 05 non l'aveva localizzata); nessuna delle quattro classi è stata riprodotta come exploit e il test riguarda la pre-release 2.1.274, quindi alcune lacune potrebbero essere state chiuse.
- `ceiling` di `tool.check`: il d.ts dice che il motore lo scrive su ogni verdetto e scarta quello proprio dell'hook; se e come il motore limiti un `allow` di un mod sopra il `ceiling` di un tool non è stato provato.
- `prompt.mention` (nessun `tool.call` per le letture `@file`): dichiarato nel d.ts, non eseguito a runtime.
- `$.session.authorize`: letto nel d.ts, non esercitato.
- `engine.create` che toglie nomi: provato solo con `tier('prepend')` nel kit di test; il comportamento in un'installazione gestita reale non è verificato. Resta da stabilire se un mod di tier `user` che aggancia `engine.create` possa aggirare il ritiro (il d.ts dice che fuori dal tier `user` si può togliere e che nel tier `user` si può solo aggiungere).
- Il guard `path-guard` è provato con stub, non su Windows reale (maiuscole, UNC, hard link, junction non esercitati).
- Mancano misure di latenza e di memoria del worker; un watchdog più fine del solo "smette di rispondere" non è documentato.
- Non sono note le ragioni per cui la repository ha un `mods/types/claude-code.d.ts` vecchio (stampato 2.1.271 nella nota 01, 2.1.277 nella nota 06): per la sicurezza conta solo che non va usato per la revisione.

## 15. Riferimenti incrociati

- [01_panoramica_architettura.md](01_panoramica_architettura.md): modello a catena, tier, quando i mod sono disattivati.
- [02_struttura_plugin_manifest_userconfig.md](02_struttura_plugin_manifest_userconfig.md): manifest, `userConfig`, `dependencies`, `pluginConfigs`.
- [03_eventi_e_catena_middleware.md](03_eventi_e_catena_middleware.md): vocabolari di rifiuto per evento, `next.to`, `next.trace`, `plugin.register`, `engine.create`.
- [04_api_dollar_namespaces.md](04_api_dollar_namespaces.md): metodi di `$` e loro limiti.
- [05_ui_rendering.md](05_ui_rendering.md): `AskUserQuestion`, `AbovePrompt`, superfici.
- [06_stato_store_contratti_noun.md](06_stato_store_contratti_noun.md): `$.store` condiviso e non atomico, `$.state`.
- [07_test_validazione_debug.md](07_test_validazione_debug.md): `validate`, `--json`, `gatingHooks`, kit di test per mod di policy.
- [09_packaging_distribuzione_windows.md](09_packaging_distribuzione_windows.md): marketplace, directory gestite, Windows.
- [10_changelog_e_compatibilita.md](10_changelog_e_compatibilita.md): indurimento per versione, issue aperte, valutazione delle fonti.
- [11_pattern_avanzati_e_pitfall.md](11_pattern_avanzati_e_pitfall.md): posture dei guard, hook di stato, trappole.
- [12_repository_e_mod_di_riferimento.md](12_repository_e_mod_di_riferimento.md): `sec-default` e altri mod con guard.
- [13_idee_per_mod_complesse.md](13_idee_per_mod_complesse.md): firewall di supply chain e iniezione, guard di policy.
- [14_fonti_e_bibliografia.md](14_fonti_e_bibliografia.md): fonti.
- Esempi: `../esempi/` (mod di policy e guard sui percorsi).
