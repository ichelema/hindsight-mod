# ICH-194, passo 1 — fatti del legacy per la mod di benchmark

Tutto ciò che qui è scritto viene dalla copia del tag `legacy-baseline` di Trinity (commit
`2e58aaf`), letta con `git archive legacy-baseline hooks/hindsight hindsight.config.json`.
Chi scrive la mod non legge il Python: usa `testi.ts` (testi esatti),
`test/vettori-legacy.json` (richieste e verdetti catturati dal codice vero, senza rete) e questo
file. I due file generati nascono da `estrai-legacy.py`:

```bash
PYTHONUTF8=1 "$PY" -I spike/ich-194/estrai-legacy.py ~/.claude/tmp/ich194/legacy spike/ich-194
```

Abbreviazioni dei percorsi (radice `hooks/hindsight/` del tag): G = `lib/hindsight_retain_gate.py`,
F = `lib/hindsight_recall_filter.py`, C = `lib/hindsight_config.py`, REC = `hindsight-recall.sh`,
B = `benchmark/hindsight_retain_gate_bench.py`, QB = `benchmark/hindsight_recall_quality_bench.py`,
CFG = `hindsight.config.json` (radice del plugin). Le righe sono quelle del tag.

Nei vettori le latenze (`latency_ms`, `jev_latency_ms`) sono tolte: cambiano a ogni esecuzione.
Gli header `Authorization` sono sostituiti con `Bearer <OPENAI_API_KEY>` / `Bearer <TYPESAFE_API_KEY>`.

## Gate

**Modello, endpoint, header.** `retain_gate_model` = `gpt-5.6-luna` (CFG:43; default uguale
C:174); `retain_gate_timeout` = 20 s (CFG:44; default 15, C:175). Una sola chiamata POST a
`https://api.openai.com/v1/chat/completions` (`OPENAI_URL`, F:23; l'ambiente `HS_OPENAI_URL` la
sovrascrive, la config no). Header: `Authorization: Bearer <OPENAI_API_KEY>` e
`Content-Type: application/json` (F:146-149). `urllib` conserva i nomi con la prima lettera
maiuscola e il resto minuscolo (`Content-type`), ed è così che compaiono nei vettori. Chiave assente →
`RuntimeError("OPENAI_API_KEY non impostata")` prima di ogni rete (F:125-127).

**Body** (F:128-142), esattamente tre chiavi e nient'altro: `model`; `messages` con due voci,
`{"role":"system","content":GATE_PROMPT}` e `{"role":"user","content":<messaggio user>}`;
`response_format` = `{"type":"json_schema","json_schema":{"name":"retain_gate_decision","schema":GATE_SCHEMA,"strict":true}}`.
Niente `temperature`, `max_tokens`, `reasoning`, `seed`, `n` o altro. Il body è
`json.dumps(body, ensure_ascii=False)` codificato UTF-8 (F:145): i caratteri non ASCII vanno in
chiaro (`body_solo_ascii: false` nei vettori), separatori `, ` e `: ` di Python. Il nome dello schema
e lo `strict` sono letterali nella chiamata (G:513, F:139): nei vettori sono catturati dalla
richiesta vera.

**Timeout** (F:152-155): `urlopen(request, timeout=20)` più una scadenza assoluta
`monotonic() + 20` applicata alla lettura del corpo a blocchi di 64 KiB (`read_with_deadline`,
F:100-114): l'intera chiamata deve chiudersi entro 20 s dall'avvio, altrimenti `TimeoutError`
(`"deadline HTTP superata"`) o il timeout del socket. La risoluzione DNS non è coperta (commento
C:153-155).

**Risposta** (F:156-157): si legge solo `choices[0].message.content` e lo si passa a `json.loads`
intero. Testo prima o dopo l'oggetto JSON → `JSONDecodeError` → errore tecnico (vedi
`gate_validazione.non_json` e `json_con_testo_dopo`).

**Messaggio user** (`gate_input`, G:392-403), righe unite con `\n`:

```
## Session window to evaluate
<finestra>

## Existing memories (duplicate check)
(none)
```

