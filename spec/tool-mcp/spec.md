# Spec — Tool MCP della mod `hindsight-mod`

Milestone: M6 — Release · Area: strumenti, tool MCP (2 di 4) · Stato: approvata (2026-11-14) · Issue: ICH-193, spec su Linear ICH-467 ·
ADR: 0001, 0002, 0003, 0004, 0005, 0009, 0013, 0022, 0023, 0033

Fonti: `docs/adr/0004` (perimetro), `0022` (redazione nei tool), `0033` (risposta di `recall` ridotta);
`spec/fondamenta/spec.md` (§5 catalogo, §6 flag, §7
bank, §8 porta HTTP, §10 log, §11 redazione); `doc/api/hindsight-mcp-tools-1.4.1.json` (i 18 tool del server) e
`doc/api/endpoints.md`; `doc/inventario-legacy.md` (riga dello shim, `resolve_bank`); `PLAYBOOK.md` B.I (`$.tool.register`);
tipi di Claude Code 2.1.325 (`ToolSpec`, `ToolCallResult`, `session.start`); legacy al tag `legacy-baseline` (Trinity
`2e58aaf`): `hooks/hindsight/mcp/hindsight-mcp-shim.sh`, `lib/hindsight_config.py` (`load_config`, `resolve_bank`),
`hindsight-ensure-up.sh`, `core-behavior.md`, `skills/hindsight/SKILL.md`, `commands/promote.md`, `commands/dream.md`,
`mise.toml` (`HINDSIGHT_API_MCP_ENABLED_TOOLS`); registrazione `hindsight` a scope user in `~/.claude.json` e permessi in
`~/.claude/settings.json` sulla VPS; prove sul server locale del 2026-11-14 (`initialize`, `tools/list`, `tools/call`
di `get_bank` e `get_memory`, sessione scaduta, `DELETE`; durata delle operazioni `retain` del bank `trinity-project`).

Questa spec contiene i fatti esatti che servono alla clean room (ADR 0003): chi sviluppa i tool non legge lo shim né il
Python e lavora da qui, dalla fondamenta e dal file degli schemi.

## Problema

Oggi Claude Code vede 18 tool `mcp__hindsight__*` (`recall`, `retain`, `reflect` e gli altri) tramite uno shim Bash:

- lo shim chiede a Python il bank del progetto e poi avvia `mcp-remote` con Node, installato a mano con `npm install -g`.
  Python, Node e `mcp-remote` servono solo a questo, e la registrazione del server vive fuori da ogni repo, in
  `~/.claude.json` di ogni macchina;
- il bank si calcola una volta, all'avvio della sessione: dopo un `/cd` in un altro progetto i tool scrivono ancora nel
  bank di partenza;
- ogni errore nel calcolo del bank (Python assente, `git` lento, eccezione) manda i tool nel core `trinity-project`,
  senza avviso;
- se il server non risponde all'avvio, lo shim aspetta fino a 20 s, e i tool possono mancare per tutta la sessione;
- il testo che il modello salva con `retain` va nel bank senza redazione: un segreto copiato da un file resta in memoria;
- con l'ADR 0004 il Python di Hindsight sparisce da Trinity, e lo shim con lui.

## Soluzione

La mod registra gli stessi 18 tool con il nome `mcp__hindsight-mod__<nome>`, con le stesse descrizioni e gli stessi
schemi del server. Quando il modello chiama un tool, la mod apre (o riusa) una sessione MCP con l'endpoint
`/mcp/<bank>/` del server e inoltra la chiamata con `$.http.fetch`. Il server fa il lavoro del tool, come oggi.

Rispetto allo shim cambiano solo i meccanismi:

- niente Python, Node e `mcp-remote`: la mod parla HTTP con il server;
- il bank è `retain_bank`, risolto dalla fondamenta a ogni chiamata, quindi segue la cartella della sessione;
- con il server spento i tool restano registrati e rispondono con un errore chiaro;
- `retain`, `sync_retain` e `update_memory` passano il loro testo dalla redazione prima del server (ADR 0022);
- la mod chiede lei il permesso, perché Claude Code non lo chiede per i tool di una mod: segue le regole di permesso e,
  senza una regola, apre il dialogo di Claude Code. Al passaggio 14 tool hanno una regola `allow`; `update_memory`,
  `invalidate_memory`, `delete_document` e `cancel_operation` chiedono (ADR 0023).

Un flag `mcp_tools_mode` (`off` | `live`) accende i tool. Il passaggio spegne lo shim nello stesso momento: si toglie la
registrazione `hindsight` a scope user e le istruzioni di Trinity passano ai nomi nuovi (ADR 0004).

## User story

