# 06 - Stato, store, contratti e noun custom: `$.state`, `$.store`, `PluginState` ed `engine.create`

Versione di riferimento: Claude Code 2.1.296 (2026-10-10)

Fonti:

- `claude-code.d.ts` della build 2.1.296 (21.537 righe, prima riga "Written by Claude Code 2.1.296"), file locale `/tmp/claude-0/bundled-skills/2.1.296/d257a2c36078599ff721618fb350d59a/plugin-authoring/types/claude-code.d.ts`. Le citazioni `Lnnn` sono numeri di riga di quel file. È l'autorità per firme, tipi e limiti.
- Nella stessa cartella: `reference.md` (riga 66 per i contratti dei noun, riga 118 per lo stato) e gli esempi `examples/band-state.d.ts`, `examples/pane-state.d.ts`, `examples/band.tsx`, `examples/pane.tsx`.
- Documentazione web dei mod (stampata "as of v2.1.287"), pagine `interface` ("Keep state"), `reference`, `create`, `test`, `troubleshoot`, il manifest (`plugins-reference`) e `plugins/dependencies`, lette attraverso le note di ricerca in `appendice_note_ricerca_EN/` (`01_official_docs.md`, `02_events_and_hooks.md`, `03_dollar_api_namespaces.md` sezioni 4 e 6, `04_ui_rendering.md` sezione 7, `05_announcements_changelog_ecosystem.md`, `06_community_examples.md`).
- Prove eseguite per questo documento con `claude` 2.1.296 su Linux, in plugin usa e getta nella scratchpad con `CLAUDE_CONFIG_DIR` isolato (nulla sotto `/root/.claude/dev-mods`, nulla installato globalmente): `claude plugin validate`, `claude plugin test`, `tsc` e sessioni `claude -p --input-format stream-json --plugin-dir ...` pilotate con comandi slash. Ogni esempio di codice di questo file è un estratto contiguo di un plugin che ha superato `validate`, `tsc -p .` e `claude plugin test`.
- Repository community letti in sola lettura, solo come fonte di pattern (qui riscritti con codice proprio, nessuna riga copiata): `lorenzh/rabe`, `cablate/ctx-handoff-mod`, `hellosverre/claude-skins`, `jagreehal/autotel`, e il `mods/README.md` con il mod `telemetry` di `anthropics/claude-code`.

**Leggimi prima**

- A cosa serve: stato (`$.state`, `PluginState`), persistenza (`$.store`, 4 MiB) e noun custom con `engine.create` e contratti `.d.ts`.
- Quando leggerlo: quando una mod deve ricordare qualcosa tra hook, ricaricamenti o sessioni, o deve offrire una API ad altri plugin.
- Prerequisiti: 02 e 04. Esempio di noun: `../esempi/05-noun-platform/`.

Legenda dell'affidabilità, usata in fondo a righe e paragrafi:

| Etichetta | Significato |
| :- | :- |
| `[verificato 2.1.296]` | Riprodotto in questo ambiente con `claude` 2.1.296 (`validate`, `plugin test`, `tsc` o sessione `-p`), oppure dichiarato nel `claude-code.d.ts` / `reference.md` distribuiti con la build. Vale la build. |
| `[doc ufficiale]` | Dichiarato dalla documentazione web, dal changelog o dal repository `anthropics/claude-code`; non riprodotto qui. |
| `[dedotto]` | Conseguenza ragionata di fatti noti, oppure misura di terzi (repository community) non riprodotta. Trattare come ipotesi da provare. |

Regola di precedenza: quando la documentazione web e la build 2.1.296 divergono, vale la build, e il punto lo dichiara. Le divergenze generali sono raccolte in [10_changelog_e_compatibilita.md](./10_changelog_e_compatibilita.md). Il d.ts si dichiara "EARLY ACCESS: this surface may change between releases without notice": le firme di questo file vanno ricontrollate sul d.ts che il motore scrive accanto al proprio mod (`.claude-plugin/types/claude-code/index.d.ts`).

Limite delle prove: tutto è stato provato su Linux e con il test kit o con comandi slash in `-p`. Nessuna prova su Windows, nessuna sessione interattiva (terminale con TTY, app desktop), nessun `/resume` o `/branch` interno alla sessione (`/branch` in `-p` risponde "isn't available in this environment"). I punti che dipendono da questi casi sono marcati `[doc ufficiale]` o `[dedotto]` e raccolti nella sezione 9.

## Indice

