# Spec — Recall della mod `hindsight-mod`

Milestone: M3 — Memory Engine · Area: recall · Stato: approvata (2026-10-25) · Issue: ICH-193, spec su Linear ICH-197 ·
ADR: 0001, 0002, 0003, 0005, 0006, 0007, 0008, 0009, 0011, 0013, 0014, 0018, 0039

Fonti: `PLAYBOOK.md` A.6, A.7, A.8; `spec/00-macro.md` §4; `spec/fondamenta/spec.md`;
`spec/knowledge-page-failcheck/spec.md` (§9, marker del reranker); `doc/inventario-legacy.md` (REC, F, MB, RL, chiavi
`recall_*`); `doc/api/hindsight-api-1.3.1.d.ts` (`RecallRequest`, `RecallResult`); `doc/spike-ich191.md` §4 e §7;
`docs/adr/0014` e `spike/ich-194/` (`testi.ts`, `core.ts`: richiesta del filtro Haiku via API); registrazioni golden in
`fixtures/hs-golden/hindsight-recall/` (96, ICH-186); legacy al tag `legacy-baseline` (Trinity `2e58aaf`):
`hindsight-recall.sh`, `lib/hindsight_recall_filter.py`, `lib/hindsight_multibank.py`, `lib/hindsight_recall_lib.py`,
`hindsight.config.json`; tipi di Claude Code 2.1.310.

Questa spec contiene i valori esatti che servono alla clean room (ADR 0003): chi sviluppa la mod non legge il Python e
lavora da qui.

## Problema

A ogni prompt il legacy cerca in Hindsight le memorie utili e le mette nel contesto del modello (A.6). Oggi il recall del
legacy è spento (`recall_enabled: false` dal 2026-10-16), e quando era acceso aveva questi limiti:

- con sole memorie «medium» il legacy chiedeva il consenso in chat: Claude rispondeva senza memorie e chiudeva con la
  domanda, e le memorie entravano solo con il prompt «sì» dopo, che poteva parlare d'altro;
- la domanda entrava nel contesto del modello e ogni prompt diverso da «sì» scartava le memorie;
- il prompt andava in chiaro a Hindsight, a Voyage e al filtro, anche con un segreto dentro;
- il filtro usava `gpt-5.6-luna` con `OPENAI_API_KEY` dalla shell;
- il recall girava in un processo Python per ogni prompt, insieme al lato retain.

## Soluzione

La mod porta il recall con la stessa logica: soglia del prompt, payload, un bank o più bank con il rerank di Voyage,
filtro con bypass da 0,8, taglio a 3 o 5 risultati, blocco iniettato uguale a oggi. Cambiano i meccanismi coperti dalle
ADR:

- con sole memorie medium la mod trattiene il prompt e apre un pannello con le memorie e i bottoni Sì / No; con Sì il
  prompt parte con le memorie, con No o dopo 60 s senza risposta parte senza (ADR 0006, 0007, 0008);
- il prompt passa dall'insieme stretto della redazione prima di uscire dalla macchina (ADR 0013);
- il filtro usa `claude-haiku-5-5` via API Anthropic (ADR 0014);
- nessun dato di debug entra nel contesto (ADR 0009).

Il flag `recall_mode` della fondamenta decide `off`, `shadow` o `live`. In `shadow` la mod fa le stesse chiamate e scrive
nel log cosa farebbe, senza contesto e senza domande.

## User story

