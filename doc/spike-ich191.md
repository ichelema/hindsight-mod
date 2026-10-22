# Spike ICH-191 — le sei incognite delle mod (Gate B)

Data: 2026-10-17 · Claude Code 2.1.301 · VPS `infomaniak` · iterazione `loop-20261017-1000`.
Prove nella REPL: 2026-10-21 · Claude Code 2.1.306 · sessioni `debba5f9` e `d955c3d9`, con l'utente.
Seconda giornata: 2026-10-22 · Claude Code 2.1.308 · domande 3, 4 e 5 e prove del Gate A (§7),
headless e nella REPL con l'utente (fullscreen, sessioni da `a70fe31b` a `e5445b72`).

La mod di prova sta in `spike/ich-191/`, fuori da `~/.claude/mods`. Le prove headless sono sessioni
`claude -p --plugin-dir spike/ich-191 --model haiku` avviate in `~/.claude/tmp/ich191-run`; quelle
nella REPL usano `claude --plugin-dir spike/ich-191` nella stessa cartella. La mod scrive solo nel
proprio `$.store`. Verso Hindsight il codice fa solo recall (lettura) sul bank `trinity-project`
(§4). Il file dello store è `~/.claude/plugins/store/ich191-spike_inline-661f397b99e8.json`
(permessi `0600`, §7).

Le sessioni dello spike non hanno scritto nei bank di Hindsight:

- nei 90 transcript delle sessioni dello spike il modello ha chiamato una sola volta uno strumento
  `mcp__hindsight__*`, una `recall`;
- il log del servizio `hindsight` non ha nessun retain durante le sessioni dello spike: il
  2026-10-17 dalle 08:05 alle 08:19 UTC, il 2026-10-21 dalle 13:54 alle 14:20 (i due retain del
  giorno sono delle 13:53:59 e delle 13:54:17) e il 2026-10-22 dalle 18:21 alle 20:46 (il primo
  retain dopo le 18:11 è delle 21:07:56).

Per le sessioni passate vale il log del server e non il codice di oggi, che è cambiato durante le
prove.

Il codice è cambiato durante le prove: il campo `at` di `turn-<sid>` e `end-<sid>` esiste solo
nelle sessioni da `537ca819` in poi (`537ca819`, `e4a22098` e quella che ha spento il gate). Le
nove sessioni precedenti hanno girato la versione senza `at`; le metriche usate qui non dipendono
da quel campo. Dopo le prove il gate
della domanda 2 è spento (`gate-armed: false`): se lo riaccendi, spegnilo con `SPIKE-GATE off`.
Anche il blocco di `/exit` è spento (`exit-armed: false`, §7).

I comandi dello spike sono prompt che cominciano con `SPIKE-` (`GATE`, `RACE`, `SLEEP`, `RECALL`,
`ASK`, `WAIT`, `EXIT`, `Q1`), più il comando `/spike-panel`: li legge `hooks/register.tsx`.

`claude plugin validate spike/ich-191` (2026-10-22): **PASS**, con gli hook `session.start`,
`prompt.submit`, `command.run`, `ui.render` di `AbovePrompt` e di `Pane`, `ui.press`,
`turn.complete` e `session.end`. Due avvisi «gating hook without .catch» (`prompt.submit`,
`command.run`) e i controlli della plugin directory (README, LICENSE, icona) non cambiano l'esito.
`claude plugin test spike/ich-191`: **2 pass, 0 fail**. `bunx tsc -p spike/ich-191/tsconfig.json`:
nessun errore. Per `tsc` servono i tipi in `spike/ich-191/.claude-plugin/types/`, fuori da git:
Claude Code li scrive solo per le mod installate, quindi vanno copiati da una di queste (per
esempio `~/.claude/mods/turn-inspector/.claude-plugin/types/`).

## Riepilogo

