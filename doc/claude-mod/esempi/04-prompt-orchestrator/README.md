# prompt-orchestrator

Mod di esempio (hooks module TypeScript dentro un plugin) per Claude Code 2.1.296 che orchestra il testo che arriva al modello:

- `prompt.compose`: aggiunge al system prompt una sezione "convenzioni di progetto" letta da un file (`CONVENTIONS.md`).
- `prompt.submit`: espande nei prompt digitati le macro `!nome`, gli snippet `#nome` e gli allegati `@file:percorso[#L10-20]`.
- `/macro`: comando per elencare, mostrare, inserire, provare e ricaricare macro e snippet.
- `prompt.mention` e `prompt.autocomplete`: guardia sui file sensibili e suggerimenti mentre si scrive.

E' un esempio didattico, ma il codice e' scritto come lo si scriverebbe per un plugin vero: nucleo puro e testato, adapter sottile, limiti su tutto, rifiuto per default.

## Cosa dimostra

| Pattern | Dove |
| --- | --- |
| Sezione di system prompt con id stabile (`prompt-orchestrator:conventions`), scope `session`, ordine shared prima di session, quattro modalita' (`off`, `append`, `replace`, `strip`), prompt `--bare` escluso | `hooks/core/conventions.ts`, `composeConventions` in `hooks/register.ts` |
| Riscrittura del prompt con contesto aggiunto (`context`) senza toccare il testo visto dalla persona | gestore `prompt.submit` in `hooks/register.ts` |
| Parser puro e lineare (blocchi di codice inerti, escape `\!nome`, `maxTokens`) | `hooks/core/parser.ts` |
| Espansore con porta di I/O, limiti (profondita', numero di espansioni, caratteri, file), rilevamento dei cicli con la pila dei nomi, rollback di una macro che non ci sta | `hooks/core/expander.ts` |
| Sicurezza dei percorsi a due livelli: analisi lessicale (`..`, backslash, UNC, drive letter, maiuscole, stream NTFS, nomi riservati) poi `$.fs.stat(..., { resolve: true })` e confronto del percorso reale | `hooks/core/paths.ts`, `locate` in `hooks/register.ts` |
| File sensibili rifiutati (`.env`, chiavi, `.ssh`, credenziali), anche dietro un link simbolico | `sensitiveReason` in `hooks/core/paths.ts`; `mentionVerdict` |
| Cache con invalidazione per `mtime` e dimensione, copia locale + una sola scrittura di stato per hook (`mergeDirty`) | `hooks/core/cache.ts`, `openWorld`/`commitWorld` |
| `userConfig` con 13 campi (stringhe, numeri con `min`/`max`, booleani, elenco di opzioni) e validazione difensiva con avvisi | `.claude-plugin/plugin.json`, `hooks/core/settings.ts` |
| Stato di sessione con contratto (`$.state`), snapshot in `$.store`, ripristino dopo `/clear`, `/resume`, fork e compattazione con `classic.SessionStart` e `classic.PreCompact` | `types/index.d.ts`, `hooks/core/stats.ts`, `restoreState`/`persist` |
| `.catch` che decide: fail-closed sul controllo (`prompt.mention`), fail-open dichiarato sulle comodita' (`prompt.submit`, `classic.*`), risposta testuale su `command.run` | fine di `hooks/register.ts` |
| Comando con sottocomandi e inserimento nel prompt senza inviare (`$.prompt.fill`, `mode: 'insert'`) | `cmdInsert`, `hooks/core/commands.ts` |
| Test ostili (percorsi di fuga, caratteri di controllo, prompt enormi, cicli, esplosioni esponenziali, snapshot avvelenati) | `tests/hostile.test.ts`, `tests/paths.test.ts` |

## Architettura

Il validatore statico del motore vuole che `$` sia passato solo a funzioni di primo livello dichiarate in `register.ts`. Ne segue la separazione: `hooks/core/*` non conosce `$` (riceve dati e "porte"), `register.ts` e' l'unico file che lo tocca.

```
  prompt digitato (origine: composer | bridge | sdk)
        |
        v
  shouldExpand ----no----> next(e)   (comandi slash, altre origini, nessun token)
        | si
        v
  tokenize  (parser puro: testo -> [text | !macro | #snippet | @file])
        |
        v
  expandPrompt  <---- LookupPort (macro, snippet, file) ---- adapter: $.fs, cache in $.state
        |                                                      locate(): lessicale + realpath + sensibili
        |  limiti: maxDepth, maxExpansions, maxOutputChars, maxFiles, maxFileChars
        |  cicli: pila dei nomi; token non espandibile = resta letterale + motivo
        v
  { text espanso, context[] (blocchi <orchestrator-file>), used[], skipped[] }
        |
        v
  next({ ...e, text, context })    + statistiche ($.state, $.store) + riepilogo (toast / log)


  prompt.compose (a ogni richiesta)
        |
        v
  base = await next(e)  --> isEligible(traits)? --> loadConventions (cache per mtime/size/impostazioni)
        |                                                   |
        |                                                   v
        +------------- applyMode(base.sections, sezione, mode) --> { sections }
```

Regole che il codice rispetta e i test verificano:

- Un token che non si puo' espandere resta com'e' scritto e finisce in `skipped` con il motivo: niente si perde in silenzio.
- Il contenuto dei file allegati non viene mai rianalizzato (un `!macro` dentro un file resta dato) e non puo' chiudere il proprio recinto `<orchestrator-file>`.
- Il tetto di caratteri vale per cio' che portano macro e snippet, non per quello che scrive la persona; una macro che non ci sta si espande tutta o per niente.
- Solo le "parole della persona" si espandono: `composer`, `bridge`, `sdk`. Notifiche, altri plugin e messaggi di altre sessioni no.

## Eventi e API `$` usati

Eventi: `session.start`, `classic.SessionStart`, `classic.PreCompact`, `prompt.compose`, `prompt.submit`, `prompt.mention`, `prompt.autocomplete` (filtro `token: /^[!#@]/`), `command.run` (filtro `command: 'macro'`).

API `$` (elenco dato da `claude plugin validate`): `$.clock.now`, `$.command.register`, `$.fs.list`, `$.fs.read`, `$.fs.stat`, `$.prompt.fill`, `$.session.root`, `$.state` (via `atom`, `read`, `update`), `$.store.get/set/delete/keys`, `$.ui.log`, `$.ui.toast`.

Stato dichiarato in `types/index.d.ts`: `prompt-orchestrator.usage` (uso), `prompt-orchestrator.sections` (ultima composizione), `prompt-orchestrator.cache` (indice, corpi delle macro, snippet, convenzioni; ha un tag `shape` da cambiare se cambia la struttura). Tutti dati JSON semplici.

Ruolo di `classic.*`: `$.state` si azzera su `/clear`, `/resume` e `/branch` senza che `session.start` rigiri. `classic.SessionStart` (con `source`) rilegge lo snapshot da `$.store` (`always` per clear, resume, fork; `if-empty` per compact e startup, per non calpestare uno stato vivo). `classic.PreCompact` salva lo snapshot prima della compattazione. Entrambi hanno un `.catch` fail-open: un ripristino mancato non deve fermare l'avvio.

## Configurazione

Campi `userConfig` (default tra parentesi). Il motore valida `min`/`max` prima di caricare il modulo; `readSettings` ripete il controllo e riporta ogni anomalia come avviso in `/macro stats`.

| Campo | Significato |
| --- | --- |
| `mode` (`append`) | `off` non tocca nulla (l'hook non esiste), `append` aggiunge la sezione, `replace` la aggiunge o la sostituisce sul posto, `strip` toglie le sezioni `prompt-orchestrator:*` |
| `conventionsFile` (`CONVENTIONS.md`), `conventionsMaxChars` (8000, 500..60000) | file e tetto della sezione |
| `macrosDir` (`.claude/macros`) | cartella delle macro; non puo' uscire dal progetto |
| `expandPrompts` (true), `maxDepth` (3), `maxExpansions` (40), `maxOutputChars` (40000) | espansione e suoi limiti |
| `maxFiles` (5, 0 li disattiva), `maxFileChars` (20000) | allegati `@file:` |
| `showSummary` (true), `autocomplete` (true), `guardMentions` (true) | avvisi, suggerimenti, guardia sulle menzioni `@` |

Un cambio da `/config` ricarica il modulo con le `options` nuove (le impostazioni sono fisse per l'attivazione); la cache delle convenzioni porta un'impronta di `conventionsFile` e `conventionsMaxChars` e quindi non vale piu' dopo la modifica.

Esempio di cartella macro (`.claude/macros/`):

```
.claude/macros/
  review.md       -> !review
  fix.md          -> !fix   (contiene "!review": macro dentro macro)
  snippets.txt    -> #todo, #sig
```

`review.md` (la prima riga facoltativa e' la descrizione mostrata da `/macro list`):

```
<!-- desc: Revisione rapida -->
Leggi il diff e commenta solo i problemi reali.
```

`snippets.txt` (una riga `nome: testo` per snippet; `//` e' un commento):

```
// snippet del team
todo: lista delle cose da fare, in ordine di priorita'
sig: Grazie,\nMarco
```

`CONVENTIONS.md` alla radice del progetto, ad esempio:

```
# Convenzioni
- Commenti e messaggi di commit in italiano.
- Test accanto al codice, nome *.test.ts.
- Mai modificare i file in dist/.
```

Nel prompt: `!fix`, `#todo`, `guarda @file:src/app.ts#L10-40`. Il prefisso `\` scrive il segno senza espanderlo (`\!fix`); il codice recintato o in linea e' lasciato intatto.

## Come provarla su Windows

Da un terminale (PowerShell o cmd), con il progetto da usare come cartella corrente:

```
claude --plugin-dir C:\percorso\esempi\04-prompt-orchestrator
```

Poi, nella sessione:

```
/macro                     aiuto
/macro list                macro e snippet trovati
/macro show review         contenuto di !review
/macro insert fix          scrive "!fix " nel prompt senza inviarlo
/macro preview !fix e #todo, vedi @file:src\app.ts#L1-20
/macro reload              svuota la cache e rilegge tutto
/macro stats               uso, ultima composizione, cache, avvisi di configurazione
```

I percorsi si possono scrivere con `/` o `\`. Sono rifiutati (e restano testo letterale) `..` che esce dal progetto, `\\server\share`, `C:file`, percorsi di dispositivo `\\?\`, stream `file.txt:flusso`, nomi riservati (`CON`, `NUL`...) e i file sensibili. Per uno smoke test senza sessione interattiva: `claude -p "/macro stats" --plugin-dir C:\percorso\esempi\04-prompt-orchestrator --debug-file mod.log`.

## Test e verifica

Esito reale ottenuto ora (2026-10-10, build 2.1.296, Linux, tipi del motore presenti):

- `claude plugin validate .`: passa. Hook riconosciuti: `session.start`, `classic.SessionStart`, `classic.PreCompact`, `prompt.compose`, `prompt.submit`, `prompt.mention`, `prompt.autocomplete`, `command.run{command=macro}`; `.catch` rilevato sugli hook con effetto; contratto di stato coerente con le letture e scritture.
- `claude plugin test .`: 186 pass, 0 fail, 10 file (184 del collega piu' 2 aggiunti nella verifica finale: guardia delle menzioni con maiuscole e backslash, e una combinazione di piu' campi `userConfig`).
- `tsc -p tsconfig.tests.json`: nessun errore (`strict`, `noUncheckedIndexedAccess`).

I test usano un file system in memoria che risponde agli eventi `fs.*`; i percorsi di tipo Windows sono coperti dai test puri di `paths.ts` (il kit non puo' simulare `C:\...` come radice).

Rigenerare i tipi del motore (non fanno parte del sorgente e vengono rimossi a fine lavoro): creare `.claude-plugin/types/claude-code/` e copiarvi come `index.d.ts` il file `plugin-authoring/types/claude-code.d.ts` della skill inclusa in questa build, ad esempio

```
mkdir -p .claude-plugin/types/claude-code
cp /tmp/claude-0/bundled-skills/2.1.296/d257a2c36078599ff721618fb350d59a/plugin-authoring/types/claude-code.d.ts .claude-plugin/types/claude-code/index.d.ts
```

(il percorso sotto `bundled-skills` cambia con build e utente: cercare `claude-code.d.ts`). Servono a `tsc` (`tsconfig.json` e `tsconfig.tests.json` li includono da `.claude-plugin/types`); `validate` e `test` girano con i tipi del motore. Il contratto di stato `types/index.d.ts` invece e' sorgente e va tenuto.

## Limiti noti e punti non verificati

- Non osservati dal vivo: `prompt.autocomplete`, `prompt.mention` e `prompt.compose` sono provati solo con il motore di prova. Il tipo `Engine` del kit non elenca `prompt.autocomplete` tra le chiamate di `$.prompt`: il test lo solleva con un cast (vedi `tests/support.ts`). Come il motore li usi in una sessione reale (ordine delle righe, ritardi, quando chiama la composizione) non e' stato visto.
- Windows non provato: nessuna esecuzione su Windows. La logica dei percorsi (lettera di unita', maiuscole, UNC, backslash) e' verificata solo con test puri; il comportamento reale di `$.fs.stat` con `resolve` su NTFS (giunzioni, link, nomi 8.3) non e' osservato.
- Ricarica da `/config` e hot reload: il comportamento (moduli ricaricati con `options` nuove, `$.state` conservato) e' ricavato dalla documentazione e dalle note; i test provano l'effetto di ciascuna opzione e l'invalidazione della cache come funzione pura, non una ricarica reale a sessione viva. La conferma che `session.start` rigiri dopo un cambio di opzioni non e' esplicita nella documentazione; per questo lo stato si ripristina con `if-empty`.
- Snapshot in `$.store`: ultima scrittura vince, due sessioni sullo stesso progetto si sovrascrivono; vanno bene solo per statistiche.
- La lista dei file sensibili e' di rifiuto (best effort): non sostituisce le regole di permesso del motore.
- Il riepilogo usa `$.ui.toast` per i successi e `$.ui.log` per i rifiuti: l'aspetto reale non e' stato osservato.
- Un valore di `userConfig` fuori da `min`/`max` impedisce il caricamento del modulo (comportamento del motore): se `/macro` risponde "non disponibile", controllare prima le opzioni.

## Idee di estensione

- Parametri nelle macro (`!review file=src/a.ts`) con segnaposto `{{file}}` e validazione dei valori.
- Macro per progetto e per utente con precedenza esplicita, e un comando `/macro new` che crea il file.
- Convenzioni a livelli (utente, progetto, cartella) come sezioni separate con id distinti.
- Anteprima in un pannello (`ui.render`) invece del solo testo del comando.
- Statistiche d'uso per suggerire le macro piu' usate in cima all'autocompletamento.
- Allegare intere cartelle (`@dir:`) con elenco e tetti, riusando gli stessi controlli dei percorsi.
