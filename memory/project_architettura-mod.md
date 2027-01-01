---
name: architettura-mod
description: come è fatta oggi la mod TypeScript in hindsight-mod/ (M2): moduli, gestori in serie, stato di sessione in $.store, battito e sessioni morte, session.end con scadenza, bank, knowledge page, failcheck, recall, evento config, client Hindsight, redazione, benchmark, con i limiti noti
metadata:
  type: project
---

# Architettura della mod (M2)

Le issue unite stanno in `project_stato-e-roadmap.md`. Spec: `spec/fondamenta/spec.md`
(§7 bank, §8 client, §9 stato di sessione, §10 log), `spec/knowledge-page-failcheck/spec.md` e
`spec/recall/spec.md`. Il
perché delle scelte sta in `project_decisioni-prese.md`; le prove dal vivo ancora da fare in
`project_prove-dal-vivo.md`. Una issue che cambia un meccanismo descritto qui aggiorna anche questo
file.

## Moduli

| File | Contenuto |
|---|---|
| `hooks/register.ts` | gestori degli eventi e coda `serial`: `start`, `ensure`, `engineStart`, `endSoon`, `logLeft`, `failcheckOn`, `recallOn`, `retainOn`, `retainGateOn`; UI delle domande (ICH-260): `retainUi`, `repaint`, `answerOn`, `commands`, `uiError` |
| `src/core/config.ts` | config effettiva (ICH-237): `dotSegment`, `projectFileReader` |
| `src/core/banks.ts` | bank (ICH-238): `resolveBanks`, `bankUrl` |
| `src/core/hindsight.ts`, `src/core/http.ts` | client Hindsight: `callHindsight`, `fetchWithin` |
| `src/core/knowledge-page.ts` | knowledge page (ICH-242) |
| `src/core/failcheck.ts` | failcheck (ICH-243, ICH-564, ICH-565), live con la fascia (ICH-244) e marker locali (ICH-245): `failcheck`, `bandRows`, `openBand`, `recordRetainNotArrived`, `recordRerankDegraded` |
| `src/core/recall.ts` | recall (ICH-246, ICH-247, ICH-248, ICH-249): `recall`, un bank o più bank, reranker degradato, scelta e consenso, porta `log`; `line` per il blocco e il pannello |
| `src/core/recall-filter.ts` | filtro del recall (ICH-247): `filterResults` |
| `src/core/multibank.ts` | più bank di lettura (ICH-248): `multiRecall`, ricerche parallele, doppioni, rerank di Voyage e ripieghi |
| `src/core/retain-window.ts` | finestra del retain (ICH-252): `retainWindow`, passi 1–9 del §4 |
| `src/core/retain.ts` | parte veloce del retain a fine turno e contatore (ICH-252): `retainTurn`, `counterOf`; lavoro staccato (ICH-254, ICH-255, ICH-256): `retainGate`, errori del gate sul contatore e avviso, decisione del consenso (`decide`) |
| `src/core/retain-post.ts` | POST del salvataggio (ICH-256): `saveMemory`, item del §11 (`draftItem`, `metadataOf`, `readyItem`, tipo `ReadyItem`, condivisi con le domande da ICH-257), `document_id`, eventi `retain`, `retain_result`, `retain_error` |
| `src/core/retain-questions.ts` | domande di salvataggio (ICH-257): `askToSave`, `openQuestions`, `fallbackContext`, `PROPOSE_PROMPT`, `PROPOSE_SCHEMA`, tipi `SaveQuestion` e `OpenQuestion` |
| `src/core/ui.ts` | testi della UI senza `$` (ICH-260): `questionView` (righe del pannello delle domande), `questionsReply`, costanti `PANE_TITLE`, `NO_SURFACE`, `QUESTIONS_FOOTER`; Inspector (ICH-265): `addDebug`, `debugView`, `opensDebug`, `redrawsDebug`. Id del pannello e nome del comando stanno in `hooks/register.ts`: `claude plugin validate` non legge un nome importato (`requestId=?`, «may register what it does not spell») |
| `src/core/ui-settings.ts` | pannello delle impostazioni senza `$` (ICH-266): `settingsView` (schede, righe e note), tabella delle schede, testi delle chiavi API |
| `src/core/retain-jev.ts` | Jev su TypeSafe (ICH-255): `confirmWithJev`, `JEV_STATE_NOTE`, `JEV_QUESTIONS`; `askJev` e `jevF1` esportati per il benchmark (ICH-496) |
| `src/core/retain-candidates.ts` | candidati del retain (ICH-253): `candidateQuery`, `findCandidates`, tipo `Candidate` |
| `src/core/retain-gate.ts` | gate del retain su OpenAI (ICH-254): `askGate`, `gateUser`, `GATE_PROMPT`, `GATE_SCHEMA`; client OpenAI condiviso con la proposta del context (`askOpenAi`, ICH-257) |
| `src/core/session-state.ts` | stato di sessione (ICH-240), battito e sessioni morte (ICH-241): `bornState`, `openWithoutCard`, `startedAtOf`, `heartbeat`, `clearKeys`, `clearSession`, `lostReporter`, `sweeper` |
| `src/core/debug-log.ts`, `src/core/redact.ts` | log di debug (`lastEvents`, ascoltatore `listen` per l'Inspector) e redazione (`redact`) |
| `src/core/bench/` | benchmark `gate`, `filtro` e `recall` (ICH-496, ICH-497, ICH-498): `dataset.ts`, `args.ts`, `gate.ts`, `metrics.ts`, `report.ts`, `filtro.ts`, `filtro-report.ts`, `recall.ts`, `recall-report.ts`, `run.ts` (`main`); lo lancia `bench/main.ts` alla radice del repo, fuori dalla mod |
| `src/ports/ports.ts` | porte del core |

## Gestori in serie (`hooks/register.ts`)

- I gestori della mod passano dalla coda `serial`: una chiamata `$` lenta ritarda anche gli eventi
  dopo. `serial` restituisce l'esito del lavoro in coda.
- Da ICH-543 `session.end` passa da `endSoon`: scrive subito il buffer del log fuori coda, aspetta
  la coda al massimo 0,5 s (`END_QUEUE_WAIT_MS`, sleep annullato con `AbortController`, sleep
  rifiutato = nessuna scadenza) e aspetta tutto `end()` se è partito; altrimenti `end()` resta in
  coda.
- Decisione dell'utente: a `/exit` dietro un gestore fermo manca `session_end` e la scheda la toglie
  la ricerca delle sessioni morte.
- Dai tipi 2.1.330 il limite di 1,5 s di `session.end` è di orologio, anche durante le attese `$`.

## Scadenza di `session.end` (ICH-571, ICH-570)

- Opzione A dell'utente: `endSoon` legge `$.clock.now()` all'inizio e fissa la scadenza a
  `END_DEADLINE_MS` (1 s). Entro la scadenza finiscono l'attesa della coda e l'attesa delle
  scritture in volo (`sealed` e `seal()` in `close(until)`); dopo la scadenza non parte nessuna
  `delete`.
- Eccezioni: se la prima lettura dell'orologio rifiuta, la scadenza non c'è (`until` vuoto): le
  `delete` partono tutte, anche nella chiusura tardiva, e l'attesa di `sealed` resta al massimo 1 s
  (`SEALED_WAIT_MS`). Se rifiuta lo sleep di 0,5 s (`END_QUEUE_WAIT_MS`), l'attesa della coda non ha
  limite.
- `clearKeys` legge l'ora prima di ogni `delete`, scheda compresa; un orologio che rifiuta in quel
  momento vale come scadenza passata. Dopo la scadenza lascia le chiavi con la scheda e torna
  `store_error` `deadline: <n> keys left`. Una `delete` già partita non si ferma: una `delete` lenta
  subito prima della scadenza può sforare lo stesso i 1,5 s (limite noto, spec §9).
- Con la scadenza, anche la chiusura tardiva dietro un gestore fermo non cancella niente: le chiavi
  le toglie la ricerca delle sessioni morte.
- Misura dal vivo (2.1.330, `spike/ich-571/`): `delete` a 3,9 MiB 6–14 ms con punte vicine a 1 s, in
  parallelo non più veloci; `next.budget.remainingMs` resta fermo durante i `$`.
- Da ICH-570 `session.end` senza la sessione corrente dell'id scrive gli errori della pulizia (solo
  se ci sono) nel file di quell'id con `logLeft`. La data viene dalla scheda (`startedAtOf`); senza
  scheda da `usage()` se l'id è ancora quello di `$.session.id()` (aspettato solo in quel caso,
  ICH-573), altrimenti dall'ora dell'evento.