1. Come utente, voglio che a ogni prompt la mod cerchi in Hindsight le memorie utili, così il modello usa quello che ho già imparato.
2. Come utente, voglio che le memorie entrino nel contesto con lo stesso blocco di oggi, così il modello le legge come oggi.
3. Come utente, voglio che un prompt corto (sotto 24 caratteri) non faccia recall, così «sì», «ok» e simili non costano una ricerca.
4. Come utente, voglio che un prompt lungo si tagli a 1500 caratteri prima della ricerca, come oggi.
5. Come utente, voglio che un segreto nel prompt sia redatto prima di Hindsight, Voyage e del filtro (ADR 0013).
6. Come utente, voglio che nel repo di Trinity la mod cerchi nel bank core, e negli altri repo nel bank del progetto e nel core, come oggi.
7. Come utente, voglio che con più bank le ricerche partano in parallelo, così il tempo è quello del bank più lento.
8. Come utente, voglio che un bank irraggiungibile non tolga i risultati degli altri bank.
9. Come utente, voglio che una memoria presente in due bank compaia una volta sola.
10. Come utente, voglio che con più bank Voyage riordini i risultati insieme, perché i punteggi di bank diversi non si confrontano.
11. Come utente, voglio che con la soglia di Voyage attiva (0,6) un rerank fallito dia zero risultati, come oggi, così non entrano memorie non qualificate.
12. Come utente, voglio che senza la soglia di Voyage un rerank fallito alterni i risultati dei bank, come oggi.
13. Come utente, voglio sapere quando il reranker lavora in modo degradato, tramite l'avviso del failcheck.
14. Come utente, voglio al massimo 3 memorie con un bank e 5 con più bank, così il contesto resta piccolo.
15. Come utente, voglio che una memoria con punteggio del reranker da 0,8 in su entri senza passare dal filtro, così il prompt non aspetta il modello.
16. Come utente, voglio che le altre memorie passino dal filtro, che le divide in high, medium e low.
17. Come utente, voglio che le memorie high entrino nel contesto senza domande, come oggi.
18. Come utente, voglio che le memorie low cadano sempre.
19. Come utente, voglio che con almeno una memoria high le medium cadano, come oggi.
20. Come utente, voglio che con sole memorie medium la mod mi chieda se usarle, con i bottoni Sì / No (ADR 0006).
21. Come utente, voglio vedere le memorie medium nel pannello prima di rispondere, così decido sul contenuto.
22. Come utente, voglio che con Sì le memorie entrino nello stesso prompt per cui la mod le ha trovate (ADR 0007).
23. Come utente, voglio che con No il prompt parta subito senza memorie.
24. Come utente, voglio che senza risposta entro 60 s il prompt parta senza memorie, così un pannello dimenticato non blocca il lavoro.
25. Come utente, voglio rispondere con i tasti `s` e `n`, come nel consenso del retain (ADR 0008).
26. Come utente, voglio che il pannello del recall compaia a ogni larghezza del terminale (ADR 0008).
27. Come utente, voglio che la mod chiuda da sola il pannello dopo la risposta, così Claude Code ricorda la soglia di 110 colonne.
28. Come utente, voglio che la domanda e la risposta non entrino mai nel contesto del modello (ADR 0006).
29. Come utente, voglio scegliere nel config cosa fa la mod con le memorie high (`use` o `ask`) e medium (`ask`, `use` o `drop`) (ADR 0006).
30. Come utente, voglio che in `claude -p` e nei prompt che non scrivo io la domanda salti e le memorie da chiedere non entrino.
31. Come utente, voglio che un filtro rotto, lento o senza chiave inietti comunque le memorie trovate, come oggi (fail-open).
32. Come utente, voglio che un server Hindsight giù o lento lasci partire il prompt senza memorie entro i tempi di oggi.
33. Come utente, voglio che un errore della mod non blocchi mai il prompt.
34. Come utente, voglio inserire le chiavi di Anthropic e Voyage in `/config`, così il filtro e il rerank funzionano senza variabili d'ambiente.
35. Come utente, voglio che con `shadow` la mod scriva nel log cosa farebbe, così la confronto con il legacy.
36. Come utente, voglio che con `off` il recall non faccia niente: nessuna richiesta, nessuna scrittura, nessun log.
37. Come utente, voglio un evento di log per ogni recall con bank, punteggi, scelta del filtro e memorie iniettate, come oggi.
38. Come utente, voglio che il log del recall sia redatto (ADR 0013) e fuori dal contesto (ADR 0009).
39. Come utente, voglio che il blocco del recall abbia il trailer di oggi, così il retain lo riconosce e non lo salva come memoria nuova.
40. Come area retain, voglio che il recall non usi né cambi lo stato della sessione, così le domande del retain restano separate.
41. Come utente, voglio che Esc o la crocetta sul pannello del recall valgano come No, così posso rifiutare anche senza i bottoni.
42. Come sviluppatore, voglio i moduli del recall nel core, senza `$`, così li provo con `bun test`.
43. Come sviluppatore, voglio provare il recall sulle 96 registrazioni golden del legacy, così so che payload, scelta e blocco sono uguali a oggi.
44. Come sviluppatore, voglio i testi esatti del filtro e del blocco nella spec, così non leggo il Python.
45. Come revisore, voglio che nessun test usi la rete, il server Hindsight, Voyage, Anthropic, lo store vero o il log vero.
46. Come utente, voglio che un valore senza senso nel config lasci il valore sotto e che una risposta fuori formato valga come un errore, così la mod non fa cose casuali (ADR 0018).

## Decisioni di implementazione

### 1. Moduli

- Moduli nuovi nel core, sopra la fondamenta (config, bank, client Hindsight, redazione, log): preparazione del prompt,
  richiesta di recall (un bank e più bank), rerank Voyage, filtro, scelta delle memorie, blocco iniettato. Nessun import
  di `claude-code`: i moduli ricevono le porte (`HttpPort`, `ClockPort`, `SessionPort`).
- Due client nuovi sopra `HttpPort`, con la chiave da `/config` e nessun'altra fonte:
  - **Voyage:** POST `https://api.voyageai.com/v1/rerank`, chiave `voyage_api_key`;
  - **Anthropic:** POST `https://api.anthropic.com/v1/messages`, chiave `anthropic_api_key`.
- Una porta nuova per la domanda, `RecallConsentPort`: riceve le memorie da chiedere e restituisce `yes`, `no`,
  `timeout` o `no_ui`. Il core non conosce il pannello; l'adapter su `$` lo disegna (§12).
- Il modulo di hook aggiunge il gestore di `prompt.submit` del recall, il `ui.render` del pannello, il gestore di
  `ui.press` dei bottoni e il gestore di `ui.close` del pannello (§12).
- Il recall chiama `recordRerankDegraded` del failcheck (spec «knowledge page e failcheck», §9).
- Il recall non scrive nello store: la domanda vive solo durante l'attesa nel `prompt.submit`.

### 2. Config

Chiavi del catalogo della fondamenta (§5), con le regole di validità che questa spec aggiunge:

| Chiave | Default | Validità aggiunta |
|---|---|---|
| `recall_mode` | `off` | — |
| `recall_budget`, `recall_max_tokens`, `recall_tags`, `recall_tags_match`, `recall_types`, `recall_include_entities` | come la fondamenta | — |
| `recall_min_semantic`, `recall_min_keyword`, `recall_min_reranker` (0.45), `recall_min_final` | come la fondamenta | — |
| `recall_min_prompt_chars` | `24` | intero maggiore o uguale a 0 |
| `recall_max_prompt_chars` | `1500` | intero maggiore di 0 |
| `recall_max_results` | `3` | intero maggiore di 0 |
| `recall_max_results_multibank` | `5` | intero maggiore di 0, o vuoto (vale `recall_max_results`) |
| `recall_per_bank_candidates` | `6` | intero maggiore di 0 |
| `recall_min_rerank_score` | `0.6` | numero, o vuoto (soglia spenta) |
| `recall_result_filter_enabled`, `recall_result_filter_model` (`claude-haiku-5-5`), `recall_result_filter_timeout` (10), `recall_result_filter_threshold` (0.8) | come la fondamenta | — |
| `recall_timeout` (10), `recall_rerank_timeout` (6) | come la fondamenta | — |
| `anthropic_api_key`, `voyage_api_key` | vuote, `sensitive`, bloccate per i progetti | — |
| `consent_recall_high` | `use` | `use`, `ask` |
| `consent_recall_medium` | `ask` | `ask`, `use`, `drop` |

