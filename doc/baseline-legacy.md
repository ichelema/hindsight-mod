# Baseline del legacy (ICH-186)

Misure del 2026-10-21, tra le 20:09 e le 21:00 UTC, sulla VPS `infomaniak` (Arch Linux), con il server
Hindsight locale su `127.0.0.1:8888` (`api_version` 1.0.0) e Python 3.13.15 di mise.
Legacy: tag `legacy-baseline` (commit `2e58aaf`). Il benchmark del gate gira da una copia del tag
(`git archive`). L'hook del recall gira dal checkout di Trinity `75d8118`: in `hooks/hindsight/`
differisce dal tag solo in due righe di `benchmark/` (percorsi di default sul PC).
Script: `doc/baseline-legacy/`. Nessuna config è cambiata e nessun bank ha ricevuto scritture.

| Misura | Valore |
|---|---|
| Gate su `jev2` (200 finestre), mediana di 3 giri | precisione `retain` 76,7%, copertura 49,3% |
| Durata dell'hook del recall sulla VPS, prompt reali, un bank | p50 2820 ms, p95 4218 ms |
| Durata dell'hook del recall sulla VPS, domande gold, due bank | p50 3088 ms, p95 4557 ms |
| Uso reale dal 2026-08-10 al 2026-10-15 | 680 recall, 193 verdetti del gate, 48 domande di consenso |

## 1. Uso reale: log di debug di Trinity

Fonte: `/Dati/AI/Claude/Trinity/logs/hindsight-debug.log`, JSONL, 6056 righe al momento dell'analisi (2026-10-21). Periodo:
dal 2026-08-10 al 2026-10-15, giorni UTC.

**Due macchine nello stesso file.** La cartella Trinity della VPS è una copia di quella del PC: per
`stat %w` `.git`, `logs/` e il log nascono il 2026-09-28 tra le 23:46:29 e le 23:46:47 UTC. Le righe
precedenti vengono dal PC, dove il recall passava dal tunnel SSH; le successive dalla VPS. Gli errori
di connessione lo confermano: `WinError 10061` di Windows (nell'uso reale fino al 2026-08-15, nei
test eseguiti sul PC fino al 2026-09-26) e `Errno 111` di Linux dal 2026-10-11.

**Eventi esclusi:** 813 dei 5352 del periodo. Li hanno scritti i test unitari del legacy, che usano
il log vero, e le sonde di `tools/hindsight-check.sh`. Regole in `analizza-log.mjs`:

- marcatori: bank `127.0.0.1:<porta>` o `t`, query fisse dei test e delle sonde, sessioni non
  esadecimali (`e2e-sess`, `sess-gat`, `check-test`), anteprime con `e2e`;
- un evento senza firma propria a meno di 3 s da un evento di test è di test, a catena;
- controllo a mano degli eventi tolti per vicinanza e degli eventi reali a meno di 60 s da un test.

Restano 4539 eventi: 4225 del PC (27 giorni con attività, fino al 2026-09-28) e 314 della VPS
(6 giorni, dal 2026-10-03 al 2026-10-15).

| Recall | PC | VPS | Totale |
|---|---|---|---|
| Prompt con recall eseguito | 676 | 4 | 680 |
| di cui con il filtro LLM (formato del log con `routing`) | 537 | 4 | 541 |
| di cui con memorie iniettate | 407 | 1 | 408 |
| Saltati: prompt corto | 208 | 20 | 228 |
| Saltati: recall spento | 1191 | 15 | 1206 |
| Errori: timeout | 71 | 0 | 71 |
| Errori: connessione rifiutata | 2 | 53 | 55 |
| Errori: HTTP 400, 404 e 500 | 5 | 6 | 11 |
| Filtro LLM, p50 / p95 | 2964 / 5401 ms | 1538 / 1942 ms | 2963 / 5401 ms |

Le memorie passate dal filtro: 93 `bypass` (reranker del server ≥ 0.8), 796 `high`, 159 `medium`,
234 `low`, 38 `fail_open` (14 errori del filtro, che inietta tutto).

| Gate del retain | PC | VPS | Totale |
|---|---|---|---|
| Verdetti | 156 | 37 | 193 |
| `retain` | 91 | 2 | 93 |
| `uncertain` | 16 | 12 | 28 |
| `skip` | 49 | 23 | 72 |
| di cui errori del gate | 10 | 11 | 21 |
| di cui respinti da Jev | 0 | 4 | 4 |
| di cui duplicati | 7 | 0 | 7 |
| Latenza del gate, p50 / p95 | 3446 / 4762 ms | 6116 / 8544 ms | 3490 / 7033 ms |
| POST di retain (con esito 200) | 117 (116) | 2 (1) | 119 (117) |

