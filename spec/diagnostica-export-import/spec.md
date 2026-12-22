# Spec — Diagnostica, export e import della mod `hindsight-mod`

Milestone: M6 — Release · Area: strumenti, diagnostica (4 di 4) · Stato: approvata (2026-11-15) · Issue: ICH-193, spec su Linear ICH-492 ·
ADR: 0001, 0002, 0003, 0004, 0005, 0006, 0009, 0013, 0024, 0027, 0028, 0040

Fonti: `docs/adr/0004` (perimetro), `0024` (bank dei comandi), `0027` (diagnostica in sola lettura), `0028` (export e
import nativi); `spec/fondamenta/spec.md` (§3–§5 config, §6 flag, §7 bank, §8 porta HTTP, §10 log, §11 redazione);
`spec/comandi/spec.md` (§2 registrazione, §3 chiavi `mental_models`, `knowledge_pages` e mission, §8 mental model,
§10 porta lunga, §12 evento `command`); `spec/retain/spec.md` (§8 gate, §9 Jev: header e corpo); `spec/recall/spec.md`
(rerank di Voyage, filtro Anthropic: header); `spec/knowledge-page-failcheck/spec.md` (bank delle knowledge page);
`doc/api/openapi-1.3.1.local.json` e i tipi 1.3.1; legacy al tag `legacy-baseline` (Trinity `2e58aaf`):
`hooks/hindsight/tools/hindsight-check.sh`, `tools/hindsight_export.py`, `tools/hindsight_import.py`; prove sul server
della VPS del 2026-11-15 (Note).

Questa spec contiene i fatti esatti che servono alla clean room (ADR 0003): chi sviluppa i tre comandi non legge il
legacy e lavora da qui, dalla fondamenta e dalla spec dei comandi.

## Problema

Oggi la diagnostica, l'export e l'import della memoria sono tre script di Trinity, lanciati a mano dalla shell:

- `tools/hindsight-check.sh` si chiama diagnostica ma cambia il server. A ogni lancio salva sul core un documento
  finto, di cui il server estrae i fatti con l'LLM: il 2026-11-15 il core ne ha 3. Crea anche i mental model mancanti;
- sei controlli della diagnostica danno un esito sbagliato. Un recall che risponde con un errore risulta OK, `/health`
  accetta un 404, il seed risulta a posto con il server spento, un mental model vuoto passa, il tag `claude-code` si
  cerca tra i primi 20, e la prova del recall fallisce con un bank senza memorie simili alla frase di prova;
- la diagnostica guarda solo il core, con il nome scritto nel codice, e non prova le chiavi dei modelli. Una chiave
  revocata si scopre tardi, da un errore del gate o del filtro;
- metà dei controlli guarda i file Python e `hooks.json` del legacy: con la mod non servono più;
- l'export salva solo i testi dei documenti. L'import li rimanda al server, che ri-estrae i fatti con l'LLM: costa
  token, i fatti possono cambiare, e le correzioni fatte a mano si perdono. Si perdono anche le observation, le mission,
  i mental model e le pagine;
- l'import scrive per default nel core, anche quando il file viene da un altro bank;
- con l'ADR 0004 il Python di Hindsight sparisce da Trinity, e gli script con lui.

## Soluzione

La mod porta tre comandi senza prefisso, come i comandi della spec dei comandi:

| Comando | Cosa fa |
|---|---|
| `/hindsight-check` | diagnostica in sola lettura del server, del core, del bank del progetto e delle quattro chiavi (ADR 0027) |
| `/hindsight-export [bank]` | export nativo del server: un archivio ZIP con documenti, fatti, observation, config, mental model e pagine (ADR 0028) |
| `/hindsight-import [archivio] [--bank <nome> \| --merge <bank>]` | ripristino dell'archivio nel bank da cui viene, o unione in un bank esistente (ADR 0028) |

- La diagnostica legge e basta. Quando manca qualcosa, la riga del controllo nomina il comando della mod che lo
  sistema. Ogni chiave impostata riceve una chiamata minima vera al suo servizio.
- L'export e l'import usano gli endpoint `transfer` del server 1.2.1. Il server ricalcola gli embedding all'import e
  non chiama l'LLM, quindi i fatti restano identici.
- L'export prende per default il bank del progetto corrente. L'import ripristina per default nel bank da cui viene
  l'archivio, e non scrive mai in un bank che esiste. L'unione chiede `--merge <bank>`. La mod non cancella mai un bank.
- L'archivio del core pesa 29,4 MB, oltre il tetto di 4 MiB di `$.fs`: la mod lo scarica e lo carica con `curl`
  tramite `$.process.run`, come la porta lunga della spec dei comandi.

Fino al passaggio gli script di Trinity restano come sono. I comandi della mod hanno nomi diversi, quindi i due insiemi
possono stare insieme; il passaggio toglie gli script da Trinity (§12).

## User story