| # | Domanda | Risposta | Stato |
|---|---|---|---|
| 1 | `$.store` con più sessioni | Le chiavi distinte non si perdono; il read-modify-write sulla stessa chiave perde aggiornamenti | risposta |
| 2 | Gate a `turn.complete`, Esc e turno dopo | Il gate lanciato senza `await` non blocca il turno, sopravvive a un turno nuovo e all'interruzione dell'utente e finisce da solo (30 s). `turn.complete` scatta anche sul turno interrotto | risposta (REPL, `editorMode: vim`) |
| 3 | Fascia `AbovePrompt` con blast-radius e replay | La fascia ha un solo disegno e lo decide l'hook più esterno. Con `next(e)` la domanda e blast-radius si vedono insieme; senza `next` la domanda nasconde blast-radius. Con due bottoni sullo stesso tasto vince quello disegnato dopo. Il pannello aperto da solo compare da 144 colonne, da 110 dopo che la persona l'ha chiesto una volta | risposta per blast-radius; replay non provato perché è spento |
| 4 | Recall in `prompt.submit`, race, Hindsight spento | Recall vero sulla VPS: p50 775 ms, p95 1462 ms, 14 ms (p50) più di un fetch diretto. Il fetch in volo non consuma il budget dell'hook. Il fetch che perde il race resta in volo fino a 30 s dal suo avvio. Hindsight spento vuol dire porta chiusa: errore in 1–2 ms | risposta, sulla VPS senza tunnel |
| 5 | Coda in `$.store` dentro `session.end` | Sì: 60 KB in 2–6 ms su un budget di 1499 ms, in `-p` e nella REPL con `/exit`, Ctrl+C, `/clear` e SIGTERM | risposta; finestra del terminale chiusa e store vicino a 4 MiB non provati |
| 6 | `claude -p` e subagenti senza UI | `-p`: `isInteractive: false`, `surface: null`, `surfaces()` vuoto. REPL: `isInteractive: true`, `surface: "terminal"`, `surfaces()` = `["terminal"]`. I turni dei subagenti hanno `agentId` | risposta |
| 7 | Prove del Gate A | La mod può fermare `/exit`; `prompt.submit` può aspettare un clic; il pannello chiesto dalla persona compare a ogni larghezza; i comandi non hanno prefisso; `cwd` di `session.start` = `CLAUDE_PROJECT_DIR`; store `0600` | risposta |

## 1. `$.store` con più sessioni

Prova: in `session.start` ogni sessione scrive 40 chiavi sue (`w-<sid>-<i>`). Dopo ogni chiave
incrementa un contatore condiviso con `get`, `$.clock.sleep(5)` e `set`.

| Sessioni in parallelo | Chiavi distinte presenti | Contatore, atteso | Contatore, reale |
|---|---|---|---|
| 1 | 40 su 40 | 40 | 40 |
| 2 | 80 su 80 | +80 | +42 |
| 4 | 160 su 160 | +160 | +56 |

- Una `set` su una chiave non cancella le chiavi scritte da un'altra sessione.
- `$.store` ha solo `get`, `set`, `delete` e `keys`: nessun compare-and-set. Un aggiornamento
  read-modify-write della stessa chiave da due sessioni perde scritture.
- `$.state.set` ha `ifVersion`, ma `$.state` vive per la sessione e non si salva su disco.
- Conseguenza per il design: una chiave per sessione o per elemento (per esempio `queue-<sid>`),
  mai una lista condivisa riscritta da tutte le sessioni.
- Il limite di 4 MiB vale per tutto lo store, quindi per tutte le sessioni insieme. Dopo 11
  sessioni con 60 KB di coda ciascuna il file era di 675 KB: la coda va potata.

Limiti: solo sessioni `-p`; 7 sessioni in tutto per questa prova; il meccanismo interno (merge o
lock) non è controllato.

## 2. Gate lanciato a `turn.complete`

Prova headless: il prompt `SPIKE-GATE <porta>` arma il gate. A `turn.complete` la mod lancia senza
`await` un `$.model.complete` con Haiku e un `$.http.fetch` verso un server TCP che accetta e non
risponde.

