# Spec — Fondamenta della mod `hindsight-mod`

Milestone: M2 — Foundation · Area: fondamenta · Stato: approvata (2026-10-24) · Issue: ICH-193, spec su Linear ICH-195 · ADR: 0002, 0003,
0005, 0009, 0011, 0013, 0014, 0015, 0036, 0040

Fonti: `PLAYBOOK.md` §1, §6 (M2), §7, §11, §13; `spec/00-macro.md` §4; `doc/inventario-legacy.md`
(«Matrice approvata», chiavi di config, funzioni di C, S, DBG, LCK); `doc/api/endpoints.md`;
`doc/spike-ich191.md`; `memory/reference_api-mod-verificate.md`; legacy al tag `legacy-baseline`
(Trinity `2e58aaf`): `lib/hindsight_config.py`, `lib/hindsight_secrets.py`, `lib/hindsight_debug.py`,
`hindsight.config.json`. Tipi di Claude Code 2.1.309.

Questa spec contiene i valori esatti che servono alla clean room (ADR 0003): chi sviluppa la mod non
legge il Python e lavora da qui.

## Problema

L'utente vuole portare la memoria Hindsight dagli hook Bash + Python di Trinity a una mod di Claude
Code, una funzione alla volta, senza rompere il legacy che gira oggi. Ogni funzione (knowledge page,
failcheck, recall, retain) ha bisogno degli stessi pezzi di base:

- la mod si deve caricare senza build e restare spenta finché l'utente non sceglie;
- la config deve dare gli stessi valori di oggi, senza leggere il `hindsight.config.json` di Trinity;
- un repo di terzi non deve poter decidere dove finiscono i dati;
- la mod deve scegliere lo stesso bank di oggi per ogni repo;
- le chiamate a Hindsight devono avere i tempi di oggi, anche se `$.http.fetch` non ha timeout;
- nessun segreto deve uscire dalla macchina o finire nel log;
- il log di debug deve restare fuori dal contesto del modello;
- lo stato deve sopravvivere a un reload senza perdere scritture tra sessioni parallele.

Senza una base comune ogni area rifarebbe questi pezzi a modo suo, con regole diverse.

## Soluzione

La milestone M2 consegna una mod `hindsight-mod` che si carica con `claude --plugin-dir` e non fa
ancora niente di visibile: tutte le funzioni partono `off`. La mod:

- legge `/config` e il file di override del progetto, con i default di oggi e le chiavi bloccate;
- risolve i bank di scrittura e di lettura come il legacy;
- offre un client Hindsight tipizzato e una porta HTTP con scadenza;
- redige i segreti con i pattern di oggi;
- scrive il log di debug JSONL, già redatto;
- tiene lo stato di ogni sessione in `$.store` e pulisce le sessioni chiuse.

L'utente controlla la fondamenta nel log di debug: a ogni avvio la mod registra la config effettiva
e i bank risolti. Le aree di M3 (knowledge page, failcheck, recall, retain) usano questi moduli senza
riscriverli.

## User story

1. Come utente, voglio caricare la mod con `claude --plugin-dir`, senza build e senza `package.json`, così la provo senza toccare `~/.claude/mods`.
2. Come utente, voglio che ogni funzione della mod parta `off`, così il legacy resta l'unico attivo fino al passaggio (ADR 0002).
3. Come utente, voglio scegliere `off`, `shadow` o `live` per ogni funzione in `/config`, così passo una funzione alla volta e torno indietro cambiando un valore.
4. Come utente, voglio che con `off` la funzione non faccia chiamate di rete, scritture nello store, interfaccia né righe di log, così una funzione spenta non costa niente.
5. Come utente, voglio che i default della mod siano i valori effettivi di oggi, così il comportamento non cambia senza una ADR.
6. Come utente, voglio vedere in `/config` le chiavi della mod con un titolo e una descrizione chiari, così capisco cosa cambia ogni valore.
7. Come utente, voglio inserire le chiavi di OpenAI, TypeSafe, Anthropic e Voyage in `/config` come campi `sensitive`, così finiscono nel secure storage e non in chiaro nei settings.
8. Come utente, voglio che nessuna chiave segreta compaia nel log di debug, nelle fixture o nei commit.
9. Come utente, voglio un file di override per progetto alla radice git, così un repo regola come lavora la mod per quel progetto.
10. Come utente, voglio che il file di override valga anche da una sottocartella e da un worktree del repo, così un progetto ha una sola config.
11. Come utente, voglio che un file di progetto non possa cambiare dove finiscono i dati (server, bank, cartella del log, chiavi), così un repo di terzi non può dirottare prompt e transcript.
12. Come utente, voglio che un valore non valido nel file di progetto o in `/config` lasci il valore sotto, come oggi, così un errore di battitura non rompe la mod.
13. Come utente, voglio che un file di progetto illeggibile o con JSON rotto valga come assente, e che il log di debug lo dica, così la sessione continua.
14. Come utente, voglio che una modifica al file di progetto valga dal prompt successivo, senza riavviare Claude Code.
15. Come utente, voglio che dopo `/cd` config e bank seguano la cartella dove lavora la sessione (ADR 0005).
16. Come utente, voglio che in un repo con `origin` la mod usi il bank con il nome del repo, come oggi.
17. Come utente, voglio che fuori da un repo git la mod usi il bank core, come oggi.
18. Come utente, voglio che nel repo di Trinity la mod scriva e legga il bank core `trinity-project`, come oggi, anche se il codice della mod sta in un altro repo.
19. Come utente, voglio che un altro repo chiamato `Trinity` non finisca nel bank core, così il core resta pulito.
20. Come utente, voglio che il recall legga i bank nell'ordine della config, senza doppioni, come oggi.
21. Come utente, voglio che un nome di bank con spazi, accenti o `?` diventi un segmento di URL corretto, così il bank non sparisce in silenzio.
22. Come utente, voglio che ogni chiamata a Hindsight finisca entro il suo tempo di oggi, così un server lento non blocca il prompt oltre il limite.
23. Come area recall o retain, voglio sapere se una chiamata è fallita per timeout, rete, stato HTTP o JSON non valido, così applico il ripiego di oggi.
24. Come area recall o retain, voglio che il client non lanci eccezioni, così un errore remoto non fa saltare l'hook.
25. Come sviluppatore, voglio i tipi Hindsight generati dal contratto 1.4.1, così un campo inesistente come `limit` nel recall è un errore di compilazione.
26. Come utente, voglio che i prompt e il dialogo vengano redatti con l'insieme stretto prima di uscire dalla macchina (ADR 0013).
27. Come utente, voglio che una chiave privata PEM incollata in un prompt sparisca tutta, non solo la riga `BEGIN`.
28. Tolta dall'ADR 0031: il retain non calcola gli esiti dei comandi, quindi l'insieme largo non serve.
29. Come utente, voglio un log di debug JSONL con un evento per riga, così lo leggo con Nushell come oggi.
30. Come utente, voglio che il log di debug non entri mai nel contesto del modello (ADR 0009).
31. Come utente, voglio che il log di debug contenga solo testi già redatti (ADR 0013).
32. Come utente, voglio che un errore del log di debug (permessi, disco pieno) non rompa mai un hook.
33. Come utente, voglio che due sessioni in parallelo non si cancellino a vicenda righe del log o stato.
34. Come area recall o retain, voglio salvare lo stato di una sessione in chiavi di `$.store` con il prefisso della sessione, così due sessioni non si sovrascrivono (ADR 0011).
35. Come area retain, voglio che due scritture della stessa chiave nella stessa sessione vadano in serie, così un gate che finisce insieme a un altro non perde dati.
36. Come utente, voglio che dopo `/clear` la nuova sessione abbia il suo stato, anche senza `session.start`.
37. Come utente, voglio che a fine sessione la mod cancelli lo stato della sessione, così lo store non cresce.
38. Come utente, voglio che dopo un crash una sessione successiva cancelli lo stato rimasto e mi avvisi delle domande perse (ADR 0007, ADR 0011).
39. Come utente, voglio che in `claude -p` e nei subagenti la mod non scriva niente nello store (ADR 0006).
40. Come sviluppatore, voglio un core senza import di `claude-code`, dietro porte, così lo provo con `bun test` e resiste ai cambi dell'API delle mod.
41. Come sviluppatore, voglio un solo comando, `mise run test-mod`, che lancia test, typecheck e `claude plugin validate`.
42. Come sviluppatore, voglio una regola `deny` che mi impedisca di leggere il Python del legacy, sui percorsi del PC e della VPS (ADR 0003).
43. Come revisore, voglio che nessun test usi la rete, il server Hindsight, lo store vero o il log di debug vero.
44. Come utente, voglio un task `mise run install-memory-mod` che collega la mod in `~/.claude/mods`, da usare solo dallo shadow in poi.

