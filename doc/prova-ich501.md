# Prova ICH-501 — salvataggi e ritiri del retain su un bank usa-e-getta

Data: 2026-12-05 · VPS `ov-beb073` · Claude Code 2.1.337 (REPL in tmux, 200 colonne, `--model haiku`) · server
Hindsight `hindsight-api-slim` 1.3.1 su `127.0.0.1:8888` · mod dal branch `improvments/ICH-501` (codice uguale a
`master` `b4526a1`) · sessione della mod `28538e07-bd43-4296-8e55-902d3b6cc535`.

È la prima prova non shadow del retain con le domande: la mod gira in `retain_mode: live` e scrive solo nel bank
usa-e-getta `hsmod-prova-ich501`, creato per la prova e cancellato alla fine con il consenso dell'utente.

## Esito

| # | Criterio | Esito |
|---|---|---|
| 1 | `pg_dump` fresco prima di ogni scrittura, bank nuovo, config sul solo bank di prova | PASS |
| 2 | POST con un Sì: item del §11, riga «memoria salvata», `retain_consent` `saved` | PASS (vedi nota su `observation_scopes`) |
| 3 | POST fallita e nuovo Sì: domanda di nuovo con lo stesso id, una sola POST dopo | PASS |
| 4 | Ritiro: PATCH `state: invalidated`, riga «memoria ritirata», ripristino | PASS (ripristino via REST, vedi F3) |
| 5 | Ritiro parziale con la seconda PATCH che fallisce | PASS |
| 6 | Memoria cambiata fra domanda e risposta | osservato: **finding F1** |
| 7 | Scope: nessuna scrittura della mod nei bank di produzione | PASS |
| 8 | Ripristino del `.dump` su un'istanza temporanea, mai sopra la produzione | PASS (sulla VPS, scostamento deciso dall'utente) |
| 9 | Bank usa-e-getta cancellato solo con il consenso dell'utente; config della mod ai valori scelti | PASS |

Finding: F1 (memoria cambiata ritirata senza rilettura), F2 (pannello alto tre righe e focus), F3 (il suggerimento di
ripristino nomina un tool MCP senza bank). Dettagli in fondo.

## Ambiente e protezioni

- **Dump:** `mise -C $TRINITY_PLUGIN_DIR run db-dump` alle 20:15 UTC, prima di ogni scrittura:
  `~/backups/hindsight/hindsight-20261205T201508Z.dump` (230 MB, watermark `2026-12-05 20:15:02`).
- **Bank:** `hsmod-prova-ich501`, assente fra i 14 bank di `GET /banks` prima della prova. Il nome è un'assunzione
  approvata con il piano (commento su ICH-501).
- **Proxy:** un server Bun su `127.0.0.1:18897` inoltra a 8888 solo i percorsi `/v1/default/banks/hsmod-prova-ich501/…`
  e risponde 403 a tutto il resto. Scrive ogni richiesta in un JSONL (metodo, percorso, stato, corpi). Un file flag fa
  rispondere 500 alla seconda PATCH dopo la sua creazione, senza inoltro. Il «server spento» è il proxy fermato: il
  server vero resta acceso.
- **Mod:** avviata con `.claude/skills/verify/avvia.sh` (niente Trinity, niente tool MCP, legacy spento) da un
  lanciatore che legge le chiavi OpenAI e TypeSafe dall'ambiente. Le opzioni passano da `--settings` come nella
  ricetta, non da `/config`, quindi alla fine non c'è una config da riportare indietro:
  `retain_mode` `live`, `recall_mode` e `failcheck_mode` `off`, `core_bank`, `retain_bank`, `recall_banks` e
  `mental_model_inject_banks` = `hsmod-prova-ich501`, `retain_every_n_turns` 1, `consent_retain_sure` `ask` (così
  ogni salvataggio diventa una domanda). L'evento `bank` del log: `retain_bank` e `recall_banks` sul solo bank di prova.