- `$.model.complete` ha risposto (`isAnswered: true`).
- `$.http.fetch` è fallito dopo 30000 ms: `aborted: no complete answer within 30000ms`.
- La sessione `-p` ha aspettato le due chiamate: `session.end` è arrivato 30 s dopo la fine del
  turno, 34,9 s di durata totale.

### Prova nella REPL (2026-10-21)

Procedura: server muto su `127.0.0.1:18896`; `claude --plugin-dir spike/ich-191` in
`~/.claude/tmp/ich191-run`; prompt `SPIKE-GATE 18896 rispondi ok`, poi un secondo prompt, poi
`SPIKE-GATE off`. Il gate parte a ogni `turn.complete` finché è armato. La chiave
`gate-<sid>-<at>` ha `at` = ora di avvio del gate e `ms` = durata.

**Turno nuovo mentre il gate gira** (sessione `debba5f9`):

| Ora (UTC) | Evento |
|---|---|
| 13:55:09,7 | fine del primo turno; parte il gate 1 |
| 13:55:23,8 | secondo prompt (`prova`) |
| 13:55:30,1 | fine del secondo turno; parte il gate 2 (il gate 1 è in volo da 20 s) |

I due gate sono finiti da soli: `$.model.complete` ha risposto (1091 caratteri) e `$.http.fetch` è
caduto dopo 30008 ms e 30005 ms. Un turno nuovo non annulla il gate in volo e il gate non blocca
il turno: i gate si sovrappongono.

**Interruzione dell'utente** (sessione `d955c3d9`, con `editorMode: vim`):

| Ora (UTC) | Evento |
|---|---|
| 14:18:12,2 | fine del primo turno; parte il gate 1 |
| 14:18:17,3 | prompt `scrivi i numeri da 1 a 300, uno per riga` |
| 14:18:19,7 | `[Request interrupted by user]` nel transcript; l'elenco si ferma a 31 |
| 14:18:19,8 | parte il gate 2, 42 ms dopo l'interruzione |

Quindi `turn.complete` scatta anche dopo l'interruzione. Il gate 1 (in volo da 7,5 s) e il gate 2
sono finiti da soli, dopo 30006 ms e 30005 ms, con `$.model.complete` risposto: l'interruzione non
cancella un gate già lanciato.

- Il motivo del turno interrotto non è registrato: lo spike sovrascrive `turn-<sid>-main` a ogni
  turno. I tipi di Claude Code (`TurnCompleteFields`) dicono che un turno interrotto ha
  `isAborted: true` e `reason === 'aborted'`, e che l'hook sente la fine anche di un turno interrotto.
