# tools-agents-broker

Mod (modulo di hook TypeScript dentro un plugin) per Claude Code, build 2.1.296. Dà al modello strumenti propri (memoria di progetto e checklist), un subagent `reviewer` in sola lettura e un comando `/broker` per la persona. Ogni chiamata del modello passa da validazione rigorosa, livelli di controllo, tetti per turno, conferma dove serve, audit con redazione dei segreti.

Il modello è trattato come un chiamante non fidato: lo schema JSON che gli si mostra è un suggerimento, il motore non lo applica ai tool dei plugin, quindi ogni campo si controlla di nuovo nel codice.

## Cosa dimostra

| Pattern | Dove |
|---|---|
| Registrare tool model-callable con `$.tool.register` e servirli con `tool.call` (un hook per tool, filtrato sul nome completo `mcp__tools-agents-broker__<id>`) | `hooks/register.ts` (`announce`, `serve`, ciclo finale di `register`), catalogo in `hooks/core/specs.ts` |
| Adapter sottile + core puro (solo `register.ts` tocca `$`; il resto riceve le dipendenze come `Ports`) | `hooks/register.ts` (`portsFor`), `hooks/core/handler.ts` |
| Validazione rigorosa dell'input del modello (tipi, intervalli, campi sconosciuti, byte reali, JSON ciclico) | `hooks/core/validate.ts` |
| Livelli `off`/`read`/`write` e tetto di chiamate per turno (le scritture hanno un tetto di un terzo) | `hooks/core/policy.ts`, `hooks/core/config.ts` |
| Politica di conferma al posto del prompt di permesso del motore | `hooks/core/policy.ts` (`confirmation`, `readReply`) |
| `isDeferred` scelto tool per tool | `hooks/core/specs.ts` |
| Persistenza in `$.store` con schema versionato e migrazione v0 -> v1 | `hooks/core/notes.ts` (`ensureSchema`), `hooks/core/storage.ts` |
| Chiavi separate contro le race (una chiave per nota, per checklist, per voce di audit; `mutateKey` con verifica a posteriori) | `hooks/core/storage.ts`, `checklist.ts`, `audit.ts` |
| Ri-registrazione idempotente a ogni `session.start` (hot reload) e nuovo tentativo se la registrazione fallisce | `hooks/register.ts` (`announce`, `healRegistration`) |
| Subagent `$.agent.register` / `$.agent.spawn`, `agent.offer`, correlazione `turn.complete` -> lavoro (anche quando arriva prima dell'id) | `hooks/core/reviewer.ts`, `hooks/register.ts` (`spawnReviewer`, `settleReviewer`) |
| `$.model.complete` e `$.model.classify` con scadenza (gara) e budget, degradazione deterministica | `hooks/core/deadline.ts`, `hooks/core/ai.ts`, `hooks/register.ts` (`summarize`, `labelNote`) |
| Audit con redazione (segreti, email, nome utente nei percorsi) e potatura | `hooks/core/audit.ts`, `hooks/core/redact.ts` |
| Hook di guardia fail-closed (`.catch` che nega) e `tool.check` coerente con la politica | `hooks/register.ts` (ultimo blocco) |
| Stato di sessione tipizzato (`$.state`, atomi con `update`) | `types/index.d.ts`, `hooks/register.ts` |
| Comando `/broker` (`status`, `tools`, `summarize`, `spawn`, `forget`, `export`) | `hooks/core/report.ts`, `hooks/register.ts` (`runBroker`) |

## Architettura

```
 modello
   |  chiama mcp__tools-agents-broker__<tool>  (input = JSON non fidato)
   v
 motore --- tool.call { tool: nome completo } ---> hook di register.ts (serve)
                                                      |  costruisce le Ports sopra $
                                                      v
                                       handleToolCall (core puro, hooks/core/handler.ts)
   1. tool noto?  livello off/read/write           --> deny
   2. tetto di chiamate / scritture del turno      --> deny   (conta anche l'input invalido)
   3. parseArgs: validazione rigorosa              --> deny "invalid input: ..."
   4. ensureSchema: store piu nuovo?               --> deny
   5. redazione segreti (mask | reject)            --> deny se reject
   6. conferma alla persona ($.ui.ask) se la politica la chiede
        subagent o senza interfaccia (-p)          --> deny (mai "si" per default)
   7. execute su Storage  ---------------------->  $.store (n:<id>, c:<lista>, meta)
   8. audit (buildAudit: redige e taglia)  ----->  $.store (a:<tempo><n><hash>)
                                                      |
   { result: testo }  oppure  { deny: motivo } <------+
   (fail-closed: se l'hook lancia, .catch risponde deny)

 dopo una nota nuova:  $.clock.after -> $.model.classify (scadenza + budget) -> etichetta
 persona: /broker spawn -> $.agent.spawn(reviewer) -> turn.complete -> nota di tipo review
```

Il `$.store` ha una chiave per elemento: `meta` (versione dello schema), `n:<id>` (nota, id = hash del testo normalizzato, quindi salvare due volte lo stesso testo è idempotente), `c:<lista>` (checklist), `a:<tempo>...` (voce di audit, mai riscritta). Lo store non ha compare-and-swap: nessun contatore o indice condiviso da leggere-modificare-riscrivere. Il contatore dell'audit e i tetti vivono in `$.state` (di sessione, con `update()` rieseguibile).

### Politica di permesso dei tool che scrivono

Un tool servito con `tool.call` che risponde `{ result }` non passa dal motore dei permessi: non gira nessun tool, quindi non compare nessun prompt. Per questo la mod ha una politica propria (`policy.ts`):

- Cosa salta il prompt di permesso: tutte le chiamate ai 7 tool del broker. Le letture non chiedono mai nulla. Con `confirm=destructive` (predefinito) anche `project_memory_save`, `checklist_add` e `checklist_check` passano senza dialogo; chiede solo `project_memory_forget`, con dialogo che mostra la nota da eliminare e risposta valida solo se è l'etichetta esatta `Elimina` (testo libero = no). Con `confirm=writes` chiedono anche le scritture, con scorciatoia "per questa sessione" che non copre mai le cancellazioni. Con `confirm=never` non chiede nulla (il livello `read` o `off` resta il freno).
- Perché è sicuro: l'effetto è confinato al `$.store` del plugin (nessun file, nessun processo, nessuna rete); l'input è validato e limitato (2000 caratteri e 2400 byte per nota, 200 per voce, 50 voci per lista, 10 liste, tetto di note con compattazione, peso massimo dimostrato sotto i 4 MiB dello store); i segreti sono mascherati o rifiutati prima di salvare; scritture e chiamate hanno tetti per turno; ogni chiamata è registrata; la sola operazione irreversibile chiede conferma; un subagent o una sessione senza interfaccia non possono confermare e quindi vedono negato tutto ciò che richiederebbe una conferma (negare è il valore di riserva, mai consentire).
- Limite: non è una barriera di sicurezza contro un'altra mod o contro l'utente stesso (le mod non sono in sandbox); regole `deny` e hook gestiti restano la difesa in profondità.

### Scelte di `isDeferred`

| Tool | `isDeferred` | Motivo |
|---|---|---|
| `project_memory_save`, `project_memory_search` | `false` (schema nel prompt, costa token a ogni richiesta) | Il modello deve ricordarsi di usarli spontaneamente, senza passare da ToolSearch |
| `project_memory_list`, `project_memory_forget`, `checklist_*` | `true` (dietro ToolSearch) | Usati di rado o su richiesta; la cancellazione è rara e distruttiva, un attrito in più è accettabile |

Limiti rispettati (verificati da un test): `description` sotto 4096 caratteri (massimo che arriva al modello prima del caricamento via ToolSearch), `inputSchema` sotto 65536 caratteri, nome tool `[A-Za-z0-9_-]{1,64}`, `additionalProperties: false` ovunque. Le descrizioni che restituiscono testo scritto da altri avvertono che è dato, non istruzioni.

### Migrazione dello store

`SCHEMA_VERSION = 1`. `ensureSchema` gira a `session.start` e prima di ogni chiamata (costa una `get`): se trova lo schema v0 (un array unico sotto `notes`) scrive una chiave per nota, poi la versione, per ultima cancella il vecchio array (ordine pensato per i crash, idempotente anche da due processi). Se lo store è di una versione più nuova, le chiamate sono negate con il motivo e nulla viene scritto.

## Eventi e API `$` usati

Eventi: `session.start` (migrazione e registrazione), `turn.start` e `turn.complete` (azzeramento dei contatori; i `turn.complete` con `agentId` chiudono i lavori del reviewer), `tool.call` (uno per tool, filtro sul nome completo), `tool.check` (verdetto a secco coerente con la politica), `agent.offer` (il reviewer è visibile al modello solo se `reviewerOffer=model`), `command.run` (`/broker`).

API `$`: `tool.register`, `tool.list`, `agent.register`, `agent.spawn`, `agent.list`, `command.register`, `model.complete`, `model.classify`, `store.get/set/delete/keys`, `state` (atomi `turn`, `usage`, `grants`, `registry`, `jobs`, `audit`, contratto in `types/index.d.ts`), `ui.ask`, `ui.toast`, `ui.log`, `clock.now`, `clock.after`, `fs.write` (solo `/broker export`, percorso relativo `.md`/`.txt`). `claude plugin validate` le elenca nella riga `calls:`.

## Configurazione (userConfig)

| Chiave | Valori | Predefinito | Effetto |
|---|---|---|---|
| `level` | `off`, `read`, `write` | `write` | `off`: nessun tool registrato; `read`: solo ricerca/lista/checklist_list; `write`: tutti |
| `confirm` | `never`, `destructive`, `writes` | `destructive` | Quando chiedere conferma (vedi sopra) |
| `maxCallsPerTurn` | 3-100 | 15 | Tetto di chiamate per turno; le scritture ne hanno uno pari a un terzo (minimo 1) |
| `maxNotes` | 20-1000 | 200 | Oltre, si compattano le note non fissate meno usate; le fissate non più della metà del tetto |
| `redaction` | `mask`, `reject` | `mask` | Segreti mascherati `[REDACTED:...]` oppure salvataggio rifiutato |
| `autoLabel` | booleano | `true` | Dopo il salvataggio, argomento assegnato con `$.model.classify` in background |
| `modelBudget` | 0-200 | 20 | Chiamate `$.model.*` per sessione (0 le spegne) |
| `modelDeadlineSec` | 2-60 | 8 | Scadenza di ogni chiamata al modello; oltre si degrada |
| `reviewerModel` | `inherit`, `haiku`, `sonnet`, `opus` | `sonnet` | Modello del subagent |
| `reviewerOffer` | `command-only`, `model` | `command-only` | Chi può avviare il reviewer |
| `maxReviewers` | 1-5 | 2 | Reviewer attivi insieme (conta anche quelli avviati dal modello, via `$.agent.list`) |

Il modulo rilegge le opzioni in modo difensivo (`parseConfig`): un valore fuori forma torna al predefinito, i numeri vengono riportati nell'intervallo.

### Degradazione

- `$.model.*` non risponde, rifiuta, risponde fuori lista o supera la scadenza: la nota resta senza etichetta, `/broker summarize` restituisce il riassunto deterministico con il motivo; mai un errore al modello. Budget esaurito o `modelBudget=0`: nessuna chiamata.
- Senza interfaccia (`claude -p`): nessuna etichetta automatica né riassunto col modello; le azioni da confermare sono negate con un motivo leggibile.
- Registrazione di tool, agent o comando fallita: non lancia; l'esito è nello stato, `/broker status` lo mostra e si riprova al `turn.start` successivo (non prima di 30 s).

### Audit e redazione

Ogni chiamata (anche negata o invalida) scrive una voce: tool, accesso, esito, chi, anteprima di una riga (max 120 caratteri) e motivo. Per gli input invalidi si registrano solo i nomi dei campi, mai i valori. Il testo passa da `redactForLog` (chiavi note, token, JWT, credenziali in URL, assegnazioni `password=`, email, nome utente in `C:\Users\...` e `/home/...`) prima di essere scritto. La stessa redazione vale per i prompt mandati al modello, per l'export e per le note del reviewer. Si tengono al massimo 500 voci (potatura ogni 25 scritture).

## Come provarla su Windows

Prerequisito: Claude Code 2.1.296 (o compatibile) già installato. Non servono installazioni globali né modifiche a `~/.claude`.

```powershell
claude --plugin-dir C:\percorso\esempi\03-tools-agents-broker
```

Poi, nella sessione:

```
/broker                      stato: livello, tool registrati, memoria, budget, ultime righe di audit
/broker tools                tool offerti e se il motore li vede davvero
/broker summarize 10         riassunto delle ultime 10 note (modello se risponde, altrimenti deterministico)
/broker spawn controlla le modifiche non committate in src/
/broker forget <id>          oppure  /broker forget all --yes  (le fissate restano)
/broker export memoria.md    file relativo alla cartella di lavoro (.md o .txt)
```

Per vedere il modello usare i tool, chiedigli per esempio: "ricorda che in questo progetto i test si lanciano con `npm test` (salva una nota)" e in un turno successivo "cosa abbiamo deciso sui test?". Per cambiare livello o conferme usa `/config` (opzioni del plugin). La cartella `--plugin-dir` è un percorso protetto: modifiche ai file chiedono permesso a seconda della modalità.

## Test e verifica

Eseguiti ora (2026-10-10) sulla build 2.1.296, Linux, nella cartella dell'esempio:

| Comando | Esito |
|---|---|
| `claude plugin validate .` | Validation passed |
| `claude plugin test .` | 88 pass, 0 fail (7 file di test) |
| `tsc -p tsconfig.tests.json` | 0 errori (anche `tsc -p tsconfig.json`) |

In questa verifica è stato aggiunto un campo riservato mancante: `consent` (campo del motore che accompagna una chiamata nata da una pressione della persona) ora è escluso dagli argomenti del modello come `tool`, `tool_use_id`, `agentId`, `requestMeta`; prima avrebbe fatto rifiutare la chiamata come "campo inatteso". Coperto da un test in `tests/core-validate.test.ts`.

I test usano il kit `claude-code/testing` (motore simulato): coprono registrazione per livello, idempotenza dopo reload, validazione, tetti, conferme e rifiuti senza interfaccia, redazione, schema più nuovo, migrazione, fail-closed, reviewer (anche completamento che precede lo spawn), scadenze e budget del modello.

### Rigenerare i tipi

I tipi del motore (`.claude-plugin/types/`) sono file generati e non fanno parte della consegna. Servono per `tsc` e li scrive il motore stesso quando carica il plugin (prima riga `// Written by Claude Code 2.1.296.`). Per rigenerarli: avvia una volta `claude --plugin-dir <cartella>`, oppure copia `types/claude-code.d.ts` dalla skill `plugin-authoring` inclusa nella build in `.claude-plugin/types/claude-code/index.d.ts`. Poi:

```
claude plugin validate .
claude plugin test .
tsc -p tsconfig.tests.json
```

`types/index.d.ts` (alla radice) invece è sorgente: è il contratto dello stato, richiamato da `plugin.json`.

## Limiti noti e punti non verificati

- Non osservato: il modello che chiama davvero i tool (scelta, ordine, qualità delle note), il prompt di permesso e il dialogo di conferma reali, lo spawn reale del subagent e la qualità delle sue revisioni, le risposte reali di `$.model.complete/classify`. I test li simulano con il kit di test; la parte "con modello vero" non è stata esercitata.
- Windows non provato: la mod è scritta senza dipendenze dal sistema (percorsi dell'export validati sia con `/` sia con `\`, redazione di `C:\Users\...`), ma l'esecuzione è stata solo su Linux.
- Lo `$.store` non è atomico: due sessioni che scrivono nello stesso istante la stessa chiave (la stessa checklist, o `touchNote`/`setTopic` sulla stessa nota) possono perdere un aggiornamento. `mutateKey` riduce la finestra, non la chiude; al più si perde un contatore d'uso o un'etichetta.
- `setTopic`/`touchNote` riscrivono l'intera nota: un'etichetta in ritardo e un uso quasi simultaneo possono pestarsi (vedi sopra).
- Il rilevamento dei segreti è per forme note: un segreto con forma inedita non viene riconosciuto.
- La mod non è un confine di sicurezza: gira con i permessi dell'utente e non in sandbox.
- L'adozione di un `turn.complete` arrivato prima dell'id dello spawn dipende da `$.agent.list`; se non risponde, il lavoro resta in attesa fino alla scadenza (30 minuti) e poi è chiuso come fallito.

## Idee di estensione

- Un livello `manage` e una classe di accesso `spend` per tool che costano (rete, modello) con tetti propri.
- Ricerca semantica delle note con `$.model.classify` o embedding calcolati in un processo `$.process`.
- Export/import della memoria tra progetti, con la stessa redazione.
- `tool.describe` per riscrivere le descrizioni in base al progetto o spostare `isDeferred` a runtime.
- Un pannello o una status line con note e checklist aperte (`$.ui`).
- Reviewer con più specializzazioni (sicurezza, test) e coda con priorità; correlazione con `name` dello spawn al posto dell'adozione.
- Lock cooperativo in `$.store` (chiave di lease con scadenza) per le checklist molto contese.