## Decisioni di implementazione

### 1. Moduli e confini

- Un solo modulo di hook, dichiarato nel manifest, è l'unico punto che conosce `$`. Contiene gli
  adapter delle porte su `$` e i gestori degli eventi.
- Il core è logica pura: nessun import di `claude-code`, nessun accesso a `$`. Riceve le porte.
- Porte del primo rilascio: `HttpPort` (fetch con scadenza), `StorePort` (`get`, `set`, `delete`,
  `keys`; da ICH-676 anche `getVersioned`, `setIf` e `deleteIf`, ADR 0036, che chiedono Claude Code 2.1.335 o
  successivo: su una versione senza `version` nella lettura rifiutano il consumo di una domanda e, da ICH-677, la
  scrittura del conteggio e la raccolta delle domande perse, spec UI §11), `ClockPort` (`now`, `sleep`, `after`, `every`), `FsPort` (`read`, `write`, `stat`,
  `exists`), `SessionPort` (`id`, `root`, `cwd`, `repo`, `surfaces`). Niente `ModelPort`: gate e
  filtro usano `$.http.fetch` (ADR 0014). Niente `EnvPort`: la mod non legge l'ambiente (ADR 0005).
- Moduli del core: config, risoluzione dei bank, client Hindsight, redazione, log di debug, stato
  di sessione. I client di OpenAI, Anthropic, TypeSafe e Voyage li portano le spec di retain e
  recall, sopra `HttpPort`.

### 2. Gestori degli eventi in M2

Con tutte le funzioni `off`, i gestori fanno solo il lavoro della fondamenta e chiamano sempre
`next(e)` senza cambiare l'evento:

| Evento | Cosa fa la fondamenta |
|---|---|
| `session.start` | legge la config effettiva; risolve i bank; se la sessione è interattiva, crea lo stato della sessione e pulisce le sessioni morte (§9); scrive gli eventi `config` e `bank` nel log |
| `prompt.submit`, `turn.complete` | se l'id di sessione è nuovo (dopo `/clear`), fa quello che fa `session.start`; se file di progetto o radice sono cambiati, rilegge la config e ririsolve i bank; nel loop principale vale come battito se quello nello store ha più di 60 s (§9); a `prompt.submit` cerca le sessioni morte, al massimo una volta al minuto (§9) |
| `session.end` | svuota il buffer del log, subito e fuori dalla coda dei gestori; cancella le chiavi della sessione (§9); aspetta un gestore precedente ancora al lavoro al massimo 0,5 s (§9) |

`session.start` si ripete a ogni reload della mod: lo stato di una sessione già nota resta com'è.

### 3. Config: fonti e precedenza

- **Fonti, dalla più debole:** default della mod → `/config` (`userConfig`) → file di override del
  progetto. Il file vince su `/config`, tranne le chiavi bloccate (§4). Come oggi (C:339-369).
- **Niente** `hindsight.config.json` di Trinity, niente variabili d'ambiente (`HS_CFG_*`,
  `HINDSIGHT_API_URL`, `HS_RETAIN_EVERY_N`, `HS_CONFIG_FILE`, `API_URL`), niente `api_url` (ADR 0005;
  inventario, punto 7).
- **File di override:** si chiama `hindsight-mod.json` e sta alla radice git, cioè il campo `root`
  di `$.session.repo()`; in un worktree vale la radice del working tree principale. Fuori da un repo
  git sta in `$.session.root()`. Nome diverso da `hindsight.config.json`, così il legacy non lo
  legge.
- **Quando si rilegge:** a ogni `prompt.submit` e `turn.complete` la mod controlla con `$.fs.stat`
  se `mtimeMs` o `size` del file sono cambiati, o se è cambiata la radice; solo allora rilegge il
  file. Un cambio in `/config` ricarica la mod (comportamento di Claude Code).
- **Regole di lettura del file** (come `_merge_json`, C:339-369):
  - un file assente, illeggibile, con JSON non valido o con una radice che non è un oggetto vale
    come assente, con un evento `config` nel log che dice il motivo;
  - una chiave sconosciuta si ignora;
  - un valore `null` lascia il valore sotto;
  - un valore non valido (§5) si ignora e lascia il valore sotto;
  - ogni chiave ignorata finisce nell'evento `config` con il motivo: `unknown`, `blocked`, `invalid`,
    `raise_not_allowed`.
- **`userConfig` non ha oggetti:** Claude Code accetta solo stringhe, numeri, booleani e liste di
  stringhe (`PluginOptions`). Il blocco `bank` del legacy e il config del consenso dell'ADR 0006
  diventano campi singoli (§5). Le liste usano campi con `multiple: true`; questo campo è letto dal
  binario e non dai tipi, quindi la prima issue lo prova. Se non funziona, la lista diventa una
  stringa con valori separati da virgola, come accettava `_cast` del legacy.