- Con `editorMode: vim` un solo Esc non ha interrotto il turno (osservazione dell'utente: nessuna
  scritta «Interrupted»). L'interruzione è riuscita con Esc premuto due volte di seguito
  (dichiarato dall'utente, non registrato dallo spike).

## 3. Fascia `AbovePrompt` e pannello del consenso

Prova nella REPL (2026-10-22, fullscreen, blast-radius attivo). Il prompt `SPIKE-ASK <modo> <testo>`
arma una domanda finta con i bottoni «Sì» e «No». A `turn.complete` lo spike chiama
`$.ui.open({ id: 'spike-consenso' })`: se Claude Code colloca il pannello, la domanda va nel
pannello; se non lo colloca, la disegna l'hook `ui.render` di `AbovePrompt`. I modi:

- `solo`: lo spike disegna la domanda e non chiama `next(e)`;
- `wrap`: lo spike chiama `next(e)` e mette la domanda sotto il disegno che riceve;
- `band`: come `solo`, ma lo spike chiude subito il pannello non collocato.

Lo store registra l'apertura (`ask-`), il disegno (`drawn-`), il passaggio al pannello (`moved-`),
i bottoni premuti (`press-`) e la risposta (`answer-`).

**Dove compare la domanda.**

| Caso | Dove | Sessioni |
|---|---|---|
| Apertura da `turn.complete` sotto le 144 colonne | fascia: `isPlaced: false`, «unasked below 144 columns» | `a70fe31b` (121, 134 e 109 colonne) |
| Stessa apertura da 144 colonne | pannello `dock` a destra | `a70fe31b` (155 colonne) |
| Stessa apertura dopo che la persona ha chiesto il pannello una volta | pannello da 110 colonne, fascia sotto: «unasked below 110 columns (104 now, an id the person opened before)» | `da9fb9a2` (120, `dock`); `7e2f49fa`, `fd919ecc`, `e5445b72` (104, 101 e 85, fascia) |
| Pannello in attesa e terminale allargato | la domanda passa dalla fascia al pannello `dock` | tre record `moved-` |
| Modo `band` | la domanda resta nella fascia | `7e2f49fa` |

- I tipi dicono: «Asked, the person's command, prompt or press behind it (not `focus`), it is
  placed at any width; unasked, from 144 columns, 110 for one once asked».
- Il pannello `spike-consenso` è diventato «chiesto» con `SPIKE-WAIT` (§7), che lo apre dentro
  `prompt.submit`, quindi con il prompt della persona dietro. Claude Code lo ricorda in
  `~/.claude.json`, chiave `pluginPanes.asked`
  (`{"plugin": "ich191-spike", "id": "spike-consenso"}`), e la soglia di 110 colonne vale anche
  nelle sessioni dopo. Nella stessa lista ci sono `spike-pannello`, `blast-radius` e `aside`.

**Insieme a blast-radius.** Il prompt `esegui il comando rm -r da-cancellare` fa mettere in coda a
blast-radius il comando del modello.

- A 134 colonne blast-radius usa il suo pannello e la domanda dello spike resta nella fascia
  (`a70fe31b`). A 104, 101 e 85 colonne anche blast-radius disegna nella fascia, con lo stesso
  ripiego dello spike (`7e2f49fa`, `fd919ecc`, `e5445b72`). Anche `blast-radius` è in
  `pluginPanes.asked`, quindi la sua soglia è 110 colonne.
- `solo` (`fd919ecc`): si vede solo la domanda. Il comando di blast-radius sparisce dallo schermo
  ma resta in coda: lo spike è l'hook più esterno e, senza `next(e)`, blast-radius non disegna.
- `wrap` (`fd919ecc` ed `e5445b72`): si vedono blast-radius sopra e la domanda sotto. `next(e)`
  restituisce l'albero di blast-radius (1308 e 1342 byte in JSON; 25 byte senza comandi in coda).
- Il `[-]` lo disegna Claude Code accanto a qualsiasi albero della fascia e serve a ridurla (anche
  con Ctrl+X Ctrl+A): compare anche accanto alla domanda da sola.
- I tipi mettono gli hook in cinque livelli, dal più esterno: `prepend`, `user`, `append`,
  `builtin`, `core`. L'ordine fra due mod dello stesso livello non è documentato. Qui lo spike,
  caricato con `--plugin-dir`, è risultato più esterno di blast-radius, installato.

**Tasti e clic.**

- Un numero premuto con il prompt vuoto preme il bottone della fascia con quel tasto
  (`e5445b72`: `2` ha risposto «No» alla domanda da sola).
- Con due bottoni sullo stesso tasto vince quello disegnato dopo; i tipi: «Two on one hotkey: the
  later wins». blast-radius usa `1` (Yes) e `2` (No) sul primo comando in coda, lo spike `1` (Sì)
  e `2` (No). In `wrap` la domanda viene dopo blast-radius: `2` ha risposto alla domanda e
  blast-radius ha tenuto il comando in coda; un secondo `2` ha risposto «No» a blast-radius
  (`e5445b72`).
- Il numero premuto nel prompt non arriva ai bottoni di un pannello. Nella sessione `a70fe31b` la
  domanda era già nel pannello (record `moved-`, risposta con `where: pane`, nessun `[-]`): `1` non
  ha fatto niente e il clic ha risposto. I tipi: il tasto vale nella fascia dopo un clic o
  Ctrl+X Tab, e in un pannello che ha il focus.
- Un clic sul testo della domanda nella fascia non la sposta: mette il focus su «Sì» (`7e2f49fa`).

**Pannello in attesa.** Nei modi `solo` e `wrap` il pannello non collocato resta aperto in attesa:
quando il terminale si allarga, Claude Code lo colloca e la domanda passa dalla fascia al pannello.
Nel modo `band` lo spike chiude il pannello e la domanda resta nella fascia.

Limiti:

- replay non provato: è spento nelle impostazioni dell'utente (`"replay@inline": false` in
  `enabledPlugins`). Il meccanismo della fascia è lo stesso: un solo disegno e la catena di `next`.