1. Come utente, voglio lanciare `/hindsight-check` dentro Claude Code, così controllo la memoria senza aprire una shell.
2. Come utente, voglio che la diagnostica non salvi niente e non crei niente sul server, così posso lanciarla quante volte serve (ADR 0027).
3. Come utente, voglio che nessun documento di prova finisca nel core, così i recall non trovano fatti finti.
4. Come utente, voglio sapere se il server risponde e se il database è connesso, così distinguo il server spento da un altro guasto.
5. Come utente, voglio un suggerimento per il tunnel SSH e per il servizio della VPS quando il server non risponde.
6. Come utente, voglio che con il server spento la diagnostica salti i controlli che lo chiamano, così non leggo dieci KO per un solo guasto.
7. Come utente, voglio vedere la versione del server e se ha l'export e l'import nativi.
8. Come utente, voglio che la diagnostica controlli il core e il bank del progetto in cui lavoro, così vedo tutti e due i bank che la mod usa.
9. Come utente, voglio che un bank del progetto non ancora nato venga saltato con il motivo, e non segnato come guasto.
10. Come utente, voglio vedere se le tre mission di ogni bank sono impostate, con il comando che le manda quando mancano.
11. Come utente, voglio che il recall di prova dia OK solo con una risposta valida del server, anche quando non trova memorie.
12. Come utente, voglio che un recall che risponde con un errore dia KO con il codice e il motivo.
13. Come utente, voglio sapere se il server rispetta le soglie `min_scores`, come oggi.
14. Come utente, voglio sapere se il core ha memorie con il tag `claude-code`, cercato per nome e non tra i primi 20.
15. Come utente, voglio che la diagnostica controlli che le knowledge page iniettate all'avvio esistano nei bank da cui vengono (di norma quello del progetto, ADR 0040) e abbiano un contenuto.
16. Come utente, voglio che un mental model vuoto dia KO con il comando che lo rinfresca.
17. Come utente, voglio che la diagnostica controlli i mental model e le knowledge page definiti per il mio progetto, con il comando del seed quando mancano.
18. Come utente, voglio che un mental model mancante dia KO anche con il server lento o spento, e non un falso OK.
19. Come utente, voglio sapere se ogni chiave dei modelli funziona davvero, con una chiamata minima vera.
20. Come utente, voglio distinguere una chiave rifiutata, un modello non disponibile e un servizio non raggiungibile.
21. Come utente, voglio che una chiave vuota dia KO solo quando la funzione che la usa è accesa.
22. Come utente, voglio che le chiavi non compaiano mai nell'output e nel log.
23. Come utente, voglio vedere i flag delle funzioni, i bank risolti, il file di progetto e le chiavi ignorate, così capisco la config effettiva.
24. Come utente, voglio un riepilogo con i controlli passati, i falliti e i saltati.
25. Come utente, voglio che la diagnostica finisca in pochi secondi.
26. Come utente, voglio esportare con `/hindsight-export` il bank del progetto in cui lavoro, come gli altri comandi della mod (ADR 0024).
27. Come utente, voglio esportare un altro bank scrivendone il nome.
28. Come utente, voglio che l'export porti documenti, fatti, observation, mission, mental model e pagine, così non perdo niente (ADR 0028).
29. Come utente, voglio che l'export funzioni anche per il core, che pesa decine di MB.
30. Come utente, voglio sapere dove la mod ha scritto l'archivio, quanto pesa e quanto è durato.
31. Come utente, voglio che un download interrotto non lasci un archivio troncato.
32. Come utente, voglio scegliere la cartella degli archivi in `/config`.
33. Come utente, voglio ripristinare con `/hindsight-import` l'ultimo archivio nel bank da cui viene, senza argomenti.
34. Come utente, voglio ripristinare un archivio con un altro nome di bank, così provo un ripristino senza toccare il bank vero.
35. Come utente, voglio che il ripristino non scriva mai in un bank che esiste, così non mescolo due memorie per errore.
36. Come utente, voglio unire un archivio in un bank esistente solo con un argomento esplicito, e che i documenti già presenti restino com'erano.
37. Come utente, voglio che l'import non chiami l'LLM, così non costa token e non inventa fatti nuovi.
38. Come utente, voglio vedere quanti documenti, fatti, observation, mental model e pagine l'import ha portato.
39. Come utente, voglio che un import lungo non blocchi il comando oltre 10 minuti, e che la mod mi dica come seguirlo.
40. Come utente, voglio che la mod non cancelli mai un bank, così una cancellazione la decido io, fuori dalla mod.
41. Come utente, voglio che i tre comandi funzionino sul PC tramite il tunnel, come oggi.
42. Come utente, voglio che i tre comandi esistano anche con le funzioni della mod spente.
43. Come utente, voglio che ogni comando scriva nel log di debug cosa ha fatto, con bank, esito e tempo, senza chiavi e senza testi (ADR 0009).
44. Come utente, voglio che gli script di Trinity spariscano solo dopo il passaggio (ADR 0004).
45. Come sviluppatore, voglio i controlli, l'export e l'import nel core, sopra le porte, così li provo con `bun test` e porte finte.
46. Come sviluppatore, voglio le richieste, i testi e le regole degli esiti scritti nella spec, così non leggo il legacy.
47. Come sviluppatore, voglio usare la config, i bank, la porta HTTP, il log e le definizioni dei mental model già definiti, così non duplico logica.
48. Come revisore, voglio che nessun test usi la rete, il server Hindsight, i servizi dei modelli, `curl` o un bank vero.

## Decisioni di implementazione

### 1. Moduli

- **Core, diagnostica:** una funzione che riceve la config effettiva, i bank risolti e le porte, e restituisce le righe
  dei controlli, il riepilogo e l'evento di log. I controlli sono dati: sezione, testo, esito `ok`, `ko`, `skip` o
  `note`. Nessun import di `claude-code`.
- **Core, export e import:** una funzione per comando, con la stessa forma delle funzioni dei comandi (spec dei comandi
  §1): testo per l'utente ed evento di log, nessun prompt.
- **Core, attesa delle operazioni** (§9): una funzione comune a export e import.
- **Porta dei file** (§8): download e upload di un archivio con `curl`, più la ricerca dell'archivio più recente con
  `$.fs`. L'adapter usa `$.process.run`; il core non sa che sotto c'è `curl`.
- **Modulo di hook:** registra i tre comandi a ogni caricamento e risponde a `command.run`. È l'unico punto che conosce
  `$`. Può essere lo stesso modulo dei comandi della spec dei comandi.
- **Moduli usati, non duplicati:** config effettiva con le chiavi ignorate e i flag (fondamenta §3–§6), `retain_bank`,
  `recall_banks` e `core_bank` risolti e la regola «nome → bank» (§7), porta HTTP (§8), log (§10), `redact` (§11),
  lettura dei mental model e dell'albero delle pagine di `/hindsight-mental-models` (spec dei comandi §8).

### 2. Comandi e registrazione

| Comando | `description` | `argumentHint` |
|---|---|---|
| `hindsight-check` | `Diagnostica in sola lettura di server, bank e chiavi Hindsight` | — |
| `hindsight-export` | `Export del bank Hindsight in un archivio del server` | `[bank]` |
| `hindsight-import` | `Import di un archivio nel bank Hindsight` | `[archivio] [--bank <nome> \| --merge <bank>]` |

- Regole della spec dei comandi (§2): `$.command.register` senza `immediate`; i comandi esistono sempre, anche con i
  flag a `off`; il gestore risponde con `{ text }` senza `next(e)`; testi senza «Hindsight» in testa, perché Claude Code
  mette `hindsight-mod: ` davanti; argomenti da `args`, senza spazi ai lati.
- **Nessun turno del modello:** i tre comandi rispondono solo all'utente.
- **Durata:** il gestore aspetta la fine del lavoro prima di rispondere: la diagnostica pochi secondi, l'export e
  l'import al massimo 10 minuti di attesa dell'operazione (§9) più il trasferimento del file.

### 3. Config

Chiave nuova nel catalogo della fondamenta (§5):

| Chiave | Default | Valori | File di progetto | Area |
|---|---|---|---|---|
| `export_dir` | vuoto = cartella `exports` nella radice della mod (`$.plugin.root`) | percorso | bloccata | strumenti |