1. Come utente, voglio che Claude possa cercare nella memoria con `recall` anche senza il recall automatico, così trova un fatto quando gli serve.
2. Come utente, voglio che Claude possa salvare un fatto con `retain` e `sync_retain`, così una regola appena decisa non si perde.
3. Come utente, voglio che Claude possa chiedere una sintesi con `reflect`, così una scelta tra due approcci usa la memoria.
4. Come utente, voglio che Claude possa sfogliare, leggere, correggere e ritirare memorie e documenti con gli stessi tool di oggi, così una memoria sbagliata si sistema dalla sessione.
5. Come utente, voglio gli stessi 18 tool di oggi, con gli stessi parametri e le stesse descrizioni, così il comportamento di Claude non cambia al passaggio.
6. Come utente, voglio che i tool scrivano nel bank del progetto in cui lavoro, come oggi, così le memorie di un progetto restano sue.
7. Come utente, voglio che il bank dei tool segua la cartella della sessione anche dopo `/cd`, così non scrivo nel bank del progetto di partenza.
8. Come utente, voglio che nel repo di Trinity e fuori da git i tool usino il core, come oggi, così le memorie generali vanno nel posto di sempre.
9. Come utente, voglio che un file di progetto non possa spostare i tool su un altro bank, così un repo di terzi non legge né scrive le mie memorie.
10. Come utente, voglio che la mod rediga il testo di `retain`, `sync_retain` e `update_memory` prima di salvarlo, così un segreto copiato da Claude non finisce in memoria (ADR 0022).
11. Come utente, voglio che Claude sappia quando la mod ha coperto un segreto, così non crede di aver salvato il testo intero.
12. Come utente, voglio che i tool restino disponibili anche se il server parte dopo la sessione, così non devo riavviare Claude Code.
13. Come utente, voglio un errore chiaro quando il server è spento o il tunnel è chiuso, così capisco perché un tool fallisce.
14. Come utente, voglio che un `sync_retain` lento non venga ripetuto alla cieca, così non salvo due volte la stessa memoria.
15. Come utente, voglio che un riavvio del server a sessione aperta non rompa i tool, così continuo a lavorare.
16. Come utente, voglio che la registrazione dei tool non aspetti il server, così la mod non allunga l'avvio della sessione anche con il server spento.
17. Come utente, voglio che i tool non chiedano Python, Node né `mcp-remote`, così il PC e la VPS non hanno dipendenze da installare a mano.
18. Come utente, voglio accendere e spegnere i tool con un flag in `/config`, così torno allo shim se qualcosa va storto.
19. Come utente, voglio che un file di progetto possa spegnere i tool ma non accenderli, come gli altri flag.
20. Come utente, voglio che con il flag spento la mod non registri nessun tool, così non vedo due serie di tool.
21. Come utente, voglio che al passaggio lo shim si spenga nello stesso momento, così Claude non vede `mcp__hindsight__*` e `mcp__hindsight-mod__*` insieme.
22. Come utente, voglio che le istruzioni di Trinity che citano i tool cambino solo al passaggio, così fino ad allora Claude usa lo shim (ADR 0004).
23. Come utente, voglio che i tool in sola lettura, `retain` e `sync_retain` partano senza domanda grazie a regole `allow`, così Claude non mi interrompe a ogni ricerca o salvataggio (ADR 0023).
24. Come utente, voglio che `update_memory`, `invalidate_memory`, `delete_document` e `cancel_operation` mi chiedano il permesso con il dialogo di Claude Code, così una modifica o una cancellazione non avviene senza di me (ADR 0023).
25. Come utente, voglio che ogni chiamata ai tool finisca nel log di debug con tool, bank, esito e tempo, senza il testo, così ricostruisco un errore senza esporre le memorie (ADR 0009).
26. Come utente, voglio che i tool funzionino sul PC tramite il tunnel, come oggi.
27. Come utente, voglio tornare allo shim con il flag `off` e la registrazione rimessa, così il passaggio si annulla in un minuto.
28. Come utente, voglio che lo shim sparisca da Trinity solo dopo il passaggio, così fino ad allora resta com'è.
29. Come sviluppatore, voglio nomi, descrizioni e schemi dei tool presi da una copia generata da `tools/list` del server, così non li scrivo a mano.
30. Come sviluppatore, voglio la conversazione con il server nel core, sopra `HttpPort`, così la provo con `bun test` e un server finto.
31. Come sviluppatore, voglio la sequenza esatta delle richieste MCP nella spec, così non leggo lo shim né `mcp-remote`.
32. Come sviluppatore, voglio usare la risoluzione dei bank, la redazione e il log della fondamenta, così non duplico logica.
33. Come revisore, voglio che nessun test usi la rete, il server Hindsight o un bank vero.
34. Come utente, voglio che il server MCP vecchio e i suoi tool spariscano dalla config delle macchine dopo il passaggio, così non restano registrazioni orfane.
35. Come utente, voglio che la mod rispetti le mie regole `allow`, `deny` e `ask` anche per i suoi tool, così i permessi restano in un posto solo.
36. Come utente, voglio che in una sessione senza interfaccia un tool che chiederebbe il permesso non parta, così nessuno cancella memorie senza di me.
37. Come utente, voglio che `recall` restituisca di ogni fatto solo id, tipo, data e testo, così una recall occupa circa metà del contesto con gli stessi fatti (ADR 0033).

## Decisioni di implementazione

### 1. Moduli

- **Core, client MCP:** apre e riusa le sessioni con l'endpoint MCP di un bank, manda `tools/call`, legge la risposta in
  JSON o SSE, rinnova la sessione scaduta, chiude le sessioni. Usa solo `HttpPort` della fondamenta (§8). Nessun import
  di `claude-code`.