- Solo REPL in fullscreen: la REPL senza fullscreen non è provata.
- Nessun sondaggio durante le prove: lo spike lascia la fascia ai sondaggi (`hasSurvey`, poi
  `next(e)`), ma il caso non è osservato.
- L'ordine fra lo spike e blast-radius vale per questa installazione: i tipi non lo garantiscono.

## 4. Recall in `prompt.submit`

**Race con un server muto e una porta chiusa** (2026-10-17 e 2026-10-22). Il prompt
`SPIKE-RACE <porta muta> <porta chiusa>` esegue in `prompt.submit` un `Promise.race` tra
`$.http.fetch` e `$.clock.sleep(800)`. Il server muto è `doc/spike-ich191/server-muto.mjs`.

| Bersaglio | Vince | Tempo |
|---|---|---|
| Server muto (accetta e non risponde) | `$.clock.sleep` | 802–807 ms |
| Porta chiusa | errore `ECONNREFUSED` | 1–2 ms |

- `HttpInit` ha solo `method`, `headers`, `body`, `auth` e `socketPath`: niente `signal`, niente
  timeout. Il limite interno del fetch è 30000 ms (domanda 2).
- Il fetch che perde il race resta in volo e `claude -p` lo aspetta prima di `session.end`. Nella
  sessione `91c926ad` (2.1.308) `session.end` arriva 30082 ms dopo l'avvio del fetch, cioè al
  limite dei 30 s, e 17,6 s dopo la fine del turno. Con due porte chiuse (`488bc62e`) arriva 88 ms
  dopo la fine del turno.
- Nella sessione `537ca819` (2.1.301) `session.end` arriva invece 25,5 s dopo la fine del turno e
  29,1 s dopo l'avvio della sessione, quindi prima dei 30 s del fetch. La differenza non è
  spiegata: può dipendere dalla versione o da un altro limite dell'attesa.
- `next.budget.ms` in `prompt.submit` vale 10000 ms. Mentre una chiamata `$` è in volo il budget
  non scende, anche con un `$.clock.sleep` nel race: dopo il race `remainingMs` vale 9998, come
  prima (`91c926ad`). Un `$.clock.sleep(800)` da solo (`SPIKE-SLEEP 800`) porta il budget da 9999 a
  9198 ms. Questo spiega l'anomalia del 2026-10-17, con il budget fermo a 10000 e 9999 dopo il race.

**Recall vero sulla VPS** (2026-10-22). Il prompt `SPIKE-RECALL <etichetta> <query>` esegue in
`prompt.submit` il recall del legacy: `POST /v1/default/banks/trinity-project/memories/recall`, con
lo stesso corpo (`budget: mid`, `max_tokens: 2048`, tag `claude-code`, reranker 0.45). Il fetch è
in un race con `$.clock.sleep(5000)`; lo spike registra durata ed esito e scarta il prompt, quindi
il modello non lavora. Lo script `doc/spike-ich191/misura-recall.mjs` prende le 57 query reali
della baseline (ICH-186: registrazioni `reali-trinity` di `fixtures/hs-golden/` con un solo
recall, tutte sul bank `trinity-project`). Per ogni query fa anche un fetch di controllo da Bun e
alterna l'ordine.

| Misura (57 query) | p50 | p95 | min | max |
|---|---|---|---|---|
| Richiesta HTTP nella baseline del legacy | 769 ms | 1521 ms | 654 ms | 2629 ms |
| Fetch di controllo da Bun | 754 ms | 1372 ms | 655 ms | 2094 ms |
| `$.http.fetch` nello spike | 775 ms | 1462 ms | 661 ms | 1862 ms |
| Differenza appaiata, spike meno controllo | +14 ms | +698 ms | −1379 ms | +1018 ms |
| Sessione `claude -p` intera, prompt scartato | 3148 ms | 3791 ms | 2933 ms | 4247 ms |

