# Spec — Comandi della mod `hindsight-mod`: reflect, promote, dream, mental model e mission

Milestone: M6 — Release · Area: strumenti, comandi (3 di 4) · Stato: approvata (2026-11-15) · Issue: ICH-193, spec su Linear ICH-480 ·
ADR: 0001, 0002, 0003, 0004, 0005, 0006, 0009, 0011, 0013, 0014, 0022, 0023, 0024, 0025, 0026, 0040

Fonti: `docs/adr/0004` (perimetro), `0023` (permessi dei tool), `0024` (bank dei comandi), `0025` (daily note),
`0026` (difetti del legacy); `spec/fondamenta/spec.md` (§3–§5 config, §7 bank, §8 porta HTTP, §9 store, §10 log, §11 redazione);
`spec/tool-mcp/spec.md` (§2 permessi, modulo di hook dei tool); `spec/retain/spec.md` (client OpenAI del gate);
`spec/ui/spec.md` §3 (comandi senza prefisso); `doc/api/openapi-1.3.1.local.json` e i tipi 1.3.1; tipi di Claude Code
2.1.325 (`CommandSpec`, `CommandRunResult`, `$.prompt.submit`, `$.process.run`); legacy al tag `legacy-baseline` (Trinity
`2e58aaf`): `commands/promote.md`, `commands/reflect.md`, `commands/dream.md`, `hooks/hindsight/ops/hindsight-promote.py`,
`ops/hindsight-reflect.sh`, `ops/hindsight-mental-models.sh`, `ops/hindsight-set-mission.sh`,
`hooks/dream/dream_report_lint.py`, `hindsight.config.json`, `lib/hindsight_config.py`; prove sul server locale del
2026-11-15 (durata del reflect, mental model e mission per bank, campi dei documenti).

Questa spec contiene i fatti esatti che servono alla clean room (ADR 0003): chi sviluppa i comandi non legge il legacy e
lavora da qui e dalla fondamenta.

## Problema

Oggi gli strumenti manuali della memoria stanno in Trinity, tra command Markdown e script Python e Bash:

- `/trinity:reflect` chiede al modello il tool MCP `reflect`, con uno script come ripiego;
- `/trinity:promote` fa lanciare al modello `hindsight-promote.py` per il triage, lo spostamento e lo scarto dei
  documenti candidati al core. Il triage chiama OpenAI con `OPENAI_API_KEY` presa dalla shell;
- `/trinity:dream` è un prompt lungo: il modello confronta memorie file, bank e daily note di Obsidian e scrive un
  report da approvare. Le daily note stanno in un percorso del PC, scritto nel testo, e l'URL del server è fisso;
- mission e mental model non hanno un comando: si lanciano a mano due script Bash con Python dentro;
- i due script scelgono il bank in modi diversi: la mission va sempre al core, il seed dei mental model va sul bank
  della cartella. Dream e la diagnostica fanno `cd` nella radice di Trinity per colpire il core;
- un errore HTTP di promote esce come «server non raggiungibile»; `--move` può cancellare un documento dal core; la cache
  del triage non vede un documento riscritto; la lista dei bank e dei mental model legge una sola pagina;
- con l'ADR 0004 il Python di Hindsight sparisce da Trinity, e gli script con lui.

## Soluzione

La mod porta cinque comandi senza prefisso, come i comandi della UI:

| Comando | Chi lavora | Cosa fa |
|---|---|---|
| `/hindsight-reflect [domanda]` | la mod, poi il modello | la mod chiede il reflect al bank del progetto; il modello sintetizza la risposta |
| `/hindsight-promote` | il modello, con tool della mod | triage dei documenti dei progetti, revisione con l'utente, spostamento al core |
| `/hindsight-dream [apply]` | il modello e i subagenti, con tool della mod | audit della memoria e report da approvare; `apply` esegue le azioni spuntate |
| `/hindsight-mental-models [azione]` | la mod | `list`, `show`, `seed`, `seed-pages`, `refresh` sul bank del progetto |
| `/hindsight-mission` | la mod | manda le tre mission della config al bank del progetto |

La logica resta quella del legacy (ADR 0001). Cambiano i meccanismi:

- niente Python, niente `OPENAI_API_KEY` dalla shell e niente URL fissi: la mod chiama Hindsight e OpenAI con le porte
  della fondamenta e con la config di `/config`;
- al posto degli script il modello chiama sei tool della mod (`promote_candidates`, `promote_move`,
  `promote_curated_retain`, `promote_reject`, `dream_lint`, `refresh_core_mental_models`). La mod chiede il permesso
  come per i tool MCP (ADR 0023): `promote_move` cancella un documento, quindi chiede;
- mission e mental model lavorano sul bank del progetto corrente, con i testi della config effettiva (ADR 0024);
- la cartella delle daily note di dream è la chiave `dream_daily_dir` (ADR 0025);
- il reflect e il retain sincrono di promote durano più di 30 s, il tetto di `$.http.fetch`: la mod li chiama con
  `curl` tramite `$.process.run`, con un timeout di 120 s (§10).

Fino al passaggio i command di Trinity restano come sono. I comandi della mod hanno nomi diversi, quindi i due insiemi
possono stare insieme; il passaggio toglie i command da Trinity (§14).

## User story

1. Come utente, voglio chiedere una riflessione sulla memoria del progetto con `/hindsight-reflect`, così una scelta usa le decisioni e le lezioni già salvate.
2. Come utente, voglio scrivere la mia domanda dopo `/hindsight-reflect`, così il reflect risponde a quello che mi serve.
3. Come utente, voglio una domanda predefinita quando non ne scrivo una, così il comando funziona anche senza argomenti.
4. Come utente, voglio che il reflect usi il bank del progetto in cui lavoro, così la risposta parla del progetto giusto.
5. Come utente, voglio che Claude sintetizzi il reflect in insight, decisioni da rispettare, rischi e prossime azioni, come oggi.
6. Come utente, voglio che Claude tratti la risposta del reflect come memoria consultiva e controlli nel repo i fatti che cambiano, così un ricordo vecchio non vince sul codice.
7. Come utente, voglio un errore chiaro se il reflect non risponde, così capisco se il server è spento o lento.
8. Come utente, voglio che un reflect lento (oggi 31–39 s) arrivi in fondo, così non perdo la risposta per un timeout di 30 s.
9. Come utente, voglio rivedere con `/hindsight-promote` i documenti dei progetti che valgono anche altrove, così le mie preferenze e i vincoli d'ambiente arrivano al core.
10. Come utente, voglio un triage automatico che proponga i candidati, così non leggo a mano centinaia di documenti.
11. Come utente, voglio che il triage riusi i verdetti già calcolati, così ripeterlo costa poco.
12. Come utente, voglio che un documento riscritto dopo il triage venga valutato di nuovo, così un verdetto vecchio non nasconde un fatto nuovo.
13. Come utente, voglio vedere il testo intero di ogni candidato prima di decidere, così non approvo metà di un documento.
14. Come utente, voglio poter promuovere anche un documento che il triage ha scartato, così un errore del triage non mi blocca.
15. Come utente, voglio che nessun documento passi al core senza la mia approvazione, come oggi.
16. Come utente, voglio che lo spostamento salvi il documento sul core e lo tolga dal progetto, così un fatto vive in un solo bank.
17. Come utente, voglio che lo spostamento si fermi se il documento cambia durante il salvataggio, così non cancello un testo che non ho visto.
18. Come utente, voglio che la mod mi chieda il permesso prima di ogni spostamento, così una cancellazione non avviene senza di me (ADR 0023).
19. Come utente, voglio che da un documento misto Claude salvi sul core solo il fatto trasversale, riscritto, così la parte del progetto resta nel suo bank.
20. Come utente, voglio che il testo riscritto passi dalla redazione prima del core, così un segreto copiato da Claude non finisce in memoria.
21. Come utente, voglio che un documento scartato non ricompaia al triage successivo, come oggi.
22. Come utente, voglio che promote non tocchi i bank di Obsidian né il core come provenienza, così non sposto memorie da dove non devo.
23. Come utente, voglio che un errore HTTP di promote dica il codice e il motivo, e non «server non raggiungibile».
24. Come utente, voglio che promote usi la chiave OpenAI di `/config`, così non serve una variabile della shell.
25. Come utente, voglio lanciare `/hindsight-dream` per l'audit della memoria contro le daily note, come oggi.
26. Come utente, voglio un report con le azioni da spuntare, e che `/hindsight-dream apply` esegua solo quelle spuntate.
27. Come utente, voglio che dream usi i subagenti come oggi, così l'audit di molti bank non riempie il contesto della sessione.
28. Come utente, voglio che dream legga le daily note dalla cartella di `dream_daily_dir`, così funziona su PC e VPS (ADR 0025).
29. Come utente, voglio che dream senza daily note faccia l'audit lo stesso e lo dica nel report, così so cosa manca.
30. Come utente, voglio che dream usi l'indirizzo del server della config, così il comando non dipende da un URL scritto nel testo.
31. Come utente, voglio che il lint del report fermi un report malformato e un'azione che cambia una memoria senza verifica sul campo, come oggi.
32. Come utente, voglio che alla fine di `apply` la mod rinfreschi i mental model del core, così le pagine vedono le correzioni.
33. Come utente, voglio elencare, leggere e rinfrescare i mental model del bank in cui lavoro con `/hindsight-mental-models`.
34. Come utente, voglio creare i mental model e le knowledge page mancanti dalle definizioni del progetto, così un bank nuovo ha le sue pagine con un comando.
35. Come utente, voglio che il seed non cambi un mental model che esiste già, come oggi.
36. Come utente, voglio mandare le tre mission al bank del progetto con `/hindsight-mission`, così il server estrae e riassume i fatti come voglio (ADR 0024).
37. Come utente, voglio che mission e mental model del core restino quelli di Trinity, così una sessione nel repo di Trinity li gestisce come oggi.
38. Come utente, voglio che un file di progetto possa dare mission e definizioni al suo bank ma non scegliere il bank, così un repo di terzi non scrive nei bank degli altri.
39. Come utente, voglio che i comandi esistano anche con le funzioni della mod spente, così li uso prima del passaggio del retain.
40. Come utente, voglio che ogni comando e ogni tool scriva nel log di debug cosa ha fatto, con bank, esito e tempo, senza testi delle memorie (ADR 0009).
41. Come utente, voglio che i comandi funzionino sul PC tramite il tunnel, come oggi.
42. Come utente, voglio che i command di Trinity spariscano solo dopo il passaggio, così fino ad allora restano come sono (ADR 0004).
43. Come sviluppatore, voglio il triage, lo spostamento, il lint, il seed e la mission nel core, sopra le porte, così li provo con `bun test` e porte finte.
44. Come sviluppatore, voglio il prompt del triage, il formato del report e le regole del lint scritti nella spec, così non leggo il legacy.
45. Come sviluppatore, voglio usare la config, i bank, la porta HTTP, la redazione, i permessi e il log già definiti, così non duplico logica.
46. Come revisore, voglio che nessun test usi la rete, il server Hindsight, OpenAI, `curl` o un bank vero.