- **Semi:** due memorie scritte con una POST diretta nel bank di prova (`document_id` `seed-ich501-1` e
  `seed-ich501-2`): fatti `world` `9a10febe…` («database PostgreSQL 14, porta API 7310») e `d0cb856e…` («cache Redis 7
  sulla porta 6390»).
- **Log del proxy:** il primo avvio del proxy apriva il JSONL in scrittura da capo, quindi al riavvio dopo il caso 3
  ha perso le righe del seme e della prima POST. Le righe perse sono state lette prima del riavvio e sono riportate
  sotto; dal secondo riavvio il proxy aggiunge in fondo.

## Casi

### 1. POST con un Sì

Turno 1: una causa radice con un workaround verificato. Gate `retain`, motivo `root_cause_or_workaround`, 3,7 s;
Jev 0,68; `retain_question` con `doc_id` `28538e07-bd43-4296-8e55-902d3b6cc535-bd3a089ebd34` e context del gate.
Il pannello `hindsight-domande` è comparso da solo, senza focus, e la riga di stato diceva `Hindsight: 1 domanda
aperta`. Risposta con `/hindsight-domande` e `s` (vedi F2).

- POST `…/banks/hsmod-prova-ich501/memories` → 200. Corpo con le chiavi `items`, `async`; item con le chiavi
  nell'ordine del §11: `content`, `context`, `tags`, `observation_scopes`, `timestamp`, `metadata`, `document_id`.
- `document_id` `<sessionId>-<12 esadecimali>`; `tags` `["claude-code"]` (la cartella della prova non è un repo git,
  quindi niente slug); `metadata` con `source` `claude-code-hook`, `cwd`, `session_id`, senza `repo`, `branch` e
  `commit`.
- `observation_scopes` `[["claude-code"]]`. **Nota:** `core_bank` era il bank di prova e la sessione non ha uno slug,
  quindi le due regole del §11 (`[["claude-code"]]` per il core, `[tags]` per gli altri) danno lo stesso valore. La
  differenza fra le due regole resta provata solo dai vettori `post`: UNVERIFIED dal vivo.
- Riga `∷ hindsight-mod: Hindsight: memoria salvata — <preview>` nel transcript, fuori dal contesto del modello;
  `retain_consent` con `answer` `yes`, `action` `saved`, `status` 200, `wait_ms` 69057. Dopo la risposta il pannello e
  la riga di stato sono spariti.

### 2. POST fallita e nuovo Sì

Turno 2: un'altra causa radice. Domanda `bd5423ef…`, `doc_id` `…-4006c9ccd0d7`. Proxy fermato, poi Sì:

- `retain_consent` `action` `error`, `error` `network`, `restored` `true`, `wait_ms` 10461;
- riga `Hindsight: salvataggio della memoria in attesa NON riuscito — network. La domanda resta aperta: rispondi Sì
  per riprovare.`;
- nello store `s:<sessionId>:q:bd5423ef…` di nuovo, con lo stesso id, lo stesso context e `kind` `save`; il pannello
  l'ha mostrata di nuovo.

Proxy riacceso, nuovo Sì: `retain_consent` `saved`, `status` 200. Nel log del proxy una sola POST per
`…-4006c9ccd0d7`, con stato 200. Alla fine il bank aveva un solo documento con quell'id.

### 3–4. Ritiro parziale e ritiro completo

Turno 3: un aggiornamento che smentisce tutte e due le memorie seminate. Gate `retain` (`environment_constraint`,
5 candidati, `invalidate` `ask`), poi nello stesso istante:

- `retain_question` `f0aced3d…` (salvataggio);
- `invalidate_question` `4083413e…` con `ids` `[9a10febe…, d0cb856e…]` e il motivo del gate, in fila dopo la domanda di
  salvataggio dello stesso turno.

Al salvataggio la risposta è stata No: `retain_consent` `answer` `no`, `action` `discarded`, nessuna richiesta e nessuna
riga. Il pannello è passato da solo alla domanda di ritiro, `Ritiro le memorie contraddette?` con il testo della prima
memoria e il bank.

**Ritiro parziale** (flag del 500 attivo, Sì):