- **Campi numerici senza valore** (`null` nel legacy, cioè disattivo): campo `number` senza
  `default`. Se `/config` non permette di svuotare un campo numerico già impostato, il campo diventa
  stringa, con la stringa vuota per «disattivo». Provato in ICH-246 (Claude Code 2.1.331): `/config` non svuota un
  campo numerico già impostato, quindi le chiavi «numero o vuoto» hanno un campo stringa. Il testo vuoto vale
  «disattivo», un testo numerico o un numero vale la soglia, un altro testo è `invalid`; la regola vale anche nel file
  del progetto (decisione dell'utente del 2026-11-24).

### 4. Chiavi bloccate per il file di progetto

Un file di progetto regola come lavora la mod, non dove finiscono i dati. Le chiavi bloccate della
mod (ADR 0005 chiede alla spec l'elenco esatto):

- il blocco dei bank: `api_base`, `core_bank`, `retain_bank`, `recall_banks`, `core_repo`;
- `debug_log_dir`, al posto di `debug_log_file`;
- `mental_model_inject_banks`;
- al contrario, `mental_models` vale solo nel file di progetto, perché `/config` non ha oggetti (§3): da `/config` si
  ignora con il motivo `blocked` (ADR 0040);
- le chiavi segrete: `openai_api_key`, `typesafe_api_key`, `anthropic_api_key`, `voyage_api_key`.
  Con la sua chiave OpenAI, un repo di terzi vedrebbe nel suo account le richieste del gate;
- i flag delle funzioni (§6), **solo in salita**: un file di progetto può abbassare un flag
  (`live` → `shadow` → `off`), mai alzarlo. Un valore più alto si ignora con il motivo
  `raise_not_allowed`. **Decisione dell'utente del 2026-10-24 (D1)**; scartati i flag bloccati del
  tutto e i flag liberi come i `*_enabled` di oggi, che permetterebbero a un repo di accendere il
  retain della mod mentre gira il legacy.

Rispetto al legacy (`PROJECT_BLOCKED_KEYS` = `api_url`, `recall_pending_dir`, `debug_log_file`,
`bank`, `mental_model_inject_banks`): `api_url` e `recall_pending_dir` non esistono più; si
aggiungono le chiavi segrete e i flag, che nel legacy non erano chiavi di config.

### 5. Catalogo delle chiavi del primo rilascio

Default = valore effettivo di oggi (`DEFAULTS` del legacy più `hindsight.config.json` di Trinity al
tag), salvo le due ADR indicate. «Area» dice quale spec usa la chiave; il campo nel manifest lo
aggiunge la issue che porta l'area. Nomi uguali al legacy dove la chiave esiste già.

| Chiave | Default | Valori validi | Progetto | Area |
|---|---|---|---|---|
| `knowledge_page_mode` | `off` | `off`, `shadow`, `live` | solo verso il basso | fondamenta |
| `failcheck_mode` | `off` | come sopra | solo verso il basso | fondamenta |
| `recall_mode` | `off` | come sopra | solo verso il basso | fondamenta |
| `retain_mode` | `off` | come sopra | solo verso il basso | fondamenta |
| `api_base` | `http://127.0.0.1:8888/v1/default` | stringa non vuota | bloccata | fondamenta |
| `core_bank` | `trinity-project` | stringa non vuota, non `.` né `..` (§7) | bloccata | fondamenta |
| `retain_bank` | `auto` | `auto`, `core` o un nome, non `.` né `..` (§7) | bloccata | fondamenta |
| `recall_banks` | `auto`, `core` | lista di `auto`, `core` o nomi, non `.` né `..` (§7) | bloccata | fondamenta |
| `core_repo` | `github.com/ichelema/trinity` | identità di un repo (§7) | bloccata | fondamenta |
| `debug_log_enabled` | `true` | booleano | sì | fondamenta |
| `debug_log_dir` | vuoto = cartella `logs` nella radice della mod | percorso | bloccata | fondamenta |
| `openai_api_key` | vuoto, `sensitive` | stringa | bloccata | retain (gate) |
| `typesafe_api_key` | vuoto, `sensitive` | stringa | bloccata | retain (Jev) |
| `anthropic_api_key` | vuoto, `sensitive` | stringa | bloccata | recall (filtro) |
| `voyage_api_key` | vuoto, `sensitive` | stringa | bloccata | recall (multi-bank) |
| `mental_models_inject_ids` | `user-profile`, `project-conventions` | lista di stringhe, non `.` né `..` (§7) | sì | knowledge page |
| `mental_models_inject_max_chars` | `9500` | numero | sì | knowledge page |
| `mental_model_inject_banks` | `auto` (ADR 0040) | lista come `recall_banks` | bloccata | knowledge page |
| `mental_models` | vuota | lista di oggetti (spec dei comandi §3) | solo nel file di progetto | knowledge page (ADR 0040), comandi |
| `failcheck_window_hours` | `24` | numero | sì | failcheck |
| `failcheck_timeout` | `3` | numero | sì | failcheck |
| `failcheck_page_limit` | `100` | numero | sì | failcheck |
| `recall_budget` | `mid` | `low`, `mid`, `high` | sì | recall |
| `recall_max_tokens` | `2048` | numero | sì | recall |
| `recall_max_results` | `3` | numero | sì | recall |
| `recall_max_results_multibank` | `5` | numero o vuoto | sì | recall |
| `recall_per_bank_candidates` | `6` | numero | sì | recall |
| `recall_min_rerank_score` | `0.6` | numero o vuoto | sì | recall |
| `recall_min_semantic` | vuoto | numero o vuoto | sì | recall |
| `recall_min_keyword` | vuoto | numero o vuoto | sì | recall |
| `recall_min_reranker` | `0.45` | numero o vuoto | sì | recall |
| `recall_min_final` | vuoto | numero o vuoto | sì | recall |
| `recall_types` | `observation`, `world`, `experience` | lista di `world`, `experience`, `observation` | sì | recall |
| `recall_include_entities` | `false` | booleano | sì | recall |
| `recall_min_prompt_chars` | `24` | numero | sì | recall |
| `recall_max_prompt_chars` | `1500` | numero | sì | recall |
| `recall_tags` | `claude-code` | lista di stringhe | sì | recall |
| `recall_tags_match` | `any` | `any`, `all`, `any_strict`, `all_strict`, `exact` | sì | recall |
| `recall_result_filter_enabled` | `true` | booleano | sì | recall |
| `recall_result_filter_model` | `claude-haiku-5-5` (ADR 0014) | stringa non vuota | sì | recall |
| `recall_result_filter_timeout` | `10` | numero > 0 | sì | recall |
| `recall_result_filter_threshold` | `0.8` | numero tra 0 e 1 | sì | recall |
| `recall_timeout` | `10` | numero > 0 | sì | recall |
| `recall_rerank_timeout` | `6` | numero > 0 | sì | recall |
| `retain_overlap_turns` | `1` | numero | sì | retain |
| `retain_tool_calls` | `false` | booleano | sì | retain |
| `retain_every_n_turns` | `3` | numero | sì | retain |
| `retain_max_files` | `15` | numero | sì | retain |
| `retain_max_cmds` | `10` | numero | sì | retain |
| `retain_window_max_chars` | `10000` | intero ≥ 30 (ADR 0032) | sì | retain |
| `retain_gate_model` | `gpt-5.6-luna` | stringa non vuota | sì | retain |
| `retain_gate_timeout` | `20` | numero > 0 | sì | retain |
| `retain_jev_enabled` | `true` | booleano | sì | retain |
| `retain_jev_threshold` | `0.49` (ADR 0015) | numero tra 0 e 1 | sì | retain |
| `retain_jev_timeout` | `5` | numero > 0 | sì | retain |
| `consent_recall_high` | `use` | `use`, `ask` | sì | consenso (ADR 0006) |
| `consent_recall_medium` | `ask` | `ask`, `use`, `drop` | sì | consenso |
| `consent_retain_sure` | `save` | `save`, `ask` | sì | consenso |
| `consent_retain_uncertain` | `ask` | `ask`, `drop` | sì | consenso |
| `consent_invalidate_contradicted` | `ask` | `ask`, `keep` | sì | consenso |

**Validità** (come `_valid_override`, C:310-328, più il controllo del tipo):

- timeout (`recall_result_filter_timeout`, `recall_timeout`, `recall_rerank_timeout`,
  `retain_gate_timeout`, `retain_jev_timeout`): numero finito, non booleano, maggiore di 0;
- `retain_window_max_chars`: intero maggiore o uguale a 30 (ADR 0032, più stretto del legacy);
- soglie (`recall_result_filter_threshold`, `retain_jev_threshold`): numero tra 0 e 1, estremi
  compresi;
- modelli (`recall_result_filter_model`, `retain_gate_model`): stringa non vuota dopo il trim;
- campi con valori elencati: uno dei valori della colonna;
- **in più rispetto al legacy:** ogni valore del file di progetto deve avere il tipo del default
  (numero, booleano, stringa, lista di stringhe). Il legacy accettava qualsiasi tipo per le altre
  chiavi e poi falliva più avanti; il controllo è un meccanismo, non cambia la logica.

**Chiavi del legacy che non entrano:**

- tolte (inventario, «REPLACE e REMOVE»): `api_url`, `recall_pending_dir`, `recall_pending_ttl`
  (ADR 0007), `recall_debug_in_context` e `retain_debug_in_context` (ADR 0009);
- sostituite dai flag (§6): `recall_enabled`, `retain_enabled`, `failcheck_enabled`,
  `mental_models_inject_on_start`;
- sostituita: `debug_log_file` da `debug_log_dir` (§10);
- con gli strumenti, dopo il retain (ADR 0004): `promote_model`, `reflect_budget`,
  `reflect_max_tokens`, `mental_model_max_tokens`, `knowledge_pages`,
  `retain_mission`, `reflect_mission`, `observations_mission`, `bank.promote_exclude_banks`.

### 6. Flag delle funzioni

- Quattro flag del primo rilascio: `knowledge_page_mode`, `failcheck_mode`, `recall_mode`,
  `retain_mode`, ognuno `off | shadow | live`, default `off` (ADR 0002). Gli strumenti avranno i
  loro flag quando passano.
- Sostituiscono `recall_enabled`, `retain_enabled`, `failcheck_enabled` e
  `mental_models_inject_on_start`: `off` vale come `false` di oggi. Il default è `off` anche per
  failcheck e knowledge page, che oggi sono accesi nel legacy: fino al passaggio li fa il legacy, e
  i due non devono girare insieme.
- `off`: i gestori della funzione chiamano `next(e)` e basta.
- `shadow`: la funzione calcola sugli stessi eventi e scrive il risultato nel log di debug, senza
  scritture su Hindsight, senza contesto iniettato e senza domande. I dettagli li dà la spec di
  ogni area (`PLAYBOOK.md` §12).
- `live`: la funzione lavora per intero.

### 7. Risoluzione dei bank

Stessa logica del legacy (`resolve_bank`, `bank_url`, `retain_bank_url`, `recall_bank_urls`,
C:488-577); meccanismo nuovo per leggere il repo.

- **Nome → bank:** nome con trim; vuoto o `core` → `core_bank`; un nome diverso da `auto` → il nome
  stesso; `auto` → regola qui sotto.
- **`auto`:**
  1. `$.session.repo()` restituisce `null` (fuori da git) → `core_bank`;
  2. `$.session.repo()` rifiuta → `core_bank` per questo evento, senza memoria del risultato, con un
     evento `bank` nel log (nel legacy: «git muto»);
  3. slug: se `remote` non è vuoto, l'ultimo pezzo di `remote` senza `/` finale, diviso su `/` e
     `:`, senza `.git` finale; se lo slug è vuoto, `.` o `..` (ADR 0029), il nome della cartella
     `root`;
  4. se l'identità di `remote` (sotto) è uguale all'identità di `core_repo` → `core_bank`;
  5. altrimenti → lo slug.
- **Identità di un remote** (`_remote_identity`, C:395-414), da copiare alla lettera:
  1. trim, poi togli i `/` finali; vuoto → stringa vuota;
  2. togli `.git` finale;
  3. forma SCP `^[^@/]+@([^:/]+):(.+)$` → host = gruppo 1, percorso = gruppo 2;
  4. altrimenti forma URL `^(?:https?|ssh|git)://(?:[^@/]+@)?([^/]+)/(.+)$` → host = gruppo 1 senza
     `:porta`, percorso = gruppo 2;
  5. altrimenti → tutta la stringa in minuscolo;
  6. risultato: `<host in minuscolo>/<percorso in minuscolo>`.
- **Guardia del core:** il legacy confronta il repo di lavoro con il repo che contiene il codice
  degli hook, cioè Trinity. La mod sta in un altro repo, quindi la guardia legge `core_repo`
  (default `github.com/ichelema/trinity`, l'identità di `git@github.com:ichelema/Trinity.git`). Se
  `core_repo` è vuoto, la guardia non scatta, come nel legacy senza `origin`. Logica uguale,
  meccanismo nuovo.
- **Bank di scrittura:** `retain_bank`, vuoto → `core`, risolto come sopra.
- **Bank di lettura:** `recall_banks`, lista vuota → `core`; ogni nome risolto; via i nomi vuoti e
  i doppioni, nell'ordine; lista finale vuota → solo il core.
- **URL del bank:** `api_base` senza `/` finali + `/banks/` + nome codificato. La codifica tiene
  solo `A-Z a-z 0-9 - . _ ~` e scrive ogni altro byte UTF-8 come `%XX` maiuscolo (come
  `urllib.parse.quote(nome, safe="")`). Non è `encodeURIComponent`, che lascia `! ' ( ) *`.
- **Nomi `.` e `..` (ADR 0029):** un parser URL toglie questi segmenti, anche scritti `%2E`, e la
  richiesta non arriva al bank. In `core_bank`, `retain_bank`, `recall_banks`,
  `mental_model_inject_banks` e `mental_models_inject_ids` un nome così non è un valore valido (§3);
  una lista che lo contiene si ignora intera. Tra le voci di `mental_models` si salta invece solo quella con un id così
  (ADR 0040). Conta il nome come va nell'URL: dopo il trim per
  `retain_bank` e per le due liste di bank, alla lettera per `core_bank` e per gli id. Uno slug `.`
  o `..` vale come uno slug vuoto (regola di `auto`, punto 3). Un nome di cartella `.` o `..`
  (radice non canonica) non è un nome: `auto` vale `core_bank`, come per la radice di un volume. Un nome che arriva
  da un'altra fonte (argomenti dei comandi, modello, `GET /banks`) lo ferma il client (§8, ICH-555).
- **Cartella:** `$.session.repo()` segue la cartella della sessione, anche dopo `/cd` (ADR 0005).
- **Differenze di meccanismo, senza ADR:**
  - niente `git` lanciato dalla mod e niente cache dello slug: lo dà `$.session.repo()`;
  - `remote` preferisce l'URL di push, il legacy legge `remote.origin.url`; sono diversi solo con un
    `pushurl` configurato a parte;
  - in un worktree senza `origin` il nome di ripiego è quello del working tree principale, mentre il
    legacy usava la cartella del worktree.

### 8. Client Hindsight e porta HTTP

- **Tipi:** solo quelli generati dal contratto 1.4.1 (`doc/api/hindsight-api-1.4.1.d.ts`), copiati
  uguali nella mod. I body si ricavano da `paths[...]['requestBody']`. Mai tipi scritti a mano.
- **Porta HTTP con scadenza:** ogni chiamata corre in gara con `$.clock.sleep` del suo timeout,
  perché `$.http.fetch` non ha né timeout né `signal` (ADR 0010). La richiesta che perde resta in
  volo fino a 30 s. La porta non lancia mai eccezioni e restituisce:

  ```ts
  // forma del risultato (decisione, non codice da copiare)
  type HttpEsito =
    | { ok: true; status: number; text: string; ms: number }
    | { ok: false; kind: 'timeout' | 'network' | 'http'; status?: number; text?: string; ms: number }
  ```

  La spec dei tool MCP (§1) aggiunge `headers` agli esiti con una risposta, quando passano i tool.

- **Client Hindsight:** sopra la porta, con `Content-Type: application/json` sui body e nessuna
  autenticazione. Aggiunge `kind: 'json'` per un corpo 2xx che non è JSON valido. Riceve l'URL del
  bank già risolto (§7), il metodo, il percorso tipizzato e il timeout.
- **Nomi `.` e `..` nel percorso (ADR 0029, ICH-555):** se l'ultimo segmento dell'URL del bank o un parametro di
  percorso vale `.` o `..`, il client non fa la richiesta e restituisce `kind: 'invalid'` («nome non valido»), senza
  `status`. Vale qualunque sia la fonte del nome; chi chiama lo tratta come gli altri errori della richiesta.
- **Endpoint del primo rilascio** (`doc/api/endpoints.md`); ogni area aggiunge il suo:

  | Endpoint | Metodo | Timeout di oggi | Area |
  |---|---|---|---|
  | `/memories/recall` | POST | `recall_timeout` (10 s) | recall; candidati del gate nel retain |
  | `/memories` | POST | 10 s | retain |
  | `/memories/list?document_id=…&state=valid` | GET | come il recall dei candidati | retain |
  | `/memories/{id}` | PATCH | 10 s | retain (ritiro) |
  | `/mental-models/{id}?detail=content` | GET | come oggi in MM | knowledge page |
  | `/operations?status=failed` | GET | `failcheck_timeout` (3 s) | failcheck |

  Payload e timeout esatti di ogni endpoint stanno nella spec della sua area.

### 9. Stato di sessione in `$.store`

Regole dell'ADR 0011, rese concrete (con le operazioni condizionali dell'ADR 0036):

- **Prefisso:** ogni chiave di una sessione comincia con `s:<sessionId>:`. Le domande di consenso
  sono chiavi della sessione (`s:<sessionId>:q:<id>`), così la pulizia è una sola. Niente liste
  condivise tra sessioni.
- **Scheda della sessione:** `s:<sessionId>:meta` = `{ startedAt, seenAt, root }`, scritta per
  prima, prima di ogni altra chiave della sessione. Una scheda nuova prende `startedAt` da
  `$.session.usage().startedAt` (ICH-573): il lancio, il momento del `/clear` che ha aperto la
  sessione, con `--resume` il primo inizio della sessione (decisione dell'utente del 2026-11-22); un
  reload non lo cambia. Se la chiamata rifiuta o il valore non è una data, vale l'ora dell'evento.
  `seenAt` è l'ora dell'evento. Una scheda valida già nello store resta com'è.
- **Solo sessioni interattive:** la mod crea lo stato solo se `$.session.surfaces()` non è vuoto e il
  turno non ha `agentId`. In `claude -p` e nei subagenti la mod non scrive niente nello store
  (ADR 0006).
- **Nascita:** al primo evento con un id sconosciuto (`session.start`, oppure `prompt.submit` dopo
  `/clear`). La mod scrive `session_start` nel log, tranne quando la sessione è già aperta:
  - una scheda valida e viva vuol dire un reload della mod: niente `session_start`;
  - senza scheda nello store letto (per esempio la sua scrittura alla nascita è stata rifiutata con
    lo store pieno, poi la mod si è ricaricata) la mod legge l'ultimo file del log della sessione,
    con le continuazioni (§10). Se, dal fondo, trova un rifiuto della scrittura della scheda
    (`store_error` con `op` `set` sulla chiave `s:<sessionId>:meta`, che la mod scrive alla nascita
    e a ogni battito rifiutato) prima di un `session_start` o di un `session_end`, la sessione è
    ancora aperta: niente `session_start` (ICH-587). Altrimenti `session_start`. Così una sessione
    finita senza `session_end` e senza scheda, poi ripresa con `--resume`, riceve `session_start`:
    un reload seguito da `/exit` senza eventi, la sessione vecchia di un `/clear` chiusa dopo il
    primo evento della nuova, un crash con la scheda tolta dalla ricerca di un'altra sessione
    (decisione dell'utente del 2026-11-22, dopo la review: scartate la riga di chiusura scritta da
    un'altra sessione, che rompe «due sessioni non scrivono mai lo stesso file» del §10, e
    l'ultima riga diversa da `session_end` come segno di sessione aperta). Con il file assente o
    illeggibile, con un'ultima riga che non è un evento, o con il log spento (nessuna lettura),
    `session_start`. La mod legge il file solo qui, mai a ogni evento. `usage().startedAt` da solo
    non basta: un inizio vecchio vale sia per un reload sia per un `/clear` seguito da un prompt
    tardivo;
  - la scheda di un processo morto vale come sessione chiusa (sotto, «Sessioni morte»);
  - senza una lettura riuscita dello store (sessione senza interfaccia, anche quando il primo
    evento è il turno di un subagente, e lettura rifiutata) `session_start` come prima e nessuna
    lettura del log (decisione dell'utente del 2026-11-22): in `claude -p` nessuna
    lettura in più, e una scheda morta che la mod non legge non passa per una sessione aperta.
    Quindi il reload senza interfaccia (ICH-572) e il reload con lo store illeggibile tengono un
    secondo `session_start`;
  - limiti noti: una sessione con la scheda rifiutata, finita senza `session_end` (crash, reload e
    `/exit` senza eventi) e poi ripresa con `--resume`, non riceve un nuovo `session_start`. Vale
    anche se un battito dopo ha riscritto la scheda: il log segna i rifiuti, non le scritture
    riuscite, e dopo un crash la scheda la toglie la ricerca di un'altra sessione. Un
    reload appena dopo il passaggio a un file di continuazione, prima del battito dopo, può non
    trovare il rifiuto nell'ultimo file: allora il secondo `session_start` resta.
- **Scritture in serie:** dentro la sessione le scritture sulla stessa chiave passano da una coda
  per chiave. Dopo un reload la coda riparte vuota.
- **Operazioni condizionali (ADR 0036):** dove la mod legge una chiave e poi la cancella o la
  riscrive, e un altro processo o un'altra istanza della mod può scrivere la stessa chiave in mezzo,
  la lettura è versionata e la scrittura o la cancellazione è condizionale. Una condizione che non
  regge vale come «un altro ha scritto la chiave»; la versione è un gettone. Oggi: il consumo di una
  domanda (ICH-676) e, per le chiavi `ui:lost:`, la scrittura del conteggio e la cancellazione della
  raccolta (ICH-677, spec UI §11).
- **Fine sessione:** a `session.end` la mod cancella tutte le chiavi `s:<sessionId>:`. Il tempo a
  disposizione è 1,5 s in tutto (spike ICH-191: 60 KB in 2–6 ms). Dopo `/clear` l'evento della
  sessione nuova può arrivare prima di `session.end` della vecchia: da quell'evento lo stato della
  vecchia non scrive più, e `session.end` aspetta le scritture già in volo (un battito), al massimo
  1 s e mai oltre la scadenza qui sotto, prima di cancellare le chiavi (ICH-579). Lo stesso vale per lo stato che la mod lascia a un
  reload. Una scheda scritta dopo la scadenza la toglie la ricerca delle sessioni morte. Se l'interfaccia non salva
  il conteggio delle domande perse, le chiavi restano, e la mod riscrive la scheda con un `seenAt` più vecchio di 10
  minuti: la nascita dello stesso id (`claude --resume`) e la ricerca la trattano subito come un processo morto
  (spec UI §11, ICH-653, decisione dell'utente del 2026-12-07). Dopo un `session.end` così, `seenAt` non è più l'ora
  dell'ultimo battito.
- **Fine sessione dietro un gestore fermo (ICH-543, decisione dell'utente del 2026-11-21):** i
  gestori lavorano uno alla volta, e il limite di 1,5 s di `session.end` scorre anche durante le
  attese `$` (tipi 2.1.330). Quindi `session.end` scrive subito nel file il buffer del log, fuori
  dalla coda, e aspetta la coda al massimo 0,5 s. Se la chiusura non è partita, `session.end`
  finisce senza di lei: la chiusura resta in coda e gira quando il gestore fermo finisce (dopo
  `/clear`). Con `/exit` non gira più: nel log manca `session_end`, e la scheda la toglie la
  ricerca delle sessioni morte, che la conta come sessione morta. Scartata la chiusura subito fuori
  dalla coda: apriva gare con la nascita dello stato, il battito e il log a ogni attesa dei gestori.
  Non provato dal vivo: la chiusura rimandata usa il `$` di `session.end`, e dopo i 1,5 s della
  catena Claude Code può rifiutarne le chiamate. In quel caso, dopo `/clear`, le chiavi della
  sessione restano nello store e la scheda la toglie la ricerca delle sessioni morte.
- **Scadenza condivisa di `session.end` (ICH-571, decisione dell'utente del 2026-11-21):** lo
  store esegue le `delete` una alla volta e ognuna riscrive il file intero. Misura dal vivo sulla
  VPS (2.1.330, `spike/ich-571/`): con lo store piccolo circa 1 ms per `delete`; a 3,9 MiB 6–14 ms,
  con punte di una sola `delete` vicine a 1 s, e 200 `delete` in 4,1 s. In parallelo non costano
  meno. Con 200 chiavi a 3,9 MiB Claude Code taglia la catena dopo circa 90 `delete`: le altre
  chiavi restano con la scheda, e nel log mancano `store_error` e `session_end`. Quindi:
  - all'inizio di `session.end` la mod legge l'ora con `$.clock.now()` e fissa la scadenza 1 s
    dopo. `next.budget.remainingMs` non serve: resta fermo durante le chiamate `$` (provato dal
    vivo);
  - l'attesa della coda, l'attesa delle scritture in volo e le `delete` finiscono entro la
    scadenza. Il resto dei 1,5 s resta a `store_error`, `session_end` e `next(e)`;
  - prima di ogni `delete`, scheda compresa, la mod legge l'ora: dopo la scadenza non ne avvia
    altre. Le chiavi rimaste tengono la scheda, e le toglie la ricerca delle sessioni morte. Nel
    log va una riga `store_error` con `op` `delete`, chiave `s:<sessionId>:*` ed errore
    `deadline: <n> keys left`. Un orologio che rifiuta vale come scadenza passata;
  - anche una chiusura partita dopo la fine di `session.end` (dietro un gestore fermo, dopo
    `/clear`) trova la scadenza passata e non cancella niente. Scartata la chiusura tardiva senza
    scadenza: con 200 chiavi a 4 MiB fermerebbe per circa 4 s gli eventi della sessione nuova;
  - limite noto: una `delete` già partita non si ferma, quindi una `delete` lenta subito prima
    della scadenza può sforare lo stesso i 1,5 s.
- **Sessioni morte (crash, terminale chiuso): decisione dell'utente del 2026-10-24 (D3).** Scartata
  la soglia di 24 ore dall'ultimo evento senza battito: avviso solo il giorno dopo, e domande perse
  per una sessione viva ma ferma.
  - ogni sessione interattiva aggiorna `seenAt` ogni 60 s con `$.clock.every` (il battito), e
    riavvia il battito dopo un reload;
  - anche un evento del loop principale (`prompt.submit`, `turn.complete`) vale come battito, se
    il battito nello store ha più di 60 s: un periodo di `$.clock.every` rifiutato chiude
    l'intervallo senza errore (ICH-578). Limite noto: con l'intervallo chiuso, una sessione senza
    `prompt.submit` né `turn.complete` del loop principale per più di 10 minuti vale come morta,
    anche durante un turno lungo (i turni dei subagenti non battono);
  - una sessione con `seenAt` più vecchio di 10 minuti è morta;
  - a `session.start` e a ogni `prompt.submit`, al massimo una volta al minuto, la mod cerca le
    sessioni morte, conta le loro domande aperte, passa il conteggio all'interfaccia per l'avviso
    (ADR 0007; il testo lo dà la spec del consenso) e poi cancella le loro chiavi. Se l'interfaccia
    non salva il conteggio, le chiavi di quella sessione restano e la ricerca dopo riprova (review
    di ICH-264: prima la mod cancellava, e un rifiuto dello store perdeva l'avviso). Alla nascita
    dello stesso id no (voce sotto);
  - limite noto, solo sul PC: dopo la sospensione, una sessione nuova aperta nel primo minuto può
    scambiare per morte le sessioni vive, prima del loro primo battito;
  - una chiave `s:<id>:` senza scheda vale come orfana e si cancella;
  - alla nascita, una scheda dello stesso id con `seenAt` più vecchio di 10 minuti è di un processo
    morto (`claude --resume` dopo un crash): la mod conta e cancella le sue chiavi come per una
    sessione morta, scrive una scheda nuova e `session_start` (decisione dell'utente del 2026-11-21,
    ICH-241). Se l'interfaccia non salva il conteggio, la mod cancella lo stesso, poi riprova il
    conteggio, e un rifiuto rimasto torna all'interfaccia, che lo riprova più tardi: la sessione ha lo
    stato, tranne con una `delete` rifiutata (spec UI §11, ICH-653, decisione dell'utente del
    2026-12-07);
  - evento `store_sweep` nel log, con il numero di sessioni e di chiavi cancellate.
- **Errori dello store:** una `set` o `delete` che rifiuta (per esempio lo store pieno, 4 MiB per
  tutte le sessioni) non rompe l'hook: l'esito torna a chi ha chiamato e va nel log.
  A `session.end` senza la sessione corrente dell'id (reload e subito `/exit`, sessione lasciata da
  `/clear`) gli errori della pulizia vanno nel file della sessione di quell'id, solo se ci sono
  (ICH-570). La data del file viene dalla scheda, che una pulizia con errori lascia nello store;
  senza scheda vale `$.session.usage().startedAt` se l'id è ancora quello di `$.session.id()`
  (dopo `/clear` lo è fino a `session.end`, provato dal vivo con 2.1.330), altrimenti l'ora
  dell'evento. Il log rispetta `debug_log_enabled` di
  `/config` e del file del progetto, e finisce al massimo 300 ms dopo la scadenza di 1 s: il resto
  dei 1,5 s resta a `next(e)`.

### 10. Log di debug

Stessi contenuti di oggi, nel log della mod e mai nel contesto (ADR 0009), già redatti (ADR 0013).

- **Formato:** JSONL, un evento per riga, UTF-8 senza escape dei caratteri non ASCII:
  `{"ts": "<ISO 8601 UTC con millisecondi e Z>", "event": "<nome>", ...campi}`. Il legacy scriveva
  `ts` con i microsecondi e `+00:00`; gli script di analisi leggono tutte e due le forme.
- **Acceso o spento:** `debug_log_enabled` (default `true`, come oggi). Spento → nessuna chiamata a
  `$.fs`.
- **Ascoltatore** (ICH-265, spec UI §1 e §12): il log passa ogni evento all'Inspector, anche spento, dopo averlo messo nel
  buffer. L'evento è riletto dalla riga del file, quindi ha la stessa redazione. Un errore dell'ascoltatore si ignora.
- **Mai un'eccezione:** ogni errore del log si ignora, come oggi (DBG:43-62).
- **Redazione centrale:** prima di entrare nel buffer, ogni stringa dell'evento passa da `redact`
  (§11). Le chiavi `sensitive` non entrano mai: l'evento `config` dice solo `set` o `unset`.
- **Eventi della fondamenta:**
  - `config`: file di progetto letto o no (e perché), chiavi applicate, chiavi ignorate con il
    motivo, flag effettivi;
  - `bank`: bank di scrittura e di lettura risolti, slug e identità;
  - `session_start`, `session_end`;
  - `store_sweep`.

  Gli eventi di recall, retain, knowledge page e failcheck (nomi e campi di oggi) li danno le loro
  spec.
- **File e scrittura: decisione dell'utente del 2026-10-24 (D2).** `$.fs.write` riscrive il file
  intero, non ha append né delete, e `$.fs.read` si ferma a 4 MiB. Scartato il file unico di oggi,
  dove due sessioni insieme possono perdere righe. Quindi:
  - un file per sessione: `<debug_log_dir>/hindsight-mod-<AAAA-MM-GG>-<primi 8 caratteri
    dell'id>.jsonl`, con la data UTC di inizio della sessione (`startedAt` della scheda, §9): dopo
    un `--resume` le righe nuove vanno nel file del primo inizio;
  - la mod tiene gli eventi in un buffer e scrive al più tardi dopo 1 s (`$.clock.after`) e a
    `session.end`; una scrittura legge il file, aggiunge le righe e lo riscrive;
  - oltre 3 MiB il file continua in `…-2.jsonl`, `…-3.jsonl`, sotto il limite di lettura;
  - prima di scrivere la mod somma i byte UTF-8 del file e delle righe nuove: oltre 4 MiB, il limite di `$.fs`, le
    righe vanno nel file dopo e quello corrente resta com'è. Le righe del buffer restano insieme; solo se insieme
    superano 4 MiB la mod le scrive a gruppi di righe consecutive, ognuno entro il limite, e un errore di scrittura perde
    solo il suo gruppo (ICH-546);
  - quando c'è una continuazione, i file prima non ricevono più righe, nemmeno dopo un reload;
  - una riga che da sola supera 4 MiB non entra in nessun file: al suo posto la mod scrive
    `{"ts","event","too_large"}`, con i byte della riga intera (decisione dell'utente del 2026-12-24);
  - due sessioni non scrivono mai lo stesso file, quindi non si perdono righe;
  - la mod non cancella i file vecchi, perché `$.fs` non ha delete;
  - un reload o un crash perdono al massimo l'ultimo secondo di eventi.
- **Dove:** `debug_log_dir`, bloccata per i progetti; vuota → cartella `logs` nella radice della mod
  (`$.plugin.root`), ignorata da git. Oggi il file sta in `<radice di Trinity>/logs/`.

### 11. Redazione dei segreti

Pattern copiati dal legacy (`lib/hindsight_secrets.py` al tag), tradotti in espressioni JavaScript.
`re.I` diventa il flag `i`; per sostituire serve anche `g`.

**Insieme stretto** (`SECRET_PATTERNS`), per dialogo, prompt del recall e debug (ADR 0013):

```text
S1  -----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----
S2  \bAuthorization\s*:\s*(?:Bearer|Basic)\s+\S+                                         flag i
S3  \b(?:api[_-]?key|access[_-]?token|auth[_-]?token|client[_-]?secret|password|passwd|pwd)\s*[:=]\s*['"]?\S{8,}   flag i
S4  \b(?:gh[pousr]_[A-Za-z0-9_]{20,}|sk-ant-[A-Za-z0-9_-]{20,}|xox[baprs]-[A-Za-z0-9-]{20,})\b
S5  \beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b
```

**Insieme largo** (`OUTCOME_SECRET_PATTERNS`, S1–S5 più W6–W11): tolto dall'ADR 0031 (decisione
dell'utente del 2026-11-28). Il legacy lo usava solo sulle righe degli esiti dei comandi, che la mod
non calcola.

**Operazioni:**

- `redact(testo)`: ogni tratto trovato da S2–S5 diventa `[REDACTED]`. Per S1 il tratto va dalla riga
  `BEGIN` fino alla riga `-----END (?:RSA |EC |OPENSSH )?PRIVATE KEY-----` compresa, o fino alla fine
  del testo se la riga `END` manca. **Decisione dell'utente del 2026-10-24 (D4)**, scritta anche
  nell'ADR 0013: il legacy non redigeva il dialogo, e «il testo trovato» per S1 sarebbe solo la
  riga `BEGIN`, con il corpo della chiave lasciato in chiaro.
- S3 legge le chiavi da destra a sinistra: ogni chiave prende il suo valore prima della chiave alla sua sinistra, e una
  chiave il cui valore arriva a un segnaposto lo comprende. Così `pwd:abcdefgh-pwd: 12345678` e
  `api_key = "password: abcdefgh"` diventano `[REDACTED]`; con la sostituzione da sinistra a destra il valore della
  seconda chiave restava in chiaro. **Decisione dell'utente del 2026-12-05, ADR 0035.** Due effetti accettati
  (ADR 0035, punti 3 e 4): con un token S4 o S5 attaccato a una chiave la punteggiatura fra due segnaposto può
  cambiare; un token che arriva al minimo del suo pattern solo con il nome della chiave attaccata resta in chiaro,
  troncato, anche con una catena (`sk-ant-<16 caratteri>-pwd: pwd: abcdefgh` → `sk-ant-<16 caratteri>-[REDACTED]`).
- `redact` è idempotente: `redact(redact(x)) = redact(x)`.
- **Differenza nota:** in JavaScript `\b` considera parola solo `A-Z a-z 0-9 _`, in Python anche le
  lettere accentate. Davanti a una lettera accentata (`èpassword=…`) JavaScript redige e Python no.
  La differenza va solo verso più redazione ed è ammessa.
- **Differenza nota, verso meno redazione:** senza il flag `u`, il flag `i` di JavaScript non piega
  la s lunga `ſ` (U+017F) in `s` né il segno Kelvin (U+212A) in `k`. Il `\s` di JavaScript non
  contiene `\x1c`–`\x1f` e `\x85`, e contiene U+FEFF; quello di Python fa il contrario. Con questi
  caratteri `redact` trova meno del legacy: per esempio
  `paſſword=hunter2hunter2`, `Authorization:\x1cBearer\x1cabcdef` e `password=` seguito da U+FEFF e
  `abcdefg`. **Decisione dell'utente del 2026-11-19 (ICH-527):** la differenza è ammessa, perché
  questi caratteri sono rari in un testo reale, e i pattern restano copiati alla lettera, senza `u`.

### 12. Scheletro, comandi e regola della clean room

- **Struttura:** `hindsight-mod/` come `PLAYBOOK.md` §7: manifest con `userConfig`, un modulo di
  hook, core, client Hindsight con i tipi copiati, porte e adapter, test unitari e test della mod.
  Nessuna build, nessun `package.json`, nessuna dipendenza nuova.
- **Manifest:** nome `hindsight-mod`, versione `0.1.0`. Nella prima issue i campi di `userConfig`
  sono quelli con area «fondamenta» del §5.
- **Tipi di Claude Code:** Claude Code non li scrive per una mod caricata con `--plugin-dir`, quindi
  il task dei test li copia da una mod installata in `.claude-plugin/types/`, ignorata da git.
- **Task mise** in un `mise.toml` alla radice del repo, con `bun` gestito da mise:
  - `test-mod`: `bun test` sul core, `claude plugin test` sulla mod, typecheck
    `bunx -p typescript@5 tsc --noEmit --strict`, `claude plugin validate`; esce con errore se un
    passo fallisce;
  - `install-memory-mod`: crea il link `~/.claude/mods/hindsight-mod` verso la cartella della mod
    (sulla VPS un link simbolico, sul PC una junction); se il percorso esiste e non è quel link, si
    ferma senza toccarlo. Si usa solo dallo shadow in poi.
- **Regola `deny`** nelle impostazioni di progetto del repo: lettura negata di `hooks/hindsight/**`
  di Trinity con i tre percorsi, `/mnt/data/AI/Claude/Trinity/`, `/Dati/AI/Claude/Trinity/` e
  `D:/AI/Claude/Trinity/` (ADR 0003). È un paletto, non una sandbox: chi scrive le spec legge il
  legacy con `git show` al tag.
- **`.gitignore`:** i tipi copiati e la cartella `logs` della mod.

## Decisioni sui test

- **Un buon test** guarda solo il comportamento esterno di un modulo: dato un input e le risposte
  delle porte finte, controlla l'output, le chiamate fatte e gli eventi di log. Non guarda funzioni
  interne né l'ordine delle chiamate quando non conta.
- **Punto principale: core con `bun test`** e porte finte (decisione dell'utente, 2026-10-24).
  Niente rete, niente fs vero, niente store vero, niente attese vere: l'orologio è finto. Moduli:
  - config: default, precedenza, chiavi bloccate, flag solo verso il basso, valori non validi,
    `null`, chiavi sconosciute, JSON rotto, radice non oggetto, rilettura dopo un cambio di `mtimeMs`
    o di radice;
  - bank: tabella di vettori per l'identità (SSH e HTTPS di Trinity, porta, utente, maiuscole,
    `.git`, `/` finale, forma non riconosciuta), per lo slug (remote senza `.git`, remote vuoto,
    slug `.` e `..` con l'URL finale interpretato da `new URL`, fuori da git, `repo()` che
    rifiuta), per la guardia (`Trinity` di un altro owner va nel suo
    bank), per i doppioni di `recall_banks` e per la codifica (`mio progetto` → `mio%20progetto`,
    `città` → `citt%C3%A0`, `repo.git?token=x` → `repo.git%3Ftoken%3Dx`, `a/b` → `a%2Fb`,
    `(x)` → `%28x%29`);
  - porta HTTP e client Hindsight: risposta 2xx, stato non 2xx, rete che rifiuta, corpo non JSON,
    timeout vinto dallo sleep;
  - redazione: per ogni pattern un caso che redige e uno che passa; un PEM intero; idempotenza;
  - log di debug: forma della riga, redazione dei campi, chiavi `sensitive` come `set` e `unset`,
    buffer e scrittura dopo 1 s, cambio di file oltre 3 MiB o con un totale oltre 4 MiB, riga breve
    al posto di una oltre 4 MiB, errore di `write` ignorato, log spento senza chiamate a `$.fs`;
  - stato di sessione: prefisso, scheda scritta per prima, scritture in serie sulla stessa chiave,
    nascita dopo `/clear`, pulizia a `session.end`, sessione morta dopo la soglia, chiavi orfane,
    nessuna scrittura senza interfaccia.
- **Punto di bordo: mod caricata con `claude plugin test`** e `$` finto (`http.fetch`, `store.*`,
  `fs.*`, `session.*`, `clock.*`). Pochi test, solo i collegamenti:
  - `session.start` legge `/config` e il file del progetto e scrive gli eventi `config` e `bank`;
  - con i flag `off` nessuna chiamata `http.fetch`;
  - il log va nel file della sessione;
  - le chiavi dello store hanno il prefisso della sessione;
  - `session.end` cancella le chiavi.
- **Typecheck come test:** un body di recall con `limit` non compila (`@ts-expect-error`); la copia
  dei tipi Hindsight nella mod è uguale byte per byte a quella di `doc/api/`.
- **Mai** rete, server Hindsight, store o log di debug veri nei test: nel legacy i test scrivevano
  nel log reale e mandavano retain a `trinity-project` (baseline ICH-186).
- **Esempi già nel repo:** `spike/ich-194/test/` (`bun test` sul core, con vettori presi dal legacy
  in JSON); `spike/ich-191/tests/spike.test.ts` (`claude plugin test` con `$` finto, verde il
  2026-10-22).
- **Comando unico:** `mise run test-mod`.

## Fuori perimetro

- La logica di knowledge page, failcheck, recall e retain (M3) e i loro payload, prompt e soglie.
- I client di OpenAI (gate), TypeSafe (Jev), Anthropic (filtro) e Voyage (rerank): li portano le
  spec di retain e recall sopra `HttpPort`. La fondamenta dichiara solo le chiavi.
- L'interfaccia (M4): pannello e fascia del consenso, testo dell'avviso dopo un crash, riga di
  stato, Inspector, Settings.
- Lo shadow e il confronto con la baseline (M5).
- Gli strumenti manuali, i tool MCP e le loro chiavi di config, dopo il retain (ADR 0004).
- Il link in `~/.claude/mods`: il task esiste, ma si usa solo dallo shadow in poi.
- La cancellazione dei file di log vecchi.
- Il recorder del legacy (`HINDSIGHT_RECORD`), che resta fuori in Python.
- Ogni modifica a Trinity.

## Note

- **Differenze dal legacy coperte da ADR:** config (ADR 0005), stato e pulizia (ADR 0011), debug
  fuori dal contesto (ADR 0009), redazione estesa (ADR 0013), modello del filtro (ADR 0014), soglia di
  Jev 0.49 (ADR 0015).
- **Differenze di meccanismo, senza ADR:** flag al posto dei `*_enabled`; guardia del core con
  `core_repo`; `$.session.repo()` al posto di `git`; URL di push del remote; nome di ripiego nei
  worktree; `ts` con millisecondi; un file di log per sessione; controllo del tipo dei valori del
  file di progetto.
- **Chiavi segrete:** l'ADR 0014 nomina tre chiavi (OpenAI, TypeSafe, Anthropic). La quarta,
  Voyage, viene dall'inventario (`VOYAGE_API_KEY`, REDESIGN in `userConfig`) e serve al rerank
  multi-bank. La chiave Anthropic sta oggi nella shell come `HINDSIGHT_ANTHROPIC_API_KEY`: la mod non
  legge l'ambiente, quindi va copiata in `/config` o con `claude plugin configure hindsight-mod`.
- **Da provare nella prima issue:** campi `multiple` per le liste e campi numerici svuotabili in
  `/config` (§3); motore delle espressioni regolari con il lookbehind (W6, poi tolto dall'ADR 0031).
- **Limiti noti:** la richiesta che perde la gara con il timeout resta in volo fino a 30 s, anche
  all'uscita di `claude -p`; lo store è di 4 MiB per tutte le sessioni; i file di log non si
  cancellano; l'API delle mod è in EARLY ACCESS.
- **Decisioni dell'utente del 2026-10-24:** D1 (§4, il file di progetto abbassa i flag, non li
  alza), D2 (§10, un file di log per sessione), D3 (§9, battito ogni 60 s e sessione morta dopo 10
  minuti), D4 (§11, chiave PEM tolta per intero).