- **Header della risposta in `HttpPort`:** l'esito della porta nella fondamenta non ha gli header, ma il client MCP deve
  leggere `mcp-session-id` e `content-type`. La issue dei tool aggiunge agli esiti con una risposta (`ok: true` e
  `kind: 'http'`) il campo `headers: Record<string, string>`, con i nomi in minuscolo, e lo fa copiare all'adapter da
  `headers` di `$.http.fetch`. Il resto della porta non cambia e gli altri chiamanti non lo leggono.
- **Core, tool:** data una chiamata (nome del tool e argomenti), controlla il flag effettivo, applica la redazione (§6),
  chiede il permesso (§2), chiede al client la chiamata sul bank giusto e costruisce la risposta per il modello (§5).
  Restituisce anche l'evento di log (§7). Il permesso arriva da una porta nuova con due funzioni, `check(tool, argomenti)`
  (verdetto) e `ask(domanda, opzioni)` (risposta del dialogo); l'adapter le fa con `$.tool.check` e `$.ui.ask`.
- **Moduli usati, non duplicati:** config effettiva e flag (fondamenta §3–§6), risoluzione di `retain_bank` (§7),
  `redact` (§11), log di debug (§10).
- **Modulo di hook:** registra i tool a `session.start` (§2), risponde a `tool.call` su ogni
  `mcp__hindsight-mod__<nome>`, chiude le sessioni a `session.end`. È l'unico punto che conosce `$`.
- **Schemi dei tool:** la mod porta con sé una copia di `doc/api/hindsight-mcp-tools-1.4.1.json`, uguale byte per byte,
  come per i tipi della fondamenta (§8). Si rigenera con il comando di `doc/api/endpoints.md`; un cambio degli schemi è
  una issue a sé.

### 2. Tool e registrazione

I 18 tool sono quelli dell'allowlist del server (`HINDSIGHT_API_MCP_ENABLED_TOOLS` nel `mise.toml` del server), nello
stesso ordine della copia:

| Tool | Scrive | Annotazione del server | Campi redatti (§6) |
|---|---|---|---|
| `retain` | sì (asincrono, torna `operation_id`) | — | `content`, `context`, valori stringa di `metadata` |
| `sync_retain` | sì (aspetta la fine) | — | come `retain` |
| `recall` | no | `readOnlyHint` | — |
| `reflect` | no | `readOnlyHint` | — |
| `list_memories` | no | `readOnlyHint` | — |
| `get_memory` | no | `readOnlyHint` | — |
| `update_memory` | sì | — | `text`, `context` |
| `invalidate_memory` | sì | `destructiveHint` | — |
| `list_documents` | no | `readOnlyHint` | — |
| `get_document` | no | `readOnlyHint` | — |
| `delete_document` | sì | `destructiveHint` | — |
| `list_operations` | no | `readOnlyHint` | — |
| `get_operation` | no | `readOnlyHint` | — |
| `cancel_operation` | sì | — | — |
| `list_tags` | no | `readOnlyHint` | — |
| `get_bank` | no | `readOnlyHint` | — |
| `search_pages` | no | `readOnlyHint` | — |
| `get_page` | no | `readOnlyHint` | — |

- **Forma della registrazione:** per ogni tool della copia, `$.tool.register({ name, description, inputSchema })` con i
  tre valori presi così come sono. `title`, `outputSchema`, `annotations` e `_meta` non hanno un campo in `ToolSpec` e
  non passano. `isDeferred` non si imposta: i tool restano dietro ToolSearch, come i tool MCP di oggi. La copia nella
  mod e quella di `doc/api/` sono la stessa cosa: la mod non riscrive descrizioni né schemi.