- Le regole aggiunte sono più strette del legacy solo per valori senza senso (ADR 0018). Il legacy li passava a `int()`
  con effetti casuali: per esempio `recall_max_results: -1` toglieva l'ultimo risultato, `0` li toglieva tutti e
  `recall_max_results_multibank: 0` valeva `recall_max_results`. Un valore non valido lascia il valore sotto, come vuole
  la fondamenta.
- Il campo nel manifest di ogni chiave lo aggiunge la issue che porta il recall.

### 3. Quando

- **Evento:** `prompt.submit`, con `recall_mode` diverso da `off`. Il gestore trattiene il prompt finché il recall finisce
  (ricerca, rerank, filtro e, se serve, domanda), poi chiama `next(e)`, con il blocco nel `context` quando c'è (§13).
- **Prompt che contano:** ogni `prompt.submit`, di qualsiasi origine, `isMeta` e comandi con `/` compresi. Il testo è
  `e.text`, cioè la riga che arriverà al modello, o la riga del comando. `next(e)` di `prompt.submit` esegue anche gli
  hook `UserPromptSubmit` dei settings (tipi 2.1.310), quindi l'hook del legacy girava sugli stessi prompt.
- **Domanda:** solo se la persona è davanti al prompt: sessione interattiva (`$.session.surfaces()` non vuoto),
  `e.origin.kind` = `composer`, pannello collocato (§12). Negli altri casi la domanda salta (`no_ui`): le memorie da
  chiedere non entrano (ADR 0006). In `claude -p` il legacy chiedeva in chat a nessuno, quindi il risultato è lo stesso.
- **Subagenti:** i loro prompt non generano `prompt.submit`.
- **Errore qualsiasi** nel gestore: la mod scrive `recall_error` con l'errore e chiama `next(e)` senza cambiare l'evento.
  Il recall non blocca mai il prompt.

### 4. Prompt

Logica di oggi (REC:71, 266-274), più la redazione dell'ADR 0013:

1. `prompt` = `e.text` senza spazi all'inizio e alla fine.
2. Se `prompt` ha meno di `recall_min_prompt_chars` caratteri: nessun recall, evento `recall_skip` con
   `reason: prompt_too_short` e `prompt_len`.
3. La mod redige `prompt` con l'insieme stretto (`redact`, fondamenta §11).
4. Se il testo redatto ha più di `recall_max_prompt_chars` caratteri, la mod tiene i primi `recall_max_prompt_chars`,
   con l'evento `recall_truncate` (`orig_len`, `max_chars`).
5. Questo testo è la query per Hindsight, Voyage e il filtro.

- Lunghezze e tagli contano i code point Unicode, come Python.
- Gli spazi, qui, nel §7 e nel §13, sono quelli di Python `str.strip()` e `str.split()`: U+0009–U+000D,
  U+001C–U+0020, U+0085, U+00A0, U+1680, U+2000–U+200A, U+2028, U+2029, U+202F, U+205F, U+3000. `String.prototype.trim`
  è diverso: non toglie U+001C–U+001F e U+0085, e toglie U+FEFF.
- La redazione viene prima del taglio: un taglio prima potrebbe accorciare un token sotto la lunghezza minima del suo
  pattern e lasciarne una parte in chiaro. La soglia del punto 2 guarda il testo prima della redazione, come oggi.

### 5. Payload del recall

Come `build_recall_payload` (RL:84-122). Corpo di POST `<URL del bank>/memories/recall`, tipo `RecallRequest`:

| Campo | Valore |
|---|---|
| `query` | la query del §4 |
| `budget` | `recall_budget` |
| `max_tokens` | `recall_max_tokens` |
| `tags` | `recall_tags` |
| `tags_match` | `recall_tags_match` |
| `query_timestamp` | adesso, ISO 8601 UTC |
| `types` | i valori di `recall_types` tra `world`, `experience`, `observation`, nell'ordine; campo assente se la lista è vuota |
| `include` | `{"entities": null}` se `recall_include_entities` è falso; campo assente se è vero |
| `min_scores` | oggetto con i soli valori non vuoti di `semantic` (`recall_min_semantic`), `keyword`, `reranker`, `final`; campo assente se sono tutti vuoti |

- Con i default: `budget` `mid`, `max_tokens` 2048, `tags` `["claude-code"]`, `tags_match` `any`, `types`
  `["observation", "world", "experience"]`, `include` `{"entities": null}`, `min_scores` `{"reranker": 0.45}`.
- `query_timestamp`: il legacy scriveva `+00:00` con i microsecondi, la mod scrive `Z` con i millisecondi. Il test di
  contratto ignora il campo.
- Niente `limit`: il server lo ignora e i tipi generati lo rifiutano (fondamenta §8).

### 6. Un bank

Quando i bank di lettura (fondamenta §7) sono uno solo (oggi nel repo di Trinity):

- una POST con il payload del §5, timeout `recall_timeout` (10 s);
- **risposta valida:** stato 2xx e corpo JSON che è un oggetto con `results`, una lista di memorie. Ogni memoria è un
  oggetto con `text` stringa, `type` stringa o `null` (o assente) ed `entities` lista di stringhe o `null` (o assente).
  Gli altri campi non contano per la validità;
- con un errore la mod non inietta niente e scrive `recall_error` con la query e l'errore. Sono errori: rete, timeout,
  stato non 2xx, JSON non valido, risposta fuori formato (ADR 0018);
- i risultati sono le memorie di `results`, nell'ordine.

### 7. Più bank

Quando i bank di lettura sono più di uno (oggi negli altri repo: progetto e core). Logica di `multi_recall`
(MB:158-210):

1. **Ricerche in parallelo:** una POST per bank con lo stesso payload, ognuna in gara con `recall_timeout`. Un bank con
   un errore del §6, risposta fuori formato compresa, dà una lista vuota. Ogni lista si taglia ai primi
   `recall_per_bank_candidates` risultati. L'ordine dei bank resta quello della config.