## Decisioni di implementazione

### 1. Moduli

- **Core, comandi:** una funzione per comando e una per tool. Ogni funzione riceve la config effettiva, il bank e le
  porte, e restituisce il testo per l'utente, il prompt per il modello (se c'è) e l'evento di log. Nessun import di
  `claude-code`.
- **Core, triage:** la chiamata a OpenAI per un documento, con il client OpenAI del gate (spec del retain, ADR 0014) e
  la chiave `openai_api_key`.
- **Core, lint del report:** funzione pura dal testo del report e dal modo (`audit`, `apply`) alla lista degli errori
  (§7.6).
- **Core, stato di promote:** lettura e scrittura delle chiavi di promote del §6.6 tramite la porta dello store della
  fondamenta.
- **Porta HTTP lunga** (§10): stessa forma della porta HTTP della fondamenta (§8), con un tetto di 120 s. L'adapter usa
  `curl` con `$.process.run`. Il core non sa che sotto c'è `curl`.
- **Modulo di hook:** registra i cinque comandi a ogni caricamento e i sei tool a `session.start`, risponde a
  `command.run` e a `tool.call`, chiama `$.prompt.submit`. È l'unico punto che conosce `$`.
- **Moduli usati, non duplicati:** config effettiva (fondamenta §3–§5), `retain_bank` e `core_bank` risolti (§7), porta
  HTTP (§8), store (§9), log (§10), `redact` (§11), permessi dei tool (spec dei tool MCP §2), client OpenAI del gate.

### 2. Comandi e registrazione

| Comando | `description` | `argumentHint` | Turno del modello |
|---|---|---|---|
| `hindsight-reflect` | `Riflessione sulla memoria Hindsight del progetto` | `[domanda]` | sì, dopo il reflect |
| `hindsight-promote` | `Promozione dei fatti dai progetti al core Hindsight` | — | sì |
| `hindsight-dream` | `Audit della memoria contro le daily note, con report da approvare` | `[apply]` | sì |
| `hindsight-mental-models` | `Mental model e knowledge page del bank Hindsight del progetto` | `[list\|show <id>\|seed\|seed-pages\|refresh [<id>\|--all\|--stale]]` | no |
| `hindsight-mission` | `Invia le mission della config al bank Hindsight del progetto` | — | no |

- **Registrazione:** `$.command.register` per ognuno, senza `immediate`: il comando aspetta la fine del turno in corso.
  I comandi esistono sempre, anche con i flag delle funzioni a `off` (come i comandi della UI).
- **Risposta:** il gestore di `command.run` risponde con `{ text }` senza chiamare `next(e)`. Claude Code mette
  `hindsight-mod: ` davanti, quindi i testi non cominciano con «Hindsight» (spec della UI §3). Testi per l'utente in
  italiano; prompt per il modello in inglese.
- **Turno del modello:** per reflect, promote e dream il gestore risponde con il testo e chiama
  `$.prompt.submit({ text: <prompt> })` senza aspettare. Claude Code avvia il turno quando la sessione è libera. Il
  prompt è in inglese e dice al modello di rispondere nella lingua dell'utente.
- **Argomenti:** `args` di `command.run`, senza spazi ai lati. Un argomento non valido risponde con l'uso del comando e
  nessun lavoro.
- **Bank:** ogni comando risolve il bank a ogni esecuzione, con la cartella attuale della sessione (fondamenta §7):
  `retain_bank` per reflect, mental model e mission; `core_bank` come destinazione di promote e del refresh di dream.

### 3. Config

Chiavi nuove nel catalogo della fondamenta (§5):

| Chiave | Default | Valori | File di progetto | Area |
|---|---|---|---|---|
| `reflect_budget` | `high` | `low`, `mid`, `high` | sì | comandi |
| `reflect_max_tokens` | `4096` | intero maggiore di 0 | sì | comandi |
| `promote_model` | `gpt-5.6-luna` | stringa non vuota | bloccata | comandi |
| `promote_exclude_banks` | `obsidian` | lista di stringhe | bloccata | comandi |
| `mental_model_max_tokens` | `1024` | intero maggiore di 0 | sì | comandi |
| `retain_mission` | vuota | stringa | sì | comandi |
| `reflect_mission` | vuota | stringa | sì | comandi |
| `observations_mission` | vuota | stringa | sì | comandi |
| `mental_models` | vuota | lista di oggetti (sotto) | solo nel file di progetto | comandi; già nel catalogo per la knowledge page (ADR 0040) |
| `knowledge_pages` | vuota | lista di oggetti (sotto) | solo nel file di progetto | comandi |
| `dream_daily_dir` | vuota | percorso | bloccata | comandi |

- **Default:** i valori effettivi del legacy di oggi. `reflect_budget` e `reflect_max_tokens` valgono `high` e `4096`
  come `hindsight.config.json` di Trinity e il command `reflect.md` (i default del codice Python, `mid` e `2000`, non
  valevano mai). `mental_model_max_tokens` vale `1024`, `promote_model` `gpt-5.6-luna`, `promote_exclude_banks`
  `["obsidian"]`.
- **Bloccate:** `promote_model` e `promote_exclude_banks` decidono un lavoro che legge tutti i bank con la chiave
  OpenAI dell'utente, quindi un repo non le cambia (nel legacy `promote_exclude_banks` stava nel blocco `bank`, già
  bloccato). `dream_daily_dir` è un percorso dell'utente.
- **`mental_models` e `knowledge_pages`:** `/config` non accetta oggetti (fondamenta §3), quindi queste due chiavi non
  hanno un campo in `/config` e vengono solo da `hindsight-mod.json`. Forma delle voci, come il legacy:
  - mental model: `{ "id": string, "name"?: string, "source_query": string, "tags"?: string[] }`;
  - knowledge page: `{ "name": string, "source_query": string, "tags"?: string[] }`.

  La chiave deve essere una lista; un valore di altro tipo si ignora con il motivo `invalid` (fondamenta §3). Una voce
  senza i campi obbligatori, o con un campo del tipo sbagliato, resta nella lista: il seed la segnala come definizione
  incompleta (§8).
- **Mission:** campi stringa in `/config` e chiavi del file di progetto. Il file di progetto vince su `/config`, come
  per ogni chiave non bloccata.
- **Nessun flag** per i comandi: sono azioni che l'utente lancia a mano, con nomi diversi da quelli di Trinity, e nessun
  lavoro parte da solo. Il passaggio è la rimozione dei command da Trinity (§14).

### 4. Bank e file di progetto (ADR 0024)

- `/hindsight-reflect`, `/hindsight-mental-models` e `/hindsight-mission` usano `retain_bank` risolto con la cartella
  attuale della sessione (fondamenta §7): il core nel repo di Trinity e fuori da git, il bank del progetto altrove. Se
  `$.session.repo()` rifiuta, il bank è il core (fondamenta §7, punto 2).
- I testi vengono dalla config effettiva della stessa cartella. Le definizioni del core stanno in `hindsight-mod.json`
  alla radice di Trinity (§14).
- Ogni risposta dei comandi nomina il bank, così l'utente vede dove ha scritto.
- `/hindsight-promote` legge tutti i bank di progetto e scrive sul core: la cartella non conta.

### 5. `/hindsight-reflect`

1. **Domanda:** `args`; vuoto → la domanda predefinita
   `Quali pattern, decisioni architetturali, rischi, vincoli o lezioni precedenti sono rilevanti per il lavoro corrente?`
   (quella del command di oggi; il default inglese dello script di ripiego non entra).
2. **Bank:** `retain_bank` risolto (§4).
3. **Richiesta:** POST `{api_base}/banks/{bank}/reflect`, con la porta HTTP lunga (§10), timeout 120 s, corpo
   `{"query": <domanda>, "budget": reflect_budget, "max_tokens": reflect_max_tokens, "tags": recall_tags,
   "tags_match": recall_tags_match}`. Niente `context`: è deprecato nel contratto 1.2.1, e il percorso principale di
   oggi (il tool MCP) non lo manda.