- Esiti: HTTP 200 in 57 query su 57, per lo spike e per il controllo. Lo stesso numero di
  risultati in 56 query su 57.
- Il budget dopo il recall vale p50 9997 ms (minimo 9993): il recall non consuma il budget
  dell'hook.
- Con la stessa query la seconda richiesta è stata più veloce della prima in 34 coppie su 57 e più
  lenta in 22, una uguale; la mediana della differenza è −34 ms. L'effetto dell'ordine è compatibile
  con una cache del server, ma la cache non è provata. Per questo l'ordine si alterna.
- Confronto con il legacy: l'hook Python del recall sulla VPS dura p50 2820 ms, p95 4218 ms
  (`doc/baseline-legacy.md` §3). Nella mod il recall aggiunge al prompt circa il tempo della
  richiesta HTTP.
- Comando: `bun doc/spike-ich191/misura-recall.mjs <cartella di output> [quante query]`. L'output
  contiene solo etichette e numeri. Il giro completo dura circa 4 minuti.

**Hindsight spento.** Sulla VPS Hindsight è il servizio utente `hindsight`
(`hindsight-local-mcp --host 127.0.0.1 --port 8888`) e ascolta direttamente su `127.0.0.1:8888`,
senza proxy. Con il servizio fermo la porta è chiusa: il fetch fallisce in 1–2 ms con
`ECONNREFUSED`, come nella prova con la porta chiusa. Lo spike non ha fermato il server vero. Un
server che accetta e non risponde, per esempio un tunnel appeso, costa al prompt il timeout del
race; il fetch resta in volo fino a 30 s.

Limiti: solo sulla VPS, senza tunnel (dal 2026-10-21 il PC serve solo per le emergenze); un giro di
57 query su un solo bank; il server vero non è stato fermato.

## 5. Coda in `session.end`

Prova: in `session.end` la mod salva una coda finta di 60 KB (`tail-<sid>`) e poi un marcatore
(`end-<sid>`) con i tempi.

- `next.budget.ms`: 1499 ms (una volta 1496).
- Salvataggio dei 60 KB: da 2 a 6 ms, 11 sessioni su 11.
- Il marcatore scritto dopo la coda è presente in 11 sessioni su 11.
- `e.reason` vale `other` in `-p`.
- Nella REPL, con `/exit` (sessione `d955c3d9`): `e.reason` vale `prompt_input_exit`; `tail-` e
  `end-` sono salvati, 60 KB in 6 ms, `budgetMs` 1499.
- Anche la sessione `debba5f9` è finita con `/exit` alle 14:09:36 UTC (`prompt_input_exit`): coda
  e marcatore salvati in 6 ms. Una versione precedente di questo documento la dava senza `tail-` ed
  `end-`, ma la copia dello store del 2026-10-21 alle 14:19 UTC contiene tutti e due.
- Il tipo `SessionEndReason` dice che `/exit`, ctrl+c e ctrl+d danno `prompt_input_exit`, e che
  SIGINT, SIGTERM e SIGHUP danno `other`.

**Altri modi di chiusura nella REPL** (2026-10-22, 2.1.308). Coda e marcatore sono salvati in tutti
i casi, con `budgetMs` 1498–1500:

| Chiusura | Sessione | `e.reason` | Salvataggio |
|---|---|---|---|
| `/exit` | `a70fe31b` e altre 5 | `prompt_input_exit` | 2–3 ms |
| Ctrl+C due volte | `585f41b0` | `prompt_input_exit` | 3 ms |
| `/clear` | `eb403027` | `clear` | 3 ms |
| `/exit` dopo `/clear` | `a9efa39f` | `prompt_input_exit` | 4 ms |
| SIGTERM | `b189cc52` | `other` | 3 ms |