- **Quando:** a `session.start`, se `mcp_tools_mode` di `/config` vale `live`. La mod aspetta le 18 registrazioni prima
  di `next(e)`, così i tool ci sono dal primo prompt. La registrazione non chiama il server. Una registrazione che
  rifiuta finisce nel log (`mcp_register`, con il nome e l'errore) e non ferma le altre. `session.start` si ripete a ogni
  reload: registrare di nuovo un nome lo sostituisce.
- **Flag spento:** con `mcp_tools_mode` di `/config` a `off` la mod non registra nulla e non risponde a nessun
  `tool.call`. L'API non ha un modo per togliere un tool registrato; un cambio di `/config` ricarica la mod.
- **Flag del progetto:** il file di progetto può solo abbassare il flag (fondamenta §4). A ogni `tool.call` la mod legge
  il flag effettivo: se vale `off`, risponde con l'errore `Hindsight tools are turned off for this project
  (mcp_tools_mode: off in hindsight-mod.json).` senza chiamare il server. La registrazione guarda solo `/config`, così un
  `/cd` da un progetto spento a uno acceso non lascia la sessione senza tool.
- **Permessi (ADR 0023):** Claude Code non chiede il permesso per un tool che un hook di `tool.call` serve: la risposta
  dell'hook prende il posto del core, dialogo compreso. Quindi la mod chiede il verdetto prima di ogni richiesta al
  server, dopo il controllo del flag e prima di aprire la sessione:
  1. `$.tool.check({ tool: e.tool, input: argomenti })` dà il verdetto delle regole e della modalità, senza dialogo e
     senza il classificatore della modalità auto. Il risultato è un oggetto: la mod legge `decision` (`allow`, `deny`,
     `ask`) e tiene `reason` (facoltativo) per il messaggio di rifiuto. Gli argomenti vanno nel campo `input`, non
     distribuiti accanto a `tool` come nell'evento `tool.call` (tipi 2.1.325, `ToolCheckArgs`);
  2. `allow` → la chiamata parte;
  3. `deny` → errore `Permission denied for <tool>: <reason>` (senza `reason`: `by a permission rule`);
  4. `ask` → dialogo di Claude Code con `$.ui.ask(domanda, ["Permetti", "Rifiuta"])`. La domanda è
     `Claude vuole usare <tool> sul bank <bank> con <argomenti>. Lo permetti?`, con gli argomenti in JSON dopo la
     redazione (§6), tagliati a 300 caratteri. Solo «Permetti» fa partire la chiamata. «Rifiuta», un testo scritto
     sotto «Other» o il dialogo chiuso → errore `The user denied this call to <tool>.`. In una sessione senza
     interfaccia (`claude -p`) `$.ui.ask` rifiuta, quindi la chiamata non parte;
  5. `$.tool.check` che rifiuta → errore `Could not check permissions for <tool>.`, senza chiamata.

  Ogni esito diverso dal via libera non manda nessuna richiesta al server. Le regole `allow` del passaggio (§9) fanno
  partire senza domanda 14 tool su 18. Un tool registrato da un hook non porta le annotazioni del server:
  `readOnlyHint` non arriva a Claude Code.

### 3. Config

Chiave nuova nel catalogo della fondamenta (§5):

| Chiave | Default | Valori | File di progetto | Area |
|---|---|---|---|---|
| `mcp_tools_mode` | `off` | `off`, `live` | solo verso il basso | tool MCP |

- Niente `shadow`: un tool lo chiama il modello, e due serie di tool attive insieme confondono il modello. Il passaggio è
  diretto da `off` a `live`, con lo shim spento nello stesso momento (§9).
- Nessun'altra chiave: indirizzo del server e bank vengono da `api_base` e `retain_bank`, bloccate per il progetto. I
  timeout sono costanti (§4).

### 4. Bank, endpoint e sessione MCP

- **Bank:** a ogni chiamata, il bank di scrittura della fondamenta (§7): `retain_bank` risolto con la cartella attuale
  della sessione. Stessa logica dello shim (`resolve_bank` di `retain_bank`), con i meccanismi della fondamenta: niente
  cache dello slug, `$.session.repo()` al posto di `git`, `/cd` seguito. Se `$.session.repo()` rifiuta, il bank è il core
  per questa chiamata (fondamenta §7, punto 2), come il ripiego dello shim.
- **Endpoint:** l'origine di `api_base` (schema, host e porta, senza percorso) + `/mcp/` + nome del bank codificato come
  in fondamenta §7 + `/`. Con il default: `http://127.0.0.1:8888/mcp/trinity-project/`. Il bank sta solo nel percorso:
  niente header `X-Bank-Id`, niente parametro `bank_id` nei tool (modo single-bank del server).
- **Header di ogni POST:** `Content-Type: application/json`, `Accept: application/json, text/event-stream`. Dopo
  l'apertura anche `mcp-session-id: <id>` e `mcp-protocol-version: 2025-06-18`. Nessuna autenticazione: il server MCP non
  la chiede.
- **Apertura della sessione** (una per endpoint, alla prima chiamata):
  1. POST `{"jsonrpc":"2.0","id":<n>,"method":"initialize","params":{"protocolVersion":"2025-06-18","capabilities":{},
     "clientInfo":{"name":"hindsight-mod","version":"<versione della mod>"}}}`. Risposta 200 in SSE con
     `result.serverInfo` e l'header `mcp-session-id`. Senza l'header, o senza `result`, l'apertura fallisce (`json`);
  2. POST `{"jsonrpc":"2.0","method":"notifications/initialized"}` con l'id di sessione. Risposta attesa 202, senza corpo.
     Un altro stato fa fallire l'apertura (`http`).
- **Chiamata:** POST `{"jsonrpc":"2.0","id":<n>,"method":"tools/call","params":{"name":"<tool>","arguments":{…}}}`. Gli
  `id` sono numeri crescenti per sessione. Gli argomenti sono quelli del modello, dopo la redazione (§6); la mod non
  aggiunge né toglie campi, con una sola eccezione: a un `recall` senza la chiave `max_tokens` aggiunge
  `max_tokens: 2500` (ADR 0033; il default del server è 4096). Un `max_tokens` indicato dal modello resta com'è. Lo schema
  registrato non cambia (§2).
- **Lettura della risposta:** con `Content-Type: text/event-stream` il corpo è una serie di eventi separati da una riga
  vuota; i dati di un evento sono le righe `data: ` unite con `\n`. La mod prende il primo evento il cui JSON ha lo stesso
  `id` della richiesta e ignora gli altri (per esempio le notifiche di log). Con `application/json` il corpo è il
  messaggio. Nessun messaggio con quell'`id`, o JSON non valido → esito `json`.
- **Sessioni riusate:** la mod tiene l'id di sessione per endpoint in memoria, non in `$.store`. Due chiamate insieme
  sullo stesso endpoint aspettano la stessa apertura. Un reload perde le sessioni: la chiamata dopo ne apre una nuova.
- **Sessione scaduta:** il server risponde 404 con `{"error":{"code":-32600,"message":"Session not found"}}` a una
  sessione che non conosce più (per esempio dopo un riavvio). La mod dimentica l'id, apre una sessione nuova e ripete la
  chiamata **una volta**. Il 404 dice che il server non ha eseguito la chiamata, quindi ripeterla è sicura anche per i tool
  che scrivono. Un secondo 404 → esito `http`.
- **Chiusura:** a `session.end` la mod manda `DELETE` all'endpoint di ogni sessione aperta, con l'header
  `mcp-session-id`, senza aspettare le risposte (fondamenta: 1,5 s per tutto). Una `DELETE` persa non fa danni: la
  sessione resta solo sul server.
- **Timeout** (gara della porta HTTP, fondamenta §8): 5 s per `initialize` e per `notifications/initialized`; 30 s per
  `tools/call`, cioè il limite fisso di `$.http.fetch`. Il 2026-11-14 le operazioni `retain` del bank `trinity-project`
  sono durate p50 11 s, p90 21 s, massimo 39 s (46 operazioni): un `sync_retain` può superare i 30 s.
- **Nessuna attesa della mod all'avvio** e nessun retry oltre al caso del 404: il server spento si scopre alla prima
  chiamata. L'hook `hindsight-ensure-up.sh` di Trinity resta com'è (infrastruttura, ADR 0004): a `SessionStart` aspetta
  ancora il server fino a 40 s e sul PC apre il tunnel.

### 5. Risposta al modello

- **Successo** (`result` di JSON-RPC con `isError` falso): la risposta del gestore di `tool.call` è il testo dei blocchi
  `text` di `result.content`, uniti con `\n`, nella forma di risultato di `ToolCallResult`. Un blocco di altro tipo
  diventa la riga `[<type> content omitted]`. `structuredContent` non passa: ripete il testo. Un errore del tool che il
  server manda come testo (per esempio `{"error":"Invalid memory_id: 'x' is not a valid UUID"}` con `isError` falso)
  arriva al modello così com'è.
- **`recall` riuscito** (ADR 0033): prima di rispondere, la mod riduce il testo. Se il testo è un oggetto JSON con l'array
  `results`, ogni risultato diventa un oggetto con le chiavi, in quest'ordine: `id`, `fact_type`, `date` (i primi 10
  caratteri di `occurred_start`, altrimenti di `mentioned_at`; la chiave manca se mancano tutti e due), `text`, e
  `source_fact_ids` solo se non è `null`. Le altre chiavi dell'oggetto restano, nel loro ordine, solo se non sono `null`,
  tranne `contexts`, che si toglie sempre: dal server 1.3.2 arriva in ogni risposta, e i risultati ridotti non hanno più
  il `context_ref` che dice a quale voce si riferiscono. Il risultato si serializza senza spazi (`JSON.stringify`). Un
  testo che non è JSON, o senza `results`, passa com'è.
  Esempio: `{"results":[{"id":"a1","fact_type":"world","date":"2026-11-28","text":"…"}]}`.