Gli errori del gate sul PC sono 9 risposte `429 Too Many Requests` di OpenAI e un errore di
validazione. Sulla VPS sono 11 `jev: RuntimeError: TYPESAFE_API_KEY non impostata`: in alcune
sessioni l'hook girava senza la chiave di Jev. Jev compare solo nella parte della VPS (6 valutazioni).

| Consenso | PC | VPS | Totale |
|---|---|---|---|
| Domande di salvataggio (`uncertain` o context mancante) | 15 | 7 | 22 |
| risposte «sì» / «no» | 0 / 0 | 0 / 2 | 0 / 2 |
| scartate da un prompt nuovo | 13 | 3 | 16 |
| senza esito nel log | 2 | 2 | 4 |
| Domande sulle memorie `medium` del recall | 25 | 1 | 26 |
| risposte «sì» / «no» | 1 / 1 | 0 / 0 | 1 / 1 |
| scartate da un prompt nuovo | 20 | 1 | 21 |
| senza esito nel log | 3 | 0 | 3 |

Limiti: il log copre versioni diverse del legacy (gate senza modo, `drain` e `deferred`; recall con e
senza filtro) e dice com'è andato l'uso reale, non come si comporta il tag. La parte della VPS è
piccola: dei 63 recall tentati tra il 2026-10-11 e il 2026-10-15, 53 finiscono con la connessione
rifiutata e 6 con HTTP 404. Il log non registra né il `cwd` né la durata dell'hook.

## 2. Gate su `jev2`

`hindsight_retain_gate_bench.py --evaluate` della copia del tag, sulle 200 finestre redatte di
`fixtures/jev2` (67 `retain`, 133 `skip`), con la config del tag: `gpt-5.6-luna`, Jev acceso con
soglia 0.47, 4 worker. `--evaluate` ignora `--artifacts`: finestre ed etichette vanno in
`benchmark/artifacts/` come `retain_windows.jsonl` e `retain_labels.jsonl`, e lì finisce anche
l'output. Senza `--with-dedup`, `--dry-run-extract`, `--compare-content` e `--bench-bank` il gate
non chiama i bank; come guardia `HS_CFG_BANK` punta l'`api_base` a una porta chiusa. Tre giri in
serie, come chiede il protocollo dello script.

| Giro | Precisione `retain` | Copertura | Falsi `retain` | `uncertain` | Respinte da Jev | Latenza p50 / p95 |
|---|---|---|---|---|---|---|
| 1 | 69,6% (32/46) | 47,8% | 14 | 19 | 87 | 5,5 / 8,4 s |
| 2 | 77,3% (34/44) | 50,7% | 10 | 17 | 83 | 5,5 / 8,5 s |
| 3 | 76,7% (33/43) | 49,3% | 10 | 20 | 86 | 5,5 / 8,4 s |
| Mediana per colonna | 76,7% | 49,3% | 10 | 19 | 86 | 5,5 / 8,4 s |

- Precisione: finestre `retain` giuste su tutte le finestre decise `retain`. Le `uncertain` (17–20
  per giro, di cui 15–18 attese `skip`) restano fuori dalla precisione e nella copertura contano come
  mancate; in produzione diventano una domanda di consenso. ICH-170 usa le stesse definizioni.
- Prima di Jev `gpt-5.6-luna` dà `retain` su 127–133 finestre: precisione 42,1–44,9%, copertura
  83,6–85,1%. Jev ne respinge 83–87: 60–63 da scartare e 23–24 da salvare.
- 157 finestre su 200 hanno lo stesso verdetto nei tre giri; 22 finiscono in `retain` solo in
  alcuni giri; 3 non hanno maggioranza. Il voto a maggioranza dà 76,7% (33/43) e 49,3%.
- Nessun errore tecnico. La latenza è quella della sola chiamata a `gpt-5.6-luna`, con 4 chiamate
  in parallelo.
- Il dataset non ha memorie esistenti: duplicati e contraddizioni non sono misurati. ICH-170 aveva
  misurato `gpt-5.6-luna` senza Jev su 117 finestre di `jev` (54,9%): altro dataset, non confrontabile.

Output per finestra (verdetto, motivo, anteprima): `~/.claude/tmp/ich186/out-gate/`, fuori dal repo
e da Trinity.