Con memorie esistenti, al posto di `(none)` una riga per candidato `[<indice>] <testo[:1500]>`
(G:398-400). Le due forme sono in `testi.ts` come `GATE_USER_TEMPLATE_NO_MEMORIES` e
`GATE_USER_TEMPLATE_WITH_MEMORIES`, con i segnaposto `{window}` e `{memory_N}`; una
richiesta con due candidati finti è in `gate_validazione.casi[skip_coperto_da_0].messaggio_user`.

**Taglio della finestra** (G:396): si invia `content[-N:]`, cioè gli **ultimi** N caratteri, con
N = `retain_window_max_chars` valido oppure il default 10000 (`window_max_chars`, C:331-336;
default C:167; CFG non lo imposta). Nessun'altra modifica al testo: niente `strip`, niente
redazione nel gate (quella dei comandi Bash sta nel worker, prima). Python conta i code point:
una stringa JS che conta unità UTF-16 taglia in un altro punto se la coda contiene caratteri fuori
dal BMP. In `jev2/windows.jsonl` 3 finestre su 200 superano i 10000 caratteri (`hf4fdab980cb212e`
14102, `hecdc477770404e5` 10779, `h632d3a498fee7f7` 10297) e nessuna delle tre ha caratteri fuori dal
BMP; la finestra `h82921c5a37585b4` (17 emoji) è sotto il budget. I vettori quindi non distinguono
i due modi di contare: la mod deve contare i code point per essere fedele in generale.

**Candidati di dedup.** In produzione `evaluate_retain` cerca prima le memorie esistenti sui bank
di lettura (G:507; `fetch_duplicate_candidates` G:348-389: top-8 di soli `world`/`experience`,
completamento per documento fino a 40). La query nasce dai `turns` del summary (`dedup_query`,
G:208-229); se è vuota non si chiama nessun bank (G:369-370).

**Percorso `--evaluate` del benchmark** (B:285-490), quello della baseline ICH-186:

- Input: `benchmark/artifacts/retain_windows.jsonl` e `retain_labels.jsonl` (B:77-80; il percorso
  `--artifacts` vale solo per `--compare-content`, B:210-212). Le finestre sono le righe di
  `fixtures/jev2/windows.jsonl` (chiavi `id`, `source`, `project`, `content`), le etichette hanno
  `id` ed `expected_action`.
- Argomenti: `--model` sovrascrive `retain_gate_model` (B:287-288); `--workers` (default 4, B:502)
  valuta più finestre in parallelo; senza `--with-dedup` `bank_urls = []` (B:320-321). La config è
  `load_config()` del plugin (B:286), quindi Jev **acceso** con soglia 0,47 (CFG:45-46).
- Per ogni finestra: `summary = {"turns": [...]}` dal campo `turns` della riga (B:331); le finestre
  di `jev2` non lo hanno → query di dedup vuota → nessuna memoria esistente e nessuna chiamata al
  bank, anche con `--with-dedup`. Poi `evaluate_retain(content, summary, bank_urls, cfg)` (B:332).
- Riga di `retain_gate_results.jsonl` (B:459-489): `id`, `expected`, `predicted` =
  `GateResult.action`, `reason` = `GateResult.reason`, `preview`, `context`, `duplicate_of`,
  `covered_by`, `durable_claims`, `candidate_ids`, `duplicate_candidate_ids`, `latency_ms`,
  `error`. Un errore tecnico (anche di Jev) dà `predicted: "skip"`, `reason: "gate_error"` ed
  `error` valorizzato. Le metriche (B:342-448): precisione = `retain` giusti / `retain` predetti;
  copertura = `retain` giusti / attesi `retain`; `uncertain` non conta come `retain`.

I vettori `gate.finestre` sono quattro richieste catturate passando da questo percorso: la prima
finestra, la più lunga entro il budget (9999 caratteri), quella con più caratteri fuori dal BMP e,
in più rispetto alla consegna, la più lunga in assoluto (14102 → inviati gli ultimi 10000). Ogni
vettore porta `richiesta` (URL, metodo, timeout, header, body, byte e SHA-256 del body), le due
risposte finte e la `riga_evaluate` prodotta (la seconda finestra ha Jev sotto soglia:
`predicted: "skip"`, `reason: "jev_rejected"`).