2. **Doppioni:** chiave = testo in minuscolo, diviso sugli spazi del §4 e riunito con uno spazio solo (in Python
   `" ".join(text.lower().split())`). Vince il primo bank che porta la chiave; un risultato con chiave vuota si scarta.
3. **Candidati:** le liste unite, nell'ordine dei bank. Nessun candidato: nessun risultato, `merge` `none`.
4. **Serve il rerank?** «Una sola fonte» vuol dire al massimo un candidato, oppure al massimo un bank con risultati (la
   lista del punto 1 dopo il taglio, prima dei doppioni, non è vuota; ICH-248). Il
   rerank serve se non c'è una sola fonte, oppure se `recall_min_rerank_score` non è vuoto. Senza rerank: i primi
   `max_n` candidati, `merge` `single-source`.
5. **Rerank:** POST Voyage con `{"model": "rerank-2.5", "query": <query>, "documents": [<testo di ogni candidato>]}`,
   header `Authorization: Bearer <voyage_api_key>`, timeout `recall_rerank_timeout` (6 s). Risposta valida: stato 2xx
   e corpo JSON che è un oggetto con `data`, una lista di oggetti con `index` intero e `relevance_score` numero. Un
   booleano non vale né come intero né come numero. Con una risposta valida:
   - la mod ordina `data` per `relevance_score` decrescente, in modo stabile;
   - salta una voce con `index` fuori dai candidati (minore di 0, o maggiore o uguale al loro numero), come oggi;
   - salta una voce con un `index` già preso da una voce prima, nell'ordine di `data` ordinata: vale il punteggio più
     alto (ADR 0018, estensione del 2026-11-28);
   - con la soglia attiva salta una voce con `relevance_score` sotto `recall_min_rerank_score`;
   - i risultati sono i candidati nell'ordine di `data`, poi i primi `max_n`; `merge` `voyage`, e con la soglia
     `min_score_filtered` = candidati meno risultati prima del taglio a `max_n` (voci saltate per la soglia o per
     l'indice; ICH-248).
6. **Rerank fallito** (chiave vuota, rete, timeout, stato non 2xx, JSON non valido, risposta fuori formato secondo il
   punto 5, ADR 0018): `rerank_error` con il tipo di errore, poi:
   - con la soglia attiva: nessun risultato, `merge` `rerank-failed-min-score`. Senza punteggi la mod non può garantire
     la soglia;
   - senza soglia: alternanza dei bank, `merge` `interleave-fallback`. La mod prende il primo risultato di ogni bank,
     poi il secondo di ogni bank, e così via, fino a `max_n` o alla fine delle liste.

- `max_n` = `recall_max_results_multibank`, o `recall_max_results` se vuoto.
- Con i default la soglia è attiva: senza `voyage_api_key` il recall con più bank non dà mai risultati, come oggi senza
  `VOYAGE_API_KEY`. L'avviso del reranker degradato lo segnala (§8).
- Il tipo di errore di `rerank_error` è uno tra `missing_key`, `timeout`, `network`, `http <stato>`, `json` (anche per
  una risposta fuori formato); il legacy scriveva il nome dell'eccezione Python.

### 8. Reranker degradato

Logica di oggi (REC:302-311). La mod chiama `recordRerankDegraded(messaggi)` con questi messaggi, nell'ordine:

- se c'è `rerank_error`: `rerank globale multi-bank fallito (<rerank_error>)`;
- se i risultati, prima del taglio del §9, non sono vuoti e nessuno ha `scores.reranker` non nullo:
  `risultati senza scores.reranker: reranker del server in fallback RRF`.

Solo in `live` e solo se c'è almeno un messaggio. La funzione decide da sola se scrivere (failcheck `live`, sessione
interattiva).

### 9. Taglio dei risultati

I risultati si tagliano ai primi `recall_max_results` (3) con un bank, ai primi `max_n` (5) con più bank (REC:329-334).

### 10. Filtro

Logica di `route_results` (F:160-252); modello e chiamata dell'ADR 0014.

- **Filtro spento** (`recall_result_filter_enabled` falso) o nessun risultato: tutti i risultati sono «automatici» con
  `route` `filter_disabled`, senza chiamata.
- **Bypass:** un risultato con `scores.reranker` numero finito (non booleano) maggiore o uguale a
  `recall_result_filter_threshold` (0.8) è automatico con `route` `bypass`. Gli altri sono candidati, nell'ordine dei
  risultati; il k-esimo ha l'etichetta k, contata da 0 (ADR 0039: il legacy usava la posizione nella lista dei
  risultati, anche non contigua). Nessun candidato: nessuna chiamata.
- **Richiesta:** POST `https://api.anthropic.com/v1/messages`, timeout `recall_result_filter_timeout` (10 s), header
  `Content-Type: application/json`, `anthropic-version: 2023-06-01`, `x-api-key: <anthropic_api_key>`. Corpo:

  ```text
  {
    "model": <recall_result_filter_model>,
    "max_tokens": 4096,
    "system": SYSTEM,
    "messages": [{"role": "user", "content": USER}],
    "output_config": {"effort": "low", "format": {"type": "json_schema", "schema": SCHEMA}}
  }
  ```