- La config del log di `logLeft` viene da `/config` e dal file del progetto, letto con un
  `projectFileReader()` nuovo (quello delle sessioni ricorda l'ultima lettura). `session.end`
  aspetta `logLeft` al massimo fino a 300 ms dopo la scadenza (`END_LOG_MS`, con `Promise.race`):
  il lavoro non si ferma e può finire dopo. Senza scadenza lo aspetta tutto.

## Stato di sessione (ICH-240, ICH-573, ICH-587)

- Chiavi `s:<id>:`. La scheda `meta` = `{ startedAt, seenAt, root }` è riservata e si scrive per
  prima.
- `bornState` (core, `SessionPort.surfaces`) crea lo stato solo con superfici e fuori dai turni dei
  subagenti, che leggono soltanto la scheda. `claude -p` non tocca lo store.
- `SessionState` ha `set`, `delete`, `update`, `take` e `close`, con una coda per chiave in cui la `set` entra prima di
  aspettare la scheda. `take(nome)` (ICH-258) legge e cancella nella coda della chiave: chi arriva secondo trova la
  chiave assente (`value` `undefined`); una lettura o una cancellazione rifiutata, o lo stato sigillato, danno `error`
  senza valore e la chiave resta. Una `take` arrivata mentre la chiave ha un'operazione in corso (un'altra `take`, o la
  `set` che rimette una domanda) dà subito chiave assente, senza leggere lo store (review #2 di ICH-258): senza questa
  regola un Sì arrivato durante il ripristino faceva una seconda POST. Da ICH-676 (ADR 0036) `take` legge con
  `getVersioned` e cancella con `deleteIf`: fra due istanze della mod, senza coda comune, la domanda si consuma al più
  una volta; una cancellazione condizionale che risponde falso vale come chiave assente (la chiave resta alla
  pressione dopo), e una chiave letta assente non si cancella; una lettura senza versione numerica vale come lettura
  rifiutata (`op` `get`). `StorePort` ha `getVersioned`, `setIf` e `deleteIf`
  (vero o falso, la versione non esce dalla porta); i finti dei test tengono le versioni con `tests/unit/versions.ts`,
  anche il `fakeStore` del kit. `update(nome, next)` (ICH-252) legge, calcola e scrive nella coda della chiave: una lettura
  rifiutata vale come chiave assente e la chiave non si riscrive (review), e il valore calcolato torna sempre, anche con la scrittura rifiutata, senza scheda
  o dopo `seal()`, insieme agli errori.
- `session.end` chiude solo `e.sessionId`, con flush del log e pulizia dello store in parallelo. Un
  `turn.complete` dopo `session.end` non riapre (`ended`). Gli errori dello store vanno nel log come
  `store_error`.
- Da ICH-573 una scheda nuova e il file del log prendono l'inizio da `$.session.usage().startedAt`
  (`engineStart` in `hooks/register.ts`, non rifiuta mai): il lancio, il momento del `/clear`,
  invariato al reload; con `--resume` il primo inizio, quindi il file vecchio della sessione
  (decisione dell'utente). Senza un valore valido vale l'ora dell'evento. Una scheda valida vince
  sempre.
- Da ICH-587, alla nascita con lo store letto senza scheda (`absent`, solo con un'interfaccia),
  `start()` legge l'ultimo file del log (`lastEvents`). Non scrive `session_start` se
  `openWithoutCard`, negli eventi dal più recente, trova un `store_error` `set` sulla scheda prima
  di incontrare `session_start` o `session_end`, anche senza `session_start` nel file (decisioni
  dell'utente, spec §9).
- Da ICH-546 il log sceglie il file dal totale (`target` in `src/core/debug-log.ts`, byte UTF-8): file dopo oltre 3 MiB
  già scritti, con un totale oltre 4 MiB, o con una continuazione già presente. Così dopo un reload le righe vanno
  nell'ultimo file, lo stesso che legge `lastEvents`. Un buffer oltre 4 MiB si divide in gruppi di righe consecutive
  (`groups`, formati in `event`); ogni gruppo va intero in un file, quindi il file corrente può chiudersi con spazio
  libero. Un evento oltre 4 MiB lascia `{"ts","event","too_large"}`. Limiti
  accettati dall'utente: un reload durante la scrittura di una riga grande può mettere una riga più recente nel file 1;
  una scrittura fallita a metà può lasciare un `-2` vuoto, che chiude il file 1 e dopo un reload può dare un secondo
  `session_start`.
- Limite noto (ICH-572): un reload senza superfici non legge la scheda e oggi scrive anche un secondo
  `session_start`.

## Battito e sessioni morte (ICH-241, ICH-578, ICH-579)

- `heartbeat` riscrive `seenAt` ogni 60 s nella coda di `meta`. Dopo un reload riparte al primo
  evento, con un battito subito.
- La ricerca (`sweeper`, una al minuto, senza `await` e fuori da `serial`) cancella le sessioni senza
  battito da oltre 10 minuti e le orfane, mai la corrente né le chiavi senza `s:`.
- Alla nascita la scheda dello stesso id senza battito vale come morta (`claude --resume` dopo un
  crash), anche quella segnata da un `session.end` senza conteggio (`endLife`, ICH-653). Con una
  `delete` rifiutata niente stato, e nuovo tentativo all'evento dopo.
- `lostReporter(record)` passa le domande perse a `recordLostQuestions` una volta per morte di un id.
  Da ICH-264 `sweeper` e `openSession` lo ricevono come argomento (`lost`) e `sweepKeys` lo chiama
  **prima** delle `delete` (`save`), poi gli dice se la cancellazione è rimasta a metà (`done`). Se la
  porta restituisce un rifiuto, le chiavi di quella sessione restano e `Swept.lost` porta `refused`
  (con `life`): la ricerca dopo riprova (sezione UI, «Domande perse»). Da ICH-653 alla nascita no:
  `openSession` chiama `sweepKeys` con `force`, che cancella lo stesso, poi richiama `save`; il primo
  rifiuto torna in `retried`, uno rimasto in `refused` con `life`, e lo stato nasce (niente stato solo
  con una `delete` rifiutata). `store_sweep` solo se la ricerca pulisce o cancella qualcosa.
  Con l'id il reporter ricorda la vita morta (`life`, il `seenAt` della scheda; `sweepKeys` riceve
  `{ id, life }`): un'altra morte dello stesso id passa anche se la pulizia della prima l'ha finita
  un altro processo (seconda review di ICH-264, #3). Le orfane hanno `life` `undefined`.
- Da ICH-578 anche `prompt.submit` e `turn.complete` del loop principale battono, senza `await`, se
  l'ultimo `seenAt` accettato dallo store (`beaten`) ha più di 60 s. Il confronto sta nella coda di
  `meta` e i suoi rifiuti non vanno nel log.
- Limite noto (spec §9): con l'intervallo chiuso, più di 10 minuti senza eventi del loop principale,
  anche in un turno lungo, valgono come morte.
- Da ICH-579 lo stato che la mod lascia (id nuovo dopo `/clear`, reload) passa da `retire` → `seal()`
  (niente scritture nuove, nessuna cancellazione) e va nella mappa `sealed`. `session.end` di
  quell'id senza sessione corrente aspetta le scritture in volo al massimo 1 s (`SEALED_WAIT_MS`),
  poi `clearSession`.
- Non coperto: dopo un reload e la riapertura dello stesso id, `session.end` (ramo con sessione
  corrente) non aspetta `sealed`.

## Bank (ICH-238)

- `resolveBanks` è puro e si chiama a ogni evento con la porta `oneRepo` dell'evento (un solo
  `$.session.repo()`). Chi usa i bank (ICH-246, ICH-253) passa la stessa porta, come fanno la
  knowledge page e il failcheck.
- L'evento `bank` non scrive mai il remote né gli URL. Con `@ ? # ;` nell'identità, slug e identità
  vanno come `[REDACTED]`.
- I nomi `.` e `..` non arrivano all'URL (ADR 0029): nella config sono `invalid` (`dotSegment` in
  `config.ts`), uno slug così ripiega sulla cartella, una cartella così porta `auto` al core.
  Ogni altra fonte la ferma `callHindsight` (ICH-555): ultimo segmento di `bankUrl` o parametro di percorso `.` o
  `..` → `kind: 'invalid'` senza `fetch`; la knowledge page non aspetta il server per quell'esito.

## Knowledge page (ICH-242)

- Gestore `classic.SessionStart`: `next(e)` parte subito; in coda `serial` vanno solo `ensure` e la
  scrittura dell'evento, l'attesa del server sta fuori.
- `classic.SessionStart` arriva prima di `session.start`: `ensure` apre una sessione solo con un id
  nuovo, anche a `session.start`.
- **Verificata in shadow (ICH-499, 2026-12-22, `doc/verifica-knowledge-page-ich499.md`):** blocco uguale al legacy in
  Trinity e fuori da git (45 sessioni su 45); attesa 16/32 ms a caldo e 42/88 ms a server appena riavviato (p50/p95); con il server fermo `not_ready` dopo
  20,1 s.
- **Pagine del bank del progetto (ICH-798, ADR 0040):** `knowledgePage` legge dai bank di `mental_model_inject_banks`
  (default `auto`), nell'ordine; a ogni bank dopo il primo chiede solo gli id ancora senza contenuto. Gli id li decide
  `resolveConfig`: se il file del progetto ha `mental_models` e non un `mental_models_inject_ids` valido, la chiave
  effettiva `mental_models_inject_ids` diventa la lista degli id definiti. Dal vivo, sull'ultimo commit
  della PR, 24 sessioni su 24 uguali al legacy in 8 progetti, in Trinity e fuori da git; provati anche due bank, `live` in
  una sessione di prova, `compact` e `clear` (rapporto §10).
- `mental_models` è l'unica chiave con `kind` `objects` e regola `only` (solo nel file del progetto; da `/config` è
  `blocked`). Le voci malformate restano nella lista, non danno un id (come quelle con id `.` o `..`) e non lanciano: `resolveConfig` gira in `start()` prima del log, e un
  errore lì spegnerebbe la mod senza una riga.
- Nell'evento `knowledge_page` i nomi dei bank (`banks`, `pages[].bank`) passano da `bankEvent`.
- **Limite noto:** un progetto senza `hindsight-mod.json` usa gli id di default, che di solito nel suo bank non esistono:
  nessuna pagina, senza avviso. Dal 2026-12-23 i 7 progetti con pagine sue sulla VPS ce l'hanno, fuori da git (ICH-505).
- **In `live` sulla VPS dal 2026-12-24** (ICH-505, `doc/passaggio-knowledge-page-ich505.md`): la mod è installata come link
  al checkout principale, il legacy è spento. Il gestore non controlla se un altro hook ha già messo il blocco: con il
  legacy riacceso i blocchi sarebbero due.

## Failcheck (ICH-243, ICH-244, ICH-245)

- `prompt.submit` lancia `failcheckOn` senza `await`: solo `origin.kind` `composer` senza `isMeta`,
  con `terminal` o `desktop` in `$.session.surfaces()`, un controllo in volo per sessione, config del
  prompt presa prima delle attese.
- Vale il §7.3 di `spec/knowledge-page-failcheck/spec.md` (ICH-564): un'operazione nata prima della
  finestra non si segnala anche con un retry recente. `failcheck_page_limit` con la parte intera
  oltre 100 è `invalid` (ADR 0030).
- Due testi: nel log il bank con un segreto è `[REDACTED]` e l'errore passa da `redact` prima del
  taglio; nella fascia il nome codificato e l'errore com'è, come il testo di oggi (`Render` in
  `failcheck.ts`).
- Da ICH-244, con `live`: `failcheck()` legge `store.keys()`, toglie i gruppi con la chiave
  `fc:seen:<bank>|<created>` e fa i passi 1, 2 e 5 del §10, fermandosi al primo rifiuto (`step` nell'evento).
  Una lettura rifiutata salta il prompt (`delivery_failed`, decisione dell'utente del 2026-11-23). Il
  passo 5 (`clean`) gira a ogni controllo live con lo store leggibile, anche senza avviso, con il
  limite `max(failcheck_window_hours, 24)` ore (`CLEAN_MIN_HOURS`, `cleanLimit`). Gli errori
  dello store tornano in `errors`, con il bank delle chiavi `fc:seen:` passato da `logName`
  (`logSeenKey`), e `failcheckOn` li scrive come `store_error`.
- Da ICH-245, marker locali (§9): `failcheck()` legge `store.keys()` e le chiavi `fc:local:`, `fc:rr:` e
  `fc:rr-notified` anche in shadow (solo letture; in shadow `fc:seen:` non conta). In live una `get`
  rifiutata salta il prompt come `keys`. Passo 3: via le `fc:local:` mostrate; passo 4: `fc:rr-notified` =
  `ts` di adesso, poi via tutte le `fc:rr:` lette; il passo 5 toglie anche `fc:local:` e `fc:rr:` scadute
  con `cleanLimit` (decisione dell'utente). Evento con `local`, `rr_events`, `rr_notify`; nel log i
  messaggi dei marker passano da `redact`.
- Da ICH-597 la chiave `fc:rr:<id>` della sessione del controllo (`FailcheckPorts.sessionId`, da
  `cur.id`) non si cancella intera ai passi 4 e 5: `dropRr` passa da `inRrQueue`, la stessa coda di
  `recordRerankDegraded`, e `dropRead` la rilegge e toglie solo i `ts` letti all'inizio. Le chiavi
  delle altre sessioni restano cancellate intere, senza condizione (ADR 0011; l'ADR 0036 non mette questo caso fra
  i suoi tre).
- `recordRetainNotArrived` e `recordRerankDegraded` (core, porte `MarkerPorts` + config, id della sessione
  per il reranker) scrivono solo con `live` e `surfaces()` non vuoto e restituiscono il rifiuto
  (`StoreFailure`) senza lanciare. Il reranker ha una coda per processo (`rrQueue`): un processo ha una
  sessione alla volta. `recordRerankDegraded` lo chiama il recall in `live` (porta `degraded`, ICH-249);
  `recordRetainNotArrived` lo chiama il retain dopo una POST fallita (porta `notArrived`, ICH-256).
- Passo 1 (`deliver` in `failcheckOn`): `openBand().add` aggiunge l'avviso alla lista
  `s:<id>:fc:open` con `state.set`, poi `$.ui.invalidate`. `openBand` tiene in memoria l'ultima lista
  accettata dallo store, mette in serie aggiunte, letture e «Chiudi», e dopo un reload rilegge la
  chiave. Con la lettura rifiutata non scrive: sovrascrivere perderebbe gli avvisi aperti.
- Fascia: gestore `ui.render` di `AbovePrompt`. Dai tipi 2.1.330 la fascia chiede una riga per plugin
  (`e.plugin`) e `AbovePromptList` le impila, quindi `next(e)` è la catena della riga della mod e
  blast-radius ha la sua riga. La mod mette sempre gli avvisi sotto `next(e)`, e da ICH-262 la domanda del
  pannello sopra gli avvisi (sezione UI); con `hasSurvey`
  restituisce solo `next(e)`. Un gestore di `AbovePromptList` (matcher `plugin: '*'`) mette la riga
  della mod in fondo, riconoscendola da `$.plugin.name` o `<name>@…` (decisione dell'utente,
  review). Le righe vengono da `bandRows` (core), con il tetto `BAND_CHARS` (20.000 caratteri di
  testo, poi `… altre <N> righe`). «Chiudi» (`fc-close`, tasto `c`)
  chiama `closeBand`, che cancella la chiave anche dopo un reload, prima di ogni evento. `end()`
  chiede un nuovo disegno, perché dopo `/clear` `start()` arriva solo al primo evento dell'id nuovo;
  `start()` lo chiede a ogni apertura della sessione nella mod.
- Kit di test: un `ui.render` finto è il disegno sotto la mod; se la mod lo avvolge, `drawn()` lo
  mostra come nodo `{ type: 'engine' }`. Un `ui.invalidate` finto toglie il nuovo disegno del kit.
- Visto dal vivo: `/cost` (comando locale) non avvia il failcheck. Un prompt nel composer di Claude Code
  Desktop lo avvia (2026-11-23, `reference_api-mod-verificate.md`).

## Recall (ICH-246, ICH-247, ICH-248, ICH-249)

- `prompt.submit` chiama `recallOn` dopo `ensure`, per ogni prompt (anche `isMeta`, comandi e prompt dei plugin). In
  `live` lo aspetta e chiama `next` con il blocco in fondo a `context`; in `shadow` lo lancia senza `await` e chiama
  subito `next(e)`. Un recall per prompt, senza code e senza stato; config del prompt presa prima delle attese.
- `recall()` (core, `src/core/recall.ts`) restituisce il blocco; null con `off` o senza bank di lettura. Ogni evento va
  alla porta `log` di `RecallPorts` appena è pronto (ICH-249): così in `live` l'evento `recall` arriva prima della
  domanda. Una porta del log che rifiuta o lancia perde solo quell'evento. Non lancia mai: ogni errore diventa
  `recall_error`.
- La porta `log` dell'hook scrive in coda `serial`, solo se la sessione è ancora aperta; dopo l'evento `recall` con
  `outcome` `asked` (solo `live`) fa il `flush` del log (buffer di 1 s), così un reload durante la domanda non perde la
  riga. Senza domanda basta il timer del buffer: il prompt non paga la riscrittura del file.
- Più bank (ICH-248, `src/core/multibank.ts`, `multiRecall`): un solo payload, una `callHindsight` per bank con
  `Promise.all`; un bank in errore dà una lista vuota senza eventi. Liste tagliate a `recall_per_bank_candidates`,
  doppioni con la chiave di `" ".join(text.lower().split())` (`PY_SPACE` di `knowledge-page.ts`), poi `merge` `none`,
  `single-source`, `voyage`, `rerank-failed-min-score` o `interleave-fallback`. L'alternanza usa le liste senza
  doppioni. Voyage con `fetchWithin`, chiave solo nell'header; ogni voce di `data` va controllata, una sola fuori
  formato vale `json`; un `index` ripetuto vale solo la prima volta (ADR 0018 estesa). I campi dell'evento (`merge`, `rerank_error`, `min_score`, `min_score_filtered`,
  `per_bank_counts`) arrivano già pronti e vanno nell'evento `recall` dopo `banks`. I nomi di `per_bank_counts` sono
  quelli di `bankEvent`. Letture della spec: `project_decisioni-prese.md`, 2026-11-28.
- Reranker degradato (§8): `recall()` calcola i messaggi anche con un bank (risultati prima del taglio del §9) e li
  passa alla porta `degraded` di `RecallPorts` solo in `live`; una porta che rifiuta non cambia il recall. L'hook
  chiama `recordRerankDegraded` con `cur.id` senza `await` (il prompt non aspetta lo store) e scrive un
  `StoreFailure` in `store_error`, in coda.
- `recall_max_results_multibank` e `recall_min_rerank_score` sono soglie testo (`floor`, la prima con la regola
  dell'intero > 0); `recall_per_bank_candidates` e `recall_rerank_timeout` non valgono mai `null`.
- Il core ha il ramo `live` completo (decisione A di ICH-247): l'evento `recall` dice `injected`/`asked`, poi
  `RecallConsentPort.ask` riceve le memorie da chiedere e l'evento `recall_consent` (`n`, `answer`, `wait_ms`) segue;
  con `yes` le memorie chieste vanno nel blocco. Una porta che rifiuta dà `recall_error` e nessun blocco. In `shadow` la
  porta non si chiama mai.
- Domanda (ICH-249, `askRecall` in `hooks/register.ts`): `no_ui` senza pannello se `origin.kind` non è `composer`, se
  `$.session.surfaces()` è vuoto o se un'altra domanda aspetta (variabile di modulo `asking`, azzerata da `register`).
  Altrimenti `$.ui.open` di `hindsight-recall` con `focus` e `closeOnEscape`; `isPlaced` falso dà `no_ui`. Attesa con
  `$.process.run(['sleep', '0.25'])` fino a 60 s su `$.clock.now`; un rifiuto o un exit code diverso da 0 dà `timeout`. Le risposte arrivano dai
  `onPress` dei bottoni `recall-yes` e `recall-no` e dall'hook `ui.close` con origine `person` (`no`); vale la prima.
  Nel `finally` la mod chiude sempre il pannello, anche con `no_ui` (decisione dell'utente del 2026-11-28). Il pannello
  si disegna con `ui.render` di `Pane` e `requestId` `hindsight-recall`, solo mentre la domanda aspetta.
- Filtro (`src/core/recall-filter.ts`, `filterResults`): gira anche in `shadow`, sui risultati già tagliati e con la
  query del payload. Bypass con `scores.reranker` ≥ soglia; i candidati vanno ad Anthropic con `fetchWithin`, con le
  etichette `[0]..[n-1]` nell'ordine dei risultati (ADR 0039, ICH-774: con la posizione nei risultati e un buco, Haiku
  inventa una voce per l'indice mancante). `parse` vuole esattamente le etichette `0..n-1`. `classifier_*` sono `null`
  se la chiamata non parte; con chiave vuota `classifier_model` c'è, `classifier_latency_ms` e `classifier_candidates`
  sono `null`. `classifier_candidates` è il numero dei candidati inviati, anche con il fail-open. `classifier_error`:
  `missing_key`, `timeout`, `network`, `http <stato>`, `json` (anche fuori schema), `refusal`. `routing` conta le
  route: in fail-open `bypass` vale 0, quindi i bypass di quella chiamata sono `n_results - classifier_candidates`.
- Scelta (§11) in `recall.ts`: con automatici vale `consent_recall_high`, senza vale `consent_recall_medium`. Il testo
  vuoto si toglie dopo la scelta: automatici tutti vuoti fanno cadere le medium (`dropped`).
- `recall_result_filter_timeout` e `recall_result_filter_threshold` sono `number`, mai `null`.
- `error` di `recall_error`: `timeout`, `network`, `http <stato>`, `json` (anche risposta fuori formato), `invalid`,
  o il messaggio di un'eccezione. `banks` dell'evento passa da `bankEvent`. Memorie tutte con testo vuoto: `injected`
  vuota e `outcome` `dropped`.
- Trailer del blocco = `TRAILER` di `knowledge-page.ts`.
- Provato dal vivo (ICH-503, 2026-12-18, VPS, `doc/verifica-recall-ich503.md`):
  - hook in `live`: p50/p95 2558/3817 ms con un bank e 2537/3358 ms con due bank, contro 2820/4218 e 3088/4557 del
    legacy; hook in `shadow` 2–7 ms;
  - `recall_error` `timeout` dopo 10 s con il server muto e `network` con il servizio fermato, senza blocco;
  - Voyage giù → `rerank-failed-min-score`, senza chiavi `fc:rr:`;
  - blocco nel transcript identico a quello passato a `next`;
  - con due bank il filtro ha dato `classifier_error` `json` (fail-open) 3 volte. ICH-774 ha trovato la causa
    (`doc/verifica-filtro-ich774.md`): un bypass in mezzo ai risultati lasciava un buco negli indici dei candidati
    (`0, 2, 3, 4`) e Haiku rispondeva `0..4`. Il conto «5 candidati inviati» di ICH-503 era sbagliato: con il
    fail-open `routing.bypass` vale 0. Corretto con l'ADR 0039: dopo, 0 `json` su 81 sugli stessi insiemi.

## Retain (ICH-252, ICH-253, ICH-254, ICH-255, ICH-256)

- `turn.complete`: `ensure` in coda, poi `retainOn` fuori coda e prima di `next(e)`: solo senza `agentId`, con
  `retain_mode` diverso da `off` e `surfaces()` non vuoto. Con `off` nessun evento. Da ICH-256 `live` vale `live`. Gli
  eventi vanno nel log in coda senza attesa, solo se la sessione è ancora aperta (`retainLog`).
- `retainTurn` (core): `isAborted` → `retain_skip turn_incomplete` senza leggere le righe; `$.session.messages()` (porta
  `messages` di `RetainPorts`, non in `SessionPort`); `retainWindow`; contatore `s:<id>:retain` con `state.update`.
  Restituisce la finestra quando il gate parte, altrimenti null. Non lancia mai: un errore dà `retain_error` con `where`
  (`turn`, `counter`).
- Lavoro staccato (ICH-254, ICH-255, ADR 0010): il gestore aspetta `next(e)`, poi lancia `retainGateOn` con `void`,
  fuori dalla coda, con la config del turno, lo stato `cur.state` e l'adapter `RetainUiPort` su `$.ui.log`.
  `retainGate` (core): `resolveBanks` → `findCandidates` sui bank di lettura → `askGate` → `confirmWithJev` → evento
  `retain_gate` (`action`, `reason`, `duplicates`, `latency_ms`, `jev_score` e `jev_probs` a 2 decimali,
  `jev_latency_ms`, `error`, `preview` 300 code point, `candidates`, `decision`). Poi: `skip` → `retain_skip` con
  `gate_<reason>`; errore → `gateError`; `no_ui` e `drop` → `retain_skip` (`no_ui`, `consent_drop`); `save` →
  `saveMemory`; `ask` → `askToSave` solo in `live` (in `shadow` niente oltre `retain_gate`). Gate sovrapposti ammessi; un reload o `/clear` perdono l'evento e
  l'avviso (la guardia `current === cur`, anche nell'adapter di `$.ui.log`) e lo stato chiuso rifiuta il decremento.
  Un errore imprevisto dà `retain_error` con `where: gate`, anche nel `catch` di `retainGateOn` (dal kit non si
  raggiunge: `retainGate` non lancia); un log che lancia non fa rifiutare la promessa.
- Decisione (§10, ICH-256, `decide` in `retain.ts`): errore → `error`, `skip` → `skip`; sicura = `retain` con context
  non vuoto (il gate fa già `strip`) → `consent_retain_sure`; incerta = `uncertain` o `retain` senza context →
  `consent_retain_uncertain`; `ask` con `RetainUiPort.available()` falso → `no_ui`. `available()` si chiede solo per
  `ask`; l'adapter dà sempre falso fino a ICH-260. Stessa decisione in `live` e in `shadow`.
- POST (§11, ICH-256, `saveMemory` in `retain-post.ts`): `content` con la guida (`strip` compatibile con Python) o la
  finestra; `document_id` = id della sessione + primi 12 hex di `crypto.subtle.digest('SHA-256')` della finestra
  redatta; tag e scope dallo slug e dal bank di scrittura risolti al gate. Evento `retain` prima della POST, anche in
  `shadow`, che si ferma lì (decisione dell'utente): niente `git`, POST, `retain_result` né marker. In `live`:
  `session.git()` e `session.cwd()` in parallelo (un `cwd()` che rifiuta toglie solo il campo), `timestamp` da
  `clock.now()` (rifiuto → `retain_error` `where: post`, nessuna POST), item con le chiavi del §11 e metadata non vuoti,
  POST con `callHindsight` (`/memories`, `async: true`, 10 s). 2xx, anche con corpo non JSON → `retain_result`;
  errore → `retain_error` `where: post` e `notArrived("non arrivato al server — <errore>")`. Uno slug che `bankEvent`
  nasconde resta nascosto in `bank`, tag e `response`.
- Hook (ICH-256): `SessionPort.cwd()` = `$.session.cwd()`; `SessionPort.git()` = `gitInfo`, due `$.process.run` senza
  `cwd` (parte dalla cartella della sessione) con `timeoutMs` 5000, ognuno vuoto da solo su rifiuto, exit code diverso
  da 0 o `$.process` assente. `notArrived` chiama `recordRetainNotArrived` senza attesa e scrive uno `StoreFailure` come
  `store_error`, solo nella sessione aperta. La POST e il marker non hanno la guardia: partono anche dopo `/clear`
  (decisione dell'utente).
- Domande di salvataggio (§12, ICH-257, `askToSave` in `retain-questions.ts`): item della POST con `context: ''` e
  `timestamp` = `createdAt` (una lettura di `clock.now()` in parallelo con `metadataOf`); context iniziale dal gate,
  altrimenti dalla proposta (`askOpenAi` con `PROPOSE_PROMPT` e `PROPOSE_SCHEMA`, user = contenuto del §4, `squeeze`;
  errori in `proposal_error`: tipi del client, `format: <campo>`, `empty`, `missing_key`), altrimenti `fallbackContext`
  da `repo`/`branch` dei metadata. Scrittura `state.set('q:<id>')` con `id` = `crypto.randomUUID()` dell'adapter: dopo
  `/clear`, `session.end` o un reload lo stato sigillato rifiuta → `retain_skip no_pending` con `error`, mai domande
  orfane. Dopo la scrittura `RetainUiPort.changed()` (un errore si ignora; l'adapter è vuoto fino a ICH-260) e
  `retain_question`. `bank`/`bankUrl` veri, come la POST; nel log la riga di ripiego usa lo slug di `bankEvent`
  (review #1): `redact` non riconosce le credenziali in uno slug come `repo?token=abc`, quindi ogni testo nuovo che
  porta lo slug e finisce nel log passa da `bankEvent` (vale per ICH-258 e ICH-260). Senza stato (`state` assente) `no_pending` prima della proposta, così nessuna richiesta a OpenAI va
  sprecata; con lo stato sigillato la proposta parte lo stesso (manca un lettore di `closed`, review #2). `openQuestions` (per la UI, senza chiamanti fino a ICH-260):
  legge lo store, ordina per `createdAt`, poi salvataggio prima del ritiro, poi id (ICH-259), riconosce `kind: save` e
  `kind: invalidate`, ricostruisce la domanda con i soli campi della forma; una forma sbagliata dà `retain_error` `where: questions` (`format: <campo>`,
  campi dell'item col punto, `item.tags`) e si cancella; `undefined` da `get` (chiave tolta da una risposta) si salta.
  Decisioni 1–8 dell'utente sul piano (`project_decisioni-prese.md`). Test: `tests/unit/retain-questions.spec.ts`
  (vettori `post` e `context_di_ripiego`, costanti confrontate col testo di `spec/retain/spec.md`, matrice del consenso
  con `available()` in `live` e `shadow`, `openSession` vero sopra uno store finto per `session closed`).
- Risposte (§13, §14, ICH-258, `answerQuestion` in `retain-questions.ts`, senza chiamanti fino a ICH-260): riceve le
  porte `http`, `clock`, `ui`, `log` e lo stato con `take` e `set`. `state.take('q:<id>')` toglie la domanda: chiave
  assente → niente; errore dello store, stato assente o sigillato → `retain_error` `where: questions` e la domanda
  resta; forma non valida → `retain_error` `format: <campo>` (la chiave è già cancellata). Poi `changed()` e con No
  `retain_consent` `discarded`. `wait_ms` usa una lettura di `clock.now()` fatta all'ingresso, prima di `take`, dentro
  una funzione `async`: un orologio che rifiuta o che lancia in modo sincrono dà `null` (review #3 e #4). Con un
  orologio che lancia in modo sincrono `fetchWithin` dà `network` senza richiesta, quindi la domanda torna nello store. Con Sì: context = `redact(strip(testo))` con
  `explicit` se `strip(testo)` è diverso dal context della domanda e, redatto, non è vuoto né uguale al context della
  domanda (ICH-633: la riga di ripiego non è redatta, confermata com'è resta `fallback`, cambiata anche solo nel
  segreto va alla POST redatta), altrimenti quello della domanda; POST con `postItem` (estratta
  da `saveMemory` in `retain-post.ts`, stessa POST del §11) sul `bankUrl` della domanda, item con il context scelto.
  Riuscita → riga ed evento `saved`. Fallita (anche una porta che lancia) → `state.set` della domanda con il context
  scelto, `changed()` solo se è tornata, riga, evento `error` con `restored`; mai `notArrived`. Non guarda
  `retain_mode`: l'evento porta quello del momento. `retain_consent` ha sempre i nove campi, con `null`. La domanda ha
  `slugHidden` quando `bankEvent` nasconde lo slug (scritto da `askToSave`): allora il `context` di `retain_consent`
  ha `[REDACTED]` al posto dello slug (`item.metadata.repo`), mentre POST e riga hanno il testo vero. La maschera è
  `hideSlug` di `banks.ts`, usata anche da `saveMemory`: forma vera e forma di `encodeBank`, questa senza distinguere
  maiuscole e minuscole. Dal testo della persona lo slug si toglie prima di `redact`, che può toglierne solo una parte
  e lasciare il resto nel log (seconda review, #1); dal context di una domanda rimessa si toglie anche nella forma
  `redact(slug)`. Il log protetto `eventLog` sta in `retain-post.ts` e lo usano `retainGate`, `openQuestions` e
  `answerQuestion`. Dalla terza review: `hideSlug` accetta più slug e fa una sola passata (un segnaposto riletto si
  rompeva con uno slug come `red`), senza distinguere maiuscole e minuscole nemmeno per la forma vera; lo slug nascosto
  si toglie anche dal `context` degli eventi `retain` e `retain_question`, per ogni origine. Da ICH-633 (ADR 0034) il
  context del gate (`verdict` in `retain-gate.ts`: `redact(strip(...))`) e della proposta (`redact(squeeze(...))`)
  nasce redatto: store, UI, riga, log e POST hanno lo stesso testo; la riga di ripiego resta con lo slug vero. Anche
  `preview`, i claim e `contradiction_reason` escono da `verdict` redatti, per ultimi (review di ICH-633). Al Sì il
  campo si confronta con il context della domanda prima di `redact`: intatto resta della sua origine, cambiato (anche
  solo nel segreto) va alla POST redatto con `explicit`, salvo se redatto è vuoto o uguale al context. Il
  `context` di `retain`, `retain_question` e `retain_consent` con lo slug nascosto passa da `hideInLog`
  (`retain-post.ts`), la regola dei due ordini nata per il motivo di `invalidate_question`, con lo slug cercato vero,
  compresso, redatto e redatto compresso; per il testo della persona i due ordini partono dal testo prima di `redact`. Se `redact`
  cambia un pezzo dello slug dentro il context in modo diverso da come lo cambia sullo slug da solo, nessuna forma si
  trova: se nel testo resta un pezzo dello slug di almeno 8 code point di fila (`SLUG_PIECE`), il log ha solo il
  segnaposto (seconda review di ICH-633, slug `repo?key=<valore>&pwd=abc` e context con `pwd=abc/settings`). Costo
  accettato: un testo che nomina il repo con lo slug nascosto va nel log come solo segnaposto. Resta un frammento
  più corto di 8 code point, come `repo?`. Altro limite: un Sì arrivato durante la scrittura che crea la
  domanda si perde senza eventi (commento su ICH-260). Dalla seconda review: la coda di «una volta sola» vale dentro
  una istanza di `SessionState`, quindi due stati della stessa sessione (reload con una risposta in volo) possono
  leggere la stessa domanda. Dentro lo stesso caricamento del modulo lo chiude la decisione A1 di ICH-260 (attesa di
  `sealed`, punto «Pressione» più sotto); fra due caricamenti la cancellazione condizionale di `take` (ADR 0036,
  ICH-676). Limite: una
  risposta arrivata dopo `/clear` o `session.end` non salva (lo stato sigillato rifiuta `take`); una POST in volo alla
  chiusura parte, ma se fallisce la domanda non torna. Decisioni 1–11 dell'utente (`project_decisioni-prese.md`).
  Test: `tests/unit/retain-questions.spec.ts` (due Sì insieme, POST fallita e ripristino, context, righe esatte, slug
  nascosto), `tests/unit/session-state.spec.ts` (`take`).
- Ritiro delle memorie smentite (§10 punto 5, §12, §13, §14, ICH-259). `retainGate` ricava i candidati smentiti dagli
  indici `contradicted` del gate, nell'ordine della lista, con `id` non vuoto; con un errore del gate o di Jev nessuno.
  La decisione (`keep`, `no_ui`, `ask`) va in `retain_gate.invalidate`, assente senza contraddizioni; `available()` si
  chiede una volta sola per gate, anche quando serve al salvataggio e al ritiro. Dopo il ramo del salvataggio: `keep` e
  `no_ui` → `invalidate_skip`, anche in `shadow`; `ask` in `live` → `askToInvalidate` (`retain-questions.ts`), in
  `shadow` niente. `saveMemory` restituisce falso quando la memoria non arriva al server (POST fallita, orologio che
  rifiuta): allora `retainGate` esce senza eventi sul ritiro. Il ritiro si chiede anche dopo `consent_drop`, `no_ui` o
  `no_pending` del salvataggio. `askToInvalidate`: `createdAt` è quello della domanda di salvataggio scritta nello
  stesso turno, senza leggere l'orologio; solo senza quella domanda fa una lettura di `clock.now()`. Poi
  `state.set('q:<id>')` con `memories` (`id`, `text`, `bank` e `bankUrl` del candidato), `changed()`,
  `invalidate_question` (`id`, `ids`, `reason` calcolato in `askToInvalidate`); orologio che rifiuta, stato assente o
  scrittura rifiutata → `invalidate_skip` `no_pending` con `error`. `answerQuestion` sulla forma `invalidate`: No →
  `invalidate_consent` `discarded`; Sì → per ogni memoria nell'ordine prima `readMemory` e poi `invalidateMemory`
  (`retain-post.ts`, ADR 0037, ICH-661). `readMemory` è `callHindsight` con `get` su `/memories/{memory_id}`, 10 s: 404
  → `missing`; 2xx con `text` stringa e `state` `valid` o `invalidated` → testo, stato e `reason`, il motivo del
  ritiro (null se non è una stringa); altrimenti l'errore (`http <stato>`, `timeout`, `network`, `invalid`, `json`,
  `format: text`, `format: state`). Una memoria assente, già ritirata con un altro motivo o con il testo diverso da quello della domanda
  (confronto esatto) si salta: niente PATCH, una riga «memoria NON ritirata — …» e una voce `{id, why}` in `skipped`.
  Una già ritirata con il motivo della domanda (PATCH di un Sì precedente scaduta ma arrivata, review #1) conta come
  ritirata, senza PATCH. Altrimenti `invalidateMemory`: `callHindsight` con `patch` su
  `/memories/{memory_id}`, corpo `{state: 'invalidated', reason}`, 10 s. `callHindsight` codifica l'id come i nomi dei
  bank e rifiuta `.` e `..` con `invalid`. Per la PATCH 2xx, anche con corpo non JSON, vale come ritirata. Il primo
  errore, della lettura o della PATCH (anche una porta che lancia), ferma le altre. Nessun errore → una riga per
  memoria, ritirata o saltata, ed evento `invalidated`, anche con `ids` vuoto. La riga «memoria ritirata» suggerisce
  il ripristino `PATCH <bankUrl>/memories/<id> con {"state":"valid"}` con il `bankUrl` della domanda e l'id codificato
  con `encodeBank`, veri anche con lo slug nascosto nel log; il clip a 300 vale solo per il testo (ADR 0038,
  ICH-663). Errore → `state.set` della domanda con
  le memorie dalla prima non riuscita in poi (le saltate no), `changed()` se è tornata, le righe delle saltate e poi
  una riga sola del ritiro fallito (con «Già ritirate» e con l'invito a riprovare solo quando si applicano), evento
  `error` con `ids` (le ritirate), `skipped` e `restored`. `invalidate_consent` ha sempre gli otto campi, `skipped`
  compreso. Limite: fra GET e PATCH la memoria può ancora cambiare (la PATCH non accetta una condizione). Nella mod `available()` è falso fino a ICH-260,
  quindi una contraddizione dà `invalidate_skip` `no_ui`. Dalle due review: un `available()` che rifiuta o lancia
  vale `no_ui` per tutte e due le domande, nel controllo condiviso di `retainGate` (prima un `ask` del salvataggio dava
  `retain_error` `where: gate`), e non ferma la POST diretta; `askToSave` restituisce il `createdAt` della domanda
  scritta e `askToInvalidate` lo riusa, così l'ordine regge con un orologio che arretra; `createdNow` copre anche
  l'orologio che lancia in modo sincrono (`no_pending`); la riga «memoria ritirata» usa il `clip` del §5 (299 code
  point più `…`), diverso dal `clip` degli eventi (primi 300). Il `reason` di `invalidate_question`: senza slug nascosto
  `redact` sul motivo intero, poi il taglio a 300; con lo slug nascosto calcola i due ordini (`hideSlug` poi `redact`, e `redact` poi
  `hideSlug`) e scrive il testo solo se coincidono, altrimenti il solo segnaposto. Perché: la maschera dello slug può
  togliere la chiave che fa riconoscere un segreto (slug `repo?password`, motivo `repo?password=<valore>`), e `redact`
  per primo può togliere solo un pezzo dello slug. Lo slug si cerca anche nella forma `squeeze(slug)`: il gate comprime
  gli spazi del motivo e lo slug li tiene, quindi con un repo che ha due spazi di fila nel nome i due ordini
  coincidevano senza togliere niente (terza review). Due ordini uguali non provano che lo slug sia stato trovato: ogni
  trasformazione che il gate fa sul motivo va ripetuta sullo slug. Da ICH-633 la regola sta in `hideInLog`
  (`retain-post.ts`), che `askToInvalidate` usa per il motivo e che vale anche per il `context` di `retain`,
  `retain_question` e `retain_consent`. Il motivo ora nasce redatto (ADR 0034): con lo slug `repo?password` il log
  scrive `repo?[REDACTED]`, il limite accettato nell'ADR.
  Decisioni 1–12 dell'utente (`project_decisioni-prese.md`).
  Test: `tests/unit/retain.spec.ts` (matrice dei tre `consent_*`), `tests/unit/retain-questions.spec.ts` (vettori
  `post` con contraddizione e `ritiri`, ordine in fila, righe esatte).
- Jev (§9, ICH-255, `src/core/retain-jev.ts`): `confirmWithJev` chiama TypeSafe solo su un `retain` del gate con
  `retain_jev_enabled`; chiave `typesafe_api_key` con trim, vuota → `jev: missing_key` senza richiesta. Finestra intera
  (sha256 uguale a `sha256_finestra_jev` per le 200 finestre di `jev2`, anche le 3 che il gate taglia). Errori con i
  tipi del §8 (decisione 1 dell'utente su ICH-255): corpo non JSON o non oggetto → `jev: json`, `answers` non oggetto →
  `jev: format: answers`, prima chiave non valida nell'ordine di `JEV_QUESTIONS` → `jev: format: <chiave>`. Un errore di
  Jev diventa `skip` con `gate_error` e tiene preview, context, claim e contraddizioni del gate; F1 strettamente minore
  della soglia → `skip` con `jev_rejected`. `JEV_STATE_NOTE` e `JEV_QUESTIONS` sono copiati in sorgente e confrontati con
  `costanti` dei vettori.
- Errore del gate o di Jev (`gateError`, §6, §14): `state.update` del contatore con `count` = max(0, count − 1) e
  `gateErrorNotified` vero, anche con N = 1; `notified` = flag falso prima. In `live` la prima volta una riga con
  `RetainUiPort.log`; in `shadow` stesse scritture e nessuna riga. Poi `retain_skip` con `gate_error`, `error` e
  `notified`. `where` dei `retain_error`: `counter` (scrittura del decremento), `notice` (riga che lancia).
- Gate (§8): chiave `openai_api_key` con trim, vuota → `missing_key` senza richiesta ma dopo i candidati (decisione A1–A5
  dell'utente su ICH-254, 2026-11-30). I testi dei candidati non si redigono di nuovo. Busta della risposta sbagliata o
  `content` JSON non oggetto → `json`; validazione delle 10 regole → `format: <campo>`. `GATE_PROMPT` e `GATE_SCHEMA`
  (con `maxItems` 5, mandato a OpenAI) sono copiati in sorgente; i test li confrontano con `costanti` dei vettori.
- Test del gate: `tests/unit/retain-gate.spec.ts` (costanti, corpo della richiesta, `gate_input`, sha256 delle 200
  finestre di `jev2` lette da `fixtures/jev2/windows.jsonl`, 37 casi di `gate_validazione` con l'errore esatto della
  mod), `tests/unit/retain-jev.spec.ts` (costanti, corpo della richiesta, 12 casi di `jev` con l'errore esatto della
  mod, sha256 della finestra di Jev sulle 200 finestre), `tests/unit/retain.spec.ts` (`retainGate`, contatore, avviso,
  `where`; da ICH-256 le combinazioni del consenso, i 6 casi `post` con `JSON.stringify` per l'ordine delle chiavi,
  errori della POST, slug nascosto), `tests/mod/hooks.test.ts` (fetch e sleep che non rispondono mai: `next(e)`
  risponde; `shadow` e `live` con tre turni: errore del gate, contatore a 2, avviso solo in `live` e una volta per
  sessione, intercettato con `on('ui.log')`; da ICH-256 POST in `live` con `process.run` finto, `git()` che rifiuta o
  esce con 128, `retain` in `shadow`, marker `fc:local:` con failcheck `live`, POST dopo `session.end`, gate
  sovrapposti con lo stesso `document_id`).
- **Provato dal vivo il 2026-12-01** (Claude Code 2.1.333, REPL in tmux sulla VPS, server 1.3.0, bank di prova
  `hsmod-prova-ich256` poi cancellato, `retain_every_n_turns: 1`, chiavi OpenAI e TypeSafe vere): gate e Jev veri
  rispondono (gate 3,7–4,6 s, OpenAI accetta lo schema strict con `maxItems` 5; Jev 140–183 ms). Una decisione semplice
  («porta 7311, log in …») ha Jev 0,39 → `jev_rejected`; una causa radice con workaround verificato ha Jev 0,63–0,77 →
  `save`. La POST `/memories` dà 200 con `async: true` e `operation_id`; l'estrazione finisce in circa 7 s con 2 fatti
  `world`; il documento ha `tags`, `document_metadata` (`source`, `cwd`, `session_id`, `repo`, `branch`, `commit` di 12
  hex), `observation_scopes` `[["claude-code"]]` e `retain_params.context`. `metadata.cwd` è il percorso fisico (link
  risolti). Dopo `/cd` in un repo senza commit: `cwd` nuovo, `branch` sì, `commit` assente, tag `repo:<cartella nuova>`.
  `/clear` con il gate in volo (recall dei candidati rallentato di 12 s): la POST parte lo stesso, nessuna riga del gate
  né nel log chiuso né in quello nuovo. Server spento: candidati vuoti senza errore, `retain_error` `network` `where:
  post`, marker `fc:local:` scritto dal lavoro staccato, avviso del failcheck al prompt dopo, anche in una sessione nuova;
  il marker sparisce dopo che l'avviso lo mostra. In `shadow`: `retain` senza POST né `retain_result`. Con il server
  spento la sovrapposizione di un turno (`retain_overlap_turns: 1`) fa salvare di nuovo il fatto del turno prima
  (nuovo `doc_id`, `duplicates` 0 perché i candidati mancano).
- **Provato dal vivo il 2026-12-05 (ICH-501**, Claude Code 2.1.337, REPL in tmux sulla VPS, server 1.3.1, bank
  usa-e-getta `hsmod-prova-ich501` poi cancellato, `consent_retain_sure: ask`; rapporto `doc/prova-ich501.md`): un Sì
  dà la POST del §11 con le chiavi in ordine, la riga «memoria salvata» fuori dal contesto e `retain_consent` `saved`;
  un No dà `discarded` senza richieste né righe; con il server spento il Sì dà `error` `network`, la riga «NON
  riuscito … La domanda resta aperta» e la domanda di nuovo nello store con lo stesso id, e il Sì dopo salva una volta
  sola. Una smentita del gate dà la domanda di ritiro dopo quella di salvataggio dello stesso turno; il ritiro con la
  seconda PATCH a 500 ritira la prima, ferma le altre, rimette la domanda con le sole memorie rimaste e dà solo la riga
  «ritiro … NON riuscito … Già ritirate»; il Sì dopo ritira il resto con la riga «memoria ritirata … Per ripristinarla:
  invalidate_memory con restore=true». Il limite F1 della prova (la risposta al ritiro non rileggeva le memorie e
  ritirava anche una memoria cambiata dopo la domanda) è chiuso da ICH-661 con la rilettura prima della PATCH (ADR
  0037). F3 (il tool MCP suggerito agisce solo sul bank dello shim) è chiuso da ICH-663: la riga suggerisce la PATCH
  REST con `{"state":"valid"}` (ADR 0038).
- Contatore (§6): con N = 1 niente lettura né scrittura. Un errore dello store, o lo stato assente (`no session state`),
  dà `retain_error` `where: counter` e la decisione resta quella del valore calcolato.
- `retainWindow` (§4): riusa `cp`, `strip` e `redact`. Prima riga del comando = `split('\n')[0]`, primi 200 code
  point, senza strip; prefissi con `startsWith` alla lettera; `input` valido solo se oggetto non array. `no_content` solo
  senza turni e senza file.
- `retain_window_max_chars` vale almeno 30 (ADR 0032): sotto, la formula del §4 passo 9 darebbe l'intestazione da sola
  (30 code point), oltre il budget.
- Test: `tests/unit/retain-window.spec.ts` (26 casi del vettore `finestra`, token `ghp_` al taglio, tetto),
  `tests/unit/retain.spec.ts` (contatore), `tests/mod/hooks.test.ts` (collegamenti).
- Candidati (§7, ICH-253): `candidateQuery` prende inizio del primo turno user e fine dell'ultimo assistant, in code
  point (budget 1498 più `\n\n`). `findCandidates` riceve la query (vuota → nessuna richiesta) e fa il recall sui bank
  di lettura uno alla volta, senza `limit`. Risposta fuori formato → lista vuota per il bank; memoria fuori formato
  saltata (ADR 0018). Doppioni con `dedupKey`, esportata da `multibank.ts`; al massimo 8, poi nessun altro bank.
- Completamento: una lettura di `now()` dà la scadenza comune (`retain_gate_timeout`); una lettura per documento, GET
  `/memories/list` con timeout min(rimasto, 5 s). Orologio che rifiuta = scadenza passata. Stesso `document_id` da più
  bank = un gruppo, GET sul bank del primo. I fatti entrano solo se il totale resta entro 40, con `document_id` del fatto
  (o null) e il bank del gruppo. Non lancia mai. Lo chiama `retainGate` (ICH-254).
- Test: `tests/unit/retain-candidates.spec.ts` (vettori `query_candidati` e `candidati`, risposte fuori formato).
  L'orologio finto avanza solo alle letture del modulo: la fetch finta annulla la lettura di `fetchWithin` prima della
  richiesta e quella dopo non avanza.

## UI: pannello delle domande, fascia, riga di stato, `/exit` e domande perse (ICH-260 … ICH-264)

Spec: `spec/ui/spec.md` §1–§11, §14, §15.

- **Domande perse** (ICH-264, spec §11): tre pezzi, con la logica nel core (`src/core/ui.ts`) e lo store come porta.
  - *Conteggio a `session.end`* (`lostOn` in `hooks/register.ts`, `lostAtEnd` nel core): dentro `end()`, prima della
    pulizia, nei due rami. Con la sessione aperta chiama `state.seal()` (niente scritture nuove, attesa di quelle in
    corso), poi conta le chiavi `s:<id>:q:` e applica `exitStop` ai loro id; se una domanda non era nell'avviso di
    `/exit` scrive `ui:lost:<id>:<seenAt>` = `{ n }` (ICH-650, sotto) con `raiseLost` (la chiave non ha il prefisso
    `s:`). Tutto corre
    contro la scadenza di 1 s di `session.end` (`until`): passata, niente conteggio e niente riga, le chiavi restano
    con la scheda (`store_error` `deadline`) e le domande le trova la ricerca delle sessioni morte. Uno sleep che
    rifiuta vale come nessuna scadenza (nel kit senza `clock.sleep` il conteggio si aspetta tutto). Senza chiavi
    nello store (`claude -p`: né `state` né `stored`) nessuna lettura. Un avviso di `/exit` che non si legge vale come
    nessun avviso. I rifiuti vanno in `ui_error` `where: lost` prima di `session_end`; nel ramo senza sessione
    corrente (reload e uscita, sessione lasciata da `/clear`) niente righe. Dalla review (PR #58): `lostAtEnd`
    restituisce `{ errors, unsaved }`. Con `unsaved` (`keys`, la get della scheda o la get o la `set` di `ui:lost:`
    rifiutate) `end()` salta la
    pulizia: le chiavi restano con la scheda, e passati 10 minuti la ricerca delle sessioni morte conta le domande
    (#1; da ICH-653 la scheda si segna morta e la ricerca le conta subito, sotto). Il #2 (somma con un conteggio di un'altra vita dello stesso id) è sostituito da ICH-650: una chiave per
    morte, niente somma (sotto). `lostOn` passa a `lostAtEnd` il flag `late`, vero quando vince lo sleep della
    scadenza: da lì nessuna chiamata nuova allo store, e una chiamata in volo finisce da sola (#3). La scadenza
    non è `unsaved`: la pulizia parte lo stesso e dopo la scadenza non cancella niente. Dalla seconda review: `stop`
    è asincrono e, oltre a `late`, legge l'orologio prima di ogni chiamata (#4: la risposta dello store può arrivare
    dopo la scadenza e prima di quella dello sleep); `lostOn` ha `onLate`, che dà a `end()` i rifiuti di una chiamata
    finita dopo la scadenza, scritti in `ui_error` subito prima di `session_end` (#6).
  - *Sessioni morte:* la porta `recordLostQuestions(sessionId, n, life?)` è `recordLost` del core (niente con `n`
    0), data a `lostReporter`; `sweep` e `bornState` passano `reportLost` alla fondamenta, che scrive il conteggio prima delle
    `delete` (review #1). I rifiuti tornano in `Swept.lost[].refused` e `lostRefused` li scrive in `ui_error`. Qui
    `exitStop` non si applica: la spec scrive con `n` maggiore di 0 anche dopo un avviso di `/exit`. Qui la scrittura
    non somma: due sessioni che puliscono la stessa morte scrivono lo stesso valore. Dalla terza review (#2)
    `recordLost` legge prima la chiave e scrive solo un conteggio più grande (da ICH-650 è `raiseLost`, sulla
    chiave della morte): un altro processo che pulisce una morte già pulita a metà conta meno domande e non scrive
    sopra il totale. Una lettura rifiutata torna come rifiuto, quindi le chiavi restano. Il rifiuto della ricerca va
    nel log di `current`, non della sessione che ha avviato la ricerca (#6).
  - *Raccolta* (`collect` → `collectLost`): dentro `sweep`, dopo ogni ricerca che parte e sempre a `session.start`
    (`atStart`), quindi una alla volta (flag `sweeping`). Solo con `terminal` o `desktop` e con lo stato della
    sessione. Somma le chiavi `ui:lost:`, aggiunge `lostText(n)` alla lista `s:<id>:ui:open` con `state.set` (una
    sessione lasciata rifiuta, e le chiavi restano), poi cancella le chiavi lette, chiede il ridisegno e scrive
    `ui_lost` (`sessions`, `n`). Un valore di un'altra forma conta 0 e la chiave si cancella; una chiave che non si
    legge resta. Dalla review (#4): `collectLost` riceve `alive` (`current === cur`). Se la sessione finisce dopo la
    consegna la raccolta non cancella le chiavi; se finisce durante le `delete`, rimette nello store quelle con un
    conteggio e risponde 0, senza `ui_lost`. Dalla seconda review: prima di ogni `delete` controlla `alive` e
    rilegge la chiave; un conteggio cambiato dopo la lettura resta nello store (la stessa morte ricontata con più
    domande) e la raccolta dopo lo consegna intero, con una ripetizione. Il ripristino riguarda solo le chiavi
    cancellate davvero e, da ICH-650, usa `raiseLost` sulla chiave intera: tiene il più grande fra il suo conteggio
    e uno scritto nel frattempo, e salta un conteggio 0. In `collect` i rifiuti
    sulle chiavi `ui:lost:` vanno nel log della sessione aperta adesso (`current`), gli altri in quello della
    sessione che raccoglie. `sweep` tiene la promessa della ricerca in volo (`sweeping`): un `session.start` che la
    trova in volo raccoglie quando finisce, e un orologio che rifiuta salta solo la ricerca (#5). Dalla terza
    review: `collectLost` ricontrolla `alive` dopo la rilettura, prima della `delete` (#3), e a sessione finita
    restituisce `unrestored`, i conteggi che `restoreLost` non ha rimesso. `collect` li tiene nella variabile del
    modulo `unrestored` e li riprova all'inizio di ogni raccolta, prima del controllo della fascia (#1); `register`
    la azzera. In `lostOn`, `stop` rilegge `late` dopo l'attesa dell'orologio (#5).
  - *Una chiave per morte* (ICH-650, sostituisce la somma descritta sopra): `lostKey(id, life?)` dà
    `ui:lost:<id>:<life>`, con `life` = `seenAt` della scheda, o `ui:lost:<id>` senza scheda valida (orfana). La sola
    regola di scrittura è `raiseLost(store, key, n, stop?)` in `ui.ts`: get, poi `set` solo se il conteggio presente
    è più piccolo (da ICH-677 lettura versionata e `set` condizionale, sotto); una get rifiutata torna come rifiuto. `addLost` e `writeLost` non ci sono più. `recordLost` riceve
    `life`, che `lostReporter` ora passa a `record` (la ricerca e `openSession` lo avevano già in `Dead.life`).
    `lostAtEnd`, dopo `exitStop`, legge la scheda con `lifeOf` di `session-state.ts` (lo stesso `readMeta` della
    ricerca): get rifiutata → `unsaved`; poi `raiseLost`, con `stop` fra get e set. Anche una get rifiutata di
    `ui:lost:` dà `unsaved`. `LostCount` è `{ key, n }` e `restoreLost` usa `raiseLost` sulla chiave intera. Così
    pulizia della nascita a metà e `session.end` scrivono la stessa chiave (la scheda morta resta finché le altre
    chiavi non vanno via), e una morte nuova dello stesso id ha una chiave che la raccolta in corso non ha letto.
  - *Operazioni condizionali* (ICH-677, ADR 0036; cambia le chiamate allo store descritte sopra): `readVersioned(store,
    key)` in `session-state.ts` è la lettura versionata (`getVersioned`) comune a `take` e alle chiavi `ui:lost:`; un rifiuto dello store o una
    risposta senza versione numerica tornano come rifiuto `get`. `raiseLost` fa al massimo `LOST_TURNS` = 3 giri, il
    primo incluso: `stop`, `readVersioned`, confronto «solo un numero più grande», `stop`, `setIf` con la versione letta (0
    per la chiave assente). `setIf` falso → giro dopo; al terzo torna il rifiuto `set <chiave>: chiave cambiata 3
    volte`, che i chiamanti trattano come ogni rifiuto. Un rifiuto dello store ferma subito i giri. `stop` si chiede
    prima di ogni chiamata, quindi `lostAtEnd` non lo chiede più da sé prima di `raiseLost`; la scadenza non è un
    rifiuto. `collectLost` rilegge con `readVersioned`, salta la chiave assente o con il conteggio cambiato, e cancella con
    `deleteIf` sulla versione riletta: solo un `deleteIf` vero entra in `deleted` (quindi nel ripristino), un falso non
    è un errore. Test: le gare in `ui.spec.ts` (`racing`: un altro processo subito prima di una chiamata; `bump` per
    il cambio di versione senza scrittura), nel kit `lostWorld` con le versioni e il gancio `other`; i finti scritti
    dentro un test usano `versionedGetSet`. Un test del kit fallisce se l'adattatore `setIf` perde `ifVersion`.
    Tempi dal vivo con lo store a 4 MiB meno 4 000 caratteri (2026-12-09, VPS, Claude Code 2.1.340,
    `doc/spike-ich677.md`; 240 catene in serie): prefisso del conteggio (`keys` e due `get`) 17–21 ms di mediana; un
    giro sulla chiave assente 12–17 ms, sulla chiave presente scritta con una `set` normale 24–32 ms; tre giri con tre
    conflitti 51–68 ms; catena intera 69–88 ms. 10 catene su 240 oltre 0,5 s e **2 su 240 oltre la scadenza di 1 s**
    (1 031 e 1 595 ms). Le chiamate lente dello store ci sono come per le `delete` di ICH-571 (43 su 3 120 oltre
    100 ms, la più lenta 1 428 ms): la catena da 1 595 ms ha dentro quella chiamata, che passa la scadenza da sola;
    quella da 1 031 ms ha una chiamata di 959 ms al più e passa la scadenza come somma, e le misure non dicono se con
    un giro solo restava sotto. La catena parte dal conteggio, non dall'inizio di `session.end`: 2 su 240 è un limite
    inferiore. Limite accettato (seconda review, #2, spec UI §11): dopo tre conflitti a `session.end` la scheda si
    segna morta anche se un altro processo ha già contato la stessa morte, e la ricerca dopo può ricontarla sotto una
    seconda chiave. Con 3 processi in parallelo la mediana sale a 96–185 ms e in un
    giro lo store ha rifiutato con «Lock file is already being held». Oltre la scadenza valgono le regole di sopra.
  - *Fascia:* `lostBand = openBand('ui:open')`, la stessa lista del failcheck con un altro nome (`openBand(name)` in
    `failcheck.ts`). Il Box `fc` ha le righe del failcheck, una riga vuota se ci sono tutti e due, poi `lostRows`
    (solo `Hindsight` in grassetto) e il solo `Chiudi` (`fc-close`), che chiude le due liste: rifiuto su `fc:open` in
    `store_error`, su `ui:open` in `ui_error` `where: lost`.
  - *Limiti:* con la pulizia di `session.end` non finita (scadenza, gestore fermo) la ricerca delle sessioni morte
    riconta le domande rimaste: avviso doppio, o avviso dopo un `/exit` ripetuto (accettato). Una sessione finita
    con un conteggio non raccolto, ripresa con `claude --resume` e poi morta, ha due chiavi, una per morte, e
    l'avviso dice la somma (ICH-650). Due limiti di ICH-264 (resume entro 10 minuti dopo un conteggio rifiutato a
    `session.end`; store che rifiuta sempre la chiave `ui:lost:` della morte) sono chiusi da ICH-653 (sotto). Un avviso già disegnato va
    via con le chiavi della sessione che esce (spec §14). Le due finestre fra due chiamate consecutive (una scrittura
    di un altro processo fra rilettura e `delete` della raccolta, o fra lettura e `set` di `raiseLost`) sono chiuse da
    ICH-677 con le operazioni condizionali dello store (voce «Operazioni condizionali» sopra). Una chiave rimasta perché cambiata fa contare due
    volte la parte già consegnata. Due morti orfane dello stesso id hanno la stessa chiave, e la seconda può restare senza un avviso
    suo. Il #4 della terza review (una morte nuova dello stesso id senza avviso suo) è chiuso da ICH-650. Resta
    aperto il #7: un rifiuto tardivo arrivato mentre `session_end` aspetta la sua ora nel logger non va nel
    log (`event` di `debug-log.ts` legge l'orologio prima di mettere la riga nel buffer). I conteggi in
    `unrestored` vanno via con un reload o con l'uscita del processo. Quarta review (APPROVABILE CON RISERVE):
    corretto il doppio `ui_error` (in `lostOn` il flag `counting` dice a `expired` se il conteggio è ancora in
    corso; solo allora i suoi rifiuti sono tardivi). Aperti, LOW: un reload fra consegna e `delete` della raccolta
    vale come fine della sessione (`alive` è `current === cur`, e `register` azzera `current`), quindi l'avviso si
    ripete e la prima consegna non ha `ui_lost`. Il #3 della quarta review (un `session.end` subito dopo una pulizia
    della nascita a metà contava due volte le domande del processo morto) è chiuso da ICH-650. Limiti nuovi della
    chiave per morte (review della PR #59, LOW): un battito in volo della vecchia istanza dopo un reload, con
    un'uscita subito e la pulizia di `session.end` a metà, cambia il `seenAt` della scheda dopo la scrittura della
    chiave; dopo 10 minuti la ricerca scrive le domande rimaste sotto un'altra chiave, e l'avviso dice n + k (con
    la chiave per id restava n). Fra `keys` e `lifeOf` in `lostAtEnd`, la ricerca di un altro processo (scheda
    vecchia di oltre 10 minuti) può cancellare la scheda: `session.end` scrive la chiave orfana e il numero
    raddoppia, come prima con la somma. Review mirata della PR #59 (LOW): una pulizia di `session.end` non finita,
    poi una ripresa entro 10 minuti senza fascia e un crash, mette le stesse domande sotto due `seenAt` (il battito
    cambia la scheda), e l'avviso le conta due volte; al passaggio di versione una chiave `ui:lost:<id>` non
    raccolta e la stessa morte ricontata sotto la chiave nuova si sommano una volta. Terza review (LOW): lo stesso
    doppio conteggio dopo una pulizia sbagliata, rimasta a metà, di una sessione viva ma ferma (PC sospeso), poi
    battito e crash; e una sessione orfana con una chiave `ui:lost:<id>` più grande non raccolta non scrive a
    `session.end`, quindi le sue domande non entrano nell'avviso (prima si sommavano). Causa comune dei doppi
    conteggi: `seenAt` cambia a ogni battito; un'identità della vita scritta una volta nella scheda li chiuderebbe
    (decisione dell'utente aperta).
  - *Store che rifiuta il conteggio* (ICH-653, decisioni dell'utente del 2026-12-07, spec §11): due regole nel core.
    (A) `lostAtEnd` riceve `now` (l'ora che `lostOn` legge per la scadenza; senza `until` niente) e, quando resta
    `unsaved` per `keys` o per get o `set` di `ui:lost:`, chiama `endLife` di `session-state.ts`: get della scheda e,
    se è valida e viva a `now`, `set` con `seenAt = min(seenAt, now) - DEAD_MS - 1`, con `stop` prima della `set`.
    Non dopo una get della scheda rifiutata, né con la scheda già morta (pulizia della nascita a metà). Un rifiuto va
    in `errors` (`ui_error` `where: lost`). La nascita dello stesso id e la ricerca di ogni altra sessione trovano la
    scheda morta e contano sotto `ui:lost:<id>:<seenAt segnato>`; `end()` non cambia. (B) `sweepKeys(…, force)`:
    solo `openSession` passa `force`; un primo rifiuto di `save` non ferma `clearKeys`, poi `save` gira di nuovo (lo
    spazio liberato basta a uno store pieno). `bornSwept` mette ogni `refused` in `unrestored` come
    `{ key: lostKey(id, life), n }`, e `lostRefused` scrive `retried` e `refused` in `ui_error`. `lostReporter.pending`
    non cambia: dopo una pulizia forzata a metà l'evento dopo non richiama `record`. Scartati: resume da
    `classic.SessionStart` (`injectsOn` esclude `resume`, e un reload che rilancia il segnale cancellerebbe domande
    vive: serve uno spike), archivio di riserva fuori da `$.store`, lettura del log. Limiti: store che rifiuta anche
    la `set` della scheda; reload o uscita con il conteggio solo in `unrestored`; due processi con lo stesso id; il
    disegno legge `s:<id>:q:` per id (`questions` in `register.ts`), quindi dopo un resume, prima del primo evento,
    pannello e fascia possono mostrare le domande del processo morto. Gara (review di ICH-653, LOW): la ricerca di
    un altro processo che pulisce la scheda segnata negli stessi millisecondi del resume cancella per ultima la
    scheda nuova (`clearKeys` toglie `meta` per ultima, la nascita non la rilegge); fino al battito dopo le domande
    nuove sono orfane. Esisteva già per le schede morte da oltre 10 minuti (ICH-241).
  - *Test:* `ui.spec.ts` (testi, conteggio, chiave per morte, regola del più grande, letture rifiutate, `unsaved`,
    `stop` dopo 0–4 chiamate, `alive`, scheda segnata e casi senza segno), `failcheck.spec.ts` (lista con un altro
    nome), `session-state.spec.ts` (conteggio prima delle `delete`, `refused`, nascita forzata, store pieno, nascita
    dopo una scheda segnata), `hooks.test.ts` con `lostWorld` (senza `clock.sleep`: uno sleep
    finto che risponde subito vince la gara con il conteggio, come in `fakeRetain`; `heldOp` trattiene una chiamata
    allo store; `gate` dà una promessa da liberare o far rifiutare; `now` di `lostWorld` e di `fakeSessionState` può
    restituire una promessa, per tenere in volo una lettura dell'orologio). I test dei fix delle tre review
    falliscono senza il loro fix (provato togliendo i fix).

- **Riga di stato** (ICH-263, spec §10): `statusLine(n)` nel core (`src/core/ui.ts`) dà il testo, `undefined` a 0;
  `showStatus` in `hooks/register.ts` chiama `$.ui.status` (un errore lanciato va in `ui_error` `where: status`). Tre
  punti la chiamano, tutti nella coda `painting`, così una lettura vecchia non scrive sopra un conteggio nuovo:
  `repaint`, dopo ogni lettura completa (ogni `changed()`, quindi ogni domanda nuova e ogni risposta); `restatus`,
  quando la sessione ha lo stato (`start()` per `session.start`, reload e id nuovo; `ensure` alla nascita tardiva
  dello stato); `end()`, che toglie la riga insieme alla chiusura del pannello. `restatus` non fa niente senza
  `cur.state`: niente letture dello store senza superfici o nel turno di un subagente (due test della fondamenta lo
  fissano). `restatus` scrive solo la riga e non tocca `asked`: dopo un reload la mod non apre il pannello da sola.
  Una lettura incompleta lascia la riga com'è: `ui_error` `where: changed` da `repaint`, `where: status` da `restatus`.
- **Guardia di `/exit`** (ICH-263, spec §11): gestore `command.run` con il matcher `exit` (`EXIT_COMMAND`, scritto nel
  modulo di hook come gli altri nomi) e funzione `exitGuard`. Passi: `$.session.surfaces()` (vuoto → `next(e)`);
  `entered` (`ensure` in coda `serial`, la stessa funzione di `answerOn`), perché l'avviso sta nello stato della
  sessione e dopo un reload serve la sessione aperta; poi, nella coda `painting`: `openQuestions`, lettura di `s:<id>:ui:exit` (`exitKey`), regola
  `exitStop` del core (dà gli id delle domande aperte da salvare se una non è tra quelli dell'ultimo avviso, o
  `undefined` se l'uscita passa; gli id e non il `createdAt`, decisione dell'utente dopo la review: il ritiro dello
  stesso turno ha il `createdAt` del salvataggio), `state.set('ui:exit', …)`,
  `openPane($, true)`. La risposta è `exitReply(n)` con `isTextDisplayOnly: true`, senza `next(e)`. Evento `ui_exit`
  (`outcome`, `n`) in coda, solo con la sessione ancora aperta. Ogni rifiuto fa uscire con `ui_error` `where: exit`
  (lettura incompleta, `get` o `set` dell'avviso, `ensure`, sessione senza stato); solo `$.ui.open` rifiutato va in
  `where: open` e non fa uscire. La chiave ha il prefisso `s:`: la cancella `session.end` con le altre.

- **Porta del retain** (`retainUi` in `hooks/register.ts`, una per gate e per risposta): `available()` è vero se
  `$.session.surfaces()` non è vuoto; `log` scrive con `$.ui.log` solo se la sessione è ancora quella aperta;
  `changed()` chiama `repaint`. Da qui in `live` il retain scrive davvero le domande `s:<id>:q:<uuid>`.
- **`repaint`** (dopo ogni `changed()`): chiama subito `redraw` (`$.ui.invalidate('ui.render')`), fuori coda, perché
  il disegno legge lo store da solo e la domanda dopo non aspetta né la richiesta né l'apertura (review #10). Poi, nella
  coda `painting` (funzione `painted`, azzerata da `register`), rilegge `openQuestions`: un id che non sta in `asked`
  (le domande della rilettura prima, più quelle del disegno su cui la persona ha premuto) è una domanda nuova e apre
  `hindsight-domande` con `$.ui.open` senza `focus`; con la lista vuota chiama `$.ui.close`. Una domanda rimessa apre
  sempre: `answerOn` passa il suo id (`back`) alla seconda `changed()` della stessa risposta, perché due riletture in
  ritardo possono non vederla uscire dallo store (review #1). Niente lavoro se la sessione non è più quella aperta.
  **Lettura incompleta** (seconda review, #4): `openQuestions` risponde `{ open, complete }`, con `complete` falso se
  `keys` o una `get` hanno rifiutato. Senza una lettura completa `repaint` non chiude il pannello, non toglie niente da
  `asked` e scrive `ui_error` `where: changed`; prima chiudeva il pannello con una domanda ancora nello store.
  La mod non apre il pannello in altri momenti (chiusura della persona e reload senza pannello: aspetta la domanda
  nuova, il comando o «Apri il pannello», e intanto la domanda sta nella fascia).
- **Ridisegni e stato «collocato»** (ICH-262, spec §7): `openPane` e `closePane` chiamano `redraw` dopo ogni esito,
  anche un rifiuto (`finally`), quindi rilettura, comando, `end()` e bottone della fascia ridisegnano tutti. La
  variabile di modulo `placed` (azzerata da `register`) diventa vera al primo disegno del pannello, che chiama `redraw`
  una volta; torna falsa quando `closePane` riesce, quando `openPane` riceve `isPlaced: false` e alla chiusura della
  persona. La fascia non la cambia, così il pannello non ridisegna sé stesso all'infinito. Il gestore
  `ui.close` di `hindsight-domande` agisce solo con origine `person`: `placed` falso e `redraw` dopo `next(e)`. Nel kit
  quel gestore non gira per una chiusura chiesta dal `$` di un disegno (una pressione nel pannello), per questo
  `closePane` mette `placed` a falso da sé.
- **Fascia** (ICH-262, spec §7, §8): il gestore `AbovePrompt` del failcheck mette sotto `next(e)` prima il Box `question`,
  poi il Box `fc`, senza riga vuota tra i due. `bandQuestion` copia `tries`, legge `questions($)`, e solo con domande
  chiama `$.ui.panes()`. Il blocco c'è se `hindsight-domande` non ha `isPlaced` vero; un pannello collocato dietro
  un'altra scheda conta come in vista. Le righe vengono da `bandView` (core, tre righe `truncate-end`, con preview,
  memoria e context su una riga, review #2; poi i bottoni
  `band-yes` `s`, `band-no` `n`, `band-open` `p`). Sì e No chiamano `answerOn` come il pannello (`attempt`, `drawn`),
  Sì senza `context`. Un rifiuto nel blocco dà `ui_error` `where: render` e lascia `next(e)` e gli avvisi.
  «Apri il pannello» (`openAsked`) sta in `painted`, rilegge e con la fila vuota non apre niente. `onPress` restituisce
  la sua promessa, così la pressione dura fino all'apertura (review #1: un `$.ui.open` dopo la fine della pressione
  può valere come non chiesto; da provare dal vivo). Apre con `focus: true`;
  con `isPlaced: false` chiude e riapre una volta. Un rifiuto dà `ui_error` `open` o `close`, un errore della lettura
  `press`. La fascia non guarda `view`.
- **Disegno** (`ui.render` di `Pane` con `requestId` `hindsight-domande`): legge lo store a ogni disegno con
  `$.session.id()`, anche senza sessione aperta nella mod (dopo un reload, prima di ogni evento); `questionView` dà le
  righe, il modulo di hook aggiunge il titolo `Hindsight`, i bottoni `question-yes` (`s`) e `question-no` (`n`) e la
  riga finale; la riga del context segnata `field` diventa il campo, tranne su `mobile` (punto «Campo del context»). Senza domande o con un errore il disegno è quello di `next(e)`.
- **Pressione** (`answerOn`, senza attesa): `ensure` in coda (dopo un reload la pressione apre la sessione; un suo
  errore torna come valore e dà `ui_error` `where: press`, review #7); un bottone disegnato per un altro id non
  risponde. **Un disegno vale una pressione per domanda** (review #4): il bottone porta `attempt`, il numero di
  pressioni accettate per quella domanda letto al disegno da `tries` della sessione corrente; una pressione con un
  numero vecchio non fa niente, e la mod chiede un disegno nuovo alla fine di ogni pressione accettata. Senza questa
  regola una seconda pressione dello stesso disegno, elaborata dopo che una POST fallita aveva rimesso la domanda, la
  prendeva di nuovo (riprodotto nel kit: 2 POST). Poi le domande del disegno entrano in `asked` (review #2),
  `await sealed.get(id)` e `answerQuestion` con il `context` del campo, se c'è (punto «Campo del context»). L'attesa di `sealed` chiude la gara tra gli stati della
  stessa sessione dentro lo stesso caricamento del modulo (decisione A1): `retire` fa aspettare alla voce nuova anche
  quella vecchia, per due reload di fila (review #13, senza test: il kit non ricarica la mod). Tra due caricamenti
  la domanda la protegge la cancellazione condizionale di `take` (ADR 0036, ICH-676; test con due stati in
  `tests/unit/retain-questions.spec.ts` e la domanda riscritta fra lettura e cancellazione nel kit).
- **Tentativi e contenuto del disegno** (seconda review, #2): il disegno copia `tries` prima di leggere lo store
  (`seen`), e la seconda `changed()` di una risposta, quella della domanda rimessa, aggiunge uno a `tries`. Così un
  disegno che ha letto la domanda prima di una risposta, o tra la pressione e il ripristino, porta un numero vecchio:
  il suo Sì non agisce su un ritiro tornato con le sole memorie rimaste. Servono tutte e due le regole (due test).
- **Risposta attraverso un reload** (seconda review, #1): `answerQuestion` ha la porta facoltativa `after`, letta dopo
  la POST o le PATCH; da lì in poi righe, eventi e domanda rimessa vanno alla sessione che `after` dà. In `answerOn` la
  dà `heir`: `cur` se è ancora la sessione aperta; dopo un reload la sessione aperta con lo stesso id, aperta con
  `ensure` in coda se nessun evento l'ha ancora aperta; mai dopo il `session.end` dell'id (`ended`) e mai un altro id.
  I controlli stanno dentro la coda `serial`, dietro un `session.end` già accodato, e chiedono che `$.session.id()` sia
  ancora l'id della risposta (terza review, #1): prima, con due `session.end` durante una POST in volo, `ensure`
  riapriva la sessione nuova già chiusa (`session_start` dopo `session_end`, scheda riscritta; test nel kit).
  Prima lo stato sigillato rifiutava la `set` e i filtri `current === cur` scartavano riga ed evento: domanda persa in
  silenzio. La logica sta nel core perché il kit non ricarica la mod (test in `retain-questions.spec.ts`); `heir` e il
  collegamento in `answerOn` restano senza test. Il lavoro staccato del gate non usa `after`.
- **Campo del context** (ICH-261, spec §6): su `terminal`, `desktop` e `vscode` la riga del context è un `Input`
  (`key` `context`, `label` `FIELD_LABEL` = `Context`, a cui il terminale aggiunge `: `, ICH-662; senza `rows`), con
  `value` la bozza o il context su una riga
  (`questionView` dà `context` già su una riga). Su `mobile` resta testo: nei tipi 2.1.335 un'app che non ha nominato
  `Input` riceve un Box vuoto e l'hook non lo sa. Le bozze stanno nella mappa di modulo `drafts`, per id (UUID),
  riassegnata da `register`. Ogni disegno tiene anche `shown`, il testo del proprio campo (la bozza al disegno, poi
  quello che la persona scrive lì): `onInput` aggiorna tutti e due, `onSubmit` anche, poi chiama `focusYes` →
  `$.ui.focus` su `question-yes` (un rifiuto dà `ui_error` `where: focus`; un `{ deny }` niente). Sì legge `shown` del
  suo disegno alla pressione, così una bozza scritta su un'altra superficie non parte da un campo che mostra ancora
  il context (review #3), e passa ad `answerOn` `fieldContext(shown, context)`: il testo su una riga, oppure niente se
  il campo non è cambiato
  (uguale su una riga dopo `strip`, review #2),
  così la POST usa il context intero con la sua etichetta (decisione dell'utente del 2026-12-04). No e Sì su `mobile`
  non passano `context`. La bozza si cancella alla prima `changed()` della risposta, cioè quando la risposta prende la
  domanda: una pressione ignorata o una `take` che fallisce la lasciano. Dopo una POST fallita la domanda torna con il
  testo della persona, redatto, e `contextSource` `explicit`, quindi il campo lo mostra senza bozza.
- **Comando** `/hindsight-domande`: `commands` lo registra al primo `session.start` o `prompt.submit` dopo ogni
  caricamento (flag `commanded`; un rifiuto lo riazzera e l'evento dopo riprova). Il gestore di `command.run` risponde
  senza superfici `nessuna interfaccia in questa sessione.`; con domande apre il pannello con `focus: true`. Lettura e
  apertura stanno nella coda `painting` (review #12) e la risposta ha `isTextDisplayOnly: true` (review #8). Con una
  lettura incompleta il comando non dà un conteggio: risponde `domande non lette: riprova.` (`QUESTIONS_UNREAD` in
  `src/core/ui.ts`, decisione dell'utente dopo la terza review), scrive `ui_error` `where: command` e non apre il
  pannello. Un errore prima della lettura (`$.session.id()` che rifiuta) dà ancora `ui_error` e `next(e)`.
- **Fine sessione:** `end()` chiama `$.ui.close` del pannello, senza attesa e senza righe (decisione A3), nella coda
  `painting`: un `ui.open` già partito finisce prima e non lascia il pannello aperto e vuoto (seconda review, #3). Se la
  sessione corrente ha un altro id (un evento della sessione nuova prima del `session.end` della vecchia) chiama
  invece `repaint` della sessione corrente, che tiene il pannello con le sue domande e lo chiude senza (review #3).
- **Errori** (`uiError`): evento `ui_error` con `where` (`open`, `close`, `changed`, `render`, `press`, `command`, `focus`, `status`, `exit`, `lost`) ed
  `error`, in coda e solo con la sessione aperta: un disegno che fallisce prima di ogni evento dopo un reload non
  lascia righe, e nemmeno la prima pressione se è l'apertura della sessione a rifiutare (spec §15; la domanda resta e
  la pressione dopo riprova). Un rifiuto di `$.ui.open` dentro il comando non cambia la risposta.
- **Limiti noti:** su `vscode` e `mobile` la fascia non c'è: sotto la soglia una domanda nuova aspetta il pannello
  (serve `/hindsight-domande`). Dopo un terminale stretto e poi allargato con il pannello già collocato, la domanda può
  restare anche nella fascia fino al ridisegno dopo (`placed` non torna falso). La guardia di `/exit` non ha una scadenza: una
  chiamata `$` che non risponde ferma `/exit`, come ferma un prompt (decisione dell'utente del 2026-12-04). Un rifiuto
  di `$.ui.status` non ha un test: la chiamata non dà una promessa e il kit scarta l'errore di un hook finto. Un Sì arrivato durante la scrittura che crea la domanda non fa niente (decisione A2). `tries`
  cresce di una voce per domanda risposta e sparisce con la sessione. Dopo un reload con una richiesta in volo l'esito
  apre la sessione con `ensure` usando la `$` del disegno di prima del reload: se quella `$` non vale più, la domanda
  non torna, come prima del fix (da provare dal vivo).
- Test: `tests/unit/ui.spec.ts` (testi esatti), `tests/unit/retain-questions.spec.ts` (due stati della stessa
  sessione con la lettura trattenuta), `tests/mod/hooks.test.ts` (pannello sulle quattro superfici, apertura, fila,
  risposte, errori delle porte, comando; dalla review: seconda pressione trattenuta su `$.session.id()` fino al
  ripristino, fila che avanza con POST e apertura in volo, ritiro parziale dal pannello, `isPlaced: false`, reload con
  due domande, comando insieme all'ultima risposta, `session.end` della sessione vecchia dopo un evento della nuova;
  dalla seconda review: disegno del ritiro letto prima del ritiro parziale, Sì da un disegno fatto tra pressione e
  ripristino, `session.end` con un'apertura in volo, `store.get` rifiutata dopo una risposta e nel comando, prima
  pressione a freddo con `$.session.id()` che rifiuta, domanda rimessa con le riletture in coda dietro un'apertura).
  Ogni test della seconda review fallisce senza il suo fix (provato togliendo i fix uno per gruppo). Campo del context
  (ICH-261): `fieldContext` e la riga segnata in `ui.spec.ts`; nel kit campo sulle tre superfici e testo su `mobile`, Sì
  con il testo cambiato (redatto, a capo diventato spazio) su tre superfici, campo non cambiato con un context su più
  righe, Sì su `mobile` dopo una bozza del terminale, Invio, `take` rifiutata che lascia la bozza, POST 500 con il
  testo della persona nel campo. Senza test: il reload che perde la bozza e il focus su Sì (il kit non ricarica la mod e
  non implementa `$.ui.focus` di un plugin). Fascia (ICH-262): `bandView` in `ui.spec.ts`; nel kit righe e tasti su
  `terminal` e `desktop`, ritiro, `hasSurvey`, pannello in vista anche dietro un'altra scheda, ordine con gli avvisi e
  `view`, Sì senza `context` (anche con una bozza nel pannello), No, «Apri il pannello» con e senza il ripiego, fila
  vuota, `ui.open`/`ui.close` che rifiutano, `$.ui.panes()` che rifiuta, pannello non più in `$.ui.panes()`, passaggio
  a collocato. Senza test: la
  chiusura della persona (il `$` del kit 2.1.336 non ha `ui.close`). Riga di stato e `/exit` (ICH-263): `statusLine`,
  `exitReply` ed `exitStop` in `ui.spec.ts`; nel kit (`statusWorld`, con gli hook finti `ui.status` e `command.run`)
  riga a `session.start` con 1 e 3 domande, a 0, dopo le risposte, dopo un turno con una domanda, con un id nuovo, con una
  superficie collegata dopo l'avvio, a `session.end`, con una lettura rifiutata, senza superfici; `/exit` fermato con 1 e 3 domande e secondo `/exit`,
  domanda nuova dopo l'avviso, senza domande, lettura rifiutata, `set` dell'avviso rifiutata, `$.session.id()` che
  rifiuta, `ui.open` che rifiuta, avviso cancellato a `session.end`. Casi aggiunti da ICH-652: riga ferma dopo un
  `changed()` con la lettura incompleta, riga al primo `prompt.submit` dopo un reload, `session.end` della sessione
  vecchia dopo una domanda della nuova, turno di un subagente come primo evento; `get` dell'avviso rifiutata.

## UI: Inspector `/hindsight-debug` (ICH-265)

Spec: `spec/ui/spec.md` §12. Tutto in `hooks/register.ts`, con le regole senza `$` in `src/core/ui.ts`.

- **Dati:** `createDebugLog` ha un ultimo argomento facoltativo, `listen`, che riceve `JSON.parse` della riga del file:
  stessa redazione, stessa riga breve `too_large`. Lo passano `start` ed `ensure`, non `logLeft`. Con il log spento
  `event()` legge lo stesso l'orologio e costruisce la riga, senza `$.fs`. `inspect` aggiunge l'evento a
  `Current.events` solo se la sessione è ancora aperta: id nuovo, reload e `session.end` svuotano la lista da soli.
- **`inspecting`** (memoria del modulo): vero da ogni disegno del pannello, falso a `ui.close`. Solo con `inspecting` un
  evento chiede `redraw`, che ridisegna anche fascia e domande. `redrawsDebug` esclude gli errori scritti da un disegno:
  **chi aggiunge un evento scritto da un disegno (per esempio il pannello delle impostazioni, ICH-266) lo aggiunge lì**,
  altrimenti con l'Inspector aperto evento e disegno girano all'infinito. Il `retain_error` di una risposta ha lo stesso
  nome di quello di un disegno: per questo `answerOn` mette il suo ultimo `redraw` nella coda `serial`, dietro le righe
  della risposta.
- **Apertura da sola** (`openDebugAlone`, `debug_panel: auto`): una promessa `prompting` copre i `prompt.submit` in corso
  (`prompted` avvolge il gestore); l'apertura la aspetta fuori da `painted`, così una domanda del recall di 60 s non ferma
  `/hindsight-domande` né `/exit`. Poi, in `painted`: superfici, chiave `ui:debug-closed`, `$.ui.panes()` senza
  `hindsight-domande`, e subito prima di aprire nessun prompt nuovo (`prompting !== seen`). `Current.debugDone` dice che
  la mod l'ha già aperto o la persona l'ha chiuso; un controllo che dice no non lo tocca, e l'evento di area dopo riprova.
- **Chiusura della persona** (`debugClosed`): `debugDone` subito, prima di `next(e)`, poi la chiave con `state.set` nella
  sessione che `entered` apre se serve (dopo un reload o `/clear`); non riapre una sessione già chiusa (`ended`).
- **Limiti noti:** oltre 100.000 caratteri mancano gli eventi più vecchi; il comando non porta davanti un Inspector già
  aperto dietro un'altra scheda; una domanda nuova con `hindsight-domande` già aperto dietro l'Inspector non passa davanti
  (spec §7, lo dice la riga di stato); con `pluginPanes.inlineRows: 5` si vedono tre righe alla volta.
- Test: `debug-log.spec.ts` (ascoltatore), `ui.spec.ts` (lista, vista, regole), `hooks.test.ts` in fondo. Otto regole
  tolte una alla volta fanno fallire ognuna almeno un test. `ui.close` della persona sta in `inspector.spec.ts`: il `$` del
  kit 2.1.358 non ha `ui.close`, quindi i gestori di `register` girano in `bun test` con un `$` finto (sei regole tolte, sei
  test falliti).

## UI: impostazioni `/hindsight-impostazioni` (ICH-266)

Spec: `spec/ui/spec.md` §13. In sola lettura; i controlli arrivano con ICH-267. Vista in `src/core/ui-settings.ts`, gestori in
`hooks/register.ts`.

- **Righe:** `settingsView` riceve le righe di `$.config.list()`, le `options` della mod (solo per lo stato delle chiavi API),
  i valori del file del progetto, la scheda salvata e se la superficie è `mobile`. Le chiavi `sensitive` non arrivano da
  `$.config.list()`: i loro testi stanno in `SECRETS`, uguali al manifest (lo prova un test); una loro riga non si legge.
- **Chiave nuova del catalogo:** va anche in `TABS`, nell'ordine del catalogo. Senza, o fuori ordine, il test sulle schede
  fallisce; senza, la riga finisce in `Altre`.
- **Comandi che aprono un pannello:** `openAsCommand` risponde per `/hindsight-debug` e `/hindsight-impostazioni`.
- **Note:** la vista fa girare `resolveConfig` due volte sui valori delle righe, senza e con il file del progetto, e
  confronta i due risultati come JSON (due liste uguali sono array diversi). Così valgono da sole le regole di flag, chiavi
  bloccate, soglie e `mental_models`.
- **Valori del file:** `Current.project`, aggiornato da `start` ed `ensure` insieme a `config`; tutti e due chiedono
  un `redraw` (chi aggiunge un altro punto che lo cambia lo chieda anche lì). Senza sessione (reload prima di ogni evento) il disegno legge il file con un lettore suo.
- **Scheda:** `picked` in memoria del modulo, con l'id della sessione, vale più della chiave `s:<id>:ui:tab`. Il disegno lo
  legge dopo le attese, così un disegno lento non riporta la scheda di prima.
- **`entered($, id)`:** con l'id non riapre una sessione che `session.end` ha chiuso, e il controllo sta in coda. Lo usano
  il clic su una scheda e la chiusura dell'Inspector (prima il suo controllo stava fuori dalla coda).
- **Limite accettato:** con un reload fra il clic e la `set`, la scheda si aggiorna solo al ridisegno dopo.

## Evento `config`

- Le soglie «numero o vuoto» (`floor` in `config.ts`) accettano anche un testo, da `/config` e dal file del progetto:
  vuoto → `null`, numero decimale → numero, altro → `invalid` (ICH-246).

- Chiavi applicate solo per nome (mai valori), segreti come `set`/`unset`.
- Se `repo()` o `root()` rifiutano vale l'ultima radice nota, altrimenti `no_root`.

## Client Hindsight

- `callHindsight` ha `params` e `query` tipizzati dal contratto (ICH-242), con le liste come chiave
  ripetuta. Un'area nuova usa quelli e non chiama `fetchWithin` a mano.
- I test di tipo stanno in `tests/typecheck/`: li legge `tsc`, non `bun`.

## Redazione (`src/core/redact.ts`, ICH-236, ICH-526)

- `redact` fa una passata S1 (blocco PEM), S2, S3, S4, S5 e la ripete finché il testo non cambia:
  il ciclo garantisce l'idempotenza.
- Da ICH-526 il tempo è lineare (catene di 40.000 chiavi sotto 200 ms); S5 prova solo dove inizia
  `eyJ` e, dopo un tentativo fallito, salta alla fine del gruppo `[A-Za-z0-9_-]`.
- Da ICH-599 (ADR 0035) S3 non usa `replace`: `s3` trova tutte le chiavi in una passata e le
  risolve da destra a sinistra con una pila dei tratti redatti. Una chiave il cui gruppo di
  non-spazi arriva al tratto più vicino lo assorbe; altrimenti il valore finisce al primo spazio e
  serve di almeno 8 caratteri. La virgoletta facoltativa di S3 non cambia l'esito, quindi `S3_KEY`
  è il pattern S3 fino a `['"]?`. La catena si risolve dentro S3, perciò `chains` e `keyBefore` di
  ICH-526 non ci sono più. Effetti approvati (ADR 0035, punti 3 e 4): con un token S4 o S5 attaccato
  a una chiave la punteggiatura fra i segnaposto può cambiare (`[REDACTED]: [REDACTED]` →
  `[REDACTED]-[REDACTED]`); un token che arriva al minimo del suo pattern solo con il nome della
  chiave attaccata resta in chiaro, troncato, anche con una catena (`sk-ant-<16>-pwd: pwd: abcdefgh`
  → `sk-ant-<16>-[REDACTED]`), come già con una chiave sola.
- Confronto differenziale del 2026-12-07: 1,6 milioni di testi casuali in quattro semi (circa 1,4
  milioni distinti), con chiavi vicine e token S4 e S5 attaccati alle chiavi con `-`, `_` e `.`,
  anche di lunghezza vicina al minimo. Esiti identici a un riferimento letterale della regola
  (pattern S3 applicato chiave per chiave da destra a sinistra, con splice del testo). Contro la
  versione di prima le differenze stanno solo in tre classi: meno caratteri alfanumerici in chiaro,
  sola punteggiatura fra segnaposto, token troncato. Un cambio a `pass` o a `s3` va riprovato con lo
  stesso doppio confronto.
- Insidie del confronto (review di ICH-599): servono token di lunghezza vicina al minimo, perché
  quelli lunghi fissi non trovano il token troncato; il generatore pseudo-casuale va scritto con
  `Math.imul` (per esempio mulberry32), perché un LCG in `double` perde precisione e semi diversi
  finiscono nella stessa sequenza; conta i testi distinti; confronta i caratteri alfanumerici in
  chiaro, non la lunghezza, perché la punteggiatura fra segnaposto cambia da sola.
- L'insieme largo (`hasOutcomeSecret`, W6–W11) non c'è più dal 2026-11-28 (ADR 0031, ICH-598): serviva solo agli
  esiti dei comandi del retain. `redact.ts` esporta solo `redact`.

## Benchmark (ICH-496, ICH-497, ICH-498)

Spec: `spec/benchmark/spec.md` (`gate`, `filtro` e `recall`). Decisioni A1–A9, quelle di ICH-497 e quelle di ICH-498
in `project_decisioni-prese.md` (2026-12-15).

- **Core in `src/core/bench/`**, senza `$` né API di Node o Bun: `run.ts` (`main(argv, env, deps)`, exit code) riceve
  una porta HTTP per fornitore (`deps.http(provider, timeoutMs)`), `ClockPort`, `out` e `err`, l'interfaccia dei file
  della corsa `RunFiles` (elenco, `mkdir` 0700, lettura in byte, scrittura con rinomina, append, troncamento in byte),
  home, versione della mod, testi del dataset con sha256 e del riferimento di default. `args.ts` fa il parsing di argv e
  di `--set`; `dataset.ts` controlla `jev2`, legge `corsa.json`, `righe.jsonl` (salta la coda a metà) e il riferimento
  (cartella di una corsa o righe di luna di ICH-194 convertite con la tabella del §8); `gate.ts` fa una riga;
  `metrics.ts` le metriche, la curva e la scelta della soglia (ADR 0015); `report.ts` `riepilogo.json` e `rapporto.md`.
- **CLI `bench/main.ts`** alla radice del repo (task `mise run bench`): adapter `bunHttp(timeoutMs)` su `fetch` con
  `AbortSignal.timeout(timeoutMs + 1000)`, così `fetchWithin` vince sempre la gara, e `redirect: 'manual'`, così un
  3xx arriva com'è ed è un errore tecnico; `RunFiles` su `node:fs` con
  scritture sincrone; SIGINT → exit 130; `process.exit` alla fine, perché gli sleep dei timeout già vinti restano in
  coda fino a 20 s. Lancia `main` solo con `import.meta.main`.
- **Una riga** (`gate.ts`): posto nel semaforo di OpenAI → `askGate(…, content, [])` → riga grezza; se `retain` e Jev
  acceso, posto nel semaforo di TypeSafe → `askJev` con la finestra intera. Il posto si prende prima della chiamata,
  così l'attesa in coda non entra nel timeout né nella latenza; dopo il posto la riga ricontrolla lo stop; lo stop
  (401/403) si segna prima di rendere il posto. Una porta che registra la sola chiamata dà richiesta (senza header),
  stato e corpo per `grezze.jsonl` e `usage` e `model` per `righe.jsonl`; in timeout il corpo non si scrive. La soglia
  di Jev non si applica qui ma nelle metriche, sulla F1 salvata. Ogni riga scritta in `righe.jsonl` e `grezze.jsonl`
  passa da una sola funzione di `run.ts` che sostituisce le chiavi della corsa (nude e con l'escape di JSON) con
  `[chiave]` in ogni stringa, prima della serializzazione: un fornitore può ripeterle in un diagnostico. Le letture di `corsa.json` e `righe.jsonl` della cartella
  passano da `leggi()`, che dà exit 2 su un rifiuto; `corsa.json` vuole 200 id diversi, alla ripresa quelli del dataset.
- **Esiti** (`classify`): `valida`, `non_valida` (`json`, `format: …`), `timeout`, `rifiutata` (4xx contato) ed
  `errore` (righe di ICH-194) sono esiti di produzione; `tecnico` (network, 408, 429, 5xx, errori sconosciuti) lascia
  la riga incompleta; `chiave` (401, 403) ferma la corsa; Jev `non_partito` dopo lo stop.
- **Base comune** (`run.ts`, ICH-497): `apri` (cartella nuova, vuota o ripresa), `ripresa` (config, sha256, id e
  giri), `inizia` (cartella, troncamento, `corsa.json`), `esecuzione` (pulizia delle chiavi, righe, grezze, stop con il
  nome del fornitore), `scrivi` e `chiudi`; `rapporto` sceglie gate, filtro o recall dal `sottocomando` di `corsa.json`,
  e `parseCorsa`/`parseCorsaFiltro`/`parseCorsaRecall` controllano il sottocomando prima dei campi. `ripresa` confronta
  la config per contenuto (JSON), perché le liste rilette non sono lo stesso oggetto; `corsaConfig` rilegge il `null` di
  una chiave «numero o vuoto» come vuoto e non come default (`resolveConfig` salta `null`). Le due insidie si vedono
  solo con le chiavi del recall (ICH-498). `classify` di `gate.ts` è comune e conta
  `refusal` come risposta non valida. `Provider` ha `anthropic`, `hindsight` e `voyage`; il gate usa `GateProvider`
  (`openai`, `typesafe`), così il suo riepilogo non ha token degli altri.
- **Filtro** (`filtro.ts`, `filtro-report.ts`, ICH-497): `readGold(deps.fixture)` carica le 18 domande gold (righe
  `gold-trinity` con `rec` di `fixtures/hs-golden/esiti.jsonl`, `results` della voce `/memories/recall` delle
  registrazioni, regex di `gold_questions.json` compilate e pertinenza decisa al caricamento; ogni errore è exit 2
  prima di scrivere) con lo sha256 di 20 file. Una riga: `strip` + `prepareQuery` → taglio a `recall_max_results` →
  posto nel semaforo di Anthropic solo se resta un candidato dopo i bypass → ricontrollo dello stop →
  `filterResults` con la porta che registra → `choose` di produzione → destino per identità della memoria. Il segno
  di «nessuna chiamata» è `classifier_model === null` (filtro spento o tutti bypass): riga completa, `filtro: null`,
  nessuna grezza. Il riferimento (righe `haikuapi` di ICH-194 o un'altra corsa) passa da `ridestina`, che ricalcola il
  destino con `choose` e la config della corsa (riga senza chiamata o non valida → tutti automatici); K di ICH-194 = 3.
  Colonna «proposte» = tutte le memorie mandate alla domanda.
- **Recall** (`bench/recall.ts`, `recall-report.ts`, ICH-498): `readGoldRecall` legge solo `gold_questions.json`
  (`pertinenza` di `filtro.ts` è comune). Prima della prima domanda e di ogni scrittura `bankIds` legge
  `GET <api_base>/banks` con `fetchWithin` (callHindsight è tipizzato solo sotto un bank), `limit=1000`, fino a
  `offset ≥ total` o a una pagina vuota; saltato senza righe da fare. Una riga: un posto per riga (`--concorrenza` =
  righe in volo) → ricerche dei bank in parallelo con `searchBank` → con un bank taglio a `recall_max_results`, con più
  bank `multiRecall` sulle liste già cercate (search che risolve subito) e la porta di Voyage che registra. La porta
  `porta()` guarda lo stop al momento della chiamata: una chiamata non partita è `non_partito`, e vince su ciò che
  `fetchWithin` o `multiRecall` restituiscono. Un errore tecnico in una ricerca lascia la riga incompleta senza Voyage.
  Latenze con l'orologio attorno a ogni chiamata; la latenza della riga parte dal posto preso. `corsa.json` ha
  `api_base`, `banks` e `k` (controllato contro config e bank). Metriche per giro a 3 decimali, poi mediana; il
  riferimento (solo una cartella `recall`) usa il suo K. `tabella` di `report.ts` con `conRiferimento` falso dà il
  rapporto senza riferimento; l'unità `decimali` arrotonda le differenze a 3 decimali.
- **Recall chiamabile dal benchmark** (`recall.ts`, ICH-497, ICH-498): `payload` e `searchBank` (la ricerca su un bank,
  §6) sono esportate per ICH-498 senza cambiare `recall()`; `prepareQuery` (redazione e taglio del §4, la soglia
  minima resta in `recall()` prima della redazione) e `choose` (scelta del §11, testo vuoto escluso) sono estratte da
  `recall()` senza cambiarne il comportamento; `bypass` di `recall-filter.ts` è esportata.
- **Test:** `tests/unit/bench-{gate,corsa,rapporto,filtro,recall}.spec.ts` con l'aiuto `tests/unit/bench-world.ts` (orologio virtuale
  che avanza solo quando tutto aspetta un timer, `RunFiles` in memoria in byte, porte finte che leggono l'id della
  finestra dalla richiesta, dataset finto di 200 finestre; per il recall un server finto con l'elenco dei bank, il recall
  per bank, Voyage e l'URL passato al gestore). I vettori di contratto di ICH-194 usano
  `riferimentoIch194` e `misura` sui dati veri; `tests/typecheck/bench.ts` fa controllare i moduli a `tsc`.
- **Prime corse vere** (ICH-503, 2026-12-18, VPS, `doc/benchmark-ich503/`): `filtro` (54 chiamate, `usage` letto,
  36 iniettate e 27 pertinenti contro 33 e 27 di `haikuapi`) e `recall` su uno e due bank (`usage.total_tokens` di
  Voyage, MRR 0,639 e 0,500) senza errori. Provati dal vivo: cartella `0700` e `grezze.jsonl` `0600`; ripresa di una
  corsa completa con 0 righe e 0 chiamate, exit 0; chiave Anthropic finta → «chiave rifiutata da Anthropic (http 401):
  nessuna chiamata nuova» su stderr, exit 2, corsa ferma dopo le 4 chiamate già in volo, chiave assente dai file.

## Test della mod

- `mise run test-mod` ha quattro fasi: `bun test tests/unit` (core, file `*.spec.ts`; solo
  `inspector.spec.ts` esegue `register`),
  `claude plugin test .` (gestori con il `$` finto, file `*.test.ts` in `tests/mod/`), `tsc` (anche
  `tests/typecheck/`) e `claude plugin validate`. Comandi e insidie: `reference_comandi.md`.
- Aiuti di `tests/mod/hooks.test.ts`: `holdingStore` trattiene una `set` in volo; `fakeFs` ha
  `refuseRead` (la prima lettura di quel file rifiuta); `logLines` e `CARD_REFUSED` scrivono un file
  del log già pieno, con la scheda rifiutata (ICH-587).
- Da ICH-543 ogni `session.end` chiama anche `clock.sleep(500)`: un hook finto che registra le attese
  la vede.
- Insidie del kit di test (`clock.sleep` da fingere, `on()` doppio, reload dentro un test):
  `reference_api-mod-verificate.md`.
- Vettori di contratto del recall (ICH-250): `tests/unit/recall-golden.spec.ts` esegue `recall()` in
  `live` sulle 96 registrazioni di `fixtures/hs-golden/hindsight-recall/`. Il filtro finto risponde
  alle URL di Anthropic con le classificazioni registrate: candidati diversi dal legacy danno
  `fail_open` e il test fallisce. La config del legacy passa da `resolveConfig`: lì `null` lascia il
  default, quindi una soglia `null` del legacy diventa `''`. Il remote viene dalla cache
  `hs-repo-cache` (`https://<identità con lo slug in fondo>`). Limite: nelle 18 registrazioni
  multibank il bank `hindsight-mod` dà 0 risultati, quindi l'ordine dei bank non è provato.