## Validazione e verdetto

Tutto in `evaluate_retain` (G:490-627). Qualsiasi eccezione nel blocco `try` (G:508-601) diventa
`GateResult(action="skip", reason="gate_error", error="<TipoEccezione>: <messaggio>")` (G:602-608):
il worker non salva, avvisa una volta per sessione e riporta indietro il contatore (W:1052-1081, fuori
dal perimetro della mod di benchmark). Le regole, nell'ordine in cui scattano:

1. errore di rete, HTTP (es. `HTTPError: HTTP Error 500: Internal Server Error`), timeout, chiave
   assente, risposta non JSON (`JSONDecodeError: ...`) → `gate_error` (F:125-157);
2. `action` non stringa o fuori da `{retain, skip, uncertain}` → `ValueError: action non valida: 'x'`
   (G:523-524);
3. `reason` non stringa o fuori dall'unione di tutte le reason → `reason non valida` (G:525-526);
4. `preview` non stringa → `preview non valida: None` (anche se il campo manca, G:527-528);
5. `context` non stringa → `context non valido: None` (G:529-530);
6. `action == "retain"` con `preview` vuota o di soli spazi → `preview vuota su action retain`
   (G:531-532);
7. `durable_claims` non lista o con elementi non stringa → `durable_claims non valide` (G:533-536);
8. `covered_by` non lista, con booleani o non interi → `covered_by non valido` (G:537-540); indici
   ripetuti o fuori da `[0, n_candidati)` → `indici copertura fuori range o duplicati: [..] su N
   candidati` (G:541-547). Con zero candidati qualsiasi indice è fuori range;
9. `contradicted` e `contradiction_reason` **assenti** valgono `[]` e `""` senza errore (G:550-551);
   se presenti seguono le stesse regole di `covered_by` (G:552-562) e `contradiction_reason` deve
   essere stringa (G:563-564).

**Normalizzazioni senza errore** (G:568-599): `preview` e `context` con `strip()`;
`contradiction_reason` con spazi interni compressi; dai `contradicted` si tolgono gli indici
presenti in `covered_by`, e con motivo vuoto la lista si svuota (G:568-571); `durable_claims` →
spazi compressi, claim vuoti scartati (G:595).

**Ternario e ramo «duplicate»** (G:581-586). La `action` del modello non cambia mai. Il verdetto
finale è `action`; la `reason` cambia solo in due casi: `action == "skip"` con `covered_by` non vuoto →
`reason = "duplicate"` e `duplicate_of = covered_by` (qualunque reason avesse dato il modello);
`action == "skip"` con `reason == "duplicate"` e `covered_by` vuoto → `reason = "no_durable_knowledge"`.
Su `retain` e `uncertain` `covered_by` resta solo osservabilità (`duplicate_of = []`). Una reason
incoerente con la action (es. `retain` + `repo_recoverable`, `uncertain` + `durable_decision`)
passa così com'è: nessuna normalizzazione, nessun errore (vettori `retain_con_reason_di_skip`,
`uncertain_con_reason_di_retain`). Gli insiemi per action sono `REASONS_BY_ACTION` (G:75-91,
`GATE_REASONS_BY_ACTION` in `testi.ts`).

**`context` vuoto**: accettato (vettore `retain_context_vuoto`): il gate restituisce `context: ""`;
è il worker che mette il retain in attesa e chiede un context (G:24-28, non nel perimetro).

**Jev** gira dopo la validazione, solo se `action == "retain"` e `retain_jev_enabled` (G:609-610): vedi
sotto. Un errore di Jev produce `skip`/`gate_error` con `error` prefissato `jev: ` (G:622-623), ma
`preview`, `context` e `durable_claims` di luna restano nel risultato.

**Frase della regola 3.** `choose "skip" with reason "duplicate" instead of "uncertain".` compare
**esattamente una volta** in `GATE_PROMPT` (G:147, fine della regola 3; il generatore lo verifica e
lo scrive in `vettori-legacy.json` → `frase_regola_3`). L'addendum di Haiku di `spec/spec.md` §5.2 va
subito dopo, sulla stessa riga, prima del `\n4. reason must match the action:`; il testo esatto,
spazio iniziale compreso, è:

> ` Unfinished work is NOT uncertain: a bug whose cause is still unknown, a fix not yet tested, an investigation still running or a plan awaiting approval is action "skip" with reason "intermediate_attempt". "uncertain" applies only when the window already states a concrete conclusion (e.g. "the cause is X") that only lacks confirmation.`

`GATE_PROMPT` in `testi.ts` è quello del tag, **senza** addendum: la variante per Haiku la compone
la mod.

## Jev

- Endpoint `https://api.typesafe.ai/v1/systemone`, modello `jev-latest` (G:414-415). POST con
  `Authorization: Bearer <TYPESAFE_API_KEY>` e `Content-Type: application/json` (G:470-475);
  chiave assente → `RuntimeError("TYPESAFE_API_KEY non impostata")` prima della rete (G:461-463).
- Body (G:465-469), tre chiavi: `model`; `state` = `{"about": STATE_NOTE, "window": <finestra>}`;
  `questions` = `{<chiave>: {"type": "noul", "instructions": <domanda>}}` per le 10 chiavi di
  `QUESTIONS` nell'ordine `core, durable_decision, root_cause_or_workaround, environment_constraint,
  convention_or_preference, discarded_approach, ephemeral, repo_recoverable, open_question, unverified`
  (G:423-434; in `testi.ts` `JEV_QUESTIONS`, `JEV_STATE_NOTE`, `JEV_QUESTION_TYPE`). Serializzato con
  `json.dumps(body)` **senza** `ensure_ascii=False` (G:472): i caratteri non ASCII escono come
  `\uXXXX` (`body_solo_ascii: true` nei vettori). Testo delle domande e nota di stato in inglese
  anche se la finestra è in italiano (G:407-409).
- Testo inviato: la **finestra intera** passata a `evaluate_retain` (G:615: `content`), non quella
  tagliata a 10000, non i claim, non la preview. Nel benchmark le 3 finestre oltre il budget vanno a
  luna tagliate e a Jev intere (vettore `jev.richieste[3]`, 14102 caratteri). Una sola chiamata per
  finestra, sempre con tutte e 10 le domande anche se F1 ne usa 5 (G:410-411, 464).
- Lettura (G:480-486): `answers = data.get("answers") or {}`; per ogni chiave chiesta
  `p = (answers.get(k) or {}).get("noul")`; `p` deve essere `int`/`float` non booleano con
  `0 <= p <= 1`, altrimenti `ValueError("risposta Jev non valida per <k>: <p>")`. `answers` assente o
  chiave mancante danno `... per core: None`. Le probabilità si convertono in `float`.
- F1 (`jev_score`, G:439-446):
  `max(p.root_cause_or_workaround, p.discarded_approach, p.environment_constraint) * (1 - p.ephemeral) * (1 - p.repo_recoverable)`,
  in quest'ordine di operazioni (i vettori riportano i double esatti, es. `0.7290000000000001`).
- Confronto (G:625-626): `if jev_score < float(retain_jev_threshold)` → `action = "skip"`,
  `reason = "jev_rejected"`. Strettamente minore: F1 uguale alla soglia resta `retain` (vettore
  `uguale_alla_soglia`, 0.47). Soglia 0,47 (CFG:46; default C:180).
- Timeout `retain_jev_timeout` = 5 s (CFG:47; default 5.0 C:181), stessa meccanica di `urlopen` +
  scadenza assoluta (G:476-479).
- Errore, timeout, risposta malformata, non JSON, chiave assente → `skip`/`gate_error`,
  `error = "jev: <Tipo>: <messaggio>"` (G:618-624). Jev gira **solo** sui `retain` di luna
  (`skip` e `uncertain` non lo chiamano, G:609) e solo con `retain_jev_enabled` vero (default `true`,
  C:179; CFG:45). `jev_score`, `jev_probs` e `jev_latency_ms` sono valorizzati solo se Jev è stato
  chiamato (G:616-617).

I casi in `jev.casi`: sopra, sotto e uguale alla soglia; chiave `core` assente; `noul` booleano;
`noul` fuori intervallo; `answers` assente; corpo non JSON; HTTP 500; chiave TypeSafe assente;
gate `uncertain` (Jev non chiamato); `retain_jev_enabled: false`.

## Filtro del recall

**Candidati** (REC:276-334). Prompt = `hook.prompt` con `strip()` (REC:71), scartato sotto
`recall_min_prompt_chars` = 24 (CFG:25; REC:266-268) e tagliato a `recall_max_prompt_chars` = 1500
(CFG:26; REC:270-274). Con un bank: POST `/memories/recall` e `results = data["results"]`
nell'ordine del server (REC:279-300); con più bank `multi_recall` (REC:296-298). Taglio
(REC:329-334): `results[:3]` (`recall_max_results`, CFG:15) con un bank, `results[:5]`
(`recall_max_results_multibank`, CFG:16) con più bank. Il filtro parte solo se
`recall_result_filter_enabled` è vero e la lista non è vuota (REC:336); altrimenti tutti i risultati
entrano con `route: "filter_disabled"` (REC:344-352). Chiamata: `route_results(prompt, results,
"gpt-5.6-luna", 0.8, 10.0)` (REC:337-343; CFG:30-32).

**Bypass** (F:169-177). Si tengono solo i risultati che sono dict (F:169): gli indici che seguono
contano su questa lista filtrata (vettore `risultato_non_dict_ignorato`). Punteggio =
`scores.reranker` (F:80-87): assente, non numerico, booleano o non finito → `None`. Se
`score >= 0.8` (F:174, `>=`: 0.8 esatto passa) il risultato entra subito con `route: "bypass"`,
`confidence: "high"`; gli altri diventano candidati `(indice, risultato)`. Senza candidati nessuna
chiamata (`classifier_called: false`, F:179-187).

**Messaggio user** (`classifier_input`, F:90-97), righe unite con `\n`:

```
## Prompt corrente
<prompt[:6000]>