- PATCH `…/memories/9a10febe…` con `{"state":"invalidated","reason":<motivo del gate>}` → 200;
- PATCH `…/memories/d0cb856e…` → 500 iniettato dal proxy; nessuna PATCH dopo;
- `invalidate_consent` `action` `error`, `ids` `[9a10febe…]` (le ritirate), `error` `http 500`, `restored` `true`;
- riga `Hindsight: ritiro della memoria NON riuscito — http 500. Già ritirate: 9a10febe-5153-43d2-88b9-72c829d310b7
  (bank hsmod-prova-ich501). La domanda resta aperta per le altre: …`, senza righe «memoria ritirata», come nel §14;
- nello store la domanda `4083413e…` con lo stesso id e la sola memoria `d0cb856e…`.

**Ritiro completo:** il Sì dopo (caso 5 sotto) ha fatto la PATCH di `d0cb856e…` → 200, `invalidate_consent` `action`
`invalidated`, e la riga `Hindsight: memoria ritirata — «<testo>» (bank hsmod-prova-ich501, id d0cb856e-…). Per
ripristinarla: invalidate_memory con restore=true.`

**Ripristino:** `PATCH …/memories/9a10febe… {"state":"valid"}` → 200; lo stato passa da `invalidated` a `valid` e il
recall sul bank di prova trova di nuovo la memoria. È l'operazione REST del ripristino: il tool MCP
`invalidate_memory` non ha un parametro per il bank (F3), quindi da questa sessione avrebbe agito sul bank dello shim
(`hindsight-mod`).

### 5. Memoria cambiata fra la domanda e la risposta

Con la domanda di ritiro rimessa (solo `d0cb856e…`), il testo della memoria è cambiato con una PATCH diretta sul bank di
prova: «la cache usa Valkey 8 sulla porta 6411». Il server risponde 200, imposta `edited_at` e lascia `state` `valid`.
La memoria ora dice la cosa giusta e non è più smentita.

Poi Sì: la mod ha fatto la PATCH `state: invalidated` senza rileggere la memoria, la riga «memoria ritirata» mostra il
testo vecchio salvato nella domanda («Redis 7 sulla porta 6390»), e sul server la memoria con il testo nuovo è
ritirata. Vedi F1.

### 6. Scope

- **Documenti:** fotografia di tutti i bank (id dei documenti, in sola lettura) prima e dopo la prova. Nei 14 bank di
  produzione 0 documenti nuovi (stessi conteggi: `trinity-project` 844, `hindsight-mod` 158, `notcursesruby` 121, …);
  i soli documenti con l'id della sessione di prova stanno in `hsmod-prova-ich501`.
- **Richieste:** nel log del proxy ogni richiesta della mod va a `/v1/default/banks/hsmod-prova-ich501/…` (POST
  `memories`, POST `memories/recall`, GET `memories/list`, PATCH e GET `memories/<id>`); le 3 richieste bloccate sono
  i `curl` di controllo del proxy (`GET /`, `GET …/hindsight-mod/stats`).
- **Log della mod:** nessun evento con un bank di produzione e nessuna riga «memoria ritirata» con un bank diverso da
  `hsmod-prova-ich501`; nessun `ui_error`. La sessione finisce con `ui_exit` `passed` (0 domande aperte) e
  `session_end`; lo store della mod resta vuoto.

### 7. Ripristino da dump

Scostamento dalla issue deciso dall'utente (commento su ICH-501): la sessione gira sulla VPS, senza accesso al server
locale con ZFS, quindi il ripristino è su un'istanza temporanea **sulla VPS**:

- PostgreSQL 18.7 di pg0 (`~/.pg0/installation/18.7.0`, ha `vector`; quello di sistema no), `initdb` in una cartella
  sotto `~/.claude/tmp`, socket nella stessa cartella e `listen_addresses` vuoto: nessuna porta TCP, nessun contatto con
  l'istanza di produzione (`~/.pg0/instances/hindsight-mcp`, porta 5432);