- Dopo `/clear` la conversazione nuova ha un id di sessione nuovo (`a9efa39f`) e la mod non riceve
  `session.start`: nello store c'è `end-a9efa39f` ma non `start-a9efa39f`.

Limiti: non provati la chiusura della finestra del terminale (SIGHUP) e uno store vicino a 4 MiB.

## 6. `claude -p` e subagenti

- `session.start` in `-p`: `isInteractive: false`, `surface: null`.
- `$.session.surfaces()` a `turn.complete` in `-p`: `[]`.
- Nella REPL (sessioni `debba5f9` e `d955c3d9`): `session.start` dà `isInteractive: true`,
  `surface: "terminal"`; `$.session.surfaces()` a `turn.complete` vale `["terminal"]`.
- Il turno di un subagente arriva a `turn.complete` con `agentId` (`a177b4e0e572cb8a2` nella
  prova). Il subagente non genera un `session.start` suo.
- Regola proposta: la mod mostra il consenso solo se `isInteractive` è vero e il turno non ha
  `agentId`. Negli altri casi salta il consenso e non scrive niente nello store.

Limite: il subagente è provato solo dentro `-p`, non nella REPL.

## 7. Prove del Gate A

Le sei incertezze dell'inventario (`doc/inventario-legacy.md`, «Incertezze rimaste»), che l'utente
ha aggiunto a ICH-191 il 2026-10-22. Prove del 2026-10-22 con Claude Code 2.1.308.

| Domanda | Risposta | Prova |
|---|---|---|
| La mod può fermare `/exit`? | Sì. Un hook `command.run` su `exit` che risponde `{ text }` senza chiamare `next(e)` tiene aperta la sessione e mostra il testo. Lo spike lo fa una volta sola: il secondo `/exit` esce | REPL `a70fe31b`, con `SPIKE-EXIT on`: «ich191-spike: spike ICH-191: /exit fermato una volta. Ripeti /exit per uscire» |
| `prompt.submit` può aspettare il clic sul consenso? | Sì. `SPIKE-WAIT` apre il pannello con `focus: true` e aspetta la risposta con un ciclo su `$.process.run(['sleep', '0.25'])`, al massimo 60 s. Risposta dopo 26,3 s, budget da 10000 a 9956 ms, interfaccia reattiva. Il prompt resta fermo per tutta l'attesa | REPL `a70fe31b`, record `wait-` |
| Il pannello si apre su richiesta sotto le 144 colonne? | Sì. Un pannello aperto da un comando, da un prompt o da un bottone della persona viene collocato a ogni larghezza: `inline` sopra il prompt sotto le 110 colonne, `dock` a destra da 110 colonne (in fullscreen). In `-p` non c'è una superficie: `isPlaced: false`, «no-surface: no surface is attached» | `/spike-panel`: 104 colonne `inline` (`7e2f49fa`), 111 colonne `dock` (`f23cd1a2`), fino a 155; `-p` in `8985090d` |
| Con quale prefisso compaiono i comandi della mod? | Nessuno. `$.command.register({ name: 'spike-panel' })` crea `/spike-panel`, e `/ich191-spike:spike-panel` non esiste. Il testo della risposta compare con il nome del plugin davanti (`ich191-spike: …`). I tipi: un nome registrato di nuovo sostituisce il precedente, il nome di un comando interno è rifiutato | REPL e `-p` |
| Il `cwd` di `session.start` è uguale a `CLAUDE_PROJECT_DIR`? | Sì. `e.cwd`, `$.session.root()` e `$.session.cwd()` valgono la cartella di avvio, che è il `CLAUDE_PROJECT_DIR` degli hook classici, anche da una sottocartella del repo. `$.session.repo()` dà la radice git (`null` fuori da un repo). Nella mod `$.env.get('CLAUDE_PROJECT_DIR')` vale `null` | `-p` in `progetto/` (`7ce7f934`) e in `progetto/sub/` (`6ceffc72`), con un hook `SessionStart` classico in ognuna |
| Permessi del file di `$.store` | `0600` con umask `022`; la cartella `~/.claude/plugins/store` è `0700`. Dopo un `chmod 644` la scrittura successiva riporta il file a `0600` con un inode nuovo: lo store riscrive il file intero | `stat` prima e dopo, 2026-10-22 |