## Memorie da classificare
[<indice>] (<type oppure ?>) <text[:3000]>
```

Gli indici sono le posizioni nella lista tagliata: i bypass mancano e lasciano un buco (es. q05:
`[1]`, `[2]`). `type` assente → `?`. In `testi.ts`: `FILTER_USER_TEMPLATE`,
`FILTER_USER_TEMPLATE_NO_TYPE`. Confronto fatto sulle registrazioni: vedi «Registrazioni».

**Body**: come il gate (stessa `api_json`, F:117-157): `model` = `gpt-5.6-luna`, system =
`CLASSIFIER_PROMPT` (F:63-75, `FILTER_PROMPT`), user = messaggio sopra, `response_format` con
`name: "recall_result_classification"` (F:194), `schema` = `CLASSIFIER_SCHEMA` (F:36-61,
`FILTER_SCHEMA`), `strict: true`; timeout 10 s (CFG:31).

**Validazione della risposta** (F:198-219), ogni violazione → fail-open:
`classifications` non lista; numero di righe diverso dal numero di candidati, o righe non dict
(`numero di classificazioni non valido`); insieme degli `index` diverso dagli indici attesi, o
indici ripetiti (`classificazioni mancanti, duplicate o inattese`); `confidence` fuori da
`{low, medium, high}`; `reason` fuori da `CLASSIFIER_REASONS` (F:25-34).

**Routing** (F:212-239), in ordine di indice crescente: `high` → `automatic` con
`route: "classifier_high"` (dopo i bypass, che restano in testa nell'ordine originale); `medium` →
`optional` con `route: "classifier_medium"`; `low` → `discarded` con `route: "classifier_low"`; ogni
voce porta `confidence` e `classifier_reason`.

**Fail-open** (F:240-252): qualsiasi eccezione (rete, HTTP, non JSON, validazione) → tutti i
risultati validi in `automatic` con `route: "fail_open"`, `confidence: "high"`, `optional` e
`discarded` vuoti, `classifier_called: true`, `error: "<Tipo>: <messaggio>"`. Anche i candidati che
il classificatore avrebbe scartato entrano.

**Esito nell'hook** (REC:388-422). Se `automatic` non è vuoto: si iniettano solo quelle, le
`optional` cadono senza domanda (REC:388-397). Altrimenti, se ci sono `optional`: si salvano nel
pending e Claude riceve `## Hindsight: consenso richiesto` con la domanda «Ho delle memorie che
potrebbero essere utili, le vuoi usare?» (REC:399-412); se il pending non si può scrivere (niente
`session_id` o cache non scrivibile) le `optional` entrano con `route: "fail_open"` (REC:413-420). Le
`discarded` cadono sempre. Iniezione: blocco `## Hindsight persistent memory (advisory, source:
fresh)`, una riga `- (<type>) <text>` per memoria (più `  [entities: ...]` se presenti) e il
trailer `Use as consultative context. Verify mutable facts against the repo.` (REC:195-239). Nei
vettori `filtro.casi[*].esito_hook` è calcolato con questa regola (riprodotta nel generatore, non
eseguita dall'hook).

## Registrazioni

Le 18 righe di `fixtures/hs-golden/esiti.jsonl` con `group: "gold-trinity"` e `rec: true` puntano a
18 file di `fixtures/hs-golden/hindsight-recall/`. Il generatore, per ciascuna, prende
`stdin.prompt` (strip + taglio a 1500), `http[0].response_body.results[:3]` (un bank:
`recall_banks ["auto","core"]` nel repo Trinity si risolve nel solo core, come mostra l'unica
chiamata `hindsight:trinity-project`), fa girare `route_results` vera con la risposta registrata e
confronta: (a) il body della richiesta costruita con `http[1].request_body` registrato, intero
(modello, messaggi, `response_format`); (b) le righe `- (<type>) <text>` dello `stdout` registrato
con le `automatic` del routing. **Tutte e 18 uguali su entrambi i confronti** (il generatore lo
impone con `assert`; esito per record in `vettori-legacy.json` → `registrazioni`).

| id | risultati del recall | bypass (≥ 0.8) | al classificatore | esito del routing |
|---|---|---|---|---|
| q01 | 10 | – | 0, 1, 2 | 2 high, 1 low |
| q02 | 13 | – | 0, 1, 2 | 1 high, 1 medium, 1 low |
| q03 | 11 | – | 0, 1, 2 | 2 high, 1 medium |
| q04 | 15 | – | 0, 1, 2 | 3 high |
| q05 | 7 | 0 | 1, 2 | 1 bypass, 1 high, 1 medium |
| q06 | 9 | 0 | 1, 2 | 1 bypass, 2 high |
| q07 | 4 | – | 0, 1, 2 | 1 high, 2 low |
| q08 | 9 | – | 0, 1, 2 | 2 high, 1 medium |
| q09 | 20 | – | 0, 1, 2 | 3 high |
| q10 | 22 | 0, 1 | 2 | 2 bypass, 1 high |
| q11 | 15 | – | 0, 1, 2 | 2 high, 1 low |
| q12 | 17 | – | 0, 1, 2 | 3 high |
| q13 | 10 | – | 0, 1, 2 | 2 high, 1 low |
| q14 | 23 | 1 | 0, 2 | 1 bypass, 1 high, 1 medium |
| q15 | 9 | – | 0, 1, 2 | 1 high, 1 medium, 1 low |
| q16 | 22 | – | 0, 1, 2 | 3 high |
| q17 | 10 | – | 0, 1, 2 | 3 high |
| q18 | 21 | 0 | 1, 2 | 1 bypass, 2 high |

Nessun record è senza chiamata al filtro: tutti i prompt sono tra 84 e 130 caratteri (sopra la soglia
di 24), tutti i recall hanno almeno 4 risultati e in nessuno i primi 3 sono tutti sopra 0,8. In
tutti i 18 casi `automatic` non è vuoto, quindi le `medium` (q02, q03, q05, q08, q14, q15) sono
cadute senza domanda. Il caso q01 completo (prompt, risultati, richiesta, risposta, esito) è il
primo di `filtro.casi`.

## Pertinenza delle domande gold

`fixtures/benchmark/gold_questions.json` è identico byte per byte a `benchmark/gold_questions.json`
del tag (`cmp`). Lo usa QB (`hindsight_recall_quality_bench.py`):

- `is_relevant(text, patterns, min_hits)` (QB:75-78): `low = (text or "").lower()`; per ogni pattern
  `re.search(p.lower(), low)`; pertinente se `hits >= max(1, min_hits)`. Quindi: **regex**, non
  sottostringa letterale (nessun `re.escape`); maiuscole ignorate abbassando sia testo sia pattern
  (`lower()`, non `casefold`, e senza flag `IGNORECASE`); `min_hits` 0 o assente vale 1; testo `None`
  vale stringa vuota. Il docstring QB:13 dice «regex, IGNORECASE» e il `meta.purpose` del file gold
  «substring/regex, case-insensitive»: il codice fa solo la regex sul testo abbassato.
- Il punto nei pattern è un metacarattere: `0.525` (q05) combacia anche con `0,525` e `0x525`;
  `mise.exe` e `.local/bin` (q11) con `mise-exe` o `xlocal/bin`; `excalidraw.md` (q13) con
  `excalidraw-md`. Nessun pattern del file gold contiene altri metacaratteri (`\ [ ] ( ) | * + ? ^ $`).
- Campo del risultato: solo `r.get("text", "")` (QB:85); `context`, `tags`, `entities` e il resto
  non contano. Rank = posizione 1-based del primo pertinente in `results[:k]` (QB:81-87), `k` =
  `--k` con default 3 (QB:150-152, «= recall_max_results»), `k=None` = lista intera; `None` se nessuno.
  Tutte le 18 domande hanno `min_hits: 1`.

Vettori in `pertinenza.casi` (10 casi: maiuscole, `0.525` contro `0,525` / `0x525` / `0.52`,
`mise.exe` + `.local/bin` con `min_hits` 2, `min_hits` non raggiunto, `min_hits` 0, testo `None`,
`excalidraw.md`) e `pertinenza.rank_primo_pertinente` (stessa lista con `k` 3, 2 e `None`: il
pattern nel campo `context` non conta).

## Dubbi

- **Header sul filo.** Il finto intercetta `urlopen` prima del trasporto: i nomi registrati sono
  quelli che `urllib.request.Request` conserva (`Authorization`, `Content-type`). Gli header che
  `http.client` aggiunge da solo (`Host`, `Content-length`, `User-agent: Python-urllib/3.13`,
  `Connection: close`, `Accept-encoding: identity`) non sono stati verificati sul filo.
- **Ordine delle chiavi nella risposta del modello.** Il commento G:97-99 conta sul fatto che con
  `strict` OpenAI emetta le chiavi nell'ordine dello schema (giudizio di copertura prima della
  action). È un comportamento del fornitore, non verificabile offline; la spec §5.2 lo dice
  «verified 240/240» per Haiku via prompt.
- **Forma completa della risposta Jev.** Il legacy legge solo `answers.<chiave>.noul`; altri campi
  della risposta reale non sono noti da qui.
- **Concorrenza del benchmark.** `--evaluate` usa 4 worker (B:502): le latenze della baseline
  ICH-186 (p50 5,5 s, p95 8,4 s) sono state misurate con fino a 4 chiamate in parallelo a luna e Jev.
- **Esito dell'hook nei vettori del filtro.** `esito_hook` applica la regola REC:388-422 nel
  generatore; l'hook Bash non è stato eseguito (richiederebbe un server). La regola è confermata
  sulle 18 registrazioni tramite lo `stdout` (tutte con `automatic` non vuoto): il ramo «solo
  medium → domanda» non ha una registrazione gold che lo copra.
- **Bytes del body.** I vettori danno il body come oggetto JSON più SHA-256 e lunghezza dei byte di
  Python (`json.dumps` con separatori `, ` e `: `). Un confronto byte per byte in TS richiede di
  riprodurre quei separatori; il confronto sensato per la mod è sull'oggetto (ordine delle chiavi
  incluso) e sulle stringhe dei messaggi.