- Bloccata come `debug_log_dir`: è un percorso dell'utente, e un repo non deve scegliere dove la mod scrive file.
- La cartella `exports` nella radice della mod va in `.gitignore`, come `logs`.
- La diagnostica legge, senza chiavi nuove: `api_base`, `core_bank`, `retain_bank`, `recall_banks`, le quattro chiavi
  dei servizi, `retain_gate_model`, `retain_gate_timeout`, `retain_jev_enabled`, `retain_jev_timeout`,
  `recall_result_filter_enabled`, `recall_result_filter_model`, `recall_result_filter_timeout`,
  `recall_rerank_timeout`, `recall_timeout`, i quattro flag, `mental_models_inject_ids`, `mental_model_inject_banks`,
  `mental_models`, `knowledge_pages`, `debug_log_enabled`, `debug_log_dir`.
- **Nessun flag** per i tre comandi, come la spec dei comandi (§3): l'utente li lancia a mano e nessun lavoro parte da
  solo.

### 4. Bank

- **Diagnostica** (ADR 0027): due bank, `core_bank` e `retain_bank` risolto con la cartella attuale della sessione
  (fondamenta §7). Nel repo di Trinity e fuori da git sono lo stesso bank, e la diagnostica lo controlla una volta.
- **Export** (ADR 0028): `args` vuoto → `retain_bank` risolto; altrimenti il nome passa dalla regola «nome → bank»
  della fondamenta (§7): `core` → `core_bank`, `auto` → la regola di `auto`, ogni altro nome → il nome stesso.
- **Import** (ADR 0028): ripristino nel bank scritto nell'archivio, oppure nel nome di `--bank`; unione nel bank di
  `--merge`. I due nomi passano dalla stessa regola.
- **Nomi `.` e `..`** (ADR 0029, ICH-555): un nome così, dall'argomento, da `--bank`, da `--merge` o dalla lista di
  `GET /banks`, non dà mai una richiesta. Il client della fondamenta (§8) restituisce `kind: 'invalid'` senza `fetch`, e
  il comando lo mostra come gli altri errori della richiesta.
- Ogni risposta nomina il bank, così l'utente vede dove la mod ha letto o scritto.
- **Codifica:** un nome di bank nel percorso usa la codifica dei nomi della fondamenta (§7). Ogni valore nella query
  (`target_bank_id`, `q`, i flag del transfer) usa la stessa codifica, valore per valore: un nome con `&`, `=`, `#`,
  `?` o spazi resta un solo valore. Esempio: `--bank copia&mode=merge` dà `target_bank_id=copia%26mode%3Dmerge`, e
  l'URL ha un solo `mode`, `restore`.

### 5. `/hindsight-check`

#### 5.1 Esiti e formato

- Ogni controllo dà un esito: `ok`, `ko` o `skip`. Le righe `note` informano e non contano.
- Righe: `  [OK ] <testo>`, `  [KO ] <testo>`, `  [SKIP] <testo>`, `        <nota>` (8 spazi). Titolo di sezione: riga
  vuota, poi `== <numero>. <titolo> ==`. Niente colori ANSI: la risposta di un comando è testo.
- Prima riga: `diagnostica: core <core_bank>, bank del progetto <retain_bank>, server <origine>`.
- **Origine del server:** la parte di `api_base` prima di `/v1/`; senza `/v1/`, l'origine dell'URL di `api_base`.
- **Riepilogo:** riga vuota, poi `<P>/<T> controlli passati` con `T = P + F`, più ` (<S> saltati)` se `S > 0`. Poi
  `tutto OK.` se `F = 0`, altrimenti `<F> problemi da risolvere.`.
- **Motivi degli errori HTTP**, uguali in tutti i controlli: `server non raggiungibile a <origine>` (`network`),
  `nessuna risposta in <n> s` (`timeout`), `HTTP <status>: <primi 200 caratteri del corpo>` (`http`), `risposta non
  valida` (`json` o forma sbagliata).
- **Suggerimenti:** un comando suggerito vale per il bank del progetto. Per il core visto da un altro progetto il
  suggerimento aggiunge ` nel repo del core`, perché i comandi della spec dei comandi lavorano sul `retain_bank`
  (ADR 0024).
- **Ordine:** le sezioni 1–3 vanno in serie; le chiamate della sezione 4 partono insieme alla sezione 1. Le righe
  escono sempre nell'ordine delle sezioni.

#### 5.2 Sezione 1 — Server

1. **Salute:** GET `<origine>/health`, timeout 3 s. Stato 200 con JSON e `status` = `healthy` → OK
   `server su <origine>: healthy (database <database>)`. Un altro esito → KO con il motivo; con `network` o `timeout`
   segue la nota `sul PC controlla il tunnel SSH; sulla VPS: systemctl --user status hindsight`.
2. **Versione:** GET `<origine>/version`, timeout 3 s, solo se la salute è OK. Nota `versione <api_version>`; se
   `api_version` è diverso da `1.3.1` la nota aggiunge ` (la mod usa il contratto 1.3.1)`. Se
   `features.document_export_api` o `features.document_import_api` non è vero, nota `export e import nativi non
   disponibili sul server`. Nessun esito: la versione non è un guasto.
3. **Bank:** GET `{api_base}/banks`, timeout 5 s, solo se la salute è OK. Stato 200 con la lista `banks` → OK `<n> bank sul server`;
   altrimenti KO con il motivo.

**Server spento:** se la salute è KO, la sezione 2 non chiama il server: per ogni bank scrive una sola riga
`[SKIP] server non raggiungibile` e conta un salto. Le sezioni 3 e 4 continuano: non dipendono da Hindsight.

#### 5.3 Sezione 2 — Bank (una volta per bank)

Titolo `== 2. Bank <bank> (core) ==`, `(progetto)` o `(core e progetto)`. Prima il core, poi il bank del progetto se è
diverso. URL del bank come fondamenta §7.

1. **Esistenza e mission:** GET `/banks/{bank}/config`, timeout 5 s.
   - 200 → OK `bank <bank> esiste`;
   - 404 sul bank del progetto → SKIP `bank <bank> non esiste ancora: nasce al primo salvataggio`, e la sezione del
     bank finisce;
   - 404 sul core → KO `il core <bank> non esiste`, e la sezione del bank finisce;
   - un altro esito → KO con il motivo, e la sezione del bank finisce.
2. **Mission:** dalla stessa risposta, `config.retain_mission`, `config.reflect_mission`, `config.observations_mission`,
   una riga ciascuna: stringa non vuota → OK `<nome> impostata (<n> caratteri)`; vuota o assente → KO `<nome> vuota:
   /hindsight-mission`.
3. **Recall:** POST `/banks/{bank}/memories/recall`, timeout `recall_timeout` (10 s), corpo
   `{"query": "diagnostica setup hindsight check"}`. Stato 2xx con JSON e `results` lista → OK `recall risponde
   (<n> memorie)`, anche con 0 memorie; altrimenti KO `recall non riuscito: <motivo>`.