- **SYSTEM** = PROMPT + ISTRUZIONE + SCHEMA in JSON compatto. PROMPT è il testo di oggi (F:63-75), uguale carattere per
  carattere:

  ```text
  Classifica ogni memoria rispetto al prompt corrente. Valuta la sua utilità concreta, non la somiglianza di parole.

  Livelli:
  - high: contiene una decisione, preferenza, regola, configurazione, vincolo, causa/fix o fatto storico specifico e direttamente azionabile per il prompt. Potrebbe cambiare o rendere più sicura la risposta.
  - medium: è plausibilmente utile, ma il collegamento non è abbastanza diretto o manca contesto per iniettarla senza chiedere all'utente.
  - low: è generica, ridondante col prompt, tangenziale, non azionabile o irrilevante.

  Regole:
  1. Classifica ogni indice indipendentemente; restituisci esattamente una voce per indice.
  2. Non alzare il livello per precauzione: medium esiste proprio per i dubbi.
  3. Una memoria sullo stesso strumento ma su un problema diverso è low.
  4. Una memoria mutabile ma specifica può essere high: verrà comunque verificata nel repository.
  5. Non valutare se Hindsight avrebbe dovuto essere chiamato; valuta soltanto le memorie fornite.
  ```

  ISTRUZIONE (misurata in ICH-194, comincia con due a capo e finisce con un a capo):

  ```text
  "\n\nReply with one JSON object and nothing else: no text before or after it, no code fences. The object must match this JSON Schema exactly: every listed property present, in the order listed, no other properties, values within the enums.\n"
  ```

  SCHEMA, in JSON compatto con le chiavi in questo ordine:

  ```json
  {"type":"object","additionalProperties":false,"properties":{"classifications":{"type":"array","items":{"type":"object","additionalProperties":false,"properties":{"index":{"type":"integer"},"confidence":{"type":"string","enum":["low","medium","high"]},"reason":{"type":"string","enum":["directly_actionable","generic_or_redundant","irrelevant","plausible_but_uncertain","specific_constraint","specific_history","specific_preference","tangential"]}},"required":["index","confidence","reason"]}}},"required":["classifications"]}
  ```

- **USER** (F:90-97): `## Prompt corrente\n<primi 6000 code point della query>\n\n## Memorie da classificare\n` e poi una
  riga per candidato, unite con `\n`: `[<etichetta>] (<tipo>) <testo>`. `tipo` è `type`, oppure `?` se `type` manca, è
  `null` o è vuoto. `testo` sono i primi 3000 code point di `text`, senza togliere gli spazi.
- **Risposta valida** (ADR 0014; F:198-231):
  - stato 2xx e corpo JSON; `stop_reason` diverso da `refusal`; il primo blocco di `content` con `type` `text` dà il
    testo;
  - il testo è JSON e rispetta SCHEMA: proprietà richieste, nessuna proprietà in più, tipi (un booleano non è un intero),
    valori degli enum;
  - `classifications` ha una voce per candidato; gli indici sono esattamente le etichette `0..n-1`, senza doppioni.
    Anche una sola voce in più, per esempio per un'etichetta che non c'è, rende la risposta non valida (ADR 0039).
- **Esito valido:** `high` → automatico, `route` `classifier_high`; `medium` → da chiedere, `route` `classifier_medium`;
  `low` → scartato, `route` `classifier_low`. La voce con `index` k vale per il k-esimo candidato. Ordine degli
  automatici: prima i bypass nell'ordine dei risultati, poi gli high nell'ordine dei risultati, qualunque sia l'ordine
  delle voci in `classifications`. Anche le medium e le low seguono l'ordine dei risultati (F:212). Ogni memoria tiene anche `confidence` e `reason` per il log.
- **Fail-open:** con qualsiasi errore (chiave vuota, rete, timeout, stato, risposta non valida) tutti i risultati, bypass
  compresi, diventano automatici con `route` `fail_open`, e `classifier_error` dice il tipo di errore. Oggi è uguale: un
  filtro rotto non deve far perdere memorie.

### 11. Scelta delle memorie e consenso

Logica di oggi (REC:388-420) con il config del consenso (ADR 0006):

1. **Automatici non vuoti** (bypass, high, fail-open, filtro spento): le memorie da chiedere cadono, come oggi.
   - `consent_recall_high: use` (default): gli automatici entrano nel contesto;
   - `consent_recall_high: ask`: la mod chiede per gli automatici (§12); con `yes` entrano, altrimenti niente.
2. **Solo memorie medium:**
   - `consent_recall_medium: ask` (default): la mod chiede (§12); con `yes` entrano, con `no`, `timeout` o `no_ui` no;
   - `use`: entrano senza domanda;
   - `drop`: cadono.
3. **Le low** cadono sempre.
4. **Nessuna memoria:** il prompt parte senza blocco.

- Fail-open e filtro spento contano come high, perché oggi sono iniezioni automatiche.
- Oggi, quando lo stato del pending non si scriveva (senza `session_id`), le medium entravano con `route` `fail_open`
  (REC:413-420). Nella mod la domanda non usa lo stato: il caso non esiste più.

### 12. Domanda del recall

Meccanismo dell'ADR 0007 (punto 3) e dell'ADR 0008, provato nello spike ICH-191 (`doc/spike-ich191.md` §7). Questa spec
porta il pannello della domanda del recall, così il recall passa in M3; la spec della UI porta il pannello delle domande
di salvataggio e di ritiro e lo stile comune.

- **Apertura:** `$.ui.open` con id `hindsight-recall`, `focus: true` e `closeOnEscape: true`. Il pannello si apre mentre
  parte il prompt della persona, quindi Claude Code lo colloca a ogni larghezza (spike ICH-191 §7). Se `isPlaced` è
  falso, la domanda salta (`no_ui`).
- **Id proprio:** il pannello del recall non condivide id né coda con il pannello delle domande di salvataggio e di
  ritiro (spec UI). I due pannelli possono stare aperti insieme; la spec UI può unirli più avanti.
- **Contenuto:** titolo `Hindsight`; la domanda di oggi `Ho delle memorie che potrebbero essere utili, le vuoi usare?`;
  le memorie, una per riga, con la stessa forma del blocco (§13); la riga `Senza risposta entro 60 s il prompt parte senza
  memorie.`; i bottoni `Sì` (tasto `s`) e `No` (tasto `n`). Con `focus: true` i tasti valgono subito.