4. **Errore** (`network`, `timeout`, `http`, `json`, oppure `text` assente o vuoto): risposta
   `reflect sul bank <bank> non riuscito: <motivo>.` e nessun turno. Motivi: `server non raggiungibile a <origine>`,
   `nessuna risposta in 120 s`, `HTTP <status>: <primi 300 caratteri del corpo>`, `risposta non valida`.
5. **Successo:** risposta `reflect sul bank <bank> completato.`, poi `$.prompt.submit` con il prompt inglese che porta:
   - il comando lanciato, il bank e la domanda;
   - il campo `text` della risposta, tra due delimitatori;
   - le istruzioni del command di oggi: trattare il risultato come memoria consultiva, non come fonte di verità;
     controllare sempre nel repo i fatti che cambiano; sintetizzare insight rilevanti, decisioni precedenti da
     rispettare, rischi e prossime azioni consigliate;
   - la regola di sicurezza: non salvare né mostrare chiavi API, password, token, segreti e dati personali sensibili
     non richiesti; la memoria non sostituisce repository, test, documentazione, configurazioni e file correnti.
6. **Durata:** il gestore aspetta la risposta del reflect prima di rispondere al comando. Il 2026-11-15 sei reflect con
   questi parametri sono durati da 31,3 a 39,4 s (bank `hindsight-mod` e `trinity-project`).

### 6. `/hindsight-promote`

#### 6.1 Comando

Senza argomenti. Risponde `revisione della promozione avviata.` e chiama `$.prompt.submit` con il prompt inglese del
flusso (§6.7). Con `openai_api_key` vuota il comando parte lo stesso: il tool dei candidati lo dice solo se serve un
triage.

#### 6.2 Tool `promote_candidates`

Argomenti: `{ "refresh"?: boolean, "include_keep"?: boolean }`.

0. **Guardia:** in un turno con `agentId` (subagente) o in una sessione senza superfici (`claude -p`) i quattro tool di
   promote rispondono con l'errore `Promote tools run only in the interactive main session.` prima del permesso e senza
   richieste né scritture, come la regola dello store della fondamenta (§9) e dell'ADR 0006.
1. **Freschezza:** se lo stato ha una lista dei candidati con `generated_at` di meno di 7 giorni e `refresh` non è
   vero, la lista si riusa, senza le voci che nel frattempo hanno una decisione in `reviewed`. Altrimenti parte il triage
   (punto 2). Il legacy lasciava il controllo dei 7 giorni al modello; qui lo fa la mod.
2. **Triage:**
   - bank di progetto: `GET {api_base}/banks` con `limit=100` e `offset` crescente finché una pagina porta meno di 100
     bank. Escono `core_bank` e ogni bank il cui nome contiene, senza distinguere maiuscole e minuscole, una voce di
     `promote_exclude_banks`. Un bank della lista con nome `.` o `..` non dà richieste: il client della fondamenta (§8,
     ICH-555) restituisce `kind: 'invalid'` senza `fetch`, come un errore della richiesta di quel bank;
   - documenti: per ogni bank `GET {bank}/documents?limit=100&offset=N` finché una pagina porta meno di 100 documenti.
     Escono i documenti con la chiave `<bank>/<id>` in `reviewed`;
   - verdetto: un documento con un verdetto in cache e lo stesso `content_hash` della lista tiene il verdetto. Gli altri
     passano da `GET {bank}/documents/{id}` (`original_text`) e dalla chiamata a OpenAI (§6.3). Un testo vuoto si salta
     senza cache. Un errore su un documento conta in `errors` e non ferma gli altri;
   - lo stato si salva dopo ogni verdetto nuovo, così un'interruzione non perde i verdetti già pagati.
   - **id nei percorsi:** l'id del documento è un segmento del percorso codificato con la stessa regola del nome del bank
     (fondamenta §7), in ogni GET e DELETE di promote, come il legacy (`quote(doc_id, safe="")`): un id con `#`, `?`, `%`,
     spazi o Unicode indirizza lo stesso documento.
3. **`include_keep`:** con `include_keep` vero la mod legge sempre le liste dei documenti (bank e documenti come nel
   punto 2), anche con i candidati freschi. `include_keep` non aggiunge chiamate a OpenAI: con i candidati freschi la
   mod legge solo le liste; senza candidati freschi, o con `refresh`, il triage dei punti 1–2 gira come sempre (con
   `openai_api_key` vuota, errore del punto 6) e `keep` viene dallo stesso giro. `keep` sono i documenti senza decisione in `reviewed` e
   fuori dai candidati, con il `reason` della cache se c'è, altrimenti `null` (documento mai valutato). È il `--scan` di
   oggi, che il command usa per promuovere un documento scartato dal triage.
4. **Testo intero:** per ogni candidato (e per ogni documento `keep` con `include_keep`) la mod legge
   `original_text` con `GET {bank}/documents/{id}`, se non l'ha già letto nello stesso giro.
5. **Risposta al modello:** JSON in testo con `generated_at`, `scanned`, `errors`, `count`, `candidates` (voci
   `{ bank, doc_id, tags, created_at, reason, text }`), `keep` (solo con `include_keep`, stesse voci) e `status`
   (`{ reviewed, promoted, rejected }`).
6. **Errori del tool:** server non raggiungibile o HTTP sulla lista dei bank → errore con il motivo. Triage necessario e
   `openai_api_key` vuota → errore `openai_api_key is not set in /config: the triage cannot run.`.

#### 6.3 Chiamata del triage

Con il client OpenAI del gate: POST `https://api.openai.com/v1/chat/completions`, `Authorization: Bearer
<openai_api_key>`, timeout 20 s (costante, come oggi), senza `temperature` (i modelli `gpt-5.x` danno HTTP 400 con
`temperature`). Corpo:

- `model`: `promote_model`;
- `messages`: `system` con il prompt sotto, `user` con i primi 4000 caratteri di `original_text`;
- `response_format`: `{"type": "json_schema", "json_schema": {"name": "triage", "strict": true, "schema": {"type":
  "object", "additionalProperties": false, "properties": {"verdict": {"type": "string", "enum": ["promote", "keep"]},
  "reason": {"type": "string"}}, "required": ["verdict", "reason"]}}}`.

La risposta è il JSON in `choices[0].message.content`; un JSON non valido, o un `verdict` fuori dall'enum, è un errore del
documento. In cache vanno `verdict`, `reason` e `content_hash`. Il legacy teneva anche i primi 500 caratteri
(`preview`) per la lista dei candidati; la mod rilegge il testo intero (§6.2), quindi l'anteprima non serve.

Prompt di sistema, uguale al legacy:

```text
You triage facts extracted from per-project memory banks of a coding agent.
Decide if a fact should be PROMOTED to the shared CORE bank (cross-project) or KEPT in its project bank.

The key question: would this fact remain useful on a COMPLETELY DIFFERENT project?

PROMOTE examples: user preferences (tools, languages, communication style), environment
constraints (OS, shell, proxy, path conventions), reusable procedures/workarounds for the
machine or the toolchain, lessons about tools used across projects.
KEEP examples: project-specific architecture/config/decisions, file paths or components that
exist only in that project, task state, anything meaningless outside the project.

A fact about a machine, OS, shell, proxy or toolchain is CROSS-PROJECT: it holds for every
project on that machine. Proper names (a corporate network, a distro, a package manager) do
not make it project-specific — judge what the fact is ABOUT, not what it mentions.

Reply in JSON: {"verdict": "promote"|"keep", "reason": "<one short sentence in Italian>"}.
When uncertain, prefer "promote": every candidate goes through human review, so a wrong
promote costs seconds to reject, while a wrong keep is silent — the fact never shows up in
any list and is never reconsidered.
```

#### 6.4 Tool `promote_move`

Argomenti: `{ "bank": string, "doc_id": string }`.

