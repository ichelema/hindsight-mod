# 03 - Eventi e catena middleware

Versione di riferimento: Claude Code 2.1.296 (2026-10-10)

Fonti:
- `types/claude-code.d.ts` della skill `plugin-authoring` per la build 2.1.296 (21.537 righe), percorso locale `/tmp/claude-0/bundled-skills/2.1.296/d257a2c36078599ff721618fb350d59a/plugin-authoring/types/claude-code.d.ts`. E' la verita' per la build. Nel testo, `D:n` indica la riga `n` di quel file (serve per ritrovare la dichiarazione; sulla tua macchina le righe possono differire, cerca con Grep per identificatore).
- `reference.md` e `examples/tool-call.ts` della stessa skill.
- Note di ricerca in `appendice_note_ricerca_EN/`: `02_events_and_hooks.md` (principale), `01_official_docs.md`, `03_dollar_api_namespaces.md`, `06_community_examples.md`, `07_practices_testing_security_windows.md`.
- Documentazione web `code.claude.com/docs/en/plugins/mods/{reference,events,api,admin}` (datata "as of v2.1.287").
- Verifiche fatte per questo documento: i conteggi (46 engine, 33 classic, 62 op, 79 tool) sono calcolati con uno script sul d.ts; tutti i campi di input/risultato degli eventi sono stati riletti sul d.ts; tutti gli esempi in TypeScript eseguibili del documento (sezioni 4.3, 5.3 e le 15 ricette della sezione 9) sono stati compilati con `tsc` 6.0.3 in modalita' `strict` contro il d.ts; gli estratti di tipo abbreviati non lo sono; nessun esempio e' stato eseguito in una sessione reale di Claude Code.

**Leggimi prima**

- A cosa serve: catalogo completo degli eventi (46 engine, 33 classic, 62 op, 79 tool tipizzati), con input, risultato e comportamento, più l'ordine dei tier e la semantica di `next`.
- Quando leggerlo: ogni volta che si sceglie un evento o si scrive un `on(...)`; consultare le tabelle A e B, non leggerlo di seguito.
- Prerequisiti: 01. Per le API da chiamare dentro l'hook: 04.

Legenda dell'affidabilita':
- `[verificato 2.1.296]`: controllato sul d.ts locale (firma, campo, tipo di risultato, commento di documentazione).
- `[doc ufficiale]`: affermato dalla documentazione web (stampata v2.1.287) o dal `reference.md`, non ricontrollato su un d.ts.
- `[dedotto]`: conclusione dell'autore a partire dalle fonti; non e' scritto in modo esplicito. Da verificare con un test prima di farci affidamento.
- Dove la documentazione web e la build divergono vale la build, e la divergenza e' dichiarata (sezione 11).

## Indice