4. **Soglie `min_scores`** (solo sul core): POST come sopra, corpo `{"query": "diagnostica setup hindsight check",
   "min_scores": {"final": 9.9}}`. Stato 2xx con JSON e `results` lista: lista vuota → OK `min_scores rispettato`;
   lista non vuota → KO `min_scores ignorato dal server (<n> risultati con soglia 9.9)`. Ogni altro esito → KO con il
   motivo, anche un corpo con `results` vuoto e uno stato diverso da 2xx.
5. **Tag** (solo sul core): GET `/banks/{bank}/tags?q=claude-code&limit=100`, timeout 5 s. Una voce di `items` con
   `tag` = `claude-code` → OK `tag claude-code presente (<count> memorie)`; nessuna → KO `tag claude-code assente: il
   retain non ha mai salvato nel core`; altrimenti KO con il motivo.
6. **Lista dei mental model:** GET `/banks/{bank}/mental-models` fino all'ultima pagina, come `list` della spec dei
   comandi (§8). Un errore → KO `mental model non letti: <motivo>`, e i punti 7–9 non partono.
7. **Knowledge page iniettate** (solo sui bank a cui risolve `mental_model_inject_banks`, come la spec delle knowledge
   page §4: con il default il bank del progetto, il core in Trinity e fuori da git, ADR 0040): per ogni id non vuoto di
   `mental_models_inject_ids` effettiva; con più bank un id è KO solo se nessuno ha il suo contenuto:
   - id assente dalla lista → KO `mental model <id> assente: /hindsight-mental-models seed`;
   - GET `/banks/{bank}/mental-models/{id}?detail=content`, timeout 5 s, id percent-encoded: `content` stringa non
     vuota dopo il trim → OK `mental model <id>: contenuto presente (<n> caratteri)`; vuota → KO `mental model <id>
     vuoto: /hindsight-mental-models refresh <id>`; errore → KO con il motivo.

   Nessun id → SKIP `nessuna knowledge page da iniettare`. Da decidere con la issue della diagnostica: l'esito in un
   progetto che non definisce pagine, dove gli id di default non esistono nel suo bank.
8. **Mental model definiti** (solo sul bank del progetto, anche quando è il core): per ogni voce di `mental_models`
   della config effettiva, nell'ordine: voce senza `id` o `source_query` stringa → KO `definizione incompleta (voce
   <n>)`; id assente → KO `mental model <id> assente: /hindsight-mental-models seed`; id nella lista → lettura del
   contenuto come al punto 7, con gli stessi esiti (OK con i caratteri, KO `vuoto` con `/hindsight-mental-models
   refresh <id>`, KO con il motivo). Un id già letto al punto 7 non si legge di nuovo: la riga riusa quell'esito. Lista
   vuota → SKIP `nessun mental model definito in hindsight-mod.json`.
9. **Knowledge page definite** (solo sul bank del progetto): GET `/banks/{bank}/pages/tree`, timeout 5 s; i nomi
   esistenti sono quelli dei nodi con `kind` `page` a ogni profondità, come `seed-pages` (spec dei comandi §8). Per ogni
   voce di `knowledge_pages`: voce senza `name` o `source_query` stringa → KO `definizione incompleta (voce <n>)`; nome
   presente → OK `pagina <name> presente`; assente → KO `pagina <name> assente: /hindsight-mental-models seed-pages`.
   Errore dell'albero → un solo KO `pagine non lette: <motivo>`. Lista vuota → SKIP `nessuna knowledge page definita
   in hindsight-mod.json`.

#### 5.4 Sezione 3 — Config

Solo note, nessun esito, dalla config effettiva e dai bank risolti (fondamenta §3–§7):

- `file di progetto: <percorso>` oppure `file di progetto: nessuno` oppure `file di progetto ignorato: <motivo>`;
- una nota per ogni chiave ignorata: `chiave <nome> ignorata: <motivo>`;
- `flag: knowledge_page_mode <v>, failcheck_mode <v>, recall_mode <v>, retain_mode <v>`;
- `bank di scrittura: <retain_bank>; bank di lettura: <lista>`;
- `log di debug: acceso in <cartella>` oppure `log di debug: spento`;
- `archivi: <export_dir risolta>`.

Le chiavi `sensitive` non compaiono: il loro stato sta nella sezione 4.

#### 5.5 Sezione 4 — Chiavi (ADR 0027)

Una riga per chiave, nell'ordine della tabella. Le quattro chiamate partono insieme.

| Chiave | Serve se | Richiesta | Timeout |
|---|---|---|---|
| `openai_api_key` | `retain_mode` diverso da `off` | GET `https://api.openai.com/v1/models/<retain_gate_model>`, header `Authorization: Bearer <chiave>` | `retain_gate_timeout` (20 s) |
| `typesafe_api_key` | `retain_mode` diverso da `off` e `retain_jev_enabled` vero | POST `https://api.typesafe.ai/v1/systemone`, header `Authorization: Bearer <chiave>` e `Content-Type: application/json`, corpo sotto | `retain_jev_timeout` (5 s) |
| `anthropic_api_key` | `recall_mode` diverso da `off` e `recall_result_filter_enabled` vero | GET `https://api.anthropic.com/v1/models/<recall_result_filter_model>`, header `x-api-key: <chiave>` e `anthropic-version: 2023-06-01` | `recall_result_filter_timeout` (10 s) |
| `voyage_api_key` | `recall_mode` diverso da `off` e più di un bank di lettura risolto | POST `https://api.voyageai.com/v1/rerank`, header `Authorization: Bearer <chiave>` e `Content-Type: application/json`, corpo sotto | `recall_rerank_timeout` (6 s) |

- **Corpo di TypeSafe:** `{"model": "jev-latest", "state": {"about": "Diagnostic check of the hindsight-mod
  configuration.", "window": "This is a diagnostic test message."}, "questions": {"diagnostic": {"type": "noul",
  "instructions": "Is this text a diagnostic test message?"}}}`.
- **Corpo di Voyage:** `{"model": "rerank-2.5", "query": "hindsight-mod diagnostic check", "documents":
  ["hindsight-mod diagnostic check"]}`.
- Il nome del modello nel percorso è percent-encoded.
- **Chiave vuota:** nessuna richiesta. KO `<chiave> vuota: serve a <funzione> (<flag> <valore>)` se la colonna «Serve
  se» è vera; altrimenti SKIP `<chiave> vuota (<funzione> spento)`. Funzioni: gate del retain, Jev del retain, filtro
  del recall, rerank del recall su più bank.