- **Errore del tool** (`isError` vero): risposta di errore con lo stesso testo.
- **Errore JSON-RPC** (`error` al posto di `result`): risposta di errore `Hindsight MCP error <code>: <message>`.
- **Errori di trasporto** (risposta di errore, testi in inglese come i prompt):

  | Esito | Testo |
  |---|---|
  | `network` | `Hindsight is not reachable at <origine>: the server is down or the SSH tunnel is closed.` |
  | `timeout` di un tool che non scrive | `Hindsight did not answer within <s> s.` |
  | `timeout` di un tool che scrive | `Hindsight did not answer within <s> s. The operation may still complete on the server: check with list_operations or list_memories before retrying.` |
  | `http` | `Hindsight answered HTTP <status>: <primi 300 caratteri del corpo>` |
  | `json` | `Hindsight sent an invalid MCP response.` |

  «Scrive» vuol dire la colonna «Scrive» del §2. `<s>` è il timeout della richiesta che ha perso la gara.
- **Redazione avvenuta:** se il §6 ha coperto almeno un tratto, la risposta (di successo o di errore) finisce con la riga
  `Note: hindsight-mod replaced <n> secret(s) with [REDACTED] before saving.`
- **Forma della risposta di errore:** il campo di `ToolCallResult` che fa leggere al modello un errore senza dire che
  l'utente ha rifiutato la chiamata (`deny` oppure `isError`) si sceglie con la prova della prima issue (Note).

### 6. Redazione (ADR 0022)

- Prima della chiamata, `redact` (insieme stretto, fondamenta §11) sui campi della colonna «Campi redatti» del §2: per
  `retain` e `sync_retain` `content`, `context` e ogni valore stringa di primo livello di `metadata`; per `update_memory`
  `text` e `context`. Un campo assente, `null` o non stringa resta com'è.
- Il numero dei tratti coperti è la somma, su tutti i campi, delle sostituzioni con `[REDACTED]` (un blocco PEM conta 1).
- Gli altri campi e gli altri tool passano senza redazione: la query di `recall` e di `reflect` non si salva.

### 7. Log di debug

Eventi nuovi nel log della fondamenta (§10), redatti come ogni evento, senza argomenti né testo delle risposte:

