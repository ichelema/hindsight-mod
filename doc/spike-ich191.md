# Spike ICH-191 — le sei incognite delle mod (Gate B)

Data: 2026-10-17 · Claude Code 2.1.301 · VPS `infomaniak` · iterazione `loop-20261017-1000`.
Prove nella REPL: 2026-10-21 · Claude Code 2.1.306 · sessioni `debba5f9` e `d955c3d9`, con l'utente.

La mod di prova sta in `spike/ich-191/`, fuori da `~/.claude/mods`. Ogni prova è una sessione
`claude -p --plugin-dir spike/ich-191 --model haiku` avviata in `~/.claude/tmp/ich191-run`. La mod
scrive solo nel proprio `$.store` e non chiama mai Hindsight. Il file dello store è
`~/.claude/plugins/store/ich191-spike_inline-661f397b99e8.json` (permessi `0600`).

Il codice è cambiato durante le prove: il campo `at` di `turn-<sid>` e `end-<sid>` esiste solo
nelle sessioni da `537ca819` in poi (`537ca819`, `e4a22098` e quella che ha spento il gate). Le
nove sessioni precedenti hanno girato la versione senza `at`; le metriche usate qui non dipendono
da quel campo. Dopo le prove il gate
della domanda 2 è spento (`gate-armed: false`): se lo riaccendi, spegnilo con `SPIKE-GATE off`.

`claude plugin validate spike/ich-191`: **PASS** (hook `session.start`, `prompt.submit`,
`turn.complete`, `session.end`). `claude plugin test spike/ich-191`: **1 pass, 0 fail**.

## Riepilogo

| # | Domanda | Risposta | Stato |
|---|---|---|---|
| 1 | `$.store` con più sessioni | Le chiavi distinte non si perdono; il read-modify-write sulla stessa chiave perde aggiornamenti | risposta |
| 2 | Gate a `turn.complete`, Esc e turno dopo | Il gate lanciato senza `await` non blocca il turno, sopravvive a un turno nuovo e all'interruzione dell'utente e finisce da solo (30 s). `turn.complete` scatta anche sul turno interrotto | risposta (REPL, `editorMode: vim`) |
| 3 | Fascia `AbovePrompt` con blast-radius e replay | Non provata | resta all'utente |
| 4 | Recall in `prompt.submit`, race, Hindsight spento | Il race funziona; il fetch perdente resta in volo fino a 30 s; latenza reale non misurata | parziale |
| 5 | Coda in `$.store` dentro `session.end` | Sì: 60 KB in 2–6 ms su un budget di 1499 ms, in `-p` e con `/exit` nella REPL (`reason: prompt_input_exit`) | risposta; Ctrl+C, SIGTERM e `/clear` non provati |
| 6 | `claude -p` e subagenti senza UI | `-p`: `isInteractive: false`, `surface: null`, `surfaces()` vuoto. REPL: `isInteractive: true`, `surface: "terminal"`, `surfaces()` = `["terminal"]`. I turni dei subagenti hanno `agentId` | risposta |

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

## 3. Fascia `AbovePrompt`

Non provata: serve un terminale vero, e lo spike non disegna ancora una fascia. Resta all'utente,
come dice `LOOP.md` §7.

## 4. Recall in `prompt.submit`

Prova: il prompt `SPIKE-RACE <porta muta> <porta chiusa>` esegue in `prompt.submit` un
`Promise.race` tra `$.http.fetch` e `$.clock.sleep(800)`.

| Bersaglio | Vince | Tempo |
|---|---|---|
| Server muto (accetta e non risponde) | `$.clock.sleep` | 802–807 ms |
| Porta chiusa | errore `ECONNREFUSED` | 1–2 ms |

- `HttpInit` ha solo `method`, `headers`, `body`, `auth` e `socketPath`: niente `signal`, niente
  timeout. Il limite interno del fetch è 30000 ms (domanda 2).
- In `-p` la sessione con il race è durata 30,8 s contro circa 5 s delle sessioni senza race:
  `session.end` è arrivato 25,5 s dopo la fine del turno. La causa probabile è il fetch che perde
  il race e resta in volo, ma i tempi non coincidono: `session.end` arriva almeno 1,4 s prima dei
  30 s del fetch. Lo spike non registra l'ora di `prompt.submit`, quindi la causa resta da provare.
- `next.budget.ms` in `prompt.submit` vale 10000 ms.
- Anomalia: `next.budget.remainingMs` letto dopo il race valeva ancora 10000 e 9999 nelle due
  prove. Non è spiegata.
- Hindsight spento: se nessun processo ascolta sulla porta, la connessione fallisce subito come
  per la porta chiusa. Questa è una deduzione: lo spike non ha fermato Hindsight. Il race serve
  per un server che accetta e non risponde, per esempio un tunnel appeso.

Non misurato: la latenza reale del recall. I permessi del loop negano l'accesso diretto a
`127.0.0.1:8888`, e la domanda chiede la latenza via tunnel, che esiste solo sul PC.

## 5. Coda in `session.end`

Prova: in `session.end` la mod salva una coda finta di 60 KB (`tail-<sid>`) e poi un marcatore
(`end-<sid>`) con i tempi.

- `next.budget.ms`: 1499 ms (una volta 1496).
- Salvataggio dei 60 KB: da 2 a 6 ms, 11 sessioni su 11.
- Il marcatore scritto dopo la coda è presente in 11 sessioni su 11.
- `e.reason` vale `other` in `-p`.
- Nella REPL, con `/exit` (sessione `d955c3d9`): `e.reason` vale `prompt_input_exit`; `tail-` e
  `end-` sono salvati, 60 KB in 6 ms, `budgetMs` 1499.
- Nella sessione `debba5f9` mancano `tail-` e `end-`: la chiusura non è registrata e `session.end`
  non ha salvato niente. Il tipo `SessionEndReason` dice che `/exit`, ctrl+c e ctrl+d danno
  `prompt_input_exit`, e che SIGINT, SIGTERM e SIGHUP danno `other`.

Limiti: provato con la fine di una sessione `-p` e con `/exit` nella REPL. Non provati: Ctrl+C,
SIGTERM, `/clear` e uno store vicino a 4 MiB. La causa dell'assenza di `end-debba5f9` non è nota.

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

## Per l'ADR (ICH-192)

- Lo stato condiviso tra sessioni va in chiavi separate: niente read-modify-write su una chiave.
- Ogni `$.http.fetch` verso Hindsight va in un race con `$.clock.sleep`, e il design deve
  accettare un fetch in volo fino a 30 s, anche all'uscita di `claude -p`.
- La coda di fine sessione entra nel budget di `session.end`; la dimensione va limitata per lo
  store da 4 MiB.
- Un gate lanciato a `turn.complete` non si ferma con un turno nuovo né con l'interruzione
  dell'utente: il design deve ammettere gate sovrapposti e, se serve annullarli, farlo nella mod
  (`$.http.fetch` non ha `signal`).
- `turn.complete` scatta anche per un turno interrotto (`isAborted`): la mod decide se valutarlo
  (nel legacy c'è la logica `turn_incomplete`).
- In una sessione REPL chiusa in un modo non registrato `session.end` non ha salvato niente (causa
  non nota): la coda di fine sessione non deve essere l'unica copia di ciò che va salvato.