- **Esiti con la chiave impostata** (la chiamata parte anche con la funzione spenta):
  - OpenAI e Anthropic: 200 → OK `<chiave> valida, modello <modello> disponibile`; 404 → KO `<chiave> valida, ma il
    modello <modello> non è disponibile`;
  - TypeSafe: 2xx con `answers.diagnostic.noul` numero → OK `<chiave> valida`; 2xx con un'altra forma → KO `<chiave>:
    risposta non valida`;
  - Voyage: 2xx con `data` lista → OK `<chiave> valida`; 2xx con un'altra forma → KO `<chiave>: risposta non valida`;
  - tutti: 401 o 403 → KO `<chiave> rifiutata (HTTP <status>)`; un altro stato → KO `<chiave>: HTTP <status>`;
    `network` → KO `<host> non raggiungibile`; `timeout` → KO `<host>: nessuna risposta in <n> s`.
- Le chiavi non compaiono mai nelle righe, nelle note e nel log. Il corpo di una risposta d'errore dei servizi non
  compare: può ripetere la chiave.

### 6. `/hindsight-export`

1. **Bank:** §4. Risposta d'errore: `export del bank <bank> non riuscito: <motivo>.`, con i motivi del §5.1.
2. **Richiesta:** POST `{api_base}/banks/{bank}/transfer/export`, senza corpo e senza parametri, timeout 30 s. I
   default del server valgono: `include_data` vero, `include_bank_config` vero, `include_history` falso. 2xx con
   `operation_id` → punto 3; 404 → `il bank <bank> non esiste.`.
3. **Attesa:** §9, sul bank `bank`.
4. **Esito:** `result_metadata.download_url` stringa e `result_metadata.byte_size` intero; altrimenti `risposta non
   valida`.
5. **File:** `<export_dir>/<nome sicuro>-<AAAAMMGG>T<HHMMSS>Z-<sessione>.zip`, con l'ora UTC dell'orologio e i primi
   8 caratteri dell'id della sessione, come i file del log (fondamenta §10). Nome sicuro: il bank con ogni carattere
   fuori da `A-Z a-z 0-9 . _ -` sostituito da `_`. Due sessioni non scelgono mai lo stesso nome. Dentro una sessione i
   comandi vanno uno alla volta (§2, senza `immediate`): se il file o la sua conferma (punto 7) esistono già, il nome
   riceve `-2`, `-3` e così via prima di `.zip`. Così un export non sovrascrive mai un archivio.
6. **Download:** porta dei file (§8), URL `<origine><download_url>`, timeout 590 s. Dopo il download la dimensione del
   file (`$.fs.stat`) deve essere uguale a `byte_size`.
7. **Conferma:** solo con la dimensione giusta la mod scrive con `$.fs.write` il file `<archivio>.json` accanto
   all'archivio: `{"bank": <bank>, "byte_size": <n>, "exported_at": <ISO 8601 UTC>}`. La mod non può rinominare né
   cancellare un file (`$.fs` non ha né rename né delete), quindi la conferma separa un archivio buono da uno
   incompleto. Dimensione diversa → nessuna conferma e risposta `archivio incompleto (<n> byte su <byte_size>):
   <percorso> resta su disco senza conferma, e l'import senza argomenti lo ignora.`.
8. **Risposta:** `export del bank <bank> scritto in <percorso> (<MB con una cifra> MB, <secondi> s). Una copia resta
   sul server.`.

### 7. `/hindsight-import`

1. **Argomenti:** la mod toglie `--bank <nome>` e `--merge <bank>` da `args`; il resto, senza spazi ai lati, è il
   percorso dell'archivio. Tutti e due i flag insieme, o un flag senza nome → l'uso del comando e nessun lavoro.