1. **Controlli:** `bank` uguale a `core_bank`, o con il nome escluso da `promote_exclude_banks` → errore senza
   richieste (il legacy non controllava: un move dal core cancellava l'originale dal core). `bank` o `doc_id` uguale a
   `.` o `..` → nessuna richiesta: il client della fondamenta (§8, ICH-555) restituisce `kind: 'invalid'` senza `fetch`,
   e il tool risponde con l'errore «nome non valido».
2. `GET {bank}/documents/{doc_id}`: `original_text`, `content_hash`, `retain_params`, `tags`. Testo vuoto → errore.
3. **Item:**
   - `content`: il testo intero;
   - `context`: `retain_params.context`, se c'è;
   - `timestamp`: `retain_params.event_date`, se c'è;
   - `metadata`: `retain_params.metadata` (se c'è) più `promoted_from: <bank>`;
   - `tags`: i tag del documento senza quelli che cominciano con `repo:` o `branch:`;
   - `observation_scopes`: `[<tags>]`;
   - `document_id`: `promoted:<bank>:<doc_id>`.

   Il 2026-11-15 i documenti del bank `hindsight-mod` hanno in `retain_params` solo `context`.
4. **Retain sincrono sul core:** POST `{api_base}/banks/{core_bank}/memories` con `{"items": [item], "async": false}`,
   con la porta HTTP lunga e 120 s. Sincrono di proposito: con `async` un fallimento del worker dopo il delete perderebbe
   il fatto. `success` diverso da `true` → errore.
5. **Seconda lettura:** `GET {bank}/documents/{doc_id}`. Se `content_hash` è cambiato (un retain della sessione di
   origine ha fatto upsert sullo stesso `document_id`), la mod non cancella e risponde con l'errore
   `Move cancelled: the document changed during the retain. The core already holds the old text as promoted:<bank>:<doc_id>; run promote_move again to replace it.`
6. **Delete:** `DELETE {bank}/documents/{doc_id}`. Uno stato diverso da 2xx → errore che dice che il core ha già il
   documento e che l'originale resta nel progetto.
7. **Stato:** `reviewed["<bank>/<doc_id>"] = { decision: "promoted", ts }`. Risposta: `items_count` del retain e
   `memory_units_deleted` del delete.

#### 6.5 Tool `promote_curated_retain` e `promote_reject`

- **`promote_curated_retain`**, argomenti `{ "bank": string, "doc_id": string, "content": string, "context": string }`,
  per i documenti misti:
  1. `redact` (insieme stretto, fondamenta §11) su `content` e `context`, come per il retain dei tool MCP (ADR 0022);
  2. POST sincrono sul core, porta lunga e 120 s, con l'item `{ content, context, tags: ["claude-code"],
     observation_scopes: [["claude-code"]], metadata: { promoted_from: <bank> }, document_id:
     "promoted:<bank>:<doc_id>#curato" }`. Il suffisso `#curato` distingue l'id da quello di un move dello stesso
     documento; l'id fisso fa upsert su una ripetizione;
  3. con `success: true` il documento d'origine diventa `rejected` nello stato, come il passo «poi tratta il documento
     come respinto» di oggi: il sorgente resta nel progetto;
  4. con almeno una sostituzione, la risposta finisce con la riga
     `Note: hindsight-mod replaced <n> secret(s) with [REDACTED] before saving.`
- **`promote_reject`**, argomenti `{ "bank": string, "doc_id": string }`: `reviewed["<bank>/<doc_id>"] = { decision:
  "rejected", ts }`, nessuna richiesta di rete.

#### 6.6 Stato di promote

- **Una chiave per documento**, come l'ADR 0011 chiede (mai una lista condivisa riscritta da più sessioni), fuori dal
  prefisso di sessione (fondamenta §9): le chiavi non si cancellano a `session.end`.
  - `promote:reviewed:<bank>/<doc_id>` = `{ decision: "promoted" | "rejected", ts }`;
  - `promote:triage:<bank>/<doc_id>` = `{ verdict, reason, content_hash }`;
  - `promote:candidates` = `{ generated_at, scanned, errors, count, candidates: [{ bank, doc_id, tags, created_at,
    reason }] }`, senza il testo intero (il tool lo rilegge, §6.2 punto 4).
- `reviewed` e `triage` si leggono con `$.store.keys()` e il prefisso. Due sessioni che decidono documenti diversi
  scrivono chiavi diverse, quindi nessuna decisione si perde (spike ICH-191: chiavi distinte di più sessioni non si
  perdono). Due triage insieme riscrivono `promote:candidates`: vince l'ultimo, che è una lista completa; i verdetti
  restano nelle loro chiavi.
- Dimensione: il 2026-11-15 i bank hanno 865 documenti in tutto; una voce di `triage` pesa circa 200 byte, molto sotto i
  4 MiB dello store.
- Nessun import dello stato del legacy: sulla VPS `logs/promote-state.json` non esiste; sul PC lo controlla il
  passaggio (§14).

#### 6.7 Prompt del flusso

Il prompt inglese di `/hindsight-promote` porta le regole del command di oggi, con i tool al posto dello script:

1. chiamare `promote_candidates`; con `refresh: true` solo se l'utente lo chiede;
2. mostrare all'utente una tabella con bank, `doc_id`, `reason` e il testo intero di ogni candidato; chiedere quali
   promuovere. Per un documento scartato dal triage usare `include_keep: true`;
3. per ogni documento approvato e interamente trasversale: `promote_move`. È uno spostamento, non una copia: un fatto
   vive in un solo bank;
4. per un documento misto (fatti trasversali e fatti del progetto, normale: un documento porta 3–6 fatti):
   `promote_curated_retain` con il solo fatto trasversale riscritto e un `context` di una riga che descrive il dominio,
   mai una categoria secca né il nome del bank. Mai il tool `retain` dei tool MCP, che scrive sul bank della cartella;
5. `promote_reject` per i documenti respinti, così non ricompaiono;
6. alla fine, un riepilogo con promossi e respinti.

Regole: promuovere solo fatti trasversali, utili anche su un progetto completamente diverso (preferenze dell'utente,
vincoli d'ambiente, procedure di toolchain); i fatti del progetto restano nel suo bank, ed è l'isolamento voluto; mai
promuovere senza l'approvazione esplicita dell'utente, nemmeno con un triage molto confidente; non salvare né mostrare
segreti, chiavi API, token o password.

### 7. `/hindsight-dream`

#### 7.1 Comando

- **Modo:** `args` vuoto → AUDIT; `apply` → APPLY; altro → risposta `uso: /hindsight-dream per l'audit,
  /hindsight-dream apply per eseguire le azioni spuntate.` e nessun turno.
- **Cartella:** `<cartella dei log della mod>/dream/` (fondamenta §10, `debug_log_dir`), con i report
  `report-AAAA-MM-GG.md` e lo stato `state.json` (`{ last_audit, last_report }`). Il modello legge e scrive questi file
  con i suoi tool, come oggi.
- **APPLY senza report:** se `state.json` manca, non ha `last_report` o il file del report non esiste, la mod risponde
  `nessun report: lancia prima /hindsight-dream.` e nessun turno.
- **Daily note (ADR 0025):** se `dream_daily_dir` non è vuota e `$.fs.stat` dice che la cartella esiste, il prompt usa
  le daily note; altrimenti il prompt usa la variante senza daily note (§7.3).
- **Risposta:** `audit della memoria avviato.` o `apply del report <nome del file> avviato.`, poi `$.prompt.submit` con il
  prompt inglese del modo. Il prompt riceve i valori della config: cartella di dream, `api_base`, `dream_daily_dir`,
  data di oggi.

#### 7.2 Prompt: regole comuni

Il prompt porta tutte le regole del command di oggi, tradotte in inglese, con queste sostituzioni: `/trinity:dream` →
`/hindsight-dream`; l'URL fisso → `api_base` della config; lo script del lint → il tool `dream_lint`; lo script dei
mental model → il tool `refresh_core_mental_models`; «Fable» → «il modello della sessione». Le regole:

- **Scopo:** audit delle memorie persistenti (memoria file di Claude Code e Hindsight) con le daily note di Obsidian come
  fonte di verità: memorie obsolete, da aggiornare, fatti importanti mai salvati, violazioni della policy di `MEMORY.md`.
  Nessuna azione parte senza la casella spuntata dall'utente nel report: la casella è la conferma.
- **Gerarchia delle fonti:** stato reale > daily note > trascrizioni delle sessioni > memorie. Le daily dicono cosa
  controllare; ogni fatto controllabile si conferma sullo stato reale (config, file, comandi).
- **Perimetro:** tutti i progetti, cioè ogni `~/.claude/projects/*/memory/` e ogni bank del server, tranne i bank con
  `obsidian` nel nome (sola lettura, li sincronizza il plugin di Obsidian: mai auditati, mai modificati, mai destinazione).
- **Hindsight sempre via REST** con `curl` verso `api_base`, nome del bank sempre percent-encoded, header
  `Content-Type: application/json`; mai i tool MCP, che parlano solo con il bank della cartella.
- **Percorsi:** memoria file `~/.claude/projects/*/memory/`; trascrizioni `~/.claude/projects/<project>/*.jsonl`, sola
  lettura, solo ricerche Grep mirate, mai lette per intero; daily note in sola lettura, mai modificate; report e stato
  nella cartella di dream.
- **Multi-agente:** il modello della sessione orchestra e non delega la supervisione. `trinity:bulk-worker` per il lavoro
  meccanico con una regola esatta (paginazione e dump dei bank via REST, inventario della memoria file, controlli sul
  campo con un comando già indicato, Grep nelle trascrizioni); `trinity:deep-reasoner` per il giudizio (fatti dalle
  daily, confronto semantico, proposte con Fonte e Verifica). Senza `model` esplicito. Se i tipi di agente non ci sono,
  il modello fa il lavoro da solo. In AUDIT, in parallelo: un bulk-worker per bank e uno per la memoria file, un
  deep-reasoner per blocco di al massimo 7 daily, poi un deep-reasoner per bank con i fatti delle daily e il dump del
  bank. Ogni agente restituisce dati grezzi, non il report. In APPLY si possono delegare gruppi omogenei di azioni; gli
  esiti nel report e lo stato restano all'orchestratore.
- **Controllo finale, mai delegato:** prima del report o del riepilogo di apply il modello campiona le azioni,
  ricontrolla Fonte e Verifica, ID e contatori, e il rispetto delle regole; corregge o scarta ciò che non passa.
- **Regole:** daily note mai modificate; apply tocca solo cartelle della memoria file, report, stato e bank; mai codice,
  config o test dei progetti; mai eseguire un'azione non spuntata e mai spuntare al posto dell'utente (eccezione:
  `mm-refresh`); `.bak` prima di ogni sovrascrittura o cancellazione di un file; nessun segreto nel report.

#### 7.3 Prompt: AUDIT

1. **Finestra:** da `last_audit` di `state.json` ad adesso; senza file, gli ultimi 14 giorni.
2. **Daily note:** con `dream_daily_dir`, le daily della finestra in `<dream_daily_dir>/YYYY-MM/YYYY-MM-DD.md`, filtrate
   per data nel nome (ripiego: `ls` con il percorso tra virgolette se l'emoji del percorso dà problemi). Di ogni daily
   solo le sezioni `## 🤖 Riassunto sessione Agente AI` (soprattutto `#### Dettagli tecnici` e `#### Risultato
   ottenuto`), `## 📚 Cose apprese oggi` e `## 🎯 Obiettivi`. **Senza daily note:** il passo si salta, la riga
   dell'intestazione dice `- Daily analizzate: 0 — nessuna cartella delle daily note (dream_daily_dir)`, e le fonti per
   il confronto sono stato reale e trascrizioni.
3. **Trascrizioni:** i `.jsonl` modificati nella finestra, solo con Grep mirato, quando una daily è ambigua o manca
   contesto, o per coprire lavoro non scritto nelle daily.
4. **Memoria file:** ogni `~/.claude/projects/*/memory/MEMORY.md` con la policy nel commento HTML in testa, dove c'è
   («il file-based tiene SOLO lo stretto necessario, il resto in Hindsight»), e tutti i file tematici. Coerenza
   dell'indice: voci verso file che non esistono, file senza voce, ganci contraddetti dal contenuto, indice oltre le 200
   righe → azioni in «Violazioni policy».
5. **Hindsight:** `GET /banks`, poi per ogni bank `GET /banks/<bank>/memories/list` e `GET /banks/<bank>/documents`
   fino all'ultima pagina. Server che non risponde → audit parziale solo della memoria file, con
   `Server Hindsight: NON RAGGIUNGIBILE — audit parziale` nell'intestazione.
6. **Confronto semantico** (le daily vincono sulle memorie):
   - memoria contraddetta → «Obsolete» o «Da aggiornare». Per un fatto da ritirare si controlla il documento con
     `GET /banks/<bank>/memories/list?document_id=<id>&state=valid`: se tutti i fatti `world` ed `experience` sono
     superati → `hs-delete-doc`, altrimenti `hs-invalidate` del singolo fatto;
   - fatto importante assente → «Nuove da salvare», dopo un recall mirato `POST /banks/<bank>/memories/recall` che
     escluda un falso «mancante». Priorità: correzioni esplicite dell'utente, decisioni architetturali e di
     implementazione, cambi a strumenti, comandi e workflow, pattern di debug ricorrenti con soluzione controllata,
     preferenze stabili. Mai: stato temporaneo di debug, conclusioni speculative, errori occasionali, fatti deducibili dal
     codice;
   - prima di `file-create` o di un retain nuovo si cerca il file o il documento esistente da aggiornare: creare è
     l'ultima scelta;
   - memoria file che viola la policy («serve a OGNI sessione?», se no va in Hindsight) → «Violazioni policy»;
   - doppioni e sovrapposizioni → proposta di unione nella sezione più adatta.
7. **Verifica sul campo:** per ogni fatto controllabile (config, percorsi, versioni, tool, impostazioni) si conferma lo
   stato attuale prima di proporre l'azione, con file letti e comandi in sola lettura. Verifica che conferma la daily →
   azione; verifica che la contraddice → vince lo stato reale e il report lo segnala; fatto non controllabile (eventi,
   decisioni, preferenze) → sola daily, segnalato.
8. **Report** nel formato del §7.5; se il file del giorno esiste, prima una copia `.bak`.
9. **Lint obbligatorio** prima di toccare lo stato: `dream_lint` con `mode: "audit"`; con `FAIL` si corregge il report e
   si ripete finché esce `PASS`. Il lint è il controllo finale reso eseguibile e non lo sostituisce.
10. **Stato:** solo `last_report` in `state.json`; `last_audit` avanza solo con un apply completo, così un report mai
    applicato non fa perdere la finestra.
11. **Chiusura:** riassunto in prosa (contatori per sezione, azioni più rilevanti) e invito a spuntare le caselle e
    lanciare `/hindsight-dream apply`.

#### 7.4 Prompt: APPLY

1. `last_report` da `state.json` (la mod ha già controllato che esista).
2. `dream_lint` con `mode: "apply"`; con `FAIL` il modello si ferma e mostra gli errori. Azioni da eseguire: le righe
   `- [x] **A<n>**` senza `→ FATTO`. Le `- [ ]` sono respinte e si saltano; le `→ ERRORE` spuntate si ripetono.
3. Le azioni una alla volta, con la tassonomia del §7.5. Dopo ognuna, in coda alla riga dell'ID: `→ FATTO <ISO>` oppure
   `→ ERRORE: <motivo breve>`. Il report è l'unico registro degli esiti.
4. Se almeno un'azione `hs-*` è riuscita e `mm-refresh` è spuntata: `refresh_core_mental_models`, una volta, a fine giro.
5. **Stato:** `last_audit` = `window_end` dell'intestazione del report (non «adesso»). Avanza anche con zero azioni
   spuntate; non avanza se resta un `→ ERRORE`.
6. **Riepilogo:** eseguite, respinte, errori, con l'invito a rilanciare apply per i soli errori.

#### 7.5 Formato del report e tassonomia

Il report resta in italiano, perché lo legge l'utente e il lint ne legge le righe. Forma, dal command di oggi (estratto):

```markdown
# Dream report — YYYY-MM-DD

- Generato: <ISO>
- Finestra: <window_start ISO> → <window_end ISO>
- Daily analizzate: <n> — <elenco date>
- Memoria file-based: <n> progetti, <n> file · Hindsight: <n> bank, <n> documenti, <n> fatti · Server Hindsight: OK
- Azioni proposte: <n> (obsolete: n, aggiornamenti: n, nuove: n, policy: n, mental model: n)

Flagga `[x]` le azioni che approvi, poi lancia `/hindsight-dream apply`.
Le azioni non flaggate saranno considerate respinte.

## Obsolete

- [ ] **A1** · hs-invalidate · bank `<bank>` · fatto `<memory_id>`
  - Cosa fa: <una frase semplice>
  - Attuale: "<claim della memoria>"
  - Motivo: daily YYYY-MM-DD §"<sezione>" — "<citazione breve>"
  - Verifica: <file o comando controllato e cosa risulta>

## Da aggiornare
## Nuove da salvare
## Violazioni policy MEMORY.md
## Mental model

- [x] **A5** · mm-refresh · rigenera i mental model
  - Pre-flaggata: necessaria se approvi qualunque azione hs-*.
```

Il report porta anche la legenda dei tipi, in una frase per tipo. Regole del formato:

- ID `A1..An` sequenziali, mai rinumerati; una sola casella per azione, sulla riga dell'ID;
- ogni azione si capisce da sola: `Cosa fa` spiega in una frase di cosa parla la memoria, cosa cambia e perché, senza
  sigle non spiegate;
- update e create portano sempre il testo esatto proposto (`Proposta`);
- ogni azione cita la `Fonte` (daily e sezione; per un fatto solo dalle trascrizioni il `.jsonl` e la parola cercata) o
  il `Motivo`;
- le azioni `hs-*` nominano il bank (`bank \`<bank>\``), le azioni `file-*` il percorso completo (`~/...`);
- `Verifica:` dice come il fatto è stato confermato sullo stato reale, oppure
  `solo daily (fatto non verificabile sul campo)`;
- date relative («ieri») convertite in date assolute;
- solo `mm-refresh` nasce spuntata; zero azioni → sola intestazione più `Memoria allineata, nessuna azione proposta.`

Tassonomia (esecuzione e post-condizione; `→ FATTO` solo con la post-condizione riletta):

| Tipo | Esecuzione | Post-condizione |
|---|---|---|
| `file-update` | copia `.bak`, cambio del corpo, `metadata.modified` (ISO), riga dell'indice se cambia il senso | testo proposto nel file, `modified` nuovo, `.bak` presente |
| `file-delete` | copia `.bak`, rimozione del file e della riga dell'indice | file assente, `.bak` presente, nome assente da `MEMORY.md` |
| `file-create` | file con frontmatter (`name` kebab, `description`, `metadata.type`, `modified`) e riga dell'indice; raro | file e riga presenti |
| `hs-invalidate` | solo fatti `world`/`experience`: PATCH `/banks/<bank>/memories/<id>` con `{"state":"invalidated","reason":"dream YYYY-MM-DD"}` | GET del fatto → `state` `invalidated` |
| `hs-delete-doc` | solo se nessun fatto `world`/`experience` resta valido: DELETE `/banks/<bank>/documents/<id>` | GET del documento → 404 |
| `hs-update` | solo `world`/`experience`: PATCH con `{"text":"<testo>"}` | GET del fatto → `text` uguale |
| `hs-correct-doc` | DELETE del documento, poi `hs-retain` del testo corretto | vecchio → 404; `dream:<YYYY-MM-DD>:<An>` → 200 con `memory_unit_count` ≥ 1 |
| `hs-retain` | POST `/banks/<bank>/memories` con `{"items":[{"content","context","tags","document_id":"dream:<YYYY-MM-DD>:<An>"}],"async":false}`, `curl -m 120`; tag solo `claude-code` e `repo:<nome già nel bank>` | `success: true` e documento → 200 con `memory_unit_count` ≥ 1 |
| `policy-migrate` | prima `hs-retain` riuscito, poi `file-delete` | le due post-condizioni |
| `mm-refresh` | `refresh_core_mental_models`, una volta a fine apply | il tool risponde senza errori |

Le observation sono derivate: mai PATCH diretto su un'observation; si correggono i fatti sorgente o il documento, e il
consolidamento le rigenera.

#### 7.6 Tool `dream_lint`

Argomenti: `{ "path": string, "mode": "audit" | "apply" }`. Il percorso deve stare nella cartella di dream, altrimenti
errore senza lettura. La mod legge il file con `$.fs.read` e risponde con le righe `ERROR <messaggio>`, poi
`PASS (<n> errori, modo <mode>)` o `FAIL (<n> errori, modo <mode>)`. `FAIL` è una risposta di successo del tool, non un
errore: il modello la legge e corregge.

Lettura del report (come il lint di oggi):

- azione: riga `^- \[( |x)\] \*\*A(\d+)\*\* · ([a-z-]+) · (.*)$` (spunta, id, tipo, resto); `→ FATTO` nella riga = fatta;
- intestazione: `^- Azioni proposte: (\d+) \(obsolete: (\d+), aggiornamenti: (\d+), nuove: (\d+), policy: (\d+), mental model: (\d+)\)`;
- sezioni: una riga che comincia con `## ` cambia sezione; la riga senza spazi ai due lati si confronta con i nomi
  (quindi `## Obsolete   ` vale come `## Obsolete`): `## Obsolete` → obsolete, `## Da aggiornare` →
  aggiornamenti, `## Nuove da salvare` → nuove, `## Violazioni policy MEMORY.md` → policy, `## Mental model` →
  mental model; ogni altra riga `## ` porta fuori da ogni sezione nota;
- campi di un'azione, dopo la sua riga e dentro una sezione: `^\s+- ([A-Za-z ]+?)(?: \([^)]*\))?:\s*(.*)$` (nome senza
  spazi ai lati, valore);
- «allineata» = il testo contiene `Memoria allineata, nessuna azione proposta`.

Tipi: `hs-invalidate`, `hs-delete-doc`, `hs-update`, `hs-correct-doc`, `hs-retain`, `file-update`, `file-delete`,
`file-create`, `policy-migrate`, `mm-refresh`. Con `Verifica` obbligatoria: tutti tranne `policy-migrate` e
`mm-refresh`. Con `Proposta` obbligatoria: `hs-update`, `hs-correct-doc`, `hs-retain`, `file-update`, `file-create`,
`policy-migrate`. Che cambiano una memoria esistente: `hs-invalidate`, `hs-delete-doc`, `hs-update`, `hs-correct-doc`,
`file-update`, `file-delete`.

Controlli, in quest'ordine, con i messaggi di oggi:

1. nessuna azione: con «allineata» → nessun errore; senza → `nessuna azione trovata e manca la frase 'Memoria allineata'`
   e stop;
2. intestazione assente → `intestazione 'Azioni proposte: ...' assente o malformata`;
3. id diversi da `1..n` in ordine → `ID non sequenziali o duplicati: [<id>, ...]`;
4. con l'intestazione: totale diverso dal numero di azioni → `totale dichiarato <n>, azioni trovate <m>`; per ogni
   sezione → `contatore '<sezione>' dichiarato <n>, azioni in sezione <m>`;
5. per ogni azione (`A<n>` = id):
   - tipo sconosciuto → `A<n>: tipo sconosciuto '<tipo>'`, e niente altri controlli per l'azione;
   - fuori da ogni sezione → `A<n>: fuori da ogni sezione nota`;
   - in audit, spuntata e non `mm-refresh` → `A<n>: pre-flaggata in audit (solo mm-refresh può esserlo)`;
   - `mm-refresh`: niente altri controlli;
   - senza `Cosa fa` → `A<n>: manca 'Cosa fa:'`; senza `Fonte` né `Motivo` → `A<n>: manca 'Fonte:' o 'Motivo:'`;
   - `Verifica` obbligatoria e assente → `A<n>: manca 'Verifica:'`; `Proposta` obbligatoria e assente →
     `A<n>: manca 'Proposta:'`;
   - `hs-*` senza ``bank ` `` nel resto della riga → `A<n>: azione Hindsight senza bank di destinazione`;
   - `file-*` senza un percorso tra backtick che comincia con `~/`, `<lettera>:/` o `/` →
     `A<n>: azione file senza path completo`;
   - in apply, spuntata, non fatta, di un tipo che cambia una memoria, con `Verifica` che comincia con la parola
     `solo` (senza distinguere maiuscole) → `A<n>: <tipo> flaggata senza verifica sul campo (Verifica: <primi 60
     caratteri>)`.

#### 7.7 Tool `refresh_core_mental_models`

Senza argomenti. Sul `core_bank`: `GET /mental-models` con `limit=100` e `offset` crescente finché una pagina porta meno
di 100 voci, poi `POST /mental-models/{id}/refresh` con corpo `{}` per ogni voce, id percent-encoded. Risposta: una riga
`<id>: operation <operation_id>` per voce, oppure `<id>: error <motivo>`; con almeno un errore la risposta è un errore
del tool. Non aspetta la fine delle operazioni, come oggi. La lista comprende anche le knowledge page (`is_page`), come il
`refresh --all` di oggi sul server 1.2.1.

### 8. `/hindsight-mental-models`

Bank: `retain_bank` (§4). Ogni risposta comincia con `bank <bank>:`. Timeout di ogni richiesta: 30 s, con la porta HTTP
della fondamenta. Id percent-encoded nel percorso. Errori: `server non raggiungibile a <origine>`, `HTTP <status>: <primi
300 caratteri>`, `risposta non valida`.

| Azione | Richieste | Risposta |
|---|---|---|
| `list` (anche senza argomenti) | `GET /mental-models` fino all'ultima pagina | una riga per voce: `- <id>: <name>` più ` [STALE]` con `is_stale`, ` [pagina]` con `is_page`, ` (refresh: <last_refreshed_at o mai>)` |
| `show <id>` | `GET /mental-models/{id}?detail=content` | `name`, `id`, `source_query`, `is_stale`, `last_refreshed_at`, poi `content`; 404 → `mental model <id> non trovato.` |
| `seed` | `list`, poi per ogni definizione di `mental_models` con un id che non c'è: `POST /mental-models` | una riga per definizione: `+ creato <id>`, `= esiste <id>`, `! definizione incompleta (voce <n>)`; poi `seed: <n> creati, <m> già presenti.` |
| `seed-pages` | `GET /pages/tree`, poi per ogni definizione di `knowledge_pages` con un nome che non c'è: `POST /pages` | come `seed`, con il nome al posto dell'id: `seed-pages: <n> create, <m> già presenti.` |
| `refresh` | `<id>`, `--all` (default) o `--stale` (`is_stale` vero dalla lista): `POST /mental-models/{id}/refresh` con `{}` | una riga `<id>: operation <operation_id>` |

- **Corpo del seed:** `{ id, name: <name o id>, source_query, tags: <tags o []>, max_tokens: mental_model_max_tokens,
  trigger: { refresh_after_consolidation: true, exclude_mental_models: true } }`. Un mental model che esiste non cambia,
  come oggi.
- **Corpo del seed delle pagine:** `{ name, source_query, tags: <tags o []>, max_tokens: 4096, trigger: { mode: "delta",
  fact_types: ["world", "experience"], exclude_mental_models: true, refresh_after_consolidation: true } }`. Il legacy
  usava `knowledge-base/tree` e `knowledge-base/pages`; il contratto 1.2.1 ha `pages/tree` e `pages`, con lo stesso
  corpo. I nomi esistenti sono quelli dei nodi con `kind` `page` a ogni profondità dell'albero (il legacy guardava due
  livelli e ricreava una pagina più in basso).
- **Definizioni vuote:** `seed` senza `mental_models` → `nessun mental model definito in hindsight-mod.json.`; lo stesso
  per `seed-pages`.
- **Azione sconosciuta** → l'uso del comando.

### 9. `/hindsight-mission`

1. Bank: `retain_bank` (§4).
2. Testi: `retain_mission`, `reflect_mission`, `observations_mission` dalla config effettiva. Una vuota → errore
   `mission mancanti nella config: <nomi>.` senza richieste.
3. PATCH `{api_base}/banks/{bank}/config` con `{"updates": {"retain_mission": …, "reflect_mission": …,
   "observations_mission": …}}`, timeout 15 s.
4. Controllo: ogni mission deve tornare non vuota in `config` della risposta, altrimenti errore
   `il bank <bank> non ha confermato: <nomi>.`.
5. Risposta: `mission inviate al bank <bank>: retain_mission (<n> caratteri), reflect_mission (<n>), observations_mission
   (<n>).`

Una scrittura della config crea il bank se non esiste: lanciare il comando in un progetto nuovo crea il suo bank. I testi
non passano dalla redazione: li scrive l'utente nella config.

### 10. Porta HTTP lunga

- **Perché:** `$.http.fetch` si ferma a 30 s. Il reflect con i parametri di oggi dura 31–39 s (§5); il retain sincrono
  sul core del bank `trinity-project` è durato fino a 39 s (spec dei tool MCP §4).
- **Forma:** come la porta della fondamenta (§8): richiesta `{ method, url, headers, body, timeoutMs }`, esiti `ok`,
  `network`, `timeout`, `http`, `json`, senza eccezioni. Usata solo dal reflect, dal retain di `promote_move` e da
  `promote_curated_retain`, con `timeoutMs` 120000.
- **Adapter:** `$.process.run(["curl", "-sS", "-X", <method>, "-H", "Content-Type: application/json", "--data-binary",
  "@-", "-m", "120", "-w", "\n%{http_code}", <url>], { stdin: <body>, timeoutMs: 125000 })`. L'ultima riga di `stdout` è
  lo stato; il resto è il corpo. Uscita 28 di `curl` → `timeout`; uscite 6 e 7 → `network`; un'altra uscita diversa da 0
  o un `$.process.run` che rifiuta → `network`. Nessuna shell: l'URL e il corpo passano come argomenti e da `stdin`.
- `curl` non è Python: l'ADR 0004 vieta solo `$.process.run` verso il Python. Sul PC c'è `curl` di MSYS2 e
  `curl.exe` di Windows; sulla VPS `curl` di Arch.

### 11. Tool e permessi

| Tool | Cosa fa | Regola al passaggio |
|---|---|---|
| `promote_candidates` | legge tutti i bank, chiama OpenAI, scrive lo stato | `allow` |
| `promote_reject` | scrive lo stato | `allow` |
| `promote_curated_retain` | salva sul core | `allow` |
| `promote_move` | salva sul core e cancella dal progetto | nessuna → chiede |
| `dream_lint` | legge un report | `allow` |
| `refresh_core_mental_models` | rinfresca i mental model del core | `allow` |

- **Registrazione:** a `session.start`, con `$.tool.register({ name, description, inputSchema })`, nomi
  `mcp__hindsight-mod__<nome>`. Non dipende da `mcp_tools_mode`: i tool servono ai comandi anche con i tool MCP spenti.
  Descrizioni in inglese, una frase su cosa fa il tool e la nota che serve a `/hindsight-promote` o a `/hindsight-dream`.
  Schemi JSON con i campi del §6 e del §7, `additionalProperties: false`.
- **Permessi (ADR 0023):** lo stesso modulo dei tool MCP: `$.tool.check`, poi `$.ui.ask` per `ask`, con gli stessi testi
  di rifiuto. Ogni esito diverso dal via libera non manda nessuna richiesta.
- Divisione come l'ADR 0023: chi legge o salva parte senza domanda, chi cancella chiede.
- **Guardia dei tool di promote** (§6.2, punto 0): prima del permesso, perché `$.tool.check` non riceve `agentId`.
  `dream_lint` e `refresh_core_mental_models` non scrivono nello store e servono anche ai subagenti di dream: niente
  guardia.

### 12. Log di debug

Eventi nuovi nel log della fondamenta (§10), redatti come ogni evento, senza testi di memorie, prompt o risposte:

- `command`: `command`, `bank` (se c'è), `outcome` (`ok`, `usage`, `network`, `timeout`, `http`, `json`, `missing`),
  `ms`, `submitted` (vero se è partito un turno del modello);
- `command_tool`: `tool`, `bank`, `outcome` (come `mcp_tool` dei tool MCP, più `cancelled` per un move annullato),
  `permission`, `ms`, `redacted`;
- `promote_triage`: `banks`, `scanned`, `cached`, `new_verdicts`, `errors`, `candidates`, `ms`.

### 13. Differenze dal legacy

Con l'ADR:

- mission e mental model sul bank del progetto corrente, con i testi della config effettiva (ADR 0024);
- cartella delle daily note in `dream_daily_dir`, audit senza daily note quando manca (ADR 0025);
- permessi chiesti dalla mod per i sei tool (ADR 0023);
- redazione del testo di `promote_curated_retain` (come l'ADR 0022 per il retain dei tool);
- cinque difetti del legacy corretti (ADR 0026): `promote_move` rifiuta il core e i bank esclusi come origine; verdetto
  del triage legato a `content_hash`; liste dei bank e dei mental model lette fino all'ultima pagina; `seed-pages` su
  tutto l'albero; errori HTTP distinti dal server spento e delete fallito segnalato con il core già scritto.

Senza ADR, perché sono meccanismi:

- tool della mod al posto degli script e del `curl` di promote; `curl` tramite la porta lunga per reflect e retain
  sincrono;
- reflect chiamato dalla mod, poi sintetizzato dal modello, al posto del tool MCP con lo script di ripiego; niente
  `context` deprecato; una sola domanda predefinita;
- chiave OpenAI e modello da `/config` invece che dalla shell; nessun ripiego `gpt-4.1-nano`;
- freschezza dei candidati controllata dalla mod; testo intero letto dalla mod;
- stato salvato dopo ogni verdetto, in `$.store` con una chiave per documento invece che in
  `logs/promote-state.json`, senza l'anteprima di 500 caratteri;
- guardia dei tool di promote per subagenti e sessioni senza superfici (regola dello store, ADR 0006);
- `seed-pages` con gli endpoint `pages` del contratto 1.2.1;
- id dei documenti e dei mental model percent-encoded (promote li codificava già);
- URL del server dalla config, cartella di dream nella cartella dei log della mod;
- nomi dei comandi `/hindsight-*` invece di `/trinity:*`.

### 14. Passaggio e pulizia

Un ticket interattivo, dopo il ticket dei tool MCP che porta il modulo dei permessi, sulla VPS e poi sul PC:

1. **Config del core:** `hindsight-mod.json` alla radice di Trinity con `retain_mission`, `reflect_mission`,
   `observations_mission`, `mental_models` e `knowledge_pages` presi da `hindsight.config.json` di Trinity. Nel repo di
   questa mod, `hindsight-mod.json` con le stesse chiavi di `hindsight.config.json` (`edb00a4`); il file c'è già da ICH-798
   con il solo `mental_models_inject_ids`, che poi si può togliere. Il legacy continua a leggere i suoi file.
   - **Trinity:** il file deve avere anche `mental_models_inject_ids` con `user-profile` e `project-conventions`. Con le
     sole definizioni la mod inietterebbe tutte e tre le pagine (ADR 0040).
   - **Pagine a inizio sessione:** la parte che riguarda `mental_models` negli altri progetti serve già prima di
     `knowledge_page_mode: live` (ICH-505): senza il file un progetto non riceve le sue pagine. Sulla VPS i 7 progetti con
     pagine sue hanno il file dal 2026-12-23, con il solo `mental_models_inject_ids` e fuori da git (`.git/info/exclude`,
     decisione dell'utente): qui si completa.
   - **Altri progetti** (decisione dell'utente del 2026-11-28): su ogni macchina (VPS, Linux locale, PC) il ticket
     cerca i `hindsight.config.json` alla radice dei progetti e, per ognuno, scrive `hindsight-mod.json` alla radice
     git con le chiavi del catalogo della mod che il file contiene. Il 2026-11-28 sulla macchina Linux locale erano
     quattro: `zj_radar`, `ethereal`, `notcursesruby`, `ratacharm` (con mission, `mental_models` e `knowledge_pages`).
     Senza questo passo i comandi della mod riscriverebbero mission e pagine di quei bank con i default.
2. **`/config`:** sul PC `dream_daily_dir` = `e:/obsidian/sinapsi/🌅Daily`; sulla VPS vuota, salvo una copia del vault.
3. **Permessi** nel template chezmoi di `~/.claude/settings.json` (repo `ichelema/dotfiles`): cinque regole `allow`
   `mcp__hindsight-mod__<nome>` per `promote_candidates`, `promote_reject`, `promote_curated_retain`, `dream_lint`,
   `refresh_core_mental_models`.
4. **Prova:** in una sessione nuova, ogni comando una volta: `/hindsight-reflect`, `/hindsight-mental-models list`,
   `/hindsight-mission` nel repo di questa mod (il bank `hindsight-mod` ha già mission: il comando le riscrive con gli
   stessi testi), `/hindsight-promote` fino alla tabella dei candidati, `/hindsight-dream` fino al report con `PASS`.
5. **Stato del legacy sul PC:** se c'è `logs/promote-state.json` di Trinity, il ticket decide con l'utente se riportare
   le decisioni `rejected` nello stato della mod; senza, i documenti respinti ricompaiono una volta al primo triage.
6. **Trinity, PR:** via `commands/promote.md`, `commands/reflect.md`, `commands/dream.md`, con i riferimenti in
   `README.md` e `skills/hindsight/SKILL.md`. Se il passaggio dei tool MCP non è ancora fatto, quella PR non deve più
   cambiare `commands/promote.md` e `commands/dream.md`.

**Ritorno indietro:** revert della PR su Trinity; i comandi della mod restano e non fanno nulla da soli.

**Pulizia:** gli script `ops/` e `hooks/dream/` escono da Trinity con il Python condiviso, dopo l'ultimo strumento
(`spec/ticket-m2-m6.md`, «Strumenti»): `tools/hindsight-check.sh` usa ancora `hindsight-mental-models.sh` fino alla spec
della diagnostica. `hindsight.config.json` di Trinity e di questo repo esce con il legacy.

## Decisioni sui test

- **Un buon test** guarda solo il comportamento esterno: dato un comando o una chiamata di tool, con le risposte finte
  delle porte, controlla il testo per l'utente, il prompt mandato, le richieste (metodo, URL, corpo), lo stato salvato e
  gli eventi di log. Non guarda funzioni interne.
- **Punto principale: core con `bun test`** e porte finte (decisione dell'utente del 2026-11-15, come nelle altre aree).
  Niente rete, niente server, niente OpenAI, niente `curl`, orologio finto. Casi:
  - **reflect:** corpo esatto con i default e con chiavi del progetto; domanda predefinita senza argomenti; niente
    `context`; bank del progetto e core fuori da git; errori `network`, `timeout`, `http` e `text` vuoto → testo
    d'errore e nessun prompt; prompt con domanda, bank, testo e istruzioni;
  - **triage:** liste paginate (101 bank, 250 documenti); esclusione del core e di `obsidian` senza maiuscole; documenti
    in `reviewed` saltati; verdetto in cache con lo stesso `content_hash` riusato, con un hash diverso richiesto di nuovo;
    testo vuoto saltato senza cache; errore di un documento contato e gli altri avanti; corpo della richiesta OpenAI
    (modello, prompt di sistema uguale alla spec, 4000 caratteri, schema, niente `temperature`); risposta fuori enum →
    errore del documento; candidati freschi riusati, vecchi di 7 giorni rifatti, `refresh` che rifà; chiave vuota con
    triage necessario → errore; stato salvato dopo ogni verdetto; lista fresca senza le voci decise nel frattempo;
    `include_keep` con candidati freschi dopo un reload: liste rilette, nessuna chiamata a OpenAI, un `keep` con il suo
    `reason`, un documento mai valutato con `reason` `null`, un documento respinto assente; `include_keep` con lo store
    vuoto e `openai_api_key` vuota → errore del triage;
  - **store:** due sessioni finte che leggono lo stesso stato e decidono due documenti diversi (move di A, reject di B)
    → tutte e due le decisioni restano; nessuna voce `triage` con l'anteprima;
  - **guardia:** i quattro tool di promote con `agentId` e senza superfici → errore, nessuna richiesta, nessuna
    scrittura, nessun `tool.check`;
  - **id nei percorsi:** GET e DELETE con id che contengono `#`, `?`, `%`, spazi e Unicode → URL esatti codificati;
  - **move:** item esatto (tag senza `repo:` e `branch:`, scope, metadata con `promoted_from`, `document_id`,
    `timestamp` solo con `event_date`); retain sincrono sulla porta lunga; `success` falso → nessun delete; hash cambiato
    → nessun delete e messaggio; delete 500 → errore; core o bank escluso → errore senza richieste; stato `promoted`;
  - **curated e reject:** item con `#curato`, redazione di `content` e `context` con la riga di nota, stato `rejected`
    dopo il successo e non dopo un errore; reject senza rete;
  - **lint:** ogni messaggio del §7.6, report allineato, ordine dei controlli, campi con la parentesi
    (`Proposta (testo esatto):`), riga di sezione con spazi in coda, `Verifica: Solo daily` in apply, `→ FATTO` che salta il controllo, percorso fuori
    dalla cartella di dream rifiutato. Le regole del lint di oggi (12 test sul lint, senza server) sono la base dei casi;
  - **dream:** modo da `args`, uso con un argomento diverso, apply senza stato o senza report → testo e nessun prompt;
    prompt con la cartella, `api_base`, la data e la variante con e senza daily note (chiave vuota, cartella assente);
  - **refresh del core:** paginazione, id codificati, un errore su una voce → errore del tool con le altre righe;
  - **mental model:** `list` con `STALE`, `pagina` e `mai`; `show` e 404; `seed` con definizioni nuove, esistenti e
    incomplete e il corpo esatto; `seed-pages` con una pagina al terzo livello che non si ricrea e il corpo esatto;
    `refresh` con id, `--all`, `--stale`; definizioni vuote; azione sconosciuta;
  - **mission:** PATCH esatto sul bank del progetto e sul core; una mission vuota → errore senza richieste; risposta
    senza una mission → errore; testi dal file di progetto che vincono su `/config`;
  - **config:** `mental_models` non lista → ignorata con `invalid`; chiavi bloccate dal file di progetto ignorate;
  - **porta lunga:** parsing dello stato dall'ultima riga, uscite 28, 6, 7 e altre, rifiuto di `$.process.run`,
    corpo da `stdin` (prova sull'adapter con `process.run` finto);
  - **log:** campi degli eventi, nessun testo di memoria, prompt o risposta.
- **Punto di bordo: mod caricata con `claude plugin test`** e `$` finto. Pochi test di collegamento:
  - i cinque comandi registrati con nome, `description` e `argumentHint`; i sei tool registrati a `session.start` anche
    con `mcp_tools_mode` `off`;
  - `/hindsight-reflect` con `process.run` finto che risponde come `curl` → testo del comando e un `prompt.submit` con il
    testo del reflect;
  - `/hindsight-mission` con `http.fetch` finto → un PATCH e il testo con il bank;
  - `tool.call` su `mcp__hindsight-mod__promote_move` con `tool.check` finto (`ask`) e `ui.ask` che risponde «Rifiuta» →
    nessun `http.fetch` e nessun `process.run`;
  - `tool.call` su `mcp__hindsight-mod__dream_lint` con un report finto nel `$.fs` → `PASS`.
- **Prompt:** nessun test di comportamento; un test controlla che ogni prompt contenga le parti obbligatorie (per dream:
  le regole del §7.2, i passi del modo, la cartella e il formato; per promote: i nomi dei tool e la regola
  dell'approvazione).
- **Mai** rete, server Hindsight, OpenAI o bank veri nei test.
- **Esempi già nel repo:** `spike/ich-191/tests/spike.test.ts` (`claude plugin test` con `$` finto); le decisioni sui test
  della fondamenta, del retain (client OpenAI) e dei tool MCP (permessi).
- **Comando unico:** `mise run test-mod`. I test di `bun` si chiamano `*.spec.ts`.

## Fuori perimetro

- La diagnostica `hindsight-check.sh`, export e import: sono la spec degli strumenti 4 di 4.
- L'iniezione delle knowledge page all'avvio: resta quella della sua spec (dall'ADR 0040 dal bank del progetto).
- Un comando per cancellare o cambiare mental model e knowledge page già creati (il legacy non lo aveva).
- La lettura delle mission attuali del bank, o un confronto con la config, prima di mandarle.
- Il job notturno di dream (`claude -p "/trinity:dream"`, un TODO del legacy mai fatto) e un job del triage di promote.
- La redazione delle scritture che il modello fa con `curl` in dream: restano come oggi.
- Un flag per i comandi e un modo `shadow`.
- I tool MCP del server e il loro reflect: sono la spec dei tool MCP.

## Note

- **Ticket proposti** per il secondo giro di `/trinity:to-tickets`, dopo il ticket 43:
  1. **porta HTTP lunga, reflect, mental model e mission** nel core e nel modulo di hook, con le chiavi di config del §3
     (bloccato da 3, config; 4, bank; 5, porta HTTP; e da 43 per l'ordine degli strumenti);
  2. **promote:** i quattro tool, il triage con il client OpenAI, lo stato e il prompt (bloccato dal ticket 1 dei
     comandi, dal 20, client OpenAI del gate, e dal ticket 1 dei tool MCP, modulo dei permessi);
  3. **dream:** il lint, il refresh del core, il prompt e `dream_daily_dir` (bloccato dal ticket 1 dei comandi e dal
     ticket 1 dei tool MCP);
  4. **passaggio dei comandi**, interattivo, con la PR su Trinity e il template chezmoi (bloccato dai ticket 2 e 3 dei
     comandi). Come i ticket 34–45, cambia Trinity e le macchine: la label la decide l'utente insieme a quella di 34–45.
- **Rilievo per la spec dei tool MCP (ICH-467):** il tool `reflect` passa da `$.http.fetch` con il tetto di 30 s, ma il
  2026-11-15 sei reflect con `budget: high` e `max_tokens: 4096` sono durati 31–39 s. Con quei parametri il tool andrebbe
  sempre in timeout. Decisione dell'utente del 2026-11-15: la spec dei tool MCP non cambia; decide il suo
  ticket dopo una misura sul vivo (Note di ICH-467).
- **Fatti provati sul server il 2026-11-15:**
  - reflect, sei richieste (tre domande su `hindsight-mod` e `trinity-project`): 34,1 · 39,4 · 31,3 · 36,0 · 32,8 ·
    32,8 s, tutte 200;
  - mental model e mission per bank: `hindsight-mod`, `ratacharm`, `Remit_Mappa`, `notcursesruby` e `zj-radar` hanno
    mission proprie e mental model con knowledge page; `trinity-project` ha `user-profile`, `project-conventions`,
    `recurring-learnings` e cinque pagine; sei bank di progetto hanno le mission del core senza mental model;
    `Obsidian_Sinapsi` non ha mission;
  - la lista dei documenti porta `content_hash` e `retain_params`; su `hindsight-mod` `retain_params` ha solo `context`;
  - sulla VPS non esistono `logs/promote-state.json` né `logs/dream/` di Trinity.
- **Non provato:** se il retain sincrono di un documento grande supera i 120 s; il corpo di `/pages` rispetto a
  `knowledge-base/pages` sul server vivo (stesso schema nel contratto).
- **Da provare nella prima issue:**
  - che `$.prompt.submit` dentro un gestore di `command.run` avvii il turno dopo la risposta del comando, anche in
    `claude -p "/hindsight-reflect"`;
  - che Claude Code resti usabile mentre il gestore di `/hindsight-reflect` aspetta 30–40 s;
  - che `$.process.run` con `stdin` e `curl` funzioni sul PC (MSYS2) e sulla VPS;
  - che il modello non possa lanciare da solo i comandi registrati (il legacy aveva `disable-model-invocation: true`).
- **Decisioni dell'utente del 2026-11-15:** punti di test (core con `bun test`, mod con `claude plugin test`); mission e
  mental model sul bank del progetto corrente (ADR 0024); cartella delle daily note in `dream_daily_dir` (ADR 0025);
  cinque difetti del legacy corretti (ADR 0026). Il resto segue il legacy, con i meccanismi della fondamenta.
- **Scelte dell'agente, da rivedere se servono:** nomi `/hindsight-*`; reflect chiamato dalla mod con `curl` invece che
  dal modello con il tool MCP; sei tool nuovi con la divisione dei permessi dell'ADR 0023.