- `pg_restore --no-owner --no-acl -j 4` del dump delle 20:15: 8 s, nessun errore; estensioni `btree_gin` 1.3,
  `pg_trgm` 1.6, `vector` 0.8.7;
- nel database ripristinato i 14 bank con gli stessi documenti della fotografia «prima» (1289 documenti, 17378
  `memory_units`) e **nessun** `hsmod-prova-ich501`: è lo stato al momento del dump;
- istanza fermata alla fine.

### 8. Pulizia

Con il consenso dell'utente: `DELETE /v1/default/banks/hsmod-prova-ich501` → 200, `deleted_count` 26; `GET /banks`
torna ai 14 bank di prima. Proxy fermato, tmux chiuso.

## Finding

### F1 — la mod ritira una memoria cambiata senza rileggerla (MEDIUM)

Decisione dell'utente del 2026-12-06: ICH-661: rileggi e salta (`memory/project_decisioni-prese.md`).

La domanda di ritiro conserva id e testo delle memorie al momento del gate. Alla risposta la mod fa la PATCH sugli id
senza rileggere le memorie, quindi ritira anche una memoria cambiata nel frattempo, che può dire la cosa giusta, e la
riga «memoria ritirata» mostra il testo vecchio. La spec del retain (§12, §13) non dice cosa fare in questo caso e
`PLAYBOOK.md` §11 lo elenca fra i casi da provare. Il ritiro resta reversibile (PATCH `state: valid`). Una correzione
(rileggere la memoria e confrontarne il testo prima della PATCH, o mostrare il testo attuale) è un comportamento
nuovo: chiede una decisione dell'utente, e un'ADR se si scosta dal legacy.

### F2 — pannello alto tre righe e focus (da confermare)

Decisione dell'utente del 2026-12-06: ICH-662: issue di indagine (`memory/project_decisioni-prese.md`). Esito del
2026-12-12 in `doc/prova-ich662.md`: l'altezza è quella che Claude Code conserva (`pluginPanes.inlineRows: 5`), e il
primo Ctrl+X Tab è andato alla fascia, dove c'era la riga di `prompt-rail`.

A 200×50 il pannello `hindsight-domande` mostra solo titolo, domanda e preview: campo del context, bottoni e nota sotto
il bordo non si vedono. Ctrl+X Tab non ha portato il focus sul pannello (il tasto `s` dopo è finito nel prompt);
`/hindsight-domande` invece lo porta, e da lì `s` e `n` rispondono. Il pannello si apre senza focus, come vuole la
spec UI §4. Da capire se l'altezza dipende da Claude Code (spazio della fascia con le altre mod: `prompt-rail` e
`jev-skill-suggestion` erano caricate) o dal disegno della mod; il campo del context e i bottoni restano da provare
dal vivo (righe ICH-260 e ICH-261 di `memory/project_prove-dal-vivo.md`).

### F3 — il suggerimento di ripristino nomina un tool MCP senza bank (LOW)

Decisione dell'utente del 2026-12-06: ICH-663: suggerisci la PATCH REST (`memory/project_decisioni-prese.md`).

La riga «memoria ritirata» dice `Per ripristinarla: invalidate_memory con restore=true.` e nomina il bank. Il tool MCP
`invalidate_memory` del server 1.3.1 ha solo `memory_id`, `reason` e `restore`: agisce sul bank dello shim. Se il bank
della memoria è diverso da quello dello shim della sessione, il tool non la trova. Il ripristino REST
(`PATCH <bankUrl>/memories/<id>` con `{"state":"valid"}`) funziona su ogni bank.

## Fuori da questa prova (UNVERIFIED)

- Due pressioni rapide sullo stesso Sì; un context cambiato nel campo («indicato da te»); No su una domanda di ritiro;
  una PATCH che scade dopo 10 s; un Sì durante un reload: restano nelle righe ICH-258, ICH-259 e ICH-260 di
  `memory/project_prove-dal-vivo.md`.
- `observation_scopes` `[tags]` con un bank diverso da `core_bank` e uno slug (vedi caso 1).