2. **Archivio:**
   - percorso dato: assoluto, oppure relativo a `export_dir`; non esiste → `archivio non trovato: <percorso>.`;
   - nessun percorso: tra i file `*.zip` di `export_dir` con una conferma `<archivio>.json` valida (JSON con
     `byte_size` uguale alla dimensione dell'archivio), quello con `mtimeMs` più recente; nessuno → `nessun archivio
     confermato in <export_dir>: lancia prima /hindsight-export.`;
   - un percorso dato si usa anche senza conferma: l'utente l'ha scelto;
   - un percorso che contiene `"` → `percorso non valido: <percorso>.` (la sintassi di `curl -F` non lo accetta).
3. **Ripristino** (senza `--merge`):
   - il percorso dell'URL vuole un bank che esiste (prova del 2026-11-15): GET `{api_base}/banks`, timeout 5 s; il
     bank del percorso è `core_bank` se c'è nella lista, altrimenti il primo della lista. Lista vuota → `il server non
     ha nessun bank: il ripristino ne chiede uno che esiste. Lancia /hindsight-mission in un progetto per crearne uno.`;
   - URL: `{api_base}/banks/<bank del percorso>/transfer/import?mode=restore`, più `&target_bank_id=<nome
     codificato>` solo con `--bank`. Senza `--bank` il server usa il bank scritto nell'archivio;
   - 400 → `import rifiutato dal server: <detail>.` più la riga `il ripristino non scrive in un bank che esiste: usa
     --bank <altro nome> oppure --merge <bank>.`. Il server rifiuta subito, senza operazione (prova del 2026-11-15).
4. **Unione** (con `--merge <bank>`): URL `{api_base}/banks/<bank>/transfer/import?mode=merge&document_conflict=skip`.
   404 → `il bank <bank> non esiste: per crearlo dall'archivio togli --merge.`.
5. **Upload:** porta dei file (§8), campo `file`, timeout 590 s. 2xx con `operation_id` → attesa (§9) sul bank del
   percorso dell'URL.
6. **Risposta del ripristino:** `ripristino nel bank <restored_bank_id> completato in <s> s: <documents_imported>
   documenti, <facts_imported> fatti, <observations_imported> observation, <mental_models_imported> mental model,
   <knowledge_pages_imported> pagine.`.
7. **Risposta dell'unione:** `unione nel bank <bank> completata in <s> s: <documents_imported> documenti nuovi,
   <documents_skipped> già presenti e lasciati com'erano, <facts_imported> fatti, <mental_models_imported> mental model,
   <knowledge_pages_imported> pagine.`.
8. Un campo di `result_metadata` assente si scrive `?`. Un errore → `import non riuscito: <motivo>.`, con i motivi del
   §5.1.

La mod non cancella mai un bank (ADR 0028): nessun DELETE in questi comandi.

### 8. Porta dei file

- **Perché:** l'archivio del core pesa 29,4 MB (2026-11-15). `$.fs` si ferma a 4 MiB e `$.http.fetch` non manda
  multipart. `curl` scrive e legge il file da solo, senza passare dalla memoria della mod.
- **Forma:** `download(url, path, timeoutMs)` e `upload(url, path, field, timeoutMs)`, con gli esiti della porta HTTP
  della fondamenta (§8): `ok` con `status`, `text` e, per il download, `bytes`; `network`, `timeout`, `http`, senza
  eccezioni. `latest(dir, suffix)` e `exists(path)` con `$.fs.list`, `$.fs.stat` e `$.fs.exists`.
- **Adapter del download:** `$.process.run(["curl", "-sS", "-f", "--remove-on-error", "--create-dirs", "-m",
  "<secondi>", "-o", <path>, "-w", "%{http_code} %{size_download}", <url>], { timeoutMs: <timeoutMs + 5000> })`.
  `--remove-on-error` toglie il file parziale: la mod non può farlo, perché `$.fs` non ha delete.
- **Adapter dell'upload:** `$.process.run(["curl", "-sS", "-X", "POST", "-F", "<field>=@\"<path>\"", "-m",
  "<secondi>", "-w", "\n%{http_code}", <url>], { timeoutMs: <timeoutMs + 5000> })`. L'ultima riga di `stdout` è lo
  stato, il resto è il corpo, come la porta lunga (spec dei comandi §10).
- **Timeout:** `-m` riceve i secondi del timeout della chiamata; `timeoutMs` di `$.process.run` vale il timeout più
  5000 ms, al massimo 600000, il tetto di `$.process.run`. Con 590 s il margine è di 5 s: `curl` scade per primo, e
  `--remove-on-error` toglie il file parziale. Un timeout della chiamata oltre 595 s è un errore di programma.
- **Uscite di `curl`:**
  - 0 → lo stato di `-w` (l'ultima riga di `stdout` per l'upload, il primo numero per il download): 2xx → `ok`, ogni
    altro stato → `http` con lo stato e, per l'upload, il corpo. Senza `-f` l'upload esce con 0 anche per un 400;
  - 22 (solo il download, con `-f`) → `http` con lo stato di `-w`;
  - 28 → `timeout`; 6 e 7 → `network`; un'altra uscita o un `$.process.run` che rifiuta → `network`.

  Nessuna shell: URL e percorso passano come argomenti.
- `curl` non è Python: l'ADR 0004 vieta solo `$.process.run` verso il Python. `--remove-on-error` chiede `curl` 7.83 o
  più recente: la VPS ha 8.23.

### 9. Attesa delle operazioni

- GET `{api_base}/banks/{bank}/operations/{operation_id}`, timeout 5 s, ogni 2 s con `$.clock.sleep`, per al massimo
  10 minuti dalla richiesta.
- `status`: `completed` → fine con `result_metadata`; `failed`, `cancelled`, `not_found` → errore `operazione <status>:
  <error_message, o "nessun motivo">`; `pending` e `processing` → si continua.
- Un esito diverso da 2xx con JSON non ferma l'attesa; tre di fila → errore `server non raggiungibile durante l'attesa`.
- **Oltre 10 minuti:** export → `export ancora in corso sul server dopo 10 minuti: operazione <id> sul bank <bank>.`;
  import → `import ancora in corso sul server dopo 10 minuti: operazione <id> sul bank <bank del percorso>. Il server
  continua da solo.`. Nessun download parte.

### 10. Log di debug

Evento `command` della spec dei comandi (§12), redatto come ogni evento, senza chiavi, testi di memorie o contenuti di
archivi:

- `/hindsight-check`: `command`, `bank` (il bank del progetto), `outcome` `ok` se `F = 0`, altrimenti `failed`;
  in più `passed`, `failed`, `skipped`, `ms`;
- `/hindsight-export`: `command`, `bank`, `outcome` (`ok`, `usage`, `network`, `timeout`, `http`, `json`,
  `operation_failed`, `pending`, `incomplete`), `bytes`, `ms`;
- `/hindsight-import`: `command`, `bank` (destinazione, se nota), `mode` (`restore`, `merge`), `outcome` (come
  l'export, più `missing` per un archivio che non c'è), `documents`, `ms`.

`submitted` vale sempre falso.

### 11. Differenze dal legacy

Con l'ADR:

- diagnostica in sola lettura: niente documento di prova, niente seed (ADR 0027);
- prova delle quattro chiavi con una chiamata minima vera (ADR 0027);
- core e bank del progetto, invece del solo core scritto nel codice (ADR 0027);
- sei controlli corretti: recall con errore, 404 accettato, seed col server spento, mental model vuoto, tag tra i primi
  20 (ora con `q`), prova del recall legata alle memorie trovate (ADR 0027);
- tre mission controllate, mental model dalla config effettiva, salto dei controlli con il server spento (ADR 0027,
  conseguenze);
- export e import con il transfer nativo, export del bank del progetto, ripristino nel bank dell'archivio, unione solo
  con `--merge`, nessuna cancellazione di bank (ADR 0028).

Senza ADR, perché sono meccanismi:

- tolti i controlli del cablaggio del legacy: file degli hook leggibili, cache del recall nel codice, `hooks.json`,
  hook di `SessionStart` con i tre override, `strip_memory_block`, default, percorso e scrittura del log di debug. Li
  sostituiscono i test della mod;
- niente Python, niente URL fisso: indirizzo del server, bank e cartelle dalla config;
- niente `limit` nel recall di prova: il server 1.2.1 lo ignora (2026-11-15, 32 risultati con `limit` 3);
- testo della risposta di un comando, senza colori ANSI e senza codice d'uscita;
- archivio più recente scelto per `mtimeMs`, non per ordine dei nomi;
- download e upload con `curl` tramite la porta dei file;
- nomi `/hindsight-*` invece degli script.

### 12. Passaggio e pulizia

Un ticket interattivo, dopo i ticket della diagnostica e di export e import, sulla VPS e poi sul PC:

1. **`/config`:** `export_dir` vuota su tutte e due le macchine, salvo una scelta diversa dell'utente.
2. **Prova della diagnostica:** `/hindsight-check` in una sessione nel repo di questa mod e in una nel repo di Trinity.
   Il legacy `hindsight-check.sh` non si lancia per confronto: salva un documento nel core.
3. **Prova di export e import:** `/hindsight-export` nel repo di questa mod; `/hindsight-import --bank
   hsmod-prova-import`; `/hindsight-import --merge hsmod-prova-import` con lo stesso archivio (tutti i documenti
   saltati). Poi il bank di prova si cancella a mano, con il consenso dell'utente: la mod non cancella bank.
4. **Sul PC:** le stesse prove tramite il tunnel, con la versione di `curl` di MSYS2 (`--remove-on-error`) e i
   percorsi Windows di `export_dir`.
5. **Documenti di prova del legacy:** l'utente decide se cancellare dal core i documenti `check-1234-…` (3 il
   2026-11-15), con `DELETE /documents/{id}`.