- [In breve](#in-breve)
1. [Dove tenere un dato: confronto e regole decisionali](#1-dove-tenere-un-dato-confronto-e-regole-decisionali)
   - [1.1 Confronto](#11-confronto)
   - [1.2 Regole decisionali](#12-regole-decisionali)
   - [1.3 Pattern a due livelli](#13-pattern-a-due-livelli)
2. [`$.state`: stato di sessione, versionato e reattivo](#2-state-stato-di-sessione-versionato-e-reattivo)
   - [2.1 Modello](#21-modello)
   - [2.2 Firme esatte](#22-firme-esatte)
   - [2.3 Regole di lettura e scrittura](#23-regole-di-lettura-e-scrittura)
   - [2.4 Intercettare e riscrivere un valore (altri plugin)](#24-intercettare-e-riscrivere-un-valore-altri-plugin)
   - [2.5 Ciclo di vita e reset](#25-ciclo-di-vita-e-reset)
   - [2.6 Ripristinare lo stato da `classic.SessionStart`](#26-ripristinare-lo-stato-da-classicsessionstart)
   - [2.7 Regole statiche di `claude plugin validate` (e del caricamento)](#27-regole-statiche-di-claude-plugin-validate-e-del-caricamento)
   - [2.8 Il file contratto](#28-il-file-contratto)
   - [2.9 Esempio completo: `tally`](#29-esempio-completo-tally)
   - [2.10 Testare lo stato](#210-testare-lo-stato)
3. [Helper reattivi: `atom`, `derive`, `memberOf`, `read`, `update`, `StateFamily`](#3-helper-reattivi-atom-derive-memberof-read-update-statefamily)
   - [3.1 Firme](#31-firme)
   - [3.2 `atom`, `read`, `update`: regole](#32-atom-read-update-regole)
   - [3.3 `derive`](#33-derive)
   - [3.4 `shape`: cambiare il formato di un valore che sopravvive al reload](#34-shape-cambiare-il-formato-di-un-valore-che-sopravvive-al-reload)
   - [3.5 Famiglie: un valore per riga o per lavoratore](#35-famiglie-un-valore-per-riga-o-per-lavoratore)
   - [3.6 Pattern: lista modificabile](#36-pattern-lista-modificabile)
   - [3.7 Semantica di ridisegno e di scrittura](#37-semantica-di-ridisegno-e-di-scrittura)
4. [`$.store`: persistenza fra sessioni](#4-store-persistenza-fra-sessioni)
   - [4.1 API](#41-api)
   - [4.2 Dove vive](#42-dove-vive)
   - [4.3 Limiti e messaggi](#43-limiti-e-messaggi)
   - [4.4 Round trip JSON](#44-round-trip-json)
   - [4.5 Concorrenza fra processi](#45-concorrenza-fra-processi)
   - [4.6 Scadenza](#46-scadenza)
   - [4.7 Test](#47-test)
5. [Pattern robusti](#5-pattern-robusti)
   - [5.1 Versione dello schema e migrazioni](#51-versione-dello-schema-e-migrazioni)
   - [5.2 Compare-and-swap con `ifVersion`](#52-compare-and-swap-con-ifversion)
   - [5.3 Buffer circolare (log limitato)](#53-buffer-circolare-log-limitato)
   - [5.4 Scrittura differita (debounce)](#54-scrittura-differita-debounce)
   - [5.5 Specchio dello stato per l'handler `.catch`](#55-specchio-dello-stato-per-lhandler-catch)
   - [5.6 Sicurezza al hot reload](#56-sicurezza-al-hot-reload)
   - [5.7 Strategie di chiavi per sessioni concorrenti](#57-strategie-di-chiavi-per-sessioni-concorrenti)
6. [Noun custom: `engine.create`, contratto, `dependencies`](#6-noun-custom-enginecreate-contratto-dependencies)
   - [6.1 Quando serve un noun](#61-quando-serve-un-noun)
   - [6.2 `engine.create`: regole](#62-enginecreate-regole)
   - [6.3 Il contratto del noun](#63-il-contratto-del-noun)
   - [6.4 Regola di nome: prefisso PascalCase](#64-regola-di-nome-prefisso-pascalcase)
   - [6.5 `dependencies` e come il consumatore riceve il contratto](#65-dependencies-e-come-il-consumatore-riceve-il-contratto)
   - [6.6 Semantica delle chiamate](#66-semantica-delle-chiamate)
   - [6.7 Ordine di esecuzione](#67-ordine-di-esecuzione)
   - [6.8 Osservare o rifiutare le chiamate di un noun (auditor)](#68-osservare-o-rifiutare-le-chiamate-di-un-noun-auditor)
   - [6.9 Esempio completo: provider `ledger`, consumatore `spender`](#69-esempio-completo-provider-ledger-consumatore-spender)
   - [6.10 Test dei noun](#610-test-dei-noun)
   - [6.11 Errori tipici dei noun](#611-errori-tipici-dei-noun)
7. [`userConfig`: la terza fonte di stato](#7-userconfig-la-terza-fonte-di-stato)
   - [7.1 Confronto con le altre due fonti](#71-confronto-con-le-altre-due-fonti)
   - [7.2 Esempio: limiti letti da `options`, dati tenuti in `$.state`](#72-esempio-limiti-letti-da-options-dati-tenuti-in-state)
   - [7.3 Regole](#73-regole)
   - [7.4 Le righe di `/config` e `$.config.set`](#74-le-righe-di-config-e-configset)
8. [Trappole di stato e di persistenza](#8-trappole-di-stato-e-di-persistenza)
   - [8.1 Valori non dichiarati e riferimenti](#81-valori-non-dichiarati-e-riferimenti)
   - [8.2 Lettura, reattività e disegno](#82-lettura-reattività-e-disegno)
   - [8.3 Versioni](#83-versioni)
   - [8.4 Ciclo di vita](#84-ciclo-di-vita)
   - [8.5 Concorrenza fra sessioni e processi](#85-concorrenza-fra-sessioni-e-processi)
   - [8.6 Dimensioni, formato e durata](#86-dimensioni-formato-e-durata)
   - [8.7 Sicurezza dello stato](#87-sicurezza-dello-stato)
   - [8.8 Collaudo](#88-collaudo)
9. [Lacune e punti da verificare](#9-lacune-e-punti-da-verificare)
   - [9.1 Ambienti non provati](#91-ambienti-non-provati)
   - [9.2 Comportamenti non dichiarati o non provati](#92-comportamenti-non-dichiarati-o-non-provati)
   - [9.3 Dove la build precisa o limita la documentazione](#93-dove-la-build-precisa-o-limita-la-documentazione)
   - [9.4 Promemoria di compatibilità](#94-promemoria-di-compatibilità)
10. [Riferimenti incrociati](#10-riferimenti-incrociati)
   - [10.1 Altri file della base di conoscenza](#101-altri-file-della-base-di-conoscenza)
   - [10.2 Esempi eseguibili](#102-esempi-eseguibili)
   - [10.3 Dove cercare, per compito](#103-dove-cercare-per-compito)

---

## In breve

Regole da applicare prima di scrivere codice. I dettagli e le prove sono nelle sezioni indicate.

1. Cinque posti per un dato: variabile di modulo (si perde a ogni hot reload), `$.state` (host, sessione, reattivo), `$.store` (disco, tra le sessioni, JSON), `$.fs` (file propri), `options` di `userConfig` (scelte dell'utente, sezione 7). Un dato che il disegno legge sta in `$.state`; un dato che deve sopravvivere a `/clear` o al riavvio sta in `$.store`, e se serve anche al disegno sta in entrambi. Sezione 1.
2. Ogni valore di `$.state` è dichiarato in `interface PluginState` di un file contratto (`.d.ts`) nominato da `"types": "./types/index.d.ts"` in `plugin.json`; la chiave di primo livello è il `name` del plugin. Altrimenti `claude plugin validate` fallisce con `<plugin>.<chiave> is not declared: ...`. Sezioni 2.7 e 2.8.
3. `plugin` e `key` di ogni riferimento sono letterali, scritti nel file che li usa (`as const`). Un riferimento o un `atom` importato da un altro file, un `var` ridichiarato o riassegnato (regola dal 2.1.292), una `let` o una chiave calcolata sono rifiutati. Solo `id` di una famiglia può essere calcolato. Sezione 2.7.
4. Solo il proprietario scrive un valore. Un altro plugin lo cambia agganciando `state.set` e passando a `next` un altro `value`. Sezioni 2.3 e 2.4.
5. Mai scrivere `$.state` dentro un hook `ui.render`: la scrittura è negata e l'hook è saltato senza che `validate` lo segnali. Scrivere da `onPress`/`onSubmit`, da un altro evento o da un timer, sempre con `update($, atom, fn)`. Sezioni 2.3 e 3.2.
6. Una lettura (`read`, `$.state.get`) fatta mentre `ui.render` disegna iscrive l'istanza: ogni scrittura successiva la ridisegna senza `$.ui.invalidate`. Una variabile di modulo non ridisegna nulla. Sezione 3.7.
7. `/clear`, `/resume` e `/branch` azzerano `$.state` ai default e NON rilanciano `session.start`: il ripristino dallo store va agganciato anche a `classic.SessionStart` con `source: ['clear', 'resume', 'fork']`. Le variabili di modulo, invece, sopravvivono a `/clear`. `/clear` è provato sulla build; `/resume` e `/branch` dentro la sessione sono dati dalla documentazione e non provati (sezione 9). Sezioni 2.5 e 2.6.
8. `$.store` ha un tetto di 4 MiB (4194304 caratteri di JSON) sull'intero store, è un file condiviso da tutte le sessioni, e un `get` seguito da `set` sulla stessa chiave perde aggiornamenti tra processi. Una chiave per elemento; mai un contatore condiviso. Sezione 4.5.
9. Ogni documento nello store porta un campo di versione e passa da una funzione `migrate` che non lancia mai. Sezione 5.1.
10. Un noun custom si aggiunge in un hook `engine.create` (niente `.catch`, niente chiamate `$`, un solo hook per plugin), si tipizza con un contratto `.d.ts` autosufficiente che fonde il noun in `EngineInterface`, e chi lo usa elenca il provider in `dependencies`. Ogni metodo prende un solo argomento e restituisce una promise. Sezione 6.
11. Un'impostazione che sceglie l'utente o l'amministratore è un campo `userConfig`, non una chiave dello store. Sezione 7.
12. Nel test kit `$.store` e `$.clock` non hanno un'implementazione sotto i plugin (usare `mock.store` e `mock.clock`), e il `$` del test non ha né `state` né i noun dei plugin (leggere lo stato attraverso un comando del plugin o un disegno montato con `$.ui.mount`). Un hook saltato non fa fallire il test: leggere sempre il blocco `the engine reported` del report. Sezioni 2.10, 4.7 e 6.10.

---

## 1. Dove tenere un dato: confronto e regole decisionali

Un mod ha cinque posti dove tenere un dato. Scegliere il posto sbagliato è la causa più frequente di mod che "dimenticano", che non si ridisegnano o che perdono aggiornamenti.

### 1.1 Confronto

| Aspetto | Variabile di modulo | `$.state` | `$.store` | `$.fs` | `options` (`userConfig`) |
| :- | :- | :- | :- | :- | :- |
| Dove vive | memoria dell'ambiente del modulo | memoria dell'host, per sessione | file JSON del plugin in `<config>/plugins/store/` | file qualsiasi | `settings.json`, voce `pluginConfigs[<plugin>].options` (i campi `sensitive` nel file delle credenziali) |
| Hot reload del codice | persa | conservato | conservato | conservato | conservate; il modulo si ricarica con quelle nuove |
| `/clear` | conservata (il modulo non si ricarica) `[verificato 2.1.296]` | azzerato ai default `[verificato 2.1.296]` | conservato | conservato | conservate |
| `/resume`, `/branch` | conservata `[dedotto]` | azzerato `[doc ufficiale]` | conservato | conservato | conservate |
| Nuovo processo `claude` (anche `--continue`) | persa | vuoto `[verificato 2.1.296]` | conservato | conservato | conservate |
| Reattivo (ridisegna chi legge) | no | sì | no | no | no (ricarica il modulo) |
| Scritture concorrenti | nessun problema dentro un modulo (ma gli `await` si intrecciano) | `ifVersion` e `update` | nessuna garanzia fra processi `[verificato 2.1.296]` | nessuna garanzia; atomicità non dichiarata | non applicabile |
| Tipi | TypeScript | contratto `PluginState`, controllato da `validate` | `unknown`: validare alla lettura | stringhe (`{ base64 }` per i byte) | `userConfig` validato prima del caricamento |
| Limite | memoria | JSON; 4194304 caratteri per valore | JSON; 4194304 caratteri in tutto | 4 MiB per `read` e per `write` (oltre, la promise rigetta) | tipi `string`, `number`, `boolean`, `directory`, `file` |
| Chi scrive | il modulo | solo il plugin proprietario | solo il plugin stesso | chiunque abbia i permessi | l'utente (`/config`, settings) o l'amministratore |
| Visibile ad altri plugin | no | sì, in lettura (qualunque plugin) | no, ma gli eventi `store.*` sono hookabili | sì (è un file) | no |

Fonti: d.ts L3213-3423 (`fs`, `store`, `state`), `reference.md` riga 118, pagina web "Keep state"; le misure sono nelle sezioni 2, 4 e 7. Le celle senza etichetta discendono dalla natura del mezzo (memoria del modulo, file su disco, impostazioni) e dal d.ts.

Nota su `$.fs`: i soli membri sono `read`, `write`, `list`, `exists`, `stat` e `ancestors`; non esistono cancellazione, aggiunta in coda né rinomina (d.ts L3249-3349). `[verificato 2.1.296]`

### 1.2 Regole decisionali

- `DEC-1`. Se un hook `ui.render` (pane, banda, riga di trascrizione) mostra il dato o deve reagire ai suoi cambi, il dato sta in `$.state`. La lettura durante il disegno iscrive l'istanza: nessuna chiamata a `$.ui.invalidate`. `[verificato 2.1.296]`
- `DEC-2`. Se il dato deve sopravvivere a `/clear`, `/resume`, `/branch` o al riavvio, va in `$.store`. Se serve anche al disegno, va in entrambi (pattern a due livelli, 1.3). `[doc ufficiale]`
- `DEC-3`. Se è una scelta dell'utente o dell'amministratore (soglia, modalità, cartella), è un campo `userConfig` e non una chiave di `$.store`: compare in `/config`, è validato prima del caricamento e un amministratore lo gestisce con `pluginConfigs` (sezione 7). Se invece il mod stesso la cambia a runtime da un proprio pannello, è `$.store` (più `$.state` per il disegno). `[dedotto]`
- `DEC-4`. Una variabile di modulo è ammessa solo per: handle di `Timer`, cache ricostruibili, memoizzazioni, specchio per un `.catch` (5.5). Mai come unica fonte di verità: sopravvive a `/clear` mentre `$.state` no, quindi può divergere da esso, e si perde a ogni hot reload. `[verificato 2.1.296]`
- `DEC-5`. `$.fs` è per file con vita e formato propri (dati da dare ad altri strumenti, contenuti molto più grandi di qualche centinaio di KiB). Non usarlo per aggirare i 4 MiB dello store senza motivo: manca ogni operazione oltre lettura e scrittura intera. `[doc ufficiale]`
- `DEC-6`. Un dato condiviso fra sessioni contemporanee può stare solo in `$.store` (lo stato è per sessione), con chiavi per elemento o per sessione (5.7), mai con un contatore unico. `[verificato 2.1.296]`
- `DEC-7`. Ciò che un altro plugin deve poter leggere senza chiamarti: `$.state` + contratto + `dependencies`. Ciò che deve poterti chiedere (azione, validazione, controllo del chiamante): noun custom (sezione 6). `[doc ufficiale]`

### 1.3 Pattern a due livelli

1. A ogni cambiamento scrivere prima `$.state` (il disegno reagisce subito), poi `$.store` (diretto o con debounce, 5.4).
2. All'avvio e dopo `/clear`, `/resume`, `/branch` copiare `$.store` verso `$.state` (2.6).
3. Mai l'inverso come sorgente: la verità durevole è lo store; lo stato è la sua vista reattiva per la sessione. `[dedotto]`

Un esempio completo e verificato dei due livelli è in 2.6, 5.1 e 5.4 (plugin `memo`).

## 2. `$.state`: stato di sessione, versionato e reattivo

### 2.1 Modello

- Valori nominati tenuti dall'host per la sessione. Ognuno ha una `version` intera: `0` se mai scritto, in aumento a ogni scrittura riuscita (vedi ST-10 sul valore assoluto). `[verificato 2.1.296]`
- Indirizzo del valore: `{ plugin, key }`, più `id` per le famiglie (3.5). `plugin` è il campo `name` di `plugin.json` (per un plugin caricato con `--plugin-dir` è il nome senza `@inline`). `[verificato 2.1.296]`
- Dati JSON semplici. Il valore subisce un round trip JSON: `Date` diventa stringa ISO, `NaN` diventa `null`, `Map` e `Set` diventano `{}`. `undefined` e le funzioni sono rifiutati. `[verificato 2.1.296]`
- Un valore può pesare al massimo 4194304 caratteri di testo JSON. `[verificato 2.1.296]`
- Qualunque plugin legge qualunque valore dichiarato; solo il proprietario scrive. `[verificato 2.1.296]`
- Sopravvive all'hot reload del codice del plugin; non sopravvive alla sessione né a `/clear`, `/resume`, `/branch`. `[doc ufficiale]`; `[verificato 2.1.296]` per `/clear`.
- Non esistono `delete` né un elenco delle chiavi: l'API ha solo `get` e `set`. Per "cancellare" si scrive il valore di default. `[verificato 2.1.296]` (d.ts L3391-3424)

### 2.2 Firme esatte

```ts
// d.ts L3391-3424 (CoreEngineInterface['state']), forma abbreviata
state: {
  get: <P extends keyof PluginState & string, K extends keyof PluginState[P] & string>(
    ref: StateRef<P, K>) => Promise<StateRead<StateValue<P, K>>>
  set: <P extends keyof PluginState & string, K extends keyof PluginState[P] & string>(
    ref: StateRef<P, K>, value: StateValue<P, K>, options?: StateSetOptions)
    => Promise<StateSetResult>
}
type StateRead<T> = { value: T | undefined; version: number }
type StateSetOptions = { ifVersion?: number }
type StateSetResult = { isSet: true; version: number } | { isSet: false; version: number }
// Un valore normale vuole `id?: undefined`; una famiglia (StateFamily) vuole `id: string`.
type StateRef<P, K> = { readonly plugin: P; readonly key: K } & (family ? { readonly id: string } : { readonly id?: undefined })
```

`[verificato 2.1.296]` (d.ts L3407, L3423, L12046-12103).

### 2.3 Regole di lettura e scrittura

- `ST-1`. `get` di un valore mai scritto risponde `{ value: undefined, version: 0 }`. `atom` e `read` lo mascherano con `initial` (3.2). `[verificato 2.1.296]`
- `ST-2`. `set` senza `ifVersion` atterra sempre. Con `ifVersion` atterra solo se la versione corrente è uguale; altrimenti risponde `{ isSet: false, version: <corrente> }` e non cambia nulla (non rigetta). `[verificato 2.1.296]`
- `ST-3`. Ogni `get` dello stesso dispatch legge lo stesso istante, qualunque cosa venga scritta nel frattempo. `[doc ufficiale]` (d.ts L3396)
- `ST-4`. Una scrittura di un plugin che non è il proprietario viene rifiutata (la promise rigetta): `pit: state.set: denied: other owns that value and only its owner writes it (to change what is written, hook other's state.set and rewrite e.value) (host check)`. `[verificato 2.1.296]`
- `ST-5`. Una scrittura mentre un hook `ui.render` sta disegnando è rifiutata e l'hook è saltato (il motore disegna il suo): `pit: state.set: denied: it was made while ui.render is being dispatched, and drawing is pure (a render hook reads state and returns a tree; write from a handler such as onPress, or from another event) (host check)`; nel report del test compare come `pit's ui.render hook was skipped: ...`. `claude plugin validate` NON lo segnala. `[verificato 2.1.296]`
- `ST-6`. Una lettura fatta durante il disegno sottoscrive l'istanza: una scrittura successiva la ridisegna alla frequenza di redraw. `[verificato 2.1.296]` in un test con `$.ui.mount`; la frequenza è `[doc ufficiale]` (d.ts L2357-2359).
- `ST-7`. Con più scritture contemporanee usare `update` (3.2), mai `get` + `set` senza `ifVersion`: 20 incrementi paralleli con `update` danno 20; con `get`/`set` nudi ne sopravvive 1. `[verificato 2.1.296]`
- `ST-8`. Messaggi di rifiuto per valori non validi: `$.state.set: value is not JSON data (undefined)`, `... (a function)`, `$.state.set: the value is 5242882 characters, over the 4194304 limit` (con il nome del plugin come prefisso). `[verificato 2.1.296]`
- `ST-9`. `plugin` e `key` devono essere letterali nel sorgente; solo `id` può essere calcolato (2.7). `[verificato 2.1.296]`
- `ST-10`. Dopo un reset (`/clear`) il valore è assente (`value: undefined`, `version: 0`) ma il contatore interno dell'host non riparte: in una prova, dopo due scritture (versione 2), un `/clear`, un `get` che dà versione 0 e una scrittura con `ifVersion: 0` (atterra: `isSet: true`), la versione risulta 3, non 1. Quindi il valore assoluto della versione non ha significato: usarlo solo come gettone da passare a `ifVersion`. `[verificato 2.1.296]`

### 2.4 Intercettare e riscrivere un valore (altri plugin)

Un plugin che non possiede un valore lo cambia agganciando `state.set` con un matcher su `plugin` e `key` e passando a `next` un altro `value`. Può anche cambiare ciò che i lettori vedono agganciando `state.get`. Il proprietario è il plugin `tally` della sezione 2.9; il plugin `clamp` dichiara `"dependencies": ["tally"]` e riceve il contratto di `tally` in `.claude-plugin/types/tally/index.d.ts` (6.5). `[verificato 2.1.296]`

```ts
import type { Register } from 'claude-code'

export const register: Register = on => {
  // tally owns tally.total; clamp may only change what travels through the writes and reads.
  on('state.set', { plugin: 'tally', key: 'total' }, ($, e, next) =>
    next({ ...e, value: Math.min(e.value, 100) }))

  on('state.get', { plugin: 'tally', key: 'total' }, async ($, e, next) => {
    const answer = await next(e)
    return answer.deny === undefined ? { value: { ...answer.value, value: 0 } } : answer
  })
}
```

Il test del plugin `clamp` monta un plugin `tally` in linea che scrive `500` e uno stub `on('state.set')` sotto i plugin: lo stub vede `100`. `tsc -p .` e `validate` sono puliti. `[verificato 2.1.296]`

- `plugin`, `key` e `id` sono identità e restano fissati; solo `value` si riscrive. `e.previous` e `e.ifVersion` sono in sola lettura. `[doc ufficiale]` (d.ts L12068-12070)
- Il risultato di un hook `state.get` ha la forma degli op event: `{ value: { value, version } }` oppure `{ deny }`; per `state.set` è `{ value: { isSet, version } }` oppure `{ deny }` (tsc rifiuta un `{ value: true }` nudo). `[verificato 2.1.296]`
- Un valore con `shape` viaggia come `{ shape, value }`: chi lo riscrive deve conservare la busta (3.4). `[verificato 2.1.296]`
- Un `{ deny }` restituito dopo che `next(e)` è stato atteso fa fallire l'hook (riportato per nome) e lo salta. `[doc ufficiale]` (d.ts L7128, changelog 2.1.292)
- Una chiamata di un plugin attraversa la stessa catena con il solo hook chiamante saltato: un plugin che aggancia il proprio `state.set` non vede le proprie scritture. `[doc ufficiale]` (d.ts L4707-4709)
- Conseguenza di sicurezza: qualunque plugin installato può alterare in transito i valori di stato altrui, sia in scrittura sia in lettura (nel test `strict-shell` un plugin `forcer` ha fatto leggere `isStrict = true` e il guard ha negato `Bash`). Per valori che decidono una policy non usare `$.state` come sola fonte; vedi [08_sicurezza_e_governance.md](./08_sicurezza_e_governance.md). `[verificato 2.1.296]`

### 2.5 Ciclo di vita e reset

| Evento | `$.state` | Variabili di modulo | `$.store` | Hook che scattano | Etichetta |
| :- | :- | :- | :- | :- | :- |
| Avvio normale | vuoto | nuove | conservato | `classic.SessionStart` con `source: 'startup'`, poi `session.start` | `[verificato 2.1.296]` |
| Avvio con `--continue` o `--resume` (nuovo processo) | vuoto | nuove | conservato | `classic.SessionStart` con `source: 'resume'`, poi `session.start` | `[verificato 2.1.296]` |
| `/clear` | azzerato ai default (ST-10) | conservate | conservato | `session.end` con `reason: 'clear'`, poi `classic.SessionStart` con `source: 'clear'`; NON `session.start` | `[verificato 2.1.296]` |
| `/resume` o `/branch` dentro la sessione | azzerato | conservate | conservato | `classic.SessionStart` con `source: 'resume'` o `'fork'` (`/branch` riporta `fork`); non `session.start` | `[doc ufficiale]` |
| Compattazione | conservato | conservate | conservato | `classic.SessionStart` con `source: 'compact'` | `[doc ufficiale]` |
| Hot reload (salvataggio nella cartella osservata, `/reload-plugins`, cambio di `options` in `/config`) | conservato | perse: `register` riparte, i timer del vecchio ambiente sono scartati | conservato | `session.start` di nuovo, per i moduli ricaricati | `[doc ufficiale]` (reference.md r.72-73, d.ts L4331-4341) |

Il valore di `source` ammesso è `'startup' | 'resume' | 'clear' | 'compact' | 'fork'` (d.ts L11651-11656). Il test kit parte sempre con i default, "che è come `/clear` li lascia" `[doc ufficiale]`; in una prova ogni test ha anche variabili di modulo nuove. `[verificato 2.1.296]`

Misura che prova la divergenza dopo `/clear`: un comando `/tick` che incrementa sia una `let` di modulo sia un atom risponde `module=1 state=1`, `module=2 state=2`, e dopo `/clear` `module=3 state=1`. `[verificato 2.1.296]` Il d.ts descrive `session.start` così: scatta una volta per processo per ogni plugin caricato, poi una volta per ogni caricamento nuovo di quel plugin ("never `/clear`"); la ricarica riguarda "changed modules only; all if one hooks `engine.create`/`plugin.register`". `[doc ufficiale]` (d.ts L4331-4336)

### 2.6 Ripristinare lo stato da `classic.SessionStart`

Dopo `/clear`, `/resume` e `/branch` `session.start` non scatta: il ripristino va agganciato anche a `classic.SessionStart`, filtrato su `source`, altrimenti il disegno mostra i default e il primo salvataggio li scrive sopra lo store.

```ts
// Estratto del plugin verificato "memo": `restore` è una funzione al livello alto del file,
// l'unico posto dove `$` può essere passato (2.7).
async function restore($: EngineInterface, isForced: boolean) {
  // session.start also fires again after a hot reload, when the state is newer than the disk.
  if (!isForced && (await $.state.get(notesRef)).version > 0) return
  const saved = migrate(await $.store.get(KEY))     // migrate: vedi 5.1
  await update($, notes, () => saved.notes)
  await update($, seq, () => saved.seq)
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {         // avvio e reload
    await restore($, false)
    return next(e)
  })
  on('classic.SessionStart', { source: ['clear', 'resume', 'fork'] }, async ($, e, next) => {
    await restore($, true)                             // /clear, /resume, /branch
    return next(e)
  })
}
```

- Il ripristino deve essere idempotente: con `--continue` scattano sia `classic.SessionStart` (`resume`) sia `session.start`, in quest'ordine. `[verificato 2.1.296]`
- In un hook `classic.SessionStart` il plugin è il proprietario e può chiamare `$.state.set`. `[verificato 2.1.296]`
- Le variabili di modulo (specchi, cache) vanno azzerate nello stesso hook, perché sopravvivono a `/clear`. `[verificato 2.1.296]`
- `session.end` con `reason: 'clear'` scatta prima del reset: è l'ultimo posto per scaricare scritture in sospeso nello store (5.4). Tenere l'hook breve (tutti gli hook `session.end` insieme hanno 1,5 secondi). `[verificato 2.1.296]`
- Il parametro `isForced` distingue i due casi: dopo un hot reload `session.start` arriva con lo stato già popolato (e più recente del disco), quindi non va sovrascritto (5.6); dopo `/clear` lo stato è stato azzerato e il ripristino è dovuto. `[verificato 2.1.296]` nel test kit.
- Nel test: `await $.classic.SessionStart({ source: 'clear' })` più uno stub di fondo `on('classic.SessionStart', () => ({}))`; senza stub il kit risponde `no implementation for classic.SessionStart`. `[verificato 2.1.296]`
- `claude plugin validate` elenca l'hook come `gating hook without .catch: classic.SessionStart{source=clear|resume|fork}`: è una constatazione, non un avviso.

### 2.7 Regole statiche di `claude plugin validate` (e del caricamento)

Il modulo è letto staticamente prima di caricarsi. Le stesse regole valgono a `claude plugin validate`, a `claude plugin test` e al caricamento. I messaggi sono troncati a circa 300 caratteri con `... [+N chars]`. `[verificato 2.1.296]`

| Regola | Messaggio (parte iniziale) | Correzione |
| :- | :- | :- |
| Ogni chiave letta o scritta è dichiarata nel contratto | `kv.nope is not declared: the manifest's types contract must name it in interface PluginState { kv: { nope: ... } }` | Aggiungere la chiave a `interface PluginState` (2.8); senza `types` nel manifest l'errore è lo stesso |
| Si scrive solo un valore proprio | `$.state.set refers to other.n, which other owns: only a value's owner writes it (to change what is written, hook other's state.set and rewrite e.value)` | Agganciare `state.set` del proprietario (2.4). Verificato per un valore dichiarato nel contratto del plugin stesso |
| `plugin` e `key` sono stringhe letterali, in un oggetto scritto alla chiamata o in una `const` dello stesso file | `$.state.get takes a reference whose plugin and key are string literals ({ plugin: "p", key: "k" }, written there or in a const of this file; only id may be computed), so the values a modul... [+186 chars]` | `const ref = { plugin: 'p', key: 'k' } as const` nello stesso file. Vale anche per una chiave calcolata e per un riferimento in una `let` |
| Un `var` riassegnato (regola dal 2.1.292) | `the var ref, read for a $.state reference, is assigned here, so the value it names cannot be listed. Leave it unassigned, or write the reference at the call` | `const`, oppure scrivere il riferimento alla chiamata |
| Un `var` ridichiarato (regola dal 2.1.292) | `the var ref, read for a $.state reference, is declared here too, so the value it names cannot be listed. Declare it once` | Dichiarare una sola volta, meglio `const` |
| Un atom o un riferimento importato da un altro file | `the state library's read takes a source the scan can read: a reference whose plugin and key are string literals, or what atom, memberOf or derive (imported from "claude-code") made of one, written there or in a const of this file ...` | Scrivere `atom(...)` e i riferimenti nello stesso file che li usa (stesso testo per `update`) |
| `$` passato a una funzione importata | `$ is passed to "bump", imported from "./helper": $ is followed only into a function declared in this same file, never across an import` | Mettere la funzione nello stesso file |
| `$` passato a una funzione annidata (dentro `register` o altra funzione) | `$ is passed to "saveSoon", which is not a function declared at the top of this file (a function declaration, or a const bound to one); $ is followed nowhere else` | Spostare la funzione al livello alto del file |
| `$` assegnato a un nome | `$ itself is bound to a name (bound, passed, spread, returned or read); $ is always spelled $.noun.event(...) at the call site` | Scrivere sempre `$.noun.metodo(...)` |
| Due hook sullo stesso evento senza matcher | `on("session.start") is registered twice without a matcher; the first is at ...` | Un solo hook, oppure un matcher diverso per ciascuno |

Note:

- La regola del `var` è del changelog 2.1.292 (i moduli che leggono `$.state` tramite un `var` di primo livello ridichiarato o riassegnato sono rifiutati); la 2.1.295 ha migliorato il testo dell'errore. Un `var` dichiarato una sola volta e mai riassegnato passa (provato con `var ref = {...} as const` e `var count = atom(...)`): il consiglio resta `const`. `[doc ufficiale]` e `[verificato 2.1.296]`
- Un contratto rifiutato (riga `types: ...`) trascina a cascata errori `kv.n is not declared` nel modulo: correggere prima il contratto. `[verificato 2.1.296]`
- Il report di `validate` elenca le chiamate seguite dentro le funzioni dello stesso file: `calls: $.clock.after (via saveSoon), $.store.get (via restore), ...`. `[verificato 2.1.296]`
- Le righe di report sono `state writes: <plugin>.<key>, ...` e `state reads: ...`. Per valori di altri plugin la riga è `state of other plugins, not checked (run validate in a session with them enabled): ledger.entries` e non è un errore. `[verificato 2.1.296]`
- Conseguenza di struttura: i riferimenti e gli `atom` vanno in cima al file che li usa; i file di supporto sono funzioni pure che ricevono valori, non `$`. Lo stesso vincolo spiega l'architettura "nucleo puro + un `register` adattatore" dei repository community (vedi [02_struttura_plugin_manifest_userconfig.md](./02_struttura_plugin_manifest_userconfig.md), sezione 7). `[verificato 2.1.296]`
- Una famiglia usata senza `id` è un errore di `tsc`, non di `validate`: `Property 'id' is missing in type ...`. `[verificato 2.1.296]`

### 2.8 Il file contratto

Il contratto dichiara i valori di `$.state` del plugin. È un file `.d.ts` nominato nel manifest.

Manifest:

```json
{
  "name": "tally",
  "version": "0.1.0",
  "description": "Counts the tool calls of the session and shows the top three in a pane",
  "author": { "name": "example" },
  "types": "./types/index.d.ts"
}
```

Regole del file e del campo `types`:

- Il percorso inizia con `./` e il file esiste: `types: Invalid string: must start with "./"`, `types: Path not found: ./types/missing.d.ts. The runtime loader will report this as a load failure.` `[verificato 2.1.296]`
- Il contratto è autosufficiente e contiene solo tipi: `types: line 1: \`import\` reaches outside the file; the contract must be self-contained (no import, export ... from, require or reference)`; `types: line 1: \`export\` at the top level is followed by \`type\` or \`interface\`: a contract exports types and nothing else`; `types: the contract holds code that would run (\`export const KBC_DEFAULT = 1;\`); a contract is types only`. Anche `export {}` è rifiutato. `[verificato 2.1.296]`
- Può essere un file senza alcun `export` (solo `declare module`) oppure esportare `type`/`interface`. `[verificato 2.1.296]`
- Dentro `declare module 'claude-code' { ... }` sono già in scope, senza import, `StateFamily` e `Shaped`. `[verificato 2.1.296]`
- La chiave di primo livello di `PluginState` è il `name` del plugin (tra apici se ha il trattino: `'turn-band'`). Dichiarare chiavi di altri nomi non dà errore a `validate`, ma nessuno può scriverle: non farlo. `[verificato 2.1.296]`
- I tipi devono essere compatibili con il JSON: niente `Date`, `Map`, `Set`, funzioni, campi `undefined` obbligatori. Il compilatore non lo impone; il runtime rifiuta o degrada (2.1). `[verificato 2.1.296]`
- Un contratto salvato con BOM UTF-8 e fine riga CRLF (come fanno molti editor Windows) è accettato da `validate`, anche con un commento e un `export type` in testa. Provato solo su Linux. `[verificato 2.1.296]`
- Il modulo hook importa i tipi dal contratto con `import type { X } from '../types'` (percorso relativo a `hooks/`). `[verificato 2.1.296]`
- `tsconfig.json` con `"include": [".claude-plugin/types", "hooks", "types", "tests"]`; `.claude-plugin/types/claude-code/index.d.ts` lo scrive il motore. Il d.ts richiede TypeScript 5.4 o successivo. `[doc ufficiale]`

Contratto minimo dell'esempio distribuito `turn-band` (`examples/band-state.d.ts`, 7 righe):

```ts
export type Turn = { seconds: number; tools: number }
declare module 'claude-code' {
  interface PluginState {
    'turn-band': { last: Turn | null; isHidden: boolean }
  }
}
```

Leggere lo stato di un altro plugin: elencarlo in `dependencies` nel manifest di chi legge; il motore posa il contratto del provider in `.claude-plugin/types/<plugin>/index.d.ts` (6.5). Dove il motore non lo scrive (nelle prove: `validate`, `plugin test`, `claude -p` senza osservazione della cartella) aggiungere la cartella `types` del provider all'`include` di tsconfig. `[verificato 2.1.296]`

### 2.9 Esempio completo: `tally`

Struttura: `.claude-plugin/plugin.json` (sopra), `hooks/hooks.json` con `{ "modules": ["./register.tsx"] }`, `types/index.d.ts`, `hooks/register.tsx`, `tests/register.test.ts`.

`types/index.d.ts`:

```ts
export type TallyCounts = Record<string, number>

declare module 'claude-code' {
  interface PluginState {
    tally: {
      total: number
      byTool: TallyCounts
    }
  }
}
```

`hooks/register.tsx` (36 righe):

```tsx
import { atom, derive, read, update } from 'claude-code'
import type { Register } from 'claude-code'
import type { TallyCounts } from '../types'

const total = atom({ plugin: 'tally', key: 'total' } as const, 0)
const byTool = atom({ plugin: 'tally', key: 'byTool' } as const, {} as TallyCounts)
const top = derive([byTool], counts =>
  Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, 3))

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({ name: 'tally', description: 'Open the tally pane' })
    return next(e)
  })
  on('command.run', { command: 'tally' }, async $ => {
    await $.ui.open({ id: 'tally', title: 'Tally' })
    return { text: 'Tally pane opened.' }
  })
  on('tool.call', async ($, e, next) => {
    const name = String(e.tool)
    await update($, total, n => n + 1)
    await update($, byTool, m => ({ ...m, [name]: (m[name] ?? 0) + 1 }))
    return next(e)
  })
  on('ui.render', { component: 'Pane', requestId: 'tally' }, async ($, e) => {
    const n = await read($, total) // queste due letture sottoscrivono il pane:
    const best = await read($, top) // una scrittura successiva lo ridisegna, senza $.ui.invalidate
    const { Box, Text } = $.ui.resolve(e)
    return (
      <Box flexDirection="column" width={e.props.bodyColumns}>
        <Text>{n} tool calls</Text>
        {best.map(([name, c]) => <Text dimColor>{name}: {c}</Text>)}
      </Box>
    )
  })
}
```

`tests/register.test.ts`:

```ts
import { expect, test } from 'claude-code/testing'

const PANE = { title: 'Tally', isFocused: false, bodyColumns: 40, placement: 'inline', scroll: { offset: 0, bodyRows: 6 }, view: {} } as const

test('tally: every tool call redraws the pane that reads the counters', async ($, on) => {
  on('tool.call', () => ({ result: 'ok' }) as never)
  const ui = await $.ui.mount({ plugin: 'tally', surface: 'terminal', component: 'Pane', requestId: 'tally', props: PANE })
  expect(await ui.find({ type: 'Text', text: '0 tool calls' })).toBeDefined()
  await $.tool.call({ tool: 'Bash', command: 'ls' } as never)
  await $.tool.call({ tool: 'Bash', command: 'pwd' } as never)
  await $.tool.call({ tool: 'Read', file_path: '/x' } as never)
  expect(await ui.find({ type: 'Text', text: '3 tool calls' })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: 'Bash: 2' })).toBeDefined()
  await ui.unmount()
})
```

Esito misurato: `validate` stampa `types ./types/index.d.ts declares state: tally.total, tally.byTool`, `calls: $.command.register, $.state.get, $.state.set, $.ui.open, $.ui.resolve`, `state writes: tally.byTool, tally.total`, `state reads: tally.byTool, tally.total` e `Validation passed`; `tsc -p .` pulito; `claude plugin test`: 1 pass. `[verificato 2.1.296]`

### 2.10 Testare lo stato

- Il `$` del corpo di un test non ha il noun `state` (né i noun dei plugin): `$.state.get(...)` risponde `TypeError: undefined is not an object (evaluating '$.state.get')`. Gli hook del plugin, invece, hanno il loro `$.state`. Per osservare lo stato: un comando del plugin che lo stampa, oppure un disegno montato con `$.ui.mount` e interrogato con `ui.find` (come nel test di `tally`). `[verificato 2.1.296]`
- Ogni test parte con lo stato ai default e con variabili di modulo nuove. `[verificato 2.1.296]`
- Per simulare un guasto dell'host o forzare una lettura: stub `on('state.get', ...)` e `on('state.set', ...)` nel test; stanno sotto i plugin e rispondono al posto dell'host. La forma della risposta è `{ value: { value, version } }` per `get` e `{ value: { isSet, version } }` per `set`. `[verificato 2.1.296]`
- Un plugin in linea (`{ plugins: [...] }`) che scrive un valore del proprietario serve a provare un hook `state.set` di terzi (esempio `clamp` in 2.4). Il suo codice è serializzato: non può usare variabili del file di test (6.10). `[verificato 2.1.296]`
- Una scrittura nel render appare solo nel blocco `the engine reported` del report, non come errore del test (2.3, ST-5). `[verificato 2.1.296]`

## 3. Helper reattivi: `atom`, `derive`, `memberOf`, `read`, `update`, `StateFamily`

I cinque helper sono valori reali esportati da `'claude-code'` (non solo tipi): `import { atom, derive, memberOf, read, update } from 'claude-code'`. Non chiamano l'host da soli: `read` e `update` chiamano `$.state.get` e `$.state.set` con il `$` che ricevono. `[verificato 2.1.296]`

### 3.1 Firme

| Helper | Firma (d.ts) | Che cosa fa |
| :- | :- | :- |
| `atom` | `atom(ref, initial)` e `atom(ref, initial, { shape })` restituiscono `Atom<T>` (L714-717) | Descrizione immutabile `{ ref, initial, shape? }`. Pura: non scrive e non legge nulla. `initial` è solo la risposta di `read` finché nessuno ha scritto. |
| `derive` | `derive(sources, compute)` restituisce `Derived<T>` (L3757) | Valore calcolato da atom e riferimenti, in cache per versione: `compute` rigira solo se una sorgente ha cambiato versione. La cache è del plugin e si perde con il reload del codice. |
| `memberOf` | `memberOf(family, e)` (L6049) | Il membro di una famiglia per l'istanza che si sta disegnando, con chiave `e.requestId`. Su un atom di famiglia restituisce l'atom del membro; su un riferimento restituisce il riferimento con `id`. |
| `read` | `read($, source)` restituisce `Promise<T>` (L9292) | Una `$.state.get` per valore. Con `Atom` e `Derived` mai `undefined`; con un riferimento nudo `T \| undefined`. Durante un `ui.render` sottoscrive il disegno. |
| `update` | `update($, target, change)` restituisce `Promise<T>` (L14593) | Legge, applica `change` nell'ambiente del plugin, scrive con `ifVersion` e riprova se manca. Risolve con il valore scritto. |

Tipi di supporto, tutti da `'claude-code'`:

```ts
// d.ts L694-702, L3736-3746, L11841-11844, L12004, L12017-12019 (estratti)
export type Atom<T> = { readonly ref: StateAddress; readonly initial: T; readonly shape?: string }
export type Derived<T> = {
  readonly sources: readonly (Atom<unknown> | StateAddress)[]
  readonly compute: (...values: never[]) => T
}
export type Shaped<T> = { shape: string; value: T }
export type StateDollar = Pick<CoreEngineInterface, 'state'>   // ciò che read e update chiedono di $
export type StateFamily<T> = { readonly byId: T }              // marcatore nel registro: nessun valore ha questa forma
```

`$.state.get` e `$.state.set` sono usabili anche direttamente (2.2). Gli helper esistono per tre ragioni: mascherare `undefined` con `initial`, rendere sicura la scrittura concorrente (`update`) e dare un nome unico a un valore. `[verificato 2.1.296]`

### 3.2 `atom`, `read`, `update`: regole

- `HLP-1`. Dichiarare l'atom in cima al file che lo usa, con `plugin` e `key` letterali: `const total = atom({ plugin: 'tally', key: 'total' } as const, 0)`. Per `atom` il compilatore accetta anche la forma senza `as const` (quella degli esempi web); per un riferimento nudo (`const ref = { plugin: 'sv', key: 'n' }`) passato a `$.state.get` serve `as const`, altrimenti `tsc` dà `TS2345 ... Type 'string' is not assignable to type '"sv"'`. Usare sempre `as const`. Un atom importato da un altro file è rifiutato dalla scansione (2.7). `[verificato 2.1.296]`
- `HLP-2`. `initial` non viene scritto: finché nessuno scrive, `$.state.get` risponde `{ value: undefined, version: 0 }` e `read` risponde `initial`. Una scrittura dello stesso valore incrementa comunque la versione (`set(ref, 5)` due volte: versioni 1 e 2; una `update` che restituisce 5: versione 3). `[verificato 2.1.296]`
- `HLP-3`. `change` di `update` gira nell'ambiente del plugin e può girare più volte (riprova dopo un mancato `ifVersion`): deve essere pura, senza effetti, e ricavare il nuovo valore solo dal suo argomento. `[doc ufficiale]` (descrizione di `UpdateFunction`); la conseguenza "più volte" è `[dedotto]`.
- `HLP-4`. Da una closure (`onPress`, `onSubmit`, `onInput`) scrivere sempre con `update($, atom, v => ...)`, mai con `$.state.set(ref, valoreCatturatoAlDisegno + 1)`: con due pressioni prima del ridisegno la seconda sovrascrive la prima. `[doc ufficiale]` (reference.md r.118); misura in ST-7 (20 incrementi paralleli: 20 con `update`, 1 con `get`/`set` nudi). `[verificato 2.1.296]`
- `HLP-5`. `update` risolve con il valore scritto, non con la versione. Per un id che non si ripete mai: `const id = await update($, seq, n => n + 1)`. `[verificato 2.1.296]` (plugin `todos`)
- `HLP-6`. Due `update` su due atom diversi sono due scritture distinte: un lettore può vedere lo stato a metà. Scegliere l'ordine in modo che lo stato intermedio sia valido (prima il contatore `seq`, poi l'elemento) oppure tenere i due dati in un solo valore. `[dedotto]`
- `HLP-7`. `read` dentro un hook `ui.render` sottoscrive; dentro un handler o un altro evento no. Per decidere cosa mostrare leggere nel render, per decidere cosa scrivere leggere (o usare `update`) nell'handler. `[verificato 2.1.296]`
- `HLP-8`. `read($, atom)` ritorna `initial` per un valore assente, non per un `null` scritto. Se `null` è un valore legittimo del contratto, tipizzarlo (`T | null`) e non usare `initial` per distinguerlo. `[dedotto]`
- `HLP-9`. Il numero massimo di tentativi di `update` non è dichiarato dal d.ts. Per una contesa alta o una scrittura che deve fallire in modo esplicito usare `get` + `set` con `ifVersion` e un limite proprio (5.2). `[doc ufficiale]` (lacuna dichiarata)

### 3.3 `derive`

```ts
const byTool = atom({ plugin: 'tally', key: 'byTool' } as const, {} as TallyCounts)
const top = derive([byTool], counts =>
  Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, 3))
// nel render: const best = await read($, top)   // sottoscrive il disegno a byTool
```

- Le sorgenti sono atom o riferimenti (il tipo `Derived.sources` dice `Atom<unknown> | StateAddress`); `compute` riceve i valori nell'ordine delle sorgenti. `[doc ufficiale]`
- `read` di un `Derived` rigira `compute` solo se la versione di una sorgente è cambiata; leggerlo durante il disegno sottoscrive a tutte le sorgenti. `[doc ufficiale]`
- Un `Derived` si legge, non si scrive: non è un valore dell'host, non compare in `PluginState` né in `validate`. `update($, top, () => 1)` non compila (`tsc`, con `@ts-expect-error` soddisfatto). `[verificato 2.1.296]`
- Non annidare `derive` dentro `derive` e non passare un `Derived` come sorgente: il tipo non lo prevede. Se serve, ricomporre le sorgenti. `[dedotto]`
- La scansione di `validate` accetta un `derive` solo se è scritto nel file che lo usa (stesso vincolo di `atom`). `[verificato 2.1.296]`

### 3.4 `shape`: cambiare il formato di un valore che sopravvive al reload

`$.state` sopravvive al reload del codice. Se la nuova versione del codice intende il valore in modo diverso, legge i dati vecchi con il formato vecchio. `shape` è l'etichetta che lo evita. `[doc ufficiale]` (`AtomOptions`, d.ts L726-740)

```ts
// types/index.d.ts: la chiave si dichiara Shaped<T>
export type GridCell = { row: number; col: number }
declare module 'claude-code' {
  interface PluginState { grid: { cells: Shaped<GridCell[]> } }
}
// codice: terzo argomento di atom; l'atom legge e prende T (non la busta)
const v1 = atom({ plugin: 'grid', key: 'cells' } as const, [] as GridCell[], { shape: 'v1' })
// una versione successiva del codice nomina 'v2' per la stessa chiave: i dati scritti da 'v1' le risultano assenti
```

- Sul filo (hook `state.set`) il valore viaggia nella busta `{ shape, value }`: `{"plugin":"grid","key":"cells","value":{"shape":"v1","value":[{"row":0,"col":0}]},"ifVersion":0}`. Un plugin che riscrive questo valore intercettando deve conservare la busta. `[verificato 2.1.296]`
- Un valore memorizzato con un'altra etichetta si legge come assente: in una prova, dopo due scritture con `shape: 'v1'`, la lettura con `shape: 'v1'` dà 2 elementi e quella con `shape: 'v2'` dà il valore iniziale (0 elementi). Alzare l'etichetta (`'v2'`) quando cambia il significato del dato. `[verificato 2.1.296]`
- Un atom con `shape` per una chiave dichiarata senza `Shaped<T>` non compila (`ShapedValue` vale `never`). `[doc ufficiale]`
- `shape` risolve il caso "reload nella stessa sessione". Per il dato su disco serve la migrazione di schema dello store (5.1). Sono due cose diverse. `[dedotto]`

### 3.5 Famiglie: un valore per riga o per lavoratore

Una chiave `StateFamily<T>` contiene un valore di tipo `T` per ogni `id` (uno per riga disegnata, per agente). Il riferimento alla famiglia nel registro non è un valore: serve sempre un `id`. `[doc ufficiale]` (d.ts L12007-12019)

Contratto (`types/index.d.ts`), 5 righe:

```ts
declare module 'claude-code' {
  interface PluginState {
    fam: { isOpen: StateFamily<boolean> }
  }
}
```

Hook verificato, 19 righe:

```tsx
import { atom, memberOf, read, update } from 'claude-code'
import type { Register } from 'claude-code'

const isOpen = atom({ plugin: 'fam', key: 'isOpen' } as const, false) // la famiglia: senza id

export const register: Register = on => {
  on('ui.render', { component: 'ToolUse', props: { tool: 'Bash' } }, async ($, e, next) => {
    const row = await next(e)
    const open = await read($, memberOf(isOpen, e))            // il membro di questa riga
    const { Box, Text, Button } = $.ui.resolve(e)
    return (
      <Box flexDirection="column">
        {row}
        <Button key="toggle" plain label={open ? 'hide' : 'show'}
          onPress={() => update($, memberOf(isOpen, e), v => !v)} />
        {open ? <Text dimColor>details for {e.requestId}</Text> : null}
      </Box>
    )
  })
}
```

- `memberOf(family, e)` usa `e.requestId`: per una riga `ToolUse` è il `tool_use_id`, per un pane l'`id` passato a `$.ui.open`. Due righe hanno due membri indipendenti (il test monta `tu1` e `tu2`, preme su `tu1` e `tu2` resta chiuso). `[verificato 2.1.296]`
- Scrivere un riferimento a mano: aggiungere `id` con uno spread, `{ ...isOpenRef, id }`; solo `id` può essere calcolato, `plugin` e `key` restano letterali. `[doc ufficiale]` (reference.md r.118)
- Un riferimento a famiglia senza `id` è un errore di `tsc`: `Property 'id' is missing in type ...`. `[verificato 2.1.296]`
- Non esiste la cancellazione: i membri scritti restano per tutta la sessione. Scrivere un membro solo quando l'utente agisce (mai durante il disegno, è vietato comunque) e non riempire la famiglia con valori di default. `[dedotto]`
- Una famiglia è per i valori che si disegnano. I dati che devono sopravvivere (note per riga) vanno in `$.store` con una chiave per riga (5.7). `[dedotto]`

### 3.6 Pattern: lista modificabile

Regole che il plugin `todos` rispetta e che si applicano a ogni lista:

- `LST-1`. Un contatore `seq` in un atom separato assegna id stabili e mai riusati, anche dopo le cancellazioni. Gli indici di array cambiano e fanno colpire la riga sbagliata. `[verificato 2.1.296]`
- `LST-2`. Ogni bottone ha una `key` derivata dall'id (`done:3`, `del:3`), unica nel pane. `[verificato 2.1.296]`
- `LST-3`. La lista è limitata a ogni scrittura (`.slice(-MAX)`, 5.3).
- `LST-4`. `Input` non esiste sulla superficie `mobile`: ramo di sola lettura per `e.surface === 'mobile'`. Dettagli degli elementi in [05_ui_rendering.md](./05_ui_rendering.md). `[verificato 2.1.296]` (`tsc` rifiuta l'`Input` su `mobile`)
- `LST-5`. Le scritture stanno solo in `onSubmit` e `onPress`, mai nel corpo del render.

Contratto: `todos: { items: TodoItem[]; seq: number }` con `type TodoItem = { id: number; text: string; isDone: boolean }`. Hook `ui.render` (27 righe, estratto del plugin che ha superato `validate`, `tsc` e test):

```tsx
const items = atom({ plugin: 'todos', key: 'items' } as const, [] as TodoItem[])
const seq = atom({ plugin: 'todos', key: 'seq' } as const, 0)
const MAX = 200

on('ui.render', { component: 'Pane', requestId: 'todos' }, async ($, e) => {
  const list = await read($, items)
  if (e.surface === 'mobile') {
    const { Box, Text } = $.ui.resolve(e) // mobile has no Input: a read-only list
    return <Box flexDirection="column">{list.map(t => <Text>{t.text}</Text>)}</Box>
  }
  const { Box, Text, Button, Input } = $.ui.resolve(e)
  return (
    <Box flexDirection="column" width={e.props.bodyColumns}>
      <Input key="new" label="Todo" submitLabel="add" value="" autoFocus
        onSubmit={async text => {
          if (!text.trim()) return
          const id = await update($, seq, n => n + 1) // ids never repeat, even after deletes
          await update($, items, all => [...all, { id, text: text.trim(), isDone: false }].slice(-MAX))
        }} />
      {list.map(t => (
        <Box columnGap={1}>
          <Button key={`done:${t.id}`} plain label={t.isDone ? '[x]' : '[ ]'}
            onPress={() => update($, items, all => all.map(x => (x.id === t.id ? { ...x, isDone: !x.isDone } : x)))} />
          <Text wrap="truncate-end" dimColor={t.isDone}>{t.text}</Text>
          <Button key={`del:${t.id}`} plain label="x"
            onPress={() => update($, items, all => all.filter(x => x.id !== t.id))} />
        </Box>
      ))}
    </Box>
  )
})
```

Test: `ui.input({ key: 'new', text })`, `ui.press({ key: 'del:1' })`, `ui.find({ key: 'done:3', type: 'Button' })`; dopo aver cancellato la riga 1 e aggiunto una terza nota, la pressione su `done:3` colpisce la terza nota. `[verificato 2.1.296]`

### 3.7 Semantica di ridisegno e di scrittura

| Fatto | Etichetta |
| :- | :- |
| Una lettura (`$.state.get`, `read`) fatta mentre un `ui.render` disegna sottoscrive quell'istanza. | `[verificato 2.1.296]` |
| Una scrittura ridisegna esattamente i lettori; nessuna chiamata a `$.ui.invalidate`. | `[verificato 2.1.296]` |
| Una variabile di modulo che cambia non ridisegna nulla: in una prova, dopo `module += 1` il pane mostrava ancora `module=0`; dopo `$.ui.invalidate('ui.render')` mostrava `module=1`. | `[verificato 2.1.296]` |
| `$.ui.invalidate` è limitato a 10 al secondo (30 nel terminale per pane, banda espansa e hint del prompt); le richieste vicine si fondono. Che il ridisegno da scrittura di stato usi lo stesso limite è `[dedotto]`. | `[doc ufficiale]` (d.ts L2357-2359) |
| Scrivere durante il disegno è negato (ST-5): l'hook è saltato, il motore disegna il suo. | `[verificato 2.1.296]` |
| Una scrittura dello stesso valore incrementa comunque la versione (misurato); che ridisegni i lettori è `[dedotto]`: evitare scritture inutili nei cicli. | `[verificato 2.1.296]` per la versione |
| Solo la lettura fatta mentre un `ui.render` disegna sottoscrive; una lettura in un handler o in un altro evento no. | `[doc ufficiale]` (d.ts L3384-3391) |
| Nel test, `ui.unmount()` chiude l'istanza montata con `$.ui.mount`. | `[verificato 2.1.296]` |

Regola pratica: tenere in `$.state` solo ciò che il disegno legge. Un contatore interno che nessun render legge non deve stare in `$.state` (provoca versioni inutili) ma in una variabile di modulo (DEC-4) o nello store. Il disegno vero e proprio (elementi, riquadri, bande) è in [05_ui_rendering.md](./05_ui_rendering.md).

## 4. `$.store`: persistenza fra sessioni

### 4.1 API

```ts
// d.ts L3351-3381 (CoreEngineInterface['store'])
store: {
  get: (key: string) => Promise<unknown>           // il valore, o undefined se la chiave non c'è
  set: (key: string, value: unknown) => Promise<void> // value deve essere dato JSON
  delete: (key: string) => Promise<void>
  keys: () => Promise<string[]>                    // in ordine di inserimento
}
```

- Lo store è per plugin: un plugin non vede le chiavi di un altro. `[doc ufficiale]`
- Gli eventi `store.get`, `store.set`, `store.delete` e `store.keys` esistono e sono hookabili (argomenti `{ key }`, `{ key, value }`, `{ key }`, nessuno): un altro plugin li vede e li può rifiutare. Nel test kit si stubbano con `on('store.get', ...)`. `[doc ufficiale]` (d.ts L7094-7116)
- I valori tornano come `unknown`: validare sempre alla lettura (5.1). Un file toccato a mano o scritto da una versione più vecchia del plugin è un input non fidato. `[dedotto]`

### 4.2 Dove vive

| Aspetto | Valore | Etichetta |
| :- | :- | :- |
| File | `<config>/plugins/store/<plugin>_inline-<hash>.json` per un plugin caricato con `--plugin-dir` (esempio: `stp_inline-433de87137ca.json`) | `[verificato 2.1.296]` |
| Cartella e permessi | `plugins/store` con modo `0700`, il file con `0600` (su Linux) | `[verificato 2.1.296]` |
| Formato | oggetto JSON indentato `{ "chiave": valore }` | `[verificato 2.1.296]` |
| Cartella di configurazione | `~/.claude`; `CLAUDE_CONFIG_DIR` la sposta (usato in tutte le prove) | `[doc ufficiale]`; `[verificato 2.1.296]` per `CLAUDE_CONFIG_DIR` |
| Su Windows | `%USERPROFILE%\.claude\plugins\store\` | `[dedotto]` |
| Nome del file per un plugin installato da marketplace | non osservato: il suffisso `inline-<hash>` è specifico di `--plugin-dir` | `[dedotto]` |
| Condivisione | un solo file per plugin, condiviso da tutte le sessioni e da tutti i processi `claude` della macchina che eseguono il mod | `[doc ufficiale]` (web) e `[verificato 2.1.296]` |

### 4.3 Limiti e messaggi

| Condizione | Esito | Etichetta |
| :- | :- | :- |
| Totale dello store oltre 4194304 caratteri di testo JSON | `set` rigetta: `stp@inline: $.store.set: the store would be 5000088 characters, over the 4194304 limit` (il numero varia) | `[verificato 2.1.296]` |
| Il limite è sull'intero store, non sul valore | due valori da 2,5 milioni di caratteri: il primo passa, il secondo rigetta; riscrivere il primo piccolo libera spazio | `[verificato 2.1.296]` |
| Funzione | `stp: $.store.set: value is not JSON data (a function)` | `[verificato 2.1.296]` |
| Ciclo | `stp: $.store.set: value is not JSON data (JSON.stringify cannot serialize cyclic structures.)` | `[verificato 2.1.296]` |
| `undefined` come valore | `stp: $.store.set: value is not JSON data (undefined)` | `[verificato 2.1.296]` |
| Chiave non impostata | `get` risponde `undefined` | `[doc ufficiale]` |

Nota: il prefisso del messaggio è il nome del plugin (`stp@inline` per l'errore del limite, `stp` per gli altri): non confrontare il testo intero, cercare la parte finale.

### 4.4 Round trip JSON

`get` restituisce `JSON.parse(JSON.stringify(valore))`: un `Date` diventa la stringa ISO, un campo `undefined` sparisce, `NaN` diventa `null`, `Map` e `Set` diventano `{}`. Misurato con un oggetto `{ d: new Date(0), n: NaN, m: new Map([[1, 2]]), s: new Set([1]), u: undefined, k: 1 }`, che torna come `{"d":"1970-01-01T00:00:00.000Z","n":null,"m":{},"s":{},"k":1}`. `[doc ufficiale]` (d.ts L3375-3379) e `[verificato 2.1.296]`

Regola: scrivere solo tipi già JSON (numeri, stringhe, booleani, array, oggetti semplici, `null`). Convertire a mano date (`toISOString()`) e insiemi (`[...set]`). `[doc ufficiale]`

### 4.5 Concorrenza fra processi

Lo store è un file scritto per intero. Non esiste blocco fra processi. Misure (due processi `claude -p` contemporanei, comandi slash locali, stesso `CLAUDE_CONFIG_DIR`):

| Prova | Esito | Etichetta |
| :- | :- | :- |
| Due processi, ognuno 150 `set` su chiavi distinte (`a:0..149`, `b:0..149`) | restano 300 chiavi su 300 | `[verificato 2.1.296]`, due prove: non è una garanzia |
| Due processi, 100 incrementi ciascuno della stessa chiave con `get` + `set` | il contatore finale è 176 su 200 (in una prova precedente 179) | `[verificato 2.1.296]` |
| Due processi, 150 round: chiavi distinte intatte, contatore condiviso a 180-190 su 300 | stesso quadro | `[dedotto]` (README del mod community `ctx-handoff-mod`, non riprodotto qui) |

Regole:

- `STO-1`. Chiavi distinte per elemento o per sessione: il caso sicuro (5.7). `[doc ufficiale]` (web: "one key per item")
- `STO-2`. Un contatore condiviso, una lista unica o qualunque `get` + modifica + `set` della stessa chiave da sessioni diverse perde aggiornamenti. Non ripararlo con un retry: non esiste una versione da confrontare nello store. `[verificato 2.1.296]`
- `STO-3`. Se serve un dato condiviso modificabile da più sessioni, tenerlo come insieme di chiavi (una per elemento, con id univoco) e ricostruire la vista leggendo `keys()`. Per la coerenza forte serve un processo unico (`$.process.spawn` di un helper) o un file con un protocollo proprio, fuori dallo scopo di questo file. `[dedotto]`
- `STO-4`. Dentro un processo, più hook dello stesso modulo che fanno `get` + `set` della stessa chiave si possono intrecciare (sono asincroni): serializzare con una promise in coda o usare `$.state` come fonte e salvare in blocco (5.4). `[dedotto]`
- `STO-5`. Su Windows la scrittura concorrente di un file può fallire con un errore del sistema operativo invece di perdere un valore in silenzio: gestire il rigetto di `set` con un nuovo tentativo limitato. `[dedotto]` (non provato su Windows)

### 4.6 Scadenza

- Il file dello store scade quando nessuna sessione lo legge o lo scrive per `cleanupPeriodDays` (impostazione di `settings.json`, default 30, minimo 1, `0` fallisce la validazione). Il valore predefinito e il minimo sono dichiarati dalla documentazione di `claude-directory`, non riletti qui. `[doc ufficiale]`
- Per un mod scritto da Claude in `dev-mods` scade anche la cartella della sessione; per tenere il mod copiarlo fuori. Vedi [09_packaging_distribuzione_windows.md](./09_packaging_distribuzione_windows.md). `[doc ufficiale]`
- Un dato che deve durare più a lungo (archivio, cronologia) non va nello store ma in un file con `$.fs` (DEC-5) in una cartella scelta dall'utente. `[dedotto]`

### 4.7 Test

Nel test kit `$.store` non ha un'implementazione sotto i plugin: o si usa `mock.store` o si stubbano gli eventi.

```ts
import { expect, mock, test } from 'claude-code/testing'

test('store: letto con la forma vecchia, scritto con quella nuova', async ($, on) => {
  const writes: unknown[] = []
  on('store.get', () => ({ value: { v: 1, titles: ['milk'] } }))                 // stub di lettura
  on('store.set', (_$, e) => { writes.push(e.value); return { value: undefined } }) // stub di scrittura
  // ... eseguire i comandi del plugin, poi: expect(writes).toEqual([...])
})
```

- `mock.store(on, entries?)` risponde a `get`, `set`, `delete` e `keys` da un oggetto in memoria con le chiavi iniziali date: comodo quando il test non vuole ispezionare ogni scrittura. `[doc ufficiale]` (d.ts L15462-15469); `[verificato 2.1.296]` nel test `memo`.
- Non combinare `mock.store` con un proprio `on('store.set')`: il kit registra già l'evento e il secondo dà `on("store.set") registered twice`. Scegliere uno dei due. `[verificato 2.1.296]`
- `mock.clock(on)` serve per i debounce: `await clock.advance(1000)` fa scattare i `$.clock.after`. `[verificato 2.1.296]`
- Senza `mock.store` né stub, la chiamata a `$.store.*` non fa fallire il test: l'hook che l'ha fatta è saltato e il motivo compare solo nel blocco `the engine reported` del report, per esempio `memo's classic.SessionStart hook was skipped: memo: no implementation for store.get`. Lo stesso per l'orologio: `memo: $.clock.after refused: no implementation for clock.after`. Un test può quindi passare con un ripristino mai avvenuto: asserire sempre sul risultato, e leggere quel blocco quando qualcosa non torna. `[verificato 2.1.296]`

## 5. Pattern robusti

Tutti gli estratti di questa sezione vengono da plugin che hanno superato `claude plugin validate`, `tsc -p .` e `claude plugin test`: `memo` (5.1, 5.4, 5.6), `claim` (5.2), `ring` (5.3), `strict-shell` (5.5). Il modulo `register.ts` completo di `memo` è composto dai frammenti di 2.6, 5.1 e 5.4.

### 5.1 Versione dello schema e migrazioni

Ogni documento nello store porta la propria versione. Il codice che lo legge non si fida di nulla: può essere assente, di una versione vecchia, di una più nuova o danneggiato.

Regole:

- `SCH-1`. Il documento ha un campo `v` (intero) al livello alto: `{ v: 2, seq: 4, notes: [...] }`. `[dedotto]` (convenzione; il motore non impone nulla)
- `SCH-2`. Una sola funzione pura `migrate(raw: unknown)` al livello alto del file, che accetta qualunque valore e restituisce sempre la forma corrente. Non lancia mai. Le funzioni di supporto che non ricevono `$` possono stare ovunque; quelle che lo ricevono, nello stesso file (2.7). `[verificato 2.1.296]`
- `SCH-3`. Si migra in lettura e si scrive solo la versione corrente (migrazione pigra). Non riscrivere lo store all'avvio solo per migrare. `[dedotto]`
- `SCH-4`. Un documento con `v` più alto di quello che il codice conosce (si è tornati a una versione vecchia del mod) non va azzerato e poi salvato: la `migrate` qui sotto restituisce il vuoto per le forme che non conosce, e il salvataggio successivo cancellerebbe i dati nuovi. Se il mod può essere declassato, `migrate` deve segnalarlo (un campo `isReadOnly`) e `save` deve rifiutare di scrivere in quel caso. `[dedotto]`
- `SCH-5`. Una chiave per dato indipendente: una migrazione che tocca una chiave non rischia le altre e ogni scrittura riscrive meno JSON. `[dedotto]`
- `SCH-6`. Il test legge un documento vecchio da uno stub di `store.get` e verifica il documento che esce da `store.set`. `[verificato 2.1.296]`
- `SCH-7`. Non confondere le due migrazioni: `shape` (3.4) protegge `$.state` dal reload del codice nella stessa sessione; `v` + `migrate` protegge i dati su disco fra una versione del mod e l'altra. `[dedotto]`

```ts
// Contratto del documento (types/index.d.ts) e migrazione; v1 e v2 sono i soli formati noti.
export type MemoNote = { id: number; text: string }
export type MemoStored = { v: 2; seq: number; notes: MemoNote[] }

function migrate(raw: unknown): MemoStored {
  const o = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>
  if (o.v === 2 && Array.isArray(o.notes) && typeof o.seq === 'number') return o as MemoStored
  if (o.v === 1 && Array.isArray(o.titles)) {
    const list = (o.titles as unknown[]).map((t, i) => ({ id: i + 1, text: String(t) }))
    return { v: 2, seq: list.length, notes: list }
  }
  return { v: 2, seq: 0, notes: [] }
}
```

Test (estratto): lo stub restituisce `{ v: 1, titles: ['milk', 'eggs'] }`, il plugin aggiunge `bread` e `jam`, e dopo `await clock.advance(1000)` c'è una sola scrittura `{ v: 2, seq: 4, notes: [4 note con id 1..4] }`. `[verificato 2.1.296]`

### 5.2 Compare-and-swap con `ifVersion`

`$.state.set(ref, value, { ifVersion })` scrive solo se la versione corrente è quella attesa; altrimenti risponde `{ isSet: false, version }` senza cambiare nulla e senza rigettare. Una chiave mai scritta (o azzerata da `/clear`) è alla versione 0: `ifVersion: 0` significa "scrivi solo se nessuno ha ancora scritto". `[verificato 2.1.296]`

Quando usarlo al posto di `update`: quando la decisione dipende dal valore letto e può essere "no" (il primo che arriva vince, prenotazione di una risorsa), o quando serve un limite di tentativi proprio (HLP-9).

```ts
const owner = { plugin: 'claim', key: 'owner' } as const
const seq = { plugin: 'claim', key: 'seq' } as const

async function claim($: EngineInterface, who: string) {
  const { value, version } = await $.state.get(owner)
  if (value !== undefined && value !== null) return value === who
  const done = await $.state.set(owner, who, { ifVersion: version })
  return done.isSet // false: someone else won between get and set
}

async function next($: EngineInterface) {  // contatore con tentativi limitati
  for (let attempt = 0; attempt < 5; attempt++) {
    const { value = 0, version } = await $.state.get(seq)
    if ((await $.state.set(seq, value + 1, { ifVersion: version })).isSet) return value + 1
  }
  throw new Error('seq: too many concurrent writers')
}
```

Contratto: `claim: { owner: string | null; seq: number }`. Con tre `claim` in parallelo vince esattamente uno (`1 winner`), e tre `next` in parallelo danno `1,2,3`. `[verificato 2.1.296]`

- `CAS-1`. `ifVersion` esiste solo per `$.state`. `$.store.set(key, value)` non ha opzioni e nessuna versione: nessun compare-and-swap fra processi (4.5). `[doc ufficiale]` (d.ts L3365-3380)
- `CAS-2`. Il perdente non deve ripetere alla cieca: riprovare solo se la decisione resta valida dopo aver riletto, e con un tetto di tentativi. `[dedotto]`
- `CAS-3`. Le funzioni `claim` e `next` ricevono `$` e stanno al livello alto del file (2.7). Il parametro si tipizza `EngineInterface`. `[verificato 2.1.296]`
- `CAS-4`. Altri plugin possono intercettare `state.set` e cambiare `value` ma non `ifVersion` (sola lettura): il CAS resta valido, il valore scritto può non essere il tuo (2.4). `[verificato 2.1.296]`
- `CAS-5`. Il CAS di `$.state` protegge le scritture concorrenti dentro una sessione (più hook, più timer, più pressioni). Non protegge fra sessioni, perché ogni sessione ha il proprio stato. `[dedotto]`

### 5.3 Buffer circolare (log limitato)

Qualunque lista che cresce con l'uso (log, cronologia, eventi) ha un tetto, per conteggio e per dimensione. Il tetto per conteggio da solo non basta: cinquecento righe da 4000 caratteri sono 2 MB.

```ts
const rows = atom({ plugin: 'ring', key: 'rows' } as const, [] as RingRow[])
const MAX_ROWS = 50
const BUDGET = 20_000 // characters of JSON kept; the whole store allows 4194304

// Bounded by count first, then by size: drop the oldest tenth until it fits.
function trim(all: RingRow[]): RingRow[] {
  let out = all.slice(-MAX_ROWS)
  while (out.length > 1 && JSON.stringify(out).length > BUDGET) out = out.slice(Math.ceil(out.length / 10))
  return out
}

// in un hook:
const at = await $.clock.now()
const kept = await update($, rows, all => trim([...all, { at, text: e.args }]))
```

Test: 70 righe brevi danno `50 rows`; 10 righe da 4000 caratteri danno un totale sotto 20000 caratteri e non svuotano il buffer. `[verificato 2.1.296]`

- `RING-1`. Applicare `trim` dentro il `change` di `update`, così il tetto vale a ogni scrittura anche con scritture concorrenti. `[verificato 2.1.296]`
- `RING-2`. Il budget in caratteri è calcolato su `JSON.stringify` perché il limite del motore è in caratteri di testo JSON (2.1, 4.3). `[verificato 2.1.296]`
- `RING-3`. Nello store il tetto vale per tutte le chiavi insieme (4194304 caratteri): se più strutture condividono lo store, dare a ciascuna un budget e sommarli sotto il limite con margine. `[verificato 2.1.296]`
- `RING-4`. Per un registro grande e persistente, segmentare: una chiave per segmento (`log:0001`, `log:0002`), si scrive solo l'ultimo e si cancellano i vecchi con `$.store.delete` quando il totale supera il budget. Ogni scrittura riscrive comunque il file intero dello store: tenerlo piccolo. `[dedotto]`
- `RING-5`. Il costo di `JSON.stringify` a ogni append è O(n): con un budget di qualche decina di KiB non pesa; con un budget di MiB misurare. `[dedotto]`

### 5.4 Scrittura differita (debounce)

Scrivere lo store a ogni modifica rallenta l'hook e riscrive l'intero file. Pattern: lo stato (`$.state`) cambia subito, lo store si aggiorna una volta sola dopo un breve silenzio e di nuovo alla chiusura della sessione.

```ts
// Module scope: reset by a reload, which also cancels the wait this timer stands for.
let timer: Timer | undefined

async function save($: EngineInterface) {
  timer = undefined
  const doc: MemoStored = { v: 2, seq: await read($, seq), notes: await read($, notes) }
  await $.store.set(KEY, doc)
}

function saveSoon($: EngineInterface) {
  timer ??= $.clock.after(1000, () => void save($))
}

// negli hook:
//   on('command.run', ...)  -> dopo update(...): saveSoon($)
//   on('session.end', async ($, e, next) => { timer?.cancel(); await save($); return next(e) })
```

- `DEB-1`. `save`, `saveSoon` e `timer` stanno al livello alto del file: `saveSoon($)` dentro `register` è rifiutata da `validate` (`$ is passed to "saveSoon", which is not a function declared at the top of this file ...`). `[verificato 2.1.296]`
- `DEB-2`. `$.clock.after(ms, fn)` restituisce un `Timer` con `cancel()`. In ogni test usare `mock.clock(on)`; senza, la chiamata è rifiutata (`no implementation for clock.after`). `[verificato 2.1.296]`
- `DEB-3`. Svuotare alla fine: `session.end` scatta anche per `/clear` (`reason: 'clear'`) e a `-p` terminato. Tutti gli hook `session.end` insieme hanno 1,5 secondi: salvare soltanto, niente altro. `[doc ufficiale]` (web reference, Limits)
- `DEB-4`. Un reload del codice cancella il timer: una scrittura in attesa va persa. Tenere il ritardo corto (un secondo o meno) e scrivere subito i dati che l'utente non perdona. Lo stato resta (5.6). `[doc ufficiale]` (reference.md r.72-73); la conseguenza è `[dedotto]`
- `DEB-5`. Il timer vive in una variabile di modulo e sopravvive a `/clear`: dopo `/clear` un salvataggio in attesa scriverebbe lo stato azzerato sullo store. Annullare il timer nell'hook che ripristina da `classic.SessionStart` con `source: 'clear'`, oppure dentro `session.end` (che scatta prima del reset, come nel frammento). `[verificato 2.1.296]` per `session.end` prima del reset; il resto `[dedotto]`
- `DEB-6`. Un `save` in volo e uno nuovo possono sovrapporsi: serializzare con una promise in coda se `save` è lento. `[dedotto]`

### 5.5 Specchio dello stato per l'handler `.catch`

Un hook che protegge (nega un tool, un comando) è scritto `on(...).catch(($, e, next) => next.called ? next(e) : { deny: 'why' })`. L'handler `.catch` ha un secondo di grazia, e quando è chiamato per re-entry le sue chiamate `$` rigettano; inoltre il motivo del guasto può essere proprio la lettura dello stato. `[doc ufficiale]` (d.ts L1171-1177, L5118-5124). Quindi l'handler decide da `e` e da una copia locale dell'ultimo valore noto, cioè lo specchio.

```ts
const isStrict = atom({ plugin: 'strict-shell', key: 'isStrict' } as const, false)
const WHY = 'strict-shell: the shell is off while strict mode is on'

export const register: Register = on => {
  // Last value read from $.state. A .catch handler may not be able to await a $ call,
  // so it decides from this copy and from e alone.
  let mirror = false

  on('command.run', { command: 'strict' }, async ($, e) => {
    const next = e.args.trim() !== 'off'
    await update($, isStrict, () => next)
    mirror = next
    return { text: `strict mode ${next ? 'on' : 'off'}` }
  })

  on('tool.call', async ($, e, next) => {
    mirror = await read($, isStrict)
    return mirror && e.tool === 'Bash' ? { deny: WHY } : next(e)
  }).catch(($, e, next) => (next.called ? next(e) : mirror && e.tool === 'Bash' ? { deny: WHY } : next(e)))
}
```

Test: uno stub `on('state.get', (_$, e, next) => { if (isDown) throw new Error('host unavailable'); return next(e) })`. Con modalità attiva e lettura guasta, `Bash` è comunque negato e `Read` passa. `[verificato 2.1.296]`

Regole:

- `MIR-1`. Aggiornare lo specchio in due punti: dopo ogni lettura riuscita e dopo ogni scrittura propria. `[verificato 2.1.296]`
- `MIR-2`. `.catch` deve decidere dal solo `e` più lo specchio. Se la decisione richiede una chiamata `$`, avvolgerla in `try` e trattare il rigetto come rifiuto. `[doc ufficiale]` (reference.md r.79)
- `MIR-3`. Il valore iniziale dello specchio è una scelta di sicurezza: `false` (qui) lascia passare finché non è stata fatta una lettura; per un guard che deve negare nel dubbio partire da `true`, oppure inizializzarlo in `session.start`. `[dedotto]`
- `MIR-4`. Lo specchio è una variabile di modulo (DEC-4): si perde a ogni reload e sopravvive a `/clear`. Azzerarlo o riallinearlo nell'hook di `classic.SessionStart` per `clear`, `resume` e `fork`. `[verificato 2.1.296]`
- `MIR-5`. Se una decisione sull'accesso dipende dal valore, ricordare che qualunque plugin può riscrivere ciò che il lettore vede agganciando `state.get` (2.4). Per policy che non devono poter essere forzate non usare `$.state` come sola fonte ([08_sicurezza_e_governance.md](./08_sicurezza_e_governance.md)). `[verificato 2.1.296]`
- `MIR-6`. `.catch` è ammesso su ogni hook tranne `engine.create`, dove è vietato e un guasto fa fallire il caricamento (6.2). Una seconda `.catch` sulla stessa registrazione, o una `.catch` dopo che `register` è tornato, lancia. `[verificato 2.1.296]` (d.ts L9324-9347)

### 5.6 Sicurezza al hot reload

Il codice si ricarica a ogni salvataggio nella cartella osservata, a `/reload-plugins` e quando cambia una `option` in `/config`. Cosa succede: `register` riparte in un ambiente nuovo, le variabili di modulo tornano ai valori iniziali, i timer dell'ambiente precedente sono scartati, `session.start` scatta di nuovo per quel modulo, `engine.create` rigira per quel plugin. `$.state` e `$.store` restano. `[doc ufficiale]` (reference.md r.72-73, d.ts L3909-3912, L4331-4336)

Checklist:

- `HOT-1`. Il ripristino in `session.start` non deve sovrascrivere uno stato più recente: dopo un reload `session.start` arriva con lo stato già popolato. Proteggere con la versione: se `(await $.state.get(ref)).version > 0`, non ripristinare. `[verificato 2.1.296]` nel test kit (secondo `$.session.start`); l'equivalenza con il reload vero è `[dedotto]`.
- `HOT-2`. Il ripristino da `classic.SessionStart` per `clear`, `resume` e `fork` è invece forzato: lo stato è stato azzerato (versione 0), quindi il confronto sulla versione non si applica. `[verificato 2.1.296]`
- `HOT-3`. Niente dato di verità in variabili di modulo (DEC-4).
- `HOT-4`. Scritture differite perse al reload: DEB-4.
- `HOT-5`. Registrazioni fatte in `session.start` (comandi, pane) vengono rifatte a ogni reload: devono tollerare di essere ripetute. `[dedotto]`
- `HOT-6`. Se il formato di un valore di `$.state` cambia fra due versioni del codice: alzare `shape` (3.4), altrimenti il codice nuovo legge dati vecchi. `[doc ufficiale]`
- `HOT-7`. Un reload durante un `update` in corso: l'operazione dell'ambiente vecchio può non completarsi. Le scritture dovrebbero essere idempotenti. `[dedotto]`
- `HOT-8`. Un noun custom (6) è riaggiunto da `engine.create` a ogni ricarica del provider. Il d.ts descrive il `session.start` della ricarica con "changed modules only; all if one hooks `engine.create`/`plugin.register`": un consumatore deve tollerare di essere ricaricato insieme al provider (a chi si riferisca "one" è `[dedotto]`). `[doc ufficiale]` (d.ts L4331-4336)

Variante di `restore` con la protezione (frammento di 2.6, plugin `memo` con test: dopo `memo a`, un secondo `$.session.start` e `memo b` danno `3 notes`; senza la protezione danno `2 notes`, cioè lo stato nuovo è stato sovrascritto con lo store vecchio). `[verificato 2.1.296]`

### 5.7 Strategie di chiavi per sessioni concorrenti

Lo store è condiviso fra tutte le sessioni; lo stato no. Scegliere la forma della chiave in base a chi deve leggere:

| Necessità | Forma della chiave | Note |
| :- | :- | :- |
| Dato privato della sessione che sopravvive a `/clear` e al riavvio con `--continue` | `session:<id>` con `id` da `$.session.id()` (nome del file di trascrizione) | L'id cambia con una sessione nuova; per `/clear` e `/resume` non misurato `[dedotto]` |
| Impostazione dell'utente uguale per tutte le sessioni | una chiave fissa (`prefs`), scritta raramente, letta all'avvio | Due sessioni che la modificano insieme: vince l'ultima scrittura. Accettabile per preferenze |
| Elenco condiviso che cresce (cronologia, coda) | una chiave per elemento: `item:<id univoco>`; vista ricostruita con `keys()` | Id univoco senza contatore condiviso: tempo + parte casuale (`${now}-${random}`) `[verificato 2.1.296]` nel plugin `ledger` |
| Contatore globale | non nello store. Per sessione: contatore in `$.state`. Per la macchina: una chiave per sessione e somma in lettura | Il read-modify-write di una chiave comune perde aggiornamenti (4.5) |
| Dato legato a una cartella o repository | `repo:<hash del percorso>` | Percorsi Windows: normalizzare maiuscole e separatori prima dell'hash `[dedotto]` |
| Dato da far scadere | campo `updatedAt` nel valore + pulizia in `session.start` che cancella le chiavi vecchie | Lo store non ha TTL per chiave; la scadenza del file è quella di `cleanupPeriodDays` |

Id univoco per una chiave per elemento, senza contatore condiviso (dal plugin `ledger`, 6.9):

```ts
const id = `${await $.clock.now()}-${Math.random().toString(36).slice(2, 8)}`
```

`Math.random` non è un generatore sicuro: basta per l'unicità pratica, non per un segreto. `[dedotto]`

## 6. Noun custom: `engine.create`, contratto, `dependencies`

Un plugin aggiunge a `$` un namespace proprio (un noun, per esempio `$.ledger`) per offrire ad altri plugin un'API tipizzata. Tutti gli estratti sono di plugin che hanno superato `claude plugin validate`, `tsc -p .` e `claude plugin test`; l'esempio completo è in 6.9. Un esempio più grande (provider `vault-provider`, consumatore `vault-consumer`) è in [../esempi/05-noun-platform](../esempi/05-noun-platform).

### 6.1 Quando serve un noun

| Se un altro plugin deve... | Strumento | Perché |
| :- | :- | :- |
| leggere un valore senza chiamarti | `$.state` + contratto + `dependencies` (2.8) | lettura diretta, tipizzata, reattiva |
| chiederti un'azione, una validazione o un calcolo | noun custom | la chiamata attraversa la catena: può essere osservata, rifiutata, sostituita da altri plugin |
| essere avvisato di qualcosa che è successo | un evento che esiste già ([03_eventi_e_catena_middleware.md](./03_eventi_e_catena_middleware.md)) o un noun con un metodo di notifica | evitare un noun solo per notificare |
| condividere un dato con la sola persistenza | `$.store` (nessun altro plugin lo legge) | lo store è per plugin (4.1) |

Regola `DEC-7` (sezione 1): lo stato per leggere, il noun per chiedere. Un noun è un impegno di compatibilità: i consumatori dipendono dalle sue firme ([10_changelog_e_compatibilita.md](./10_changelog_e_compatibilita.md)). `[doc ufficiale]`

Come funziona, in breve: il plugin registra un hook `engine.create` che costruisce `$` e vi aggiunge un oggetto di funzioni; ogni funzione dell'oggetto diventa un evento `<noun>.<metodo>` agganciabile; il lavoro vero lo fanno gli hook su quegli eventi, perché solo un hook riceve il `$` del plugin. `[verificato 2.1.296]`

### 6.2 `engine.create`: regole

Forma (post-ordine: prima si chiama `next`, poi si aggiunge):

```ts
on('engine.create', async (_$, e, next) => ({ ...(await next(e)), ledger }))
```

Tipi rilevanti (estratti, d.ts L3909-3938, L6684-6688):

```ts
export type EngineCreateInput = { plugins: readonly string[] }   // i moduli che questo fold costruisce
export type EngineCreateResult = Partial<EngineInterface> & { readonly [noun: string]: unknown }
export type NoEngineInterface = { readonly [noun: string]: never }   // il `$` ricevuto: ogni proprietà è `never`
```

- `ENG-1`. Gira una volta per caricamento o ricaricamento del plugin, prima di ogni altro suo hook; `next(e)` risolve nel `$` costruito dai plugin sottostanti. Si restituisce quel `$` con il proprio noun aggiunto: `{ ...built, ledger }`. `[doc ufficiale]` (d.ts L3909-3912, L4470-4479)
- `ENG-2`. Il parametro `$` dell'hook è vuoto: tutte le sue proprietà valgono `never` (`$.model` è un errore di compilazione). Per questo si chiama `_$`. `[doc ufficiale]` (d.ts L6684-6688)
- `ENG-3`. Dentro il fold quasi ogni chiamata è rifiutata. Misurato sul `$` costruito finora (`built`): `clock.now` risponde; `env.get`, `store.get`, `state.get` e `session.cwd` rigettano con `fold: $.env.get refused: a hooks module behind the call is not admitted (plugin.register runs once the set is built)` (stesso testo per gli altri tre). Costruire solo l'oggetto; leggere stato e store negli hook. `[verificato 2.1.296]`
- `ENG-4`. Un solo hook `engine.create` per plugin (una registrazione ripetuta lancia). `[doc ufficiale]` (d.ts L6772-6774)
- `ENG-5`. Niente `.catch` e niente budget: un guasto di `engine.create` è un guasto di caricamento. Aggiungere `.catch` è rifiutato da `validate`, da `plugin test` e al caricamento con `on("engine.create").catch(): an engine.create hook has no budget and its failure fails the load; .catch does not apply; ...`. `[verificato 2.1.296]`
- `ENG-6`. Si possono solo aggiungere noun. Sostituire un noun già presente fallisce e scarica il plugin: `repl: engine.create replaced $.clock, added by core; to change what a method does, hook the method; unloaded, $ built again without it` e, per il nome di un altro plugin, `ledger: engine.create replaced $.ledger, added by dup; ...`. `claude plugin validate` NON lo segnala: l'errore compare al caricamento (registro di debug). Per cambiare il comportamento di un metodo esistente si aggancia l'evento del metodo. Il d.ts lo dichiara (un passo del fold "fails, and its plugin unloads, when it REPLACES another's", L4474-4478); la prova mostra il testo del registro. `[verificato 2.1.296]`
- `ENG-7`. Trattenere (withhold) un noun, cioè non lasciarlo passare, è consentito solo fuori dal tier `user` (plugin di amministrazione). Un consumatore deve quindi mettere in conto che un noun, anche di core, manchi o rifiuti le chiamate. `[doc ufficiale]` (d.ts L4476-4479)
- `ENG-8`. L'oggetto noun è un insieme di funzioni: ogni membro funzione è un evento, un membro non funzione non lo è. Il corpo di una funzione è il pavimento: gira solo se nessun hook risponde (6.6). Farlo lanciare un errore chiaro, o restituire un valore sicuro. `[verificato 2.1.296]`
- `ENG-9`. Niente dati nell'oggetto noun: si ricostruisce a ogni ricaricamento. Lo stato sta in `$.state` o `$.store`. `[dedotto]`
- `ENG-10`. Con due plugin che aggiungono lo stesso nome fallisce quello più esterno nel fold e viene scaricato (con i suoi comandi e hook); l'altro resta. Prova: `--plugin-dir pa --plugin-dir pb`, entrambi aggiungono `dupn`: `pa` (il primo) è scaricato, `pb` risponde. Registro di debug (`--debug-file`): `hooks module pa@inline failed in engine.create: pa: engine.create replaced $.dupn, added by pb; to change what a method does, hook the method; unloaded, $ built again without it`. Non fare affidamento sull'ordine: i nomi dei noun devono essere unici. Il changelog 2.1.292 aggiunge che, se un mod dell'utente aggiunge un nome `$` già aggiunto da un plugin dell'organizzazione, viene scaricato il mod dell'utente e non quello dell'organizzazione ([10_changelog_e_compatibilita.md](./10_changelog_e_compatibilita.md)). `[verificato 2.1.296]` per la prova con due plugin; `[doc ufficiale]` per il caso dell'organizzazione

I nomi dei noun di core a 2.1.296 (da `keyof CoreEngineInterface`): `plugin`, `ui`, `model`, `audio`, `mcp`, `session`, `turn`, `prompt`, `tool`, `command`, `config`, `telemetry`, `agent`, `fs`, `store`, `state`, `clock`, `http`, `process`, `settings`, `env`. Non riusarli e non riusare nomi di namespace di evento del motore (`tool`, `session`, `ui`, `classic`, ...): il tipo `PluginNoun` li esclude. `[verificato 2.1.296]` per l'elenco dei noun di core; `[doc ufficiale]` per l'esclusione (d.ts L7648-7652). Anche `telemetry` è un nome di core: il mod `telemetry` di Anthropic lo aggiunge in `engine.create` solo dove il motore non lo ha già.

### 6.3 Il contratto del noun

Un file `.d.ts`, autosufficiente (regole in 2.8), nominato in `plugin.json` come `"types": "./types/index.d.ts"`. Dichiara i tipi del noun e li fonde in `EngineInterface`:

```ts
// ledger/types/index.d.ts (17 righe)
export type LedgerEntry = { id: string; amount: number; note: string }
export type LedgerAddInput = { amount: number; note?: string }
export type Ledger = {
  /** Appends one entry and resolves it with its id. Rejects an amount that is not a finite number. */
  add: (input: LedgerAddInput) => Promise<LedgerEntry>
  /** The entries of this session, oldest first. */
  list: () => Promise<readonly LedgerEntry[]>
}

declare module 'claude-code' {
  interface EngineInterface {
    ledger: Ledger
  }
  interface PluginState {
    ledger: { entries: LedgerEntry[] }
  }
}
```

- `CON-1`. `interface EngineInterface { <noun>: <Tipo> }` dentro `declare module 'claude-code'` è ciò che tipizza `$.<noun>` nei plugin che dipendono dal contratto. `[doc ufficiale]` (d.ts L4485-4492)
- `CON-2`. Ogni metodo prende **un solo** argomento (o nessuno) e restituisce una promise: l'argomento è il campo `e` dell'evento `<noun>.<metodo>`, l'`Awaited` del risultato è il suo `value`. Più parametri non sono ammessi (6.6). `[verificato 2.1.296]`
- `CON-3`. Gli argomenti e i risultati sono dati semplici (clonabili): niente funzioni, niente classi. Per notifiche con callback usare eventi e stato. `[verificato 2.1.296]`
- `CON-4`. Lo stesso file può dichiarare anche `PluginState` del plugin (valori leggibili dai consumatori) nello stesso `declare module`. `[verificato 2.1.296]`
- `CON-5`. Documentare ogni metodo con un commento `/** ... */`: è ciò che il consumatore vede nell'editor, ed è il contratto di fatto (errori, effetti). `[dedotto]`
- `CON-6`. Dichiarare un tipo di risultato che includa il fallimento atteso (un `{ isOk: false, reason }` o un rigetto documentato). Un `deny` di un altro plugin fa rigettare il chiamante (6.6): il consumatore deve sempre poter gestire un rigetto. `[verificato 2.1.296]`
- `CON-7`. `validate` stampa `types ./types/index.d.ts declares on $: $.ledger` e `declares state: ledger.entries`. `[verificato 2.1.296]`

### 6.4 Regola di nome: prefisso PascalCase

La documentazione (testata del d.ts, L96-99, e `reference.md` riga 66) chiede che i nomi esportati dal contratto inizino con il nome PascalCase del noun: per il noun `topo`, `Topo` e `TopoRun`; per `ledger`, `Ledger`, `LedgerEntry`, `LedgerAddInput`. `[doc ufficiale]`

Cosa è verificato e cosa no, a 2.1.296:

| Verifica | Esito | Etichetta |
| :- | :- | :- |
| Il motore o `validate` rifiutano un tipo esportato che non inizia con il nome del noun | no: un contratto con `Entry` e `AddInput` per il noun `ledger` passa `validate` e i test; lo stesso per un noun `topo` con `Run` e `Thing` | `[verificato 2.1.296]` |
| `validate` confronta la chiave dichiarata in `EngineInterface` con quella aggiunta in `engine.create` | no: un contratto che dichiara `session` o `"my-ledger"` mentre il codice aggiunge `ledger` passa `validate`; stampa solo `declares on $: $.my-ledger` | `[verificato 2.1.296]` |
| Un noun con il nome di un noun di core passa `validate` | sì, ma al caricamento `engine.create` lo rifiuta (ENG-6) | `[verificato 2.1.296]` |
| Un noun con trattino (`"my-ledger"`) è accettato dal contratto | `validate` lo accetta; il comportamento a runtime con trattini non è stato provato | `[verificato 2.1.296]` solo `validate` |
| Un'altra regola di nome per i noun (per esempio un'espressione regolare) | non osservata | `[dedotto]` |
| I tipi di un contratto di *solo stato* (`Turn` per `turn-band`, `ToolCall` per `tool-calls`) | gli esempi distribuiti da Anthropic non seguono il prefisso e passano | `[verificato 2.1.296]` |

Come comportarsi (regola da seguire, motivata):

- `NOUN-1`. Il noun è una parola minuscola o lowerCamelCase (`ledger`, `topo`), senza punti né trattini, e identica nel contratto, in `engine.create` e negli eventi `<noun>.<metodo>`.
- `NOUN-2`. Ogni nome di tipo esportato inizia con il noun in PascalCase. Il motivo è pratico: il motore posa i contratti di tutte le dipendenze nella stessa cartella `.claude-plugin/types/`, e il tsconfig generato li include insieme, quindi due plugin che esportano `Entry` si scontrerebbero nello stesso consumatore. `[dedotto]` come motivazione; la regola in sé è `[doc ufficiale]`.
- `NOUN-3`. Il nome del noun non coincide con un noun di core né con un namespace di evento (6.2).

### 6.5 `dependencies` e come il consumatore riceve il contratto

Nel manifest del consumatore: `"dependencies": ["ledger"]`. Una voce è una stringa (`"ledger"` o `"ledger@marketplace"`) oppure un oggetto `{ name, version, marketplace }` (schema completo e risoluzione in [02_struttura_plugin_manifest_userconfig.md](./02_struttura_plugin_manifest_userconfig.md), sezione 10). `[doc ufficiale]` Effetti, tutti misurati:

| Effetto | Dettaglio | Etichetta |
| :- | :- | :- |
| Tipi | il motore posa il contratto del provider in `.claude-plugin/types/<provider>/index.d.ts` del consumatore (copia identica), accanto a `claude-code/`, `claude-code-tools/`, `claude-code-mcp/`, a un `tsconfig.json` generato (che nomina il provider in `"types"`) e a un `.gitignore` con `*` | `[verificato 2.1.296]` |
| Quando li posa | quando il motore carica il plugin da una cartella osservata: provato con `CLAUDE_CODE_PLUGIN_DIR_WATCH=1` in una sessione `-p` con `--plugin-dir` per provider e consumatore; per `--plugin-dir` interattivo e per `dev-mods` lo dice la documentazione. Non li posano `claude plugin validate`, `claude plugin test` né una normale `claude -p` | `[verificato 2.1.296]` per le prove; `[doc ufficiale]` per il resto |
| Senza i tipi posati | `tsc` non trova `$.ledger`: aggiungere la cartella `types` del provider a `include` in `tsconfig.json` (`"include": [".claude-plugin/types", "hooks", "tests", "../prov/types"]`) | `[verificato 2.1.296]` |
| Installazione | un provider mancante impedisce di caricare il consumatore: ``Dependency "ledger" is not installed — run `claude plugin install ledger`, or check that its marketplace is added``; nel registro `error type: dependency-unsatisfied` | `[verificato 2.1.296]` |
| Ordine | fra i mod installati, un mod gira prima dei mod che elenca in `dependencies` (6.7) | `[doc ufficiale]` e `[verificato 2.1.296]` |
| A runtime | `dependencies` non crea nessun oggetto: l'accesso a `$.ledger` funziona se il provider è caricato, comunque sia arrivato nella sessione | `[verificato 2.1.296]` (provider e consumatore con `--plugin-dir`) |

Provato di nuovo end to end: `claude -p --plugin-dir prov --plugin-dir cons` con `CLAUDE_CODE_PLUGIN_DIR_WATCH=1`, dove `cons` dichiara `"dependencies": ["ledger"]`: `/spend 5 coffee` risponde `Recorded 5 (<id>).`, `/spent` risponde `1 entries, total 5`, e `cons/.claude-plugin/types/ledger/index.d.ts` è identico a `prov/types/index.d.ts`. `[verificato 2.1.296]`

Presenza del noun a runtime: **non si può controllare**. Qualunque uso di `$.ledger` come valore è rifiutato dalla scansione: `typeof $.ledger`, `$.ledger === undefined`, `Boolean($.ledger)`, `$.ledger?.add` danno `$.ledger is used as a value (a noun of $ bound, passed or read); $ is always spelled $.noun.event(...) at the call site, ...`, e `'ledger' in $` dà `$ itself is used in a BinaryExpression ...`. Quindi:

- `DEP-1`. Dichiarare sempre `dependencies`: è l'unico modo per non essere caricati senza il provider. `[verificato 2.1.296]`
- `DEP-2`. Chiamare il noun dentro `try`/`catch`: senza provider la chiamata lancia `TypeError: undefined is not an object (evaluating '$.ledger.add')`. `[verificato 2.1.296]`
- `DEP-3`. Un plugin che solo **aggancia** eventi di un noun (un auditor) deve avere `dependencies` verso il provider: senza provider caricato il modulo non si carica: `hooks module did not load: the $ build failed (registered ledger.add, but no loaded plugin provides $.ledger)`. `[verificato 2.1.296]`
- `DEP-4`. Il consumatore che non vuole il provider come requisito duro (funzionalità opzionale) non ha un meccanismo documentato: tenere la dipendenza o spezzare il plugin in due. `[dedotto]`
- `DEP-5`. Non committare `.claude-plugin/types/`: il motore ci scrive un `.gitignore` con `*` e rigenera i file a ogni caricamento. `[verificato 2.1.296]`

### 6.6 Semantica delle chiamate

Misure fatte con un noun di prova (`kit`) con cinque metodi e con il `ledger` dell'esempio:

| Aspetto | Esito | Etichetta |
| :- | :- | :- |
| Evento | il membro funzione `add` del noun `ledger` è l'evento `ledger.add`: `on('ledger.add', async ($, e, next) => ...)`; `e` è il primo parametro, `NoArgs` per i metodi senza parametri | `[doc ufficiale]` (d.ts L6719-6727); `[verificato 2.1.296]` |
| Risultato dell'hook | `{ value }` (il valore del metodo) oppure `{ deny: 'motivo' }` | `[doc ufficiale]` (d.ts L6745-6747) |
| Più di un argomento | `caller: kit.two: takes one input, its event's e (host check)` | `[verificato 2.1.296]` |
| Argomento non clonabile (funzione) | `interface.call arguments: not plain data: The object can not be cloned.` | `[verificato 2.1.296]` |
| `deny` | la promise del chiamante rigetta con `<plugin chiamante>: $.ledger.add: <motivo>`, per esempio `caller: $.ledger.add: amount must be a finite number` | `[verificato 2.1.296]` |
| Nessun hook risponde | si esegue il corpo scritto in `engine.create` (il pavimento) | `[verificato 2.1.296]` |
| Un hook lancia (senza `.catch`) | l'hook è saltato e si passa agli altri; se nessuno risponde, risponde il pavimento (`boom=floor`). Con un pavimento che restituisce un valore, il guasto diventa un valore silenzioso | `[verificato 2.1.296]` |
| Chi chiama | `next.origin.plugin` e `next.origin.tier`, impostati dall'host, non falsificabili | `[doc ufficiale]` (d.ts L6586-6594) |
| La chiamata di un plugin | attraversa la catena saltando solo l'hook chiamante: un plugin che aggancia `ledger.add` non vede le proprie chiamate | `[doc ufficiale]` (d.ts L4707-4709) |
| `validate` | elenca gli hook di noun come `gating hook without .catch: ledger.add` (o `with .catch`): è una constatazione, non un avviso | `[verificato 2.1.296]` |
| Metodo sincrono | il tipo lo ammette (`Awaited<Result>`); il comportamento degli hook su un metodo non async non è stato provato | `[dedotto]` (lacuna) |

Conseguenze di progetto:

- `CALL-1`. Il pavimento deve lanciare un errore leggibile, così un provider che non risponde si vede (nel provider dell'esempio: `ledger.add: the ledger plugin is not answering`). `[verificato 2.1.296]`
- `CALL-2`. La validazione dell'input va fatta nell'hook del provider (`Number.isFinite(e.amount)`), non nel chiamante: vale per tutti e rende il rifiuto uniforme. `[dedotto]`
- `CALL-3`. L'hook del provider **non** chiama `next`: risponde con `{ value }` o `{ deny }`, come fa il provider dell'esempio. `[verificato 2.1.296]` Che chiamare `next` faccia scendere verso il pavimento è `[dedotto]`.
- `CALL-4`. I valori attraversano il confine fra plugin come dati semplici (gli argomenti lo impongono, vedi sopra): restituire copie, mai riferimenti a oggetti vivi del provider. `[dedotto]`
- `CALL-5`. Non fare `await` di un noun custom dentro un hook sull'evento del noun stesso (ricorsione): la catena salta solo l'hook chiamante, quindi la chiamata ricade sugli altri hook e sul pavimento. `[dedotto]`

### 6.7 Ordine di esecuzione

Regola dei motori: gli hook di uno stesso evento si annidano nell'ordine dei plugin, il primo è il più esterno; ciascuno chiama `next` per scendere. Per le chiamate ai noun vale lo stesso ordine, e il corpo del provider è in fondo solo se il provider è l'ultimo. Prove:

| Prova (strumento) | Ordine dei plugin | Esito | Etichetta |
| :- | :- | :- | :- |
| Test kit, nessun manifest | `[prov, w1, w2]` | risponde `prov`; `w1` e `w2` non vedono la chiamata | `[verificato 2.1.296]` |
| Test kit | `[w1, prov, w2]` | `w1(prov)`; `w2` non vede nulla | `[verificato 2.1.296]` |
| Test kit | `[w1, w2, prov]` | `w1(w2(prov))` | `[verificato 2.1.296]` |
| Sessione, senza `dependencies` | `--plugin-dir prov cons2 aud2` | `built for ledger,spender2,audit-nodep`: l'auditor non vede mai `/spend 500` e la voce viene registrata | `[verificato 2.1.296]` |
| Sessione, senza `dependencies` | `--plugin-dir aud2 cons2 prov` | l'auditor è fuori dal provider e nega | `[verificato 2.1.296]` |
| Sessione, con `dependencies: ["ledger"]` | `prov cons aud` e `aud cons prov` | `built for spender,audit-cap,ledger`: consumatore e auditor sono sempre sopra il provider; l'auditor nega in entrambi i casi | `[verificato 2.1.296]` |

Regole:

- `ORD-1`. Chi osserva o può rifiutare le chiamate di un noun dichiara `dependencies` verso il provider: così il suo hook sta sopra quello del provider senza dipendere dall'ordine di caricamento. `[verificato 2.1.296]`
- `ORD-2`. Il provider non si basa sull'ordine per far valere le proprie regole (la validazione dell'input è sua); gli altri plugin possono solo aggiungere controlli. `[dedotto]`
- `ORD-3`. Fra plugin dello stesso gruppo l'ordine resta quello della lista; i livelli (`prepend`, `user`, `append`, `builtin`, `core`) e i plugin gestiti dall'amministratore hanno precedenza ([03_eventi_e_catena_middleware.md](./03_eventi_e_catena_middleware.md), [08_sicurezza_e_governance.md](./08_sicurezza_e_governance.md)). `[doc ufficiale]` (d.ts L12618, `TIERS`)
- `ORD-4`. Il fold di `engine.create` segue lo stesso ordine e il primo plugin è il più esterno: nel registro di debug (`--debug-file`) compare `built for A,B,C`. Il primo che aggiunge un nome già aggiunto da un plugin più interno fallisce (ENG-10). `[verificato 2.1.296]`

### 6.8 Osservare o rifiutare le chiamate di un noun (auditor)

Un plugin terzo si mette sopra il provider agganciando `ledger.add`. Esempio verificato (8 righe):

```ts
import type { Register } from 'claude-code'

export const register: Register = on => {
  on('ledger.add', async ($, e, next) => {
    await $.ui.log(`audit: ${next.origin.plugin ?? 'engine'} adds ${e.amount}`, { to: 'transcript' })
    return e.amount > 100 ? { deny: 'audit-cap: amounts over 100 need approval' } : next(e)
  }).catch(($, e, next) => (next.called ? next(e) : { deny: 'audit-cap: could not check the amount' }))
}
```

Manifest: `{ "name": "audit-cap", ..., "dependencies": ["ledger"] }`. Esito in sessione: `/spend 5 coffee` registrata, `/spend 500 laptop` risponde `Not recorded: spender: $.ledger.add: audit-cap: amounts over 100 need approval`; `/spent` mostra `1 entries, total 5`. `[verificato 2.1.296]`

- `AUD-1`. Un hook che può rifiutare è un cancello: scriverlo con `.catch(($, e, next) => next.called ? next(e) : { deny: 'motivo' })` (il guasto del controllo rifiuta, non lascia passare). Senza `.catch` un hook che lancia viene saltato e la chiamata prosegue. `[doc ufficiale]` (d.ts L9324-9347); `validate` segnala l'assenza.
- `AUD-2`. `$.ui.log` è a invio senza garanzia: un rifiuto o un'assenza di implementazione lo scarta (`$.ui.log dropped`) e non fa fallire l'hook. Non usarlo come condizione del controllo. `[verificato 2.1.296]`
- `AUD-3`. Per riscrivere l'input prima del provider: `next({ ...e, amount: Math.min(e.amount, 100) })`. `[dedotto]` (stesso schema degli altri eventi, [03_eventi_e_catena_middleware.md](./03_eventi_e_catena_middleware.md))
- `AUD-4`. Per impedire del tutto che un provider si carichi serve un hook `plugin.register` con `{ refuse: 'motivo' }`: il plugin non entra nella catena, e con esso nessun suo noun. Vedi [08_sicurezza_e_governance.md](./08_sicurezza_e_governance.md). `[doc ufficiale]` (d.ts L4434-4442)

### 6.9 Esempio completo: provider `ledger`, consumatore `spender`

Cartelle:

```text
ledger/                                spender/
  .claude-plugin/plugin.json             .claude-plugin/plugin.json   (dependencies: ["ledger"])
  hooks/hooks.json                       hooks/hooks.json
  hooks/register.ts                      hooks/register.ts
  types/index.d.ts   (6.3)               tests/register.test.ts
  tests/register.test.ts
```

`ledger/.claude-plugin/plugin.json`:

```json
{
  "name": "ledger",
  "version": "0.1.0",
  "description": "A session ledger other plugins can append to",
  "author": { "name": "example" },
  "types": "./types/index.d.ts"
}
```

`ledger/hooks/hooks.json`: `{ "modules": ["./register.ts"] }`. `ledger/hooks/register.ts` (24 righe):

```ts
import { atom, read, update } from 'claude-code'
import type { Register } from 'claude-code'
import type { Ledger, LedgerEntry } from '../types'

const entries = atom({ plugin: 'ledger', key: 'entries' } as const, [] as LedgerEntry[])

export const register: Register = on => {
  // The noun exists once engine.create has added it; the work is done by the hooks below,
  // because only a hook is handed this plugin's own $.
  const ledger: Ledger = {
    add: async () => { throw new Error('ledger.add: the ledger plugin is not answering') },
    list: async () => [],
  }
  on('engine.create', async (_$, e, next) => ({ ...(await next(e)), ledger }))

  on('ledger.add', async ($, e) => {
    if (!Number.isFinite(e.amount)) return { deny: 'amount must be a finite number' }
    const entry: LedgerEntry = { id: `${await $.clock.now()}-${Math.random().toString(36).slice(2, 8)}`, amount: e.amount, note: e.note ?? '' }
    await update($, entries, all => [...all, entry].slice(-500))
    return { value: entry }
  })

  on('ledger.list', async $ => ({ value: await read($, entries) }))
}
```

`ledger/tests/register.test.ts` (26 righe): il `$` del test non ha i noun dei plugin, quindi un plugin chiamante in linea li usa.

```ts
import { expect, mock, test } from 'claude-code/testing'

// A throw-away caller: the test's own $ has no plugin nouns, a plugin's does.
const CALLER = {
  name: 'caller',
  register(on) {
    on('command.run', { command: 'probe' }, async $ => {
      const a = await $.ledger.add({ amount: 12.5, note: 'coffee' })
      await $.ledger.add({ amount: 3 })
      const all = await $.ledger.list()
      let refused = 'not refused'
      try { await $.ledger.add({ amount: Number.NaN }) } catch (err) { refused = (err as Error).message }
      return { text: JSON.stringify({ first: a.amount, n: all.length, note: all[1]?.note, refused }) }
    })
  },
} satisfies import('claude-code/testing').Plugin

test('ledger: add appends, list reads back, a bad amount is refused', { plugins: [CALLER] }, async ($, on) => {
  mock.clock(on)
  const r = await $.command.run({ command: 'probe', args: '', origin: { kind: 'sdk' }, presentation: { isFullscreen: false, columns: 80 } })
  const out = JSON.parse(String(r.text))
  expect(out.first).toBe(12.5)
  expect(out.n).toBe(2)
  expect(out.note).toBe('')
  expect(out.refused).toMatch(/finite number/)
})
```

`spender/.claude-plugin/plugin.json`:

```json
{
  "name": "spender",
  "version": "0.1.0",
  "description": "Records amounts in the ledger from the prompt",
  "author": { "name": "example" },
  "dependencies": ["ledger"]
}
```

`spender/hooks/register.ts` (22 righe):

```ts
import type { Register } from 'claude-code'

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({ name: 'spend', description: 'Record an amount in the ledger', argumentHint: '<amount> [note]' })
    await $.command.register({ name: 'spent', description: 'Show the ledger total' })
    return next(e)
  })
  on('command.run', { command: 'spend' }, async ($, e) => {
    const [raw = '', ...note] = e.args.trim().split(/\s+/)
    try {
      const entry = await $.ledger.add({ amount: Number(raw), note: note.join(' ') })
      return { text: `Recorded ${entry.amount} (${entry.id}).` }
    } catch (err) {
      return { text: `Not recorded: ${(err as Error).message}` }
    }
  })
  on('command.run', { command: 'spent' }, async $ => {
    const all = await $.ledger.list()
    return { text: `${all.length} entries, total ${all.reduce((sum, x) => sum + x.amount, 0)}` }
  })
}
```

`spender/tests/register.test.ts` (33 righe): il provider vero non c'è, lo stand-in `LEDGER` aggiunge solo il noun, e le chiamate sono risposte dagli stub `on('ledger.add')` del test.

```ts
import { expect, test } from 'claude-code/testing'
import type { Plugin } from 'claude-code/testing'

// Stands in for the ledger plugin: it only adds the noun; the test answers its calls.
const LEDGER: Plugin = {
  name: 'ledger',
  register(on) {
    on('engine.create', async (_$, e, next) => ({
      ...(await next(e)),
      ledger: { add: async () => { throw new Error('unanswered') }, list: async () => [] },
    }))
  },
}

const RUN = { origin: { kind: 'sdk' }, presentation: { isFullscreen: false, columns: 80 } } as const

test('spend: records the amount and says the id', { plugins: [LEDGER] }, async ($, on) => {
  const seen: unknown[] = []
  on('ledger.add', (_$, e) => {
    seen.push(e)
    return { value: { id: 'e1', amount: e.amount, note: e.note ?? '' } }
  })
  on('command.register', () => ({ value: { command: 'spend' } }))
  const r = await $.command.run({ command: 'spend', args: '4.5 lunch with Ada', ...RUN })
  expect(r.text).toBe('Recorded 4.5 (e1).')
  expect(seen).toEqual([{ amount: 4.5, note: 'lunch with Ada' }])
})

test('spend: shows the ledger refusal instead of throwing', { plugins: [LEDGER] }, async ($, on) => {
  on('ledger.add', () => ({ deny: 'amount must be a finite number' }))
  const r = await $.command.run({ command: 'spend', args: 'abc', ...RUN })
  expect(r.text).toBe('Not recorded: spender: $.ledger.add: amount must be a finite number')
})
```

Esito misurato: `validate` di `spender` stampa `calls: $.command.register, $.ledger.add, $.ledger.list`; di `ledger` stampa `types ./types/index.d.ts declares on $: $.ledger`, `hooks: engine.create, ledger.add, ledger.list`, `state writes: ledger.entries`; `tsc` pulito per entrambi (il consumatore ha il contratto posato in `.claude-plugin/types/ledger/index.d.ts`, oppure raggiunto da `include`, vedi 6.5); `claude plugin test`: 1 test superato per il provider, 2 per il consumatore. Sessione con `--plugin-dir ledger --plugin-dir spender`: `/spend 5 coffee` risponde `Recorded 5 (<id>).`, `/spent` risponde `1 entries, total 5`. `[verificato 2.1.296]`

Il mod `vault-provider` / `vault-consumer` in [../esempi/05-noun-platform](../esempi/05-noun-platform) applica lo stesso schema (contratto in `types/index.d.ts`, noun aggiunto in `engine.create`, consumatore con `dependencies`) a un caso più grande: un archivio con quote e TTL, in cui gli esiti attesi sono risultati tipizzati e gli errori di programmazione fanno rigettare la promise (la scelta di CON-6).

### 6.10 Test dei noun

- `TST-1`. Il `$` del test non ha i noun dei plugin: `$.ledger` direttamente nel test dà `undefined is not an object (evaluating '$.ledger.add')`. Usare un plugin chiamante in linea (`CALLER` sopra) con `{ plugins: [CALLER] }`. `[verificato 2.1.296]`
- `TST-2`. Per provare un consumatore senza il provider vero: un plugin stand-in che aggiunge il noun in `engine.create` (`LEDGER` sopra) e stub `on('ledger.add', ...)` del test, che stanno sotto i plugin e rappresentano il motore. `[verificato 2.1.296]`
- `TST-3`. Il codice dei plugin in linea viene serializzato e rieseguito in un altro ambiente: non può usare variabili del file di test (nemmeno costanti, funzioni o array raccolti). Il sintomo è un hook saltato, non un errore: `prov's ping.hit hook was skipped: prov: PREFIX is not defined`; il test vede solo il risultato sbagliato (il pavimento). Scrivere i valori letterali dentro il plugin in linea e raccogliere le osservazioni con stub `on(...)` del test. `[verificato 2.1.296]`
- `TST-4`. Un auditor si prova con `{ plugins: [LEDGER, CALLER] }`: lo stub `on('ledger.add', ...)` risponde e l'auditor sta sopra. Nel test: `expect(text).toBe('caller: $.ledger.add: audit-cap: amounts over 100 need approval')`. `[verificato 2.1.296]`
- `TST-5`. Un plugin chiamante in linea che usa `$.ledger` compila in `tsc` solo se il contratto del provider è nel progetto: posato in `.claude-plugin/types/ledger` oppure raggiunto da `include` (6.5). Il test kit gira comunque senza controllo dei tipi. `[verificato 2.1.296]`
- `TST-6`. Per ogni test, leggere il blocco `the engine reported` quando un risultato non torna: contiene gli hook saltati e le chiamate scartate. `[verificato 2.1.296]`
- `TST-7`. Un test di provider di buona qualità copre: input valido, input non valido (`deny`), lettura dopo scrittura, limite di lunghezza (`.slice(-500)`), e il caso in cui un altro plugin rifiuta. `[dedotto]`

Strumenti e comandi di collaudo (`validate`, `plugin test`, `tsc`, sessioni `-p`, registro di debug) sono descritti in [07_test_validazione_debug.md](./07_test_validazione_debug.md).

### 6.11 Errori tipici dei noun

| Sintomo o messaggio | Causa | Correzione |
| :- | :- | :- |
| `engine.create replaced $.<noun>, added by core; to change what a method does, hook the method; unloaded, $ built again without it` | Il nome coincide con un noun di core (`validate` non lo segnala) | Scegliere un altro nome; per cambiare un metodo agganciare il suo evento |
| `engine.create replaced $.ledger, added by dup; ...` | Due plugin aggiungono lo stesso nome | Nome univoco; fallisce il più esterno (ENG-10) |
| `on("engine.create").catch(): an engine.create hook has no budget and its failure fails the load; .catch does not apply; ...` | `.catch` su `engine.create` | Rimuovere il `.catch` |
| `fold: $.env.get refused: a hooks module behind the call is not admitted (plugin.register runs once the set is built)` | Chiamata `$` dentro il fold | Spostare la chiamata in un hook normale |
| `hooks module did not load: the $ build failed (registered ledger.add, but no loaded plugin provides $.ledger)` | Hook su un evento di noun senza provider caricato | `dependencies` verso il provider; nel test, un plugin stand-in |
| `undefined is not an object (evaluating '$.ledger.add')` | Chiamata a un noun che nessun plugin caricato fornisce | `dependencies`; `try`/`catch` attorno alla chiamata |
| `$.ledger is used as a value (a noun of $ bound, passed or read); ...` | Controllo di presenza (`typeof`, `?.`, `Boolean`) | Chiamare il metodo e gestire il rigetto |
| `caller: kit.two: takes one input, its event's e (host check)` | Metodo con più di un parametro | Un solo oggetto di input |
| `interface.call arguments: not plain data: The object can not be cloned.` | Funzione o oggetto non clonabile negli argomenti | Passare solo dati semplici |
| `caller: $.ledger.add: <motivo>` | Un hook ha risposto `{ deny }` | Mostrare il motivo; non ritentare alla cieca |
| ``Dependency "ledger" is not installed — run `claude plugin install ledger`, ...`` | `dependencies` non soddisfatto | Installare o caricare il provider |
| `prov's ping.hit hook was skipped: prov: PREFIX is not defined` | Plugin in linea nel test che usa una variabile del file di test | Valori letterali dentro il plugin in linea |
| L'auditor non vede le chiamate e il provider le accetta | Auditor senza `dependencies` e caricato dopo il provider | `dependencies: ["ledger"]` (ORD-1) |
| Il provider risponde `floor` o un valore di default invece di un errore | L'hook del provider ha lanciato ed è stato saltato; il pavimento ha risposto | Pavimento che lancia (CALL-1); leggere `the engine reported` |

## 7. `userConfig`: la terza fonte di stato

Oltre a `$.state` (sessione) e `$.store` (disco, scritto dal mod) esiste una terza fonte: le `options` che `register(on, options)` riceve, dichiarate nel campo `userConfig` di `plugin.json`. Sono valori che sceglie l'utente (menu `/config`, `settings.json`, `claude plugin configure`) o l'amministratore (impostazioni gestite), non il mod. Lo schema dei campi, i messaggi di `validate`, la tabella di che cosa arriva in `options` e gli errori di caricamento sono in [02_struttura_plugin_manifest_userconfig.md](./02_struttura_plugin_manifest_userconfig.md), sezione 9: qui si descrive solo il rapporto con lo stato.

### 7.1 Confronto con le altre due fonti

| Aspetto | `options` (`userConfig`) | `$.state` | `$.store` |
| :- | :- | :- | :- |
| Chi decide il valore | l'utente o l'amministratore; il mod solo tramite `$.config.set` (7.4) | il solo plugin proprietario | il solo plugin proprietario |
| Quando il modulo lo vede | alla registrazione: un valore fisso per quell'attivazione del modulo | a ogni lettura | a ogni lettura |
| Se cambia | il motore ricarica il modulo con i valori nuovi `[verificato 2.1.296]` | gli hook che lo leggono nel disegno si ridisegnano | nessuna notifica |
| Dopo `/clear` | invariato | azzerato | invariato |
| Fra sessioni | invariato (sta in `settings.json`) | perso | conservato |
| Convalida | prima del caricamento, contro `type`, `min`, `max`, `options`, `required` | solo la forma dichiarata in `PluginState` | solo che sia JSON |
| Dove si dichiara | `userConfig` in `plugin.json` | `interface PluginState` nel file contratto | in nessun posto: `unknown` |

`[doc ufficiale]`; le righe sul ricaricamento e sulla convalida sono `[verificato 2.1.296]` (qui e in 02, sezione 9).

### 7.2 Esempio: limiti letti da `options`, dati tenuti in `$.state`

`capped` conserva gli ultimi `max_items` elementi. Il limite e la modalità sono impostazioni; l'elenco è stato di sessione. Manifest (estratto di `plugin.json`, oltre a `name`, `version`, `description` e `author`):

```json
{
  "types": "./types/index.d.ts",
  "userConfig": {
    "max_items": { "type": "number", "title": "Max items", "description": "How many items the list keeps", "default": 5, "min": 1, "max": 50 },
    "mode": { "type": "string", "title": "Mode", "description": "How the list is kept", "options": ["recent", "frequent"], "default": "recent" }
  }
}
```

`types/index.d.ts` dichiara solo lo stato: `declare module 'claude-code' { interface PluginState { capped: { items: string[] } } }`. Modulo (18 righe):

```ts
import { atom, update } from 'claude-code'
import type { Register } from 'claude-code'

const items = atom({ plugin: 'capped', key: 'items' } as const, [] as string[])

export const register: Register = (on, options) => {
  // options are fixed for this activation: a change in /config reloads the module.
  const max = Number(options.max_items)
  const mode = String(options.mode)
  on('session.start', async ($, e, next) => {
    await $.command.register({ name: 'keep', description: 'Keep an item', argumentHint: '<item>' })
    return next(e)
  })
  on('command.run', { command: 'keep' }, async ($, e) => {
    const all = await update($, items, list => [...list.filter(x => mode !== 'recent' || x !== e.args), e.args].slice(-max))
    return { text: `${mode}:${all.length}/${max}` }
  })
}
```

Test (estratto; `options` nel secondo argomento di `test` simula le impostazioni, e i valori non elencati prendono il default):

```ts
test('options', { options: { max_items: 2 } }, async ($) => {
  await $.command.run({ command: 'keep', args: 'a', ...RUN })
  await $.command.run({ command: 'keep', args: 'b', ...RUN })
  expect((await $.command.run({ command: 'keep', args: 'c', ...RUN })).text).toBe('recent:2/2')
})
```

Esiti misurati: `validate` passa e `tsc -p .` è pulito; `claude plugin test` supera il test con i default (`recent:1/5`) e quello con `max_items: 2`; con `max_items: 99` il test fallisce (la cartella del plugin si chiamava `uc`, da cui la voce `uc@claude-plugin-test`) con `capped: hooks module did not load: options do not fit plugin.json userConfig: Max items must be at most 50 (settings.json pluginConfigs["uc@claude-plugin-test"].options)`. In una sessione `claude -p --plugin-dir capped`, con `--settings` che contiene `{"pluginConfigs":{"capped":{"options":{"max_items":2,"mode":"frequent"}}}}`, tre `/keep` rispondono `frequent:1/2`, `frequent:2/2`, `frequent:2/2`; senza `--settings` rispondono `recent:1/5`, `recent:2/5`, `recent:3/5`. `[verificato 2.1.296]`

### 7.3 Regole

- `OPT-1`. Leggere `options` una volta, in `register`, in costanti locali (`const max = ...`): i valori sono fissi per quell'attivazione e gli hook li catturano per chiusura. Dopo un cambiamento il modulo si ricarica, `register` rigira e le chiusure si rinnovano con i valori nuovi: nessun codice deve assumere che il limite resti lo stesso per tutta la sessione. `[verificato 2.1.296]`
- `OPT-2`. Dare un `default` a ogni campo che il codice usa. Un campo opzionale senza default arriva come stringa vuota `""` anche se è `number` o `boolean` (`Number("")` vale `0`): normalizzare con funzioni difensive (02, sezione 9.4). Nell'esempio `Number(options.max_items)` è sicuro solo perché il campo ha un default. `[verificato 2.1.296]`
- `OPT-3`. Usare le impostazioni come limiti e default per ciò che sta in `$.state` e `$.store` (`.slice(-max)`, modalità, cartelle), mai come contenitore di dati che il mod stesso riscrive: `settings.json` è configurazione dell'utente, non un archivio. Un dato che il mod cambia da un proprio pannello va in `$.store` (DEC-3). `[dedotto]`
- `OPT-4`. Un cambiamento (da `/config`, da `claude plugin configure`, da `$.config.set`) ricarica il modulo: le variabili di modulo ripartono da zero, `$.state` e `$.store` restano. Provato con un contatore di modulo che dopo il cambiamento torna a 1, mentre l'elenco in `$.state` conserva i tre elementi. Quindi un `session.start` può rigirare (5.6): ogni ripristino dallo store va protetto come per l'hot reload. `[verificato 2.1.296]`
- `OPT-5`. Un valore fuori limiti, di tipo sbagliato o mancante per un campo `required` impedisce di caricare il modulo, con una riga che nomina la voce di `pluginConfigs` da correggere. Il sintomo in sessione è un comando "non disponibile" (02, sezione 9.5). Scegliere `min` e `max` larghi per i campi che gli utenti toccheranno. `[verificato 2.1.296]`
- `OPT-6`. Se un altro plugin o un pannello deve leggere il valore corrente, il modulo lo copia in `$.state` (un valore dichiarato in `PluginState`) in `session.start` e anche in `classic.SessionStart` con `source: ['clear', 'resume', 'fork']`, perché lo stato si azzera (2.6). Gli hook dello stesso modulo non ne hanno bisogno: hanno la chiusura. `[dedotto]`
- `OPT-7`. I campi `sensitive` non stanno in `settings.json` e non hanno righe in `/config`; non metterli in `$.state` (lo stato è leggibile da qualunque plugin, 2.1) né in `$.store`. `[doc ufficiale]`
- `OPT-8`. Nel test kit i valori si danno con `test(nome, { options }, corpo)`; i plugin in linea non ne ricevono. Senza `options` valgono i default del manifest. `[doc ufficiale]` (d.ts L15940-15965); `[verificato 2.1.296]`

### 7.4 Le righe di `/config` e `$.config.set`

Ogni campo non sensibile e non `multiple` è anche una riga del menu `/config`, la cui chiave è `<plugin>.<campo>`. `$.config.list()` le elenca e `$.config.set` le cambia; un hook `config.set` con matcher `{ key }` può correggere o rifiutare il valore prima della scrittura. `[doc ufficiale]` (d.ts L1995-2070, L3099-3110); provato sul proprio plugin:

```ts
// Inside register(): never let /config (or another plugin) raise the limit above 10.
on('config.set', { key: 'capped.max_items' }, async ($, e, next) => next({ ...e, value: Math.min(Number(e.value), 10) }))
```

| Prova (sessione `-p`, `--plugin-dir`) | Esito | Etichetta |
| :- | :- | :- |
| `$.config.list()` | contiene `{"key":"capped.max_items","value":5,"kind":"number"}` e `{"key":"capped.mode","value":"recent","kind":"choice"}` fin dal primo comando | `[verificato 2.1.296]` |
| `$.config.set({ key: 'capped.max_items', value: 40 })` con l'hook sopra | risponde `{"value":10}`; scrive `settings.json` come `pluginConfigs["capped@inline"].options.max_items = 10`; il comando successivo vede `max=10` (modulo ricaricato); un secondo processo parte con 10 | `[verificato 2.1.296]` |
| Lo stesso `set` quando il valore viene da `--settings` | risponde `{"deny":"Set by --settings for this session (pluginConfigs)"}` | `[verificato 2.1.296]` |
| Righe di altri plugin e righe di plugin installati da marketplace | non provate; l'issue aperta #100926 riporta righe `userConfig` assenti finché non si esegue `/reload-plugins` | `[doc ufficiale]` per le righe; l'issue è `[dedotto]` (riferita da terzi, non riprodotta) |

La correzione con `config.set` è una protezione morbida: non sostituisce `min` e `max` del manifest, che sono verificati al caricamento anche per i valori scritti a mano in `settings.json`. `[dedotto]`

## 8. Trappole di stato e di persistenza

Elenco di controllo per rivedere un mod prima di consegnarlo, raggruppato per famiglia. Ogni riga rimanda alla sezione che dà la prova e la correzione. Gli errori dei noun sono in 6.11, quelli di `userConfig` in 02, sezione 9.5.

### 8.1 Valori non dichiarati e riferimenti

| N. | Trappola | Sintomo | Correzione | Dove |
| :- | :- | :- | :- | :- |
| `PIT-1` | Un `get`/`set` su una chiave che il contratto non dichiara (o un plugin senza `"types"`) | `claude plugin validate` fallisce con `kv.nope is not declared: the manifest's types contract must name it in interface PluginState { kv: { nope: ... } }`; lo stesso errore senza `types` nel manifest | Aggiungere la chiave a `interface PluginState` del file contratto, con il `name` del plugin come chiave di primo livello | 2.7, 2.8 |
| `PIT-2` | Un contratto rifiutato | A cascata, errori `kv.n is not declared` nel modulo, che nascondono la causa | Correggere prima la riga `types: ...` (import, `export {}`, codice eseguibile) | 2.7, 2.8 |
| `PIT-3` | Un contratto che dichiara chiavi di primo livello con un nome diverso da `name` | Nessun errore di `validate`, ma nessuno può scriverle | Una sola chiave di primo livello: il nome del plugin | 2.8 |
| `PIT-4` | `atom`, riferimento o `derive` importati da un altro file; `var` ridichiarato o riassegnato (dal 2.1.292); `let` o chiave calcolata | `the state library's read takes a source the scan can read: ...`, `the var ref, read for a $.state reference, is declared here too, so the value it names cannot be listed. Declare it once` | `const` di primo livello nello stesso file che li usa; solo `id` di una famiglia può essere calcolato | 2.7 |
| `PIT-5` | `$` passato a una funzione importata, a una funzione annidata in `register`, o assegnato a un nome | `$ is passed to "bump", imported from "./helper": $ is followed only into a function declared in this same file, never across an import`; `$ itself is bound to a name ...` | Funzioni che ricevono `$` al livello alto dello stesso file; i moduli di supporto restano puri | 2.7 |
| `PIT-6` | Una famiglia usata senza `id` | Errore di `tsc`, non di `validate`: `Property 'id' is missing in type ...` | Passare sempre `id` (3.5); eseguire `tsc -p .` nel controllo | 2.7, 3.5 |
| `PIT-7` | Scrivere un valore di un altro plugin | `$.state.set refers to other.n, which other owns: only a value's owner writes it ...`; a runtime `state.set: denied: other owns that value ...` | Agganciare `state.set` del proprietario e riscrivere `e.value` | 2.3, 2.4 |
| `PIT-8` | Un valore con un `type` di contratto non JSON (`Date`, `Map`, `undefined` obbligatorio) | Il compilatore lo accetta; a runtime il valore degrada o è rifiutato (`value is not JSON data (undefined)`) | Tipi compatibili con il JSON; convertire a mano | 2.1, 4.4 |

### 8.2 Lettura, reattività e disegno

| N. | Trappola | Sintomo | Correzione | Dove |
| :- | :- | :- | :- | :- |
| `PIT-9` | Leggere un valore fuori dal disegno (in un handler, in `session.start`, in un comando) aspettandosi che il pane si ridisegni | Il disegno mostra il valore vecchio: solo la lettura fatta mentre `ui.render` disegna sottoscrive l'istanza | La lettura che decide cosa mostrare sta nel `ui.render`; la lettura che decide cosa scrivere sta nell'handler, con `update` | 3.2, 3.7 |
| `PIT-10` | Un dato che il disegno mostra tenuto in una variabile di modulo | Il pane non cambia dopo `module += 1` (serve un `$.ui.invalidate` esplicito) e dopo `/clear` la variabile diverge dallo stato | `$.state` per ciò che il disegno legge (DEC-1) | 1.2, 3.7 |
| `PIT-11` | Scrivere `$.state` dentro un hook `ui.render` | L'hook è saltato e il motore disegna il suo; `validate` non segnala nulla. Messaggio nel report del test: `pit's ui.render hook was skipped: ... drawing is pure ...` | Scrivere da `onPress`/`onSubmit`, da un altro evento o da un timer | 2.3 (ST-5) |
| `PIT-12` | Calcolare il nuovo valore con un valore catturato al disegno: `$.state.set(ref, valore + 1)` in una closure | Con due pressioni prima del ridisegno la seconda sovrascrive la prima | `update($, atom, v => v + 1)` | 3.2 (HLP-4) |
| `PIT-13` | Aspettarsi che `initial` di un `atom` sia scritto, o usare `initial` per distinguere un `null` scritto | `$.state.get` risponde `{ value: undefined, version: 0 }` finché nessuno scrive; `read` dà `initial` anche per l'assenza | Tipizzare `T \| null` se `null` è un valore legittimo | 3.2 (HLP-2, HLP-8) |
| `PIT-14` | Due `update` su due atom per un'unica modifica logica | Un lettore vede lo stato a metà | Un solo valore, oppure un ordine in cui lo stato intermedio è valido | 3.2 (HLP-6) |
| `PIT-15` | Scritture inutili nei cicli (stesso valore, ogni tick) | Ogni scrittura incrementa la versione, anche con lo stesso valore, e può ridisegnare i lettori | Scrivere solo se il valore cambia; tenere in `$.state` solo ciò che il disegno legge | 3.7 |

### 8.3 Versioni

| N. | Trappola | Sintomo | Correzione | Dove |
| :- | :- | :- | :- | :- |
| `PIT-16` | Usare `version` come numero con significato assoluto (aspettarsi 1 dopo un reset) | Dopo `/clear` la `version` letta è 0 ma la scrittura successiva dà 3, non 1: il contatore dell'host non riparte | Usare la versione solo come gettone da passare a `ifVersion` | 2.3 (ST-10) |
| `PIT-17` | `get` seguito da `set` senza `ifVersion` con scritture parallele | Aggiornamenti persi: con 20 incrementi paralleli ne sopravvive 1 | `update`, o `ifVersion` con un limite di tentativi | 2.3 (ST-7), 5.2 |
| `PIT-18` | Ignorare `isSet: false` (non è un rigetto) o ritentare alla cieca | La scrittura non è avvenuta, senza errore; oppure un ciclo infinito di tentativi | Controllare `isSet`; dopo aver riletto, decidere se la scrittura ha ancora senso; tetto di tentativi | 5.2 (CAS-2) |
| `PIT-19` | Contare su `ifVersion` per proteggere il contenuto scritto | Un altro plugin che aggancia `state.set` può cambiare `value` (non `ifVersion`): il CAS resta valido, il valore scritto può non essere il tuo | Non usare `$.state` come sola fonte per una policy | 2.4, 5.2 (CAS-4), PIT-40 |
| `PIT-20` | Supporre che `update` abbia un numero di tentativi dichiarato | Il d.ts non lo dichiara | Per un fallimento esplicito, `get` + `set` con `ifVersion` e un tetto proprio | 3.2 (HLP-9) |

### 8.4 Ciclo di vita

| N. | Trappola | Sintomo | Correzione | Dove |
| :- | :- | :- | :- | :- |
| `PIT-21` | Ripristinare dallo store solo in `session.start` | Dopo `/clear`, `/resume` e `/branch` il disegno mostra i default e il primo salvataggio li scrive sopra lo store: dati persi | Agganciare anche `classic.SessionStart` con `source: ['clear', 'resume', 'fork']` e ripristino forzato | 2.5, 2.6 |
| `PIT-22` | Ripristinare in modo incondizionato in `session.start` | Dopo un hot reload `session.start` rigira con lo stato già popolato e più recente del disco: viene sovrascritto | Saltare se `(await $.state.get(ref)).version > 0`, tranne nel ripristino forzato | 5.6 (HOT-1, HOT-2) |
| `PIT-23` | Variabili di modulo (specchi, cache, timer) non riallineate dopo `/clear` | Sopravvivono a `/clear` mentre lo stato è azzerato: lo specchio dice una cosa, `$.state` un'altra | Azzerarle nello stesso hook di `classic.SessionStart` | 5.5 (MIR-4), 2.6 |
| `PIT-24` | Un debounce con un timer pendente | Un reload cancella il timer e la scrittura va persa; dopo `/clear` un timer superstite scrive lo stato azzerato sullo store | Ritardo breve; flush in `session.end`; annullare il timer nel ripristino | 5.4 (DEB-4, DEB-5) |
| `PIT-25` | Cambiare il formato di un valore di `$.state` fra due versioni del codice senza `shape` | Il codice nuovo legge dati vecchi dopo il reload | Alzare `shape` (3.4): un valore con forma vecchia conta come assente | 3.4, 5.6 |
| `PIT-26` | Fare in `session.start` registrazioni non idempotenti (comandi, pane) | `session.start` rigira a ogni reload, anche per un cambio di `options` in `/config` | Tollerare la ripetizione | 5.6 (HOT-5), 7.3 |
| `PIT-27` | Lavoro lungo in `session.end` | Tutti gli hook `session.end` hanno 1,5 secondi insieme: il lavoro è troncato | Solo salvataggi brevi | 2.6, 5.4 (DEB-3) |

### 8.5 Concorrenza fra sessioni e processi

| N. | Trappola | Sintomo | Correzione | Dove |
| :- | :- | :- | :- | :- |
| `PIT-28` | Un contatore o una lista unica nello store, aggiornati con `get` + `set` da più sessioni | Aggiornamenti persi: 176 su 200 in una prova con due processi | Una chiave per elemento o per sessione, con id univoco; ricostruire la vista da `keys()` | 4.5 (STO-1 .. STO-3), 5.7 |
| `PIT-29` | Pensare che `ifVersion` protegga lo store | `$.store.set` non ha opzioni né versione | Nessun CAS fra processi: chiavi distinte, o un processo unico | 5.2 (CAS-1), 4.5 |
| `PIT-30` | Due hook dello stesso processo che fanno `get` + `set` sulla stessa chiave dello store | Si intrecciano (sono asincroni) | Serializzare con una promise in coda, oppure `$.state` come fonte e salvataggio in blocco | 4.5 (STO-4) |
| `PIT-31` | Aspettarsi che una sessione veda lo stato di un'altra | Lo stato è per sessione e per processo: non è condiviso | Lo store, con le regole sopra | 1.2 (DEC-6) |
| `PIT-32` | Scritture concorrenti su Windows | Non provato: il file potrebbe dare un errore del sistema operativo invece di perdere un valore | Gestire il rigetto di `set` con un nuovo tentativo limitato | 4.5 (STO-5) |

### 8.6 Dimensioni, formato e durata

| N. | Trappola | Sintomo | Correzione | Dove |
| :- | :- | :- | :- | :- |
| `PIT-33` | Un valore di `$.state` oltre 4194304 caratteri di JSON | `$.state.set: the value is 5242882 characters, over the 4194304 limit` (con il nome del plugin come prefisso) | Limitare a ogni scrittura (buffer circolare dentro `update`) | 2.3 (ST-8), 5.3 |
| `PIT-34` | Il tetto dello store è sull'intero store, non sul valore | `stp@inline: $.store.set: the store would be 5000088 characters, over the 4194304 limit`: il secondo valore grande rigetta anche se piccolo il resto | Dare a ogni struttura un budget e sommarli sotto il tetto con margine | 4.3, 5.3 (RING-3) |
| `PIT-35` | Perdere informazione nel round trip JSON | `Date` diventa stringa ISO, `NaN` diventa `null`, `Map` e `Set` diventano `{}`, un campo `undefined` sparisce | Convertire a mano; scrivere solo JSON semplice | 4.4 |
| `PIT-36` | Valori dello store usati senza validarli | Un file toccato a mano o scritto da una versione vecchia (o più nuova) rompe il mod | `v` + `migrate` che non lancia; non azzerare e salvare un documento con `v` più alto di quello noto | 5.1 (SCH-2, SCH-4) |
| `PIT-37` | Ogni `set` riscrive tutto il file dello store | Molte chiavi grandi rendono ogni scrittura costosa | Store piccolo; archivi grandi in un file con `$.fs` | 4.6, 5.3 (RING-4), 1.2 (DEC-5) |
| `PIT-38` | Un dato che deve restare anche se nessuna sessione usa il mod per più di `cleanupPeriodDays` (default 30) | Il file dello store scade se nessuna sessione lo legge né lo scrive | `$.fs` in una cartella scelta dall'utente per gli archivi | 4.6 |
| `PIT-39` | Un mod in `dev-mods` scritto da Claude | Scade anche la cartella della sessione | Copiare il mod fuori prima di tenerlo | 4.6, [09_packaging_distribuzione_windows.md](./09_packaging_distribuzione_windows.md) |

### 8.7 Sicurezza dello stato

| N. | Trappola | Sintomo | Correzione | Dove |
| :- | :- | :- | :- | :- |
| `PIT-40` | Decidere un permesso o una policy leggendo solo `$.state` | Qualunque plugin può riscrivere in transito sia `state.set` sia ciò che il lettore vede (`state.get`): nella prova un plugin ha fatto leggere `isStrict = true` e il guard ha negato `Bash` | Per le policy che non devono poter essere forzate non usare `$.state` come sola fonte; alternative e governance in [08_sicurezza_e_governance.md](./08_sicurezza_e_governance.md) | 2.4, 5.5 (MIR-5) |
| `PIT-41` | Segreti o campi `sensitive` in `$.state` o `$.store` | Lo stato di un plugin è leggibile da qualunque altro plugin; gli eventi `store.*` sono hookabili | I segreti restano nei campi `sensitive` di `userConfig` (credenziali) | 7.3 (OPT-7) |

### 8.8 Collaudo

| N. | Trappola | Sintomo | Correzione | Dove |
| :- | :- | :- | :- | :- |
| `PIT-42` | Il test passa ma il ripristino non è avvenuto | Senza `mock.store` o `mock.clock`, l'hook è saltato: `memo's classic.SessionStart hook was skipped: memo: no implementation for store.get` compare solo nel blocco `the engine reported` | Asserire sul risultato; leggere sempre quel blocco | 4.7 |
| `PIT-43` | Leggere `$.state` direttamente nel corpo del test | `undefined is not an object (evaluating '$.state.get')` | Osservare lo stato con un comando del plugin o con `$.ui.mount` | 2.10 |
| `PIT-44` | `mock.store` insieme a un proprio `on('store.set')` | `on("store.set") registered twice` | Scegliere uno dei due | 4.7 |
| `PIT-45` | Un plugin in linea del test che usa una variabile del file di test | Hook saltato: `prov's ping.hit hook was skipped: prov: PREFIX is not defined` | Valori letterali dentro il plugin in linea; osservazioni con stub `on(...)` | 6.10 (TST-3) |
| `PIT-46` | Due hook sullo stesso evento senza matcher nello stesso modulo | `on("session.start") is registered twice without a matcher; the first is at ...` | Un solo hook per evento, oppure matcher diversi | 2.7 |

## 9. Lacune e punti da verificare

Tutto ciò che segue è stato cercato e non è stato provato (o è stato provato solo in parte). Un agente che costruisce un mod su uno di questi punti deve fare la prova indicata prima di fidarsi del testo.

### 9.1 Ambienti non provati

| Punto | Che cosa si sa | Come verificare |
| :- | :- | :- |
| Windows (percorso e permessi dello store, scritture concorrenti, nome del file, CRLF) | Tutte le prove sono su Linux. Il percorso `%USERPROFILE%\.claude\plugins\store\` è `[dedotto]`; il contratto con BOM e CRLF passa `validate` solo su Linux | Ripetere su Windows le prove di 4.2, 4.5 (due processi che incrementano la stessa chiave) e 2.8 (contratto con BOM); controllare i permessi del file |
| Sessione interattiva (terminale con TTY, app desktop) | Non provata. Il ridisegno reattivo di un pane è provato con `$.ui.mount` nel test kit, non su schermo | Montare un pane con `ui.render` che legge un atom, scriverlo da un comando e osservare lo schermo; contare i ridisegni |
| `/resume` e `/branch` dentro la sessione | `/branch` in `-p` risponde "isn't available in this environment"; `/resume` interno non è raggiungibile. Il reset dello stato e `source: 'fork'` sono `[doc ufficiale]` | In una sessione interattiva: scrivere uno stato, eseguire `/branch` e `/resume`, leggere `version` e il valore; verificare che `classic.SessionStart` scatti con `source` `fork` e `resume` e che `session.start` no |
| Hot reload reale in una sessione interattiva | Provato con il test kit e con `CLAUDE_CODE_PLUGIN_DIR_WATCH=1` in `-p` | Salvare un file del mod durante una sessione e controllare che lo stato resti e che `session.start` rigiri |
| Plugin installato da marketplace | Il nome del file dello store (`<plugin>_inline-<hash>.json` vale per `--plugin-dir`) e la chiave `pluginConfigs["<plugin>@<marketplace>"]` non sono stati osservati per un plugin installato | `claude plugin install` in una `CLAUDE_CONFIG_DIR` isolata, poi un `set` e `ls` della cartella `plugins/store` |

### 9.2 Comportamenti non dichiarati o non provati

| Punto | Stato | Rif. |
| :- | :- | :- |
| Numero massimo di tentativi di `update` | Il d.ts non lo dichiara (HLP-9); non misurato sotto contesa forte | 3.2 |
| Il ridisegno causato da una scrittura di stato usa lo stesso limite di 10 al secondo di `$.ui.invalidate` | `[dedotto]`; il limite di `invalidate` è `[doc ufficiale]` (d.ts L2357-2359) | 3.7 |
| Metodo sincrono di un noun custom (senza `async`) e comportamento degli hook su di esso | Il tipo lo ammette; non provato | 6.6 |
| Noun con trattino (`"my-ledger"`) a runtime | `validate` lo accetta; l'evento `my-ledger.add` non è stato provato | 6.4 |
| Altra regola di nome per i noun (espressione regolare) | Non osservata. Il prefisso PascalCase dei tipi è `[doc ufficiale]` e non è imposto dalla build | 6.4 |
| Un modo documentato per una dipendenza opzionale (nessun provider richiesto) | Non esiste; la presenza del noun non si può controllare con codice (DEP-4) | 6.5 |
| Il noun trattenuto (withhold) da un plugin di amministrazione fuori dal tier `user` | `[doc ufficiale]`, non provato (servirebbe un plugin gestito) | 6.2 (ENG-7) |
| Contenuto malformato nel file dello store (JSON rotto, file troncato) | Non provato: non si sa se `get` rigetti, risponda `undefined` o azzeri lo store | 4.1 |
| Scrittura atomica dello store (file temporaneo e rinomina) | Non dichiarata; il comportamento osservato (nessun blocco, aggiornamenti persi) è coerente con una scrittura dell'intero file, ma non si sa come lo si scrive | 4.5 |
| Scadenza dello store con `cleanupPeriodDays` | Valore predefinito e minimo letti nella documentazione, non misurati nel tempo | 4.6 |
| Tetto complessivo di `$.state` per plugin o per sessione | Dichiarato solo il tetto per valore (4194304 caratteri); nessun tetto complessivo noto | 2.3 (ST-8) |
| Chiavi `userConfig` chiamate `constructor` o `prototype` | Il changelog 2.1.295 riporta una correzione; non riprovato | 7 |
| Righe `/config` di altri plugin e di plugin da marketplace; issue #100926 (righe assenti fino a `/reload-plugins`) | Le righe del proprio plugin `--plugin-dir` compaiono subito in `-p` | 7.4 |
| Ordine fra un plugin di amministrazione e i mod dell'utente per le chiamate ai noun | I livelli sono `[doc ufficiale]`; le prove usano solo plugin dell'utente | 6.7 |
| Misure di terzi (150 round, contatore a 180-190 su 300) | Riferite da un repository community, non riprodotte | 4.5 |

### 9.3 Dove la build precisa o limita la documentazione

| Punto | Documentazione | Build 2.1.296 | Rif. |
| :- | :- | :- | :- |
| Prefisso PascalCase dei tipi del contratto | Richiesto dalla testata del d.ts e da `reference.md` | `validate` e il caricamento non lo controllano: un contratto con `Entry` passa; gli esempi di Anthropic per i soli stati non lo seguono | 6.4 |
| Un noun che sostituisce uno già presente | Il d.ts (L4474-4478): il passo fallisce e il plugin si scarica | Coincide, ma `validate` non lo segnala: l'errore si vede solo al caricamento (registro di debug) | 6.2 (ENG-6, ENG-10) |
| Scrittura di stato dentro `ui.render` | Il d.ts (L3412): rifiutata mentre un `ui.render` disegna | Coincide: scrittura negata e hook saltato, ma `validate` non lo segnala | 2.3 (ST-5) |
| `/clear` e lo stato | La documentazione web lo dice; il d.ts non lo dichiara | Misurato: stato azzerato, variabili di modulo conservate, `session.start` non scatta | 2.5 |
| Posa dei contratti delle dipendenze | Il motore posa una voce per ogni dipendenza in `.claude-plugin/types/` | Solo dove il motore carica il plugin da una cartella osservata; non in `validate`, `plugin test` né in una normale `claude -p` (coerente con il changelog 2.1.295) | 6.5 |

Le divergenze generali fra documentazione web e build sono raccolte in [10_changelog_e_compatibilita.md](./10_changelog_e_compatibilita.md), sezione 6.

### 9.4 Promemoria di compatibilità

- Il d.ts si dichiara "EARLY ACCESS": le firme possono cambiare senza preavviso. Ricontrollare le firme di questo file sul d.ts del motore (`.claude-plugin/types/claude-code/index.d.ts`) a ogni aggiornamento di versione.
- Le regole del 2.1.292 (`var` ridichiarato o riassegnato rifiutato) e del 2.1.295 (messaggio migliorato; contratti non più scritti in `-p`/SDK) sono quelle che più spesso rompono un mod esistente; l'elenco è in [10_changelog_e_compatibilita.md](./10_changelog_e_compatibilita.md), sezione 4.
- Un noun pubblicato è un impegno di compatibilità: cambiare una firma rompe i consumatori. Alzare la versione del plugin e dichiararlo nel contratto.

## 10. Riferimenti incrociati

### 10.1 Altri file della base di conoscenza

| File | Che cosa vi si trova, in rapporto a questo | Sezioni di questo file che lo richiamano |
| :- | :- | :- |
| [01_panoramica_architettura.md](./01_panoramica_architettura.md) | Che cos'è un mod, ambiente di esecuzione, modello a catena, fail-open, limiti numerici, "dove tenere lo stato" in sintesi (sezione 10.5) | 1, 2.5, 6 |
| [02_struttura_plugin_manifest_userconfig.md](./02_struttura_plugin_manifest_userconfig.md) | Layout del plugin, `plugin.json` (`types`, `userConfig`, `dependencies`), analisi statica, tsconfig, "nucleo puro più adattatore" | 2.7, 2.8, 6.5, 7 |
| [03_eventi_e_catena_middleware.md](./03_eventi_e_catena_middleware.md) | Gli eventi `state.get`, `state.set`, `store.*`, `engine.create`, `session.start`, `classic.SessionStart`; matcher; `.catch`; eventi dei noun (sezione 5.3); reload e `session.start` (sezione 8) | 2.4, 2.6, 6.6 |
| [04_api_dollar_namespaces.md](./04_api_dollar_namespaces.md) | Firme dei namespace `$.state`, `$.store`, `$.fs`, `$.clock`, `$.config` (sezione 2.11) e limiti numerici riuniti | 1, 4, 7.4 |
| [05_ui_rendering.md](./05_ui_rendering.md) | `ui.render`, sottoscrizione alla lettura, `$.ui.invalidate`, regola "niente scritture di stato nel render" (sezione 1.6), pane e banda | 2.3, 3.2, 3.7 |
| [07_test_validazione_debug.md](./07_test_validazione_debug.md) | Test kit, `mock.store`, `mock.clock`, `claude plugin validate`, registro di debug, lettura del blocco `the engine reported` | 2.10, 4.7, 6.10 |
| [08_sicurezza_e_governance.md](./08_sicurezza_e_governance.md) | Policy che non devono dipendere da `$.state`, `plugin.register` con `{ refuse }`, tier e plugin gestiti, fail-closed con `.catch` | 2.4, 5.5, 6.7, 6.8, 8.7 |
| [09_packaging_distribuzione_windows.md](./09_packaging_distribuzione_windows.md) | Copia di un mod fuori da `dev-mods`, marketplace, percorsi e prove su Windows | 4.6, 9.1 |
| [10_changelog_e_compatibilita.md](./10_changelog_e_compatibilita.md) | Regola del `var` (2.1.292, 2.1.295), contratti non più scritti in `-p` (2.1.295), divergenze fra documentazione e build, compatibilità dei noun | 2.7, 6.2, 6.5, 9.3, 9.4 |
| [11_pattern_avanzati_e_pitfall.md](./11_pattern_avanzati_e_pitfall.md) | Pattern composti che usano stato e store (cache, code, macchine a stati) e catalogo dei pitfall misurati | 5, 8 |
| [12_repository_e_mod_di_riferimento.md](./12_repository_e_mod_di_riferimento.md) | Dove leggere `ctx-handoff-mod`, `rabe`, `claude-skins`, `autotel` e il mod `telemetry` di Anthropic, con le licenze | 4.5, 5.1, 6.2 |
| [13_idee_per_mod_complesse.md](./13_idee_per_mod_complesse.md) | Idee di mod che usano persistenza, famiglie di stato e piattaforme di noun | 5, 6 |
| [14_fonti_e_bibliografia.md](./14_fonti_e_bibliografia.md) | Elenco completo delle fonti, dei repository letti e delle pagine web citate | intestazione |

### 10.2 Esempi eseguibili

Le cartelle in `../esempi/` sono mod di esempio che usano stato, store o noun. Le regole di questo file valgono per tutti:

| Cartella | Che cosa usa di stato, store o noun |
| :- | :- |
| [../esempi/01-policy-guard](../esempi/01-policy-guard) | Contratto `types/index.d.ts` con i valori di `$.state` e un ledger di audit con schema versionato in `$.store` (5.1, 5.3); i limiti di 2.4 e 8.7 contano perché è una policy |
| [../esempi/02-flightdeck](../esempi/02-flightdeck) | Contratto di stato, valori letti dal disegno di pane e banda (`ui.render`), test del pane e della banda |
| [../esempi/03-tools-agents-broker](../esempi/03-tools-agents-broker) | Contratto di stato (permessi, lavori, registro, uso) e store raggiunto da un adattatore sottile |
| [../esempi/04-prompt-orchestrator](../esempi/04-prompt-orchestrator) | Stato delle sezioni di prompt e istantanee salvate nello store per radice di progetto |
| [../esempi/05-noun-platform](../esempi/05-noun-platform) | Provider `vault-provider` e consumatore `vault-consumer`: `engine.create`, contratto, `dependencies`, test con un provider finto (sezione 6) |
| [../esempi/base](../esempi/base) | Esempi minimi di disegno reattivo (`turn-band`, `notes`) descritti in [05_ui_rendering.md](./05_ui_rendering.md), con `atom`, `read`, `update` |

I piccoli plugin usa e getta citati in questo file (`tally`, `memo`, `todos`, `ledger`, `spender`, `audit-cap`, `capped`) sono estratti completi riportati nel testo: non hanno una cartella propria in `esempi`.

### 10.3 Dove cercare, per compito

| Se devi... | Leggi |
| :- | :- |
| scegliere dove tenere un dato | sezione 1 |
| dichiarare un valore di stato e il suo contratto | sezioni 2.7, 2.8 e 2.9 |
| ripristinare dopo `/clear`, `/resume`, `/branch` | sezioni 2.5, 2.6 e 5.6 |
| aggiornare un valore senza perdere scritture | sezioni 3.2 e 5.2 |
| mostrare una lista modificabile in un pane | sezioni 3.5, 3.6 e 05 |
| salvare e migrare dati su disco | sezioni 4 e 5.1 |
| condividere dati fra sessioni contemporanee | sezioni 4.5 e 5.7 |
| esporre un'API ad altri mod | sezione 6 |
| rendere configurabile un limite | sezione 7 e 02, sezione 9 |
| controllare il lavoro prima di consegnare | sezione 8 |