- `mcp_tool`: `tool`, `bank`, `outcome` (`ok`, `tool_error`, `rpc_error`, `network`, `timeout`, `http`, `json`, `off`,
  `denied`), `permission` (`allow`, `deny`, `asked_allowed`, `asked_denied`, `check_failed`), `status` (se c'è), `ms` (dall'arrivo del `tool.call` alla risposta), `redacted` (numero dei tratti), `session_renewed`
  (vero dopo un 404);
- `mcp_session`: `bank`, `action` (`open`, `expired`, `close`), `outcome`, `ms`;
- `mcp_register`: `tools` (numero registrato) oppure `tool` ed `error` per una registrazione rifiutata.

### 8. Differenze dallo shim

Con l'ADR:

- redazione dei tre tool che scrivono (ADR 0022);
- permessi chiesti dalla mod con le regole e il dialogo di Claude Code, senza il classificatore della modalità auto, e
  14 regole `allow` al posto di 4 (ADR 0023);
- risposta di `recall` ridotta a `id`, `fact_type`, `date` e `text` per risultato, e `max_tokens: 2500` aggiunto ai
  `recall` che non lo indicano (ADR 0033). Lo shim riduce la risposta dal 2026-11-30 e aggiunge il limite dal 2026-12-30,
  quindi al passaggio la sessione non vede differenze.

Senza ADR, perché sono meccanismi e non logica:

- bank risolto a ogni chiamata invece che all'avvio; dopo `/cd` cambia bank;
- tool registrati anche con il server spento, con un errore per chiamata, invece di tool mancanti;
- nessuna attesa di 20 s all'avvio;
- nessun ripiego silenzioso sul core per un errore di Python: il solo ripiego è quello della fondamenta per `repo()` che
  rifiuta;
- niente Python, Node, `mcp-remote` e registrazione in `~/.claude.json`;
- `readOnlyHint` e `destructiveHint` del server non arrivano a Claude Code (§2, «Permessi»);
- nome dei tool `mcp__hindsight-mod__<nome>` invece di `mcp__hindsight__<nome>` (ADR 0004).

### 9. Passaggio e pulizia

Lo fa un ticket interattivo, dopo il retain `live` (ticket 43), sulla VPS e poi sul PC. Su ogni macchina i passi 1–4 si
fanno **con tutte le sessioni di Claude Code chiuse**, dalla shell. Se si cambiano dentro una sessione aperta, il reload
della mod registra i tool nuovi mentre lo shim è ancora collegato, e il modello vede le due serie insieme:

1. tolta la registrazione `hindsight` a scope user (`claude mcp remove hindsight --scope user`);
2. `mcp_tools_mode: live` con `claude plugin configure hindsight-mod`;
3. permessi, nel template chezmoi che scrive `~/.claude/settings.json` (repo `ichelema/dotfiles`): via le quattro
   regole `mcp__hindsight__recall`, `mcp__hindsight__get_bank`, `mcp__hindsight__list_tags` e
   `mcp__hindsight__list_memories`; dentro 14 regole `allow` `mcp__hindsight-mod__<nome>` per `recall`, `reflect`,
   `list_memories`, `get_memory`, `list_documents`, `get_document`, `list_operations`, `get_operation`, `list_tags`,
   `get_bank`, `search_pages`, `get_page`, `retain` e `sync_retain` (ADR 0023). `update_memory`, `invalidate_memory`,
   `delete_document` e `cancel_operation` restano senza regola, quindi chiedono;
4. Trinity, nella stessa PR: i nomi `mcp__hindsight__*` diventano `mcp__hindsight-mod__*` in `core-behavior.md` (4
   occorrenze), `skills/hindsight/SKILL.md` (8, più i riferimenti `hindsight/*`, l'endpoint fisso e la sezione su quale
   bank vedono i tool), `README.md` (1, più la sezione sui server MCP), `commands/promote.md` (1) e `commands/dream.md`
   (riferimento `hindsight/*`); il messaggio di `hindsight-ensure-up.sh` che parla dei tool `hindsight/*`. L'esempio
   della documentazione upstream di Hindsight non cambia;
5. una sessione nuova: al primo prompt ci sono i 18 tool `mcp__hindsight-mod__*` e nessun `mcp__hindsight__*`; una
   chiamata a `get_bank` e una a `recall` rispondono.

**Ritorno indietro**, anche questo con le sessioni chiuse: `mcp_tools_mode: off`, registrazione rimessa con il JSON di
oggi (`claude mcp add-json hindsight --scope user` con
`{"type":"stdio","command":"bash","args":["${TRINITY_PLUGIN_DIR:-/percorso/di/Trinity}/hooks/hindsight/mcp/hindsight-mcp-shim.sh"]}`),
revert della PR su Trinity e dei permessi; poi una sessione nuova con i soli `mcp__hindsight__*`.

**Pulizia:** lo shim esce da Trinity quando il passaggio è stabile su tutte e due le macchine, con la rimozione del Python
condiviso dopo l'ultimo strumento (`spec/ticket-m2-m6.md`, «Strumenti»). Fino al passaggio lo shim resta com'è (ADR 0004).

## Decisioni sui test

- **Un buon test** guarda solo il comportamento esterno: data una chiamata e le risposte della porta HTTP finta,
  controlla la risposta per il modello, le richieste mandate (metodo, URL, header, corpo) e gli eventi di log. Non guarda
  funzioni interne.