## 3. Recall: hook rilanciato con `HINDSIGHT_RECORD=1`

Il rilancio esegue `hooks/hindsight/hindsight-recall.sh` come lo esegue Claude Code: JSON su stdin con
`session_id` nuovo per ogni caso, `cwd`, `prompt` e `transcript_path` vuoto; `CLAUDE_PROJECT_DIR` e
cartella del processo uguali al `cwd`. L'isolamento dall'uso reale:

- `HS_CFG_RECALL_ENABLED=true` e `HS_CFG_DEBUG_LOG_FILE` su un file a parte valgono solo nel
  processo; `retain_enabled` resta `false`;
- `XDG_CACHE_HOME` temporanea: pending, outbox, cache e registrazioni restano isolati dall'uso reale.
  Serve anche perché il recorder copia nel record i file di stato della cache per intero. Per lo
  stesso motivo le 18 domande con due bank sono rilanciate alle 20:58 in una cache propria: nel giro
  completo i loro record contenevano i pending lasciati da 3 prompt reali (memorie scelte e motivo
  del filtro);
- prima del rilancio: lettura del codice e un caso di prova. Con una sessione nuova e la cache vuota
  `retain_at_prompt` non trova pending né outbox, e con il retain spento non lancia il worker;
- lo script si ferma se un record contiene una chiamata diversa dalle POST al recall di Hindsight,
  a OpenAI e al rerank di Voyage, o se `retain_enabled` non è `false`. Nessun caso si è fermato. Il
  debug log del rilancio contiene solo `recall`, `recall_skip`, `recall_pending` e `retain_skip`
  con motivo `disabled`.

Casi, 114 esecuzioni in serie, 96 registrate:

- le 18 domande gold in Trinity (un bank, `trinity-project`), con e senza recorder, in ordine alternato;
- 60 prompt reali del log (recall su `trinity-project`), estratti con il seed 186 tra 651 prompt
  distinti, in Trinity;
- le 18 domande gold nel `cwd` di questo repo: due bank, `hindsight-mod` e `trinity-project`, con il
  rerank Voyage del client; i numeri vengono dal rilancio a parte.

Durate a cache calda, solo esecuzioni che arrivano al recall:

| Gruppo | Esecuzioni | Hook p50 / p95 | Recall Hindsight p50 / p95 | Filtro OpenAI p50 / p95 | Rerank Voyage p50 / p95 | Esiti |
|---|---|---|---|---|---|---|
| Prompt reali, un bank | 57 | 2820 / 4218 ms | 769 / 1521 ms | 1982 / 3272 ms (52) | — | 52 iniezioni, 3 domande di consenso, 2 niente |
| Gold, un bank, con recorder | 17 | 3455 / 5690 ms | 817 / 1400 ms | 2464 / 4762 ms | — | 17 iniezioni |
| Gold, un bank, senza recorder | 18 | 3032 / 5764 ms | — | — | — | 16 iniezioni, 2 niente |
| Gold, due bank | 17 | 3088 / 4557 ms | 814 / 1497 ms | 2251 / 3502 ms (10) | 250 / 775 ms | 9 iniezioni, 8 niente |

- **Riferimento per la domanda 4 di ICH-191:** hook intero p50 2820 ms e p95 4218 ms; il solo recall
  di Hindsight p50 769 ms e p95 1521 ms (prompt reali, un bank).
- Cache fredda (prima esecuzione in un `cwd`: slug git e percorso di Python da risolvere): 4434 ms in
  Trinity, 4284 ms in `hindsight-mod`. Sono fuori dalla tabella.
- Costo fisso dell'hook, sul percorso senza rete (prompt corto): 76 ms senza recorder e 81 ms con il
  recorder, mediane di 30 coppie (`misura-recorder.mjs`, alle 20:59). Sul percorso completo il confronto con e
  senza recorder non misura il recorder: la varianza delle chiamate esterne lo copre (differenze
  appaiate da −893 a +2527 ms).
- 3 prompt reali di 20, 21 e 23 caratteri saltano il recall: ad agosto la soglia era 20 (default del
  codice), al tag è 24 (`recall_min_prompt_chars`).
- Le stesse domande non danno sempre lo stesso esito: in Trinity 18 iniezioni con il recorder e 16
  senza.
- Due bank: `hindsight-mod` non restituisce memorie per nessuna domanda gold, e il rerank Voyage con
  soglia 0.6 (`recall_min_rerank_score`) toglie tutti i risultati di `trinity-project` in 7
  esecuzioni su 18. Con un bank vale la soglia del reranker del server (0.45): 34 esecuzioni gold
  su 36 hanno un'iniezione.