6. **Trinity, PR:** via `hooks/hindsight/tools/hindsight-check.sh`, `tools/hindsight_export.py`,
   `tools/hindsight_import.py` e il test che legge il testo della diagnostica
   (`test_check_stub_verdict_covers_schema_required_fields` in `test_hindsight_retain_gate.py`), con i riferimenti in
   `README.md`, `hooks/hindsight/README.md`, `skills/hindsight/README.md`, `skills/hindsight/SKILL.md` e nel commento
   di `mise.toml` sul cambio degli embedding. `test_hindsight_check_migrated.py` resta: prova il Python del legacy ed
   esce con lui.
7. **Export JSON del legacy:** i file in `hooks/hindsight/data/exports/` (fuori da git; sulla VPS due file del
   24–25 giugno 2026) li legge solo l'import del legacy. Restano dove sono; l'utente decide se tenerli.

**Ritorno indietro:** revert della PR su Trinity; i comandi della mod restano e non fanno nulla da soli.

**Pulizia:** con la diagnostica fuori da Trinity, `ops/hindsight-mental-models.sh` non ha più chiamanti oltre a quelli
della spec dei comandi (§14), e può uscire con il Python condiviso dopo l'ultimo strumento.

## Decisioni sui test

- **Un buon test** guarda solo il comportamento esterno: dato un comando, con le risposte finte delle porte, controlla
  il testo per l'utente, le richieste (metodo, URL, header, corpo), gli argomenti di `curl` e gli eventi di log. Non
  guarda funzioni interne.
- **Punto principale: core con `bun test`** e porte finte (decisione dell'utente del 2026-11-15, come nelle altre aree).
  Niente rete, niente server, niente servizi dei modelli, niente `curl`, orologio finto. Casi:
  - **sola lettura:** in ogni caso della diagnostica nessuna richiesta con metodo diverso da GET, salvo i due POST del
    recall di prova e i POST di TypeSafe e Voyage; nessuna POST a `/memories`, `/mental-models`, `/pages`; nessun
    PATCH;
  - **server:** salute 200 `healthy` → OK; 404, 200 senza `healthy`, JSON non valido → KO; `network` e `timeout` → KO
    con la nota del tunnel e una riga SKIP per bank nella sezione 2, senza altre richieste a Hindsight;
    versione diversa da 1.3.1 e funzioni del transfer spente → note senza esito;
  - **bank:** core e progetto diversi → due sezioni; stesso bank → una sola, con i controlli del core e del progetto;
    progetto 404 → SKIP e nessun'altra richiesta su quel bank; core 404 → KO;
  - **mission:** tre righe, una vuota → KO con `/hindsight-mission`; suggerimento ` nel repo del core` per il core
    visto da un altro progetto;
  - **recall:** 200 con `results` vuoto → OK; 422 con `{"detail": …}`, 500, JSON senza `results` → KO; corpo senza
    `limit`; `min_scores` con risultati → KO; `min_scores` con stato 500 e `{"results": []}` → KO; solo sul core;
  - **tag:** `q=claude-code` nell'URL; voce esatta → OK con il conteggio; solo `claude-code-x` → KO;
  - **mental model:** lista paginata (150 voci); id iniettato assente, presente vuoto, presente con contenuto; errore
    della lista → KO e nessun GET dei contenuti; con il default pagine lette dal bank del progetto e nessuna GET
    delle pagine del core; con più bank, id presente solo nel secondo → OK; nessun id → SKIP; definizioni del
    progetto presenti con contenuto, presenti vuote (bank diverso dal core → KO con `refresh`), assenti, incomplete,
    lista vuota; id iniettato e definito nello stesso bank letto una volta sola; pagine a ogni profondità dell'albero;
  - **config:** note con file di progetto, chiavi ignorate, flag, bank, log e cartella degli archivi; nessuna chiave
    `sensitive` nel testo;
  - **chiavi:** richiesta esatta per servizio (URL, header, corpo, timeout); 200, 401, 403, 404, 500, `network`,
    `timeout`, forma sbagliata; chiave vuota con la funzione accesa → KO, spenta → SKIP; chiave impostata con la
    funzione spenta → chiamata fatta; Voyage «serve» solo con più di un bank di lettura; nessuna chiave e nessun corpo
    d'errore dei servizi nel testo e nel log;
  - **riepilogo:** conteggi `P/T`, saltati, `tutto OK.` e `<F> problemi da risolvere.`; ordine delle righe con la
    sezione 4 che risponde prima della sezione 1;
  - **export:** bank del progetto senza argomenti, `core` e un nome; POST senza corpo; attesa con `pending`,
    `processing`, `completed`; `failed` con `error_message`; tre errori di fila; 10 minuti superati con l'orologio
    finto → testo `ancora in corso` e nessun download; nome sicuro del file con l'id della sessione; due sessioni
    nello stesso secondo, con i controlli di esistenza fatti prima di tutti e due i download → due nomi diversi; due
    export della stessa sessione nello stesso secondo → `-2`; nessun archivio sovrascritto; conferma scritta solo con la dimensione giusta; URL del download con l'origine;
    dimensione diversa da `byte_size` → errore; risposta con percorso, MB e secondi;
  - **import:** argomenti (archivio, `--bank`, `--merge`, tutti e due, flag senza nome, percorso con spazi, percorso
    con `"`); archivio più recente per `mtimeMs` tra quelli con la conferma; un archivio più recente senza conferma o
    con `byte_size` diverso ignorato; percorso dato senza conferma usato; nessun archivio; `--bank copia&mode=merge`,
    `--bank` con `#` e Unicode → un solo `mode=restore` e il valore codificato; ripristino con `core_bank` nella lista e senza, lista
    vuota; `target_bank_id` solo con `--bank`; 400 → testo con il `detail` e la riga di aiuto; unione con
    `document_conflict=skip` e 404; risposte con i conteggi e con un campo assente (`?`); nessun DELETE;
  - **porta dei file** (adapter con `process.run` finto): argomenti esatti di download e upload; `timeoutMs` 595000
    con 590 s e mai oltre 600000; stato dall'ultima riga; upload con `exitCode` 0 e stato 400, 404, 500 → `http` con il
    corpo; uscite 0, 22, 28, 6, 7 e altre; rifiuto di `$.process.run`;
  - **log:** campi degli eventi `command` dei tre comandi; nessuna chiave, nessun testo di memoria.
- **Punto di bordo: mod caricata con `claude plugin test`** e `$` finto. Pochi test di collegamento:
  - i tre comandi registrati con nome, `description` e `argumentHint`, anche con tutti i flag a `off`;
  - `/hindsight-check` con `http.fetch` finto → testo con le sezioni e il riepilogo, nessun `prompt.submit`;
  - `/hindsight-export` con `http.fetch` e `process.run` finti → un `curl` con `-o` dentro `export_dir`;
  - `/hindsight-import` con `fs` e `process.run` finti → un `curl` con `-F` e `mode=restore`.
- **Mai** rete, server Hindsight, servizi dei modelli, `curl` o bank veri nei test.
- **Esempi già nel repo:** `spike/ich-191/tests/spike.test.ts` (`claude plugin test` con `$` finto); le decisioni sui test
  della fondamenta e della spec dei comandi (porta lunga con `process.run` finto, mental model).
- **Comando unico:** `mise run test-mod`. I test di `bun` si chiamano `*.spec.ts`.

## Fuori perimetro

- Il backup e il restore del database (`hs-db-dump.sh`, `hs-db-restore.sh`, il timer) e il tunnel SSH: restano fuori
  dalla mod (ADR 0004).
- La cancellazione di un bank, anche per il cambio degli embedding (ADR 0028).
- L'export di più bank in un lancio, l'export di una parte dei documenti (`document_id`) e della storia
  (`include_history`).
- L'import degli export JSON del legacy.
- La pulizia delle copie degli archivi nello storage del server: il contratto 1.2.1 non ha un endpoint.
- Il template del bank (`GET /export`, `POST /import`) e il clone (`POST /clone`) del server.
- Le operazioni fallite dei bank: le segnala il failcheck.
- Un flag per i tre comandi e un modo `shadow`.
- Un controllo della diagnostica che salva, crea o cambia qualcosa sul server (ADR 0027).

## Note

- **Ticket proposti** per il secondo giro di `/trinity:to-tickets`, dopo il ticket 43:
  1. **diagnostica** `/hindsight-check` nel core e nel modulo di hook (bloccato da 3, config; 4, bank; 5, porta HTTP;
     dal ticket 1 dei comandi, che porta le chiavi `mental_models`, `knowledge_pages` e le mission e la lettura dei
     mental model e dell'albero delle pagine; e da 43 per l'ordine degli strumenti). Le quattro chiamate delle chiavi
     usano la porta HTTP con le loro richieste, non i client del gate, di Jev, del filtro e del rerank;
  2. **export e import** con la porta dei file, l'attesa delle operazioni e la chiave `export_dir` (bloccato da 3, 4,
     5 e 43);
  3. **passaggio della diagnostica, di export e import**, interattivo, con la PR su Trinity (bloccato dai ticket 1 e
     2). Come i ticket 34–45, cambia Trinity e le macchine: la label la decide l'utente insieme a quella di 34–45.