- **Punto principale: core con `bun test`** e porte finte (decisione dell'utente del 2026-11-14, come nelle altre aree).
  Niente rete, niente server vero, orologio finto. Casi:
  - **apertura:** `initialize` con il corpo esatto, id di sessione letto dall'header, `notifications/initialized` con 202;
    senza header `mcp-session-id` → `json`; `notifications/initialized` con 400 → `http`; due chiamate insieme → una sola
    apertura;
  - **chiamata:** corpo di `tools/call` con gli argomenti invariati per un tool che non scrive; header di sessione e di
    versione; id crescenti; sessione riusata per la seconda chiamata sullo stesso endpoint; sessioni diverse per due bank;
  - **limite di `recall`:** senza `max_tokens` → il corpo ha `max_tokens: 2500` e gli altri argomenti invariati; con
    `max_tokens: 1000` e con `max_tokens: 4096` → invariato; `reflect` senza `max_tokens` → nessun campo aggiunto;
  - **SSE:** un evento; più eventi con una notifica prima della risposta; `data:` su più righe; risposta
    `application/json`; nessun evento con l'id giusto → `json`;
  - **sessione scaduta:** 404 → nuova apertura e una sola ripetizione, `session_renewed` vero; secondo 404 → `http`;
  - **bank:** endpoint dal default di `api_base`; `api_base` con altra porta; nome codificato (`mio progetto` →
    `mio%20progetto`); bank cambiato tra due chiamate dopo un cambio di cartella; `repo()` che rifiuta → core;
  - **risposta:** blocchi `text` uniti; blocco non testo; `isError` vero; errore JSON-RPC; testo di errore del tool con
    `isError` falso passato com'è;
  - **`recall` ridotto:** risultato completo → quattro chiavi nell'ordine giusto; `date` da `occurred_start`, da
    `mentioned_at` quando `occurred_start` è `null`, assente senza nessuno dei due; `source_fact_ids` tenuto se non è
    `null`; chiavi in coda `null` tolte e `chunks` non `null` tenuto; `contexts` e `context_ref` tolti;
    testo non JSON e `isError` vero invariati; risposta di `get_memory` invariata;
  - **trasporto:** `network`; `timeout` di `recall` e di `sync_retain` (testo con il consiglio di controllare); `http 500`
    con corpo lungo tagliato a 300 caratteri;
  - **redazione:** `content` con `password=…` e con un blocco PEM, `context`, valore di `metadata`, `text` di
    `update_memory`; conteggio e riga di nota; `tags` e `document_id` invariati; query di `recall` con `password=…`
    invariata; nessuna redazione → nessuna nota;
  - **flag:** flag effettivo `off` dal file di progetto → errore senza richieste;
  - **permessi:** verdetto `allow` → chiamata; `deny` con e senza `reason` → errore e **nessuna richiesta HTTP**; `ask`
    con «Permetti» → chiamata; `ask` con «Rifiuta», con un testo libero e con il dialogo che rifiuta → errore e nessuna
    richiesta; check che rifiuta → errore e nessuna richiesta; domanda con gli argomenti redatti e tagliati a 300
    caratteri; campo `permission` nel log. Il verdetto e la risposta del dialogo arrivano al core come porte finte;
  - **header:** l'id di sessione e il tipo di contenuto letti da `headers` dell'esito della porta;
  - **chiusura:** `DELETE` per ogni sessione aperta, nessuna per un endpoint mai aperto;
  - **log:** campi di `mcp_tool` e `mcp_session`, nessun argomento né testo di risposta negli eventi.
- **Punto di bordo: mod caricata con `claude plugin test`** e `$` finto. Pochi test di collegamento:
  - con `mcp_tools_mode` `live` in `/config`, `session.start` registra 18 tool con i nomi, le descrizioni e gli schemi
    della copia, prima di `next(e)`;
  - con `off`, nessuna registrazione e nessun `http.fetch`;
  - un `tool.call` su `mcp__hindsight-mod__get_bank` con `tool.check` finto (`{ decision: 'allow' }`) e `http.fetch`
    finto, con l'header `mcp-session-id` nella risposta, passa dall'adapter vero di `HttpPort` e produce le tre richieste
    (apertura, notifica, chiamata) e la risposta per il modello; `tool.check` riceve `{ tool, input: argomenti }`;
  - un `tool.call` su `mcp__hindsight-mod__delete_document` con `tool.check` finto (`ask`) e `ui.ask` finto che risponde
    «Rifiuta» non produce nessun `http.fetch`;
  - `session.end` manda la `DELETE`.
- **Contratto degli schemi:** la copia nella mod è uguale byte per byte a `doc/api/hindsight-mcp-tools-1.4.1.json`; i nomi
  sono i 18 della tabella del §2.
- **Mai** rete, server Hindsight o bank veri nei test.
- **Esempi già nel repo:** `spike/ich-191/tests/spike.test.ts` (`claude plugin test` con `$` finto); le decisioni sui test
  della fondamenta (porta HTTP, bank, redazione).
- **Comando unico:** `mise run test-mod`. I test di `bun` si chiamano `*.spec.ts`.

## Fuori perimetro

- Tool nuovi o diversi da quelli del server: mental model, directive, knowledge base, `list_banks`, `create_bank`,
  `delete_bank` restano fuori dall'allowlist del server, come oggi.
- Il recall su più bank (`recall_banks`, rerank) dal tool `recall`: i tool vedono un solo bank, come oggi. Il recall su più
  bank resta quello automatico.
- La redazione della query di `recall` e `reflect` e dei campi non elencati nell'ADR 0022.
- La config del server MCP (allowlist, modo stateless, autenticazione, `HINDSIGHT_API_MCP_INSTRUCTIONS`): sta nel
  `mise.toml` del server, fuori dalla mod (ADR 0004).
- Il tunnel SSH e `hindsight-ensure-up.sh`: infrastruttura fuori dalla mod.
- Un modo `shadow` dei tool.
- I comandi `promote`, `reflect`, `dream`, mission e mental model: sono la spec degli strumenti 3 di 4.

## Note

- **Ticket proposti** per il secondo giro di `/trinity:to-tickets`, dopo il ticket 43:
  1. **client MCP e tool** nel core e nel modulo di hook, con flag, redazione, log e copia degli schemi (bloccato da 2,
     redazione; 3, config; 4, bank; 5, porta HTTP; e da 43 per l'ordine degli strumenti);
  2. **passaggio a `live` dei tool**, interattivo, con la PR su Trinity e il template chezmoi (bloccato dal ticket 1 dei
     tool). Come i ticket 34–45, cambia Trinity e le macchine: la label la decide l'utente insieme a quella di 34–45.
- **Server 1.4.1:** gli schemi dei tool vengono dal server 1.4.1, la stessa versione del contratto e dei tipi in
  `doc/api/` (riallineati il 2026-12-29; 1.3.1 il 2026-12-10, 1.3.0 il 2026-12-01, 1.2.1 con ICH-468). Rispetto alla
  1.3.1 `retain` e `sync_retain` hanno `observation_scopes` (una parola chiave o elenchi di tag: passa senza redazione,
  §6) e `search_pages` ha `min_scores`; nel testo di `recall` ci sono `context_ref` e `contexts`, che la mod toglie
  (§5). Rispetto alla 1.2.1 ci sono due tool nuovi in sola lettura, `search_pages` e `get_page`, e `list_operations` non
  ha più `maximum: 100` su `limit`.
  Rispetto alla 1.3.0 nessun tool porta più `title`, che la registrazione comunque non passa.
- **Fatti provati sul server il 2026-11-14:** `initialize` con `protocolVersion` `2025-06-18` accettato e restituito;
  risposta in `text/event-stream` con `event: message` e una riga `data:`; `notifications/initialized` → 202;
  `tools/call` di `get_bank` → 200 in 5 ms; argomento sconosciuto ignorato dal server; sessione sconosciuta → 404
  `Session not found`; richiesta senza sessione → 400 `Missing session ID`; `DELETE` → 200.
- **Non provato:** se un `initialize` su un bank che non esiste lo crea (il bank nasce al primo retain); la durata di
  `reflect`.
- **Da provare nella prima issue:**
  - quale campo di `ToolCallResult` (`deny` o `isError` con `result`) fa leggere al modello un errore del tool senza dire
    che la chiamata è stata rifiutata;
  - che un risultato stringa di un hook arrivi al modello come testo;
  - che Claude Code accetti gli `inputSchema` del server così come sono (con `anyOf` e `null`);
  - che i tool registrati siano disponibili anche ai subagenti;
  - la durata di `reflect` e `sync_retain` sul vivo, contro il tetto di 30 s di `$.http.fetch`. Il 2026-11-15 sei
    reflect con `budget: high` e `max_tokens: 4096` sono durati 31–39 s (`memory/reference_server-hindsight.md`). Se il
    tetto non basta, il ticket decide con l'utente; una soluzione pronta è la porta HTTP lunga con `curl` della spec dei
    comandi (§10). Decisione dell'utente del 2026-11-15: la spec non cambia prima di questa misura;
  - che `$.tool.check` su `mcp__hindsight-mod__<nome>` dia `allow` con una regola `allow`, `deny` con una regola `deny` e
    `ask` senza regole; che con un hook che risponde Claude Code non apra un suo dialogo (tipi 2.1.325: «with no
    permission prompt»); che `$.ui.ask` rifiuti in `claude -p` e funzioni dentro un gestore di `tool.call`;
- **Registrazione di oggi sulla VPS** (`~/.claude.json`, scope user): `{"type":"stdio","command":"bash","args":
  ["${TRINITY_PLUGIN_DIR:-/percorso/di/Trinity}/hooks/hindsight/mcp/hindsight-mcp-shim.sh"]}`. Sul PC va letta con
  `claude mcp get hindsight` prima del passaggio.
- **Decisioni dell'utente del 2026-11-14:** punti di test (core con `bun test`, mod con `claude plugin test`); redazione
  di `retain`, `sync_retain` e `update_memory` con l'insieme stretto (ADR 0022); permessi chiesti dalla mod con le regole
  e il dialogo, 12 tool liberi e 4 con domanda (ADR 0023). Il resto segue lo shim, con i meccanismi della fondamenta.
- **Decisione dell'utente del 2026-12-01:** con il server 1.3.0 i tool sono 18. `search_pages` e `get_page` seguono le
  regole degli altri tool in sola lettura: 14 tool liberi e 4 con domanda (nota in coda all'ADR 0023).