**Registrazioni.**

- Tutte e 96: `~/.cache/trinity/hs-golden/hindsight-recall/<UTC>-<pid>.json` (file 0600, cartella 0700).
  I 18 record con due bank del giro completo, sostituiti, stanno in `~/.claude/tmp/ich186/scartati-multibank/`.
- In git: `fixtures/hs-golden/hindsight-recall/`, tutte e 96 redatte con `fixtures/redact.py`.
  5 record cambiano. In `q08` e `q12`, con un bank e con due, il dominio AD del PC di lavoro, citato
  in testi di memorie, diventa `DOMAIN`. In `q08`, ancora con un bank e con due, e in `r53` l'ID
  aziendale diventa `user` (regola 6 di `fixtures/README.md`).
- `fixtures/hs-golden/esiti.jsonl`: una riga per esecuzione, senza testo. Contiene gruppo, id della
  domanda (`q01`–`q18`, `r01`–`r60`), `cwd`, durata, esito, file, chiamate HTTP con le durate e due
  campi: `in_fixtures` (record in git) e `redatto_fixtures` (record cambiato da `redact.py`).
- Le 60 registrazioni dei prompt reali contengono il testo dei prompt dell'utente. La issue le
  voleva fuori da git; l'utente le ha volute in git, redatte (2026-10-22). La redazione toglie
  segreti e valori aziendali, non i dati personali nel testo libero (`fixtures/README.md`, «Limiti»).
  In 3 di queste (`r21`, `r27`, `r59`) il recorder ha sostituito per intero testi di memorie con
  `[REDACTED]` (`redacted: true`). I 60 prompt hanno girato in sequenza nella stessa cache: in 24
  registrazioni `state_before` e `state_after` contengono da 1 a 3 pending lasciati da altri prompt
  reali del rilancio (memorie scelte e motivo del filtro). È lo stato che l'hook ha visto; nessun
  pending viene dall'uso reale.

Limiti: una sola sera e un solo server, con i bank di produzione di quel momento. Le durate di
OpenAI, Voyage e Gemini (embedding dentro il server) cambiano nel tempo. I casi a più turni
(consenso in chat, outbox) restano fuori, come da issue.

## 4. Comandi

Sulla VPS, con le chiavi della shell di login (`OPENAI_API_KEY`, `TYPESAFE_API_KEY`,
`VOYAGE_API_KEY`). Gli script usano i percorsi della VPS e lavorano in `~/.claude/tmp/ich186/`.

```bash
mkdir -p ~/.claude/tmp/ich186 && cp doc/baseline-legacy/* ~/.claude/tmp/ich186/ && cd ~/.claude/tmp/ich186
# 1. uso reale (scrive anche out-log/prompt-reali.json, con testo: resta qui)
bun analizza-log.mjs /Dati/AI/Claude/Trinity/logs/hindsight-debug.log out-log
# 2. gate: copia del tag, tre giri, aggregati
mkdir -p legacy && git -C "$TRINITY_PLUGIN_DIR" archive legacy-baseline hooks/hindsight hindsight.config.json | tar -x -C legacy
./gate-bench.sh 3
bun analizza-gate.mjs out-gate /Dati/AI/Claude/hindsight-mod/fixtures/jev2/retain_labels.jsonl
# 3. recall: un caso di prova, il rilancio completo, le domande con due bank in una cache propria,
#    gli esiti finali (righe con due bank sostituite), gli aggregati e il costo del recorder
bun recall-rerun.mjs prova
bun recall-rerun.mjs completo
bun recall-rerun.mjs multibank
mkdir -p out-finale && { jq -c 'select(.group != "gold-multibank")' out-recall/esiti.jsonl; jq -c '.n += 96' out-multibank/esiti.jsonl; } > out-finale/esiti.jsonl
bun analizza-recall.mjs out-finale
bun misura-recorder.mjs 30
```

Le registrazioni in `fixtures/hs-golden/`, dalla radice del repo. La cache del rilancio contiene solo
i 96 record finali; se contiene altro, serve una cartella con solo i record da mettere in git
(`<cartella>/hindsight-recall/*.json`). Il comando, rifatto il 2026-10-22, dà gli stessi 96 file:

```bash
python -I fixtures/redact.py "$TRINITY_PLUGIN_DIR/hooks/hindsight" . ~/.cache/trinity/hs-golden
```