- **Fatti provati sul server il 2026-11-15** (VPS, `api_version` 1.2.1):
  - `GET /` → 404; `GET /health` e `/health/ready` → 200 con `status` `healthy` e `database` `connected`;
    `GET /version` → `features` con `document_export_api` e `document_import_api` veri;
  - recall con `limit: 3` → 32 risultati: il server ignora `limit`; con `min_scores.final` 9.9 → 0 risultati;
  - `GET /banks` → 12 bank; ogni lettura su un bank inesistente (`config`, `mental-models`, `documents`, `operations`,
    `pages/tree`) → 404 `Bank '<nome>' not found`, senza creare il bank;
  - `GET /tags` ordina per conteggio (`claude-code` 6846, primo) e accetta `q`;
  - nel core 705 documenti con circa 2 milioni di caratteri di testo; `event_date` in `retain_params` in 281
    documenti, `observation_scopes` in 68; 3 documenti `check-1234-…`;
  - `transfer/export` di `hindsight-mod`: completato in meno di 1 s, 57 468 byte, `manifest.json` con
    `schema_version` 1 e i conteggi (10 documenti, 43 fatti, 36 observation, 1 mental model, 5 pagine); file
    `documents/*.json`, `observations.json`, `mental_models.json`, `knowledge_pages.json`, `banks.json` con config e
    mission; del core: 6 s, 29 434 678 byte; download da `GET /v1/default/files/download/<storage_key>` → 200;
  - `transfer/import`: con il bank di destinazione nel percorso (che non esiste) → 404; con `hindsight-mod` nel
    percorso e `target_bank_id=hsmod-prova-import` → operazione completata in circa 4 s, `result_metadata` con
    `restored_bank_id`, `documents_imported` 10, `facts_imported` 43, `observations_imported` 36,
    `mental_models_imported` 1, `knowledge_pages_imported` 5, tre mission ripristinate; un secondo ripristino sullo
    stesso nome → 400 subito, `detail` «Target bank 'hsmod-prova-import' already exists; a bank restore writes into a
    fresh bank (it is not a merge)…»; unione con `document_conflict=skip` → `documents_skipped` 10,
    `observations_skipped` 36, `mental_models_imported` 1, `knowledge_pages_imported` 5, nessun doppione;
  - il bank di prova è stato cancellato con il consenso dell'utente (`DELETE /banks/hsmod-prova-import` → 200).
- **Non provato:**
  - la durata del ripristino del core (29,4 MB): l'attesa di 10 minuti può non bastare;
  - il ripristino senza `target_bank_id`: il contratto dice che il server usa il bank dell'archivio; se usasse il bank
    del percorso, quel bank esiste e il server rifiuta con 400, quindi il ripristino non scrive comunque in un bank che
    esiste;
  - se l'unione sostituisce il contenuto dei mental model e delle pagine già presenti nel bank: nella prova erano
    uguali;
  - le chiamate minime ai quattro servizi: nessuna chiave è stata provata oggi; il costo atteso è zero per OpenAI e
    Anthropic (lettura del modello) e una frazione di centesimo per Voyage e TypeSafe.
- **Da provare nella prima issue:**
  - `curl` di MSYS2 sul PC con `--remove-on-error` (7.83 o più recente) e con i percorsi Windows in `-o` e `-F`;
  - che il gestore di `command.run` possa aspettare fino a 10 minuti con Claude Code usabile (spec dei comandi, Note);
  - che il modello non possa lanciare da solo i comandi registrati: `/hindsight-import` scrive un bank.
- **Decisioni dell'utente del 2026-11-15:** punti di test (core con `bun test`, mod con `claude plugin test`);
  diagnostica in sola lettura; prova delle chiavi con una chiamata minima vera; sei controlli corretti con il bank del
  progetto (ADR 0027); export e import nativi; regole della scelta del bank (ADR 0028); prova di import sul server con
  la cancellazione del bank di prova.
- **Scelte dell'agente, da rivedere se servono:** nomi `/hindsight-check`, `/hindsight-export`, `/hindsight-import`;
  chiave `export_dir`; GET dei modelli per OpenAI e Anthropic; attesa di 10 minuti con un controllo ogni 2 s; bank del
  percorso per il ripristino (`core_bank` o il primo della lista); tag e `min_scores` solo sul core.