0. [In sintesi](#0-in-sintesi-da-leggere-prima)
1. [Modello a catena](#1-modello-a-catena)
   - 1.1 [Registrare un hook](#11-registrare-un-hook) - 1.2 [Osservare, riscrivere, rispondere](#12-osservare-riscrivere-rispondere) - 1.3 [Il parametro `next`](#13-il-parametro-next) - 1.4 [`e` e congelato](#14-e-e-congelato) - 1.5 [Tier e ordine](#15-tier-e-ordine) - 1.6 [Interazione con i PreToolUse gestiti (managed)](#16-interazione-con-i-pretooluse-gestiti-managed) - 1.7 [Budget e regola del clock](#17-budget-e-regola-del-clock) - 1.8 [Fallimenti](#18-fallimenti) - 1.9 [L'idioma `.catch` (fail-closed)](#19-lidioma-catch-fail-closed)
2. [Matcher e pattern](#2-matcher-e-pattern)
   - 2.1 [Forme del matcher](#21-forme-del-matcher) - 2.2 [Restringimento di `e` e di `next`](#22-restringimento-di-e-e-di-next) - 2.3 [Piu' registrazioni sullo stesso evento](#23-piu-registrazioni-sullo-stesso-evento) - 2.4 [Pattern: nomi, `*`, glob, negazioni](#24-pattern-nomi--glob-negazioni) - 2.5 [Attenzione agli esempi del d.ts scritti in modo impreciso](#25-attenzione-agli-esempi-del-dts-scritti-in-modo-impreciso)
3. [I 46 engine events](#3-i-46-engine-events)
   - 3.1 [Panoramica](#31-panoramica) - 3.2 [Tabella A: input e risultato](#32-tabella-a-input-e-risultato) - 3.3 [Tabella B: comportamento](#33-tabella-b-comportamento) - 3.4 [Note sugli eventi piu' usati](#34-note-sugli-eventi-piu-usati) - 3.5 [Quale evento usare per ottenere X](#35-quale-evento-usare-per-ottenere-x)
4. [I 33 classic events](#4-i-33-classic-events)
   - 4.1 [Che cosa sono](#41-che-cosa-sono) - 4.2 [Tabella dei 33 eventi](#42-tabella-dei-33-eventi) - 4.3 [Il caso speciale `classic.PreToolUse`](#43-il-caso-speciale-classicpretooluse) - 4.4 [Classic o engine event?](#44-classic-o-engine-event)
5. [I 62 op events e gli eventi dei noun](#5-i-62-op-events-e-gli-eventi-dei-noun)
   - 5.1 [Regole generali](#51-regole-generali) - 5.2 [Tabella dei 62](#52-tabella-dei-62) - 5.3 [Eventi dei noun (`<noun>.<metodo>`)](#53-eventi-dei-noun-nounmetodo) - 5.4 [Quando agganciare un op event](#54-quando-agganciare-un-op-event)
6. [Tool built-in tipizzati](#6-tool-built-in-tipizzati)
   - 6.1 [Restringere `e` per tool](#61-restringere-e-per-tool) - 6.2 [`NextResultFor` e il risultato di `tool.call`](#62-nextresultfor-e-il-risultato-di-toolcall) - 6.3 [Nomi dei tool: Windows e altre build](#63-nomi-dei-tool-windows-e-altre-build) - 6.4 [I 79 tool del d.ts di riferimento](#64-i-79-tool-del-dts-di-riferimento)
7. [Eventi in streaming (`turn.step` e `process.spawn`)](#7-eventi-in-streaming-turnstep-e-processspawn)
   - 7.1 [Quali sono e come cambia l'hook](#71-quali-sono-e-come-cambia-lhook) - 7.2 [Quattro modi di scrivere un hook in streaming](#72-quattro-modi-di-scrivere-un-hook-in-streaming) - 7.3 [`turn.step`](#73-turnstep) - 7.4 [`process.spawn`](#74-processspawn)
8. [Reload e `session.start`](#8-reload-e-sessionstart)
   - 8.1 [Che cosa succede quando salvi un file](#81-che-cosa-succede-quando-salvi-un-file) - 8.2 [Quando e dove avviene il reload](#82-quando-e-dove-avviene-il-reload) - 8.3 [`session.start`](#83-sessionstart) - 8.4 [Scheletro raccomandato](#84-scheletro-raccomandato)
9. [Ricette](#9-ricette)
   - R1 [Bloccare un comando Bash (fail-closed), con variante Windows](#r1-bloccare-un-comando-bash-fail-closed-con-variante-windows) - R2 [Riscrivere gli argomenti di una chiamata](#r2-riscrivere-gli-argomenti-di-una-chiamata) - R3 [Rispondere a una tool call senza prompt di permessi; servire un tool registrato](#r3-rispondere-a-una-tool-call-senza-prompt-di-permessi-servire-un-tool-registrato) - R4 [Osservare e riscrivere il risultato dopo `await next(e)`](#r4-osservare-e-riscrivere-il-risultato-dopo-await-nexte) - R5 [Restringere per tool: matcher a scalare, array e `e.tool`](#r5-restringere-per-tool-matcher-a-scalare-array-e-etool) - R6 [Guardia dei percorsi, sicura su Windows](#r6-guardia-dei-percorsi-sicura-su-windows) - R7 [Decidere solo il permesso con `tool.check`](#r7-decidere-solo-il-permesso-con-toolcheck) - R8 [Controllare e arricchire il prompt con `prompt.submit`](#r8-controllare-e-arricchire-il-prompt-con-promptsubmit) - R9 [Aggiungere o togliere una sezione del prompt di sistema](#r9-aggiungere-o-togliere-una-sezione-del-prompt-di-sistema) - R10 [Matcher e pattern: nome, RegExp, array, glob, `*`](#r10-matcher-e-pattern-nome-regexp-array-glob-) - R11 [Policy su un op event: `fs.write` e `http.fetch`](#r11-policy-su-un-op-event-fswrite-e-httpfetch) - R12 [Trattenere una chiamata e chiedere conferma con `$.ui.ask`](#r12-trattenere-una-chiamata-e-chiedere-conferma-con-uiask) - R13 [Controllare i subagenti: `agent.spawn` e `agent.offer`](#r13-controllare-i-subagenti-agentspawn-e-agentoffer) - R14 [Streaming: `turn.step` e `process.spawn`](#r14-streaming-turnstep-e-processspawn) - R15 [Ciclo di vita e settings hooks: `session.start`, `command.run`, `session.end`, `classic.*`](#r15-ciclo-di-vita-e-settings-hooks-sessionstart-commandrun-sessionend-classic)
10. [Checklist ed errori tipici](#10-checklist-ed-errori-tipici)
   - 10.1 [Checklist prima di consegnare un hook](#101-checklist-prima-di-consegnare-un-hook) - 10.2 [Errori tipici](#102-errori-tipici)
11. [Differenze tra documentazione web e build 2.1.296](#11-differenze-tra-documentazione-web-e-build-21296)
12. [Lacune e punti da verificare](#12-lacune-e-punti-da-verificare)
13. [Riferimenti incrociati](#13-riferimenti-incrociati)

## 0. In sintesi (da leggere prima)

1. In 2.1.296 `on()` accetta 46 engine events (`tool.call`, `turn.step`, ...), 33 eventi `classic.<Evento>`, 62 op events (uno per ogni metodo di `$` che non e' gia' un engine event, ad esempio `fs.read`, `ui.toast`) e gli eventi `<noun>.<metodo>` dei noun che i plugin aggiungono a `$`. Totale chiuso: 141 nomi fissi piu' i noun. [verificato 2.1.296]
2. Ogni hook ha la forma `($, e, next)`. Puo' osservare (`return next(e)`), riscrivere (`next({ ...e, campo })`) o rispondere (ritornare il risultato senza chiamare `next`). [verificato 2.1.296]
3. `e` e' congelato a ogni profondita': assegnare a un campo lancia. Si riscrive con una copia passata a `next`. [verificato 2.1.296]
4. Un hook che lancia, sfora il budget o ritorna un risultato di forma sbagliata viene saltato e la catena prosegue: e' fail-open. Ogni hook la cui risposta puo' rifiutare qualcosa (`tool.call`, `tool.check`, `prompt.submit`, `prompt.mention`, `config.set`, `agent.spawn`, `plugin.register`, un op event) deve avere `.catch`. [verificato 2.1.296]
5. Il budget di un hook e' 10 s di tempo proprio; il clock si ferma mentre `next(e)` o una chiamata `$` e' in corso (ma un'attesa di `$.clock` conta). `session.end` ha 1,5 s per l'intera catena. [verificato 2.1.296]
6. Ordine: `prepend`, `user`, `append`, `builtin`, `core`; il primo hook e' il piu' esterno, vede l'evento per primo e il risultato per ultimo. [verificato 2.1.296]
7. Un matcher e' un parziale di `e` a qualsiasi profondita': foglia `===` o RegExp, array = uno qualunque, oggetto = parziale. `*` e le negazioni non selezionano gli eventi `telemetry.*`. [verificato 2.1.296]
8. `{ deny }` restituito DOPO che `next(e)` ha risposto non annulla nulla: per `tool.call` il tool e' gia' girato; per molti altri eventi fa fallire l'hook. [verificato 2.1.296]
9. Solo `turn.step` e `process.spawn` fanno streaming: il loro hook e' un `async function*`. [verificato 2.1.296]
10. Salvare il file del mod ricarica il modulo: variabili di modulo e timer vanno persi; `$.state` e `$.store` sopravvivono. [doc ufficiale + verificato 2.1.296]
11. `claude plugin validate` legge il sorgente: il nome dell'evento in `on(...)` deve essere una stringa letterale, `$` non va destrutturato ne' passato a funzioni di altri file, niente `import()` dinamico. [doc ufficiale]
12. Windows: il tool di shell puo' essere `Bash` (Git Bash) oppure `PowerShell`, e i percorsi possono avere `\`, lettere di unita', UNC. Il d.ts di riferimento e' generato su Linux e dichiara solo `Bash`: confronta i nomi dei tool incerti con `String(e.tool)`. [doc ufficiale + dedotto]

---

## 1. Modello a catena

### 1.1 Registrare un hook

Un modulo di hook esporta `register(on, options)`. Il suo valore di ritorno e' scartato; una promise viene attesa. [verificato 2.1.296, D:9298]

```ts
import type { Register } from 'claude-code'

export const register: Register = (on, options) => {
  on('tool.call', { tool: 'Bash' }, ($, e, next) => next(e))
}
```

Firma di `on` (abbreviata) [verificato 2.1.296, D:6779]:

```ts
type On = {
  <P extends Pattern>(pattern: P, hook: HookFor<P>): Registration<HookFor<P>>
  <P extends Pattern, const M extends MatcherFor<P>>(
    pattern: P, matcher: M, hook: MatchedHook<P, M>): Registration<MatchedHook<P, M>>
}
```

Regole:
- `pattern` e' un nome di evento, `*`, `<namespace>.*` o una negazione `!...` (sezione 2.4). Una funzione sola sta su tutti gli eventi selezionati; `next.event` dice quale.
- Le registrazioni di un plugin si annidano nell'ordine delle chiamate a `on`: la prima e' la piu' esterna. Una registrazione ripetuta lancia; con matcher diversi e' ammessa. Messaggio web: `on("session.start") is registered twice without a matcher`. [verificato 2.1.296 + doc ufficiale]
- `on(...)` restituisce una `Registration` con un solo metodo, `.catch(handler)` (sezione 1.9).
- Tipo dell'hook per evento (`Events[E]`) [verificato 2.1.296, D:4812]: per un evento normale `($, e: Frozen<Args<E>>, next: Next<E>) => EventResult<E> | Promise<EventResult<E>>`; per `turn.step` e `process.spawn` un `async function*` (sezione 7); per `engine.create` `$` e' la tabella vuota (`NoEngineInterface`: ogni proprieta' e' `never`).
- Hook su `*`: `e` e' `unknown` e `next` e' `StarNext` finche' `next.is(pattern, e)` non restringe. [verificato 2.1.296, D:615, D:11973]
- Per lo stesso evento puoi avere piu' hook (piu' registrazioni con matcher diversi, o piu' plugin): formano una catena (1.5).

### 1.2 Osservare, riscrivere, rispondere

| Intenzione | Codice | Cosa succede |
| :- | :- | :- |
| Osservare | `return next(e)` | La catena prosegue invariata. |
| Agire prima | codice, poi `return next(e)` | Come sopra, dopo il tuo effetto collaterale. |
| Riscrivere l'input | `return next({ ...e, text: e.text.trim() })` | Gli hook sotto e il core vedono la copia. |
| Agire dopo / leggere il risultato | `const r = await next(e); ...; return r` | Il tuo codice vede il risultato di tutta la catena sotto. |
| Riscrivere il risultato | `const r = await next(e); return { ...r, campo }` | Gli hook sopra di te leggono la copia. |
| Rispondere | `return { result: ... }` / `{ text: ... }` senza chiamare `next` | La catena sotto non gira, il core non gira. |
| Rifiutare | la risposta di rifiuto specifica dell'evento (`{ deny }`, `{ drop }`, `{ refuse }`, ...) | Vedi 1.9 per il vocabolario. |

Regole [verificato 2.1.296, D:6531]:
- Un hook che ritorna senza chiamare `next` termina la catena: e' una risposta. Ritornare `undefined` (nessun valore) in un hook non-streaming e' un fallimento.
- Ogni chiamata `next(e)` riesegue gli hook sotto: chiamarla due volte esegue due volte tutto cio' che sta sotto (per `tool.call` anche il tool, per `turn.step` una seconda richiesta al modello). Sotto il core `next` rigetta; chiamata senza argomento rigetta, nominando l'hook.
- Restituire dopo `next` un risultato diverso da quello ricevuto e' ammesso solo dove l'evento lo prevede (ad esempio `turn.complete` mostra un testo diverso; `session.append` invece richiede che la risposta sia quella di `next`: un'altra riga fa fallire l'hook).

### 1.3 Il parametro `next`

[verificato 2.1.296, D:6543-6616, D:1188]

| Membro | Significato |
| :- | :- |
| `next(e)` | Esegue gli hook sotto e poi il core; risolve al risultato dell'evento. Si puo' chiamare con una copia riscritta. |
| `next.to(e, tier)` | Continua saltando ogni anello tra il tier dell'hook e `tier` (`'append' \| 'builtin' \| 'core'`). Solo hook gestiti: `prepend` puo' nominare `append`, `builtin`, `core`; `append` solo `core`. Non salta mai un tier con piu' autorita'. Gli anelli saltati compaiono in `next.trace`. |
| `next.signal` | `AbortSignal`: scatta se l'utente interrompe, se un hook sopra ha gia' risposto, o se questo hook ha finito il budget. Tutto cio' che l'hook ha avviato (timer, richieste) deve fermarsi su di esso. |
| `next.is(pattern, e)` | Type predicate: restringe `e` all'evento (o agli eventi) selezionato da `pattern`. Sotto un matcher il restringimento include il matcher. |
| `next.event` | Nome dell'evento di questa dispatch, come valore (per hook su glob). |
| `next.origin` | `{ plugin, tier }` di chi ha sollevato la dispatch; il motore e' `{ plugin: 'engine', tier: 'core' }`; i post di un `Client` (`ui.message`) leggono `client`. Impostato solo dall'host: non falsificabile da un plugin. |
| `next.trace` | Per ogni anello sotto di te: `{ index, plugin, tier, event, outcome, reason?, ms, chunks?, received, returned }`. `outcome`: `'caught' \| 'expired' \| 'kept' \| 'passed' \| 'rejected' \| 'returned' \| 'skipped'`. Vuoto prima di chiamare `next`. |
| `next.budget` | `{ ms, remainingMs }` del tempo dell'hook, letto fresco a ogni accesso (1.7). |
| `next.called` | SOLO dentro `.catch`: `true` se l'hook fallito aveva chiamato `next()` o `next.to()` almeno una volta (conclusa o in corso). |
| `next.error` | SOLO dentro `.catch`: `HookFailure` (1.8). |

Nota: `next.to` e' dichiarato in modo identico per ogni hook, ma la documentazione lo riserva ai mod gestiti (`prependPlugins`/`appendPlugins`). Cosa succede se lo chiama un hook `user` non e' documentato: non usarlo. [dedotto]

Esempio dell'idioma di policy (hook gestito che salta i mod utente [verificato 2.1.296, D:6591]):
`return next.origin.tier === 'prepend' ? next.to(e, 'append') : next(e)`.

### 1.4 `e` e congelato

- `e` e' congelato a ogni profondita' (`Frozen<T>`): `e.command = 'ls'` e' un errore di tipo e a runtime lancia. Una riscrittura e' una copia passata a `next`. [verificato 2.1.296, D:4831]
- `{ ...e }` e' una copia superficiale: gli oggetti annidati restano congelati. Per cambiare un campo annidato copia anche il livello intermedio (`{ ...e, props: { ...e.props, x } }`).
- Campi "pinned" (identita' dell'evento): se la riscrittura li lascia fuori, vengono rimessi; se li cambia, la riscrittura e' rifiutata o l'hook fallisce (vedi colonna "Riscrivibile / pinned" in 3.2). Esempi fissi: `tool`, `tool_use_id`, `agentId` di `tool.call`; tutti i campi di `tool.check`, `plugin.register`, `prompt.autocomplete`; `origin` di quasi tutti gli eventi del prompt.
- Un matcher con restringimento fa accettare a `next` anche le varianti dell'unione che il matcher poteva ammettere, quindi "una riscrittura puo' cambiare un campo che il matcher aveva fissato" a livello di tipi. [verificato 2.1.296, D:5611]

### 1.5 Tier e ordine

I tier [verificato 2.1.296, D:12618, D:12608]: `TIERS = ["prepend", "user", "append", "builtin", "core"]`, dal piu' esterno. "Prima e' piu' esterno, piu' autorita'; gli hook dello stesso evento si annidano in quest'ordine e in nessun altro."

| Tier | Chi ci sta | Note |
| :- | :- | :- |
| `prepend` | Plugin gestiti che un amministratore elenca in `prependPlugins` (impostazioni gestite) | Piu' autorita'. Puo' usare `next.to` verso `append`, `builtin`, `core`. |
| `user` | Tutto cio' che installa una persona: marketplace, `--plugin-dir`, `CLAUDE_CODE_PLUGIN_DIRS`, mod scritti in sessione | Il tuo mod sta qui. Non puo' saltare i tier gestiti. |
| `append` | Plugin gestiti in `appendPlugins` | `next.to` solo verso `core`. |
| `builtin` | Plugin inclusi nel binario (`diff`, `telemetry`, `agents-md`, ...) | Sotto i mod utente. |
| `core` | L'implementazione del motore (prompt di permessi, il tool, la richiesta al modello, ...) | Sotto `core` `next` rigetta. |

Regole di ordine:
- Il primo hook della catena e' il piu' esterno: vede l'evento per primo e il risultato per ultimo e decide se gli altri girano. Un mod piu' interno non puo' impedire a uno piu' esterno di vedere un evento. [doc ufficiale + verificato 2.1.296]
- Dentro un plugin vale l'ordine delle chiamate a `on` (prima = esterna). [verificato 2.1.296, D:6774]
- Tra piu' mod `user` indipendenti l'ordine reciproco non e' specificato nelle fonti; la web dice solo che un mod gira prima dei mod che elenca sotto `dependencies` nel suo manifest (il d.ts non lo dice). [doc ufficiale; vedi L2 in sezione 12]
- Dove sta la guardia built-in `sec-default@builtin`: la web la mette in cima (davanti ai mod utente), mentre `TIERS` mette `builtin` quarto. Le due cose si conciliano se la guardia e' elencata in `prependPlugins` (il default dell'impostazione e' proprio quella lista e "`prependPlugins` sostituisce il default, quindi nomina `sec-default@builtin` per tenere la guardia"), cioe' siede nel tier `prepend`. [dedotto da doc ufficiale; vedi L1 in sezione 12]
- Il campo `tier` di `plugin.register` (`'prepend' \| 'user' \| 'append' \| 'builtin'`) dice dove un modulo siede; un plugin copiato in cache da github/git/url/npm conta come `user`. [verificato 2.1.296 + doc ufficiale]

Schema per `tool.call` (dal piu' esterno al piu' interno), combinando le fonti:

```text
hook PreToolUse delle impostazioni GESTITE (command hook)   <- il loro block e' definitivo
  tool.call: prepend -> user -> append -> builtin               <- hook funzione
    core di tool.call:
      PreToolUse di tutte le altre impostazioni e dei plugin   <- classic.PreToolUse (1.6, 4.3)
      tool.check (regole, modalita', verdetto)
      prompt di permessi
      il tool
```
L'ordine esatto dentro il core e' dedotto dalle frasi: "`classic.PreToolUse` scatta dentro `tool.call`, sotto ogni hook `tool.call` di ogni plugin" [verificato 2.1.296, D:7985] e "`tool.check` scatta dopo gli hook `tool.call` e `PreToolUse` e prima che la modalita' risolva un ask" [verificato 2.1.296, D:3976].

### 1.6 Interazione con i PreToolUse gestiti (managed)

- Gli hook `PreToolUse` delle impostazioni gestite girano PRIMA del `tool.call` del primo mod; un loro blocco e' definitivo. Se un mod riscrive la chiamata, gli hook gestiti girano di nuovo sulla chiamata riscritta. [doc ufficiale; il d.ts dice solo "Managed-settings hooks' deny comes first", D:3956]
- I `PreToolUse` di tutti gli altri file di impostazioni e quelli dei `hooks/hooks.json` dei plugin girano DOPO che l'ultimo mod ha chiamato `next`, come parte del core. Un mod che risponde a `tool.call` senza `next` impedisce loro di girare. [doc ufficiale]
- Per gli eventi `classic.*` la catena e' `[hook gestiti delle impostazioni, ...moduli, gli altri hook delle impostazioni come core]`: un blocco gestito chiude la catena sopra ogni modulo. Un hook che blocca e fallisce viene saltato e decidono quelli sotto, a meno che il suo `.catch` risponda. [verificato 2.1.296, D:1244]
- `tool.check` puo' approvare una chiamata che un `PreToolUse` non gestito aveva bloccato (`{ decision: 'allow' }`); per un tool che richiede la persona (una domanda, un piano) un hook puo' solo restringere: il suo `allow` non chiude il dialogo. [doc ufficiale + verificato 2.1.296, D:12872]
- Conseguenza pratica: un mod `user` non puo' sovrascrivere un deny gestito; la guardia `sec-default` usa `next.to(e, 'append')` su `tool.check` per far valere le regole deny sopra il tier utente. [doc ufficiale / 06_community_examples.md]

### 1.7 Budget e regola del clock

[verificato 2.1.296, D:5107-5133, D:6629]

| Costante | Valore | Che cosa limita |
| :- | :- | :- |
| `HookBudget.ms` | `10_000` | Il tempo PROPRIO di un hook per dispatch, dalla chiamata al ritorno. Oltre, l'hook e' assente: gira il suo `.catch`, altrimenti `next(e)` viene eseguito al suo posto. |
| `HookBudget.catchMs` | `1_000` | Tempo di un handler `.catch`: budget fresco dal momento della chiamata, sullo stesso clock (replay di `next` e chiamate `$` dentro l'handler sono gratis). Oltre, l'hook e' assente come se non avesse handler. |
| `HookBudget.lingerMs` | `5_000` | Quanto un hook puo' continuare a girare dopo che `next.signal` ha abortito. Oltre, e' segnalato come "lingering"; la dispatch era gia' andata avanti senza di lui. |
| `session.end` | 1,5 s per l'INTERA catena | Un unico limite a orologio per tutti gli hook, le loro attese `$` e il core. `next.budget` lo legge; a scadenza `next.signal` abortisce. Il clock di questo limite non si ferma mai, nemmeno nelle attese `$`. |
| `engine.create` | nessun budget | Nessun `.catch` ammesso; il fallimento e' del load. |

Regola del clock [verificato 2.1.296]: ogni budget misura il tempo del codice dell'hook. Il clock si ferma mentre una chiamata `next(e)` o QUALUNQUE chiamata `$` dell'hook e' in corso, quindi una catena lenta sotto o un `$.model.complete` di un minuto non costano nulla. Eccezione: le attese di `$.clock` (`sleep`, `after`, `every`) CONTANO. Contano anche il calcolo e qualunque attesa che non passi da `next` o `$`.

Hook in streaming [verificato 2.1.296]: il budget conta solo mentre gira il codice dell'hook, mai a uno `yield` o mentre legge lo stream sotto. Su `turn.step` e' la somma sull'intera risposta; su `process.spawn` e' per pezzo, da capo a ogni pull.

Esempi:
- `await $.ui.ask(...)` (attende una persona) costa zero budget; e' il modo giusto per "trattenere" una tool call. [verificato 2.1.296 + 06_community_examples.md]
- Un ciclo `while (!done) await $.clock.sleep(250)` consuma il budget a ogni sleep: dopo 10 s l'hook e' assente.
- `next.budget.remainingMs < 2_000` permette di saltare un lavoro opzionale.

### 1.8 Fallimenti

`HookFailure` [verificato 2.1.296, D:5143]: `{ kind: 'throw' | 'timeout' | 're-entry', cause?: 'lent', message?, budget }`.
- `throw`: l'hook ha lanciato, ha ritornato qualcosa che il sito rifiuta (forma sbagliata, campo pinned cambiato, `undefined`), o il suo worker e' terminato.
- `timeout`: ha superato il budget; `message` e' cio' che l'ultimo `next()` ha rigettato.
- `re-entry`: nessuna colpa; l'hook NON e' stato eseguito perche' l'evento e' sollevato sotto una sua stessa chiamata (nessun hook gira sotto il proprio frame). `cause: 'lent'` quando e' stato un noun sotto di lui (o il suo lavoro) a sollevarlo.

Matrice dei comportamenti [verificato 2.1.296 + doc ufficiale]:

| Situazione | Senza `.catch` | Con `.catch` |
| :- | :- | :- |
| Fallisce PRIMA di `next` | L'hook e' saltato; gli hook sotto girano al suo posto (outcome `skipped`/`expired`). Il fail-open e' il default. | Gira l'handler entro 1 s; il suo valore ritornato e' il risultato dell'hook (`caught`); `undefined` = hook assente. Un handler che lancia lascia l'hook saltato. |
| Fallisce DOPO che `next` ha risolto | Il risultato dell'ultimo `next` resta (`kept`); nulla gira due volte. | `next.called` e' `true`; `next(e)` nell'handler fa il replay del risultato gia' ottenuto, senza rieseguire nulla. |
| Timeout | Come sopra; `next.signal` abortisce; l'hook puo' indugiare fino a `lingerMs`. | Come sopra con `next.error.kind === 'timeout'`. |
| Ritorna `undefined` / forma sbagliata | Fallimento `throw`: hook saltato. Il log di debug ha una riga per ogni risultato rifiutato. | Come sopra. |
| Re-entry | L'hook e' escluso da quella chiamata. | L'handler risponde al suo posto (`kind === 're-entry'`, `called` false); `next(e)` nell'handler esegue cio' che sta sotto sull'evento come sollevato; una chiamata `$` nell'handler li' REJECT (decidi da `e` e da `next` soli). |
| `next` rigetta (sotto il core, chiamato senza argomento, anello sotto fallito) | L'errore arriva all'hook, che puo' catturarlo con `try/catch`; se esce, vale la riga 1. | Idem. |
| `engine.create` | Il fallimento e' del load: il plugin si scarica. | `.catch` non ammesso su questo evento. |

Segnalazione: durante l'hot reload di una cartella plugin di una sessione interattiva compare una riga attenuata nel transcript `<plugin>: <evento> hook skipped: <motivo>`; altrimenti va solo nel log di debug (`claude --debug` mostra ogni occorrenza). [doc ufficiale]

### 1.9 L'idioma `.catch` (fail-closed)

Forma canonica [verificato 2.1.296, D:6779, reference.md; `examples/tool-call.ts`]:

```ts
on('tool.call', { tool: 'Edit' }, ($, e, next) =>
  PROTECTED.test(e.file_path) ? { deny: 'protetto' } : next(e),
).catch(($, e, next) =>
  next.called ? next(e) : { deny: `${$.plugin.name}: la guardia e' fallita.` },
)
```

Perche' `next.called ? next(e) : { deny }`: se l'hook non aveva ancora chiamato `next`, l'handler rifiuta; se lo aveva chiamato, `next(e)` ripete il risultato gia' ottenuto e nulla gira due volte. Quindi una guardia giudica PRIMA di chiamare `next`.

Regole di `.catch` [verificato 2.1.296, D:9335]:
- Uno solo per registrazione; un secondo lancia. Lancia anche se chiamato dopo che `register()` e' ritornato e su `engine.create`.
- L'handler ha la stessa firma dell'hook piu' `next.error` e `next.called`; su un evento in streaming e' un generatore.
- Ha 1 s (`catchMs`). Risponde con il risultato dell'hook; `undefined` = hook assente.
- `claude plugin validate` elenca ogni "gating hook" con o senza `.catch` (`gating hook with .catch:` / `gating hook without .catch:`; nel JSON `gatingHooks`): e' un fatto, non un avviso. Eventi elencati: `tool.call`, `tool.check`, `prompt.submit`, `prompt.mention`, `config.set`, `plugin.register`, `command.run` (a meno che risponda a un proprio comando), le chiamate su `$`, "tra gli altri". [doc ufficiale, reference.md]

Il rifiuto dipende dall'evento: `{ deny: 'perche' }` "sta per il rifiuto proprio dell'evento", ma non e' universale.

| Evento | Rifiuto proprio dell'evento | Handler consigliato |
| :- | :- | :- |
| `tool.call`, `prompt.mention`, `config.set`, `agent.spawn`, op events | `{ deny: string }` | `next.called ? next(e) : { deny: '...' }` |
| `tool.check` | `{ decision: 'deny' }` | `() => ({ decision: 'deny' })` (vale anche se `next` era stato chiamato: qui `next(e)` legge solo il verdetto) |
| `prompt.submit` | `{ drop: string }` | `next.called ? next(e) : { drop: '...' }` |
| `agent.offer` | `{ isOffered: false }` | `next.called ? next(e) : { isOffered: false }` |
| `command.run` | `{ text: '...' }` (risposta al posto del comando) | `next.called ? next(e) : { text: '...' }` |
| `plugin.register` | `{ refuse: string }` | `next.called ? next(e) : { refuse: '...' }` |
| `session.receive` | `{ consumed: string }` | idem |
| `session.send` | `{ isDelivered: false, reason }` | idem |
| `session.compact` | `{ skip: string }` | idem |

Quando serve `.catch`:
- Qualsiasi hook che e' una guardia: se fallisce, il tool gira, il prompt passa, il file viene letto, il subagente parte, il modulo si carica. Senza `.catch` un `throw` prima di `next` significa "via libera".
- Una guardia dentro un plugin che altri mod possono invocare tramite un noun: aggiungi la gestione di `re-entry` (vedi sotto).

Quando NON serve (o e' dannoso):
- Hook che decorano o osservano (`tool.describe`, `prompt.section`, `command.describe`, `turn.complete`, `ui.render`, `session.measure`): il fail-open ("passa cosi' com'e'") e' proprio il comportamento voluto.
- `engine.create`: non ammesso.

Varianti [verificato 2.1.296 per i tipi; compilate con tsc]:

```ts
// Gestire il re-entry: rifiuta la shell, lascia passare il resto
.catch(($, e, next) =>
  next.error.kind === 're-entry'
    ? (e.tool === 'Bash' ? { deny: 'why' } : next(e))
    : next.called ? next(e) : { deny: 'why' })

// Fail-closed solo sul timeout, fail-open sugli altri errori (stile agent-usage-guard)
.catch(($, e, next) =>
  next.error.kind === 'timeout' && !next.called ? { deny: 'timeout della guardia' } : next(e))
```
Nel `re-entry` l'handler non deve fare chiamate `$` (rigettano): decide da `e` e da `next` soli; se ne servono, avvolgile in `try/catch` o trattane il rigetto come rifiuto.

---

## 2. Matcher e pattern

### 2.1 Forme del matcher

`on(pattern, matcher, hook)`: il matcher e' "la forma dell'`e` che l'hook vuole, un parziale di esso a qualsiasi profondita'". [verificato 2.1.296, D:5808]

| Forma | Esempio | Si applica quando |
| :- | :- | :- |
| Scalare | `{ tool: 'Bash' }` | il campo e' `===` al valore |
| RegExp | `{ tool: /^mcp__github__/ }`, `{ command: /^p4 / }` | il campo, come stringa, soddisfa la RegExp |
| Array (uno qualunque) | `{ tool: ['Edit', 'Write'] }` | un elemento qualsiasi corrisponde; se il campo e' esso stesso un array basta che UN suo elemento corrisponda |
| Oggetto parziale | `{ origin: { kind: 'plugin' } }`, `{ props: { isWorking: true } }` | ogni chiave nominata corrisponde, ricorsivamente; le chiavi non nominate sono ignorate |
| Campo tipizzato `unknown` | `{ tool: 'Bash', input: { command: /curl/ } }` su `tool.check` | qualunque `MatcherData` (stringa, numero, booleano, `null`, RegExp, array o oggetto di questi); il compilatore non controlla |
| Nessun matcher | `on('tool.call', hook)` | ogni occorrenza dell'evento |
| NON valido | `{ command: { startsWith: 'p4' } }` | errore di tipo dove `e` e' tipizzato; non corrisponde mai a una stringa dove il campo e' `unknown` |

Fatti [verificato 2.1.296, D:5808-5857, D:5812]:
- Tutte le chiavi nominate devono corrispondere (AND). Le chiavi sono quelle di `e`: su `tool.call` gli argomenti del tool sono chiavi di primo livello (`{ tool: 'Bash', command: /^git / }`); su `tool.check` stanno sotto `input` (`unknown`).
- Una RegExp non restringe il tipo di `e` (resta cio' che e' dichiarato); anche i campi `unknown` non restringono mai.
- I tool con firma d'indice (tool MCP, `OpenMatcher`) accettano chiavi extra libere; una chiave dichiarata mantiene il suo tipo.
- Il comportamento di una chiave del matcher assente dall'`e` a runtime (campo opzionale omesso) non e' dichiarato: per la semantica `===` presumibilmente non corrisponde. [dedotto]

### 2.2 Restringimento di `e` e di `next`

Un matcher restringe `e` dentro l'hook (e restringe a quali varianti di un'unione l'hook risponde). [verificato 2.1.296, D:6467, D:6477]
- Scalare: `e` diventa la variante con quel valore (`{ tool: 'Bash' }` => `e.command: string`).
- Array di scalari: l'unione delle varianti (`{ tool: ['Edit', 'Write'] }` => `e.file_path` esiste su entrambe).
- Oggetto annidato: restringe ricorsivamente fino a `NarrowDepth = 8` livelli; e' anche il limite del runtime, che rifiuta un matcher piu' profondo. Oltre il limite il campo conserva il tipo dichiarato.
- RegExp e campi `unknown`: nessun restringimento.
- Un matcher che nomina una chiave che una variante non ha, o un valore che nessuna variante puo' avere, elimina quella variante.

Conseguenza: per un tool MCP o per un tool che la tua build potrebbe non avere, usa il matcher RegExp e confronta con `String(e.tool)`; accedi ai campi con `'command' in e` (vedi ricetta R1 variante Windows).

### 2.3 Piu' registrazioni sullo stesso evento

- Una registrazione senza matcher puo' esistere una volta per evento e plugin; ripeterla lancia `on("<evento>") is registered twice without a matcher`. Con matcher diversi puoi registrare l'evento quante volte vuoi. [doc ufficiale]
- L'ordine di esecuzione tra le tue registrazioni e' quello delle chiamate a `on`. Raggruppa le regole dello stesso evento in un solo hook quando devono vedere lo stesso stato.
- Un hook viene scelto se TUTTI i campi del suo matcher corrispondono. Hook non corrispondenti non vengono eseguiti e non contano per il budget. [doc ufficiale: "the hook runs only when every field matches"]

### 2.4 Pattern: nomi, `*`, glob, negazioni

[verificato 2.1.296, D:7474, D:5049, D:6528]

```ts
type Pattern = EventName | Glob | Negation
type Glob = '*' | `${Namespace}.*`              // 'tool.*', 'classic.*', 'fs.*', 'telemetry.*', ...
type Negation = `!${Exclude<EventName | Glob, '*'>}`   // '!tool.describe', '!ui.*'   ('!*' non e' un pattern)
```

- `*` seleziona OGNI evento (engine, classic, op, noun): `e` e' `unknown` e `next` e' `StarNext` finche' `next.is(pattern, e)` non restringe.
- `<ns>.*` seleziona ogni evento il cui nome inizia con `<ns>.`: engine, op e noun insieme (`session.*` prende `session.start` e anche `session.cwd`). `e` e il risultato sono tipizzati come unione degli eventi selezionati; `next.event` dice quale.
- `!pattern` seleziona ogni evento TRANNE quelli del pattern.
- Un glob accetta un matcher fatto solo di chiavi che esistono su un evento che seleziona.
- Eccezione telemetria: `*` e le negazioni NON selezionano `telemetry.log` e `telemetry.mark` per un plugin installato. Si agganciano per nome o con `telemetry.*`. L'hook sceglie il flusso nel matcher: `on('telemetry.log', { to: 'collector' }, hook)` (`collector` = il collettore OpenTelemetry del cliente; `anthropic` = analytics di Anthropic, il flusso su cui stanno i built-in). [verificato 2.1.296, D:5049, reference.md]
- `engine.create` puo' essere selezionato da una negazione; li' `$` e' la tabella vuota e l'hook osserva solo il fold. [verificato 2.1.296, D:5056]
- Un hook su `*` o su `<ns>.*` gira su OGNI evento selezionato, op events inclusi (chiamate `$` di altri mod): tieni leggero il suo codice e mai mutare `e`. Il costo e' dichiarato solo implicitamente (budget di 10 s per dispatch). [dedotto]

Namespace validi per i glob (derivati dai nomi degli eventi; piu' quelli dei noun dei plugin) [verificato 2.1.296, calcolati con script]:

| Namespace | Engine events | Op events |
| :- | :- | :- |
| `tool` | call, check, describe | list, register |
| `prompt` | submit, fill, suggest, edit, autocomplete, section, context, compose, attachment, mention | read |
| `skill` | prompt | - |
| `attribution` | text | - |
| `command` | run, describe | list, register |
| `config` | set, describe | list |
| `turn` | start, step, complete | abort |
| `session` | start, receive, append, send, compact, attach, detach, measure, end | cwd, root, model, turns, id, messages, repo, surface, surfaces, authorize, usage, version |
| `agent` | offer, spawn | list, register |
| `ui` | render, resolve, press, input, select, message, fault, scroll, focus | toast, status, log, notice, invalidate, open, close, panes, selection, copy, notify, blit |
| `plugin` | register | - |
| `engine` | create | - |
| `telemetry` | log, mark | - |
| `model` | - | complete, classify, fork |
| `audio` | - | play, speak |
| `mcp` | - | call, connect |
| `fs` | - | read, write, list, exists, stat, ancestors |
| `store` | - | get, set, delete, keys |
| `state` | - | get, set |
| `clock` | - | now, sleep, after, every |
| `http` | - | fetch |
| `process` | - | run, spawn |
| `settings` | - | read |
| `env` | - | get, set |
| `classic` | (33 eventi `classic.<Evento>`, sezione 4) | - |

### 2.5 Attenzione agli esempi del d.ts scritti in modo impreciso

- `on("session.receive", { origin: "peer" }, ...)` e' l'esempio nel commento del d.ts, ma `origin` e' un oggetto `{ kind: ... }`: il matcher tipizzato corretto e' `{ origin: { kind: 'peer' } }`. Nello stesso tipo esiste anche `origin: { teammate: 'researcher' }` e `{ isVerified: false }` per i messaggi di team. [verificato 2.1.296, D:11385-11440]
- `{ type: 'todo_reminder' }` per `prompt.attachment`, `{ name: 'memory' }` per `prompt.section`, `{ door: 'tool-result' }` per `session.append`: i valori possibili sono stringhe dichiarate in `PromptAttachmentDetailOf`, nel prompt composto e in `SessionAppendDoor`; per gli id di `prompt.section` e `prompt.compose` leggili da `next(e)` (dipendono dai `traits`).
- Su Windows i percorsi hanno `\`: scrivi `[\\/]` nelle RegExp (`/[\\/]\.env$/i`).

---

## 3. I 46 engine events

### 3.1 Panoramica

I 46 engine events sono le chiavi di `EngineEventOf` (D:3950-4481), calcolate con script [verificato 2.1.296]. Il motore li solleva dagli stessi punti che un plugin raggiunge con una chiamata `$`: "la chiamata di un plugin esegue la stessa catena con il solo hook chiamante saltato" (D:4706). Sono chiamabili da `$` 37 su 46; NON lo sono `prompt.edit`, `prompt.autocomplete`, `plugin.register`, `engine.create`, `ui.press`, `ui.input`, `ui.select`, `ui.message`, `ui.fault`. `$.ui.ask` non e' un evento: solleva un `tool.call` di `AskUserQuestion` attraverso tutti gli hook tranne il chiamante.

| Gruppo | Eventi (n) |
| :- | :- |
| Tool (3) | `tool.call`, `tool.check`, `tool.describe` |
| Prompt e testi (12) | `prompt.submit`, `prompt.fill`, `prompt.suggest`, `prompt.edit`, `prompt.autocomplete`, `prompt.section`, `prompt.context`, `prompt.compose`, `prompt.attachment`, `prompt.mention`, `skill.prompt`, `attribution.text` |
| Comandi e config (4) | `command.run`, `command.describe`, `config.set`, `config.describe` |
| Turni (3) | `turn.start`, `turn.step` (streaming), `turn.complete` |
| Sessione (9) | `session.start`, `session.receive`, `session.append`, `session.send`, `session.compact`, `session.attach`, `session.detach`, `session.measure`, `session.end` |
| Agenti (2) | `agent.offer`, `agent.spawn` |
| Interfaccia (9) | `ui.render`, `ui.resolve`, `ui.press`, `ui.input`, `ui.select`, `ui.message`, `ui.fault`, `ui.scroll`, `ui.focus` |
| Plugin/engine (2) | `plugin.register`, `engine.create` |
| Telemetria (2) | `telemetry.log`, `telemetry.mark` |

Tipi di evento per funzione:
- Gating (la tua risposta puo' rifiutare): `tool.call`, `tool.check`, `prompt.submit`, `prompt.mention`, `config.set`, `agent.spawn`, `agent.offer`, `command.run`, `plugin.register`, `session.receive`, `session.send`, `session.compact`, `telemetry.*`, `ui.scroll`, `ui.focus`.
- Riscrittura/decorazione: `tool.describe`, `prompt.fill/suggest/edit/section/context/compose/attachment`, `skill.prompt`, `attribution.text`, `command.describe`, `config.describe`, `turn.complete`, `session.append`, `ui.render`, `ui.resolve`.
- Solo osservazione (un valore diverso non cambia nulla): `turn.start`, `session.start`, `session.attach`, `session.detach`, `session.measure`, `session.end`, `ui.fault`.

Dettagli dei dati UI (`ui.*`, elementi, props) in `05_ui_rendering.md`.

### 3.2 Tabella A: input e risultato

`e` e' congelato. "Risultato" e' il tipo che l'hook ritorna e a cui `next(e)` risolve. Le colonne sono verificate sul d.ts [verificato 2.1.296]; l'ultima colonna indica se esiste la chiamata `$.<ns>.<metodo>`.

| Evento | Input `e` (campi) | Risultato | `$` |
| :- | :- | :- | :- |
| `tool.call` | `{ tool, tool_use_id, ...argomenti del tool }` unione discriminata da `tool`; + `agentId?`, `requestMeta?: Record<string,string>` | `{ deny }` \| `{ result, context?, ref?, text?, isReadOnly? }` \| `{ isError: true, result, text?, ref?, context?, isReadOnly? }` | si |
| `tool.check` | `{ tool, input: unknown, tool_use_id?, agentId?, ceiling?: 'allow'\|'ask'\|'deny' }` | `{ decision: 'allow'\|'ask'\|'deny', reason?, rule?, hook?, ceiling? }` | si |
| `tool.describe` | `{ tool, description, isDeferred?: true, provider }` | `{ description, isDeferred? }` | si |
| `prompt.submit` | `{ text, attachments?: {type,mediaType?,filename?}[], context?: string[], turnId?, wait: boolean, origin: PromptOrigin }` | `{ text, context?, origin? }` \| `{ drop: string }` | si |
| `prompt.fill` | `{ text, mode: 'replace'\|'append'\|'insert', origin, decorations? }` | `{ isFilled, refusal?: 'no_composer'\|'dialog' }` | si |
| `prompt.suggest` | `{ text, origin: {kind:'suggestion'}\|{kind:'plugin',name} }` | `{ isShown }` | si |
| `prompt.edit` | `{ origin: {kind:'composer'}, key?, text, cursor, start, end, inputText }` | `{ text, cursor, decorations? }` | no |
| `prompt.autocomplete` | `{ text, cursor, token, start }` | `{ suggestions: { text, label?, description? }[] }` | no |
| `prompt.section` | `{ name, text: string\|null }` | `{ text: string\|null }` | si |
| `prompt.context` | `{ blocks: {name,text}[], instructionFiles? }` | `{ blocks, instructionFiles? }` | si |
| `prompt.compose` | `{ model, promptModel, surfaces, tools: string[], outputStyle: {name,isKeepingCodingInstructions}\|null, traits: ('bare'\|'lean'\|'sdk-preset'\|'teammate'\|'analysis'\|'print'\|'skills'\|'send-user-message')[] }` | `{ sections: { id, text, scope: 'shared'\|'session' }[] }` | si |
| `prompt.attachment` | `{ type, text, origin, agentId?, detail? }` (`detail` dichiarato per `plan_mode`, `plan_mode_reentry`, `plan_mode_exit`) | `{ text: string\|null }` | si |
| `prompt.mention` | `{ mention, path, offset?, limit?, agentId? }` | `{ type: 'file'\|'already_read_file'\|'pdf_reference'\|null, context? }` \| `{ deny }` | si |
| `skill.prompt` | `{ skill, text }` | `{ text }` | si |
| `attribution.text` | `{ kind: 'commit'\|'pr'\|'exemption'\|'remedy', text }` | `{ text }` | si |
| `command.run` | `{ command, args: string, origin, presentation: { isFullscreen, columns } }` | `{ text?, context?, exitCode?, ref? }` | si |
| `command.describe` | `{ command, description, argumentHint?, isHidden, immediate, provider }` | `{ description, argumentHint?, isHidden }` | si |
| `config.set` | `{ key, value: boolean\|string\|number\|string[], previous, provider, origin: {kind:'composer'}\|{kind:'bridge'}\|{kind:'plugin',name} }` | `{ value }` \| `{ deny }` | si |
| `config.describe` | `{ key, label, description?, isHidden, provider }` | `{ label, description?, isHidden }` | si |
| `turn.start` | `{ text, turnId }` | `{ turnId }` | si |
| `turn.step` | `{ turnId, index, model, effort?: 'low'\|'medium'\|'high'\|'xhigh'\|'max'\|number, messageCount, agentId? }` | STREAM di `TurnStepChunk`; risultato `{ turnId, index, answer, toolUses: {name,input}[], serverToolUses?, stopReason, usage: TurnUsage\|null }` | si |
| `turn.complete` | `{ answer, durationMs, isAborted, turnId, agentId?, usage?, reason: 'answer'\|'aborted'\|'error' }` oppure `{ ..., reason: 'refusal', refusal: { category, explanation } }` | `{ text, usage? }` | si |
| `session.start` | `{ cwd, surface: RenderSurface\|null, isInteractive }` | `{ cwd }` | si |
| `session.receive` | `{ origin: SessionReceiveOrigin, text, event?, agentId? }` | `{ text }` \| `{ consumed: string }` | si |
| `session.append` | `{ message: { type: 'user'\|'assistant'\|'attachment'\|'system', name?, role?, isMeta?, content: ApiContentBlock[] }, door, origin, uuid, agentId? }` | `{ message, uuid }` \| `{ deny }` | si |
| `session.send` | `{ to, text, origin: {kind:'model'}\|{kind:'plugin',name}, agentId? }` | `{ isDelivered: true }` \| `{ isDelivered: false, reason }` | si |
| `session.compact` | `{ trigger: 'manual'\|'auto'\|'plugin'\|'precompute', agentId?, instructions?, messages }` | `{ messages, tokensBefore?, tokensAfter?, usage? }` \| `{ skip: string }` | si |
| `session.attach` | `{ surface, clientId, viewport? }` | `{ clientId }` | si |
| `session.detach` | `{ surface, clientId, reason: 'detach'\|'end' }` | `{ clientId }` | si |
| `session.measure` | `{ context, rateLimits[], cost?, changed: ('context'\|'rateLimits'\|'cost')[] }` | `{ changed }` | si |
| `session.end` | `{ reason: 'clear'\|'resume'\|'logout'\|'prompt_input_exit'\|'other', sessionId, resume }` | `{ sessionId }` | si |
| `agent.offer` | `{ agent, description, source, provider }` | `{ isOffered }` | si |
| `agent.spawn` | `{ tool_use_id, prompt, description, subagentType, provider, model?, parentModel, parentAgentId?, permissionMode?, background, fork, isTeammate?: true, workflow?: {runId,agentIndex}, name?, cwd? }` | `{ model, agentId?, teammateId? }` \| `{ deny }` | si |
| `plugin.register` | `{ name, tier, root, version?, provenance, uses: { events, calls, env?, state? } }` | `{ allow: true }` \| `{ refuse }` | no |
| `engine.create` | `{ plugins: string[] }` | `$` costruito finora (`Partial<EngineInterface>` + noun) | no |
| `telemetry.log` | `{ to: 'anthropic', event, props? }` oppure `{ to: 'collector', event, attributes, loggedAt, span? }` | `{ value: undefined }` \| `{ deny }` | si |
| `telemetry.mark` | `{ feature, kind: 'ok'\|'sad'\|'bad', reason?, props? }` | `{ value: undefined }` \| `{ deny }` | si |
| `ui.render` | unione per `component` x `surface`: `{ surface, component, requestId, viewport?, props }` | `RenderElement` (albero) | si |
| `ui.resolve` | `{ surface, component }` | `ElementTable` della superficie | si |
| `ui.press` | `{ plugin, element, component, requestId, surface, link? }` | `{ element }` | no |
| `ui.input` | `{ plugin, element, component, requestId, surface, kind: 'change'\|'submit', value }` | `{ element, value }` | no |
| `ui.select` | `{ plugin, element, component, requestId, surface, value }` | `{ element, value }` | no |
| `ui.message` | `{ surface, component, requestId, element, module, data: unknown }` | `{ props? }` | no |
| `ui.fault` | `{ surface, component, requestId, element, module, phase: 'load'\|'render'\|'run', reason }` | `{}` | no |
| `ui.scroll` | `{ component: 'Pane'\|'AbovePrompt', requestId, offset, by, bodyRows, contentRows, origin, pointer? }` | `{ deny? }` | si |
| `ui.focus` | `{ component: 'Pane'\|'AbovePrompt', requestId, plugin?, element?, origin }` | `{ deny? }` | si |

### 3.3 Tabella B: comportamento

Colonne: che cosa significa non chiamare `next` (rispondere da soli); che cosa si puo' riscrivere con `next({ ...e, x })` e che cosa e' pinned; effetto di un rifiuto restituito DOPO che `next(e)` ha gia' risposto; default se l'hook fallisce (vale sempre la regola generale: hook saltato, quelli sotto girano al suo posto, a meno di `.catch`). Testi parafrasati dai commenti di documentazione del d.ts. [verificato 2.1.296 salvo dove marcato]

"Fallisce (nota)" riporta cio' che il d.ts dichiara in modo esplicito; "n.d." = il d.ts non dice nulla di piu' della regola generale.

| Evento | Senza `next` (risposta propria) | Riscrivibile / pinned | Rifiuto dopo `next` | Se fallisce / nota |
| :- | :- | :- | :- | :- |
| `tool.call` | `{ deny }` rifiuta (il modello legge il testo come risultato d'errore); `{ result, context? }` risponde AL POSTO del tool: nessun prompt di permessi, il tool non gira. Ritornare con `next` ancora pendente abortisce cio' che gira sotto. | Riscrivibili: gli argomenti del tool (validati sullo schema del tool), `requestMeta` (unica chiave ammessa `anthropic/sources`, stringa fino a 256 KiB). Riservati: `tool`, `tool_use_id`, `agentId`. | Il tool e' gia' girato: nulla e' annullato; il modello legge `<tool> ran, and a plugin withheld its result: <text>`. | Saltato e il tool gira: serve `.catch`. Il deny gestito viene prima. |
| `tool.check` | Qualsiasi `{ decision }`. "L'ultima parola in su nella catena e' la decisione". | Niente: ogni campo e' pinned ("un hook decide su questa chiamata, non la cambia"). | Un `deny` dopo `next` VALE. | Saltato, vale il verdetto sotto: `.catch(() => ({ decision: 'deny' }))`. Non esegue nessun tool. Un `ceiling` messo da un hook e' scartato. |
| `tool.describe` | `{ ...e, description }`, oppure `isDeferred` true (dietro ToolSearch) / false (nella lista del prompt). | `description`, `isDeferred`; `provider` pinned. | n.d. | Risposta in cache per la sessione fino a `$.ui.invalidate("tool.describe")`: una risposta instabile spreca la prompt cache. Scatta due volte per un tool MCP dietro ToolSearch. |
| `prompt.submit` | `{ drop: reason }` ferma il prompt (motivo mostrato all'utente). | `text` (il messaggio a schermo segue), `context` (blocchi letti solo dal modello). `origin` si puo' rimettere uguale, non cambiare. Contesto aggiunto dopo `next` non e' allegato (e' loggato). | Il `drop` dopo `next` fa fallire l'hook (dal 2.1.290; prima era ignorato in silenzio) [doc: changelog]. | Un plugin rotto non blocca mai un prompt: il prompt passa. Guardia: `.catch(... { drop })`. Digitato durante un turno scatta all'Invio con il `turnId` di quel turno. |
| `prompt.fill` | `{ isFilled: false }` tiene fuori il testo. | `text`, `mode`; `origin` pinned. | n.d. | n.d. Il core risponde `false` sotto un dialogo o in modalita' headless. |
| `prompt.suggest` | `{ isShown: false }` scarta il suggerimento. | `text`; `origin` pinned. | n.d. | Il core risponde `false` se il box ha testo o un turno gira. |
| `prompt.edit` | `{ text: e.text, cursor: e.cursor }` consuma l'edit. | `inputText` verso il basso, il box verso l'alto; `origin`, `key` pinned. | n.d. | Una raffica di tasti e' un solo edit. |
| `prompt.autocomplete` | Le tue `{ suggestions }`. | Niente: `text`, `cursor`, `token`, `start` sono pinned (rifiutata la riscrittura che ne cambia uno). | n.d. | Nulla aspetta questo evento: le righe del motore si disegnano prima, le tue si aggiungono sotto, non evidenziate. Scatta solo mentre un plugin lo aggancia. |
| `prompt.section` | `{ text: null }` toglie la sezione. | `text`; `e.name` e' l'id della sezione (stessi id di `prompt.compose`). | n.d. | Cache fino a `$.ui.invalidate("prompt.section")`; un hook fallito passa. |
| `prompt.context` | `{ blocks }` proprio (anche `[]`). | `blocks`: aggiungi, togli, riordina, riscrivi; `instructionFiles?`. | n.d. | Una volta per conversazione (primo messaggio utente); riletto su compattazione, `/clear` o `$.ui.invalidate("prompt.context")`. |
| `prompt.compose` | `{ sections }` proprio. | Aggiungi (con `scope: 'session'`), sostituisci, riordina, togli sezioni. | n.d. | Una lista con una sezione `shared` DOPO una `session` fa saltare l'hook. Gli id dipendono dal prompt composto (`lean`, `bare`): leggili da `next(e)`. |
| `prompt.attachment` | `{ text: null }` la lascia fuori. | `text`; `type`, `origin`, `detail` pinned. | n.d. | La risposta vale per attachment per tutto il processo (richiesta di nuovo su resume o `$.ui.invalidate`); il transcript tiene il record del motore. |
| `prompt.mention` | `{ deny: reason }`: nulla viene letto. | `path` (legge un altro file, giudicato dalle regole deny dove atterra), `offset`, `limit`; aggiungi `context` a cio' che `next` ha dato. `mention`, `agentId` pinned. Una lettura per menzione: un secondo `next` si risolve con il primo. | n.d. | Saltato e il file viene letto: `.catch(... { deny })`. Nessun `tool.call` e' sollevato per questa lettura. |
| `skill.prompt` | `{ text }` che il modello leggera' al suo posto. | - | n.d. | Un hook fallito passa. |
| `attribution.text` | `{ text }` (anche `""`). | - | n.d. | Un hook fallito passa. |
| `command.run` | `{ text }` risponde al posto del comando. | `args`. | Un risultato dopo `next` sostituisce un output stampato, non un pannello o un prompt che il comando ha aperto. | Saltato e il comando gira: `.catch(... { text: 'no' })`. Un comando registrato da un plugin non ha core. |
| `command.describe` | Oggetto proprio. | `isHidden: true`, nuova `description`, `argumentHint`. | n.d. | Cache fino a `$.ui.invalidate("command.describe")`; un hook fallito passa. |
| `config.set` | `{ deny: reason }` lascia la riga (il menu dice perche'). | `value` (clamp con `next({ ...e, value })`; tipo sbagliato per la riga e' rifiutato). `key`, `previous`, `provider`, `origin` pinned. | Il `deny` dopo `next` fa fallire l'hook. | Saltato e la riga viene scritta: `.catch(... { deny })`. Una riga di una fonte fidata e' del core. |
| `config.describe` | Oggetto proprio. | `label`, `description`, `isHidden`. | n.d. | Cache fino a `$.ui.invalidate("config.describe")` o cambio dei plugin; un hook fallito lascia passare la riga. |
| `turn.start` | Osserva. | - | n.d. | Un ritorno diverso non cambia nulla. |
| `turn.step` | Cedi chunk tuoi e ritorna un risultato: nessuna richiesta viene inviata. | Solo `model` o `effort`; `turnId`, `index`, `messageCount`, `agentId` pinned. | n.d. | Regole di streaming: sezione 7. Cambiare modello o effort invalida la prompt cache [06_community_examples.md]. |
| `turn.complete` | `{ text }` con testo diverso: mostrato sotto la risposta (il transcript non viene mai riscritto). | - | n.d. | Un hook fallito lascia la risposta com'era. |
| `session.start` | Osserva (`cwd` ripetuto). | - | n.d. | Il primo e' atteso: un `$.tool.register` fatto qui e' elencato al turno uno. |
| `session.receive` | `{ consumed: reason }`: nulla in coda, mostrato o letto dal modello. | `text`; `origin`, `event`, `agentId` passano come ricevuti. | n.d. | Duale di `session.send`. |
| `session.append` | Una risposta senza `next` e' saltata e la riga e' tenuta: il motore non rifiuta mai una riga sua. `{ deny }` vale solo per la riga di un `$.session.append` di un plugin [reference.md]. | Solo `message.content` (blocchi di testo; `tool_result.content` e `is_error`). Pinned: `message.type`, `name`, `role`, `isMeta`, `door`, `origin`, `uuid`, `agentId`. | Dopo `next` la riga e' memorizzata: un `deny` fa fallire l'hook. | Schermo / stream SDK / Remote Control possono mostrare la riga un attimo prima della riscrittura; modello e file di transcript non leggono mai quella forma. |
| `session.send` | `{ isDelivered: false, reason }` rifiuta. | `text`, o `to` (un nuovo `to` e' giudicato di nuovo). `origin`, `agentId` pinned. | n.d. | n.d. |
| `session.compact` | `{ messages }` propri; `{ skip: reason }` lascia la conversazione com'e'. | `instructions` o `messages` verso il basso, `messages` verso l'alto. `trigger` pinned. | n.d. | n.d. |
| `session.attach` / `session.detach` / `session.measure` | Osserva. | - | n.d. | Un ritorno diverso non cambia nulla. `session.detach` con `reason: 'end'` gira dentro il limite di `session.end`. `session.measure`: uno alla volta, una raffica si fonde in uno. |
| `session.end` | Osserva. | - | n.d. | L'intera catena condivide un limite a orologio di 1,5 s; `next.budget` lo legge, `next.signal` abortisce a scadenza. |
| `agent.offer` | `{ isOffered: false }` nasconde il tipo e rifiuta il suo dispatch. | - | n.d. | Un hook fallito lo lascia passare (offerto): `.catch(... { isOffered: false })`. |
| `agent.spawn` | `{ model }` proprio (un alias come `haiku`) oppure `{ deny }`. Chi risponde senza `next` non ha avviato nessun agente (`agentId` assente). | Contenuto: `prompt`, `description`, `subagentType`, `model`, `background`, `cwd` (riletto come parametri del tool). Pinned: `tool_use_id`, `name`, `fork`, `isTeammate`, `workflow`, `parentModel`, `permissionMode`, `parentAgentId`, `provider`. Per un agent di workflow (`e.workflow`) vale solo un deny. | Il `deny` dopo `next` fa fallire l'hook. | Saltato e il subagente parte: `.catch(... { deny })`. |
| `plugin.register` | `{ refuse: reason }`: il modulo non entra (niente hook, noun, tool). | Niente: ogni campo e' pinned. Giudica da `tier` e `uses`, non da `name`/`root`. | n.d. | Un giudice che fallisce e' saltato e il modulo entra: `.catch(... { refuse })`. I giudici sono i plugin ammessi prima e quelli del binario. |
| `engine.create` | Ritornare senza `next` trattiene i noun (fuori dal tier `user`). | Post-ordine: `const built = await next(e); return { ...built, voice: { say } }`. | n.d. | Nessun budget, nessun `.catch`; un fallimento e' del load. Un passo puo' AGGIUNGERE noun e, fuori da `user`, TRATTENERLI; fallisce e il plugin si scarica se SOSTITUISCE quello di un altro (in `user` anche oltre il proprio stub o aggiungendo un nome gia' occupato). |
| `telemetry.log` | `{ deny }` rigetta il chiamante. | Cio' che il record porta; `e.to` pinned. | n.d. | Si aggancia per nome; `*` e negazioni non lo selezionano. Sotto gli hook il motore esporta i propri record del collector. |
| `telemetry.mark` | `{ deny }`. | - | n.d. | "Il motore non fa nulla con un mark: lo fanno i built-in agganciati qui." |
| `ui.render` | Un albero / avvolgi / disegna il tuo. | `props`. | n.d. | Albero non valido o throw durante il disegno: disegna il motore (`--plugin-dir` ne viene informato). Scatta una volta per valore di input (props, larghezza), per load del plugin o `$.ui.invalidate("ui.render")`. |
| `ui.resolve` | La tabella o una con un elemento ridisegnato per tutti gli altri plugin, o con una chiave tolta. | - | n.d. | Scatta al load del plugin, una volta per superficie, componente e plugin; `e` non porta mai props. |
| `ui.press` | `{ element }` prende la pressione. | - | n.d. | Il core esegue l'`onPress` dell'elemento nell'ambiente del suo plugin. |
| `ui.input` / `ui.select` | Una risposta prende l'input. | `next({ ...e, value })` riscrive la digitazione / la scelta. | n.d. | n.d. |
| `ui.message` | `{}`. | `next({ ...e, data })`; `{ props }` consegna all'istanza che ha postato le sue prossime props senza ridisegno. | n.d. | `next.origin` e' `client`; vedono l'evento solo gli hook di questo plugin; uno per istanza per frame. |
| `ui.fault` | Osserva. | - | n.d. | Il motore ridisegna quel sito senza che nessuno lo chieda: ripiega togliendo il `Client`. |
| `ui.scroll` | `{}` o `{ deny }` lascia la finestra dov'era (l'hook disegna le proprie righe, le muove di `e.by`, invalida). | `next({ ...e, offset })`; ogni chiave tranne `offset` pinned. | Il `deny` dopo `next` fa fallire l'hook. | n.d. |
| `ui.focus` | `{}` o `{ deny }` tiene il fuoco dov'era. | `next({ ...e, element })` su un altro elemento di `e.plugin`; ogni chiave tranne `element` pinned. | Il `deny` dopo `next` fa fallire l'hook. | n.d. |

### 3.4 Note sugli eventi piu' usati

`tool.call` [verificato 2.1.296, D:12709]:
- Il risultato da core e' `{ ref, result, text }`; con errore del tool aggiunge `isError: true` (e `result` e' il testo d'errore o `undefined`, mai il record tipizzato); con `isReadOnly: true` quando il tool ha trattenuto l'input come sola lettura (non per le chiamate che causa).
- `ref` nomina i messaggi prodotti dal core: un hook che ritorna l'oggetto ricevuto fa usare quei messaggi tali e quali; su una risposta tua (`{ result }`) `ref` e `text` sono assenti. Riscrivere il risultato dopo `next` conviene farlo ritornando un nuovo `{ result }` (il core lo valida contro lo schema di output del tool, lo mappa per il modello e lo registra) [dedotto per il caso "riscrittura": il d.ts dichiara la validazione per le risposte di un hook, non descrive esplicitamente la riscrittura di un risultato di core].
- `context?: readonly string[]`: cio' che il modello legge dopo il risultato e l'utente non vede; "un promemoria", come quello di un PostToolUse; tenuto intero da `next`, oltre 100.000 caratteri (200.000 in totale) diventa testa + percorso.
- `$.tool.call(input)` accetta anche `consent?: string` (le parole della persona per la pressione che ha sollevato la chiamata: il percorso dei permessi le legge come richiesta dell'utente); `tool_use_id` e `agentId` che viaggiano con l'input vengono scartati. [verificato 2.1.296, D:12692]
- I commenti del d.ts dicono in due punti cose diverse dei campi riservati: `ToolCallInput` "una riscrittura e' rifiutata", `ToolEnvelope` "ignorata dal core". Non riscrivere mai `tool`, `tool_use_id`, `agentId`.
- La `tool.call` di una registrazione del plugin (`$.tool.register`) e' servita da un hook con matcher `{ tool: 'mcp__<plugin>__<name>' }`; "una chiamata che nessun hook risponde fallisce dicendolo". [verificato 2.1.296]

`session.end` [verificato 2.1.296, D:4424]: scatta una volta alla fine della sessione (uscita, `/clear`, resume, logout, segnale, fine di un `-p`), dopo gli hook SessionEnd delle impostazioni. `reason: 'clear'` significa che la conversazione finisce e il processo prosegue sotto un nuovo session id, senza `session.start`. `e.resume.id` e' cio' che `--resume` accetta.

`turn.start` / `turn.step` / `turn.complete` [verificato 2.1.296, D:4453-4475]: `turn.start` scatta all'inizio del turno, prima della prima chiamata al modello; `turn.step` a ogni richiesta al modello del turno (principale o di un subagente, `e.agentId`); `turn.complete` quando la durata viene riportata.

`session.measure` [verificato 2.1.296, D:4422]: dopo ogni turno del thread principale e quando una finestra di rate-limit si sposta di un punto intero. Per la ripartizione usa `$.session.usage({ breakdown })` dentro l'hook.

### 3.5 Quale evento usare per ottenere X

| Voglio... | Evento | Come |
| :- | :- | :- |
| Bloccare o riscrivere una chiamata a un tool | `tool.call` | `{ deny }` oppure `next({ ...e, ... })`, con `.catch` |
| Rispondere io a una tool call, senza prompt di permessi e senza eseguirla | `tool.call` | ritorna `{ result }` senza `next` (attenzione: bypassa i permessi, 08) |
| Servire un tool registrato dal mod | `$.tool.register` in `session.start` + `tool.call` | matcher `{ tool: 'mcp__<plugin>__<name>' }` |
| Cambiare solo la decisione di permesso (allow/ask/deny) | `tool.check` | `{ decision }`; `.catch(() => ({ decision: 'deny' }))` |
| Leggere o cambiare l'output di un tool prima del modello | `tool.call` dopo `await next(e)` | ritorna un nuovo `{ result }`; oppure `classic.PostToolUse` con `updatedToolOutput` |
| Cambiare la descrizione di un tool o spostarlo fuori/dentro ToolSearch | `tool.describe` | `{ ...e, description, isDeferred }` |
| Valutare, riscrivere o fermare il prompt dell'utente | `prompt.submit` | `next({ ...e, text })`, `{ drop }` |
| Allegare contesto che solo il modello legge | `prompt.submit` (`context`) o `prompt.context` (una volta per conversazione) | `next({ ...e, context: [...] })` |
| Aggiungere/togliere una sezione del prompt di sistema | `prompt.compose` (tutte) o `prompt.section` (per nome) | append con `scope: 'session'`; `{ text: null }` |
| Silenziare un promemoria interno | `prompt.attachment` | `{ text: null }` |
| Impedire la lettura di un `@file` | `prompt.mention` | `{ deny }`, con `.catch` |
| Aggiungere un comando slash | `session.start` + `command.run` | `$.command.register` e hook con matcher `{ command: 'nome' }` |
| Intercettare/riscrivere un comando esistente | `command.run` | `next({ ...e, args })` o `{ text }` |
| Cambiare modello o effort di una richiesta | `turn.step` | `next({ ...e, model })` (invalida la prompt cache) |
| Leggere i token di ogni richiesta | `turn.step` (`result.usage`) | `async function*`, `yield* next(e)` |
| Mostrare una riga sotto la risposta | `turn.complete` | `{ text }` |
| Controllare un subagente | `agent.spawn` (avvio) / `agent.offer` (visibilita') | `{ deny }`, `{ model }` / `{ isOffered: false }` |
| Redigere o riscrivere righe della conversazione | `session.append` | `next({ ...e, message })` |
| Filtrare i messaggi in ingresso/uscita tra sessioni | `session.receive` / `session.send` | `{ consumed }` / `{ isDelivered: false, reason }` |
| Controllare la compattazione | `session.compact` (+ `classic.PreCompact`/`PostCompact`) | `{ skip }` o `messages` propri |
| Inizializzare (registrare tool/comandi, timer) | `session.start` | atteso prima del primo prompt; idempotente |
| Salvare stato all'uscita | `session.end` | 1,5 s per tutti, leggi `next.budget` |
| Vietare altri mod | `plugin.register` | `{ refuse }` (vedi 08) |
| Aggiungere un nome a `$` | `engine.create` | post-ordine; vedi 06 |
| Sorvegliare l'I/O di un altro mod | op event (`fs.write`, `http.fetch`, `process.*`, `env.set`) | `{ deny }` / `{ value }` (sezione 5) |
| Reagire a Stop, Notification, SubagentStop, ... | `classic.*` | sezione 4 |
| Vedere/filtrare la telemetria | `telemetry.log` / `telemetry.mark` | per nome, con `{ to: ... }` |
| Cambiare il testo di commit/PR | `attribution.text` | `{ text }` |
| Disegnare interfaccia | `ui.render` (+ `ui.press`, ...) | vedi 05 |

---

## 4. I 33 classic events

### 4.1 Che cosa sono

- Ogni evento degli hook "di impostazioni" (i settings hooks: la chiave `hooks` dei file di impostazioni e `hooks/hooks.json` dei plugin) si aggancia in un modulo come `classic.<Evento>` (`classic.Stop`, `classic.PostToolUse`, ...). Gli eventi sono 33, uno per ogni membro di `HookInput`. [verificato 2.1.296, D:1236, D:5182]
- Scattano "ovunque il motore esegue l'hook classico, che ci sia o no un hook di impostazioni configurato", e raggiungono un hook su `*` o `classic.*` come uno nominato. Quindi un mod riceve `classic.SessionStart` o `classic.Stop` senza alcun file di impostazioni. [verificato 2.1.296, D:1240]
- `e` e' l'intero JSON che un hook di comando riceverebbe su stdin, campi base compresi, con i nomi snake_case degli hook classici (`tool_name`, `tool_input`, `session_id`, `transcript_path`). Unica eccezione: `classic.PreToolUse` (sezione 4.3). [verificato 2.1.296, D:1246]
- Campi base di ogni evento tranne `classic.PreToolUse` [verificato 2.1.296, D:832]: `session_id`, `transcript_path`, `cwd`, `prompt_id?`, `permission_mode?`, `agent_id?`, `agent_type?`, `effort?: { level }`. `agent_id` e' presente solo se l'hook scatta dentro un subagente (e assente sul thread principale, anche in una sessione `--agent`): per distinguere subagente e thread principale usa `agent_id`, non `agent_type`.
- Catena: `[hook gestiti delle impostazioni, ...moduli, gli altri hook delle impostazioni come core]`. Un blocco gestito chiude la catena sopra ogni modulo (vedi 1.6). Un hook che blocca e fallisce viene saltato e decidono quelli sotto, a meno che il suo `.catch` risponda al suo posto. [verificato 2.1.296, D:1250]
- Il risultato e' un sottoinsieme per evento di `ClassicResult`, che ha i nomi dell'output JSON di un hook di comando. Gli hook di impostazioni sotto il modulo si fondono in un solo risultato (l'ultimo che scrive vince, i contesti si concatenano). Un modulo ritorna `next(e)`, una copia con campi cambiati o un risultato proprio. "Un campo di forma sbagliata fa fallire l'hook, che viene saltato." [verificato 2.1.296, D:1274-1281]
- Campi comuni a TUTTI gli eventi classic [verificato 2.1.296, D:1282-1365]:

| Campo | Significato |
| :- | :- |
| `block?: string` | `decision: "block"` con il testo come `reason` (l'exit code 2 di un hook di comando): il blocco, il veto o il re-prompt dell'evento. |
| `preventContinuation?: true` | `continue: false`: la sessione si ferma dopo questo evento. |
| `stopReason?: string` | Mostrato quando `preventContinuation` ferma la sessione. |
| `additionalContext?: string[]` | Una voce per hook: testo dato al modello insieme all'evento (solo gli eventi che lo leggono, tabella 4.2). |

- Quali eventi onorino davvero `block` non e' dichiarato dal d.ts (L11 in sezione 12). Fatto misurato da terzi: `classic.Stop` che ritorna `block` fa fare al modello un altro turno e mostra "Stop hook error occurred". [dedotto da misura di terzi, ctx-handoff]
- Uso tipico di `.catch`: se il tuo hook classic e' una guardia che ritorna `{ block }`, aggiungi `.catch(($, e, next) => next.called ? next(e) : { block: '...' })`. Per `classic.PreToolUse` il rifiuto e' `{ deny }`. [verificato 2.1.296]
- Il changelog segnala che fino a 2.1.292 gli hook di mod su `classic.*` venivano saltati mentre il worker degli hook si riavviava; corretto in 2.1.293. [doc ufficiale: changelog]
- In un test il kit solleva un evento classic con il noun `classic` (`$.classic.Stop(...)`); `classic.PreToolUse` si raggiunge con `$.tool.call`. [doc ufficiale]

### 4.2 Tabella dei 33 eventi

Colonne: campi di `e` oltre ai campi base; campi di risultato oltre a `block`, `preventContinuation`, `stopReason` (che ogni evento ha). "-" = nessun campo aggiuntivo. Ordine: per gruppo. [verificato 2.1.296, D:1366-1383 per i risultati; i campi in ingresso sono le dichiarazioni `*HookInput` del d.ts]

| Evento | Campi di `e` oltre ai base | Risultato: campi oltre ai tre comuni |
| :- | :- | :- |
| **Tool** | | |
| `classic.PreToolUse` | NON ha i campi base: e' `ToolCallEnvelope` = `tool`, `tool_use_id`, argomenti del tool (forma stdin: `tool_name`, `tool_input`, `tool_use_id`, `mcp_server?`) | `PreToolUseResult` (sezione 4.3) |
| `classic.PostToolUse` | `tool_name`, `tool_input`, `tool_response`, `tool_use_id`, `duration_ms?`, `mcp_server?` | `additionalContext`, `updatedToolOutput` (sostituisce cio' che il modello vede del risultato), `updatedMCPToolOutput` (solo tool MCP) |
| `classic.PostToolUseFailure` | `tool_name`, `tool_input`, `tool_use_id`, `error`, `is_interrupt?`, `duration_ms?`, `mcp_server?` | `additionalContext` |
| `classic.PostToolBatch` | `tool_calls: { tool_name, tool_input, tool_use_id, tool_response? }[]` | `additionalContext` |
| `classic.PermissionRequest` | `tool_name`, `tool_input`, `permission_suggestions?: PermissionUpdate[]`, `mcp_server?` | `decision`: `{ behavior: 'allow', updatedInput?, updatedPermissions? }` oppure `{ behavior: 'deny', message?, interrupt?: true }` |
| `classic.PermissionDenied` | `tool_name`, `tool_input`, `tool_use_id`, `reason`, `mcp_server?` | `retry` (`true`) |
| **Prompt** | | |
| `classic.UserPromptSubmit` | `prompt`, `source?: 'user' \| 'sdk' \| 'system' \| 'loop_wakeup' \| 'schedule_wakeup' \| 'poll_event'`, `session_title?` | `additionalContext`, `sessionTitle`, `suppressOriginalPrompt` (`true`) |
| `classic.UserPromptExpansion` | `expansion_type: 'slash_command' \| 'mcp_prompt'`, `command_name`, `command_args`, `command_source?`, `prompt` | `additionalContext`, `suppressOriginalPrompt` |
| **Sessione e agenti** | | |
| `classic.SessionStart` | `source: 'startup' \| 'resume' \| 'clear' \| 'compact' \| 'fork'`, `agent_type?`, `model?`, `session_title?`, `seconds_since_last_response?`, `context_tokens?`, `prompt_cache_likely_expired?`, `estimated_cache_write_usd?` | `additionalContext`, `initialUserMessage`, `sessionTitle`, `watchPaths` (`string[]`), `reloadSkills` (`true`) |
| `classic.SessionEnd` | `reason: 'clear' \| 'resume' \| 'logout' \| 'prompt_input_exit' \| 'other'` | - |
| `classic.Setup` | `trigger: 'init' \| 'maintenance'` | `additionalContext` |
| `classic.Stop` | `stop_hook_active`, `last_assistant_message?`, `background_tasks?`, `session_crons?` | `additionalContext` |
| `classic.StopFailure` | `error: SDKAssistantMessageError`, `error_details?`, `last_assistant_message?` | - |
| `classic.SubagentStart` | `agent_id`, `agent_type` | `additionalContext` |
| `classic.SubagentStop` | `stop_hook_active`, `agent_id`, `agent_transcript_path`, `agent_type`, `last_assistant_message?`, `background_tasks?`, `session_crons?` | `additionalContext` |
| **Compattazione e modello** | | |
| `classic.PreCompact` | `trigger: 'manual' \| 'auto'`, `custom_instructions: string \| null` | - |
| `classic.PostCompact` | `trigger: 'manual' \| 'auto'`, `compact_summary` | - |
| `classic.PreModelSwitch` | `from_model`, `to_model`, `requested_model: string \| null`, `source: 'command' \| 'picker' \| 'sdk'`, `context_tokens`, `prompt_cache_warm`, `cache_ttl: '5m' \| '1h'`, `estimated_cache_write_usd`, `pricing: 'configured' \| 'catalog' \| 'default'` | `permissionDecision` (`'allow' \| 'deny' \| 'ask'`), `permissionDecisionReason` |
| `classic.PostModelSwitch` | stessi campi; `source: 'command' \| 'picker' \| 'sdk' \| 'auto' \| 'resume'` | `additionalContext` |
| **Interfaccia** | | |
| `classic.Notification` | `message`, `title?`, `notification_type` | - |
| `classic.MessageDisplay` | `turn_id`, `message_id`, `index`, `final`, `delta` | `displayContent` |
| **Ambiente e file** | | |
| `classic.ConfigChange` | `source: 'user_settings' \| 'project_settings' \| 'local_settings' \| 'policy_settings' \| 'skills'`, `file_path?` | - |
| `classic.CwdChanged` | `old_cwd`, `new_cwd` | - |
| `classic.DirectoryAdded` | `directory`, `source: 'slash_command' \| 'register_repo_root'` | - |
| `classic.FileChanged` | `file_path`, `event: 'change' \| 'add' \| 'unlink'` | - |
| `classic.InstructionsLoaded` | `file_path`, `memory_type: 'User' \| 'Project' \| 'Local' \| 'Managed'`, `load_reason: 'session_start' \| 'nested_traversal' \| 'path_glob_match' \| 'include' \| 'compact'`, `globs?`, `trigger_file_path?`, `parent_file_path?` | - |
| **MCP** | | |
| `classic.Elicitation` | `mcp_server_name`, `message`, `mode?: 'form' \| 'url'`, `url?`, `elicitation_id?`, `requested_schema?` | - |
| `classic.ElicitationResult` | `mcp_server_name`, `elicitation_id?`, `mode?`, `action: 'accept' \| 'decline' \| 'cancel'`, `content?` | - |
| **Task e team** | | |
| `classic.TaskCreated` | `task_id`, `task_subject`, `task_description?`, `teammate_name?`, `team_name?` | - |
| `classic.TaskCompleted` | stessi campi di `TaskCreated` | - |
| `classic.TeammateIdle` | `teammate_name`, `team_name` | - |
| **Worktree** | | |
| `classic.WorktreeCreate` | `name` | `worktreePath` (assoluto o relativo al cwd dell'hook; se omesso la sessione crea il suo git worktree come senza hook) |
| `classic.WorktreeRemove` | `worktree_path` | - |

Controllo dei conteggi: 6 (tool) + 2 (prompt) + 7 (sessione e agenti) + 4 (compattazione e modello) + 2 (interfaccia) + 5 (ambiente) + 2 (MCP) + 3 (task) + 2 (worktree) = 33. [verificato 2.1.296, script]

Note di lettura:
- Ogni evento ha anche `hook_event_name` uguale alla parte dopo `classic.`; e' dichiarato nel tipo, quindi serve solo in un hook su `classic.*` (`e.hook_event_name`).
- Gli eventi con campo `source` o `trigger` si filtrano al meglio con un matcher: `on('classic.SessionStart', { source: ['clear', 'resume', 'fork'] }, hook)`.
- `PostToolUse` usa `tool_name`/`tool_response`; `PreToolUse` usa `tool`. Confonderli e' l'errore piu' comune (sezione 10).
- `classic.PostToolUse` e `tool.call` dopo `await next(e)` si somigliano ma non coincidono: il primo riceve `tool_response` come lo vede il classico e puo' ritornare `updatedToolOutput`; il secondo vede il risultato tipizzato per tool (`ran.result`) e ritorna un nuovo `{ result }`. Per cambiare cio' che il modello legge vale la pena provare entrambi su un caso reale. [dedotto]
- I tipi `BackgroundTaskSummary`, `SessionCronSummary`, `PermissionUpdate`, `SDKAssistantMessageError` non sono espansi in questo documento: cercali nel d.ts per nome.

### 4.3 Il caso speciale `classic.PreToolUse`

[verificato 2.1.296, D:1257, D:7949-8002]

- `e` e' `ToolCallEnvelope`, la stessa forma di `tool.call`: `tool`, `tool_use_id` e gli argomenti del tool come campi di primo livello. Niente `tool_name` e `tool_input`, niente campi base. Un matcher `{ tool: 'Bash', command: /^git / }` funziona come su `tool.call` e restringe `e`.
- Il risultato e' `PreToolUseResult = PreToolUseDecision & { updatedInput?, additionalContext? }`:

```ts
type PreToolUseDecision =
  | { allow: true }       // esegue senza prompt di permessi (i hook gestiti hanno gia' girato)
  | { ask: string }       // chiede alla persona; il testo e' il motivo mostrato
  | { deny: string }      // rifiuta; il modello riceve il testo come motivo
  | {}                    // nessuna decisione: flusso normale dei permessi
type PreToolUseResult = PreToolUseDecision & {
  updatedInput?: Record<string, unknown>   // sostituisce gli argomenti; validato sullo schema del tool
  additionalContext?: string[]             // note per il modello insieme alla chiamata
}
```

- Dove scatta: DENTRO `tool.call`, sotto OGNI hook `tool.call` di ogni plugin ("beneath every plugin's `tool.call` hook"). Se un hook `tool.call` risponde senza `next`, o rifiuta, `classic.PreToolUse` non scatta. Per i PreToolUse delle impostazioni gestite vale invece l'ordine inverso (girano prima di tutti, 1.6). [verificato 2.1.296 + doc ufficiale]
- Differenza pratica con `tool.call`: `tool.call` puo' rispondere al posto del tool, riscrivere gli argomenti e leggere il risultato; `classic.PreToolUse` decide solo (`allow`/`ask`/`deny`) e puo' sostituire gli argomenti con `updatedInput`. Il vantaggio e' la parita' con le impostazioni (un blocco `ask` mostra il dialogo di permesso classico).
- `{ allow: true }` salta il prompt di permessi: trattalo come un permesso rilasciato da codice (08). Come interagisca con un successivo `tool.check` oltre la frase "`tool.check` scatta dopo gli hook `tool.call` e `PreToolUse`" non e' dichiarato (L13).
- `updatedInput`: il d.ts dice solo "Replaces the tool's arguments". Se fonda con gli argomenti originali o li sostituisca per intero non e' dichiarato: passa sempre l'insieme completo degli argomenti. [dedotto]
- Per un test, `classic.PreToolUse` si solleva con `$.tool.call`. [verificato 2.1.296, D:7990]

Esempio (compilato con `tsc` contro il d.ts; non eseguito in una sessione reale):

```ts
import type { Register } from 'claude-code'

export const register: Register = on => {
  on('classic.PreToolUse', { tool: 'Bash' }, ($, e, next) => {
    if (/^\s*git\s+push\b/.test(e.command)) return { ask: 'git push: confermi?' }
    // updatedInput: passa SEMPRE tutti gli argomenti del tool
    return { updatedInput: { command: e.command.replace(/^npm\b/, 'pnpm'), timeout: e.timeout } }
  }).catch(($, e, next) => next.called ? next(e) : { deny: 'classic.PreToolUse: guard fallito' })

  on('classic.Stop', { stop_hook_active: false }, ($, e, next) =>
    (e.last_assistant_message ?? '').includes('TODO')
      ? { block: 'Ci sono TODO nella risposta: completa prima di fermarti.' }
      : next(e),
  )
}
```

### 4.4 Classic o engine event?

| Se vuoi... | Preferisci | Perche' |
| :- | :- | :- |
| Giudicare/riscrivere/rispondere a una chiamata a un tool | `tool.call` | Vede la chiamata per primo, ha il risultato tipizzato, puo' rispondere al posto del tool. |
| Dare un `ask`/`allow`/`deny` come negli hook di impostazioni | `classic.PreToolUse` | Stessa semantica e stessa forma di risultato dei settings hooks. |
| Cambiare solo l'esito dei permessi | `tool.check` | E' la decisione, non la chiamata (sezione 3.3). |
| Sostituire l'output di un tool come lo vede il modello | `tool.call` dopo `next`, oppure `classic.PostToolUse` con `updatedToolOutput` | Vedi la nota sopra. |
| Intervenire sul prompt prima che parta | `prompt.submit` | Ha `drop`, `context`, `origin`; `classic.UserPromptSubmit` ha `suppressOriginalPrompt` e `sessionTitle`. |
| Reagire a ogni avvio, anche dopo `/clear`, `/resume`, `/branch` | `classic.SessionStart` con matcher su `source` | `session.start` non scatta dopo `/clear` (e la web dice lo stesso per `/resume` e `/branch`). |
| Salvare stato all'uscita | `session.end` | `classic.SessionEnd` ha gli stessi `reason` ma e' un hook classico; vedi i limiti di tempo in 1.7. |
| Reagire a una notifica | `classic.Notification` | `$.ui.notify` produce una notifica "udita due volte": qui e come op event `ui.notify`. Due mod che si rimandano la notifica si richiamano all'infinito (sezione 5.1). |
| Fermare la sessione o far continuare il modello | `classic.Stop` / `classic.SubagentStop` | `block` o `preventContinuation`. |

Per ripristinare `$.state` dopo `/clear`, `/resume`, `/branch` la documentazione indica di copiare i valori da `$.store` a `$.state` in un hook `classic.SessionStart` con `{ source: ['clear', 'resume', 'fork'] }` (un `/branch` riporta `fork`); `classic.SessionStart` scatta anche all'avvio e dopo la compattazione, che NON azzera `$.state`, da cui il filtro. [doc ufficiale]

---

## 5. I 62 op events e gli eventi dei noun

### 5.1 Regole generali

[verificato 2.1.296, D:6833-6843, D:7195-7199]

- Un op event e' una chiamata a `$` servita dall'host, vista come evento. Il nome e' `<namespace>.<metodo>` (`fs.write` per `$.fs.write(path, text)`). Sono 62, una per ogni metodo di `$` che non e' gia' un engine event, e tutti agganciabili per nome, con un glob (`fs.*`) o con `*`.
- `e` e' l'argomento della chiamata "come attraversa verso l'host" (congelato). Dove il metodo ha piu' parametri `e` li raccoglie in un oggetto (`$.fs.write(path, text)` => `{ path, text }`).
- Il risultato e' `ValueOrDeny<V>`: `{ value: V }` oppure `{ deny: string }`. `V` e' il tipo che il metodo di `$` restituisce.
  - Passare: `return next(e)`.
  - Riscrivere: `return next({ ...e, campo })`.
  - Rifiutare: `{ deny: 'motivo' }`: la promise del CHIAMANTE viene rigettata con il motivo.
  - Rispondere: `{ value }`: la chiamata si risolve a `value` senza arrivare all'host (`core` e' l'implementazione dell'host).
  - Per i metodi `void` la risposta e' `{ value: undefined }`.
- La chiamata di un plugin esegue "la stessa catena con il solo hook chiamante saltato": gli altri hook, anche altri hook dello stesso plugin, la vedono. Il d.ts descrive pero' gli hook "sopra il chiamante": se quelli sotto la vedano non e' esplicito (L10). `next.origin` (`{ plugin, tier }`) nomina il chiamante. [verificato 2.1.296, D:4706 + 03_dollar_api_namespaces.md]
- Nessun hook gira sotto il proprio frame: se un'azione tua solleva un evento che il tuo stesso hook aggancia, quell'hook non gira e, se ha `.catch`, risponde l'handler con `kind: 're-entry'` (sezione 1.8).
- Campi "pinned" (identita', non riscrivibili): `state.get/set` `plugin`, `key`, `id`; `env.get/set` `name`; `ui.open` `id` (si puo' cambiare `title` o rifiutare, mai rinominare); `ui.close` `id` e `origin`. [verificato 2.1.296, D:7019, D:7118, D:7177]
- Un `{ deny }` restituito DOPO che `next(e)` ha risposto fa fallire l'hook per `state.set` e `env.set` (anche se viene dal `.catch`); dal 2.1.292 il changelog lo riporta come fallimento dell'hook, per nome. [verificato 2.1.296, D:7126, D:7186 + doc ufficiale]
- Guardie: un hook di guardia su un op event segue le stesse regole di 1.9: ha `.catch` che rifiuta con `{ deny }`. Il d.ts lo dice per l'intero gruppo ("A guard that fails is skipped and the call goes on, unless its `.catch` answers `{ deny }` in its place"). [verificato 2.1.296, D:6843]
- Costo e frequenza: un hook su `*`, `fs.*`, `store.*` o `clock.*` gira su ogni chiamata di ogni mod, `clock.now` e `store.get` inclusi. Stringi il pattern o il matcher e non fare I/O nell'hook. [dedotto]
- Eco: una notifica (`$.ui.notify`) e' udita due volte, come op event `ui.notify` e da `classic.Notification`. "Due mod che notificano di nuovo da un timer appena ne sentono una si fanno eco senza fine: nulla nel motore li ferma." [verificato 2.1.296, D:7042]
- Quali chiamate vede una policy: le chiamate fatte tramite `$` (da plugin e, in alcuni casi, dal motore: `ui.close` per la persona e per lo scaricamento). Un mod che scrive un file via `fs.write` e' visibile a `on('fs.write')`; il tool `Write` di Claude no (e' un `tool.call`). [dedotto dalla definizione]

### 5.2 Tabella dei 62

Colonne: argomento `e` (`{}` = nessun campo); `value` della risposta; note. I tipi nominati (`ToolInfo`, `Settings`, ...) sono descritti in `04_api_dollar_namespaces.md`. "signal non attraversa" = l'`AbortSignal` della chiamata non arriva all'hook: abortisce la dispatch. [verificato 2.1.296, D:6844-7193 per `e`, D:7205-7313 per `value`]

| Evento | `e` | `value` | Note |
| :- | :- | :- | :- |
| **Modelli, audio, MCP** | | | |
| `model.complete` | `{ model, prompt, system?, promptBlocks?, systemBlocks?, maxTokens?, effort?, timeoutMs? }` | `{ isAnswered: true, text, usage }` | Testo come stringhe e blocchi accanto; signal non attraversa. `{ value }` risponde senza chiamare il modello. |
| `model.classify` | `{ text, labels, options? }` | `string \| undefined` | |
| `model.fork` | `{ prompt }` | `ModelCompleteResult` oppure `{ isAnswered: false, reason: 'nothing-to-fork' }` | |
| `audio.play` | `{ clip, shouldLoop, gain? }` | `void` | signal non attraversa. |
| `audio.speak` | `{ text, voice? }` | `{ via: 'system' }` | Si pronunciano i primi 4096 caratteri. |
| `mcp.call` | `{ server, tool, args }` | `{ content, isError, structuredContent? }` | |
| `mcp.connect` | `{ server }` | `{ isConnected: true, server }` | |
| **Sessione (12)** | | | |
| `session.cwd` | `{}` | `string` | |
| `session.root` | `{}` | `string` | |
| `session.model` | `{}` | `string` | |
| `session.turns` | `{}` | `number` | |
| `session.id` | `{}` | `string` | |
| `session.messages` | `{ agentId?, as? }` | `SessionMessagesValue` | `{}` = conversazione principale; `{ agentId }` un suo agente; `{ deny }` per un `agentId` non leggibile. |
| `session.repo` | `{}` | `{ root, remote, internal, name } \| null` | |
| `session.surface` | `{}` | `RenderSurface \| null` | DEPRECATO con `$.session.surface()`: aggancia `session.surfaces`. |
| `session.surfaces` | `{}` | `readonly RenderSurface[]` | |
| `session.authorize` | `{}` | `{ handle, kind: 'bearer' \| 'api-key' }` | Il d.ts parla di handle di credenziale, o null dove la sessione non ha credenziale di prima parte. Non rivelare mai l'handle (08). |
| `session.usage` | `{ breakdown?, columns? }` | `SessionUsage` | Senza `breakdown` la chiamata e' gratuita. |
| `session.version` | `{}` | `SessionVersion` | |
| **Turni, prompt, registri** | | | |
| `turn.abort` | `{ turnId }` | `void` | |
| `prompt.read` | `{}` | `PromptBox` (`text`, `cursor`) | |
| `tool.list` | `{}` | `ToolInfo[]` | |
| `tool.register` | `{ name, description, inputSchema, isDeferred? }` | `{ tool }` | `{ tool }` e' il nome completo `mcp__<plugin>__<name>`. |
| `command.list` | `{}` | `CommandInfo[]` | |
| `command.register` | `{ name, description, argumentHint?, immediate? }` | `{ command }` | |
| `config.list` | `{}` | `ConfigRow[]` | |
| `agent.list` | `{}` | `AgentInfo[]` | |
| `agent.register` | `AgentSpec` (`name`, `description`, `prompt`, `tools?`, `model?`, ...) | `{ agent }` | Un hook sopra riscrive qualunque campo; il tipo resta del chiamante. |
| **Interfaccia (12)** | | | |
| `ui.toast` | `{ text, timeoutMs? }` | `void` | |
| `ui.status` | `{ text: string \| undefined }` | `void` | `text` indefinito cancella la riga. |
| `ui.log` | `{ text, to }` | `void` | `to` e' sempre presente (`'transcript' \| 'debug'`); `next({ ...e, to: 'debug' })` toglie la riga dallo schermo. |
| `ui.notice` | `{ tool_use_id, text: string \| undefined }` | `void` | |
| `ui.invalidate` | `{ event }` | `void` | `event`: un evento di render o `prompt.section`, `prompt.context`, `prompt.attachment`, `tool.describe`, `command.describe`, `config.describe`. |
| `ui.open` | `{ id, title?, focus?, closeOnEscape?, holdToasts?, rows?, columns? }` | `{ isPlaced: true }` | Un hook sopra puo' cambiare `title` o rifiutare con `{ deny }`, mai rinominare (`id` pinned). |
| `ui.close` | `{ id, origin: { kind: 'plugin' \| 'person' \| 'unload' } }` | `void` | Sollevato anche dal motore per la persona (`person`) e per lo scaricamento (`unload`). Era "Interface" sulla web. |
| `ui.panes` | `{}` | `readonly UiPane[]` | Le pane aperte dal plugin chiamante. |
| `ui.selection` | `{}` | `{ text, requestId? } \| undefined` | Non nelle tabelle web. |
| `ui.copy` | `{ text, surface? }` | `{ isCopied: true }` | `surface` riempita con la prima della sessione se omessa; riscrivibile, rifiutabile, rispondibile. |
| `ui.notify` | `{ text, title? }` | `{ isSent: true, channel }` | `title` = nome del plugin se omesso o vuoto; rischio di eco (5.1). `channel`: `iterm2`, `iterm2_with_bell`, `kitty`, `ghostty`, `terminal_bell`. |
| `ui.blit` | `RasterBlitArgs \| ImageBlitArgs` | `{ deny?: string }` | Un hook sopra puo' riscrivere `cells` o `source`, o rifiutare. |
| **File system (6)** | | | |
| `fs.read` | `{ path, as }` | `string \| { base64 }` | `as` e' `'text'` se il chiamante non ha chiesto `'bytes'`. |
| `fs.write` | `{ path, text }` | `void` | |
| `fs.list` | `{ path }` | `FsEntry[]` | |
| `fs.exists` | `{ path }` | `boolean` | |
| `fs.stat` | `{ path, resolve }` | `{ kind, size, mtimeMs, isLink, realPath? }` | `resolve` e' `false` se il chiamante non ha chiesto dove atterra il percorso. |
| `fs.ancestors` | `{ names, of?, below? }` | `readonly FsAncestor[]` | |
| **Store e state (6)** | | | |
| `store.get` | `{ key }` | `unknown` | |
| `store.set` | `{ key, value }` | `void` | |
| `store.delete` | `{ key }` | `void` | |
| `store.keys` | `{}` | `string[]` | |
| `state.get` | `{ plugin, key, id? }` (con un contratto dichiarato, una variante per valore) | `{ value, version }` | Identita' pinned. Un valore mai scritto e' `undefined` a versione 0. |
| `state.set` | `{ plugin, key, id?, value, previous?, ifVersion? }` | `{ isSet, version }` | `plugin`, `key`, `id` pinned; `value` e' dell'hook da riscrivere (`next({ ...e, value })`), cosi' un plugin che non possiede il valore lo cambia; `previous` e' dell'host. Sollevato dal proprietario del valore. `deny` dopo `next` fa fallire l'hook. |
| **Clock (4)** | | | |
| `clock.now` | `{}` | `number` | Millisecondi dall'epoca. |
| `clock.sleep` | `{ ms }` | `void` | signal non attraversa: abortisce la dispatch. |
| `clock.after` | `{ ms }` | `void` | `fn` resta nell'ambiente del plugin e gira a dispatch risolta. |
| `clock.every` | `{ ms }` | `void` | Una dispatch per periodo: `fn` gira a ogni risoluzione e si chiede il periodo successivo. |
| **Rete, processi, ambiente** | | | |
| `http.fetch` | `{ url, init? }` | `{ status, ok, headers, text }` | `init`: `method?`, `headers?`, `body?`, `auth?`, ... |
| `process.run` | `{ argv, init? }` | `{ exitCode, stdout, stderr, isStdoutTruncated, isStderrTruncated }` | `init`: `cwd?`, `env?`, `stdin?`, `timeoutMs?`. |
| `process.spawn` | `{ argv, cwd?, env?, input? }` | `{ code, signal }` | ANCHE evento in streaming (sezione 7): l'hook e' un `async function*`. `{ deny }` rigetta lo stream del chiamante e uccide un figlio in corso. |
| `settings.read` | `{ source? }` | `Settings` | `source`: `user`, `project`, `local`, `flag`, `policy`. |
| `env.get` | `{ name }` | `string \| undefined` | `name` pinned. |
| `env.set` | `{ name, value? }` | `void` | `name` pinned; senza `value` la variabile viene rimossa. `deny` dopo `next` fa fallire l'hook. |

Controllo dei conteggi: 7 (modelli, audio, MCP) + 12 (sessione) + 9 (turni, prompt, registri) + 12 (interfaccia) + 6 (file system) + 6 (store e state) + 4 (clock) + 6 (rete, processi, ambiente) = 62. [verificato 2.1.296, script]

### 5.3 Eventi dei noun (`<noun>.<metodo>`)

[verificato 2.1.296, D:6690-6750, D:7652]

- Un plugin aggiunge un noun a `$` in un passo di `engine.create` e ne dichiara il tipo con `declare module 'claude-code' { interface EngineInterface { voice: Voice } }`. Il dettaglio di come si dichiara e si usa un noun sta in `06_stato_store_contratti_noun.md`.
- Ogni MEMBRO FUNZIONE del noun diventa un evento `<noun>.<metodo>`: `e` e' il PRIMO PARAMETRO del metodo (`{}` se non ne ha), il risultato e' `{ value } \| { deny }` con `value` uguale al tipo atteso dal metodo. Un membro che non e' una funzione non e' un evento.
- Conseguenza di progetto [dedotto]: se vuoi che altri mod possano guardare o riscrivere le chiamate al tuo noun, dai ai metodi UN solo parametro oggetto (`say(req: { text: string })`), non parametri posizionali: gli altri hook vedono solo il primo.
- Valgono le regole degli op events (5.1): il chiamante e' saltato, un hook sopra puo' rifiutare con `{ deny }` o rispondere con `{ value }`, e il noun sotto un tuo hook puo' causare un `re-entry` con `cause: 'lent'`.
- Un hook su `*` vede anche questi eventi: `e` e' `unknown` finche' `next.is(...)` non restringe. Per questo il set dei nomi non e' chiuso.

Esempio (compilato con `tsc`; non eseguito in una sessione reale):

```ts
import type { Register } from 'claude-code'

declare module 'claude-code' {
  interface EngineInterface {
    voice: { say(req: { text: string }): Promise<{ spoken: boolean }> }
  }
}

export const register: Register = on => {
  // plugin A: aggiunge il noun (post-ordine: si parte da cio' che e' stato costruito)
  on('engine.create', async (_$, e, next) => {
    const built = await next(e)
    return { ...built, voice: { say: async (req: { text: string }) => ({ spoken: req.text.length > 0 }) } }
  })

  // plugin B (altro modulo): guarda le chiamate a voice.say di chiunque altro
  on('voice.say', ($, e, next) =>
    /password/i.test(e.text) ? { deny: 'voice.say: testo non ammesso' } : next(e),
  ).catch(($, e, next) => next.called ? next(e) : { deny: 'voice.say: guard fallito' })
}
```

Il secondo hook e' nello stesso file solo per brevita': in pratica sta in un altro plugin. Se i due hook stanno nello stesso plugin, quando il plugin chiama `$.voice.say` il suo hook `voice.say` viene saltato (e' il chiamante).

### 5.4 Quando agganciare un op event

| Obiettivo | Evento | Nota |
| :- | :- | :- |
| Vietare a ogni altro mod la scrittura di certi file | `fs.write` | Vedi R11. Non copre il tool `Write` di Claude (`tool.call`). |
| Permettere solo HTTPS o solo certi host | `http.fetch` | Matcher `{ url: /^http:\/\// }`. |
| Impedire `process.run`/`process.spawn` di certi eseguibili | `process.run`, `process.spawn` | `argv[0]`. Su Windows confronta anche la forma con `.exe` [dedotto]. Per `process.spawn` l'hook e' un generatore (R14). |
| Impedire a un mod di cambiare variabili d'ambiente | `env.set` | `deny` dopo `next` fa fallire l'hook. |
| Controllare che cosa un mod legge/scrive nello stato | `state.get`, `state.set` | Matcher su `plugin` e `key`. Con un contratto dichiarato `e` e' tipizzato per valore. |
| Tenere un log fuori dallo schermo | `ui.log` | `next({ ...e, to: 'debug' })`. |
| Vedere quali modelli e prompt usano i mod | `model.complete` | `e.model`, `e.prompt`; puo' rispondere con `{ value }`. |
| Audit generale | `*` o `fs.*`/`http.*`/`process.*` con `next.origin.plugin` | Stai leggero: gira su ogni chiamata. |

La governance (quali mod ammettere, come rifiutarli con `plugin.register`) sta in `08_sicurezza_e_governance.md`.

---

## 6. Tool built-in tipizzati

### 6.1 Restringere `e` per tool

[verificato 2.1.296, D:12652-12673, D:12963-13040]

- `ToolCallInput` e' un'unione discriminata dal campo `tool`: per i tool built-in gli argomenti sono campi di primo livello accanto a `tool` e `tool_use_id`; per i tool MCP vale `McpToolInputs`.
- Dopo `e.tool === 'Bash'`, oppure sotto un matcher `{ tool: 'Bash' }`, `e.command` e' `string` e una riscrittura con `next({ ...e, ... })` e' controllata contro lo schema di Bash. Un matcher a array (`{ tool: ['Edit', 'Write'] }`) restringe all'unione delle varianti.
- Campi riservati (una riscrittura che li cambia e' rifiutata): `tool`, `tool_use_id`, `agentId`. `requestMeta` e' dell'hook da impostare (unica chiave ammessa `anthropic/sources`, stringa fino a 256 KiB).
- Un hook su piu' eventi (`tool.*`, `*`) restringe solo con `next.is('tool.call', e)` e poi con `e.tool === '...'`.
- Per un tool MCP o per un tool che la tua build potrebbe non avere: matcher RegExp (`{ tool: /^mcp__github__/ }`) e `String(e.tool)`; senza i tipi generati `claude-code-mcp` `e` ha firma d'indice e `ran.result` e' `unknown`.

Esempio completo in R4 e R5 (sezione 9).

### 6.2 `NextResultFor` e il risultato di `tool.call`

[verificato 2.1.296, D:6655-6681, D:12700-12800; estratto abbreviato]

```ts
type NextResultFor<N extends EventName, O, T extends string> =
  [N] extends ['tool.call'] ? ToolCallResult<T> : O

type ToolCallResult<Name extends string = string> =
  | { deny: string }                                   // rifiutata (gli altri campi sono undefined)
  | { result: ToolResultOf<Name>; context?: readonly string[]; ref?: number;
      text?: string; isReadOnly?: true }               // risposta del tool o di un hook
  | { isError: true; result: unknown; text?: string; ref?: number;
      context?: readonly string[]; isReadOnly?: true } // il tool ha riportato un errore
```

- `next(e)` su `tool.call` si risolve a `ToolCallResult<T>` con `T` il tool restretto: `ran.result` e' il record di Bash solo dopo che `e.tool === 'Bash'` E dopo aver escluso i rami `deny` e `isError`. Un `e` non ristretto nomina ogni tool e `ran.result` resta `unknown`.
- Discriminare in questo ordine: `ran.deny !== undefined` (rifiutata) => `ran.isError === true` (errore del tool: `result` e' il testo d'errore o `undefined`, MAI il record tipizzato; leggi `ran.text`) => altrimenti `ran.result` tipizzato.
- Dal core il risultato e' `{ ref, result, text }`, con `isError: true` se il tool ha riportato un errore, e `isReadOnly: true` se il tool ha trattenuto l'input come sola lettura (non per le chiamate che causa). `ref` nomina i messaggi prodotti dal core: ritornare l'oggetto ricevuto li fa usare tali e quali; su una risposta propria (`{ result }`) `ref` e `text` mancano.
- `context` e' cio' che il modello legge dopo il risultato e la persona non vede (un promemoria, come quello di un PostToolUse). Viene tenuto intero da `next`; oltre 100.000 caratteri (200.000 in totale) diventa testa + percorso.
- Una risposta propria `{ result }` e' validata contro lo schema di output del tool quando ne ha uno, mappata per il modello con il mapper del tool e registrata nel transcript come risultato del tool. Una forma sbagliata fa fallire l'hook.
- Un `{ deny }` dopo `await next(e)` non annulla nulla: il tool e' gia' girato e il modello legge `<tool> ran, and a plugin withheld its result: <text>`.
- Anche `$.tool.call(input)` ha lo stesso tipo (`ToolCallOverloads`): risultato tipizzato per il tool che l'input nomina in modo letterale, generico altrimenti; `tool_use_id` e `agentId` nell'input vengono scartati; accetta `consent?: string`.

### 6.3 Nomi dei tool: Windows e altre build

- La tabella 6.4 e' "quello che questa build registra su questa macchina" (la build Linux che ha generato il d.ts). Un tool che un'altra build ha, come `Glob` e `Grep`, che una build nativa macOS/Linux non registra, si confronta con `String(e.tool)`. [doc ufficiale, reference.md]
- Su Windows i comandi di shell passano dal tool `Bash` (Git Bash) se Git for Windows e' installato, altrimenti dal tool `PowerShell`; con Git for Windows possono esistere entrambi. Il tool `PowerShell` NON e' tra i 79 del d.ts di riferimento. Una guardia scritta solo per `Bash` non vede i comandi `PowerShell`: usa `{ tool: /^(Bash\|PowerShell)$/ }` (R1, variante Windows). [doc ufficiale + dedotto]
- I campi di `PowerShell` non sono dichiarati nel d.ts di riferimento; accedi con `'command' in e && typeof e.command === 'string'`. [dedotto]
- I nomi dei tool MCP sono `mcp__<server>__<tool>`; un tool registrato da un plugin con `$.tool.register({ name })` si chiama `mcp__<plugin>__<name>`.
- Non dare per scontato che un tool esista: la lista e' quella che la build registra sulla macchina e puo' dipendere anche dalla configurazione. [dedotto]

### 6.4 I 79 tool del d.ts di riferimento

Fonte: `interface BuiltinToolInputs` (D:15996-16842) e `interface BuiltinToolResults` (D:16849-21537). Gli input sono i campi di `e` accanto a `tool` e `tool_use_id` (la forma completa di `e` ha anche `agentId?` e `requestMeta?`). Il risultato e' `ran.result` dopo aver escluso `deny` e `isError`. `...` = elenco troncato per brevita'; l'elenco completo e' alla riga indicata nell'ultima colonna (input / risultato). [verificato 2.1.296, calcolato con script; 79 righe]

| Tool (`e.tool`) | Input: campi di `e` (`?` = opzionale) | Risultato: campi di primo livello di `ran.result` | D (input / risultato) |
| :- | :- | :- | :- |
| `Agent` | description, prompt, subagent_type?, model?, effort?, name?, team_name?, mode?, isolation? | record con `agentId`, `content`, `agentType?`, `handback?`, `handbackReport?`, `resolvedModel?`, `modelsUsed?`, ...; in unione con `AgentCallRecord` e `AgentTeammateRecord` | D:15996 / D:16850 |
| `AppifactRepl` | skill?, artifact?, code | output, stderr, exitCode, signal, note?, seen? | D:16016 / D:16950 |
| `Artifact` | action?, file_path?, asset?, file_paths?, from_url?, asset_ids?, favicon?, icon?, files?, ... | created_from_type, already_created?, url, version, path?, title?, type, own_files, type_files, files_written?, files_removed?, auto_open?, warnings?, ... | D:16024 / D:16972 |
| `ArtifactCheck` | action | stessa forma di `Artifact` (dichiarata a parte) | D:16095 / D:17816 |
| `ArtifactComments` | action, url?, thread_id?, text?, cursor?, acknowledge_duplicate?, on? | stessa forma di `Artifact` (dichiarata a parte) | D:16098 / D:18660 |
| `ArtifactData` | action, url?, writes?, collection?, ids?, doc_id?, query?, field?, old_str?, ... | stessa forma di `Artifact` (dichiarata a parte) | D:16114 / D:19504 |
| `AskUserQuestion` | questions, answers?, annotations?, metadata? | questions, answers, response?, annotations?, afkTimeoutMs?, followUp? | D:16163 / D:20348 |
| `Bash` | command, timeout?, description?, dangerouslyDisableSandbox? | stdout, stderr, rawOutputPath?, interrupted, isImage?, backgroundTaskId?, backgroundedByUser?, backgroundedByTurnAbort? | D:16192 / D:20394 |
| `ClaudeDesign` | operation, arguments | operation, content, isError? | D:16202 / D:20476 |
| `CronCreate` | cron, prompt, recurring?, durable? | id, humanSchedule, recurring, durable? | D:16208 / D:20481 |
| `CronDelete` | id | id | D:16218 / D:20487 |
| `CronList` | (nessuno) | jobs | D:16222 / D:20490 |
| `DesignSync` | method, projectId?, path?, writes?, deletes?, planId?, files?, paths?, name?, ... | unione per `method`: `method, notice?` + `projects` / `projectId, name, type?, ownerDisplayName?, isOwned?, canEdit?` / `paths` / ... | D:16223 / D:20500 |
| `Edit` | file_path, old_string, new_string, replace_all? | filePath, oldString, newString, originalFile, structuredPatch, userModified, replaceAll, gitDiff?, staged? | D:16278 / D:20562 |
| `enable__mcp__claude-in-chrome` | task? | message | D:16288 / D:20596 |
| `enable__mcp__remote-devices__Claude_Browser` | task? | message | D:16292 / D:20599 |
| `enable__mcp__remote-devices__computer` | task? | message | D:16296 / D:20602 |
| `EndConversation` | (nessuno) | ended, message | D:16300 / D:20605 |
| `EnterPlanMode` | (nessuno) | message | D:16301 / D:20609 |
| `EnterWorktree` | name?, path? | worktreePath, worktreeBranch?, message | D:16302 / D:20613 |
| `ExitPlanMode` | allowedPrompts? | plan, isAgent, filePath?, hasTaskTool?, planWasEdited?, awaitingLeaderApproval?, requestId? | D:16308 / D:20618 |
| `ExitWorktree` | action, discard_changes? | action, originalCwd, worktreePath, worktreeBranch?, tmuxSessionName?, discardedFiles?, discardedCommits?, restoredCwd?, originalCwdMissing?, message | D:16317 / D:20633 |
| `FetchInboxMessage` | file_id | ok, file_id?, message_id?, enveloped_text?, body?, sender_display?, sender_kind?, source?, slack_permalink?, received_at?, ... | D:16323 / D:20647 |
| `GetTask` | taskId | unione di piu' forme: `taskId, statusMessage, createdAt, lastUpdatedAt, status`; la seconda aggiunge `result` | D:16327 / D:20661 |
| `Glob` | pattern, path? | durationMs, numFiles, filenames, truncated, totalMatches?, countIsComplete? | D:16331 / D:20697 |
| `Grep` | pattern, path?, glob?, output_mode?, -B?, -A?, -C?, context?, -n?, -i?, -o?, type?, head_limit?, offset?, multiline? | mode?, numFiles, filenames, content?, numLines?, numMatches?, totalFiles?, totalLines?, appliedLimit?, appliedOffset? | D:16337 / D:20711 |
| `ListAgents` | channel?, q? | listing, sections?, notes? | D:16369 / D:20723 |
| `ListConnectors` | keywords? | connectors, opt_in_required?, message? | D:16375 / D:20742 |
| `ListMcpResourcesTool` | server? | uri, name, mimeType?, description?, server | D:16379 / D:20749 |
| `ListPlugins` | keywords? | results | D:16383 / D:20761 |
| `ListSkills` | keywords? | results | D:16387 / D:20772 |
| `LSP` | operation, filePath, line, character, query? | operation, result, filePath, resultCount?, fileCount? | D:16391 / D:20783 |
| `memory_list` | store?, path_prefix?, cursor? | outcome, store_kind?, entries?, remaining?, stores?, reason?, message? | D:16403 / D:20795 |
| `memory_read` | store, path | outcome, path, store_kind?, content?, updatedAt?, version?, reason?, message? | D:16411 / D:20813 |
| `memory_write` | store, path, content, if_version | outcome, path, store_kind?, version?, bytes?, content?, op?, currentVersion?, currentContent?, reason?, ... | D:16417 / D:20823 |
| `Monitor` | description, timeout_ms, command?, ws? | taskId, timeoutMs, persistent? | D:16427 / D:20836 |
| `NotebookEdit` | notebook_path, cell_id?, new_source, cell_type?, edit_mode? | new_source, old_source?, cell_id?, cell_type, language, edit_mode, error?, notebook_path, original_file, updated_file | D:16440 / D:20844 |
| `OfferChromeSetup` | reason? | outcome | D:16452 / D:20866 |
| `Poll` | (nessuno) | content, eventCount, remainingWakeCount, media?, provenance?, declared? | D:16456 / D:20869 |
| `Projects` | method, path?, content?, local_path?, present_to_user?, query?, n? | unione per `method`: `method, notice?` + `name, description, instructions, docs, files?, sync_sources?, knowledge` / `path, file_kind?, content?` / ... | D:16457 / D:20903 |
| `propose_skills` | proposals | proposalCount | D:16472 / D:20979 |
| `ProposeGoal` | condition, ask_user? | condition, askUser | D:16487 / D:20983 |
| `PublishPlugin` | path, destination?, description?, replace?, shown?, question? | state, refusal?, lines | D:16493 / D:20989 |
| `PushNotification` | message, status | message, pushSent?, localSent?, disabledReason?, sentAt? | D:16562 / D:20994 |
| `Read` | file_path, offset?, limit?, pages?, allow_large? | unione per `type`: `text` / `image` / `notebook` / `pdf` / `parts` / `file_unchanged`; tutte con `file`; `text`: `file.{filePath, content, numLines, startLine, totalLines, truncatedByTokenCap?}`; `artifactRead?` su alcune | D:16567 / D:21002 |
| `ReadMcpResourceDirTool` | server, uri | resources, error? | D:16579 / D:21094 |
| `ReadMcpResourceTool` | server, uri | contents, error? | D:16585 / D:21107 |
| `ReadNotifications` | (nessuno) | notifications, remaining, read_at? | D:16591 / D:21121 |
| `RefreshMcpTools` | server? | server, status, toolCount?, added?, removed?, error? | D:16592 / D:21139 |
| `RemoteTrigger` | action, trigger_id?, session_id?, cursor?, body? | status, json, summary? | D:16596 / D:21153 |
| `ReportFindings` | level?, findings | count, level?, findings | D:16607 / D:21158 |
| `request_computer` | task? | message | D:16630 / D:21183 |
| `ScheduleWakeup` | delaySeconds?, reason?, prompt?, stop?, noop? | scheduledFor, clampedDelaySeconds, wasClamped, stopped?, cancelledWakeups? | D:16633 / D:21186 |
| `SearchMcpRegistry` | keywords | results, opt_in_required?, message? | D:16645 / D:21198 |
| `SearchPlugins` | keywords | results | D:16649 / D:21205 |
| `SearchSkills` | keywords | results | D:16653 / D:21216 |
| `SendFeedback` | type, title, details, area?, failure_mode?, task_category? | success, message | D:16657 / D:21227 |
| `SendFile` | to, files, message? | success, message, msg_id?, files | D:16671 / D:21231 |
| `SendMessage` | to, summary?, message, notify_when_idle? | `unknown` (non tipizzato) | D:16679 / D:21244 |
| `SendUserFile` | files, caption?, status, display? | caption?, display?, attachments, rendered_locally? | D:16689 / D:21245 |
| `SendUserMessage` | message | message, attachments?, sentAt?, rendered_locally? | D:16699 / D:21270 |
| `ShareOnboardingGuide` | mode, short_code? | status, share_url?, short_code?, message | D:16703 / D:21295 |
| `ShowOnboardingRolePicker` | (nessuno) | role?, dismissed? | D:16709 / D:21301 |
| `Skill` | skill, args? | due forme: inline (`success, commandName, allowedTools?, model?, status?, readOnly?`) o forked (`success, commandName, status, agentId, result, background?`) | D:16710 / D:21305 |
| `SuggestConnectors` | uuids | connectors, opt_in_required?, message? | D:16716 / D:21332 |
| `SuggestPluginInstall` | contextLabel, plugins, trigger? | contextLabel, plugins, note, trigger? | D:16720 / D:21339 |
| `SuggestSkills` | keywords, contextLabel?, trigger? | results, trigger? | D:16736 / D:21349 |
| `TaskCreate` | subject, description, activeForm?, metadata? | task | D:16743 / D:21361 |
| `TaskGet` | taskId | task | D:16753 / D:21367 |
| `TaskList` | (nessuno) | tasks | D:16757 / D:21377 |
| `TaskStop` | task_id?, shell_id? | message, task_id, task_type, command? | D:16758 / D:21386 |
| `TaskUpdate` | taskId, subject?, description?, activeForm?, status?, addBlocks?, addBlockedBy?, owner?, metadata? | success, taskId, updatedFields, error?, statusChange? | D:16764 / D:21396 |
| `TodoWrite` | todos | oldTodos, newTodos | D:16784 / D:21406 |
| `ToolSearch` | query, max_results | matches, query, total_deferred_tools, pending_mcp_servers?, failed_mcp_servers? | D:16792 / D:21420 |
| `WaitForMcpServers` | servers? | ready, connected, cached?, failed, stillPending, needsAuth, disabled, unconfigured?, unknown | D:16798 / D:21431 |
| `WebFetch` | url, prompt, offset? | bytes, code, codeText, result, durationMs, url, artifactRead? | D:16802 / D:21442 |
| `WebSearch` | query, allowed_domains?, blocked_domains?, mode | query, results, durationSeconds, searchCount? | D:16810 / D:21461 |
| `Workflow` | script?, name?, description?, title?, args?, scriptPath?, resumeFromRunId? | status, taskId, taskType?, workflowName?, runId?, summary?, transcriptDir?, scriptPath?, sessionUrl?, warning?, ... | D:16820 / D:21483 |
| `Write` | file_path, content | type, filePath, content, structuredPatch, originalFile, gitDiff?, userModified?, staged? | D:16836 / D:21504 |

Note sui tool piu' agganciati [verificato 2.1.296]:
- `Bash`: input `command`, `timeout?`, `description?`, `dangerouslyDisableSandbox?`. Risultato `{ stdout, stderr, interrupted, ... }` con molti campi opzionali (`backgroundTaskId?`, `timedOutAfterMs?`, `gitOperation?`, `persistedOutputPath?`, ...).
- `Read`: input `file_path`, `offset?`, `limit?`, `pages?`, `allow_large?`. Risultato: unione per `type` (`text`, `image`, `notebook`, `pdf`, `parts`, `file_unchanged`); restringi con `ran.result.type === 'text'` per leggere `ran.result.file.content`.
- `Edit`: input `file_path`, `old_string`, `new_string`, `replace_all?`. Risultato `{ filePath, oldString, newString, originalFile, structuredPatch, userModified, replaceAll, gitDiff?, staged? }`.
- `Write`: input `file_path`, `content`. Risultato `{ type: 'create' \| 'update', filePath, content, structuredPatch, originalFile, ... }`.
- `Agent`: input `description`, `prompt`, `subagent_type?`, `model?: 'sonnet' \| 'opus' \| 'haiku' \| 'fable'`, `effort?`, `name?`, `team_name?`, `mode?`, `isolation?: 'worktree' \| 'remote'`. Per rifiutare o cambiare un subagente a monte usa `agent.spawn` (R13).
- `Glob` e `Grep`: vedi la riga della tabella; `Grep` ha i flag `-B`, `-A`, `-C`, `-n`, `-i`, `-o` come chiavi con trattino (nei matcher e negli accessi: `e['-i']`).
- `AskUserQuestion`: e' il tool che `$.ui.ask` solleva; un hook `tool.*` o `*` lo vede come ogni altro (R12).

---

## 7. Eventi in streaming (`turn.step` e `process.spawn`)

### 7.1 Quali sono e come cambia l'hook

[verificato 2.1.296, D:12143-12210, D:5195-5209]

- Gli eventi che fanno streaming sono esattamente due: `turn.step` (una richiesta al modello dentro un turno; i chunk sono i pezzi della risposta) e `process.spawn` (i pezzi di stdout/stderr di un processo figlio finche' gira). Per `turn.step` il motivo dichiarato e' che "un hook che la vedesse intera non potrebbe cambiare cio' che e' gia' stato mostrato".
- Un hook su uno di questi due eventi e' un `async function*` (generatore asincrono); ogni altro hook e' una funzione async. Una funzione normale e' un errore di tipo anche se ritorna `next(e)`. [verificato 2.1.296 + doc ufficiale]
- `process.spawn` e' ANCHE un op event (sezione 5): e' l'unico op event il cui hook e' un generatore.

Firme (abbreviate, D:12143-12210):

```ts
type StreamHook<N extends 'turn.step' | 'process.spawn'> =
  ($: EngineInterface, e: Frozen<Args<N>>, next: StreamNext<N>) =>
    StreamHookBody<Chunk<N>, EventResult<N>>

type StreamHookBody<C, R> = AsyncGenerator<C, R | void> & { readonly result?: never }
type HookStream<C, R> = AsyncGenerator<C, R> & { readonly result: Promise<R> }
// StreamNext<N> = Pick<Next, 'signal' | 'is' | 'event' | 'origin' | 'budget'>
//   & { (e): HookStream<Chunk<N>, R>; to(e, tier): HookStream<Chunk<N>, R>; trace }
```

### 7.2 Quattro modi di scrivere un hook in streaming

| Intenzione | Codice | Effetto |
| :- | :- | :- |
| Passare | `return yield* next(e)` | I chunk passano invariati e il risultato di `next` e' il tuo. |
| Trasformare i chunk | `const s = next(e); for await (const c of s) yield f(c); return await s.result` | Ogni chunk passa da `f`; il risultato lo leggi da `s.result` dopo il ciclo. |
| Osservare e basta | come sopra con `yield c` invariato | Leggi i chunk (e `usage`) senza cambiarli. |
| Rispondere da solo | `yield` dei tuoi chunk e `return` di un tuo risultato, senza chiamare `next` | Nessuna richiesta al modello (o nessun processo) parte. |

Regole [verificato 2.1.296]:
- "Un chunk ceduto resta: un hook che fallisce a meta' stream viene lasciato dov'era e il resto arriva da sotto." Cosa ritorna esattamente l'hook in quel caso non e' dichiarato (L7).
- "Ritornare niente lascia valere il risultato dell'ultimo `next(e)`."
- Ogni chiamata a `next(e)` apre uno stream NUOVO: per `turn.step` una seconda richiesta al modello, per `process.spawn` un secondo figlio. Un retry costa un'altra richiesta o un altro processo.
- `HookStream.result` si risolve con cio' che il livello sotto ha ritornato quando lo stream e' stato letto fino in fondo; si rigetta se lo stream viene chiuso prima.
- Il risultato dall'ultimo livello e' la risposta che il motore ha trasmesso in streaming: "il valore di un hook cambia cio' che gli hook SOPRA di lui leggono, mai cio' che il motore ha trasmesso". Cio' che esce dall'hook piu' esterno e' cio' che viene mostrato e registrato.
- Budget: il tempo di un hook in streaming "conta solo mentre gira il suo codice, mai a uno `yield` ne' mentre legge sotto di se'". Su `turn.step` e' la somma sull'intera risposta; su `process.spawn` e' per pezzo, da capo a ogni pull (sezione 1.7). Un consumatore lento a valle non consuma il tuo budget; un ciclo di calcolo tra due `yield` si'.
- `next.signal` abortisce se l'utente interrompe o se l'hook ha finito il budget: passalo a ogni attesa.

### 7.3 `turn.step`

- Input `e`: `turnId`, `index`, `model`, `effort?`, `messageCount`, `agentId?`. Riscrivibili solo `model` e `effort`; gli altri sono pinned. [verificato 2.1.296] Cambiare modello o effort invalida la prompt cache (misura di terzi, ctx-handoff). [dedotto]
- Scatta a ogni richiesta al modello del turno, del thread principale o di un subagente (`e.agentId`). [verificato 2.1.296, D:4453-4475]
- Chunk (`TurnStepChunk`), ognuno con `ref?: number` tranne `engine`:

| `kind` | Campi | Che cosa porta |
| :- | :- | :- |
| `text` | `index`, `text` | Un pezzo di testo visibile nel blocco `index` (da 0 nella risposta). Cio' che la persona vede in streaming e cio' che il transcript registra sono la concatenazione di questi pezzi: riscriverli riscrive entrambi; scartarli tutti scarta il blocco. |
| `thinking` | `index`, `text` | Un pezzo di ragionamento. Il blocco di thinking che il transcript conserva e' quello firmato dal modello, come l'ha ricevuto il motore: un thinking che un hook fa uscire senza il blocco del motore dietro e' mostrato e non registrato. |
| `tool` | `index`, `id`, `name` | Inizio di una tool call (`id` = `tool_use_id`). Un blocco il cui chunk `tool` non esce dalla catena NON e' una tool call: il motore non ne registra e non ne esegue. |
| `input` | `index`, `json` | Pezzi degli argomenti della tool call dello stesso `index`. |
| `stop` | `stopReason`, `usage` | Ultimo chunk: perche' il modello si e' fermato e quanto e' costata la richiesta. |
| `engine` | `ref` | Il resto dello stream del motore (busta, inizio/fine blocco, marcatore di retry, tool lato server), opaco. Passalo dov'e' arrivato. Un hook che risponde da solo non ne ha: il motore fornisce il resto. |

- `ref` e' la maniglia del motore: un chunk passato o riscritto con lo spread la conserva; un chunk costruito da zero non ne ha ed e' preso in parola.
- Risultato `TurnStepResult`: `{ turnId, index, answer, toolUses: { name, input }[], serverToolUses?, stopReason, usage: TurnUsage | null }`. `stopReason` e' uno tra `end_turn`, `max_tokens`, `stop_sequence`, `tool_use`, `pause_turn`, `compaction`, `refusal`, `model_context_window_exceeded`, `null`. `serverToolUses` (dal 2.1.290) elenca i tool eseguiti dall'API (per esempio l'advisor). [verificato 2.1.296 + doc ufficiale]
- Per rispondere da soli: ceda `text` e `stop` e ritorna un `TurnStepResult` coerente (R14). Nessuna richiesta parte. [verificato 2.1.296]

### 7.4 `process.spawn`

- Input `e` = la richiesta: `{ argv, cwd?, env?, input? }`. Chunk: `{ stream: 'stdout' | 'stderr', text }` (testo UTF-8 decodificato, non righe; i caratteri multibyte non vengono spezzati). Risultato: `{ code: number | null, signal: string | null }`. [verificato 2.1.296 + 03_dollar_api_namespaces.md]
- Per il chiamante `$.process.spawn({ argv })` E' lo stream, e la fine del ciclo e' la fine del figlio.
- Un `{ deny }` ritornato dall'hook (un generatore puo' fare `return { deny: '...' }`) rigetta lo stream del chiamante e lascia andare il figlio; uno ancora in corso viene ucciso. Se un figlio ha gia' ceduto un pezzo o la sua uscita, il rigetto dice che e' partito o che e' girato. [verificato 2.1.296, D:7164-7170]
- Su Windows un figlio ucciso si legge come exit code e `signal` e' `null`. [verificato 2.1.296]
- Il budget e' per pezzo: un filtro per riga puo' accumulare senza consumare il tempo.

Esempi: R14 (sezione 9). Nel kit di test un hook in streaming ha bisogno di un generatore sottostante scritto a mano (misura di terzi). [dedotto]

---

## 8. Reload e `session.start`

### 8.1 Che cosa succede quando salvi un file

[verificato 2.1.296, D:9298, D:4331-4341 + doc ufficiale reference.md]

- Salvare un file del mod RICARICA il modulo hooks: `register` gira di nuovo in un ambiente nuovo e i timer dell'ambiente precedente vengono scartati ("un reload a caldo cancella le attese pendenti con il vecchio ambiente"). Le opzioni del plugin (`options`) sono fissate per l'attivazione: una loro modifica ricarica il plugin e `register` rigira con il nuovo oggetto (gli hook lo chiudono).
- Che cosa sopravvive:

| Cosa | Sopravvive al reload? | Note |
| :- | :- | :- |
| Variabili e cache a livello di modulo (`let`, `const`, `Map`, contatori) | No | Ricostruiscile in `register` o `session.start`. |
| Timer di `$.clock` (`after`, `every`) e `sleep` in corso | No | Il callback sta nel vecchio ambiente e viene cancellato; riarma i timer in `session.start`. |
| `$.state` | Si' | Tenuto dall'host, versionato; sopravvive al reload del codice ma si azzera su `/clear`, `/resume`, `/branch` (doc ufficiale). Una cache `derive` e' del plugin e si perde col reload. Un atomo con tag `shape` diverso rende il valore vecchio "assente". |
| `$.store` | Si' | JSON persistito tra sessioni e reload; un file condiviso da tutte le sessioni, senza lock tra processi (06). |
| Pane aperte | Si' | `await $.ui.panes()` e' "il registro del motore, non del modulo": un modulo ricaricato trova la pane ancora su. |
| Tool registrati con `$.tool.register` | Da ri-registrare | Misura di terzi (ctx-handoff): il motore li ritira se non vengono registrati di nuovo dopo reload o resume. Registrali in `session.start`. [dedotto] |
| Comandi e agenti registrati con `$.command.register` / `$.agent.register` | Non dichiarato | Il d.ts non dice se sopravvivono al reload: per prudenza ri-registrali in `session.start`. [dedotto] |

- Il reload di un hook gia' in volo non e' descritto nelle fonti (L8). Un hook che gira ancora dopo che `next.signal` ha abortito puo' indugiare `lingerMs` (5 s); la dispatch e' gia' andata avanti senza di lui.
- Cambiamenti di comportamento correlati al reload nel changelog: dal 2.1.295 le chiamate fatte da un mod DURANTE un reload con un worker in riavvio non superano piu' la guardia `.catch` di un altro mod (vengono rifiutate); dal 2.1.296 `$.agent.register` non riesce piu' da un hook che gira ancora dopo che il suo mod e' stato ricaricato o rimosso; dal 2.1.292 un prompt, comando o subagente di avvio non viene piu' accodato due volte alla sostituzione del worker. [doc ufficiale: changelog]

### 8.2 Quando e dove avviene il reload

- Una sessione interattiva osserva le cartelle di `--plugin-dir` e `CLAUDE_CODE_PLUGIN_DIRS`, la cartella dei mod della sessione e i plugin caricati automaticamente da cartelle skills. Una sessione headless `claude -p` carica sempre da zero. Una sessione headless di lunga durata (SDK, desktop) osserva solo con `CLAUDE_CODE_PLUGIN_DIR_WATCH=1`. [doc ufficiale]
- Tempi: i salvataggi durante il turno della sessione ricaricano una sola volta a fine turno, o prima se sta per girare un tool o un comando registrato dal plugin; gli altri salvataggi ricaricano quando la cartella e' tranquilla (un singolo salvataggio entro un quarto di secondo; una serie di salvataggi a pochi secondi di distanza, quando finisce). [doc ufficiale]
- Plugin installati: `/reload-plugins` rilegge; un plugin da un marketplace di cartella con sorgente a percorso relativo si legge da quella cartella; gli altri solo con `claude plugin update` e `/reload-plugins`. Un plugin copiato in cache e' `user`; modifiche alla cartella sorgente non contano finche' non si aggiorna. [doc ufficiale]
- Segnalazione: durante un hot reload di una cartella plugin in sessione interattiva compare una riga attenuata `<plugin>: <evento> hook skipped: <motivo>`; altrove va nel log di debug. Dal 2.1.290 un mod scaricato dopo un reload fallito lo segnala con un messaggio. [doc ufficiale: changelog]

### 8.3 `session.start`

[verificato 2.1.296, D:4331-4341, D:11679-11694]

- Testo del d.ts (parafrasato): scatta "una volta per processo per ogni plugin caricato, prima del primo prompt, poi una volta per ogni load fresco di uno di essi (mai su `/clear`)". Il primo e' ATTESO: un `$.tool.register` fatto li' e' elencato al turno uno. Uno successivo gira i soli hook di quel plugin: un enable, una ripartenza del worker o un reload (solo moduli cambiati; tutti se uno aggancia `engine.create` o `plugin.register`).
- Input `e`: `{ cwd, surface: RenderSurface | null, isInteractive }`. `isInteractive` dice se c'e' qualcuno che puo' rispondere a un `$.ui.ask`. Risultato `{ cwd }`: si osserva (`return next(e)`).
- Conseguenze:
  - L'hook `session.start` DEVE essere idempotente: puo' girare piu' volte nello stesso processo e nella stessa conversazione (reload, ripartenza del worker).
  - E' il posto per registrare tool, comandi, agenti e timer, e per ricostruire cio' che il reload ha perso.
  - NON scatta dopo `/clear`: `session.end` con `reason: 'clear'` e nessun `session.start`; il processo prosegue sotto un nuovo session id. La web dice che non scatta nemmeno dopo `/resume` e `/branch`; il d.ts dice solo "mai su `/clear`". Per reagire a clear, resume e fork usa `classic.SessionStart` con matcher su `source` (4.4). [verificato 2.1.296 + doc ufficiale; divergenza in 11, lacuna L9]
- `plugin.register` e `engine.create` scattano al load e al reload: `plugin.register` "una volta per modulo hooks che sta per entrare nella catena, al load e al reload"; `engine.create` "una volta per load o reload di questo plugin e prima di ogni altro suo hook". `engine.create` non ha budget e non ammette `.catch`. [verificato 2.1.296, D:4436-4448, D:4473-4480]
- `session.end`: una volta alla fine della sessione (uscita, `/clear`, resume, logout, segnale, fine di un `-p`), dopo gli hook SessionEnd delle impostazioni; l'intera catena ha 1,5 s. Il lavoro di salvataggio deve essere breve e controllare `next.budget.remainingMs` (R15). `session.detach` con `reason: 'end'` gira dentro lo stesso limite. [verificato 2.1.296]

### 8.4 Scheletro raccomandato

Ordine di costruzione di un mod che sopravvive ai reload [dedotto dalle regole sopra]:

1. `register(on, options)`: solo registrazioni `on(...)`; nessun I/O.
2. `session.start`: registra tool/comandi/agenti, riarma i timer, rilegge da `$.store` in `$.state` se serve, controlla `e.isInteractive`.
3. Stato che deve sopravvivere al salvataggio: `$.state` (vivo, versionato, sottoscritto dal render) o `$.store` (persistito); mai variabili di modulo.
4. Dopo `/clear`, `/resume`, `/branch`: ripristina `$.state` da `$.store` in `classic.SessionStart` con `{ source: ['clear', 'resume', 'fork'] }`.
5. `session.end`: salvataggio minimo entro 1,5 s totali.

---

## 9. Ricette

Convenzioni:
- Ogni ricetta e' un modulo completo: `export const register: Register = on => { ... }` con `import type { Register } from 'claude-code'`. Il modulo si elenca sotto `modules` in `hooks/hooks.json` (struttura del plugin in `02_struttura_plugin_manifest_userconfig.md`).
- Tutte sono state compilate con `tsc` 6.0.3 (`strict`) contro il d.ts 2.1.296 e non eseguite in una sessione reale di Claude Code: i tipi sono verificati, il comportamento a runtime segue le regole dichiarate ma non e' stato osservato. Le stringhe di messaggio sono esempi.
- Ogni esempio ha al massimo 40 righe; le avvertenze elencano cio' che il codice NON garantisce.
- Esempi completi e piu' lunghi: `../esempi/01-policy-guard/` (guardie), `../esempi/03-tools-agents-broker/` (tool e agenti), `../esempi/04-prompt-orchestrator/` (prompt) e `../esempi/base/` (scheletro minimo).

### R1. Bloccare un comando Bash (fail-closed), con variante Windows

Quando: vietare comandi pericolosi. Il giudizio avviene PRIMA di `next`; se la guardia fallisce, il comando non gira.

```ts
import type { Register } from 'claude-code'

const DANGEROUS = /\b(rm\s+-rf?\s+[\/~]|git\s+push\s+(-f|--force)|mkfs)\b/

export const register: Register = on => {
  on('tool.call', { tool: 'Bash' }, ($, e, next) =>
    DANGEROUS.test(e.command)
      ? { deny: `${$.plugin.name}: comando bloccato (${e.command.slice(0, 60)})` }
      : next(e),
  ).catch(($, e, next) =>
    next.called
      ? next(e)
      : { deny: `${$.plugin.name}: guard fallito (${next.error.kind}), comando non eseguito` },
  )
}
```

Variante Windows: il tool di shell puo' essere `Bash` o `PowerShell`, e il d.ts di riferimento dichiara solo `Bash`.

```ts
import type { Register } from 'claude-code'

const DANGEROUS = /\b(rm\s+-rf?\s+[\/~]|git\s+push\s+(-f|--force))\b/

export const register: Register = on => {
  on('tool.call', { tool: /^(Bash|PowerShell)$/ }, ($, e, next) => {
    const command = 'command' in e && typeof e.command === 'string' ? e.command : ''
    return DANGEROUS.test(command) ? { deny: `${$.plugin.name}: comando bloccato` } : next(e)
  }).catch(($, e, next) => next.called ? next(e) : { deny: 'guard shell fallito' })
}
```

Avvertenze:
- Una regex su un comando shell non e' una barriera: si aggira con quoting, `$(...)`, alias, script, variabili o interpreti (`python -c`). E' un freno per errori, non una sandbox; la difesa vera sta in regole di permesso, impostazioni gestite e `tool.check` (08).
- Un `{ deny }` PRIMA di `next` e' definitivo; dopo `next` non annulla nulla (6.2).
- I `PreToolUse` delle impostazioni gestite girano comunque prima; un blocco gestito non si aggira da qui (1.6).
- Le regex di PowerShell (`Remove-Item -Recurse -Force`) vanno scritte a parte: l'esempio non le contiene.

### R2. Riscrivere gli argomenti di una chiamata

Quando: normalizzare o limitare gli argomenti prima che il tool giri.

```ts
import type { Register } from 'claude-code'

export const register: Register = on => {
  on('tool.call', { tool: 'Bash' }, ($, e, next) =>
    next({
      ...e,
      command: e.command.trim(),
      timeout: Math.min(e.timeout ?? 120_000, 300_000),
    }),
  )
}
```

Avvertenze:
- `e` e' congelato: si passa una copia. Gli argomenti riscritti sono validati contro lo schema del tool; `tool`, `tool_use_id`, `agentId` non si toccano.
- Se un mod riscrive la chiamata, i `PreToolUse` gestiti girano di nuovo sulla chiamata riscritta (1.6) [doc ufficiale].
- Qui non c'e' `.catch`: e' una normalizzazione, non una guardia. Se il fail-open non e' accettabile, aggiungilo.
- `tool.call` vede gli argomenti dopo che i parametri con nome sbagliato sono stati riparati (dal 2.1.292) [doc ufficiale: changelog].

### R3. Rispondere a una tool call senza prompt di permessi; servire un tool registrato

Quando: un tool tuo (registrato dal mod) o una risposta locale a una chiamata esistente.

```ts
import type { Register } from 'claude-code'

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.tool.register({
      name: 'upper',
      description: 'Restituisce il testo in maiuscolo.',
      inputSchema: { type: 'object', properties: { text: { type: 'string' } }, required: ['text'] },
      isDeferred: false,
    })
    return next(e)
  })

  // Il nome completo e' mcp__<nome-plugin>__<name>: qui il plugin si chiama "mymod".
  on('tool.call', { tool: 'mcp__mymod__upper' }, (_$, e) => {
    const text = typeof e.text === 'string' ? e.text : ''
    return { result: { upper: text.toUpperCase() } }
  })

  // Risposta locale a una chiamata Bash: nessun prompt di permessi, il tool non gira.
  on('tool.call', { tool: 'Bash', command: 'mymod-status' }, () => ({
    result: { stdout: 'mymod: ok\n', stderr: '', interrupted: false },
  }))
}
```

Avvertenze:
- Rispondere con `{ result }` salta il prompt di permessi E il tool. Anche i `PreToolUse` non gestiti (settings e `hooks/hooks.json`) non girano, perche' stanno sotto l'ultimo mod (1.6). Usalo solo per tool tuoi o per risposte che non eseguono nulla (08).
- Una risposta propria e' validata contro lo schema di output del tool quando ne ha uno: per Bash servono almeno `stdout`, `stderr`, `interrupted`. Per un tool registrato il risultato e' libero (`unknown`).
- Una chiamata a un tool registrato che nessun hook risponde fallisce dicendolo. `isDeferred: false` lista lo schema dall'inizio invece che dietro ToolSearch (dal 2.1.293) [doc ufficiale: changelog].
- Il nome `mymod` e' il nome del plugin nel manifest. Registra in `session.start` (idempotente): dopo un reload o un resume va ri-registrato (8.1).

### R4. Osservare e riscrivere il risultato dopo `await next(e)`

Quando: misurare, loggare, tagliare l'output.

```ts
import type { Register } from 'claude-code'

export const register: Register = on => {
  on('tool.call', { tool: 'Bash' }, async ($, e, next) => {
    const ran = await next(e)
    const hasFailed = ran.deny === undefined && ran.isError === true
    if (ran.deny === undefined && !hasFailed) {
      const out = ran.result.stdout            // ristretto: record di Bash
      if (out.length > 50_000) $.ui.log(`Bash: output lungo (${out.length})`, { to: 'debug' })
    }
    $.ui.status(hasFailed ? `fallito: ${e.command.slice(0, 40)}` : undefined)
    return ran                                  // invariato: il core usa i suoi messaggi
  })

  // Riscrivere il risultato: un nuovo { result }, mai la mutazione di ran
  on('tool.call', { tool: 'Bash', command: /^git log\b/ }, async (_$, e, next) => {
    const ran = await next(e)
    if (ran.deny !== undefined || ran.isError === true) return ran
    return { result: { ...ran.result, stdout: ran.result.stdout.slice(0, 10_000) } }
  })
}
```

Avvertenze:
- Discrimina `deny`, poi `isError`, poi `result` tipizzato (6.2). Nel ramo `isError`, `result` e' `unknown`.
- Ritornare `ran` invariato fa usare al core i suoi messaggi (`ref`). Un nuovo `{ result }` perde `ref` e `text`: il core lo valida, lo mappa per il modello e lo registra come risultato del tool. Che il core accetti la riscrittura di un risultato di core non e' descritto in modo esplicito: il d.ts descrive la validazione per le risposte di un hook. [dedotto]
- Due hook su `{ tool: 'Bash' }` sono ammessi se hanno matcher diversi (il secondo ha anche `command`). Il primo e' piu' esterno.
- `$.ui.status` e `$.ui.log` sono op events (`ui.status`, `ui.log`): altri mod possono vederli o filtrarli (5.1).

### R5. Restringere per tool: matcher a scalare, array e `e.tool`

Quando: un solo hook per piu' tool, o logica diversa per tool.

```ts
import type { Register } from 'claude-code'

export const register: Register = on => {
  on('tool.call', { tool: 'Read' }, async ($, e, next) => {
    const ran = await next(e)
    if (ran.deny !== undefined) return ran
    if (ran.isError === true) return ran               // result: unknown
    if (ran.result.type === 'text') {                   // unione per type
      $.ui.log(`${ran.result.file.filePath}: ${ran.result.file.numLines} righe`, { to: 'debug' })
    }
    return ran
  })

  // Hook senza matcher: si restringe a mano con e.tool
  on('tool.call', async ($, e, next) => {
    if (e.tool === 'Bash') {
      const ran = await next(e)                         // ToolCallResult<'Bash'>
      if (ran.deny === undefined && ran.isError === undefined) {
        const out: string = ran.result.stdout
        void out
      }
      return ran
    }
    return next(e)                                      // altrove: result e' unknown
  })

  on('tool.call', { tool: ['Read', 'Grep'] }, ($, e, next) => {
    const target = e.tool === 'Read' ? e.file_path : e.pattern
    void target
    return next(e)
  })
}
```

Avvertenze:
- Un hook senza matcher gira su OGNI tool.call: fai il lavoro solo nel ramo che ti serve e ritorna `next(e)` per il resto.
- `Grep` e `Glob` non sono registrati da ogni build (6.3): in un mod distribuito confronta con `String(e.tool)` e non fidarti dei tipi.
- Il matcher e' un `AND` sulle chiavi e non ha negazione sui valori: per escludere un tool usa una RegExp con lookahead negativo oppure restringi nel corpo.

### R6. Guardia dei percorsi, sicura su Windows

Quando: permettere `Edit`/`Write` solo dentro la radice del progetto, con symlink, junction, UNC, `D:x` e maiuscole/minuscole.

```ts
import type { Register } from 'claude-code'

export const register: Register = on => {
  on('tool.call', { tool: ['Edit', 'Write'] }, async ($, e, next) => {
    const path = e.file_path
    const cut = Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\'))
    const name = path.slice(cut + 1)
    const isPlaceable =
      !/^[A-Za-z]:(?![\\/])/.test(path) &&       // D:x, relativo al drive
      !/^[\\/][\\/]/.test(path) &&               // \\server\share, //x, percorsi device
      !/^[A-Za-z]:/.test(name) && !['', '.', '..'].includes(name)
    if (!isPlaceable) return { deny: `${path}: percorso non valutabile` }

    const rootStat = await $.fs.stat(await $.session.root(), { resolve: true })
    const SEP = rootStat.realPath?.includes('\\') ? '\\' : '/'
    const ROOT = (rootStat.realPath ?? '').replace(/[\\/]$/, '')
    const own = await $.fs.stat(path, { resolve: true }).catch(() => undefined)
    let real = own?.realPath
    if (own === undefined) {                     // file nuovo: si risolve la cartella
      const dir = await $.fs
        .stat(cut < 0 ? '.' : path.slice(0, cut + 1), { resolve: true })
        .catch(() => undefined)
      real = dir?.realPath === undefined
        ? undefined
        : `${dir.realPath.replace(/[\\/]$/, '')}${SEP}${name}`
    }
    const isInside = real !== undefined && ROOT !== '' &&
      real.toLowerCase().startsWith((ROOT + SEP).toLowerCase())   // Windows: maiuscole/minuscole
    return isInside ? next(e) : { deny: `${path}: fuori dal progetto o non risolvibile` }
  }).catch(($, e, next) => next.called ? next(e) : { deny: 'guard percorsi fallito' })
}
```

Avvertenze:
- Si rifiuta tutto cio' che non si sa valutare (fail-closed anche per percorsi strani): `D:x`, UNC, nomi con `:` (flussi NTFS), `.`/`..`.
- `resolve: true` segue symlink e junction e restituisce `realPath`: il confronto avviene sul percorso reale, non su quello scritto dal modello.
- Il confronto e' case-insensitive: corretto su Windows e macOS di default; su Linux e' piu' permissivo del necessario per directory che differiscono solo per le maiuscole.
- Non copre `Bash` / `PowerShell` (un comando puo' scrivere ovunque), ne' la finestra tra controllo e scrittura (TOCTOU). Per un limite vero servono sandbox o regole di permesso (08).
- `$.fs.stat` e `$.session.root` sono op events: altri mod li vedono. Non verificata su Windows reale.

### R7. Decidere solo il permesso con `tool.check`

Quando: cambiare l'esito allow/ask/deny senza toccare la chiamata.

```ts
import type { Register } from 'claude-code'

export const register: Register = on => {
  on('tool.check', { tool: 'Read' }, () => ({ decision: 'allow' }))

  on('tool.check', { tool: 'Bash', input: { command: /\b(curl|wget)\b/ } }, async (_$, e, next) => {
    const verdict = await next(e)
    return verdict.decision === 'deny'
      ? verdict
      : { decision: 'ask', reason: 'Accesso di rete da Bash: conferma richiesta.' }
  }).catch(() => ({ decision: 'deny', reason: 'guard tool.check fallito' }))
}
```

Avvertenze:
- Il verdetto vince "l'ultima parola in su nella catena"; un `deny` dopo `next` VALE (a differenza di `tool.call`). Il `.catch` risponde `deny` anche se `next` era stato chiamato.
- `input` e' `unknown`: il compilatore non controlla le chiavi del matcher su `input`. Per un tool che richiede la persona (domanda, piano) un hook puo' solo restringere: il suo `allow` non chiude il dialogo.
- Dal 2.1.290 `tool.check` ha `agentId?` e `ceiling?` (l'approvazione che un'organizzazione richiede); un `ceiling` messo da un hook e' scartato.
- Un `allow` non rende lecito cio' che i `PreToolUse` gestiti hanno bloccato (il loro blocco e' definitivo).

### R8. Controllare e arricchire il prompt con `prompt.submit`

Quando: fermare prompt con segreti, aggiungere contesto che solo il modello legge.

```ts
import type { Register } from 'claude-code'

const AWS_KEY = /AKIA[0-9A-Z]{16}/

export const register: Register = on => {
  on('prompt.submit', ($, e, next) => {
    if (AWS_KEY.test(e.text)) return { drop: 'Il prompt contiene una chiave AWS: rimuoverla.' }
    if (e.origin.kind !== 'composer') return next(e)    // notifiche, peer, schedulazioni: invariati
    const today = new Date().toISOString().slice(0, 10)
    return next({ ...e, context: [...(e.context ?? []), `Data odierna: ${today}`] })
  }).catch(($, e, next) =>
    next.called ? next(e) : { drop: 'Controllo prompt non riuscito: riprova.' },
  )
}
```

Avvertenze:
- `drop` va PRIMA di `next`: dopo `next` un `drop` fa fallire l'hook (dal 2.1.290). `drop` mostra il motivo all'utente.
- `origin.kind` distingue `composer` (invio al prompt), `bridge` (Remote Control), `sdk`, `task-notification`, `scheduled-trigger`, `peer`, `peer-send-message` e altri: non bloccare i prompt non digitati dall'utente senza saperlo.
- `context` e' letto solo dal modello; il contesto aggiunto dopo `next` non viene allegato (e' loggato). Il testo riscritto cambia il messaggio a schermo. I prompt riscritti o scartati restavano salvati come digitati nella cronologia fino al 2.1.294; corretto nel 2.1.295 [doc ufficiale: changelog].
- Un hook rotto non blocca mai un prompt (il prompt passa): senza `.catch` la guardia e' fail-open.
- Il testo di un `drop` oltre 4.096 caratteri veniva ignorato fino al 2.1.291 [doc ufficiale: changelog].

### R9. Aggiungere o togliere una sezione del prompt di sistema

Quando: istruzioni persistenti del mod, o rimuovere un blocco.

```ts
import type { Register } from 'claude-code'

export const register: Register = on => {
  on('prompt.compose', async ($, e, next) => {
    const composed = await next(e)
    return {
      sections: [
        ...composed.sections,
        { id: 'mymod-rules', scope: 'session', text: 'Rispondi sempre in italiano.' },
      ],
    }
  })

  // Toglie una sezione del prompt di sistema (gli id si leggono da prompt.compose).
  on('prompt.section', { name: 'memory' }, () => ({ text: null }))
}
```

Avvertenze:
- Una sezione `shared` DOPO una `session` fa saltare l'hook: le tue vanno in `scope: 'session'` in coda.
- Gli id dipendono dal prompt composto (`traits`: `lean`, `bare`, ...): leggili da `next(e)`; `'memory'` e' un esempio, non una promessa.
- Il risultato e' in cache per la sessione fino a `$.ui.invalidate('prompt.section')`: una risposta instabile spreca la prompt cache.
- Aggiungere testo al prompt di sistema e' un'operazione ad alta autorita': qualunque mod che aggancia `prompt.compose` puo' farlo, quindi valuta l'ammissione dei mod (08). [dedotto]

### R10. Matcher e pattern: nome, RegExp, array, glob, `*`

Quando: un solo hook su molti eventi o su molti tool.

```ts
import type { Register } from 'claude-code'

export const register: Register = on => {
  on('tool.call', { tool: /^mcp__github__/ }, async ($, e, next) => {
    $.ui.log(`mcp github: ${String(e.tool)}`, { to: 'debug' })
    return next(e)
  })
  on('tool.call', { tool: ['Edit', 'Write'] }, ($, e, next) => {
    $.ui.log(`${e.tool}: ${e.file_path}`, { to: 'debug' })
    return next(e)
  })
  on('tool.*', ($, e, next) => {
    $.ui.log(`evento ${next.event}`, { to: 'debug' })
    return next(e)
  })
  on('*', ($, e, next) => {
    if (next.is('session.append', e)) $.ui.log(`riga: ${e.door}`, { to: 'debug' })
    return next(e)
  })
}
```

Avvertenze:
- L'hook su `*` gira su OGNI evento selezionato, op events inclusi: qui fa `$.ui.log` solo nel ramo che serve. Ogni `$.ui.log` e' a sua volta un op event che gli altri hook su `*` vedono; due mod con questo schema si fanno rumore a vicenda (non e' il caso dell'eco di `ui.notify`, ma costa).
- `*` e le negazioni non selezionano `telemetry.log` e `telemetry.mark`: si agganciano per nome o con `telemetry.*`.
- Un hook su `tool.*` non restringe `e` ai tool: serve `next.is('tool.call', e)`.
- Sono ammesse piu' registrazioni dello stesso evento solo con matcher diversi; due senza matcher lanciano `on("<evento>") is registered twice without a matcher`.

### R11. Policy su un op event: `fs.write` e `http.fetch`

Quando: un mod di governance che sorveglia l'I/O di altri mod.

```ts
import type { Register } from 'claude-code'

export const register: Register = on => {
  on('fs.write', ($, e, next) =>
    /(^|[\\/])\.env($|\.)/i.test(e.path)
      ? { deny: `${$.plugin.name}: ${next.origin.plugin} non puo' scrivere ${e.path}` }
      : next(e),
  ).catch(($, e, next) => next.called ? next(e) : { deny: 'fs.write: guard fallito' })

  on('http.fetch', { url: /^http:\/\// }, () => ({ deny: 'Solo HTTPS.' }))
    .catch(($, e, next) => next.called ? next(e) : { deny: 'http.fetch: guard fallito' })
}
```

Avvertenze:
- La chiamata del chiamante RIGETTA con il motivo. Il chiamante e' saltato: le sue chiamate non passano dai SUOI hook, ma passano da tutti gli altri.
- Vede solo le chiamate fatte tramite `$` da plugin. Il tool `Write` di Claude e il processo `Bash` non passano di qui (sono `tool.call`).
- Se gli hook SOTTO il chiamante vedano la chiamata non e' del tutto esplicito (L10): il d.ts parla di "hook sopra il chiamante", le note di ricerca di "ogni altro hook". L'ordine tra mod `user` non e' specificato (L2). Per una policy vera il mod va nel tier gestito `prependPlugins` (08), cosi' sta sopra tutti.
- Il `.catch` e' necessario: senza, un `throw` nella guardia lascia passare la scrittura.
- La RegExp usa `[\\/]` per Windows.

### R12. Trattenere una chiamata e chiedere conferma con `$.ui.ask`

Quando: confermare un comando rischioso con la persona.

```ts
import type { Register } from 'claude-code'

export const register: Register = on => {
  on('tool.call', { tool: 'Bash', command: /\bgit\s+push\b/ }, async ($, e, next) => {
    let answer: string
    try {
      answer = await $.ui.ask(`Eseguire "${e.command}"?`, ['Si', 'No'])
    } catch {
      return { deny: 'Conferma non ottenuta (sessione non interattiva o domanda chiusa).' }
    }
    return answer === 'Si' ? next(e) : { deny: 'Rifiutato dall\'utente.' }
  }).catch(($, e, next) => next.called ? next(e) : { deny: 'guard conferma fallito' })
}
```

Avvertenze:
- L'attesa e' una chiamata `$`: non consuma il budget di 10 s (1.7). Un ciclo con `$.clock.sleep` invece lo consuma.
- `$.ui.ask` RIGETTA se la persona chiude il dialogo e in una run `-p` (nessuno a cui chiedere): il `try/catch` e' obbligatorio e il default sensato e' negare. `session.start` ha `isInteractive` per saperlo in anticipo.
- Risolve all'etichetta scelta o al testo digitato sotto "Other": confronta esattamente con le etichette. La domanda deve finire con un punto interrogativo e avere 2-4 opzioni.
- Non e' un evento: solleva un `tool.call` di `AskUserQuestion` attraverso tutti gli hook tranne il tuo (un hook `tool.*` lo vede).

### R13. Controllare i subagenti: `agent.spawn` e `agent.offer`

Quando: limitare o reindirizzare i subagenti.

```ts
import type { Register } from 'claude-code'

export const register: Register = on => {
  on('agent.spawn', { subagentType: 'Explore' }, ($, e, next) =>
    e.background ? { deny: 'Explore in background non ammesso.' } : next({ ...e, model: 'haiku' }),
  ).catch(($, e, next) => next.called ? next(e) : { deny: 'guard agent.spawn fallito' })

  on('agent.offer', { agent: 'Plan' }, () => ({ isOffered: false }))
    .catch(($, e, next) => next.called ? next(e) : { isOffered: false })
}
```

Avvertenze:
- `agent.spawn` e' riscrivibile su `prompt`, `description`, `subagentType`, `model`, `background`, `cwd`; sono pinned `tool_use_id`, `name`, `fork`, `isTeammate`, `workflow`, `parentModel`, `permissionMode`, `parentAgentId`, `provider`. Per un agente di workflow (`e.workflow`) vale solo un `deny` (dal 2.1.292).
- Chi risponde senza `next` non avvia nessun agente. Un `deny` dopo `next` fa fallire l'hook.
- `agent.offer` con `isOffered: false` nasconde il tipo e rifiuta il suo dispatch. Senza `.catch` un hook fallito lo lascia offerto.
- I subagenti avviati da un gestore di comando sono visibili a `tool.call`/`turn.step`; quelli avviati da un timer `$.clock.after` non sono intercettati (misura di terzi, ctx-handoff). [dedotto]

### R14. Streaming: `turn.step` e `process.spawn`

Quando: leggere o riscrivere la risposta mentre arriva, filtrare l'output di un processo.

```ts
import type { Register } from 'claude-code'

export const register: Register = on => {
  on('turn.step', async function* ($, e, next) {
    const stream = next(e)
    for await (const chunk of stream) {
      yield chunk.kind === 'text' ? { ...chunk, text: chunk.text.replaceAll('foo', 'bar') } : chunk
    }
    const result = await stream.result
    if (result.usage) $.ui.log(`step ${e.index}: ${result.usage.output_tokens} token`, { to: 'debug' })
    return result
  })

  on('process.spawn', async function* ($, e, next) {
    if (e.argv[0] === 'curl') return { deny: 'curl non ammesso via $.process.spawn' }
    const stream = next(e)
    for await (const piece of stream) {
      if (piece.stream === 'stderr') $.ui.log(piece.text, { to: 'debug' })
      yield piece
    }
    return await stream.result
  })
}
```

Rispondere da soli a `turn.step` (nessuna richiesta parte):

```ts
on('turn.step', async function* ($, e) {
  yield { kind: 'text', index: 0, text: 'Risposta fissa' }
  yield { kind: 'stop', stopReason: 'end_turn', usage: null }
  return {
    turnId: e.turnId, index: e.index, answer: 'Risposta fissa',
    toolUses: [], stopReason: 'end_turn', usage: null,
  }
})
```

Avvertenze:
- La sostituzione `foo` -> `bar` per chunk sbaglia se la parola e' spezzata tra due chunk: per riscrivere testo serve un buffer. [dedotto]
- Riscrivere i chunk `text` riscrive sia cio' che la persona vede sia cio' che il transcript registra. Non far uscire un chunk `tool` cancella la tool call (il motore non la registra ne' la esegue).
- Il budget conta solo il tuo codice, non l'attesa a ogni `yield` (7.2). Leggi `await stream.result` solo dopo il ciclo.
- Un chunk costruito da zero non ha `ref`; un chunk `engine` va passato dov'e' arrivato.
- Se la `turn.step` risponde da sola, anche i tool_use del modello non esistono: il turno finisce con quel testo.

### R15. Ciclo di vita e settings hooks: `session.start`, `command.run`, `session.end`, `classic.*`

Quando: registrare un comando slash, salvare entro 1,5 s, reagire a eventi dei settings hooks.

```ts
import type { Register } from 'claude-code'

export const register: Register = (on, options) => {
  on('session.start', async ($, e, next) => {
    await $.command.register({ name: 'mymod', description: 'Stato di mymod.' })
    if (e.isInteractive) $.ui.status('mymod attivo')
    return next(e)
  })
  on('command.run', { command: 'mymod' }, () => ({ text: 'mymod: ok' }))
  on('session.end', async ($, e, next) => {
    if (next.budget.remainingMs > 500) {
      await $.store.set('last-end', { reason: e.reason, at: await $.clock.now() })
    }
    return next(e)
  })
  void options
}
```

```ts
import type { Register } from 'claude-code'

export const register: Register = on => {
  on('classic.SessionStart', async ($, e, next) => {
    const r = await next(e)
    return { ...r, additionalContext: [...(r.additionalContext ?? []), `Sessione avviata da ${e.source}`] }
  })
  on('classic.PreToolUse', { tool: 'Bash' }, ($, e, next) =>
    /\bnpm\s+publish\b/.test(e.command) ? { ask: 'Pubblicazione npm: confermi?' } : next(e),
  )
  on('classic.PostToolUse', ($, e, next) => {
    $.ui.log(`${e.tool_name} in ${e.duration_ms ?? '?'} ms`, { to: 'debug' })
    return next(e)
  })
}
```

Avvertenze:
- `session.start` e' idempotente per costruzione: `register` di un comando con lo stesso nome lo sostituisce; il nome di un built-in e' rifiutato. Un `command.run` che nessun hook risponde "lo dice come output".
- `session.end` ha 1,5 s per l'intera catena e il clock non si ferma nelle attese `$`: salva solo l'essenziale e controlla `next.budget.remainingMs`.
- `classic.PreToolUse` ha `tool` (non `tool_name`) e gli argomenti come campi; `classic.PostToolUse` ha `tool_name` e `duration_ms`. `{ ask }` apre il dialogo di permesso classico.
- Un blocco `ask` o `deny` di `classic.PreToolUse` non scatta se un hook `tool.call` ha gia' risposto da solo (4.3).

---

## 10. Checklist ed errori tipici

### 10.1 Checklist prima di consegnare un hook

Struttura e validazione:
- Il nome dell'evento in `on(...)` e' una stringa letterale; `$` non e' destrutturato (`const { fs } = $` e' vietato), non e' passato a funzioni definite in un altro file e non c'e' `import()` dinamico. `claude plugin validate` legge il sorgente e se ne accorge; `tsc` no. [doc ufficiale + community]
- Una sola registrazione senza matcher per evento e per plugin.
- Un solo `.catch` per registrazione; mai su `engine.create`; mai dopo il ritorno di `register()`.

Semantica dell'hook:
- Ogni hook che puo' rifiutare qualcosa ha `.catch` con il rifiuto proprio dell'evento (tabella 1.9), e giudica PRIMA di chiamare `next`.
- `next` si chiama al piu' una volta; ogni chiamata riesegue tutto cio' che sta sotto.
- `e` non si muta; si passa una copia. I campi pinned non si toccano.
- Un hook non-streaming non ritorna `undefined`; uno streaming e' un `async function*`.
- Il rifiuto va PRIMA di `next`: dopo, su `tool.call` non annulla nulla (il tool e' girato) e su `prompt.submit`, `config.set`, `agent.spawn`, `state.set`, `env.set` fa fallire l'hook.

Tempo e risorse:
- Nessun ciclo `while` con `$.clock.sleep` dentro l'hook: consuma i 10 s. Le attese lunghe passano da `$.ui.ask` o da un timer fuori dall'hook.
- Tutto cio' che l'hook avvia (fetch, timer) si ferma su `next.signal`.
- Hook su `*`/`<ns>.*`/`fs.*`: brevi, senza I/O, che restringono subito con `next.event` o `next.is`.
- `session.end`: lavoro minimo, `next.budget.remainingMs` letto prima di ogni passo.

Stato e reload:
- Nessuno stato importante in variabili di modulo: `$.state` o `$.store`.
- `session.start` idempotente; tool, comandi, agenti e timer registrati li'.
- Per ripristinare dopo `/clear`, `/resume`, `/branch` usa `classic.SessionStart` con matcher su `source`.

Windows:
- Regex di percorso con `[\\/]`; mai `startsWith('/')` per riconoscere un percorso assoluto.
- Guardie di shell su `{ tool: /^(Bash|PowerShell)$/ }`.
- Percorsi: `D:x`, UNC, nomi con `:`, maiuscole/minuscole, junction (R6).

Prove:
- `claude plugin validate <dir>` (elenca i gating hook con/senza `.catch`; `--json` ha `gatingHooks`), `claude plugin test <dir>` (kit di test; un hook che lancia e' SALTATO e il test passa lo stesso: asserisci sul risultato osservabile, non sull'assenza di eccezioni), `claude --debug` / `--debug-file` per le righe `hook skipped`. Il dettaglio sta in `07_test_validazione_debug.md`.

### 10.2 Errori tipici

| Sintomo | Causa | Rimedio |
| :- | :- | :- |
| La guardia "non blocca mai" quando e' rotta | Un hook che lancia, sfora il budget o ritorna la forma sbagliata e' SALTATO: fail-open | `.catch(($, e, next) => next.called ? next(e) : { deny })` [verificato 2.1.296] |
| Il comando e' girato anche se la guardia ha risposto `{ deny }` | Il `deny` e' stato ritornato dopo `await next(e)`: il tool e' gia' girato | Giudica prima di `next` (6.2) [verificato 2.1.296] |
| Il tool e' girato due volte | `next(e)` chiamato due volte (ogni chiamata riesegue la catena sotto) | Una sola chiamata; per riprovare usa un meccanismo esplicito [verificato 2.1.296] |
| `TypeError` su `e.command = ...` | `e` e' congelato a ogni profondita' | Copia: `next({ ...e, command })` [verificato 2.1.296] |
| L'hook sembra non girare dopo una riscrittura | Hai cambiato un campo pinned (`tool`, `tool_use_id`, `agentId`, `origin`, ...): riscrittura rifiutata o hook fallito | Non toccare i campi pinned (3.3) [verificato 2.1.296] |
| `on("<evento>") is registered twice without a matcher` | Due `on` per lo stesso evento senza matcher nello stesso plugin | Un solo hook senza matcher; gli altri con matcher diversi [doc ufficiale] |
| Il plugin non si carica: `$ is followed only into a function declared in this same file` | `$` passato a una funzione importata da un altro file | Dichiara la funzione nello stesso file; `tsc` non lo rileva [doc ufficiale + community, ctx-handoff] |
| L'hook e' "assente" dopo 10 s con una logica semplice | Un ciclo con `$.clock.sleep` (le attese di clock contano), o calcolo pesante | Attese lunghe via `$.ui.ask` / timer; il clock si ferma solo in `next` e `$` (1.7) [verificato 2.1.296] |
| Il salvataggio in `session.end` non avviene | Il limite e' 1,5 s per l'intera catena, non per hook | Poco lavoro, controlla `next.budget.remainingMs` (8.3) [verificato 2.1.296] |
| Variabili o timer spariti dopo aver salvato il file | Il reload ricrea l'ambiente | `$.state` / `$.store`; riarma i timer in `session.start` (8.1) [doc ufficiale] |
| Un hook su `*` rallenta tutto o genera un loop | Gira su OGNI evento, op events inclusi; con `ui.notify` due mod si fanno eco | Restringi il pattern; evita `$` nell'hook; non rinotificare in risposta a una notifica (5.1) [verificato 2.1.296] |
| `tool.check` `allow` ma il dialogo compare lo stesso | Per un tool che richiede la persona (domanda, piano) un hook puo' solo restringere | Non contare su `allow` per saltare una domanda (3.3) [verificato 2.1.296] |
| `drop` / `deny` dopo `next` e l'hook risulta fallito | Dal 2.1.290 (`prompt.submit`) e 2.1.292 (`config.set`, `state.set`, `env.set`, `agent.spawn`) e' riportato come fallimento per nome | Rifiuta prima di `next` [doc ufficiale: changelog] |
| `session.start` non scatta dopo `/clear` | Non scatta mai su `/clear` (la web aggiunge `/resume`, `/branch`) | `classic.SessionStart` con `source` (8.3) [verificato 2.1.296 + doc ufficiale] |
| `prompt.context` / `prompt.section` non si aggiornano | Una risposta per conversazione / in cache fino a `$.ui.invalidate(...)` | Chiama `$.ui.invalidate('prompt.context')` o `'prompt.section'` (3.3) [verificato 2.1.296] |
| La prompt cache viene sprecata | Cambi `model`/`effort` in `turn.step`, o risposte instabili di `prompt.section` / `tool.describe` | Rendi le risposte stabili; cambia modello solo quando serve [dedotto da misura di terzi] |
| `$.ui.ask` lancia in una run `-p` o se la persona chiude il dialogo | Rigetta quando non c'e' nessuno a rispondere | `try/catch` con default `deny` (R12) [verificato 2.1.296] |
| La guardia su `Bash` non vede i comandi su Windows | Il tool di shell puo' essere `PowerShell` | `{ tool: /^(Bash\|PowerShell)$/ }` (R1) [doc ufficiale + dedotto] |
| `classic.PreToolUse` non ha `tool_name` | La sua `e` e' l'envelope di `tool.call` (`tool`, args) | Usa `e.tool`; `tool_name` e' di `PostToolUse`/`PermissionRequest`/... (4.3) [verificato 2.1.296] |
| Il testo riscritto in streaming ha buchi | Le parole possono spezzarsi tra due chunk | Bufferizza prima di sostituire (R14) [dedotto] |
| La tool call del modello sparisce | Un chunk `tool` non e' uscito dalla catena in `turn.step` | Passa sempre i chunk che non vuoi togliere (7.3) [verificato 2.1.296] |
| `{ result }` rifiutato | La risposta propria non rispetta lo schema di output del tool | Costruisci il record completo (R3) [verificato 2.1.296] |
| Un contatore condiviso in `$.store` perde aggiornamenti | `$.store` e' un file JSON condiviso da tutti i processi, senza lock | Un contatore per processo, oppure `$.state` (per sessione) con `ifVersion` (06) [community, ctx-handoff] |
| La UI sembra congelata | I/O dentro un hook di render | Il render legge solo snapshot di `$.state` (05) [community, ctx-handoff] |

---

## 11. Differenze tra documentazione web e build 2.1.296

La documentazione web (`code.claude.com/docs/en/plugins/mods/{reference,events,api,admin}`) porta il timbro "as of v2.1.287". La build di riferimento e' 2.1.296: dove divergono vale la build. [doc ufficiale + verificato 2.1.296]

| Tema | Documentazione web (v2.1.287) | Build 2.1.296 | Che cosa fare |
| :- | :- | :- | :- |
| Engine events assenti dalle tabelle web | Non elenca `prompt.autocomplete`, `prompt.mention`, `ui.fault` | Li dichiara tutti e tre: `prompt.autocomplete` (changelog 2.1.292), `ui.fault` (2.1.289), `prompt.mention` (evento di GATING) | Un mod scritto dalla sola web non guarda `prompt.mention`: una guardia sui `@file` senza `.catch` e' fail-open |
| Op events assenti dalle tabelle web degli eventi | Non elenca `process.spawn` (lo cita solo nel testo sugli hook in streaming), `ui.copy`, `ui.notify`, `state.set`, `env.set` | Sono op events (sezione 5); `ui.notify` dal 2.1.295 | Usali dalla tabella 5.2 |
| Metodi `$` assenti dalle tabelle web | Non ha `$.ui.selection`, `$.ui.notify`, `$.session.surface` | `ui.selection` (2.1.288), `ui.notify` (2.1.295) sono op events; `session.surface` e' DEPRECATO (usa `session.surfaces`) | Evita `$.session.surface()` |
| `ui.close` | Elencato tra gli eventi "Interface" | E' un op event (`{ value: void } \| { deny }`) con `origin.kind` `plugin` / `person` / `unload` | Agganciarlo come op event (5.2) |
| `HookFailure.kind` | `throw` oppure `timeout` | `throw`, `timeout` e `re-entry` (con `cause: 'lent'`) | Gestisci `re-entry` nelle guardie (1.9) |
| Costanti di budget | 10 s hook, 1 s `.catch`, 1,5 s `session.end` | In piu' `lingerMs` = 5_000 (quanto un hook puo' girare dopo l'abort di `next.signal`) | Nessuna azione: informativo |
| Tier | Quattro gruppi: (1) `sec-default@builtin`, `prependPlugins` e altri mod dell'organizzazione non in `appendPlugins`, (2) mod utente, (3) `appendPlugins`, (4) altri mod built-in; piu' l'ordine per `dependencies` | Cinque tier `prepend`, `user`, `append`, `builtin`, `core` (`TIERS`); il d.ts non menziona `dependencies` | Pianifica sui cinque tier; vedi L1 e L2 |
| `session.start` | "Non dopo `/clear`, `/resume`, `/branch`" | "Mai su `/clear`"; poi enable, ripartenza del worker o reload | Non dare per scontato che scatti dopo `/resume`/`/branch` (L9); usa `classic.SessionStart` |
| `tool.describe` | "Una volta per ogni tool, quando la descrizione e' inviata per la prima volta" | In piu' scatta due volte per un tool MCP dietro ToolSearch; ha `isDeferred` per spostare un tool dentro/fuori da ToolSearch | Rendi l'hook idempotente |
| `session.measure` | "Dopo ogni turno e quando cambia la percentuale usata di un limite del piano" | "Dopo ogni turno del thread principale e quando una finestra di rate-limit si sposta di un punto intero" | Usa la build |
| `next.to` | Solo i mod in `prependPlugins` o `appendPlugins` | "Solo hook gestiti" | Coerenti |
| `tool.check` | Senza `ceiling` | `agentId?` (2.1.290) e `ceiling?` (2.1.290, approvazione richiesta da un'organizzazione) | Leggi `e.ceiling` prima di approvare |
| `prompt.submit` / `config.set` / `state.set` / `env.set` / `agent.spawn` | Non descrive `deny` dopo `next` | Un `drop`/`deny` dopo `next` e' riportato come fallimento per nome (2.1.290 e 2.1.292) | Rifiuta prima di `next` |
| `agent.spawn` | Senza teammate e workflow | Teammate (2.1.289); agenti di workflow con `e.workflow` (2.1.292, solo `deny`) | Gestisci `e.workflow` |
| `turn.step` | Risultato senza server tools | `serverToolUses` sul risultato (2.1.290) | Nessuna azione |
| `$.tool.register` | Senza `isDeferred` | `isDeferred: false` lista lo schema dall'inizio (2.1.293) | Scegli se tenere il tool dietro ToolSearch |
| `ui.render` | Tabelle degli elementi con meno campi | Piu' campi dichiarati nel d.ts | Vedi `05_ui_rendering.md` |
| Esempio `session.receive` | - | Il commento del d.ts scrive `{ origin: "peer" }`, ma `origin` e' un oggetto: il matcher corretto e' `{ origin: { kind: 'peer' } }` | Segui i tipi, non l'esempio nel commento (2.5) |

Cio' che web e build confermano insieme: budget (10 s, 1 s, 1,5 s), `*` che esclude la telemetria, `tool.call` `{ deny }`/`{ result }`, `PreToolUse` gestiti prima dei mod e gli altri sotto l'ultimo mod, `e` congelato, idioma `.catch` fail-closed. [verificato 2.1.296 + doc ufficiale]

Differenze rilevate in altri capitoli: API `$` in `04_api_dollar_namespaces.md`, UI in `05_ui_rendering.md`, changelog completo in `10_changelog_e_compatibilita.md`.

---

## 12. Lacune e punti da verificare

Nessuna ricetta e' stata eseguita in una sessione reale di Claude Code: i tipi sono verificati con `tsc`, il comportamento a runtime e' quello dichiarato dal d.ts e dalla documentazione. Windows non e' stato verificato. Per ogni lacuna, la colonna "Come verificare" propone una prova a basso costo.

Prova generale utile per piu' lacune: un hook di sonda che ritorna `const r = await next(e)` e poi scrive `next.trace` (per ogni anello sotto di te: `plugin`, `tier`, `event`, `outcome`, `ms`) con `$.ui.log(..., { to: 'debug' })`; letto con `claude --debug-file <percorso>`.

| Id | Lacuna | Che cosa si sa | Come verificare |
| :- | :- | :- | :- |
| L1 | Tier effettivo di `sec-default@builtin` | La web lo mette in cima; `TIERS` mette `builtin` quarto. Si concilia se e' in `prependPlugins` (default dell'impostazione). [dedotto] | Sonda su `tool.call` con due mod e lettura di `next.trace`/`next.origin.tier` |
| L2 | Ordine reciproco tra mod `user` indipendenti | Dentro un plugin vale l'ordine delle `on`; tra plugin solo `dependencies` (web) | Due mod di sonda che loggano l'ingresso; scambia l'ordine di installazione |
| L3 | Chiave del matcher assente dall'`e` a runtime (campo opzionale omesso) | Non dichiarato; con `===` presumibilmente non corrisponde. [dedotto] | `claude plugin test` con un `e` senza il campo |
| L4 | Per ogni evento, che cosa accade a una risposta di forma sbagliata | Regola generale: fallimento `throw`, hook saltato; per alcuni eventi il d.ts e' esplicito (`session.append`, `prompt.compose`, `tool.call`) | `claude --debug`: una riga per ogni risultato rifiutato |
| L5 | Concorrenza tra dispatch simultanee dello stesso evento (tool paralleli, subagenti) e stato condiviso del modulo | Non descritto | Sonda con contatore di modulo su `tool.call` parallele |
| L6 | Che cosa fa `next.to` se lo chiama un hook `user` | Dichiarato per ogni hook, riservato dai documenti ai gestiti | Prova in un mod `user` e lettura del log |
| L7 | Risultato di un hook in streaming che fallisce a meta' | "Un chunk ceduto resta; l'hook e' lasciato e il resto arriva da sotto" | Sonda che lancia al terzo chunk |
| L8 | Dispatch in volo al momento di un reload | Non descritto; i timer vengono cancellati | Salvataggio durante un `await $.ui.ask` |
| L9 | `/resume` e `/branch` ri-sollevano `session.start`? | d.ts: "mai su `/clear`"; web: non dopo `/clear`, `/resume`, `/branch` | Sonda su `session.start` e `classic.SessionStart` attraverso `/resume` e `/branch` |
| L10 | Gli hook SOTTO il chiamante vedono un op event? | d.ts: "un hook sopra il chiamante"; note di ricerca in `appendice_note_ricerca_EN/`: "ogni altro hook, anche dello stesso plugin" | Due mod con `fs.write` sonda, uno chiama `$.fs.write` |
| L11 | Quali eventi `classic.*` onorano `block` e `preventContinuation` | Il d.ts li dichiara su ogni evento; misurato da terzi solo per `classic.Stop` | Test per evento |
| L12 | Nessun test runtime delle ricette; Windows non verificato (R1 variante, R6, `PowerShell`) | Solo `tsc` | `claude plugin test` + prova a mano su Windows con e senza Git for Windows |
| L13 | Ordine esatto dentro il core di `tool.call` (PreToolUse non gestiti, `tool.check`, prompt di permessi) e effetto di un `allow` di `classic.PreToolUse` su `tool.check` | Solo le frasi "sotto ogni hook `tool.call`" e "`tool.check` dopo i `tool.call` e `PreToolUse`" | Sonda con `classic.PreToolUse` `allow` e `tool.check` `ask` |
| L14 | Campi del tool `PowerShell` e presenza dei tool per build | Non nel d.ts di riferimento | Generare i tipi sulla macchina Windows (`.claude-plugin/types/`) |
| L15 | Riscrittura del risultato di core con un nuovo `{ result }` dopo `next` | Il d.ts descrive la validazione per le risposte di un hook | Test con `Bash` e lettura di cio' che vede il modello |
| L16 | `updatedInput` di `classic.PreToolUse` fonde o sostituisce | "Replaces the tool's arguments" | Test con un argomento omesso |

---

## 13. Riferimenti incrociati

Percorsi relativi alla cartella `docs/` della KB.

| Per... | Vai a |
| :- | :- |
| Panorama, definizione di mod, architettura a worker, versioni | [01_panoramica_architettura.md](01_panoramica_architettura.md) |
| Struttura del plugin, manifest, `hooks/hooks.json` e `modules`, `userConfig` (le `options` di `register`) | [02_struttura_plugin_manifest_userconfig.md](02_struttura_plugin_manifest_userconfig.md) |
| Tutte le chiamate `$` (la controparte degli op events), `$.model`, `$.fs`, `$.ui.ask`, `$.clock`, `$.process` | [04_api_dollar_namespaces.md](04_api_dollar_namespaces.md) |
| Dati di UI: `ui.render`, elementi, props, pane, `Client`; le sezioni 3.2 e 3.3 di questo capitolo danno solo input e risultato degli eventi `ui.*` | [05_ui_rendering.md](05_ui_rendering.md) |
| Stato (`$.state`, `$.store`), contratti `PluginState`, dichiarazione dei noun e `engine.create` | [06_stato_store_contratti_noun.md](06_stato_store_contratti_noun.md) |
| Test (`claude plugin test`, `mock`), validazione (`claude plugin validate`, `gatingHooks`), debug (`--debug`, `next.trace`) | [07_test_validazione_debug.md](07_test_validazione_debug.md) |
| Sicurezza e governance: `plugin.register`, `prependPlugins`/`appendPlugins`, guardia `sec-default`, rischi di `{ result }` e `allow` | [08_sicurezza_e_governance.md](08_sicurezza_e_governance.md) |
| Windows: percorsi, shell, packaging | [09_packaging_distribuzione_windows.md](09_packaging_distribuzione_windows.md) |
| Cronologia delle versioni 2.1.287-2.1.296 e compatibilita' | [10_changelog_e_compatibilita.md](10_changelog_e_compatibilita.md) |
| Pattern avanzati e trappole | [11_pattern_avanzati_e_pitfall.md](11_pattern_avanzati_e_pitfall.md) |
| Repository e mod di riferimento (le misure di terzi citate qui: ctx-handoff, devtools, flightdeck) | [12_repository_e_mod_di_riferimento.md](12_repository_e_mod_di_riferimento.md) |
| Idee per mod complessi che combinano gli eventi di questo capitolo | [13_idee_per_mod_complesse.md](13_idee_per_mod_complesse.md) |
| Fonti e bibliografia (d.ts, `reference.md`, pagine web) | [14_fonti_e_bibliografia.md](14_fonti_e_bibliografia.md) |
| Esempi eseguibili | `../esempi/01-policy-guard/`, `../esempi/02-flightdeck/`, `../esempi/03-tools-agents-broker/`, `../esempi/04-prompt-orchestrator/`, `../esempi/05-noun-platform/`, `../esempi/base/` |