- **Attesa:** un ciclo su `$.process.run(['sleep', '0.25'])` finché arriva una risposta o passano 60 s, misurati con
  `$.clock.now`. Una chiamata `$` in volo non consuma il budget dell'hook (spike: 26,3 s di attesa, budget da 10000 a
  9956 ms). Se `$.process.run` rifiuta, o se `sleep` esce con un codice diverso da 0, la mod smette di aspettare e la
  domanda vale `timeout` (review di ICH-249: senza pausa il ciclo girerebbe a vuoto fino ai 60 s).
- **Risposte:**
  - `ui.press` su `Sì` → `yes`; su `No` → `no`; 60 s senza risposta → `timeout`;
  - `ui.close` del pannello con origine `person` (la crocetta, oppure Esc grazie a `closeOnEscape`) → `no`;
  - `ui.close` con origine `plugin` è la chiusura della mod dopo una risposta: non cambia niente;
  - con origine `unload` (reload della mod o disegno che fallisce) gli hook della mod non girano più. Il prompt parte
    senza memorie: o l'attesa finisce perché `$.process.run` rifiuta o scade, o Claude Code fa passare il prompt perché il
    plugin non c'è più;
  - conta solo la prima risposta.
- **Chiusura:** dopo una risposta `yes`, `no` o `timeout` la mod chiude il pannello con `$.ui.close`. Così la persona non
  lo chiude a mano, e Claude Code non dimentica la soglia di 110 colonne di quell'id (ADR 0008).
  - Anche con `no_ui` per `isPlaced` falso (decisione dell'utente del 2026-11-28, ICH-249). Il pannello non collocato
    resta aperto senza disegno, e Claude Code lo mostrerebbe più tardi, con il terminale più largo o una superficie
    nuova, vuoto o con una domanda scaduta.
- **Contesto:** la domanda, le memorie mostrate e la risposta non entrano nel contesto. Con `yes` entra solo il blocco
  del §13.
- **Da provare nella prima issue:** `sleep` nel `PATH` del PC (MSYS2); Esc durante l'attesa, che deve chiudere il
  pannello con origine `person`; il reload durante l'attesa, che deve far partire il prompt senza memorie.

### 13. Blocco iniettato

Testo di oggi (REC:195-228, ramo senza debug):

```text
blocco = "## Hindsight persistent memory (advisory, source: fresh)\n\n" + righe unite con "\n" + "\n\nUse as consultative context. Verify mutable facts against the repo."
riga   = "- (" + tipo + ") " + testo + ("  [entities: " + entità unite con ", " + "]", solo se ci sono entità)
```

- `testo` = `text` della memoria senza spazi ai bordi (§4); una memoria con testo vuoto non dà una riga. Nessuna riga:
  nessun blocco.
- `tipo` = `type` della memoria com'è, come oggi: `?` se il campo manca, `None` se è `null`, la stringa se è una stringa
  (una stringa vuota dà `()`). Il filtro invece scrive `?` anche per `null` e per la stringa vuota (§10).
- `entità` = le stringhe di `entities` unite con `, `. Se il risultato è vuoto (campo assente, `null` o lista vuota), la
  riga non ha il suffisso. Con `include` `{"entities": null}` (default) il server non le manda.
- **Consegna:** `next({...e, context: [...(e.context ?? []), blocco]})`. Il trailer è l'ancora che il retain usa per
  riconoscere il blocco (`strip_memory_block`, spec del retain).
- Il testo delle memorie non si redige: viene dal server dell'utente e va solo al modello della sessione. La copia nel
  log è redatta.

### 14. Errori e tempi

- Ogni chiamata corre in gara con il suo timeout (fondamenta §8): recall 10 s, Voyage 6 s, filtro 10 s. La richiesta
  che perde resta in volo fino a 30 s.
- Le chiamate `$` in volo non consumano il budget dell'hook (spike ICH-191 §4). Il prompt aspetta al massimo circa 26 s
  di chiamate più 60 s di domanda; l'hook del legacy aveva un timeout di 60 s.
- Il recall vero sulla VPS dentro `prompt.submit` ha misurato p50 775 ms e p95 1462 ms (spike ICH-191 §4).

### 15. Shadow e log

- **`shadow`:** stesse chiamate (bank in sola lettura, Voyage, filtro: il costo raddoppia, `PLAYBOOK.md` §12), nessun
  blocco, nessuna domanda, nessuna chiamata a `recordRerankDegraded`. Il gestore chiama subito `next(e)` e avvia il
  recall senza `await`, così lo shadow non rallenta il prompt. Regole del recall staccato:
  - un recall per prompt, senza code e senza stato;
  - ogni errore, anche fuori dalle porte, finisce in un evento `recall_error` con l'errore e la query, se la mod l'ha già
    preparata; nessuna promessa resta rifiutata senza gestione;
  - un reload della mod durante il recall perde solo l'evento di quel recall.
- **Evento `recall`**, uno per recall fatto, scritto dopo la scelta (§11) e prima della domanda (§12): un reload durante
  l'attesa non lo perde. Ha i campi di oggi (REC:361-386), più `mode`, `to_ask` e `outcome`:
  - `mode`: `live` o `shadow`;
  - `query` (redatta), `source` `fresh`, `banks` (gli id dei bank);
  - con più bank: `merge`, `rerank_error`, `min_score`, `min_score_filtered`, `per_bank_counts`, se presenti e non vuoti.
    `min_score` è `recall_min_rerank_score` quando la soglia è attiva; `per_bank_counts` dà per ogni bank, con il nome
    di `banks`, i risultati della lista del §7 punto 1 dopo il taglio, prima dei doppioni (0 per un bank in errore;
    ICH-248);
  - `n_results` (dopo il taglio del §9), `routing` con i conteggi di oggi `bypass`, `high`, `medium`, `low`, `fail_open`;
  - `classifier_candidates` (ADR 0039): i candidati inviati al filtro, anche quando la risposta va in fail-open;
    `null` quando la chiamata non parte (filtro spento, nessun risultato, nessun candidato, chiave vuota). Con il
    fail-open `routing.bypass` vale 0: i bypass di quella chiamata sono `n_results - classifier_candidates`;
  - `classifier_model`, `classifier_latency_ms`, `classifier_error`: tutti `null` quando la chiamata al filtro non parte
    (filtro spento, nessun risultato, nessun candidato); con la chiave vuota `classifier_model` è il modello,
    `classifier_latency_ms` è `null` e `classifier_error` è `missing_key`;
  - `injected`: le memorie che entrano senza domanda (gli automatici con `consent_recall_high: use`, le medium con
    `consent_recall_medium: use`). Per ognuna `route`, `type` com'è (`?` se manca) e i primi 300 code point di `text`
    senza spazi ai bordi;
  - `to_ask`: le memorie della domanda, nella stessa forma; lista vuota se non c'è domanda;
  - `outcome`: `injected` (blocco senza domanda), `asked` (la mod chiede e la risposta va in `recall_consent`), `dropped`
    (memorie trovate, nessuna domanda e nessuna memoria nel contesto), `none` (nessuna memoria). In `shadow` `injected`
    diventa `would_inject` e `asked` diventa `would_ask`; i campi `injected` e `to_ask` dicono cosa farebbe la mod.
- **Evento `recall_consent`**, uno per domanda, scritto dopo la risposta: `n` (memorie chieste), `answer` (`yes`, `no`,
  `timeout`, `no_ui`) e `wait_ms`. Sostituisce `recall_pending` (`saved`, `consumed`, `discarded`). In `shadow` non c'è.
- **Altri eventi di oggi:** `recall_skip` (`prompt_too_short`), `recall_truncate`, `recall_error`. `recall_skip` con
  `disabled` non serve: con `off` non c'è log.
- Il debug nel contesto (`recall_debug_in_context`) non esiste più (ADR 0009); il log ha gli stessi dati.

### 16. Rapporto con il legacy

- **Passaggio (ADR 0002):** `recall_mode: live` nella mod; il recall del legacy è già spento (`recall_enabled: false`).
  Mai il recall del legacy acceso con la mod in `live`: il modello riceverebbe due blocchi.
- **Shadow:** per il confronto sugli stessi prompt il recall del legacy si può riaccendere mentre la mod resta in
  `shadow`: inietta solo il legacy. In alternativa il confronto usa le registrazioni golden. Lo decide M5.
- **Hook del legacy:** `hindsight-recall.sh` resta in Trinity finché passa il retain, perché porta anche il lato retain
  del prompt.

## Decisioni sui test

- **Un buon test** guarda solo il comportamento esterno di un modulo: dato un input e le risposte delle porte finte,
  controlla l'output, le chiamate fatte e gli eventi di log. Non guarda funzioni interne.
- **Punto principale: core con `bun test`** e porte finte, approvato dall'utente il 2026-10-25. Niente rete, niente
  store vero, niente attese vere.
  - **prompt:** soglia a 24 (23 e 24 caratteri, con emoji contate come un carattere); taglio a 1500; redazione prima del
    taglio (un token `ghp_` a cavallo del limite resta redatto); query uguale per Hindsight, Voyage e filtro;
  - **payload:** default; `types` vuoto omesso; `include` con `recall_include_entities` vero e falso; `min_scores` con
    zero, una e quattro soglie;
  - **config:** per le cinque chiavi del §2, un negativo, un numero con decimali, un booleano e 0 (dove serve un numero
    maggiore di 0) lasciano il valore sotto;
  - **un bank:** risposta valida; stato 500, rete, timeout, JSON non valido; risposta fuori formato (corpo non oggetto,
    `results` assente o non lista, memoria non oggetto, `text` non stringa, `type` numero, `entities` stringa). Ogni
    errore dà `recall_error` e nessun blocco;
  - **più bank:** parallelo (un bank lento non ritarda l'altro oltre il suo timeout); un bank giù e un bank fuori formato
    danno una lista vuota; doppioni con maiuscole e spazi diversi; testo vuoto scartato; una sola fonte con e senza
    soglia; rerank ordinato, indici fuori intervallo, soglia 0,6; rerank fallito con soglia (zero risultati) e senza
    (alternanza); chiave vuota; risposta di Voyage fuori formato (`data` assente, voce non oggetto, `index` booleano o
    con decimali, `relevance_score` assente o stringa) come rerank fallito;
  - **reranker degradato:** i due messaggi, il loro ordine, nessuna chiamata in `shadow`;
  - **filtro:** bypass a 0,8 esatto; nessun candidato; corpo della richiesta uguale carattere per carattere a SYSTEM,
    USER (con `type` nullo e vuoto) e SCHEMA; etichette `0..n-1` con un bypass in mezzo e voci in disordine che tornano
    sui candidati giusti (ADR 0039); risposta valida; ogni violazione (indice doppio, mancante, in più, booleano,
    `confidence` o `reason` fuori enum, proprietà in più, `refusal`, stato 4xx, timeout, chiave vuota) dà fail-open su
    tutti i risultati, anche la risposta di ICH-774 con una voce per l'etichetta che non c'è;
  - **scelta:** ogni combinazione di `consent_recall_high` e `consent_recall_medium` con automatici sì/no e medium sì/no;
    risposte `yes`, `no`, `timeout`, `no_ui`;
  - **blocco:** testo esatto; `type` assente, `null` e vuoto; entità; testo vuoto; spazi ai bordi come Python (U+001C e
    U+0085 tolti, U+FEFF tenuto); nessuna riga;
  - **log:** evento `recall` per ogni `outcome`, con `injected` e `to_ask`; `recall_consent` dopo la risposta e mai in
    `shadow`.
- **Vettori di contratto: le 96 registrazioni golden** (`fixtures/hs-golden/hindsight-recall/`), dentro il punto
  principale. Per ogni registrazione le porte finte rispondono con le risposte registrate del server e di Voyage; il
  filtro finto risponde con le classificazioni registrate, nella forma della risposta di Anthropic. La config è quella
  della registrazione. La porta della sessione finta dà il repo della registrazione: radice, slug e remote vengono dalla
  cache `hs-repo-cache` in `state_before` (94 registrazioni) o, nelle altre 2, dai comandi `git` registrati. Il test
  controlla:
  - il corpo di ogni POST a Hindsight, senza `query_timestamp`, e il corpo di ogni POST a Voyage;
  - la scelta: memorie automatiche, da chiedere, scartate;
  - nei casi con iniezione, il blocco uguale all'`additionalContext` dello stdout registrato; nei 3 casi con la domanda in
    chat, l'esito `asked` con le stesse memorie medium.
  - Una registrazione ha lo stdout redatto per intero dalle fixture (`[REDACTED]`): lì il test controlla solo la scelta.
  - Della richiesta al filtro si confronta solo il messaggio USER: il modello è cambiato (ADR 0014). Il legacy etichettava
    i candidati con la posizione nei risultati, la mod con `0..n-1` (ADR 0039): il filtro finto rinumera per rango le
    classificazioni registrate e le righe delle memorie del messaggio USER registrato. Nell'unica registrazione con il
    messaggio USER redatto il test non lo confronta. Le classificazioni registrate provano il percorso, non la qualità; la qualità l'ha
    misurata ICH-194.
- **Punto di bordo: mod caricata con `claude plugin test`** e `$` finto, approvato dall'utente il 2026-10-25. Pochi
  test, solo i collegamenti:
  - `prompt.submit` con un recall che trova memorie high: `next` riceve il blocco in fondo a `context`, senza togliere
    le voci già presenti;
  - sole medium: pannello `hindsight-recall` aperto con `focus: true` e `closeOnEscape: true`. Con `Sì` il blocco
    entra. Con `No`, con `ui.close` di origine `person`, con 60 s sull'orologio finto (e `process.run` finto) e con
    `process.run` che rifiuta, il prompt parte senza blocco. Dopo `yes`, `no` e `timeout` la mod chiude il pannello;
  - `origin.kind` diverso da `composer`: nessun pannello, medium scartate;
  - `isMeta` vero: il recall gira come per gli altri prompt;
  - reranker degradato: in `live`, con `failcheck_mode: live`, sessione interattiva e Voyage che risponde 500, lo store
    riceve la chiave `fc:rr:<sessionId>`; senza superfici nessuna scrittura;
  - `shadow`: `next` chiamato subito con `context` invariato, nessun pannello, evento `recall` con `mode` `shadow`; con una
    porta che rifiuta, evento `recall_error` e nessun rifiuto non gestito;
  - `off`: nessuna chiamata `http.fetch`, nessun log.
- **Mai** rete, server Hindsight, Voyage, Anthropic, store o log veri nei test.
- **Esempi già nel repo:** `spike/ich-194/test/` (`bun test` sul core con vettori del legacy);
  `spike/ich-191/tests/spike.test.ts` (`claude plugin test` con `$` finto); le decisioni sui test della fondamenta e
  della spec «knowledge page e failcheck».
- **Comando unico:** `mise run test-mod`.

## Fuori perimetro

- Il lato retain di `hindsight-recall.sh` (consenso del retain, gate differito, outbox): spec del retain.
- Il pannello delle domande di salvataggio e di ritiro, la fascia, la riga di stato, l'Inspector e lo stile comune dei
  pannelli: spec della UI.
- Il reranker del server (`voyage/rerank-3`, failover RRF) e la sua config: restano sul server.
- I comandi `promote` e `reflect` e i tool MCP: arrivano con gli strumenti, dopo il retain (ADR 0004).
- La qualità del filtro e del rerank sui dataset: misurata in ICH-194, si rimisura in M5.
- Il recorder del legacy (`HINDSIGHT_RECORD`).
- Ogni modifica a Trinity, compresi `recall_enabled` e `inject-core-behavior.sh` (ICH-174).

## Note

- **Decisioni dell'utente del 2026-10-25:** punti di test (core con `bun test`, mod con `claude plugin test`); dati
  fuori contratto (ADR 0018): un valore di config senza senso lascia il valore sotto, una risposta fuori formato vale
  come errore, con il ripiego di oggi per gli errori.
- **Differenze dal legacy coperte da ADR:** domanda con i bottoni e config del consenso (ADR 0006); attesa del clic fino
  a 60 s al posto della domanda in chat e del TTL di 900 s (ADR 0007); pannello a ogni larghezza (ADR 0008); niente debug
  nel contesto (ADR 0009); prompt redatto prima di uscire dalla macchina (ADR 0013); filtro Haiku via API (ADR 0014);
  validità più stretta di cinque chiavi e risposte di Hindsight o di Voyage fuori formato trattate come errore (ADR 0018);
  etichette `0..n-1` per i candidati del filtro e campo `classifier_candidates` nell'evento `recall` (ADR 0039).
- **Differenze di meccanismo, senza ADR:** `prompt.submit` con `context` al posto dell'hook `UserPromptSubmit`; ricerche
  parallele con le promesse al posto dei thread; nessuno stato del pending; domanda solo per i prompt della persona;
  `query_timestamp` con i millisecondi; tipo di errore del rerank al posto del nome dell'eccezione.
- **Chiavi:** senza `anthropic_api_key` il filtro va sempre in fail-open e inietta i primi 3 risultati senza filtro; senza
  `voyage_api_key` il recall con più bank non dà risultati. Oggi è uguale con `OPENAI_API_KEY` e `VOYAGE_API_KEY`. La
  chiave Anthropic sta nella shell come `HINDSIGHT_ANTHROPIC_API_KEY`: va copiata in `/config`.
- **Da provare nella prima issue:** §12 (`sleep` sul PC, Esc e reload durante l'attesa).
- **Limite noto:** con le memorie medium il prompt resta fermo fino alla risposta, al massimo 60 s (ADR 0007).
