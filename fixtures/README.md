# Fixture: dataset etichettati del benchmark legacy (ICH-185)

Copie redatte dei dataset di `hooks/hindsight/benchmark/` di Trinity al tag `legacy-baseline`. La semplificazione del legacy rimuove quella cartella; la suite statistica della mod (`PLAYBOOK.md`, piano di test) misura gate, filtro e rerank su questi file.

Le finestre sono conversazioni reali di Claude Code dell'utente. Il repo `ichelema/hindsight-mod` è privato (controllato con `gh repo view` il 2026-10-17).

`hs-golden/` contiene invece le registrazioni dell'hook del recall rilanciato con `HINDSIGHT_RECORD=1` (ICH-186), per il confronto di M5: metodo e numeri in `doc/baseline-legacy.md`. Anche le 60 registrazioni dei prompt reali contengono testo dell'utente: l'utente le ha volute in git, redatte (2026-10-22).

## Contenuto

| Cartella | File | Cosa sono | Origine |
|---|---|---|---|
| `benchmark/` | `gold_questions.json` | domande gold del benchmark di qualità del recall (`hindsight_recall_quality_bench.py`) | versionato in Trinity |
| `benchmark/` | `bench_corpus_embed_hard.json`, `bench_corpus_rerank.json` | corpus dei benchmark di embedding e rerank | versionato in Trinity |
| `jev2/` | `dataset.jsonl` | le 200 finestre scelte, con `full` (finestra completa con tool call e risultati) e `content` (vista del gate); il rebuild di `windows.jsonl` parte da qui | gitignorato |
| `jev2/` | `windows.jsonl` | le 200 finestre come le vede il gate (input di `hindsight_retain_gate_bench.py`: `--compare-content` lo legge dalla cartella di `--artifacts`, `--evaluate` solo come `benchmark/artifacts/retain_windows.jsonl`) | gitignorato |
| `jev2/` | `retain_labels.jsonl` | 200 etichette gold: `expected_action`, `trap`, `decided_by`, `gist`, `why` | gitignorato |
| `jev2/` | `split.json` | divisione stabile delle 200 finestre in due metà da 100, bilanciate tra `retain` e `skip`: `selezione` per scegliere la soglia di Jev, `controllo` per controllarla (ADR 0015) | ICH-194, `bun spike/ich-194/bench.ts dividi` |
| `jev2/` | `labels_merged.json` | etichette dei due annotatori A e B per finestra | gitignorato |
| `jev2/` | `LABELING.md`, `REVISIONE.md` | istruzioni di etichettatura e revisione delle etichette | gitignorato |
| `jev/` | `windows.jsonl` | 120 finestre; è lo stesso file (SHA-256 uguale) di `ich84/retain_windows.jsonl` e `ich89/retain_windows.jsonl` | gitignorato |
| `jev/` | `retain_labels.jsonl` | 120 etichette usate da ICH-170 (117 finestre misurate) | gitignorato |
| `jev/` | `REVISIONE.md` | revisione delle etichette | gitignorato |
| `ich84/` | `retain_labels.jsonl`, `dedup_selection.json`, `README.txt` | 23 etichette del protocollo ICH-84 e selezione delle finestre (`dedup_selection.json`) | gitignorato |
| `ich89/` | `retain_labels.jsonl`, `candidate_mix.json`, `README.txt` | 23 etichette rigenerate su bank production-like; `dedup_selection.json` è uguale a quello di `ich84/` | gitignorato |
| `ich149/` | `content_compare.jsonl` | 42 confronti del contenuto salvato (gist, why, fatti) | gitignorato |
| `hs-golden/` | `hindsight-recall/*.json` | 96 registrazioni dell'hook del recall: le 18 domande gold con un bank e con due, 60 prompt reali del log di debug; input, config, chiamate HTTP con le risposte, stdout | rilancio del 2026-10-21; originali in `~/.cache/trinity/hs-golden/` sulla VPS |
| `hs-golden/` | `esiti.jsonl` | una riga per esecuzione del rilancio (114), senza testo: gruppo, id, durata, esito, file, chiamate HTTP | rilancio del 2026-10-21 |

Le finestre di `ich84/` e `ich89/` stanno in `jev/windows.jsonl`. Per rilanciare i loro benchmark con `--evaluate`, copiale come `retain_windows.jsonl` in `benchmark/artifacts/`, insieme alle etichette (`retain_labels.jsonl`): `--evaluate` ignora `--artifacts`, che vale solo per `--compare-content`, e scrive lì anche `retain_gate_results.jsonl`.

## Redazione

`redact.py` ha prodotto questi file dagli originali, con queste regole:

1. `SECRET_PATTERNS` del legacy (`lib/hindsight_secrets.py`) → `[REDACTED]`.
2. Chiavi con prefisso di fornitore (`sk-`, `AIza`, `gsk_`, `pa-`, `lin_api_`) e valori finti con `FAKE` → `[REDACTED]`.
3. Credenziali negli URL (`://utente:password@`) → `://[REDACTED]@`.
4. Indirizzi email → `[EMAIL]`. Restano `git@github.com` (sintassi SSH) e `noreply@anthropic.com`.
5. IPv4 → `[IP]`, anche quelli privati (`10.*`, `192.168.*`, `172.16–31.*`). Restano solo `127.*` e `0.*`.
6. L'ID aziendale nei path Windows del PC di lavoro → `user`, anche troncato, in modo coerente (anche nel campo `project`).
7. Chiavi in forma JSON o YAML (`"password": "…"`, `api_key`, `client_secret`, token) → valore `[REDACTED]`.
8. Dominio AD, nome della workstation e nome del file server di rete del PC di lavoro → `DOMAIN`, `WORKSTATION` e `FILESERVER`.

I valori da cercare per le regole 6 e 8 (ID aziendale, dominio, nomi di macchina) non stanno nel repo: sono in `fixtures/redact.local.json`, ignorato da git, nel formato `{"<sostituto>": ["<regex>", ...]}`. Senza quel file `redact.py` non parte.

La redazione lavora sulle stringhe JSON già lette: ogni riga resta JSON valido, con lo stile e le fine riga dell'originale. Le righe senza redazioni restano identiche byte per byte. Lo script controlla con `assert` che, dopo la redazione, nessuna regola trovi più niente e che `id` e ordine delle righe non cambino.

Residui controllati a mano: i pattern più larghi del legacy (`OUTCOME_SECRET_PATTERNS`) trovano solo riferimenti a variabili (`$LITELLM_MASTER_KEY`, `$(...)`) e il segnaposto `LA_TUA_CHIAVE`. I numeri di telefono non ci sono: un pattern di prova ha trovato solo timestamp e UUID. Nelle 96 registrazioni di `hs-golden/` (2026-10-22) `SECRET_PATTERNS` e `OUTCOME_SECRET_PATTERNS` non trovano niente, e il pattern dei telefoni trova solo un hash di commit di Trinity.

Limiti:

- la redazione dei dati personali è automatica: nomi di persone o dettagli personali dentro il testo libero non hanno una regola;
- restano i riferimenti generici al datore di lavoro («PC aziendale», «proxy aziendale», Netskope, «certificato aziendale», `C:\certs\cacert.pem`): le etichette dipendono da quel significato, e l'utente ha scelto di lasciarli (2026-10-21). Una scansione del 2026-10-21 non ha trovato ragioni sociali, domini aziendali negli URL né soggetti di certificato; un nome proprio in testo libero resta fuori dalla portata dei pattern;
- per i dataset `redact.py` riconosce solo JSON compatto: un `.json` indentato che riceve una redazione fa fallire lo script con `ValueError`, senza scrivere il file. Le registrazioni di `hs-golden/` hanno un ramo a parte, che riscrive il record redatto nel formato del recorder (`indent=1`).

Per rifare le copie, ad esempio dopo un cambio delle regole (serve `fixtures/redact.local.json`, che l'utente tiene fuori da git):

```bash
python -I fixtures/redact.py "$TRINITY_PLUGIN_DIR/hooks/hindsight" .
```

Per le registrazioni il terzo argomento è una cartella con la forma `<cartella>/hindsight-recall/*.json` che contiene solo i record da mettere in git:

```bash
python -I fixtures/redact.py "$TRINITY_PLUGIN_DIR/hooks/hindsight" . <cartella>
```

## File esclusi

Non sono dati etichettati, e restano nelle copie fuori da git: sul PC, sul server ZFS locale e sulla VPS (`LOOP.md` §7, sulla VPS con le chiavi sostituite).

- `jev2/pool.jsonl` (259 finestre candidate senza etichetta, l'unico file con chiavi vere sul PC) e `claims.jsonl`;
- batch e parti di lavoro: `jev2/batch*.jsonl`, `labels_A_*`, `labels_B_*`, `jev/part*.jsonl`, `jev/labels_part*.jsonl`, `jev/retain_labels.draft.jsonl`, `jev2/windows_before.jsonl`;
- output dei modelli: `results*.jsonl`, `content_compare.jsonl` di `jev2`, `retain_gate_results.*.jsonl` e `bench-*.log` di `ich84` e `ich89`;
- script e copie: `ich89/ich89_bench_bank.rb`, tutti i `*.bak`.
