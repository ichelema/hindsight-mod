# 05 - Interfaccia e rendering dei mod: ui.render, elementi, pane, banda AbovePrompt e JSX

Versione di riferimento: Claude Code 2.1.296 (2026-10-10)

Fonti: `appendice_note_ricerca_EN/04_ui_rendering.md` (fonte primaria, sezioni 1-11), `01_official_docs.md`, `02_events_and_hooks.md`, `06_community_examples.md`, `07_practices_testing_security_windows.md`; skill `plugin-authoring` distribuita con la build 2.1.296 (`reference.md`, `types/claude-code.d.ts` di 21.537 righe, `examples/band.tsx`, `examples/pane.tsx`); pagine web `code.claude.com/docs/en/plugins/mods/{reference,interface,create,test}.md` (stampate "as of v2.1.287"); prove proprie con `claude plugin validate`, `claude plugin test` e `tsc -p` sulla build 2.1.296, su plugin usa e getta nella scratchpad (nulla sotto `/root/.claude/dev-mods`, nulla installato globalmente).

**Leggimi prima**

- A cosa serve: tutto sull'interfaccia: `ui.render`, elementi, pane, banda `AbovePrompt`, JSX, superfici e limiti di disegno, con quattro esempi verificati.
- Quando leggerlo: prima di disegnare qualunque cosa; i limiti (10/s e 30/s, profondità 32, 100.000 caratteri, pane 144/110 colonne) sono nei paragrafi di riferimento.
- Prerequisiti: 01 e 06 (stato che alimenta il disegno). Esempi: `../esempi/base/`.

Legenda dell'affidabilità, usata in fondo a righe e paragrafi:

| Etichetta | Significato |
| :- | :- |
| [verificato 2.1.296] | Eseguito sulla build 2.1.296 (albero montato con `claude plugin test`, analisi di `claude plugin validate`, `tsc`), oppure dichiarato nel `claude-code.d.ts` / `reference.md` distribuiti con la build 2.1.296 |
| [doc ufficiale] | Documentazione web code.claude.com (stampata "as of v2.1.287"), CHANGELOG, articolo di lancio |
| [dedotto] | Inferenza non provata: da trattare come ipotesi |

Regola di precedenza: quando la documentazione web e la build 2.1.296 divergono, vince la build, e il documento lo dichiara. Le divergenze sul tema UI sono raccolte nella sezione 12; il quadro generale è in `10_changelog_e_compatibilita.md`. L'API è "EARLY ACCESS: this surface may change between releases without notice" (intestazione del d.ts).

Avvertenza metodologica, da leggere prima di tutto: durante la ricerca non era disponibile nessuna superficie interattiva (nessun terminale interattivo con TTY, nessuna app desktop, nessun VS Code, nessuna app mobile). Tutto ciò che riguarda il disegno reale (paint) NON è osservato: colori, larghezze effettive, glifi, bordi, anello di focus visibile, scroll, hover, grafica Kitty. Le osservazioni "verificate" sono a livello di albero: `claude plugin test` monta l'albero che l'hook restituisce e lo riporta come dati; `claude plugin validate` fa analisi statica; `tsc` controlla i tipi. Il test kit, per sua stessa dichiarazione, "exercises the mod, never a surface's paint". Quando questo documento scrive [verificato 2.1.296] su un comportamento di disegno, significa "dichiarato nel contratto della build o visto nell'albero", non "visto a schermo".

## Indice