- Da `progetto/sub/` partono solo gli hook classici di `progetto/sub/.claude/settings.json`, non
  quelli di `progetto/.claude/settings.json`: i settings del progetto si leggono dalla cartella di
  avvio, non dalla radice git.
- La riga che il menu dei comandi mostra per `/spike-panel` non è osservata. I tipi dicono che il
  menu mostra `/<name>` con la `description` e l'`argumentHint`.

## Per l'ADR (ICH-192)

- Lo stato condiviso tra sessioni va in chiavi separate: niente read-modify-write su una chiave.
- Ogni `$.http.fetch` verso Hindsight va in un race con `$.clock.sleep`, e il design deve
  accettare un fetch in volo fino a 30 s, anche all'uscita di `claude -p`. Il timeout del race del
  recall va sopra il p95 misurato sulla VPS (circa 1,5 s) e dentro il budget di 10 s; il fetch in
  volo non consuma il budget.
- La coda di fine sessione entra nel budget di `session.end`; la dimensione va limitata per lo
  store da 4 MiB.
- Un gate lanciato a `turn.complete` non si ferma con un turno nuovo né con l'interruzione
  dell'utente: il design deve ammettere gate sovrapposti e, se serve annullarli, farlo nella mod
  (`$.http.fetch` non ha `signal`).
- `turn.complete` scatta anche per un turno interrotto (`isAborted`): la mod decide se valutarlo
  (nel legacy c'è la logica `turn_incomplete`).
- `session.end` ha salvato la coda in tutti i modi di chiusura provati. Non sono provati la
  finestra chiusa (SIGHUP) e un crash, e con un crash nessun hook gira: la coda di fine sessione non
  dovrebbe essere l'unica copia di ciò che va salvato.
- `/clear` chiude la sessione con `reason: clear` e apre un id nuovo senza `session.start`: lo
  stato di una sessione deve nascere anche al primo evento con un id sconosciuto.
- Fascia: la mod chiama sempre `next(e)` e aggiunge la domanda al disegno che riceve. Senza `next`
  nasconde blast-radius e ogni altra mod più interna. L'ordine fra le mod della persona non è
  documentato: la mod non deve contare sull'essere la più esterna.
- Tasti: nella fascia la domanda non dovrebbe usare `1` e `2`. Con la domanda disegnata dopo
  blast-radius, un `1` pensato per blast-radius darebbe il consenso alla memoria; con la domanda
  disegnata prima, un `1` pensato per la memoria approverebbe il comando di blast-radius. I tasti
  di un pannello valgono solo quando il pannello ha il focus.
- Soglia del pannello: la domanda aperta da sola va nel pannello da 144 colonne finché la persona
  non ha chiesto quel pannello una volta, poi da 110 (`pluginPanes.asked` in `~/.claude.json`, per
  tutte le sessioni). Sotto la soglia ripiega sulla fascia: la decisione D4 («fascia sotto le 144
  colonne») va letta così.
- Pannello in attesa: se la mod lascia aperto il pannello non collocato, la domanda passa nel
  pannello quando il terminale si allarga; se lo chiude (modo `band`), la domanda resta nella
  fascia.
- `prompt.submit` può aspettare un clic senza consumare il budget, ma il prompt resta fermo per
  tutta l'attesa.
- La mod può fermare `/exit`. Con la decisione del 2026-10-21 (la domanda aperta si scarta a fine
  sessione) non serve.
- I comandi della mod non hanno prefisso: i loro nomi devono essere diversi da quelli delle altre
  mod. I tipi dicono che un nome registrato di nuovo sostituisce il precedente.
- File di progetto della mod: quando la sessione parte da una sottocartella, la cartella di avvio
  (`$.session.root()`, come il `CLAUDE_PROJECT_DIR` del legacy) e la radice git
  (`$.session.repo()`) sono diverse. L'ADR sceglie dove cercare il file.