1. [Il modello di rendering](#1-il-modello-di-rendering)
2. [I 15 componenti](#2-i-15-componenti)
3. [Elementi per superficie](#3-elementi-per-superficie)
4. [JSX](#4-jsx)
5. [Validazione a tre livelli](#5-validazione-a-tre-livelli)
6. [Pane](#6-pane)
7. [La banda AbovePrompt](#7-la-banda-aboveprompt)
8. [Input e interazione](#8-input-e-interazione)
9. [Timer, frequenze e limiti](#9-timer-frequenze-e-limiti)
10. [Layout e sorprese di stile](#10-layout-e-sorprese-di-stile)
11. [Toast, status, notify, log, ask](#11-toast-status-notify-log-ask)
12. [Differenze tra documentazione web e build](#12-differenze-tra-documentazione-web-e-build)
13. [Esempi verificati e ricette](#13-esempi-verificati-e-ricette)
14. [Checklist di debug della UI](#14-checklist-di-debug-della-ui)
15. [Lacune e punti da verificare](#15-lacune-e-punti-da-verificare)
16. [Riferimenti incrociati](#16-riferimenti-incrociati)

---

## 1. Il modello di rendering

### 1.1 Un solo evento, un solo envelope

Tutto il disegno passa da un unico evento, `ui.render`. Si registra con `on('ui.render', matcher?, hook)`. Qualunque sia il componente, l'hook riceve lo stesso envelope e restituisce sempre un `RenderElement`. [verificato 2.1.296]

```ts
// Forma di e (RenderInput), riassunta dal d.ts
type RenderInput = {
  surface: 'terminal' | 'desktop' | 'mobile' | 'vscode'
  component: RenderComponent // uno dei 15 literal della sezione 2
  requestId: string
  viewport?: { columns: number; rows: number; isFullscreen?: boolean }
  props: RenderPropsOf[typeof component] // dipende dal componente
}
```

| Campo | Significato | Regola |
| :- | :- | :- |
| `surface` | Un literal per membro, quindi `if (e.surface === 'terminal')` restringe sia `e` sia `$.ui.resolve(e)`. | Su rete è ciò che il client dichiara: "a rendering fact and not a trust signal". Non basare policy di sicurezza su di esso. [verificato 2.1.296] |
| `component` | Uno dei 15 `RenderComponent`. | Il permission dialog NON è un sito di rendering: "its answer authorises an action; a plugin adds context with `$.ui.notice`". [verificato 2.1.296] |
| `requestId` | Identifica l'istanza: tool_use_id per un dialogo o una riga tool, message id per un messaggio o per la riga di output di un comando, agent id per lo Spinner, `id` del pane per `Pane`, "una sola istanza" per `AbovePrompt`, `SessionMode`, `PromptHint`. | Due disegni dello stesso componente sono due istanze. La tabella per componente è nella sezione 2. [verificato 2.1.296] per le righe con riferimento nel d.ts, [doc ufficiale] per ToolGroup, ToolProgress, TurnDuration, InfoNotice |
| `viewport?` | `columns` = larghezza di ciò su cui la superficie disegna; `rows` = altezza dell'intera superficie, non lo spazio rimasto per il componente; `isFullscreen?`. | Assente "where no surface has measured". `isFullscreen` è sempre impostato sul terminale (true a schermo intero, false sulla main screen, fisso per sessione); una superficie remota lo imposta quando il client lo riporta; l'app mobile riporta `false`. [verificato 2.1.296] |
| `props` | `RenderPropsOf[C]`: il "contratto di rendering per il plugin". | Tabella per componente nella sezione 2. [verificato 2.1.296] |

Il risultato (`RenderResultOf[C]`) è `RenderElement` per tutti i componenti. Un `RenderElement` è un albero di dati puri: `Box`, `Text`, `Button`, `Input`, `Select`, `Link`, `Code`, `Markdown` (con o senza `press`), `Client`, `Svg`, `Raster`, `Image`, oppure `{ type: 'engine', ref: number }`. Le stringhe sono figli ammessi. [verificato 2.1.296]

### 1.2 Le quattro risposte

| Risposta | Forma | Effetto | Quando sceglierla |
| :- | :- | :- | :- |
| Lasciare | `return next(e)` | Disegna l'engine, invariato. | Per non intervenire in certi casi (altre props, `isExpanded`, `hasSurvey`). |
| Riscrivere | `return next({ ...e, props: { ...e.props, campo } })` | Disegna l'engine con le props cambiate; l'animazione, i pill, il resto restano dell'engine. Una riscrittura è validata dal componente e, se non valida, "draws the original". | Per cambiare un testo o un valore (Spinner `suffix`, PromptHint `tail`, SessionMode `modes`, UserMessage `text`). |
| Sostituire | `return <Box>...</Box>` senza chiamare `next` | Il disegno dell'engine non compare affatto. | Per un aspetto completamente proprio (pane, riga personalizzata). |
| Avvolgere | `return <Box>{await next(e)}<Text>...</Text></Box>` | `await next(e)` è esso stesso un nodo: lo si mette tra i figli di un `Box` insieme al proprio. | Per aggiungere qualcosa accanto al disegno dell'engine, soprattutto nella banda condivisa. |

```tsx
// Le quattro risposte. Verificato con claude plugin test su terminal e desktop.
on('ui.render', { component: 'Spinner' }, ($, e, next) => next(e)) // 1. lasciare

on('ui.render', { component: 'Spinner' }, ($, e, next) => // 2. riscrivere
  next({ ...e, props: { ...e.props, suffix: ' ~' } }))

on('ui.render', { component: 'TurnDuration' }, async ($, e) => { // 3. sostituire
  const { Text } = $.ui.resolve(e)
  return <Text dimColor>done in {Math.round(e.props.durationMs / 1000)}s</Text>
})

on('ui.render', { component: 'ToolUse', props: { tool: 'Bash' } }, async ($, e, next) => { // 4. avvolgere
  const { Box, Text } = $.ui.resolve(e)
  return <Box flexDirection="column">{await next(e)}<Text dimColor>checked</Text></Box>
})
```

Regole da ricordare: [verificato 2.1.296]

- Nella riscrittura si fa sempre lo spread `...e`: l'envelope (`viewport`, `onScreen`) fa parte del contratto e "a rewrite keeps it".
- `await next(e)` può stare solo tra i figli di un `Box`. Dentro un `Text` viene rifiutato con `engine node inside an inline element` (sezione 5).
- Per la banda `AbovePrompt` "A tree replaces what the mods after yours draw there. To keep theirs, put the result of `await next(e)` among the children of a `Box` in your tree." Un `next(e)` da solo non mostra nulla di proprio.
- Nei test, un hook che restituisce `next(e)` fallisce con `no implementation for ui.render` se sotto non c'è nulla che risponda: si registra `on('ui.render', () => ({ type: 'engine', ref: 0 }))` (sezione 13.1).

### 1.3 Il nodo `{ type: 'engine', ref }`

`{ type: 'engine', ref: number }` significa "il componente che il core disegna da sé, con le props tenute sotto `ref`". `ref` è il numero con cui il core ha risposto a `next(e)`; `0` disegna le props originali. Normalmente non si costruisce a mano: è ciò che restituisce `await next(e)`. Serve a mano soprattutto negli stub di test (`{ type: 'engine', ref: 0 }`). La prova di un hook che restituisce `next(e)` su un `Pane` monta come `{"type":"engine","ref":0}`. [verificato 2.1.296]

### 1.4 Quando e quante volte l'hook viene invocato

`ui.render` non è un loop di disegno. L'engine memorizza la risposta e la riusa: "A repaint reuses the answer; a clock invalidates." L'hook viene rieseguito quando: [verificato 2.1.296]

| Causa | Dettaglio |
| :- | :- |
| Nuovo valore di input | Cambiano le `props` o la larghezza del viewport. Una variazione di larghezza riesegue ogni sito agganciato, appena il resize si assesta; una variazione della sola altezza non ridisegna nulla. |
| Caricamento del plugin | Anche dopo un hot reload. |
| `$.ui.invalidate('ui.render')` | Vedi 1.5. |
| Scrittura di `$.state` letto durante il disegno | Un `read($, atom)` fatto mentre l'hook disegna iscrive quell'istanza; ogni scrittura successiva la ridisegna, alla frequenza di redraw. Non serve chiamare `invalidate`. Dettagli su `atom`/`read`/`update` in `06_stato_store_contratti_noun.md`. |
| Cambio di vista | `props.view.agentId` cambia (si passa alla trascrizione di un altro agente). |
| Cambio di `onScreen` | Solo sulle righe di trascrizione che portano `onScreen`; l'hook riparte quando cambia. |

Un hook può essere `async`. Il suo tempo proprio è limitato a 10 s per dispatch (il cronometro si ferma mentre una chiamata a `next` o a `$` è in volo, tranne le attese di `$.clock`); un `.catch` ha 1 s. Un hook che fallisce o sfora viene saltato e la catena continua: il disegno ricade sull'engine. [verificato 2.1.296]

### 1.5 `$.ui.invalidate`

```ts
invalidate: (event: InvalidatableEventName) => void
// InvalidatableEventName = 'ui.render' | 'prompt.section' | 'prompt.context'
//   | 'prompt.attachment' | 'tool.describe' | 'command.describe' | 'config.describe'
```

- Per la UI si passa `'ui.render'`. Riesegue "le istanze che i matcher di questo plugin possono selezionare": se il matcher non nomina un `requestId`, ogni istanza del componente. [verificato 2.1.296]
- Frequenza: al massimo 10 al secondo; 30 nel terminale per il pane mostrato, la banda espansa e il prompt hint. Le chiamate più ravvicinate si fondono ("fold"). [verificato 2.1.296]
- Regola di scelta: se i dati che cambiano stanno in `$.state` e l'hook li legge con `read`, NON chiamare `invalidate`. Se ciò che cambia è il tempo (un contatore, un timer che non scrive stato), si chiama `$.ui.invalidate('ui.render')` dal timer. Esempio ufficiale: `on('session.start', async ($, e, next) => { $.clock.every(1000, () => $.ui.invalidate('ui.render')); return next(e) })`. [doc ufficiale]

### 1.6 Regola: niente scritture di stato e niente I/O nel render

Un hook `ui.render` legge (props, `read($, atom)`, costanti) e restituisce un albero. Non scrive.

| Azione dentro `ui.render` | Esito osservato | Etichetta |
| :- | :- | :- |
| `update($, atom, fn)` o `$.state.set` | Negata: l'hook viene SALTATO. `claude plugin validate` non la segnala. | [verificato 2.1.296] |
| `$.store.set`, `$.fs.write`, `$.ui.toast`, `$.ui.log` | Nel test kit NON sono negati. Non è un permesso: è una convenzione di prestazioni, perché l'hook riparte a ogni props, larghezza o scrittura di stato. | [verificato 2.1.296] per il fatto, [dedotto] per la motivazione |
| I/O lento | Negli esempi comunitari il pannello di ctx-handoff appariva "frozen" finché il render non è stato ridotto a leggere solo snapshot di `$.state`. | [doc ufficiale] / esempio comunitario, vedi `12_repository_e_mod_di_riferimento.md` |

Messaggio esatto della scrittura di stato nel render: [verificato 2.1.296]

```text
state.set: denied: it was made while ui.render is being dispatched, and drawing is pure (a render hook reads state and returns a tree; write from a handler such as onPress, or from another event) (host check)
```

Correzione: scrivere da un handler (`onPress`, `onSubmit`, `onSelect`), da un altro evento (`tool.call`, `turn.complete`, ...) o da un timer; e mai a partire da un valore catturato al momento del disegno (si usa `update($, atom, fn)`, che rilegge e riprova su conflitto). I dati costosi si preparano altrove e si leggono dal render con `read`.

### 1.7 Che cosa succede quando l'hook sbaglia

| Situazione | Risultato | Fonte |
| :- | :- | :- |
| L'albero non valida | L'engine disegna il proprio componente e scrive nel debug log `ui.render (<Component>): a hook returned a tree that does not validate`, seguito dal motivo. | [verificato 2.1.296] |
| L'hook lancia durante il disegno | Il solo sito torna all'engine; riga `<plugin>: ui.render (<Component>) threw while drawn: <reason>; the engine drew its own`; non riprova finché non cambiano le props, un invalidate o un reload. | [verificato 2.1.296] |
| Dove l'engine non ha nulla da disegnare | La banda resta vuota e la riga termina con `nothing was drawn`; un pane viene chiuso e la riga termina con `the pane was closed`. | [verificato 2.1.296] |
| Errore in costruzione di un elemento | L'intero hook `ui.render` viene saltato (sezione 5.1). | [verificato 2.1.296] |

### 1.8 Registrazione, matcher e ordine

- `on('ui.render', matcher?, ($, e, next) => ...)`. Il matcher restringe `e` e i tipi di `$.ui.resolve(e)`. Esempi validi: `{ component: 'Pane', requestId: 'notes' }`, `{ component: 'ToolUse', props: { tool: 'Bash' } }`, `{ props: { origin: { kind: 'task-notification' } } }`, `{ component: 'CommandOutput', props: { command: 'mine' } }`, `{ props: { kind: 'background_hint' } }`. [verificato 2.1.296]
- Idioma per un pane: `{ component: 'Pane', requestId: ID }`. Senza `requestId` l'hook verrebbe interpellato anche per i pane di altri plugin; il tutorial ufficiale controlla `e.requestId !== PANE` e restituisce `next(e)`. [doc ufficiale] [dedotto] per l'effetto
- Le registrazioni di uno stesso plugin si annidano nell'ordine di registrazione, la prima è la più esterna; "a repeat throws" (una ripetizione lancia: dichiarato nel d.ts, non riprodotto con matcher diversi). Tra plugin la catena ha cinque tier, dal più esterno: `prepend`, `user`, `append`, `builtin`, `core`. Dettagli della catena in `03_eventi_e_catena_middleware.md`. [verificato 2.1.296]
- Tipi in compilazione: un nome di componente sbagliato nel matcher è un errore `tsc` (`{ component: 'PaneX' }` dà TS2820 con suggerimento "Did you mean "Pane"?"). [verificato 2.1.296]

---

## 2. I 15 componenti

`RenderComponent` = `'AskUserQuestion' | 'UserMessage' | 'AssistantMessage' | 'ToolUse' | 'ToolResult' | 'ToolGroup' | 'ToolProgress' | 'CommandOutput' | 'Spinner' | 'TurnDuration' | 'InfoNotice' | 'SessionMode' | 'PromptHint' | 'AbovePrompt' | 'Pane'`. `Pane` è l'unico componente le cui istanze le apre un plugin (`$.ui.open`). [verificato 2.1.296]

### 2.1 Props e superfici

| Componente | `e.props` | Superfici | Note e effetto di una riscrittura |
| :- | :- | :- | :- |
| `AskUserQuestion` | `tool: string; questions: unknown[]; metadataSource?: string` | tutte | Il dialogo che apre il tool AskUserQuestion (anche quello di `$.ui.ask`). Una riscrittura "must still fit the tool's schema or the original is drawn". `metadataSource` serve solo all'analytics. |
| `UserMessage` | `text: string; origin: PromptOrigin; isExpanded: boolean; task?: { id?, status?, type?, toolUseId?, durationMs? }; from?: { name }; onScreen?` | tutte | Ogni riga con ruolo utente (prompt, task notification, messaggio di un altro agente/collega/sessione/canale). `origin`, `task`, `from` sono in sola lettura. Una riscrittura di `text` cambia solo il disegno (messaggio memorizzato e inquadramento del modello restano); testo stampabile, primi 100000 caratteri. Un hook su righe compatte deve fare `return next(e)` mentre `isExpanded` è vero (ctrl+o). |
| `AssistantMessage` | `text: string` (markdown); `isFirstOfReply: boolean; isSummary?: true; onScreen?` | tutte | Un blocco di risposta. Riscrivere cambia solo il disegno (ctrl+o mostra l'originale). `isSummary` è in sola lettura: cambiarlo, toglierlo o aggiungerlo è rifiutato e l'hook fallisce. Il terminale aggiunge la marca fioca ` · summary` anche a un `text` riscritto; l'albero proprio dell'hook no. |
| `ToolUse` | `tool_use_id; tool; input: unknown; isRunning; isErrored; isInterrupted; output?: unknown; onScreen?` | tutte | La riga di una chiamata tool; anche la riga dentro un `ToolGroup` espanso. La chiamata l'ha decisa `tool.call`, quindi una riscrittura qui cambia solo la riga. Un `input` riscritto con un campo `undefined` può lanciare durante il disegno (l'engine disegna il suo). |
| `ToolResult` | `tool_use_id; tool; output: unknown; isErrored; onScreen?` | tutte | Il blocco risultato sotto una riga tool isolata. Un `output` riscritto è verificato contro lo schema di output del tool: uno che non combacia non disegna nulla; uno che il renderer non sa leggere finisce nell'error boundary della riga. Il risultato memorizzato non cambia. |
| `ToolGroup` | `calls: ReadonlyArray<ToolGroupCall>; isActive; isExpanded; onScreen?` | tutte | Una serie di chiamate ripiegata in una riga con conteggio. `isExpanded` è "the one prop of the three a rewrite changes on the screen". A schermo intero il transcript ctrl+o non ripiega le serie, quindi lì nessun `ToolGroup`. `ToolGroupCall = { tool_use_id?, tool, input, isRunning, isErrored, isInterrupted, output? }`. |
| `ToolProgress` | `tool_use_id; kind: 'background_hint'; hint: string` | solo terminale | Il pill "run in background" sotto un tool in corso (`(ctrl+b to run in background)`). Un `hint` riscritto è fioco; `""` non disegna nulla; un albero restituito disegna al suo posto. |
| `CommandOutput` | `command; args; text; isErrored; onScreen?` (`text` è markdown) | tutte | La riga di output di un comando slash (anche il `text` con cui un plugin risponde in `command.run`). Un `text` riscritto disegna lì mentre la riga memorizzata mantiene ciò che legge il modello; un albero disegna "in the row's place, the transcript's width". `command` è in sola lettura. |
| `Spinner` | `word: string; message: string \| null; suffix: string; mode: 'requesting' \| 'responding' \| 'thinking' \| 'tool-input' \| 'tool-use'` | terminale, desktop | La riga animata (`Sauteing... (12s, 300 tokens)`). Un hook "rewrites the first three, or draws a tree in place of all of it". `suffix: ""` disegna il testo nudo; `" ~"` disegna `Sauteing ~`. Su desktop è la riga che porta il segno del turno; il desktop non riporta mai `tool-input`. |
| `TurnDuration` | `word; durationMs; onScreen?` | solo terminale | La riga che chiude un turno (`Baked for 3s`); le superfici remote disegnano un proprio footer. |
| `InfoNotice` | `text; command: string \| null; onScreen?` | solo terminale | Una riga di stato fioca sotto il logo. |
| `SessionMode` | `modes: readonly string[]` | terminale, desktop | Etichette di modalità fioche a destra del footer del prompt (`focus`, `memory paused`), unite da ` & `. Si aggiunge riscrivendo `modes`, si toglie filtrando, oppure si disegna un albero. |
| `PromptHint` | `isDraft; isWorking; hint: string; tail?: string` | terminale, desktop | La riga di suggerimento sotto il prompt. Riscrivere `hint` sostituisce la riga (e `tail`); `tail` mantiene la riga dell'engine (i pill restano vivi) e aggiunge testo fioco in fondo, tagliato dove finisce la riga e omesso se resterebbero meno di quattro colonne; per ora solo il terminale disegna `tail`. |
| `AbovePrompt` | `hasSurvey; isWorking; maxRows; bodyColumns; scroll: SiteScroll; view: SiteView` | terminale, desktop | La banda sopra l'input del prompt. Sezione 7. |
| `Pane` | `title; isFocused; bodyColumns; placement: 'dock' \| 'inline'; scroll: SiteScroll; view: SiteView` | tutte | Una regione incorniciata aperta con `$.ui.open`. Sezione 6. |

Tutte le righe: [verificato 2.1.296]. `SiteScroll = { offset, bodyRows }` e `SiteView = { agentId? }` (l'agente la cui trascrizione è a schermo; un cambio riesegue l'hook; sola lettura).

`onScreen?: { first, last, of } | null` esiste sulle righe di trascrizione (UserMessage, AssistantMessage, ToolUse, ToolResult, ToolGroup, CommandOutput, TurnDuration, InfoNotice): indica quali righe della riga il viewport mostra ora; `null` fuori schermo; assente dove la superficie non lo dice (come nella main screen del terminale); l'hook riparte quando cambia; sola lettura. [verificato 2.1.296]

### 2.2 requestId per componente

| Componente | `requestId` |
| :- | :- |
| `Pane` | l'`id` del pane |
| `AbovePrompt`, `SessionMode`, `PromptHint` | una sola istanza |
| `UserMessage`, `AssistantMessage`, `CommandOutput`, `TurnDuration`, `InfoNotice` | message id |
| `ToolUse`, `ToolResult`, `ToolGroup`, `ToolProgress`, `AskUserQuestion` | tool call id (tool_use_id) |
| `Spinner` | agent id |

Il d.ts dichiara esplicitamente solo "tool_use_id per un dialogo o riga tool, message id per un messaggio o riga di output di comando, agent id per uno spinner"; per ToolGroup, ToolProgress, TurnDuration e InfoNotice si è usata la tabella della documentazione web. [verificato 2.1.296] / [doc ufficiale]

### 2.3 Superfici dei componenti: build contro web

La tabella web elenca AssistantMessage, ToolUse/Result/Group, CommandOutput, AskUserQuestion, Spinner, UserMessage, Pane e AbovePrompt come "Terminal, Desktop" e non ha colonne per vscode e mobile. Il d.ts dichiara molti di questi "raised on every surface". Vince la build. [verificato 2.1.296]

### 2.4 Regole pratiche per componente

- Ogni componente accetta qualunque `RenderElement` come risposta, ma i controlli con tastiera (`hotkey`, `autoFocus`, anello di focus) sono documentati solo per la banda e per i pane. Pulsanti dentro righe di trascrizione: presumibilmente solo clic. [dedotto]
- Per tutte le righe di trascrizione, preferire la riscrittura (`next({ ...e, props })`) alla sostituzione quando basta cambiare un testo: l'engine continua a gestire espansione, scroll, error boundary.
- Per le righe compatte (UserMessage, ToolGroup) rispettare `isExpanded`: `if (e.props.isExpanded) return next(e)`. [verificato 2.1.296]
- Un hook senza `requestId` nel matcher per `Pane` viene interpellato per i pane di tutti i plugin: filtrare sempre.

---

## 3. Elementi per superficie

### 3.1 Quali elementi esistono dove

Gli elementi sono 12 nomi: `Box`, `Text`, `Button`, `Input`, `Select`, `Link`, `Code`, `Markdown`, `Svg`, `Client`, `Raster`, `Image`. Ogni superficie ne ha un sottoinsieme e un hook ottiene i costruttori solo da `$.ui.resolve(e)`. [verificato 2.1.296]

| Elemento | terminal | desktop | vscode | mobile |
| :- | :-: | :-: | :-: | :-: |
| `Box`, `Text`, `Button`, `Link`, `Code`, `Markdown` | si | si | si | si |
| `Input`, `Select` | si | si | si | no ("the mobile app draws no field yet; not a limit of the device, nor of the control protocol") |
| `Svg` | no | si | si | si |
| `Client` | si | si | no | no |
| `Raster`, `Image` | si | no | no | no |

`reference.md` conferma la stessa matrice: "`mobile` has no `Input`, `Select` or `Client`, `vscode` no `Client`, `terminal` no `Svg` but alone `Raster` and `Image`". Per `Client`, il d.ts spiega che su vscode il modulo, le pressioni e i post di un Client remoto "name no surface"; la tabella guadagnerà `Client` quando quelle richieste nomineranno una superficie. [verificato 2.1.296]

Divergenza dalla documentazione web: le pagine web mostrano solo le colonne Terminal e Desktop e descrivono `Svg` come solo-desktop e `Input`/`Select` come "Terminal, Desktop". Vince la build (sezione 12).

### 3.2 `$.ui.resolve(e)` e il codice portabile

```ts
resolve: <E extends ResolveInput>(e: E) => Elements[E['surface']]
```

- Restituisce la tabella congelata dei costruttori della superficie su cui `e` viene disegnato: sono i "tag" JSX. È una lettura, non un dispatch: l'engine ha eseguito l'evento `ui.resolve` al caricamento, per superficie e componente. [verificato 2.1.296]
- Con `e.surface` ristretto (`if (e.surface === 'terminal')`) i tipi sono esattamente quella tabella; senza restringimento è l'unione, quindi i nomi condivisi (`Box`, `Text`, ...) vanno in type-check. [verificato 2.1.296]
- Un modulo hooks non ha globali per gli elementi: si destruttura sempre dalla tabella (`const { Box, Text } = $.ui.resolve(e)`). [doc ufficiale] [verificato 2.1.296]
- Il costruttore mancante NON lancia: restituisce un `Box` colonna vuoto (un frammento) e l'albero valida. Osservato chiamando `Raster` dalle tabelle di desktop/vscode/mobile, `Svg` dalla tabella del terminale e `Input` da quella mobile. Conseguenza: sul mobile un pannello note che dimentica il ramo `e.surface` mostra il vuoto dove doveva stare il campo, senza errori. [verificato 2.1.296]
- Un nodo `Svg`/`Raster`/`Image` costruito a mano (dato puro, senza costruttore) su una superficie che non ha l'elemento "is refused" secondo il d.ts; non provato. La documentazione web dice invece "draws its own version of the site". [verificato 2.1.296] per il d.ts, non osservato
- L'evento `ui.resolve` scatta al caricamento dei plugin (non a ogni disegno), una volta per superficie, componente e plugin: un hook può restituire una tabella con un elemento restilizzato per tutti gli altri plugin, o con una chiave tolta (diventa un frammento); una tabella propria fa saltare l'hook. [verificato 2.1.296]
- Analisi statica: `$.ui.resolve(e)` va scritto per intero. Non assegnare `$` o un namespace a una variabile (`const ui = $.ui` fallisce con `$.ui is used as a value`); destrutturare il RISULTATO di `$.ui.resolve(e)` va bene. [doc ufficiale]

Regole di decisione per il codice portabile:

| Se ti serve | Controlla | Fallback |
| :- | :- | :- |
| `Box`, `Text`, `Button`, `Link`, `Code`, `Markdown` | niente | nessuno: esistono ovunque |
| `Input`, `Select` | `e.surface === 'mobile'` | testo + `Button` |
| `Svg` | `e.surface === 'terminal'` | `Text` con caratteri a blocchi |
| `Raster`, `Image` | `e.surface !== 'terminal'` | `Text` (es. i blocchi `▁▂▃▄▅▆▇█`) |
| `Client` | `e.surface === 'vscode' \|\| e.surface === 'mobile'` | `Text` |

```tsx
// Pane portabile: ogni superficie prende solo gli elementi che ha.
on('ui.render', { component: 'Pane', requestId: 'load' }, async ($, e) => {
  const pct = 75
  if (e.surface === 'terminal') {
    const { Text } = $.ui.resolve(e) // la tabella del terminale non ha Svg
    return <Text>{'█'.repeat(Math.round(pct / 10))} {pct}%</Text>
  }
  const { Svg } = $.ui.resolve(e) // desktop, vscode, mobile
  const source = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 16"><rect width="${pct * 1.6}" height="16" fill="#4a9"/></svg>`
  return <Svg alt={`load ${pct}%`} source={source} width={160} height={16} />
})
```
[verificato 2.1.296: lo stesso schema con `Svg` e fallback a blocchi ha superato `tsc` e `claude plugin test` su tutte e quattro le superfici]

### 3.3 Colori

`Color = ThemeKey | (string & {})`: una chiave di tema segue il tema della persona, qualsiasi altra stringa è un colore grezzo. `ThemeKey`: `text`, `inverseText`, `inactive`, `subtle`, `suggestion`, `remember`, `success`, `error`, `warning`, `merged`, `claude`, `permission`, `planMode`, `autoAccept`, `promptBorder`, `bashBorder`, `ide`, `diffAdded`, `diffRemoved`, `diffAddedDimmed`, `diffRemovedDimmed`, `diffAddedWord`, `diffRemovedWord`. Una stringa che non è una chiave di tema è accettata (anche `rgb(1,2,3)`, `red`, `blue`): `tsc` non può segnalare un colore sbagliato. Preferire le chiavi di tema per rispettare i temi chiari/scuri. [verificato 2.1.296]

### 3.4 Box

Le props di layout, posizione, margine, padding e bordo del Box di Ink che un albero può impostare. [verificato 2.1.296]

| Prop | Tipo e significato |
| :- | :- |
| `key` | `string`. Rende il Box uno "scope di hover": il puntatore ovunque sopra di esso applica il proprio `hover` e quello di ogni elemento sotto. Una chiave già presa da un Box fratello, o non stringa, "names no scope: hovers beneath it stay inert". |
| `hover` | `BoxHoverProps`: `scope?` (1-64 caratteri, niente caratteri di controllo; raggruppa elementi dello stesso plugin tra siti), `borderStyle?`, `borderColor?`, `borderDimColor?`, `backgroundColor?`, `display?: 'flex'` (rivela un Box con `display: "none"`), `top/left/right/bottom?`. Nessuna prop di dimensione (`width: 3` è rifiutato). Nessun hook viene eseguito. |
| `position`, `top`, `left`, `right`, `bottom` | `position: 'relative' \| 'absolute'`; gli offset sono interi in celle, anche negativi. `absolute` esce dal flusso, si posiziona rispetto al padre, dipinge sopra i fratelli precedenti ed è ritagliato dalla regione del suo sito. Con `right` senza `width`, o `bottom` senza `height`, si estende. |
| `flexDirection` | `'row' \| 'column' \| 'row-reverse' \| 'column-reverse'` |
| `flexGrow`, `flexShrink`, `gap`, `columnGap`, `rowGap` | `number` |
| `flexWrap` | `'nowrap' \| 'wrap' \| 'wrap-reverse'` |
| `alignItems` | `'flex-start' \| 'center' \| 'flex-end' \| 'stretch'` |
| `alignSelf` | `'flex-start' \| 'center' \| 'flex-end' \| 'auto'` |
| `justifyContent` | `'flex-start' \| 'center' \| 'flex-end' \| 'space-between' \| 'space-around' \| 'space-evenly'` |
| `width`, `height`, `minWidth`, `minHeight` | `number \| string` (una percentuale passa: provato `width: '50%'`, `height: '50%'`) |
| `margin`, `marginX`, `marginY`, `marginTop`, `marginBottom`, `marginLeft`, `marginRight` | `number` |
| `padding`, `paddingX`, `paddingY`, `paddingTop`, `paddingBottom`, `paddingLeft`, `paddingRight` | `number` |
| `borderStyle` | `string`: `single`, `double`, `round`, `bold`, `singleDouble`, `doubleSingle`, `classic`, `arrow`, `dashed`, `quote`. Qualsiasi altro valore viene disegnato SENZA bordo (forma ridotta, non rifiuto). |
| `borderColor`, `backgroundColor` | `Color` |
| `borderDimColor` | `boolean` |
| `overflow` | `'visible' \| 'hidden'` |
| `display` | `'flex' \| 'none'` |

Props del Box RIFIUTATE (rifiuto dell'albero, `Box prop "<nome>" is not allowed`): `flexBasis`, `borderTop`, `opacity`, `zIndex`, `id`, `className`, `style`, `aria-label`, `textAlign`, `overflowX`, `maxWidth`, `maxHeight`. Scartata in silenzio, senza rifiuto né log: `color` (il Box non ha colore del testo; si usa `Text color`). [verificato 2.1.296]

### 3.5 Text

Props di colore e stile del Text di Ink. Figli ammessi: stringhe, numeri (disegnati come stringhe), `Text` e `Link` annidati. Un `Box`, un `Button` o un nodo `engine` dentro un `Text` è rifiutato come "inline". [verificato 2.1.296]

| Prop | Tipo |
| :- | :- |
| `color`, `backgroundColor` | `Color` |
| `dimColor`, `bold`, `italic`, `underline`, `strikethrough`, `inverse` | `boolean` |
| `wrap` | `'wrap' \| 'end' \| 'middle' \| 'truncate' \| 'truncate-start' \| 'truncate-middle' \| 'truncate-end'` (altri valori: rifiuto) |
| `hover` | `TextHoverProps`: `scope?`, `color?`, `backgroundColor?`, `dimColor?`, `bold?`, `italic?`, `underline?`, `strikethrough?`, `inverse?`. "Refused outside a keyed Box unless it names a `scope`." |

Scartata in silenzio: `padding` (il Text non ha padding; si avvolge in un `Box paddingX`). Prop sconosciuta (`<Text bogus>`): rifiuto `Text prop "bogus" is not allowed`. [verificato 2.1.296]

### 3.6 Button

Elemento premibile; il terminale lo disegna `[ label ]`, il desktop come bottone nativo. [verificato 2.1.296]

| Prop | Tipo e significato |
| :- | :- |
| `key` | `string`: l'indirizzo dell'elemento (`e.element` in `ui.press`, ciò che un matcher nomina). Di default l'`label` o l'unica stringa figlia. OBBLIGATORIO quando il Button ha altri figli e nessuna `label`. Il testo che cambia non deve essere la chiave. |
| `label` | `string`: il testo disegnato, o il nome del controllo quando ci sono figli. |
| figli | solo stringhe e `Text` (un chip, una parte fioca), tutti una sola pressione; qualunque altro elemento è rifiutato. Es. `<Button key={id} onPress={open}>{name} <Text dimColor>2m</Text></Button>`. |
| `hotkey` | una cifra `0-9` o una lettera minuscola `a-z`. Preme il Button mentre il sito del plugin ha il focus (la banda dopo ctrl+x tab o un clic; un pane con il focus). Convertito in minuscolo al keydown (`Shift+w` è `"w"`). Due Button con lo stesso hotkey: vince il successivo. Mai dal composer, salvo che una cifra nuda in un composer vuoto risponde a un Button della banda (stile sondaggio). |
| `action` | nome di un'azione di keybinding dell'engine; l'accordo di tasti della persona per quell'azione preme il Button dal prompt finché è montato (solo accordi con modificatori, terminale, nessun dialogo aperto, nessun handler dell'engine per l'azione montato; un pane vince sulla banda, che vince su altri; l'ultimo disegnato). Un nome sconosciuto è rifiutato. Nomi validi osservati nella 2.1.296: `app:cycleDiffBase`, `app:diffFileListDown`. |
| `plain` | `true` o assente: nessuna cornice; l'hotkey in colore d'accento, due punti, poi la label (`1: Yes`), oppure la sola label senza hotkey. Una label di un glifo è già un controllo. |
| `dimColor` | `boolean`: label fioca a riposo, piena sotto puntatore o focus. |
| `variant` | `'primary' \| 'secondary'`: il terminale disegna un primary `[ label ]` in colore d'accento; `plain` ha la precedenza. |
| `role` | `'dismiss'`: marca il Button che chiude il proprio sito; solo un suggerimento di disegno (il terminale lo disegna come senza; il desktop come controllo di chiusura nativo al bordo). La chiusura la fa comunque `onPress`. |
| `autoFocus` | `true` o assente (`false` è rifiutato in costruzione): l'anello di focus del sito parte da qui quando il sito prende la tastiera; vince il primo disegnato; alza `ui.focus` (origine questo plugin); un anello che la persona ha spostato resta dov'è. |
| `hover` | `TextHoverProps` per la label; rifiutato fuori da un Box con `key`, salvo `scope`. |
| `onPress` | `(e: UiPressArgument) => void`, OBBLIGATORIO. È il fondo della catena `ui.press` ed esegue nell'ambiente del plugin. L'albero tiene solo un handle: `{ type: 'Button', props, press: { plugin, handle }, hover?, children? }`. |

### 3.7 Input

Campo di testo a una riga, foglia. [verificato 2.1.296]

| Prop | Tipo e significato |
| :- | :- |
| `key` | `string`, indirizzo obbligatorio |
| `label` | testo prima del campo (il terminale mette `: ` dopo) |
| `placeholder` | testo fioco nel campo vuoto |
| `value` | testo che il campo contiene al disegno; "the person's typing replaces it until the hook draws another": disegnare `value=""` a ogni redraw svuota il campo dopo l'invio |
| `submitLabel` | cosa fa Invio, scritto accanto al campo quando ha il focus; default `submit` |
| `autoFocus` | `true` o assente |
| `onInput` | `(value: string, e: UiInputArgument) => void`, opzionale; a ogni modifica (`ui.input` kind `change`) |
| `onSubmit` | `(value: string, e: UiInputArgument) => void`, OBBLIGATORIO; Invio (`ui.input` kind `submit`). Inviare non avvia un turno, salvo che il callback chiami `$.prompt.submit`. |

### 3.8 Select

Selettore a scelta singola, foglia. [verificato 2.1.296]

| Prop | Tipo e significato |
| :- | :- |
| `key` | `string` |
| `label` | testo prima del valore corrente |
| `options` | `readonly SelectOption[]`, `SelectOption = { value: string; label?: string }`; almeno una, valori unici |
| `value` | opzione selezionata al disegno; una scelta la sostituisce finché l'hook non ne disegna un'altra. Un `value` non presente tra le opzioni è accettato. |
| `autoFocus` | `true` o assente |
| `onSelect` | `(value: string, e: UiSelectArgument) => void`, OBBLIGATORIO; le frecce muovono, Invio sceglie |

### 3.9 Link, Code, Markdown

*Link*: collegamento ipertestuale in linea (span OSC 8 nel terminale: testo poi URL fioco dove non supportato; ancora su desktop). Props `href: string` (come scritto, al massimo 2048 caratteri una volta codificato in percent ciò su cui agisce un terminale) e `label?: string`; i figli sono il testo; senza figli la `label`, senza entrambe l'URL. Su una superficie remota un `href` che non sia `https:` (o `http://localhost`) disegna il testo semplice. [verificato 2.1.296]

*Code*: sorgente evidenziato, foglia. [verificato 2.1.296]

| Prop | Tipo e significato |
| :- | :- |
| `source` | `string`; qualunque lunghezza, un disegno disegna 100000 caratteri in tutto; tab e a-capo sono gli unici caratteri di controllo |
| `language`, `path` | id o alias del linguaggio per l'evidenziatore; oppure un percorso da cui dedurlo (mai letto). Al massimo 10000 caratteri |
| `startLine` | primo numero di riga, base 1; presente = gutter fioco; ignorato con `diff` |
| `format` | `'source'` (default) o `'diff'` (hunk di unified diff `@@ -a,b +c,d @@`; `---`/`+++` e `\ No newline at end of file` ignorati) |
| `wrap` | `'wrap'` (default) o `'truncate-end'`; le altre grafie di Text sono rifiutate |

*Markdown*: testo disegnato come una risposta dell'assistente, foglia. [verificato 2.1.296]

| Prop | Tipo e significato |
| :- | :- |
| `text` | `string`; 100000 caratteri in tutto; i link che non sono `https:`, `http:` o `file:` si disegnano come testo |
| `key` | indirizzo; obbligatorio con `onLinkPress` |
| `dimColor` | `boolean` |
| `onLinkPress` | `(link: PressedLink, e: UiPressArgument) => void`; un singolo clic su un link alza `ui.press` con `e.link` (`{ href }`) invece di far aprire il link alla superficie, dove la superficie riporta i clic (il terminale a schermo intero); ctrl-, alt- o cmd-clic aprono comunque |
| `pressableLinks` | `readonly string[]`, al massimo 256 voci da al massimo 2048 caratteri; solo con `onLinkPress`; assente = ogni link |

### 3.10 Svg, Client, Raster, Image

*Svg* (desktop, vscode, mobile): `source` (documento SVG, al massimo 131072 caratteri), `alt` (OBBLIGATORIO), `width?`, `height?` (px CSS), `isInteractive?` (true = frame in sandbox senza script, così funzionano hover, CSS `:hover`, SMIL e `<title>`). È una foglia; il markup non arriva mai alla pagina; le pressioni si mettono su un `Button` che lo contiene. [verificato 2.1.296]

*Raster* (solo terminale): griglia di celle colorate. [verificato 2.1.296]

| Prop | Tipo e significato |
| :- | :- |
| `key` | unica nell'albero (`Raster "r" is drawn twice; each takes its own key`) |
| `columns` | intero da 1 a 512 |
| `rows` | intero da 1 a 256 |
| `cells` | base64 standard con padding di `columns * rows` triple u32 little-endian `[codePoint, foreground, background]`; il code point è un solo carattere stampabile BMP di larghezza 1; un colore è `0x00RRGGBB` oppure `0x01000000` per il default del terminale; la palette dipinge 1024 coppie di colori distinte per volta |

Si ridipinge senza un passaggio di render con `$.ui.blit({ requestId, key, cells })` (sezione 9). "A grid of colored cells (sparkline, heat map, rendered frame) is one `Raster`, its cells packed per `RasterProps`, never a `Box` per cell."

*Image* (solo terminale): [verificato 2.1.296]

| Prop | Tipo e significato |
| :- | :- |
| `key?` | unica; serve per gli scambi con `$.ui.blit` |
| `source` | `ImageSource`: `{ png }` (PNG in base64); `{ rgba, width, height }` (1-2048, al massimo 2 MiB decodificati); `{ file, format: 'png', generation? }`; `{ file, format: 'rgba' \| 'rgb', width, height, generation? }` (1-4096; percorso al massimo 3072 byte); `{ shm, format, width, height, generation? }` (nome di memoria condivisa POSIX: `/` più al massimo 254 caratteri `A-Za-z0-9._-`; scollegato dopo una lettura) |
| `columns`, `rows` | interi da 1 a 255 |
| `alt` | OBBLIGATORIO: stringa disegnata dove l'immagine non può esserlo |

I pixel passano dal protocollo grafico Kitty dove il terminale lo ha (kitty, Ghostty); altrove si disegna `alt`. [verificato 2.1.296] per il contratto, non osservato il paint.

*Client* (terminale, desktop): un modulo di superficie che disegna a frequenza di fotogramma nel client, senza passare dall'hook a ogni frame. [verificato 2.1.296]

| Prop | Tipo e significato |
| :- | :- |
| `key` | indirizzo dell'istanza (al massimo 10000 caratteri) |
| `module` | LETTERALE stringa con il percorso relativo al file hook, come `./meter.tsx`. Letto dal sorgente: una variabile, un template con sostituzione o un percorso calcolato è "refused at load, naming the line" |
| `props?` | `JsonValue`, al massimo 100000 caratteri serializzati |
| `width?`, `height?` | numero o percentuale |
| `flexGrow?` | `number` |

Il modulo è `ClientModule<P, S> = (props, surface) => RenderElement`, eseguito sul thread di disegno (al massimo un secondo per chiamata). `surface` = `{ elements, state, setState, columns, rows, every(ms, fn), onPointer(fn), onKey(fn), post(data) }`; `elements` NON ha `Client`, `Raster`, `Image`. Parla con gli hook tramite l'evento `ui.message`; i guasti alzano `ui.fault`. Limiti: 20000 nodi, 32 livelli, 100000 caratteri serializzati, altrimenti l'istanza si smonta; un `post` è un `JsonValue` (al massimo 20000 valori, 32 livelli, 100000 caratteri), uno per frame. Tre render consecutivi che chiamano ciascuno `setState` senza tasto, puntatore, tick, pressione o props nel mezzo sono "a render loop: the instance unmounts". `setState` si fonde in un solo redraw per frame. Timer e listener si avviano UNA volta (`surface.state === undefined`), non a ogni chiamata.

```tsx
// hooks/meter.tsx - modulo di superficie (verificato: tsc, validate, test su terminal e desktop)
import type { ClientModule } from 'claude-code'
type State = { seconds: number }
const Meter: ClientModule<{ label: string }, State> = (props, surface) => {
  const { Box, Text } = surface.elements
  if (surface.state === undefined) {
    surface.setState({ seconds: 0 }) // solo alla prima chiamata: stato, timer e listener una volta
    surface.every(1000, () => surface.setState({ seconds: (surface.state?.seconds ?? 0) + 1 }))
    surface.onKey(k => { if (k.key === 'r') surface.setState({ seconds: 0 }) })
    surface.onPointer(p => { if (p.type === 'down') surface.post({ clickedAt: p.x }) })
  }
  return (
    <Box>
      <Text>{props.label}: {surface.state?.seconds ?? 0}s (r resets)</Text>
    </Box>
  )
}
export default Meter
```

Nel lato hook il tag è `<Client key="meter" module="./meter.tsx" props={{ label: 'uptime' }} width={30} height={1} />`, disponibile solo dopo `if (e.surface === 'vscode' || e.surface === 'mobile') return <Text>...</Text>`. `claude plugin validate` stampa `surface modules: hooks/meter.tsx` e, con `module={MOD}` (variabile), fallisce con: `Client module must be a string literal, the surface module's path relative to this file (got the variable MOD)`. `Box width={surface.columns}` dentro il modulo non funziona al primo disegno (`columns` vale 0 prima del layout). Un contatore di `ui.message` nel test kit ha dato 2 invece di 1 per un solo `pointer down` (non spiegato: non documentare un conteggio esatto). [verificato 2.1.296]

Eventi del Client in sezione 8.5.

### 3.11 Figli e nodi

`RenderChildren = RenderNode | number | boolean | null | undefined | readonly RenderChildren[]`. `false`, `null`, `undefined` vengono scartati (`{ok && <Text>hi</Text>}`, `{n > 0 ? <Text>{n}</Text> : null}` sono validi), i numeri si disegnano come stringhe (provato: `Text({ children: [5] })` dà figli `["5"]`), una lista mappata accanto a un fratello si annida; l'elemento contiene la lista piatta e normalizzata di `RenderNode`. [verificato 2.1.296]

---

## 4. JSX

### 4.1 Come compila

Un modulo hooks `.tsx` o `.jsx` usa il runtime JSX classico contro due globali forniti dall'engine, `h` e `Fragment`; l'engine antepone da sé il pragma `@jsx h`. `<Box gap={1}>` equivale a `h(Box, { gap: 1 }, ...children)`, cioè alla stessa chiamata a dati puri dello stile `Box({ gap: 1, children })` che usano gli esempi della documentazione web. Non esiste una modalità solo-JSX: ogni regola di validazione della sezione 5 vale identica per TSX e per lo stile a chiamata. [verificato 2.1.296]

```ts
// Dal d.ts, globali dell'ambiente
const h: (
  tag: string | ((props: never) => RenderNode | null | undefined),
  props: Record<string, unknown> | null | undefined,
  ...children: unknown[]
) => RenderNode | null | undefined
// Fragment: <>...</> è un Box colonna attorno ai figli
// JSX.Element = RenderElement; JSX.IntrinsicElements = {} (vuoto); JSX.IntrinsicAttributes = { key?: string }
// JSX.ElementType = (props: never) => RenderNode | null | undefined
```

### 4.2 Divieti

| Divieto | Motivo e sintomo |
| :- | :- |
| Non dichiarare, importare né ricevere come parametro nulla che si chiami `h` o `Fragment` dove si scrive JSX. | Il JSX "silently points away" dalla factory dell'engine. Provato con `const h = (tag, props, ...kids) => ({ ... })` in un modulo: `claude plugin validate` PASSA, e al montaggio l'hook viene saltato con `<plugin>'s ui.render hook was skipped: <plugin>: returned something that is not a tree element`. [verificato 2.1.296] |
| Non scrivere un pragma `@jsx` proprio. | Stesso effetto (JSX puntato altrove) e un `<Client>` scritto con un'altra factory "is not found when the module's surface modules are read off its source". Il caso del pragma non è stato provato. [verificato 2.1.296] per il d.ts, non provato |
| Nessun tag stringa (`<div>`, `<box>`). | `JSX.IntrinsicElements` è vuoto: in TypeScript è errore di compilazione, in JavaScript semplice un errore a runtime. Ogni tag è un costruttore destrutturato da `$.ui.resolve(e)`. [verificato 2.1.296] / [dedotto] per il JS |
| Nessun `import()` dinamico; un solo import nudo ammesso: `claude-code`. | `import type { ... } from 'claude-code'` è vuoto a runtime; `atom`, `derive`, `memberOf`, `read`, `update` sono import di valore forniti dall'engine. Ogni file importato è ES module con estensione `.ts`, `.tsx`, `.jsx`, `.js`, `.mjs`, `.cjs`, `.mts`, `.cts`. [verificato 2.1.296] |

### 4.3 tsconfig consigliato

```json
{
  "compilerOptions": {
    "jsx": "react",
    "jsxFactory": "h",
    "jsxFragmentFactory": "Fragment",
    "target": "es2023",
    "lib": ["es2023"],
    "types": [],
    "moduleResolution": "bundler",
    "strict": true,
    "noUncheckedIndexedAccess": true,
    "noEmit": true,
    "skipLibCheck": true
  },
  "include": [".claude-plugin/types", "hooks", "types", "tests"]
}
```

`lib` non nomina il DOM perché "the environment has none, and its `Text` would shadow the element". `skipLibCheck` è una mia aggiunta nelle prove, non una raccomandazione del d.ts. Un mod senza tsconfig proprio ne riceve uno che estende `.claude-plugin/types/tsconfig.json`. L'engine scrive le dichiarazioni accanto a un mod caricato da una cartella in sviluppo (`.claude-plugin/types/claude-code/index.d.ts`, `claude-code-tools/`, `claude-code-mcp/`, uno per plugin in `dependencies`, e un `tsconfig.json`); "there is no command to run"; `tsc -p <cartella del mod>` funziona. [verificato 2.1.296]

### 4.4 Stile a chiamata, componenti a funzione, Fragment

```ts
// hooks/callstyle.ts (estensione .ts, nessun JSX): verificato
on('ui.render', { component: 'Pane', requestId: 'cs' }, async ($, e) => {
  const { Box, Text, Button } = $.ui.resolve(e)
  return Box({
    flexDirection: 'column',
    children: [
      Text({ bold: true, children: 'call style' }),
      Button({ key: 'go', label: 'Go', onPress: () => {} }),
    ],
  })
})
```

```tsx
// Componenti a funzione definiti DOPO la resolve, così vedono Box e Text. Verificato.
const { Box, Text } = $.ui.resolve(e)
const Row = ({ k, v }: { k: string; v: string }) => (
  <Box columnGap={1}><Text dimColor>{k}</Text><Text>{v}</Text></Box>
)
const Card = ({ children }: { children?: unknown }) => (
  <Box borderStyle="round" paddingX={1}>{children as never}</Box>
)
return <Box flexDirection="column"><Row k="a" v="1" /><Card><Text>inside</Text></Card></Box>
```

- Il tipo `children` di un componente a funzione richiede un cast (`children as never`) per passarlo a un costruttore tipizzato. [verificato 2.1.296]
- `Fragment` (`<>...</>`) è un `Box` colonna attorno ai figli. Limite di tipizzazione: i figli del Fragment sono `RenderNode[]`, quindi `{cond && <X/>}` direttamente dentro `<>` fa fallire `tsc` con TS2322. Soluzione: usare un `Box` al posto del Fragment. [verificato 2.1.296]
- Chiavi e Fragment: la semantica di `key` su un Fragment e il diffing di liste non sono descritti (l'engine ridisegna alberi interi; le chiavi di Button/Input/Select sono indirizzi, quella del Box uno scope di hover). [verificato 2.1.296] per l'assenza di descrizione
- `console.log` in un test fa fallire `tsc` (TS2584: l'ambiente non ha `console`); nei test si usano le asserzioni del kit.

### 4.5 Che cosa cattura `tsc` e che cosa no

| Lo cattura `tsc` | Lo lascia al runtime |
| :- | :- |
| `Input` preso da un `$.ui.resolve(e)` non ristretto (TS2339: il mobile non ce l'ha) | un `Box` come figlio di un `Button` |
| una prop sconosciuta di `Text` (`<Text bogus>`) | un `borderStyle` sbagliato |
| `autoFocus={false}` ("Type 'false' is not assignable to type 'true'") | una stringa colore che non è una chiave di tema (ogni stringa è ammessa) |
| un literal sbagliato in `flexDirection` | una stringa `hotkey` malformata |
| un Button senza `onPress` | un ESC dentro un testo |
| `Raster` dalla tabella ristretta `desktop` | |
| una prop in più in `next({ ...e, props: { ...e.props, bogus: 1 } })` di uno Spinner | |
| un nome di componente sbagliato nel matcher (TS2820) | |

[verificato 2.1.296] (sonda negativa contro il d.ts 2.1.296). Ma le costruzioni vengono validate anche a runtime (sezione 5.1): un refuso in una prop di un Button non perde un pulsante, fa saltare l'intero hook.

---

## 5. Validazione a tre livelli

Un albero restituito passa tre livelli. Le stringhe sotto sono quelle registrate sulla build 2.1.296 su un `Pane` montato con `claude plugin test`.

| Livello | Quando | Effetto |
| :- | :- | :- |
| 1. Costruzione | Mentre il costruttore (JSX o chiamata) viene eseguito | L'INTERO hook `ui.render` viene saltato. Messaggio: `<plugin>'s ui.render hook was skipped: <plugin>: JSX element <Button key="b"> ...`. Il prefisso `JSX element` compare anche per lo stile a chiamata. |
| 2. Albero | All'uscita dell'albero dall'hook | L'engine disegna il proprio componente e registra `ui.render (<Component>) refused: <reason>; the engine drew its own`. |
| 3. Forme ridotte | Valori accettati ma degradati | Si disegna comunque, con una riga di log. |

Dove compaiono: nel transcript solo mentre si fa hot reload di una cartella plugin (la cartella dei mod con hot reload attivo; una cartella `--plugin-dir` o `CLAUDE_CODE_PLUGIN_DIRS` osservata da una sessione interattiva), una volta per caricamento, componente e motivo, come `<plugin>: ui.render (<Component>) refused: <reason>; the engine drew its own` (`hooks` sostituisce `<plugin>` quando più plugin potevano disegnarlo). Altrimenti solo nel debug log (`claude --debug`, o `--debug-file`). Un errore di costruzione in una sessione con hot reload mostra una riga fioca con plugin, evento e motivo; altrimenti il debug log ha `<plugin>: <riga>`. Un rifiuto è registrato "once per load and component", quindi un hook che fallisce a ogni redraw non inonda il transcript. [verificato 2.1.296]

### 5.1 Livello 1: l'hook viene saltato

Le righe da `Button` a `returned no result` sono controlli dei costruttori; le ultime due righe (stato nel render, `Client module` non letterale) saltano l'hook o falliscono la validazione per cause diverse ma con lo stesso effetto pratico.

| Causa | Messaggio (verbatim, senza `<plugin>`) |
| :- | :- |
| `Button` con un `Box` figlio | `JSX element <Button key="b"> holds strings and Text, not <Box>` |
| `Button` con figli elemento e senza `key` né `label` | `JSX element <Button> needs a key: its address, what e.element carries at ui.press (the label when absent; a Button of other children than one string has a label or a key)` |
| `Select` senza `options` o con `options` vuote | `JSX element <Select key="s"> needs options, a non-empty array of { value, label? }` |
| `hotkey: 'ab'` o `'A'` | `JSX element <Button key="b"> hotkey must be one digit 0-9 or one lowercase letter a-z` |
| `autoFocus: false` | `JSX element <Button key="b"> autoFocus is true or absent` |
| `variant: 'huge'` | `... variant is "primary", "secondary" or absent` |
| `role: 'close'` | `... role is "dismiss" or absent` |
| `plain: false` | `... plain is true or absent` |
| `Button` senza `onPress` | `returned a Button without an onPress function; a render hook draws one with <Button key label onPress>` |
| `Input` senza `onSubmit` | `returned an Input without an onSubmit function; a render hook draws one with <Input key onSubmit>` |
| `Markdown` con `onLinkPress` e senza `key` | `JSX element <Markdown> with onLinkPress needs a key: its address, what e.element carries at ui.press` |
| `Image` senza `alt` | `JSX element <Image> needs alt, a string drawn where the picture cannot be` |
| `Link` senza `href` | `JSX element <Link> needs href, a string (the URL)` |
| l'hook restituisce una stringa | `returned something that is not a tree element` |
| l'hook restituisce `undefined` | `returned no result` |
| scrittura di stato nel render | `state.set: denied: it was made while ui.render is being dispatched, and drawing is pure ...` (sezione 1.6) |
| `Client module={VARIABILE}` | `Client module must be a string literal, the surface module's path relative to this file (got the variable MOD); ...` (da `claude plugin validate`) |

Tutte [verificato 2.1.296]. Inferenza: dato che l'hook intero sparisce, una banda o un pane con un refuso semplicemente non compare; si esegue `claude plugin test` con almeno un montaggio per ogni ramo dell'hook. [dedotto]

### 5.2 Livello 2: l'albero viene rifiutato

| Causa | Motivo (dopo `refused: `) |
| :- | :- |
| prop sconosciuta | `Text prop "bogus" is not allowed` (idem `Box prop "x" is not allowed`) |
| prop Box nell'elenco rifiutato (sezione 3.4) | `Box prop "<nome>" is not allowed` |
| `Box`, `Button` o nodo engine dentro un `Text` | `Box inside an inline element`, `Button inside an inline element`, `engine node inside an inline element` |
| albero più profondo di 32 livelli | `deeper than 32` (provato con 200 Box annidati) |
| `Text wrap: 'nope'` | `Text prop "wrap" must be one of wrap, end, middle, truncate-end, truncate, truncate-middle, truncate-start` |
| ESC (`\u001b`) o BEL (`\u0007`) in un figlio di testo | `a text child holds a control character (an escape sequence)` |
| `hover` su Text/Button fuori da un Box con chiave | `Text hover has no Box with a key around it; the nearest keyed Box is what the pointer hovers, or a scope names its group` (e `Button "b" hover has no Box ...`) |
| `hover: { width: 3 }` | `Box hover prop "width" is not allowed` |
| `Select` con un valore opzione duplicato | `Select "s" option "a" is listed twice; values are unique` |
| `Button action: 'nope:nope'` | `Button "b" action "nope:nope" is not one of the engine's keybinding actions (app:cycleDiffBase, app:diffFileListDown)` |
| `Code wrap: 'truncate'` | `Code wrap is "wrap" or "truncate-end"` |
| `Code language` di 10001 caratteri | `Code language longer than 10000 characters` |
| `Raster` con celle a zero | `Raster "r" cell 0 holds U+0000, which is not one printable width-1 code point (a control, combining or wide character)` |
| `Raster columns: 513` | `Raster "r" columns must be a whole number from 1 to 512` |
| due `Raster` con la stessa chiave | `Raster "r" is drawn twice; each takes its own key` |
| `Image columns: 300` | `Image columns must be a whole number from 1 to 255` |
| albero valido che lancia mentre il terminale lo disegna (non è un rifiuto: costa solo quel sito) | `<plugin>: ui.render (<Component>) threw while drawn: <reason>; the engine drew its own` |

Tutte [verificato 2.1.296]. Avvertenza sulle prove: poiché i rifiuti sono registrati "una volta per caricamento e componente", un montaggio che prova molti casi riporta solo il motivo del primo; i motivi per desktop, vscode e mobile nelle prime prove erano stale o attribuiti male. L'esito (rifiutato/disegnato) per caso è coerente tra superfici; il testo del motivo è affidabile sul terminale in prove a caso singolo.

Anche i nomi hanno un tetto: 10000 caratteri per `language`/`path` di un `Code`, `key`/`module` di un `Client`, `key` di un `Image`/`Raster`/`Markdown`, `value` di un `Select` o di una sua opzione; 2048 per l'`href` di un `Link`; 131072 per il `source` di un `Svg`. Attorno al dialogo di approvazione un albero è vincolato alle sue righe. [verificato 2.1.296]

### 5.3 Livello 3: forme ridotte

| Causa | Esito e riga di log |
| :- | :- |
| `Box borderStyle: 'wavy'` (non è uno stile) | Box disegnato senza bordo: `Box borderStyle "wavy" is not a border style (the styles are single, double, round, bold, singleDouble, doubleSingle, classic, arrow, dashed, quote); the Box is drawn with no border` |
| `Code format: 'diff'` con sorgente non diff | codice semplice: `Code 1 is drawn as plain code, its source not a unified diff: no @@ hunk header found` (il nodo disegnato non porta `format`) |
| `Link href: 'javascript:alert(1)'` su superficie remota | testo semplice: `Link 1 is drawn as plain text, no link made of it: its href is not https: (or http://localhost), and the desktop surface is sent no other link` |
| Testo oltre 100000 caratteri | disegna i primi 100000 e una nota: `150000 characters of text are drawn up to the first 100000` (nodo disegnato di 100067) |
| Props riscritte oltre il limite | `<plugin>: ui.render (<Component>): props.<name> rewritten with more than 100000 characters of keys and short strings, or nested past 32 deep; the engine's own is drawn` |

[verificato 2.1.296]. Nessun albero è rifiutato per la lunghezza di un testo: disegna "the first 100,000 characters of its texts in the order written (children, `Code` sources, `Markdown` texts, labels, alts)" e termina il testo tagliato con parole che dicono quanto manca. Un `Code` tagliato si disegna come codice semplice. Cose portate intere o per niente cedono al limite: un `Link` e un `Client` non disegnano nulla (il Client si smonta, lo stato è perso), un `Box` perde la `key`, le `pressableLinks` di un `Markdown` diventano nessuna, un `Button`/`Select` la cui label o qualsiasi opzione non verrebbe disegnata intera cede il posto alle parole che dicono quanto manca. I valori di `Input` hanno un proprio spazio, grande uguale.

### 5.4 Accettato senza lamentele

Sul terminale e sul desktop: Box `marginX`, `paddingY`, `rowGap`, `gap`, `minWidth`, `minHeight`, `flexShrink`, `flexWrap`, `alignSelf`, `overflow: 'hidden'`, `position: 'absolute'` (anche senza offset sul padre), `display: 'none'`, `height: '50%'`, `backgroundColor: 'red'`, `borderColor: 'blue'`; Text `color: 'rgb(1,2,3)'`, `backgroundColor: 'success'`, `wrap: 'end' | 'middle'`; tab, a-capo e CR nel testo; una surrogata isolata (disegnata come U+FFFD); `Button label: ''`; `Select value` non tra le opzioni; due Button con la stessa `key` o lo stesso hotkey (disegnati; per gli hotkey "the later wins"); due Box con la stessa `key`; `key: 5` su un Box (diventa `"5"`); un Box con chiave che ha un figlio nascosto rivelato in hover. [verificato 2.1.296] Scartate in silenzio, senza rifiuto né log: Box `color`, Text `padding`.

---

## 6. Pane

### 6.1 Che cos'è e come si usa

Un pane è una regione incorniciata che la superficie colloca e che il plugin disegna agganciando `ui.render` per `{ component: 'Pane', requestId: id }`. Niente viene disegnato finché quell'hook non restituisce un albero. Il pane è "placed by the surface (docked in fullscreen, else above the prompt) and keyed by the person (ctrl+x tab, Esc), who closes it from the engine's mark or ctrl+x x". Se ne mostra uno alla volta, gli altri diventano schede. [verificato 2.1.296]

```ts
open:  (pane: PaneOpenArgs) => Promise<UiOpenResult>
close: (pane: PaneCloseArgs) => Promise<void>           // PaneCloseArgs = { id }
panes: () => Promise<readonly UiPane[]>                 // UiPane = { id, title, isShown, isFocused, isPlaced }
```

`PaneOpenArgs`: [verificato 2.1.296]

| Campo | Significato e regole |
| :- | :- |
| `id` | 1-64 caratteri tra lettere, cifre, `_`, `-`. Un pane per id: riaprire un id aperto "delivers the new title, never a second instance". Fissato agli hook (`next(e)` lo passa; `title` e `focus` si riscrivono). |
| `title?` | Etichetta della scheda quando più di un pane è aperto (con uno solo non si disegna titolo) e `title` che il suo hook vede; default l'id. Un carattere di controllo è rifiutato; una surrogata spaiata si disegna U+FFFD; si tengono al massimo 4096 caratteri. |
| `focus?: true` | "A request, not a grant": la superficie dà il focus (e porta in primo piano) solo mentre il prompt ha i tasti su un composer vuoto; un elemento della banda o un pane che la persona tiene, testo nel composer, un dialogo o un sondaggio la rifiutano (il pane si apre senza tastiera). |
| `closeOnEscape?: true` | Finché il pane tiene la tastiera, Esc lo chiude come la chiusura della persona (`ui.close`, origine `person`; un hook può rifiutare). Vale anche per Esc su un prompt inattivo e vuoto quando il prompt ha di nuovo i tasti. Se omesso, Esc restituisce solo i tasti. Ogni apertura lo reimposta. `false` è rifiutato. |
| `holdToasts?: true` | Finché questo pane è quello mostrato, i toast transitori di ogni altro plugin e dell'engine sono trattenuti (pila non disegnata, timer in attesa). Per un dialogo a cui la persona risponde e che lascia, "not a pane that stays". Ogni apertura lo reimposta; un hook `ui.open` può toglierlo. |
| `rows?` | Righe di corpo volute mentre il pane è inline sopra il prompt (default un terzo); è una richiesta; una dimensione trascinata o impostata dalla persona vince; il dock la ignora. Intero positivo. |
| `columns?` | Colonne di corpo volute mentre il pane è agganciato accanto a una trascrizione a schermo intero (default la quota); è una richiesta; vince la larghezza della persona; il blocco inline la ignora. |

`UiOpenResult` è `{ isPlaced: true }` ("open and drawn, or retitled in place"; il primo `ui.render` per `{ component: 'Pane', requestId: id }` segue) oppure `{ isPlaced: false, reason: string }` ("open but waits undrawn": aperto non richiesto su un terminale stretto, o in una sessione le cui superfici collegate non collocano pane). `reason` nomina la soglia sotto cui è caduto e la larghezza di adesso, o le superfici che non collocano nulla (es. un desktop vecchio). Il pane "is seated when one that places panes attaches". Non sono stati catturati esempi di `reason`. [verificato 2.1.296]

Eventi: `ui.open` (`PaneOpenArgs`; un hook sopra può rititolare o rifiutare con `{ deny }`, mai rinominare), `ui.close` (`PaneCloseInput`), `ui.panes`. Ogni chiusura alza `ui.close` con `e.origin.kind`: `plugin` (questa chiamata), `person` (il segno di chiusura o il tasto dell'engine), `unload` (plugin scaricato o disegno che ha lanciato: sparito prima che gli hook lo sappiano). Un hook che risponde senza `next` tiene il pane aperto per `plugin` e `person`, mai per `unload`. `$.ui.close` rifiuta (reject) su `{ deny }` di un hook. Un id non aperto viene ignorato. `$.ui.panes()` elenca solo i pane di questo plugin, in ordine di apertura, i collocati per primi; è "the engine's record, not the module's": un modulo ricaricato mentre il suo pane è rimasto su lo ritrova lì. [verificato 2.1.296]

### 6.2 Dove e quando viene collocato

| Condizione | Esito |
| :- | :- |
| Apertura "richiesta" (hook di un comando digitato, di un prompt inviato, o di un Button/Input/Select usato dalla persona) | collocato a qualunque larghezza |
| Apertura "non richiesta" (timer, `session.start`, prompt in coda, `focus`) | collocato solo da 144 colonne; 110 per un id che la persona ha già aperto da questo plugin, in questa sessione o in una precedente, e non ha chiuso a mano da allora |
| Sotto la soglia | `{ isPlaced: false }`: il pane aspetta non disegnato finché la persona lo apre o il terminale si allarga |
| Posizione | agganciato (`dock`) accanto a una trascrizione a schermo intero da 110 colonne, altrimenti inline sopra il prompt |
| Esecuzione `-p` | "a `-p` run places all" |
| Superfici remote | una superficie "that reports `isFullscreen` places panes"; l'app mobile riporta `false` |

[verificato 2.1.296] per il d.ts; 144/110 e `isPlaced`/`reason` coincidono con la documentazione web. Geometria reale di desktop, vscode e mobile non verificata.

Regole di decisione:

- Un pane che deve comparire anche su terminali stretti si apre da un comando o da un Button (apertura "richiesta"). Uno aperto da `session.start` o da un timer deve gestire `isPlaced: false` (toast, oppure attendere la persona). [dedotto]
- `focus` è una cortesia: il codice che dipende dal fatto che il pane abbia la tastiera (un `Input` con `autoFocus`) deve funzionare anche quando la persona gli dà il focus dopo con ctrl+x tab o un clic. [dedotto]
- Il test documentato per "un pane aperto non richiesto sarebbe una sidebar e non un takeover" è `if (e.viewport?.isFullscreen === true) void $.ui.open({ id })`. [verificato 2.1.296]
- Un comando che apre un pane mentre Claude lavora richiede `immediate: true` alla registrazione; `$.ui.toast('...')` segnala che qualcosa è disponibile senza aprire un pane. [doc ufficiale]
- I dati disegnati da un pane stanno in `$.state`, non in variabili di modulo: un hot reload perde le variabili, il record del pane sopravvive (dettagli in `06_stato_store_contratti_noun.md`). [verificato 2.1.296]
- Un pane aperto con `focus`, `closeOnEscape` e `holdToasts` "behaves as a dialog: it takes the keys, Tab and the arrows walk its buttons, Esc closes it, and every toast waits behind it". [verificato 2.1.296]

### 6.3 Props del Pane e dimensioni

| Prop | Significato |
| :- | :- |
| `title` | Etichetta della scheda quando più pane sono aperti; un clic sulla scheda, o Tab sulla scheda e Invio, mostra quel pane. Sola lettura. |
| `isFocused` | "the person has given the pane the keyboard: Tab walks its elements, a Button's `hotkey` presses it, the arrows scroll". |
| `bodyColumns` | Celle di larghezza del corpo, dentro la cornice, nessuna sotto un segno dell'engine: il segno di chiusura sta su una riga della cornice. Dimensionare l'albero su questo, non su `viewport.columns`: il pane può essere agganciato. |
| `placement` | `'dock'` (accanto alla trascrizione; il terminale a schermo intero da 110 colonne) o `'inline'` (sopra il prompt). Sola lettura: una riscrittura che lo cambia o lo toglie è rifiutata. |
| `scroll` | `{ offset, bodyRows }`. `bodyRows` è lo spazio in righe, mai le righe mostrate: il massimo che la cornice può prendere meno quello dell'engine (i due bordi inline, la riga delle schede quando c'è, la riga del segno di chiusura nel dock). Inline la cornice si adatta all'albero. |
| `view` | `{ agentId? }`: il pane resta aperto durante un cambio di vista, un'istanza ridisegnata per la vista. |

Un albero più alto del corpo scorre per intero (rotella, frecce con il focus). [verificato 2.1.296]

```ts
// Apertura richiesta da un comando, con gestione del posizionamento.
on('command.run', { command: 'metrics' }, async $ => {
  const { isPlaced } = await $.ui.open({ id: 'metrics', title: 'Metrics' })
  return { text: isPlaced ? 'Metrics pane opened.' : 'Metrics pane waits for a wider terminal.' }
})
// Elenco dei pane di questo plugin (solo i propri), per es. per decidere se avvisare.
const mine = (await $.ui.panes()).find(p => p.id === 'metrics')
if (mine !== undefined && !mine.isPlaced) $.ui.toast('Open /metrics in a wider terminal.')
```
[verificato 2.1.296: firme e tipi; il frammento `panes()` è un uso diretto dei tipi, non eseguito]

---

## 7. La banda AbovePrompt

### 7.1 Che cos'è

La banda è una striscia condivisa direttamente sopra l'input del prompt, dove disegnano i sondaggi. Di suo l'engine disegna un `[-]` accanto all'albero e una riga `n more` sotto. Un hook disegna un albero o passa; esiste una sola istanza. La persona la comprime (ctrl+x ctrl+a, oppure `[-]`) o le dà il focus (clic, ctrl+x tab): un `Input` digita, un `Button` arma gli hotkey, un albero più alto scorre. È sollevata solo su terminale e desktop. [verificato 2.1.296]

| Prop | Significato |
| :- | :- |
| `hasSurvey` | Un sondaggio tiene la banda: "a hook yields to it". |
| `isWorking` | Un turno del modello è in corso. |
| `maxRows` | A schermo intero, lo spazio che lo slot in basso ha lasciato sopra il prompt (lo slot è limitato a metà delle righe del terminale, prompt incluso); altrimenti l'altezza del terminale. Un albero di al massimo `maxRows` righe si mostra intero; uno più alto scorre in una finestra di `scroll.bodyRows`. "A bare digit arms only the hotkeys of the Buttons wholly inside that window." |
| `bodyColumns` | Le celle in cui si dispone l'albero, nessuna sotto un segno dell'engine: la larghezza della sua colonna meno le cinque dell'engine all'estremità destra. La colonna è quella del terminale o della trascrizione accanto a un Pane agganciato. Un albero più largo va a capo o si tronca come dicono le sue props Text: "size a table to it rather than to `viewport.columns`". |
| `scroll` | `{ offset, bodyRows }`; `bodyRows` è `maxRows` meno la riga `n more`; di proprietà dell'engine, mosso da rotella e tasti della persona con il focus. |
| `view` | `{ agentId? }`: la stessa banda sotto entrambe le viste; un cambio riesegue l'hook. |

### 7.2 Regole per scrivere un hook di banda

1. Avvolgere, non sostituire: `const below = await next(e)` e poi `<Box flexDirection="column">{below}...</Box>`. Un hook che sostituisce senza chiamare `next` azzera tutti i mod dopo di lui e i sondaggi. [verificato 2.1.296]
2. Cedere ai sondaggi: `if (e.props.hasSurvey) return below` (o `next(e)`). [verificato 2.1.296]
3. Dimensionare su `bodyColumns` (`width={e.props.bodyColumns}`, `wrap="truncate-end"`), mai su `viewport.columns`. [verificato 2.1.296]
4. Tenersi entro `maxRows`: ciò che sta oltre scorre e i suoi Button fuori finestra non armano il tasto cifra. [dedotto]
5. Hotkey: una cifra `hotkey` su un Button della banda scatta anche quando la persona digita quella cifra da sola in un prompt vuoto e si ferma (comportamento da sondaggio). Per azioni non distruttive e non ambigue usare una lettera (`h`); evitare le cifre. Un autore comunitario ha avuto il bug "binding digit `1` to an action meant any prompt starting with '1' could trigger it". [verificato 2.1.296] per il comportamento, [dedotto] per il consiglio, vedi `12_repository_e_mod_di_riferimento.md`
6. Stato "nascondi": se la banda ha un Button "Hide", tenere il flag in `$.state` e ripristinarlo con un criterio (nuova sessione, nuovo evento); un autore comunitario ha riportato che un singolo dismissal nascondeva per sempre una banda di avviso. [dedotto]
7. Nessun I/O e nessuna scrittura di stato nel render: il pannello di ctx-handoff è una banda che legge solo `$.state`. [doc ufficiale] / esempio comunitario
8. Una banda che disegna nulla "stays empty and the line ends `nothing was drawn`" se l'albero è rifiutato. [verificato 2.1.296]

Esempio A (sezione 13.2) è il modello verificato: avvolge `await next(e)`, aggiunge una riga fioca con un Button `Hide` (`hotkey="h"`), cede a `hasSurvey`. Il file `examples/band.tsx` distribuito nella skill invece restituisce `next(e)` quando è silenzioso e sostituisce altrimenti.

Ctrl+x ctrl+a (compressione): che cosa vede `ui.render` mentre la banda è compressa non è dichiarato e non è osservabile in `claude plugin test`. Geometria della banda sul desktop (`maxRows`, `bodyColumns` di una superficie remota): quella che il client riporta, non testabile qui.

---

## 8. Input e interazione

### 8.1 Il principio

L'input arriva a un mod solo tramite controlli che esso stesso ha disegnato: `Button` (`ui.press`), `Input` (`ui.input`), `Select` (`ui.select`), i link di un `Markdown` (`ui.press` con `e.link`) e i listener di pointer e tasti di un `Client` (`ui.message`). I tasti raggiungono un controllo solo mentre il suo sito (la banda o un pane con il focus) ha la tastiera. Un plugin non può leggere tasti grezzi né legare Tab o le frecce. Gli handler (`onPress`, `onInput`, `onSubmit`, `onSelect`, `onLinkPress`) restano nell'ambiente del plugin; l'albero contiene solo `press: { plugin, handle }`, e "the host holds the handle for the lifetime of the drawing". [verificato 2.1.296]

### 8.2 Eventi

Ogni evento è indirizzato da `plugin` + `element` (la `key` del controllo).

| Evento | Quando scatta | `e` | Che cosa fa `next(e)` / che cosa può fare un hook |
| :- | :- | :- | :- |
| `ui.press` | Si preme un `Button` (o un link risposto di un `Markdown`) su una superficie | `{ plugin, element, component, requestId, surface, link? }` | Esegue gli hook sotto, poi l'`onPress` dell'elemento, risolvendo `{ element }`. `return next(e)` lo lascia passare; `{ element }` lo prende; `link.href` può essere riscritto. |
| `ui.input` | Un `Input` cambia o viene inviato | `{ plugin, element, component, requestId, surface, kind: 'change' \| 'submit', value }` | Poi `onInput` (change) o `onSubmit` (submit) con `e.value` come la catena l'ha lasciato, risolvendo `{ element, value }`. `next({ ...e, value })` riscrive la digitazione. |
| `ui.select` | Si sceglie un'opzione di un `Select` | `{ plugin, element, component, requestId, surface, value }` | Poi `onSelect`, risolvendo `{ element, value }`. |
| `ui.focus` | Sta per muoversi l'anello di focus di un sito (Tab, frecce, clic; un elemento `autoFocus` che lo prende; `$.ui.focus`) | `{ component: 'Pane' \| 'AbovePrompt', requestId, plugin?, element?, origin: { kind: 'person' } \| { kind: 'plugin', name } }` | `next(e)` lo fa atterrare; `next({ ...e, element })` su un altro elemento di `e.plugin`; senza `next` lo trattiene; risultato `{ deny? }`; `element` è assente sulle soste proprie dell'engine (il segno di chiusura di un pane, la scheda di un altro). |
| `ui.scroll` | Prima che si muova la finestra di un sito (rotella o tasti di scroll su un corpo di Pane o sulla banda, anche ai bordi; `$.ui.scroll`) | `{ component, requestId, offset, by, bodyRows, contentRows, origin, pointer?: { column, row } }` | `next(e)` muove a `e.offset`; `next({ ...e, offset })` altrove; senza `next` (`{}` o `{ deny }`) non lo muove. Un hook che disegna righe proprie le sposta di `e.by` e invalida. |
| `ui.message` | Un `Client` di questo plugin posta (`surface.post(data)`) | `{ surface, component, requestId, element, module, data }` | Il core risponde `{}`; `next({ ...e, data })` riscrive; `{ props }` consegna all'istanza che posta le sue prossime props senza redraw; uno per istanza per frame. `e.data` è input non fidato dal modulo client. |
| `ui.fault` | Un `Client` è fallito (`phase`: `load` \| `render` \| `run`) | `{ surface, component, requestId, element, module, phase, reason }` | Solo osservazione; poi l'engine ridisegna quel sito: come ripiego si lascia fuori il `Client`. |

[verificato 2.1.296] per le firme del d.ts. `ui.focus` e `ui.scroll` non sono stati catturati in una sessione viva (il test kit non li alza).

### 8.3 Tastiera

- "Buttons, text fields and selects keep their handlers in the plugin and raise `ui.press`, `ui.input` and `ui.select`; keys reach one only while it has focus, Esc returns to the prompt." [verificato 2.1.296]
- Chi ha la tastiera: la banda dopo ctrl+x tab o un clic; un pane che la persona ha messo a fuoco (ctrl+x tab, clic) o aperto con `focus: true` (concesso solo su un composer vuoto). [verificato 2.1.296]

| Tasto, mentre il sito ha il focus | Effetto |
| :- | :- |
| Tab | controllo successivo |
| Su / Giù | tra i controlli finché il disegno sta nello spazio, altrimenti scorre |
| Invio | preme / invia / sceglie |
| `hotkey` di un Button | lo preme; "while an `Input` has the focus, every printable key goes to the field" |
| Esc | torna al prompt (e chiude con `closeOnEscape`) |

"A mod can't bind Tab or the arrow keys to anything else, so a game steers with `w`, `a`, `s`, and `d`." Non si possono riassegnare: Tab, frecce, Esc. [doc ufficiale] / [verificato 2.1.296]

- `hotkey`: una cifra o una lettera minuscola; una cifra nuda in un composer vuoto risponde a un Button della banda (sondaggi); mai dal composer altrimenti; in caso di conflitto vince l'ultimo. [verificato 2.1.296]
- `action`: nome di azione di keybinding dell'engine (validi osservati: `app:cycleDiffBase`, `app:diffFileListDown`); non è dichiarato se esistano altre azioni non ammesse per i Button. [verificato 2.1.296]
- `autoFocus` (solo `true`): il primo controllo disegnato del sito parte con l'anello; un anello spostato dalla persona resta. [verificato 2.1.296]
- `variant`, `role`, `plain`, `dimColor`: aspetto, vedi sezione 3.6.
- App-like (gioco, selettore): vive in un pane aperto con `focus: true` + `closeOnEscape: true`, con lettere/cifre come hotkey; tutto ciò che deve funzionare col mouse deve essere anche un Button. [dedotto]

### 8.4 Focus e scroll programmatici, mouse, hover

```ts
focus:  (args: { requestId: string; key: string }) => Promise<{ deny?: string }>
scroll: (args: { to: { requestId: string } | { key: string } | 'start' | 'end'; in?: string; block?: 'start' | 'center' | 'end' | 'nearest' }) => Promise<{ deny?: string }>
copy:      (args: { text: string; surface?: RenderSurface }) => Promise<{ isCopied: true } | { isCopied: false; reason: string }>
selection: () => Promise<{ text: string; requestId?: string } | undefined>
```
(Firme riassunte dal d.ts. `selection` restituisce l'ultimo testo selezionato col mouse, `undefined` con niente selezionato o dove non se ne vede nessuna: fullscreen spento, `-p`, superficie che non risponde. `copy` sul terminale scrive come `/copy`; "a remote surface has no path yet"; senza `surface` si usa la prima della sessione.)

- `$.ui.focus({ requestId, key })` muove l'anello "as the DOM's `element.focus()`, while it holds the keys"; `{ deny }` se il sito non tiene la tastiera o la tiene su un elemento di un altro plugin; un elemento non ancora disegnato è atteso, con un limite. Es. `await $.ui.open({ id: "files", focus: true }); await $.ui.focus({ requestId: "files", key: "row:0" })`. [verificato 2.1.296]
- `$.ui.scroll({ to, in?, block? })` "scrolls something into view as the DOM's `scrollIntoView` would". `to` = `{ requestId }` (un'istanza di render, es. un messaggio), `{ key }` (un elemento di questo plugin) o `'start'` / `'end'` (il sito nominato da `in`, obbligatorio per questi; `end` segue un albero che cresce). `block` default `nearest`. Un sito del plugin (pane, banda) si muove sotto l'evento `ui.scroll`; una riga di trascrizione si muove solo mentre la chiamata risponde a un input della persona. [verificato 2.1.296]
- Mouse: un clic dà il focus alla banda o a un pane; un clic su un Button lo preme; la rotella scorre il corpo di un pane o la banda (`ui.scroll`, `by` = `-1`/`1` per tacca a riposo); tasti: freccia = una riga finché l'engine ha righe da scorrere, tasto pagina = `bodyRows`, Home/End = `contentRows`. [verificato 2.1.296]
- Hover: un `Box` con `key` (o uno `scope`) si restilizza con `hover` senza eseguire alcun hook; `display: "none"` + `hover: { display: "flex" }` + `position: "absolute"` + offset in celle dà "a card that appears over the rows above a hovered glyph". Hover su Text/Button è rifiutato fuori da un Box con chiave, salvo `scope`. Hover su desktop e mobile non osservato. [verificato 2.1.296]
- `e.surface` in una pressione "names the surface the press came from, which a copy passes on": `onPress: press => $.ui.copy({ text: url, surface: press.surface })`. [verificato 2.1.296]
- Markdown con `key` + `onLinkPress`: vedi sezione 3.9.

### 8.5 Eventi del Client

- Tasti: un `Client` riceve i tasti solo dopo che un clic gli ha dato il focus (`surface.onKey`, un solo listener; Esc non arriva mai). Evento `{ key, ctrl?, shift?, meta? }` con `key` un nome (`up`, `down`, `return`, `tab`, `backspace`, ...) oppure il carattere. [verificato 2.1.296]
- Puntatore: `surface.onPointer` riceve `down | move | up | enter | leave` in celle della regione (negative o oltre `columns`/`rows` mentre un pulsante è premuto), con `button`, `shift`/`alt`/`ctrl` e, sui terminali che riportano pixel (kitty, Ghostty, iTerm2, WezTerm, foot; non tmux), una posizione sub-cella `fine`. [verificato 2.1.296]
- `surface.post(data)` raggiunge gli hook come `ui.message` (sezione 8.2); `ui.fault` riporta i guasti. Esempio completo in 3.10.

### 8.6 Form e testo

- `Input`: "a change and Enter raise `ui.input`"; `value` è il testo al momento del disegno e la digitazione lo sostituisce finché l'hook non ne disegna un altro, quindi `value=""` a ogni disegno svuota il campo dopo l'invio (il pannello note ufficiale ci fa affidamento); `label` è seguita da `: ` sul terminale; inviare non avvia un turno salvo `$.prompt.submit`. [verificato 2.1.296]
- Una lista di righe è `list.map` sui dati con un Button con chiave per riga (`key={\`del:${i}\`}`); il testo che cambia non deve essere la chiave. [doc ufficiale]
- `Select`: frecce muovono, Invio sceglie; opzioni uniche; il valore mostrato segue la scelta finché l'hook non ne disegna un altro. [verificato 2.1.296]
- Il mobile non ha `Input`/`Select`: disegnare l'informazione come testo e un Button. [verificato 2.1.296]
- Il test kit pilota tutto per chiave: `ui.press({ key })`, `ui.input({ key, text, kind? })` (`submit` default; `change` lascia nel campo), `ui.select({ key, value })`, `ui.key`, `ui.pointer`, `ui.post`, `ui.find/findAll`, `ui.drawn`, `ui.redraw`, `ui.advance`, `ui.resize`, `ui.unmount`. [verificato 2.1.296]
- Per osservare o prendere una pressione di un altro plugin: `ui.press` con `{ plugin, element }`; "the mods API has no method that presses another mod's button". [doc ufficiale]

---

## 9. Timer, frequenze e limiti

### 9.1 Non c'è un loop di render

Un disegno è un'istantanea memorizzata, ridisegnata quando cambiano props, larghezza, uno stato letto, o con un `$.ui.invalidate('ui.render')` esplicito. L'animazione è quindi un timer che scrive stato o invalida, limitato dalle frequenze sotto. [verificato 2.1.296]

```ts
// Timer
every: (ms: number, fn: () => void) => Timer   // ms >= 1; Timer ha cancel()
after: (ms: number, fn: () => void) => Timer   // una volta
sleep: (ms: number, options?: SleepOptions) => Promise<void>   // attende; CONTA contro il budget dell'hook
```

- `$.clock.every`: "one `clock.every` dispatch per period: `fn` runs when it resolves and the next period is asked; a refused period ends the interval". Un hot reload "cancels its pending waits with the old environment". [verificato 2.1.296]
- Dove avviarli: da un hook `session.start` ("fires once when the session is ready and is awaited before the first prompt"); i timer girano finché non si cancellano o il modulo si ricarica. Dopo la perdita del worker hooks, l'hook gira di nuovo in una copia nuova con i timer spariti. [verificato 2.1.296]
- Ricetta ufficiale: `on('session.start', async ($, e, next) => { $.clock.every(1000, () => $.ui.invalidate('ui.render')); return next(e) })`; il timer si ferma al reload del modulo e la copia nuova ne avvia uno proprio. [doc ufficiale]
- Alternativa guidata dallo stato (Esempio D): il timer chiama `update($, samples, ...)`; poiché l'hook del pane ha letto l'atom, ogni tick ridisegna il pane alla frequenza di redraw senza `invalidate`. [verificato 2.1.296]

### 9.2 Frequenze

| Meccanismo | Frequenza |
| :- | :- |
| `$.ui.invalidate` e scritture di `$.state` lette dal render | al massimo 10 al secondo; 30 nel terminale per il pane mostrato, la banda espansa e il prompt hint; le chiamate più ravvicinate si fondono ("An animation can't run faster than the limit") |
| `$.ui.blit` su `Raster`/`Image` | fino a 120 al secondo accettati, circa 60 mostrati; i blit tra frame si fondono; un resize è un redraw, non un blit |
| `Client` | la clock di frame della superficie (`surface.every(ms, fn)`); `setState` si fonde in un redraw per frame; un `post` per frame |
| Hook (tempo proprio) | 10 s per dispatch; `.catch` 1 s; `lingerMs` 5 s dopo un abort; `next.signal` aborta quando il dispatch è abbandonato |

La documentazione web dice "30 for the visible pane and the band"; la build precisa "in the terminal for its shown pane, expanded band and prompt hint". Le frequenze reali non sono state misurate. [verificato 2.1.296]

Conseguenza: una animazione a `Box` fa al massimo 30 fps sul pane mostrato e 10 fps altrove; ciò che deve andare più veloce deve essere un `Raster`/`Image` + `$.ui.blit` (o un `Client`), altrimenti si fonde in silenzio. [dedotto]

`$.ui.blit(args)`: ridipinge un `Raster` montato (nuove `cells`, con eventualmente `columns`/`rows` uguali alla dimensione montata) o scambia un `Image` con `key` (`source`) senza un redraw. Risolve `{}` o `{ deny }` (non montato, non di questo plugin, altra dimensione, celle che non decodificano, sorgente errata, o un Image che disegna il suo alt). `$.clock.every(33, () => $.ui.blit({ requestId, key, cells: frame() }))`. [verificato 2.1.296]

### 9.3 Limiti di dimensione e prestazioni

| Limite | Valore |
| :- | :- |
| Testo per disegno | 100000 caratteri in tutto, nell'ordine scritto (figli, sorgenti di `Code`, testi di `Markdown`, label, alt); il resto viene tagliato con una nota |
| Profondità dell'albero | 32 livelli |
| Nomi (language, path, key, module, value di Select) | 10000 caratteri |
| `Link.href` | 2048 |
| `Svg.source` | 131072 |
| `Raster` | 1-512 colonne x 1-256 righe |
| `Image` | 1-255 x 1-255 celle, al massimo 2 MiB decodificati per PNG/RGBA |
| `Client` | props 100000 caratteri; 20000 nodi |
| Testi di `$.ui.log`, `toast`, `status` | primi 2000 caratteri sul terminale, 10000 su una superficie remota (`$.ui.notice` 2000) |
| Toast | default 4000 ms (`timeoutMs`); in attesa durante un pane `holdToasts`; al massimo 50 in attesa |

Una griglia di celle colorate è un solo `Raster`, "never a `Box` per cell". Le prestazioni di alberi molto grandi (migliaia di nodi) non sono state misurate; gli unici limiti documentati sono quelli del Client e quelli di testo e profondità. Un timer che scrive `$.state` a ogni tick senza che nessuno abbia il pane aperto costa comunque le scritture (non i disegni): conviene cancellare il `Timer` alla chiusura o controllare `$.ui.panes()`. [dedotto]

### 9.4 Test deterministico del tempo

Il test kit sposta il tempo: `mock.clock(on)` restituisce `{ now, advance(ms), set(ms), settle(), sleep(ms) }`. Un timer avviato in `session.start` richiede `on('session.start', () => ({ cwd: '/' }))`, uno stub per ogni chiamata `$` dell'hook (es. `on('command.register', () => ({ value: undefined }))`) e `await $.session.start({ cwd, surface, isInteractive })`. Verificato nell'Esempio D (`clock.advance(1500)` -> 3 campioni). Per i dettagli del test kit vedi `07_test_validazione_debug.md`. [verificato 2.1.296]

---

## 10. Layout e sorprese di stile

### 10.1 Regole e trappole

Le unità sono celle del carattere monospace della superficie. `viewport.columns` è la larghezza di ciò su cui la superficie disegna, `viewport.rows` l'intera superficie (non lo spazio per il componente, non un motivo per ridisegnare); "a tree wider than this wraps or truncates, as its Text props say". [verificato 2.1.296]

| Sorpresa | Comportamento | Correzione |
| :- | :- | :- |
| `Box color` | Scartata in silenzio, nessun log | usare `Text color` |
| `Text padding` | Scartata in silenzio, nessun log | avvolgere il Text in un `Box padding...` |
| `borderStyle` sbagliato | Il Box è disegnato SENZA bordo; solo una riga di log | usare uno dei dieci stili della sezione 3.4 |
| `maxWidth`, `maxHeight`, `flexBasis`, `overflowX`, `textAlign`, `opacity`, `zIndex`, `id`, `className`, `style`, `aria-label` su un Box | Rifiuto dell'albero | `width`/`minWidth`/`height`/`minHeight`, `Text wrap` per troncare, `alignItems`/`justifyContent` per allineare |
| Larghezza di banda e pane | `viewport.columns` non è lo spazio dell'albero | usare `e.props.bodyColumns`; il consiglio web "tieni la prima riga più corta di due celle" è superato: nella build `bodyColumns` esclude già i segni dell'engine |
| Percentuali | `width: '50%'`, `height: '50%'` passano | ok |
| `position: 'absolute'` | Esce dal flusso, dipinge sopra i fratelli, ritagliato dalla regione del sito; accettato anche senza offset sul padre | validato solo strutturalmente; il paint è affare della superficie |
| `display: 'none'` + `hover.display: 'flex'` | Rivelazione in hover, solo su Box con `key` | validata solo strutturalmente |
| Barra con `Box backgroundColor` | Va bene per una manciata di barre | per una griglia densa usare `Raster` |
| Larghezza dei caratteri | Un `Raster` accetta solo un carattere stampabile BMP di larghezza 1 (no controlli, combinanti o larghi) | niente emoji o CJK dentro un Raster; la larghezza dei glifi non è stata osservata |
| Altezza del pane inline | La cornice si adatta all'albero fino a ciò che il layout risparmia; `rows` chiede un numero (default un terzo) | `rows` come richiesta, non garanzia |
| A-capo e caratteri speciali | `\n`, `\t`, `\r` passano; ESC e BEL sono rifiutati | rimuovere le sequenze di escape dal testo che si incorpora |
| Numeri come figli | Disegnati come stringhe | ok |
| Mobile | Nessun `Input`/`Select`; `isFullscreen` è `false` | ramo `e.surface === 'mobile'` |
| Terminale stretto | Un pane non richiesto non compare sotto 144/110 colonne | aprirlo da un comando o gestire `isPlaced: false` |

[verificato 2.1.296]. Prop Text overflow: il vocabolario di `Text.wrap`; `Code.wrap` accetta solo `'wrap' | 'truncate-end'`.

### 10.2 Note per Windows

L'utente lavora su Windows. Il rendering su Windows Terminal, conhost o ConPTY NON è stato provato (nessuna superficie interattiva). Quanto segue è limitato a regole di file e a deduzioni. [dedotto]

- File del plugin: JSON in UTF-8 senza BOM; percorsi con barre dritte (`./register.tsx` in `hooks.json`, `module="./meter.tsx"` nel `Client`); i fine riga CRLF sono accettati (da `07_practices_testing_security_windows.md`). Il percorso `module` di un `Client` è un letterale: scriverlo con `/` anche su Windows.
- `Image` e `Raster`: i pixel passano dal protocollo grafico Kitty dove il terminale lo ha (kitty, Ghostty); altrove si disegna `alt`. Non si sa se Windows Terminal lo supporti: prevedere sempre un `alt` utile e un ramo di ripiego. `Image` con sorgente `{ shm }` usa memoria condivisa POSIX: probabilmente non disponibile su Windows (preferire `{ png }` o `{ rgba }`). I glifi a blocchi e braille di un sparkline con `Raster` (celle di larghezza 1) non sono stati verificati su conhost.
- `$.ui.notify`: i canali ammessi (`iterm2`, `iterm2_with_bell`, `kitty`, `ghostty`, `terminal_bell`) dipendono da `preferredNotifChannel`; senza terminale che notifichi si ottiene `{ isSent: false, reason: 'no-channel' }`.
- Clipboard (`$.ui.copy`): i backend della piattaforma comprendono PowerShell (vedi 07); non provato.
- Se si prova su Windows: usare `claude plugin test` (non richiede un TTY) per la correttezza dell'albero e una sessione reale per il paint.

---

## 11. Toast, status, notify, log, ask

### 11.1 I metodi

| Metodo | Firma | Note |
| :- | :- | :- |
| `$.ui.notice` | `(tool_use_id: string, text: string \| undefined) => void` | Una riga sotto il dialogo aperto per quel `tool_use_id`; `undefined` la toglie. Il core la rimuove quando la chiamata si risolve. Una chiamata non aperta, o una run di `$.tool.call` di un altro plugin, è rifiutata. È il modo di aggiungere contesto al permission dialog (che non è un sito di render). Fino a 2000 caratteri. |
| `$.ui.log` | `(text: string, options?: { to?: 'transcript' \| 'debug' }) => void` | Aggiunge una riga al transcript, disegnata come un avviso di sistema (fioca; non inviata al modello), oppure con `{ to: 'debug' }` solo al debug log. Una run `-p` o SDK la riceve come `ui_log`; il debug log la ha comunque, fino a 10000 caratteri, preceduta dal nome del plugin. Alzata come `ui.log`: un hook sopra può riscrivere `e.to`. Il testo è di qualunque lunghezza: il terminale ne disegna 2000, una superficie remota 10000. |
| `$.ui.toast` | `(text: string, options?: { timeoutMs?: number }) => void` | Una piccola scatola nella pila dei toast dei plugin, in alto a destra sul transcript, per qualche secondo (default 4000 ms) sotto il nome del plugin. Un clic la toglie, il puntatore sopra la trattiene. Dove il transcript è stampato nello scrollback (niente su cui fluttuare) è una riga sulla barra di notifica. Non tocca transcript né modello. Una surrogata spaiata si disegna U+FFFD. Attende non disegnata mentre un pane `holdToasts` è mostrato; oltre 50 in attesa, uno più vecchio se ne va. |
| `$.ui.status` | `(text: string \| undefined) => void` | Fissa `text` come linea di stato di questo plugin sotto il prompt, accanto agli avvisi fissati dell'engine, finché la chiamata successiva la sostituisce. Una per plugin; `undefined` la rimuove. |
| `$.ui.notify` | `(text: string, options?: { title?: string }) => Promise<UiNotifyResult>` | Notifica nativa tramite il canale della persona (`preferredNotifChannel`). Le sue hook `Notification` girano prima (leggendo `plugin_notification`), poi il canale scrive. Risolve `{ isSent: true, channel }` oppure `{ isSent: false, reason }` con `reason` in `disabled`, `no-channel`, `no-surface`, `refused`. Rifiuta su `{ deny }` di un hook e su scrittura fallita. Un hook che notifica è escluso dagli hook che la sua stessa chiamata esegue. `isSent: true` non garantisce che il terminale l'abbia mostrata. |
| `$.ui.copy` / `$.ui.selection` | vedi 8.4 | |

[verificato 2.1.296]. Regola d'uso: `toast` per un avviso che sparisce; `status` per uno stato persistente di una riga; `log` per una traccia nel transcript; `notify` quando la persona potrebbe non guardare il terminale (`if (!(await $.ui.notify(text)).isSent) $.ui.toast(text)`); `notice` per contesto su un permesso. Niente di tutto questo sostituisce l'albero di un `Pane`.

### 11.2 `$.ui.ask`

```ts
ask: (question: string, options?: readonly string[] | AskOptions) => Promise<string>
type AskOptions = { options?: readonly string[]; header?: string; multiSelect?: true }
```

- Fa la domanda nel dialogo AskUserQuestion dell'engine e risolve con l'etichetta scelta, o con il testo digitato sotto "Other". [verificato 2.1.296]
- Internamente è una `tool.call` di `AskUserQuestion` che attraversa ogni hook tranne quello chiamante, disegnata da `ui.render` su `AskUserQuestion`. Il dialogo di pausa di un guard è quindi una chiamata che passa dagli altri hook (re-entry). [verificato 2.1.296]
- `question` termina con un punto interrogativo; `options`: 2-4 etichette (meno di due vengono completate con Yes/No; il testo libero è l'"Other" del dialogo); `header` è un chip breve accanto alla domanda (12 caratteri al massimo, es. `Approach`); `multiSelect: true` ammette più opzioni e la risposta torna unita da virgole. Confrontare la risposta con le etichette ESATTAMENTE, perché può essere testo libero. [verificato 2.1.296]
- Rifiuta (reject) quando viene chiusa ("Chat about this") e in una run `-p` (nessuno a cui chiedere). L'input di `session.start` `isInteractive` dice se qualcuno può rispondere. [verificato 2.1.296]
- Il tempo di attesa NON conta nel budget di 10 s dell'hook (il cronometro si ferma mentre una chiamata `$` è in volo). [verificato 2.1.296]
- Un guard che chiede deve avere una politica headless e un `.catch` che fallisce chiuso. `claude plugin validate` stampa `gating hook without .catch: tool.call{tool=Bash}` (informativo) e `calls: $.ui.ask, $.ui.resolve`. [verificato 2.1.296]

```ts
// Chiedere conferma prima di un rm -rf; senza nessuno da interpellare, negare.
on('tool.call', { tool: 'Bash' }, async ($, e, next) => {
  if (!/\brm\s+-rf\b/.test(e.command)) return next(e)
  try {
    const answer = await $.ui.ask('Run this rm -rf command?', ['Allow', 'Deny'])
    return answer === 'Allow' ? next(e) : { deny: 'Declined in the dialog.' }
  } catch {
    return { deny: 'Nobody could be asked (dismissed, or a -p run).' }
  }
})
```
[verificato 2.1.296: tsc e validate; il percorso di rifiuto in -p non è stato eseguito in una sessione viva]. La sicurezza e il fail-closed completo sono in `08_sicurezza_e_governance.md`.

---

## 12. Differenze tra documentazione web e build

Le pagine web sono coerenti con la build sulla struttura ma più vecchie e più strette: descrivono due superfici invece di quattro, danno limiti di 10000 caratteri dove la build dice 100000 in tutto, consigliano di accorciare la prima riga di un pane dove la build dice che il corpo è già libero dai segni dell'engine, e descrivono diversamente `bodyRows` inline. La pagina `create` stessa dice di fidarsi dei file della build "over any page, this one included, when they disagree". Vince la build. [verificato 2.1.296]

| # | Tema | Documentazione web (as of v2.1.287) | Build 2.1.296 |
| :- | :- | :- | :- |
| 1 | Versione | "as of v2.1.287"; "Use Claude Code v2.1.287 or later" | il d.ts dice "Written by Claude Code 2.1.296"; "the declaration file is the authority, this note the map" |
| 2 | Superfici | `e.surface` è `terminal` o `desktop`; le tabelle di elementi e siti hanno solo Terminal e Desktop | `RenderSurface = 'terminal' \| 'desktop' \| 'mobile' \| 'vscode'`; `Pane`, `AskUserQuestion` e i siti di trascrizione sono "raised on every surface"; `Svg` su desktop/vscode/mobile; `Input`/`Select` anche su vscode; `Client` solo terminale e desktop |
| 3 | Limiti di testo | una stringa figlia di un `Text`: 10000 caratteri; `Code` "up to 10,000 characters"; `Markdown` `text` "up to 10,000 characters" | `Code.source` e `Markdown.text` "of any length, one drawing drawing 100000 characters in all"; "No tree is refused for the length of a text it draws"; solo nomi/chiavi/id tengono il limite di 10000 |
| 4 | Larghezza di pane e banda | dimensionare su `bodyColumns` "and keep the first row two cells shorter" per il segno di chiusura | `bodyColumns` è "none under a mark of the engine's: the close mark sits on a row of the frame's own"; quella della banda è "its column's width less the engine's five at the right end" |
| 5 | `scroll.bodyRows` inline | "the pane grows with your tree up to a limit and `bodyRows` counts only the rows showing now" | "`bodyRows` is the room's rows, never the rows showing ... Inline the frame fits the tree" |
| 6 | Elemento mancante sulla superficie | "Claude Code draws its own version of the site" | la tabella è "completata": un elemento omesso "draws a fragment"; osservato: chiamare un costruttore mancante dà un Box colonna vuoto e valida; un nodo costruito a mano di `Svg`/`Raster`/`Image` "is refused" (non provato) |
| 7 | Metodi di `$.ui` | `resolve, invalidate, open, close, panes, focus, scroll, toast, status, log, notice, ask, copy, blit` | in più `notify` e `selection` |
| 8 | Eventi dell'interfaccia | `ui.render`, `ui.resolve`, `ui.press/input/select`, `ui.focus/scroll`, `ui.close`, `ui.message` | in più `ui.fault`, `ui.open`, `ui.panes`, `ui.invalidate`, `ui.blit`, `ui.copy`, `ui.log`, `ui.toast`, `ui.notify` |
| 9 | Props di `Button` | `key, label, onPress, hotkey, plain, dimColor, autoFocus, action` | in più `variant` (`primary`/`secondary`), `role` (`dismiss`), `hover` e figli di stringhe/`Text` |
| 10 | `holdToasts` | "Holds toasts ... until the pane closes" | "While the pane is the one shown the surface holds every transient toast" |
| 11 | Frequenza di redraw | "30 for the visible pane and the band" | "thirty in the terminal for its shown pane, expanded band and prompt hint" |
| 12 | Stile dello stato | i tutorial del pane e dello Spinner tengono `tab`, `count`, `calls` in variabili di modulo e chiamano `$.ui.invalidate`; `$.state` compare dopo | reference.md: "State a drawing draws from belongs in `$.state`, not a module variable (a hot reload loses those)" |
| 13 | JSX | una frase ("you can write the tree as JSX. Destructure the elements from `$.ui.resolve(e)` first"); gli esempi usano `Box({ ... })`; niente su `h`, `Fragment`, tsconfig | globali `h`/`Fragment`, namespace `JSX`, chiavi tsconfig, regola del pragma |
| 14 | Handle di `mount` nei test | `press, input, select, find, unmount` | in più `drawn, findAll, key, pointer, post, advance, resize, redraw` |
| 15 | Props dei siti di render | `AssistantMessage`: "The reply's text", niente `isFirstOfReply`/`isSummary`/`onScreen`; `ToolGroup`: "tool's name, input, and result" | props esatte nella sezione 2 |

Coerenti in entrambe: soglie 144/110 e `isPlaced`/`reason`; `closeOnEscape` è `true` o assente; `autoFocus: false` è rifiutato; l'hotkey a cifra sulla banda risponde a un prompt vuoto; i tetti 10/s e 30/s; `Raster` solo terminale; `Client` terminale e desktop; `Svg` 131072 caratteri; i nomi degli elementi; il formato di riga di rifiuto `ui.render (Pane) refused: ...; the engine drew its own`.

Quando si scrive per la 2.1.296 e successive, trattare i file locali come il contratto e il testo web come prosa da tutorial. I due enunciati web più fuorvianti sono il consiglio della prima riga e i limiti di 10000 caratteri. Le pagine web `events.md`, `api.md`, `troubleshoot.md`, `admin.md` non sono state lette per questo ambito. [verificato 2.1.296]

---

## 13. Esempi verificati e ricette

### 13.1 Impalcatura comune

Ogni esempio ha gli stessi file:

| File | Contenuto |
| :- | :- |
| `.claude-plugin/plugin.json` | `{ "name": "<id>", "version": "0.1.0", "description": "...", "author": { "name": "..." }, "types": "./types/index.d.ts" }` |
| `hooks/hooks.json` | `{ "modules": ["./<file>.tsx"] }` (un solo percorso, relativo a `hooks.json`) |
| `types/index.d.ts` | il contratto di stato (`declare module 'claude-code' { interface PluginState { ... } }`), solo tipi; dettagli in `06_stato_store_contratti_noun.md` |
| `tsconfig.json` | le opzioni della sezione 4.3 |
| `tests/<nome>.test.ts` | test con `import { expect, test } from 'claude-code/testing'` |

Comandi di verifica, dentro la cartella del plugin: `tsc -p tsconfig.json`, `claude plugin validate .`, `claude plugin test .`. Regola dei test: un hook che restituisce `next(e)` richiede sotto di sé `on('ui.render', () => ({ type: 'engine', ref: 0 }))`; il montaggio di una stessa istanza (stesso `requestId` sulla stessa superficie) due volte richiede `await ui.unmount()` in mezzo, altrimenti: `Pane stats is mounted on the terminal surface already; unmount it first, or name another requestId for a second instance`. Conviene scrivere almeno un test per ogni ramo dell'hook e per ogni superficie dichiarata. [verificato 2.1.296]

I quattro esempi (A-D) sono stati verificati con `tsc` (strict, `noUncheckedIndexedAccess`, test inclusi), `claude plugin validate` e `claude plugin test` sulla build 2.1.296; nessuno è stato caricato in una sessione interattiva. Il sorgente completo con manifest, contratto e test è in `../esempi/base/` (cartelle `turn-band/`, `notes/`, `tool-count/`, `pulse/`: vedi le lacune in sezione 15 sul nome delle cartelle).

### 13.2 Esempio A - avvolgere la banda con un pulsante Hide

Cartella `../esempi/base/turn-band/`. Mostra: `AbovePrompt`, `await next(e)` avvolto, cedere a `hasSurvey`, dimensionare su `bodyColumns`, `atom`/`read`/`update`, `Button` `plain` con `hotkey`. Differenze dal `examples/band.tsx` distribuito: avvolge invece di sostituire, quindi i contenuti degli altri mod restano; dimensiona la riga su `bodyColumns` con `wrap="truncate-end"`; usa `plain` + `hotkey="h"`.

```tsx
// hooks/band.tsx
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
    const below = await next(e) // ciò che disegnano i plugin dopo questo (o l'engine)
    const turn = await read($, last)
    if (e.props.hasSurvey || turn === null || (await read($, isHidden))) return below
    const { Box, Text, Button } = $.ui.resolve(e)
    return (
      <Box flexDirection="column">
        {below}
        <Box columnGap={1} width={e.props.bodyColumns}>
          <Text dimColor wrap="truncate-end">Last turn: {turn.seconds}s, {turn.tools} tool calls</Text>
          <Button key="hide" label="Hide" plain hotkey="h" onPress={() => update($, isHidden, () => true)} />
        </Box>
      </Box>
    )
  })
}
```

Contratto `types/index.d.ts`: `export type Turn = { seconds: number; tools: number }` e `declare module 'claude-code' { interface PluginState { 'turn-band': { last: Turn | null; isHidden: boolean } } }`.

Verificato: `tsc` pulito; `claude plugin validate`: `hooks: prompt.submit, tool.call, turn.complete, ui.render{component=AbovePrompt}`, `calls: $.clock.now, $.state.get, $.state.set, $.ui.resolve`, `state reads/writes: turn-band.isHidden, turn-band.last`, più l'informativo `gating hook without .catch: prompt.submit` / `tool.call`; `claude plugin test`: 1 pass (monta `AbovePrompt` sul terminale con `maxRows: 8, bodyColumns: 80`, verifica il passthrough dell'engine finché nessun turno è completo, alza `$.turn.complete`, trova `Last turn`, preme `hide`, lo trova sparito). Non verificato: il timing e l'armamento dell'hotkey `h` (richiede ctrl+x tab o un clic).

### 13.3 Esempio B - pannello note con Input, cancella per riga e ripiego mobile

Cartella `../esempi/base/notes/`. Mostra: `$.ui.open` con `focus`/`closeOnEscape` e risultato `{ isPlaced }`, hook `Pane` ristretto per `requestId`, `Input` con `autoFocus`, `value=""` per svuotare dopo l'invio, un Button con chiave per riga, `update` negli handler (mai la lista catturata), ramo `e.surface === 'mobile'` che disegna solo `Box`/`Text`.

```tsx
// hooks/notes.tsx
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
      const { Box, Text } = $.ui.resolve(e) // mobile: niente Input, niente Select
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
```

Contratto: `notes: { items: string[] }`. Verificato: `tsc` pulito; validate: `hooks: session.start, command.run{command=notes}, ui.render{component=Pane, requestId=notes}`, `answers its own command`, `state reads/writes: notes.items`; `claude plugin test`: 2 pass (un test percorre `terminal`, `desktop`, `vscode`, monta il pane, `ui.input({ key: 'new', text: 'milk' })`, trova il Text, `ui.press({ key: 'del:0' })`, lo trova sparito; l'altro monta `mobile` e non trova `Input`).

### 13.4 Esempio C - cambiare ciò che l'engine disegna: riscrivere, avvolgere, sostituire

Cartella `../esempi/base/tool-count/`. Le tre risposte su siti esistenti: `Spinner` riscritto (l'engine continua ad animarlo); `ToolUse` avvolto con una riga fioca a chiamata finita, selezionato dal matcher annidato `props: { tool: 'Bash' }`; `UserMessage` sostituito per `origin.kind === 'task-notification'`, cedendo a `next(e)` con `isExpanded` (ctrl+o).

```tsx
// hooks/sites.tsx
import { atom, read, update } from 'claude-code'
import type { Register } from 'claude-code'
const calls = atom({ plugin: 'tool-count', key: 'calls' } as const, 0)
export const register: Register = on => {
  on('tool.call', async ($, e, next) => {
    await update($, calls, n => n + 1)
    return next(e)
  })
  // Riscrivere: l'engine continua a disegnare il suo spinner, con una prop cambiata.
  on('ui.render', { component: 'Spinner' }, async ($, e, next) => {
    const n = await read($, calls)
    return n === 0 ? next(e) : next({ ...e, props: { ...e.props, suffix: ` · ${n} tool calls…` } })
  })
  // Avvolgere: la riga Bash dell'engine resta; sotto, una riga fioca a chiamata finita.
  on('ui.render', { component: 'ToolUse', props: { tool: 'Bash' } }, async ($, e, next) => {
    const row = await next(e)
    if (e.props.isRunning) return row
    const { Box, Text } = $.ui.resolve(e)
    const input = e.props.input as { command?: string }
    return (
      <Box flexDirection="column">
        {row}
        <Text dimColor>  ({(input.command ?? '').length} chars of shell)</Text>
      </Box>
    )
  })
  // Sostituire: una riga per le task notification, la riga piena con ctrl+o.
  on('ui.render', { component: 'UserMessage', props: { origin: { kind: 'task-notification' } } }, async ($, e, next) => {
    if (e.props.isExpanded) return next(e)
    const { Text } = $.ui.resolve(e)
    return <Text dimColor>task {e.props.task?.id ?? '?'}: {e.props.task?.status ?? 'done'}</Text>
  })
}
```

Contratto: `'tool-count': { calls: number }`. Verificato: `tsc` pulito; validate elenca i quattro hook con i loro matcher (`ui.render{component=ToolUse, props has {tool=Bash}}`, `ui.render{component=UserMessage, props.origin has {kind=task-notification}}`); `claude plugin test`: 1 pass su `terminal` e `desktop` (stub `on('ui.render', () => ({ type: 'engine', ref: 0 }))` sotto): l'albero della riga Bash contiene `{"type":"engine"}` più il testo `6 chars of shell`; la notifica disegna `task a1: completed`; con `isExpanded: true` l'hook cede (`{"type":"engine","ref":0}`); il montaggio dello Spinner resta `engine`.

### 13.5 Esempio D - timer che alimenta uno sparkline Raster

Cartella `../esempi/base/pulse/`. Mostra: `$.clock.every` avviato in `session.start`, `update` a ogni tick, un Pane che fa `read` dell'atom (quindi ogni tick lo ridisegna), `Raster` solo sul terminale (`e.surface !== 'terminal'` restringe la tabella), ripiego a testo per desktop/vscode/mobile, impacchettamento base64 di triple u32 `[codePoint, fg, bg]`, `0x01000000` = sfondo di default del terminale.

```tsx
// hooks/pulse.tsx
import { atom, read, update } from 'claude-code'
import type { Register } from 'claude-code'
const PANE = 'pulse'
const samples = atom({ plugin: 'pulse', key: 'samples' } as const, [])
const BLOCKS = '▁▂▃▄▅▆▇█'
// Una riga di celle, triple u32 [codePoint, foreground, background] in ordine di riga, base64.
const cellsOf = (values: readonly number[]) => {
  const words = new Uint32Array(values.length * 3)
  values.forEach((v, i) => words.set([BLOCKS.codePointAt(v) ?? 0x2581, 0xff8800, 0x01000000], i * 3))
  return btoa(String.fromCharCode(...new Uint8Array(words.buffer)))
}
export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({ name: 'pulse', description: 'Open the pulse pane' })
    // I timer appartengono a session.start: finiscono col modulo e ripartono al reload.
    $.clock.every(500, () => update($, samples, s => [...s, Math.floor(Math.random() * 8)].slice(-40)))
    return next(e)
  })
  on('command.run', { command: 'pulse' }, async $ => {
    await $.ui.open({ id: PANE, title: 'Pulse' })
    return { text: 'Pulse pane opened.' }
  })
  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const list = await read($, samples) // iscrive: ogni update() ridisegna questo pane
    const { Box, Text } = $.ui.resolve(e)
    if (list.length === 0) return <Text dimColor>Waiting for samples…</Text>
    if (e.surface !== 'terminal') {
      return <Text>{list.map(v => BLOCKS[v]).join('')}</Text> // desktop, vscode, mobile: testo
    }
    const { Raster } = $.ui.resolve(e) // solo la tabella del terminale ha Raster
    return (
      <Box flexDirection="column">
        <Raster key="spark" columns={list.length} rows={1} cells={cellsOf(list)} />
        <Text dimColor>{list.length} samples</Text>
      </Box>
    )
  })
}
```

Contratto: `pulse: { samples: number[] }`. Verificato: `tsc` pulito; validate: `calls: $.clock.every, $.command.register, $.state.get, $.state.set, $.ui.open, $.ui.resolve`; `claude plugin test`: 1 pass (con `mock.clock(on)`, gli stub `on('session.start', () => ({ cwd: '/' }))` e `on('command.register', () => ({ value: undefined }) as never)` e `await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })`: il montaggio sul terminale trova prima `Waiting`, dopo `clock.advance(1500)` trova un `Raster` e il testo `3 samples`; un montaggio desktop non trova `Raster`). L'impacchettamento usa `btoa(String.fromCharCode(...))`, non `Uint8Array.prototype.toBase64` come l'esempio web.

### 13.6 Ricetta R1 - layout adattivo per superficie e per posizionamento

Plugin `metrics`, contratto `metrics: { turns: number }`. Dimensiona su `bodyColumns` (non su `viewport.columns`: il pane può essere agganciato), cambia disposizione sotto 36 colonne, mostra una nota solo quando `placement === 'dock'`. `Box` e `Text` esistono su ogni superficie, quindi nessun ramo per superficie. I valori della tabella sono costanti dimostrative e `turns` non viene scritto: collegarlo con `update($, turns, n => n + 1)` in un handler di `turn.complete`.

```tsx
// hooks/metrics.tsx
import { atom, read } from 'claude-code'
import type { Register } from 'claude-code'
const PANE = 'metrics'
const turns = atom({ plugin: 'metrics', key: 'turns' } as const, 0)
const ROWS = [['Tool calls', '48'], ['Cache hit', '83%'], ['Cost', '$1.20']] as const
export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({ name: 'metrics', description: 'Open the metrics pane' })
    return next(e)
  })
  on('command.run', { command: 'metrics' }, async $ => {
    const { isPlaced } = await $.ui.open({ id: PANE, title: 'Metrics' })
    return { text: isPlaced ? 'Metrics pane opened.' : 'Metrics pane waits for a wider terminal.' }
  })
  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const { Box, Text } = $.ui.resolve(e) // Box e Text esistono su ogni superficie
    const columns = e.props.bodyColumns // non e.viewport.columns: il pane può essere agganciato
    const n = await read($, turns)
    if (columns < 36) {
      return (
        <Box flexDirection="column" width={columns}>
          <Text bold>Turns: {n}</Text>
          {ROWS.map(([k, v]) => <Text wrap="truncate-end">{k}: {v}</Text>)}
        </Box>
      )
    }
    const label = Math.min(16, Math.floor(columns / 2))
    return (
      <Box flexDirection="column" width={columns}>
        {[['Turns', String(n)], ...ROWS].map(([k, v]) => (
          <Box columnGap={1}>
            <Box width={label}><Text dimColor wrap="truncate-end">{k}</Text></Box>
            <Box flexGrow={1} justifyContent="flex-end"><Text bold>{v}</Text></Box>
          </Box>
        ))}
        {e.props.placement === 'dock' && <Text dimColor>docked beside the transcript</Text>}
      </Box>
    )
  })
}
```

Verificato: `tsc`, `claude plugin validate` e `claude plugin test` su terminal, desktop, vscode, mobile; il test monta per ogni superficie un caso stretto (inline, `bodyColumns: 30`) e uno largo (dock, `bodyColumns: 80`), chiamando `unmount()` tra i montaggi. Il paint reale non è osservato.

### 13.7 Ricetta R2 - lista scorrevole con selezione

Plugin `picker`, contratto `picker: { at: number }`. Una finestra di righe attorno all'elemento selezionato, dimensionata su `scroll.bodyRows` (meno una riga di intestazione), con Button per riga e hotkey `k`/`j`. L'indice selezionato sta in `$.state`.

```tsx
// hooks/picker.tsx
import { atom, read, update } from 'claude-code'
import type { Register } from 'claude-code'
const PANE = 'picker'
const FILES = Array.from({ length: 40 }, (_, i) => `src/module-${String(i + 1).padStart(2, '0')}.ts`)
const at = atom({ plugin: 'picker', key: 'at' } as const, 0)
const clamp = (n: number) => Math.min(FILES.length - 1, Math.max(0, n))
export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({ name: 'picker', description: 'Open the file picker pane' })
    return next(e)
  })
  on('command.run', { command: 'picker' }, async $ => {
    await $.ui.open({ id: PANE, title: 'Picker', focus: true, closeOnEscape: true })
    return { text: 'Picker pane opened.' }
  })
  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const { Box, Text, Button } = $.ui.resolve(e)
    const current = await read($, at)
    const room = Math.max(3, e.props.scroll.bodyRows - 1) // una riga va all'intestazione
    const first = Math.min(Math.max(0, current - Math.floor(room / 2)), Math.max(0, FILES.length - room))
    return (
      <Box flexDirection="column" width={e.props.bodyColumns}>
        <Box columnGap={2}>
          <Button key="up" label="up" hotkey="k" plain onPress={() => update($, at, n => clamp(n - 1))} />
          <Button key="down" label="down" hotkey="j" plain onPress={() => update($, at, n => clamp(n + 1))} />
          <Text dimColor>{current + 1}/{FILES.length}</Text>
        </Box>
        {FILES.slice(first, first + room).map((name, i) => (
          <Button key={`row:${first + i}`} plain dimColor={first + i !== current} onPress={() => update($, at, () => first + i)}>
            {first + i === current ? '> ' : '  '}{name}
          </Button>
        ))}
      </Box>
    )
  })
}
```

Verificato (un `test()` per superficie, perché montare più superfici in un solo test ha dato un falso errore): con `bodyRows: 6` si disegnano 5 righe; dopo 10 pressioni di `down` la riga `row:0` non c'è più e il testo di `row:10` contiene `> `; premere `row:12` la seleziona. Le chiavi delle righe dipendono dall'indice assoluto (`row:${first + i}`), quindi restano stabili durante lo scorrimento. Con `Select` si otterrebbe una lista più semplice ma senza finestra e non disponibile sul mobile.

### 13.8 Ricetta R3 - grafico a barre con Box

Plugin `bars`, contratto `bars: { counts: Record<string, number> }`. Conta le chiamate tool per nome e disegna fino a otto barre il cui `width` è proporzionale al massimo, con `backgroundColor="success"` e `height={1}`. La larghezza disponibile per la barra più lunga è `bodyColumns - label - 6`. Una barra di `Box` va bene per una manciata di righe; per una griglia densa si usa `Raster`.

```tsx
// hooks/bars.tsx
import { atom, read, update } from 'claude-code'
import type { Register } from 'claude-code'
const PANE = 'bars'
const counts = atom({ plugin: 'bars', key: 'counts' } as const, {})
export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({ name: 'bars', description: 'Open the tool usage bars' })
    return next(e)
  })
  on('command.run', { command: 'bars' }, async $ => {
    await $.ui.open({ id: PANE, title: 'Tool usage' })
    return { text: 'Tool usage pane opened.' }
  })
  on('tool.call', async ($, e, next) => {
    await update($, counts, all => ({ ...all, [e.tool]: (all[e.tool] ?? 0) + 1 }))
    return next(e)
  })
  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const { Box, Text } = $.ui.resolve(e)
    const data = Object.entries(await read($, counts)).sort((a, b) => b[1] - a[1]).slice(0, 8)
    if (data.length === 0) return <Text dimColor>No tool calls yet.</Text>
    const label = Math.min(12, Math.max(...data.map(([name]) => name.length)))
    const max = Math.max(...data.map(([, n]) => n))
    const room = Math.max(1, e.props.bodyColumns - label - 6) // celle per la barra più lunga
    return (
      <Box flexDirection="column" width={e.props.bodyColumns}>
        {data.map(([name, n]) => (
          <Box columnGap={1}>
            <Box width={label}><Text wrap="truncate-end">{name}</Text></Box>
            <Box width={Math.max(1, Math.round((n / max) * room))} height={1} backgroundColor="success" />
            <Text dimColor>{n}</Text>
          </Box>
        ))}
      </Box>
    )
  })
}
```

Verificato: `tsc`, `claude plugin test` su tutte e quattro le superfici (con stub `on('tool.call', () => ({ result: {} }) as never)`, `$.tool.call({ tool, command: 'ls' } as never)` e `bodyColumns: 40`: larghezze delle barre `[30, 15]`); `claude plugin validate` stampa l'informativo `gating hook without .catch: tool.call`. Il paint dello sfondo di un `Box` vuoto è deducibile dal contratto ma non osservato.

### 13.9 Altri frammenti verificati

Riscritture degli altri siti (esempi di riscrittura a una riga, tutti verificati): PromptHint `next({ ...e, props: { ...e.props, tail: ' · snips on' } })`; SessionMode `next({ ...e, props: { ...e.props, modes: [...e.props.modes, 'snips'] } })`; Spinner `next({ ...e, props: { ...e.props, suffix: ' ~' } })`. Il ripiego Svg è in 3.2, il Client in 3.10, il guard con `$.ui.ask` in 11.2, lo stile a chiamata e i componenti a funzione in 4.4.

---

## 14. Checklist di debug della UI

Per vedere i motivi di un rifiuto: `claude --debug` (o `--debug-file`) e cercare `ui.render (<Component>): a hook returned a tree that does not validate`; oppure `claude plugin test` che riporta "the engine reported: ..." al montaggio; oppure ricaricare a caldo una cartella plugin, e il transcript mostra la riga una volta. Per il metodo generale di debug vedi `07_test_validazione_debug.md`.

| Sintomo | Causa probabile | Correzione |
| :- | :- | :- |
| `claude plugin validate` passa ma non stampa nessuna riga `hooks:` | la chiave `modules` manca o è scritta male in `hooks/hooks.json` | `{ "modules": ["./x.tsx"] }` |
| La riga `ui.render{...}` c'è in validate ma nulla compare | il matcher è troppo stretto (`requestId` sbagliato, componente non raised su quella superficie), oppure l'hook è stato saltato | confrontare matcher e `requestId`; montare con `claude plugin test` e leggere "the engine reported" |
| Un pane aperto non compare | `isPlaced: false`: aperto non richiesto su terminale stretto (< 144 colonne, < 110 se già aperto), oppure superfici senza pane | aprirlo da un comando/Button; controllare `$.ui.panes()` e gestire `{ isPlaced: false, reason }` |
| Dopo una modifica scompare TUTTO l'hook (banda o pane) | errore di costruzione di un elemento (hotkey malformato, `autoFocus={false}`, `onPress` mancante, figli non ammessi) | messaggi esatti in 5.1: es. `JSX element <Button key="b"> hotkey must be one digit 0-9 or one lowercase letter a-z` |
| Compare il disegno dell'engine invece del proprio | albero rifiutato: `ui.render (<Component>) refused: <reason>; the engine drew its own` | correggere secondo la tabella 5.2 |
| Un pane si chiude da solo, riga `the pane was closed` | l'albero è stato rifiutato e l'engine non ha nulla da disegnare | correggere l'albero |
| La banda resta vuota, riga `nothing was drawn` | albero rifiutato | idem |
| Gli altri mod e i sondaggi sono spariti dalla banda | l'hook sostituisce la banda senza `next` | avvolgere `await next(e)` in un Box e cedere su `hasSurvey` |
| `state.set: denied: it was made while ui.render is being dispatched, and drawing is pure ...` | scrittura di stato (`update`, `$.state.set`) dentro il render | scrivere da `onPress`/`onSubmit` o da un altro evento (1.6) |
| Il pannello sembra bloccato o lento | I/O (`$.fs`, `$.store`, rete) dentro il render | leggere solo `$.state` nel render; preparare i dati altrove |
| Il disegno non si aggiorna al cambio dei dati | dati in una variabile di modulo o non letti con `read`; timer senza `invalidate` | atom + `read` nel render, oppure `$.ui.invalidate('ui.render')` dal timer (1.5) |
| Le variabili di modulo si azzerano mentre il pane resta aperto | hot reload: `register` gira di nuovo in un ambiente nuovo | stato in `$.state` (06) |
| L'animazione è a scatti o più lenta del previsto | le chiamate sotto 10/s (30/s nel pane mostrato) si fondono | `Raster`/`Image` + `$.ui.blit`, o un `Client` (9.2) |
| Sul mobile manca il campo | `Input`/`Select` non esistono sul mobile: il costruttore dà un frammento vuoto | ramo `if (e.surface === 'mobile')` con testo + Button |
| Un'area è vuota su alcune superfici (grafico, immagine) | `Svg` non sul terminale; `Raster`/`Image` solo sul terminale; `Client` non su vscode/mobile | ramo per superficie con ripiego (3.2) |
| Il bordo non appare | `borderStyle` non valido: Box disegnato senza bordo | uno dei dieci stili (3.4) |
| `Box color` o `Text padding` non hanno effetto | scartati in silenzio | `Text color`; `Box padding` attorno al Text |
| `Box prop "maxWidth" is not allowed` (o `flexBasis`, `maxHeight`, ...) | prop non ammessa su Box | usare `width`/`minWidth`/`height`/`minHeight` |
| `Box inside an inline element` | un Box (o Button, o `await next(e)`) dentro un `Text` | metterlo come fratello, dentro un Box |
| `a text child holds a control character (an escape sequence)` | testo incorporato che contiene ESC o BEL (es. output di un tool con colori ANSI) | ripulire le sequenze di escape prima di incorporarlo |
| `Text hover has no Box with a key around it; ...` | `hover` su Text/Button fuori da un Box con `key` | avvolgere in un Box con `key` oppure dare uno `scope` |
| `Button "b" action "nope:nope" is not one of the engine's keybinding actions (...)` | nome di azione sconosciuto | uno dei nomi elencati nel messaggio |
| `Select "s" option "a" is listed twice; values are unique` | valori duplicati | valori unici |
| L'hotkey di un Button non scatta | il sito non ha la tastiera (serve ctrl+x tab o un clic, o `focus` all'apertura); un `Input` ha il focus (i tasti stampabili vanno al campo); il Button è fuori dalla finestra di scroll della banda; due Button con lo stesso hotkey (vince l'ultimo) | dare il focus, scegliere hotkey unici, restare entro `maxRows` |
| Una cifra digitata nel prompt vuoto scatta un'azione | un hotkey a cifra su un Button della banda risponde a una cifra nuda in un composer vuoto | usare una lettera |
| Dopo l'invio il campo `Input` non si svuota | la digitazione sostituisce `value` finché l'hook non ne disegna un altro | disegnare `value=""` a ogni redraw |
| Il Button di una riga cancella quella sbagliata | handler che usa la lista catturata al disegno, oppure chiave dal testo | `update($, items, all => all.filter((_, j) => j !== i))` e chiavi per indice o id stabile |
| Una riscrittura delle props non ha effetto | la riscrittura non valida il componente: si disegna l'originale (es. `isSummary` toccato, `input` con campi `undefined`, `output` che non rispetta lo schema) | rispettare le props in sola lettura e gli schemi (sezione 2) |
| Il `Client` sparisce | più di 20000 nodi, 32 livelli, 100000 caratteri, tre `setState` consecutivi senza input (render loop), o un guasto (`ui.fault`) | alleggerire l'albero; avviare timer e listener una sola volta; ripiego senza `Client` |
| `validate`: `Client module must be a string literal, ...` | `module={VARIABILE}` o percorso calcolato | letterale `module="./meter.tsx"` |
| L'hook è saltato con `returned something that is not a tree element` | l'hook ha restituito una stringa, o `h`/`Fragment` sono stati ridefiniti (JSX puntato altrove) | restituire un elemento; non dichiarare/importare `h` né un pragma proprio |
| `returned no result` | l'hook restituisce `undefined` (ramo senza `return`) | restituire sempre un albero o `next(e)` |
| `tsc` TS2322 su `{cond && <X/>}` dentro `<>` | i figli del Fragment sono `RenderNode[]` | usare un `Box` invece del Fragment |
| `tsc` TS2339 su `Input`/`Select`/`Svg`/`Raster` | tabella non ristretta per superficie | `if (e.surface === ...)` prima di `$.ui.resolve(e)` |
| `$.ui is used as a value` | alias di `$.ui` | scrivere `$.ui.resolve(e)` per intero |
| Test: `no implementation for ui.render` | un hook che restituisce `next(e)` non ha nulla sotto | `on('ui.render', () => ({ type: 'engine', ref: 0 }))` |
| Test: `Pane <id> is mounted on the terminal surface already; unmount it first, or name another requestId for a second instance` | stessa istanza montata due volte | `await ui.unmount()` tra i montaggi |
| `$.ui.ask` lancia | dialogo chiuso, oppure run `-p` | `try`/`catch` con una politica headless (11.2) |
| Testo lungo tagliato con una nota | oltre 100000 caratteri per disegno | `<n> characters of text are drawn up to the first <m>`: accorciare o dividere |
| `notes.items is not declared: the manifest's types contract must name it in interface PluginState { notes: { items: ... } }` | valore di stato non dichiarato nel contratto | dichiararlo in `types/index.d.ts` (06) |

[verificato 2.1.296] per i messaggi riportati e le cause osservate; le cause non osservate in una sessione viva (hotkey, geometria, scroll) sono [dedotto] sulla base del contratto.

---

## 15. Lacune e punti da verificare

Nessuna superficie interattiva era disponibile durante la ricerca. Quindi, in modo trasversale: NESSUN paint reale è stato osservato (colori, larghezze, glifi, bordi, anello di focus, scroll, hover, grafica Kitty) e nessun esempio è stato caricato in una sessione interattiva.

- Il comportamento di `ctrl+x ctrl+a` (compressione della banda) e che cosa vede `ui.render` mentre la banda è compressa: non dichiarato, non osservabile in `claude plugin test`.
- Geometria di desktop, vscode e mobile (docking dei pane, `maxRows` e `bodyColumns` della banda su una superficie remota): quella che il client riporta; non verificata.
- `ui.focus` e `ui.scroll` non sono stati catturati in una sessione viva (il test kit non li alza); le semantiche vengono dal d.ts. Hit-test del mouse su desktop e tocco su mobile non descritti oltre "a click".
- Hover su superfici remote, `Svg.isInteractive`, `Client` su desktop e il paint reale di `Image` non sono stati esercitati.
- Limite 10000 (web) contro 100000 (build) per `Code`/`Markdown` sopra 150000 caratteri su una superficie vera: non provato. Costruzione a mano di nodi `Svg`/`Raster`/`Image` su superfici che non hanno l'elemento: il d.ts dice "refused", non provato.
- Le stringhe `reason` di `{ isPlaced: false }` non sono state catturate (i test rispondono a `$.ui.open` da uno stub). L'ordine delle schede con più pane oltre "ordine di apertura, collocati per primi" non è documentato.
- "A repeat throws" per registrazioni identiche di `on('ui.render')`: non riprodotto con matcher diversi (nel test ha disegnato la prima registrata). Interazione specifica tra un hook interno che restituisce un albero e uno esterno che non chiama `next`: vale la regola generica della catena.
- Un pragma `@jsx` proprio nel modulo e un `import` del nome `h`: provato solo lo shadowing di `h` (hook saltato con `returned something that is not a tree element`); il pragma proprio no.
- Nel test del `Client` il contatore di `ui.message` ha dato 2 invece di 1 per un solo `pointer down` (non spiegato).
- `ToolGroup`, `ToolProgress`, `TurnDuration`, `InfoNotice`: il `requestId` viene dalla tabella web; il d.ts non lo dichiara. `AskUserQuestion.questions` è `unknown[]` con lo schema del tool non esplicitato.
- Frequenze reali di redraw non misurate; prestazioni con alberi di migliaia di nodi non misurate.
- Windows: rendering su Windows Terminal/conhost/ConPTY, grafica Kitty, larghezza dei glifi a blocchi e braille, clipboard con PowerShell: non provati. Le note della sezione 10.2 sono deduzioni e regole di file da 07.
- I nomi delle cartelle in `../esempi/base/` (`turn-band/`, `notes/`, `tool-count/`, `pulse/`) sono quelli dei plugin verificati; al momento della scrittura la cartella `../esempi/base/` era vuota, quindi il codice completo delle sezioni 13.2-13.5 è riportato qui per intero; a controllo del 2026-10-10 contiene anche `00-scheletro-minimo/` (manifest, `hooks.json`, `register.ts` e test minimi) e le quattro cartelle sono state popolate: in caso di differenza fa fede la cartella. Le ricette R1-R3 (13.6-13.8) e il Client (3.10) sono in questo documento e non hanno una cartella propria.
- Le pagine web `events.md`, `api.md`, `troubleshoot.md`, `admin.md` non sono state lette per questo ambito.
- L'API è "EARLY ACCESS": ogni dettaglio qui può cambiare tra rilasci senza preavviso; rieseguire `claude plugin validate`/`test` su ogni aggiornamento.

---

## 16. Riferimenti incrociati

| Tema | Documento |
| :- | :- |
| Panoramica, catena middleware, limiti numerici generali, superfici | [01_panoramica_architettura.md](01_panoramica_architettura.md) |
| Manifest, `hooks.json`, `types`, `userConfig` (comandi `$.command.register`, `immediate`) | [02_struttura_plugin_manifest_userconfig.md](02_struttura_plugin_manifest_userconfig.md) |
| Eventi (`ui.*`, `command.run`, `session.start`, `tool.call`, `turn.complete`), matcher, tier, budget, `next` | [03_eventi_e_catena_middleware.md](03_eventi_e_catena_middleware.md) |
| Namespace `$` (`$.ui`, `$.clock`, `$.state`, `$.store`, `$.fs`, `$.prompt`, `$.tool`) | [04_api_dollar_namespaces.md](04_api_dollar_namespaces.md) |
| `atom`, `read`, `update`, `derive`, `StateFamily`, `memberOf`, contratti `PluginState` | [06_stato_store_contratti_noun.md](06_stato_store_contratti_noun.md) |
| Test kit (`$.ui.mount`, `mock.clock`), `claude plugin validate/test`, debug log | [07_test_validazione_debug.md](07_test_validazione_debug.md) |
| Sicurezza e fail-closed (`.catch`, `$.ui.ask` come gate, `surface` non è un segnale di fiducia) | [08_sicurezza_e_governance.md](08_sicurezza_e_governance.md) |
| Packaging e distribuzione su Windows | [09_packaging_distribuzione_windows.md](09_packaging_distribuzione_windows.md) |
| Divergenze web/build, compatibilità tra versioni | [10_changelog_e_compatibilita.md](10_changelog_e_compatibilita.md) |
| Pattern avanzati e trappole (render puro, hot reload, stato) | [11_pattern_avanzati_e_pitfall.md](11_pattern_avanzati_e_pitfall.md) |
| Repository e mod di riferimento (ctx-handoff, ccseats, cctop, flightdeck) | [12_repository_e_mod_di_riferimento.md](12_repository_e_mod_di_riferimento.md) |
| Idee per mod complesse | [13_idee_per_mod_complesse.md](13_idee_per_mod_complesse.md) |
| Fonti e bibliografia | [14_fonti_e_bibliografia.md](14_fonti_e_bibliografia.md) |
| Esempi verificati (A-D) | [../esempi/base/](../esempi/base/) |
| Esempi complessi (flightdeck, policy guard, broker, orchestratore, noun) | [../esempi/02-flightdeck/](../esempi/02-flightdeck/), [../esempi/01-policy-guard/](../esempi/01-policy-guard/), [../esempi/03-tools-agents-broker/](../esempi/03-tools-agents-broker/), [../esempi/04-prompt-orchestrator/](../esempi/04-prompt-orchestrator/), [../esempi/05-noun-platform/](../esempi/05-noun-platform/) |

