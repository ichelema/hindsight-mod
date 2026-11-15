# Ticket di M2–M6 — suddivisione per `/trinity:to-tickets`

Stato: bozza del 2026-10-27, corretta dopo la review di `gpt-bridge:reviewer` (10 finding: 5 veri, 5 veri in parte, tutti
controllati sulle fonti).

**Pubblicati il 2026-10-27:** i ticket da 1 a 33 sono su Linear come ICH-235 … ICH-267, cioè il ticket `n` è ICH-`234+n`,
con 49 archi di blocco nativi. I corpi pubblicati sono passati da una seconda review e valgono più di questa tabella:
alcune righe di questa bozza le hanno precisate seguendo la spec.

**Pubblicati il 2026-11-15 (secondo giro):** i ticket da 34 a 45, i 12 ticket degli strumenti (46–57) e il ticket 58, in
Todo con `ready-for-agent`, 47 archi di blocco nativi, dopo la review di `gpt-bridge:reviewer` e quella di
`trinity:reviewer` su Fable. Lo script è `spec/pubblica-ticket.mjs`. Anche qui i corpi pubblicati valgono più di questa
tabella. Mappa: 34 = ICH-499, 35 = ICH-500, 36 = ICH-503, 37 = ICH-501, 38 = ICH-502, 39 = ICH-504, 40 = ICH-505,
41 = ICH-506, 42 = ICH-507, 43 = ICH-508, 44 = ICH-509, 45 = ICH-510; benchmark `gate`, `filtro`, `recall` = ICH-496,
ICH-497, ICH-498; tool MCP = ICH-511, passaggio = ICH-512; comandi: porta lunga, reflect, mental model e mission =
ICH-513, promote = ICH-514, dream = ICH-515, passaggio = ICH-516; export e import = ICH-517, diagnostica = ICH-518,
passaggio = ICH-519; 58, Python condiviso e benchmark del legacy fuori da Trinity = ICH-520.

Archi cambiati rispetto a questa bozza e alle Note delle spec: il 37 è bloccato da ICH-260 (senza UI le domande saltano
con `no_ui`); export e import dopo ICH-513 (modulo dei comandi ed evento `command`); diagnostica dopo export e import
(chiave `export_dir`); tool MCP e ICH-513 anche dopo ICH-266 (schede del pannello `/hindsight`, decisione dell'utente
del 2026-11-15 nella spec della UI, §13).

Fonti: le cinque spec in `spec/<area>/spec.md`, `PLAYBOOK.md` §6 (M2–M6), §9–§12, le ADR in `docs/adr/`. Sigle: F =
fondamenta (ICH-195), K = knowledge page e failcheck (ICH-196), R = recall (ICH-197), T = retain (ICH-213), U = UI
(ICH-233).

## Regole della suddivisione

- **Archi:** «Bloccato da» elenca solo gli archi diretti; gli archi già implicati da un altro arco sono tolti.
- **`live` solo a funzione completa:** finché l'ultimo ticket di una funzione non accende `live`, il valore `live` vale
  come `shadow`. Accendono `live`: 8 (knowledge page), 10 (failcheck), 15 (recall), 22 (retain). Dopo il 22 il retain
  salva solo le memorie sicure e le domande saltano con `no_ui`: lo stato lo prevede la spec del retain (§10, punto 6).
- **Corpo di ogni ticket:** il modello di `PLAYBOOK.md` §9 dentro le sezioni della skill (`## Parent`, What to build,
  Acceptance criteria, `## Blocked by`). I test richiesti vengono dalle «Decisioni sui test» della spec; i ticket della
  UI riportano i loro casi con `$.ui.mount` su `terminal`, `desktop`, `vscode` e `mobile`.
- **Milestone e parent:** la milestone Linear della fase; il parent è la issue della spec dell'area. Per M5 e M6 il
  parent è la spec della funzione che il ticket verifica o porta a `live`.
- **Test della mod:** `mise run test-mod` esiste già (`mise.toml`). I test di `bun` in `tests/unit` si chiamano
  `*.spec.ts`, perché `claude plugin test` esegue ogni `*.test.ts` della mod e rifiuta `bun:test`; il `tsconfig.json`
  della mod esclude `tests/unit`.

## M2 — Foundation (parent ICH-195)

| # | Titolo | Bloccato da | Cosa consegna | Sezioni |
|---|---|---|---|---|
| 1 | Caricare la mod con `--plugin-dir` e scrivere il log di debug della sessione (pilota) | — | scheletro, porte, manifest 0.1.0 con tutti i campi dell'area «fondamenta» del catalogo, log JSONL per sessione con `session_start`/`session_end`, buffer 1 s, file oltre 3 MiB, regola `deny`, `.gitignore` di `logs`, `mise run test-mod` verde, ciclo §10 fino al merge | F §1, §2, §10, §12 |
| 2 | Redigere i segreti nel core e in ogni evento del log | 1 | `redact` (S1 dal BEGIN all'END), idempotenza, `hasOutcomeSecret`, redazione centrale nel buffer del log | F §11, §10 |
| 3 | Leggere la config effettiva da `/config` e da `hindsight-mod.json`, con chiavi bloccate e flag | 2 | catalogo con default e validità, precedenza, chiavi bloccate, flag solo verso il basso, tipo dei valori, rilettura su `mtimeMs`/`size`/radice, evento `config` con `set`/`unset` per le chiavi `sensitive` | F §3, §4, §5, §6, §10, §2 |
| 4 | Risolvere i bank di scrittura e di lettura come il legacy | 3 | identità del remote, slug, guardia `core_repo`, codifica dei nomi, bank di lettura senza doppioni, `/cd`, evento `bank` | F §7, §10, §2 |
| 5 | Chiamare Hindsight con una porta HTTP a scadenza e i tipi generati | 1 | gara con `$.clock.sleep`, esiti `timeout`/`network`/`http`/`json`, nessuna eccezione, tipi 1.2.1 copiati uguali, `limit` che non compila | F §8 |
| 6 | Tenere lo stato di sessione in `$.store` e cancellarlo a fine sessione | 1 | prefisso `s:<id>:`, scheda `meta` per prima, solo sessioni interattive, nascita dopo `/clear`, coda per chiave, cancellazione a `session.end`, errori dello store | F §9, §2 |
| 7 | Pulire le sessioni morte con il battito | 6 | battito ogni 60 s, sessione morta dopo 10 min, ricerca al massimo una volta al minuto, chiavi orfane, `store_sweep`, conteggio delle domande perse passato a un aggancio per la UI | F §9 (D3) |

## M3 — Memory Engine

| # | Titolo | Bloccato da | Cosa consegna | Sezioni |
|---|---|---|---|---|
| 8 | Iniettare le knowledge page all'avvio, dopo `/clear` e dopo la compattazione | 4, 5 | `classic.SessionStart` con `next(e)` avviato prima dell'attesa, attesa del server 20 s, guardia del budget, pagine, taglio (V1–V3), trailer, `startup`/`clear`/`compact` sì, `resume`/`fork` no, shadow e live, evento `knowledge_page`, chiavi nel manifest | K §1, §2, §3, §4, §5 |
| 9 | Controllare le operazioni fallite dei bank a ogni prompt, in shadow | 4, 5 | `prompt.submit` solo `composer` senza `isMeta` con terminale o desktop, senza `await`, un controllo in volo, paginazione, record, date, gruppi, gravità, testo P0–P2 (A2), evento `failcheck`, chiavi nel manifest | K §1, §2, §6, §7, §8 (testo), §11 |
| 10 | Mostrare l'avviso del failcheck nella fascia, una volta per anomalia | 6, 9 | accende `live`: `ui.render` di `AbovePrompt` sotto `next(e)`, `hasSurvey`, grassetto e a capo, «Chiudi» con `c`, `s:<id>:fc:open`, reload, `fc:seen:`, passi 1, 2 e 5 del §10 con fermata al primo errore | K §8, §10 |
| 11 | Segnalare i retain non arrivati e il reranker degradato nel failcheck | 10 | `recordRetainNotArrived`, `recordRerankDegraded`, chiavi `fc:local:`, `fc:rr:`, `fc:rr-notified`, righe locali, P3, vettore A1, passi 3 e 4 del §10 | K §9, §8, §10 |
| 12 | Cercare le memorie del recall in un bank, con il filtro spento, in shadow | 4, 5 | `prompt.submit`, soglia 24, redazione prima del taglio a 1500, payload, un bank, risposta valida, taglio a 3, ramo «filtro spento», blocco con trailer, shadow staccato, eventi `recall`, `recall_skip`, `recall_truncate`, `recall_error`, chiavi nel manifest | R §1–§6, §9, §10 (filtro spento), §11, §13–§15 |
| 13 | Classificare le memorie con il filtro Haiku via API, con bypass e fail-open | 12 | client Anthropic, SYSTEM/USER/SCHEMA esatti, validazione, bypass da 0,8, livelli, ordine, fail-open, `consent_recall_high`/`medium`, `RecallConsentPort` che fino al 15 risponde `no_ui` | R §1, §10, §11 |
| 14 | Unire più bank con il rerank di Voyage e segnalare il reranker degradato | 11, 12 | ricerche in parallelo, taglio per bank, doppioni, una sola fonte, client Voyage, ordine, soglia 0,6, rerank fallito, `rerank_error`, `max_n` 5, `recordRerankDegraded` con i due messaggi | R §1, §7, §8, §9 |
| 15 | Chiedere le memorie medium nel pannello `hindsight-recall` e accendere il recall | 13, 14 | accende `live`: `$.ui.open` con `focus` e `closeOnEscape`, attesa con `$.process.run(['sleep','0.25'])` fino a 60 s, Sì/No/`s`/`n`, chiusura della persona = No, `unload`, chiusura dopo la risposta, evento `recall_consent` | R §12, §15 |
| 16 | Provare il recall sulle 96 registrazioni golden del legacy | 13, 14 | corpi delle POST a Hindsight e Voyage, scelta, blocco uguale all'`additionalContext`, 3 casi `asked` | R «Decisioni sui test» |
| 17 | Calcolare gli esiti dei comandi come il legacy | 2 | `splitlines`, tokenizer stile `shlex`, nomi dei comandi, sola lettura, `OUTCOME_TEST_LINE`, comando fallito, comando mostrato, riga dell'esito; 31 + 60 vettori | T §5 |
| 18 | Costruire la finestra del retain a fine turno e contare i prompt, in shadow | 3, 6, 17 | `turn.complete` del main loop interattivo, parte veloce prima di `next(e)`, `isAborted`, `$.session.messages()`, passi 1–9 (26 vettori), contatore in `s:<id>:retain`, eventi `retain_skip`, chiavi nel manifest | T §1, §2, §3, §4, §6 |
| 19 | Trovare i candidati del gate con il completamento per documento | 4, 5, 18 | query (9 vettori), recall sui bank di lettura, risposta valida, doppioni e tetto 8, completamento per documento con scadenza comune (9 vettori) | T §7 |
| 20 | Valutare la finestra con il gate `gpt-5.6-luna`, in shadow | 19 | client OpenAI, richiesta e USER, validazione (37 vettori), normalizzazione, sha256 del messaggio user sulle 200 finestre `jev2`, evento `retain_gate` | T §8, §16 |
| 21 | Confermare i `retain` con Jev e gestire gli errori del gate | 20 | client TypeSafe, Jev (12 vettori), F1 e soglia 0,49, sha256 della finestra di Jev, errore → contatore − 1, avviso una volta con `RetainUiPort.log`, decisione punti 1–2, lavoro staccato senza promesse non gestite | T §9, §6, §10, §14, §3 |
| 22 | Salvare in Hindsight le memorie sicure senza domande | 11, 21 | accende `live`: decisione sicura + `save` → POST, item con le chiavi in ordine, `document_id`, tag e scope, metadata con `git()` via `$.process.run`, `recordRetainNotArrived`, `available()` falso → `no_ui`, eventi `retain`, `retain_result`, `retain_error` | T §1, §10, §11, §16 |
| 23 | Scrivere le domande di salvataggio con il context proposto | 22 | forma e chiave delle domande, fila, context iniziale (gate, proposta con PROPOSE_PROMPT, ripiego), `openQuestions` con le forme non valide tolte, scrittura fallita → `no_pending`, evento `retain_question` | T §10, §12 |
| 24 | Rispondere alle domande di salvataggio una volta sola | 23 | `answerQuestion` sì/no, chiave letta e cancellata nella coda, context `explicit`, POST, domanda ripristinata dopo una POST fallita, righe del §14, evento `retain_consent` | T §13, §14 |
| 25 | Chiedere il ritiro delle memorie smentite, con PATCH reversibile | 24 | domanda di ritiro in fila dopo quella di salvataggio, `keep`, PATCH in ordine, ritiro parziale ripristinato, righe del §14, eventi `invalidate_*` | T §10, §12, §13, §14 |

## M4 — Native Control UI (parent ICH-233)

| # | Titolo | Bloccato da | Cosa consegna | Sezioni |
|---|---|---|---|---|
| 26 | Mostrare le domande nel pannello `hindsight-domande`, in fila, con Sì e No | 25 | `RetainUiPort` vero, apertura senza focus da `changed()`, contenuto di salvataggio e ritiro, «1 di N», risposte, chiusura quando la fila è vuota, chiusura della persona = «dopo», reload, `/hindsight-domande`, stile comune (anche per `hindsight-recall`), `ui_error` | U §1–§5, §9, §15 |
| 27 | Cambiare il context nel campo del pannello prima di Sì | 26 | `Input` con bozza per id, Invio che porta il focus su Sì, a capo → spazio, testo su mobile, Sì senza campo senza `context` | U §6 |
| 28 | Mostrare la domanda nella fascia sotto la soglia del pannello | 10, 26 | domanda sopra e avvisi sotto, «pannello in vista» da `$.ui.panes()`, quattro righe, `s`/`n`/`p`, «Apri il pannello» con `focus`, ridisegni con `invalidate` | U §7, §8 |
| 29 | Contare le domande nella riga di stato e fermare il primo `/exit` | 26 | `$.ui.status` al singolare e al plurale, nessuna riga a 0; guardia di `/exit` con `s:<id>:ui:exit`, testo, pannello con `focus`, evento `ui_exit` | U §10, §11 |
| 30 | Avvisare delle domande perse dopo Ctrl+C, `/clear` o un crash | 7, 28, 29 | gestore unico di `session.end` (UI, poi fondamenta, poi `next`), `ui:lost:`, `recordLostQuestions`, raccolta nelle sessioni con la fascia, `s:<id>:ui:open` con il «Chiudi» comune, evento `ui_lost` | U §11, §14 |
| 31 | Aprire l'Inspector `/hindsight-debug` con gli eventi della sessione | 3, 6 | ascoltatore del log (anche con il log spento), ultimi 100 eventi, `Code` con i campi, chiave `debug_panel` (`command`/`auto`), apertura da sola con le sue regole, `s:<id>:ui:debug-closed` | U §12, §3, §1 |
| 32 | Mostrare le chiavi della mod nel pannello `/hindsight`, in schede | 3, 6 | schede per area con `s:<id>:ui:tab`, righe da `$.config.list()`, valori attuali, chiavi segrete come `impostata`/`vuota`, nota del file del progetto, riga bloccata, scheda `Altre`, mobile | U §13, §3 |
| 33 | Cambiare le chiavi dal pannello `/hindsight` | 32 | controlli per tipo, lettura dei campi, validità della config, `$.config.set`, `deny`, valore che vale subito, evento `ui_setting` | U §13 |

## M5 — Verification

Ogni ticket di verifica copre i cinque punti di `PLAYBOOK.md` §6 M5 per la sua funzione (shadow, confronto con la
baseline, benchmark dove esiste un dataset, latenze sulla VPS, resilienza) e i casi del §11 che i test dei ticket 1–33
non coprono già.

| # | Titolo | Bloccato da | Cosa consegna |
|---|---|---|---|
| 34 | Verificare la knowledge page in shadow sulla VPS | 8 | `install-memory-mod`, blocco della mod uguale a quello del legacy, durata dell'attesa a freddo e a caldo, server giù |
| 35 | Verificare il failcheck in shadow sulla VPS | 11 | anomalie contate una volta per coppia `(bank, created)` contro il legacy, durata del controllo, bank irraggiungibile |
| 36 | Verificare il recall: shadow, qualità, latenze e resilienza | 15, 16, benchmark `filtro` e `recall` (ICH-466) | confronto con la baseline (p50 2820 ms, p95 4218 ms del legacy), qualità del filtro, server e Voyage giù, testo iniettato e suo accumulo nel transcript |
| 37 | Provare salvataggi e ritiri del retain su un bank usa-e-getta | 25 | prova non shadow sul server locale: POST, nuovo Sì dopo una POST fallita, PATCH con ritiro parziale, memoria cambiata tra domanda e risposta, scope del bank, ripristino da dump (`PLAYBOOK.md` §11 e §12) |
| 38 | Verificare retain e consenso: shadow, gate e Jev su `jev2`, resilienza | 27, 30, benchmark `gate` (ICH-466) | confronto con ICH-194, doppioni da overlap e da evento ripetuto, due sessioni sullo stesso store, reload, Esc durante il gate, `claude -p` e subagenti |

## M6 — Release

Ogni passaggio a `live` richiede test verdi, nessun finding bloccante, `pg_dump` fresco, rollback provato e
un'osservazione minima prima del passaggio dopo (`PLAYBOOK.md` §12, ADR 0002).

| # | Titolo | Bloccato da | Cosa consegna |
|---|---|---|---|
| 39 | Allineare le regole manuali di `inject-core-behavior.sh` ai flag della mod (Trinity) | 3 | il lavoro che ICH-174 (Done in M0) ha rimandato al passaggio (`doc/inventario-legacy.md`, punto 6) |
| 40 | Passare a live la knowledge page e spegnerla nel legacy | 34 | `knowledge_page_mode: live`, `mental_models_inject_on_start: false` in Trinity |
| 41 | Passare a live il failcheck e spegnerlo nel legacy | 35, 40 | `failcheck_mode: live`, `failcheck_enabled: false` in Trinity |
| 42 | Passare a live il recall | 36, 39, 41 | `recall_mode: live`; il recall del legacy è già spento |
| 43 | Passare a live il retain con la UI delle domande | 37, 38, 42 | `retain_mode: live`; il retain del legacy è già spento |
| 44 | Osservare la mod dopo il passaggio e documentarla | 31, 33, 43 | metriche, periodo e soglie per errori, tempi, duplicati e memorie iniettate (`PLAYBOOK.md` §12); documentazione della mod |
| 45 | Togliere da Trinity il percorso hook di Hindsight | 44 | PR su Trinity: `hooks/hooks.json` e i file Python usati solo dagli hook; i file condivisi con shim, `ops/` e `tools/` restano finché passano gli strumenti |

## Prove assegnate («Da provare nella prima issue» delle spec)

| Ticket | Prova |
|---|---|
| 1 | campi `multiple` per le liste in `/config` |
| 2 | lookbehind di W6 nel motore delle espressioni regolari |
| 8 | `classic.SessionStart` con `clear` e `compact`; tempo proprio fermo nelle pause mentre `next(e)` è in volo; Claude Code aspetta `SessionStart` prima del primo prompt |
| 10 | avviso nella fascia accanto a blast-radius, grassetto, a capo dentro `bodyColumns` |
| 12 | campi numerici svuotabili in `/config` |
| 15 | `sleep` nel `PATH` del PC; Esc e reload durante l'attesa |
| 18 | righe di `$.session.messages()` con più blocchi di testo, con i blocchi `context` del recall e con il corpo di una skill; tempo con 4096 righe |
| 21 | `$.ui.log` e `$.store` dal lavoro staccato dopo il ritorno del gestore |
| 22 | `git` con `$.process.run` sul PC (MSYS2) |
| 26 | soglie di 144 e 110 colonne per l'apertura da `changed()`; `$.ui.open` dal lavoro staccato; pannello dopo un reload |
| 27 | `$.ui.focus` dentro `onSubmit`; `Input` sul desktop |
| 28 | passaggio dalla fascia al pannello quando il terminale si allarga; `focus: true` su un id in attesa; fascia con blast-radius, domanda e avvisi |
| 29 | alias di `/exit`; `$.ui.status` su desktop, VS Code e mobile |
| 31 | soglie del pannello aperto da solo su desktop e VS Code |
| 33 | `$.config.set` ricarica la mod? il pannello resta aperto? |

## Strumenti

L'ADR 0004 porta nella mod, dopo il retain e uno alla volta, i comandi `promote`, `reflect` e `dream`, mission, mental
model e knowledge pages, i tool MCP al posto dello shim, export e import, la diagnostica di `hindsight-check.sh` e i
benchmark. Nessuna delle cinque spec li descrive, quindi non hanno ticket.

**Decisione dell'utente del 2026-10-27:** quattro spec, una per sessione, lanciate dall'utente con `/trinity:to-spec`:

1. **benchmark**, per prima: M5 usa gate, Jev e filtro prima del passaggio a `live` (ticket 36 e 38);
2. **tool MCP** al posto dello shim;
3. **comandi**: `promote`, `reflect`, `dream` e mental model, mission;
4. **diagnostica**, export e import.

Gli estratti del legacy per le quattro spec stanno fuori dal repo, in `~/.claude/tmp/hindsight-mod-strumenti/` sulla VPS
(`benchmark.md`, `shim-mcp.md`, `ops.md`, `check-export-import.md`, `cfg-tag.json`, `tools-mcp.json` con gli schemi dei
16 tool del server). Non vanno nel repo: descrivono il Python per chi scrive le spec, non per chi sviluppa.

**2026-11-14:** `~/.claude/tmp/` è stata svuotata e gli estratti sono persi. `benchmark.md` è stato rifatto dal tag;
gli altri vanno rifatti all'inizio della sessione della loro spec. La spec dei benchmark è `spec/benchmark/spec.md`, su Linear ICH-466 (ADR
0021): propone tre ticket (`gate`, `filtro`, `recall`) che bloccano i ticket 36 e 38 (sezione «Note» della spec).
La spec dei tool MCP è `spec/tool-mcp/spec.md`, su Linear ICH-467 (ADR 0022, 0023): propone due ticket dopo il 43, client e
tool (bloccato da 2, 3, 4, 5 e 43) e passaggio a `live` interattivo (sezione «Note» della spec).
La spec dei comandi è `spec/comandi/spec.md`, su Linear ICH-480 (ADR 0024, 0025, 0026): propone quattro ticket dopo il 43, porta lunga con reflect,
mental model e mission (bloccato da 3, 4, 5 e 43), promote (bloccato anche da 20 e dal ticket 1 dei tool MCP), dream e
passaggio interattivo (sezione «Note» della spec).
La spec della diagnostica, di export e import è `spec/diagnostica-export-import/spec.md`, su Linear ICH-492 (ADR 0027,
0028): propone tre ticket dopo il 43, diagnostica (bloccato da 3, 4, 5, dal ticket 1 dei comandi e da 43), export e
import (bloccato da 3, 4, 5 e 43) e passaggio interattivo (sezione «Note» della spec).

I ticket degli strumenti vengono dopo il 43, salvo quelli dei benchmark che la loro spec mette prima di M5. La rimozione
finale del Python condiviso viene dopo l'ultimo strumento.

## Decisioni aperte

- **Label di 34–45, decisa e applicata il 2026-11-15** (finding 9 della review): `ready-for-agent` su tutti i ticket 34–45 e sui
  ticket degli strumenti, passaggi compresi, come vogliono `PLAYBOOK.md` §5 e §10. Il blocco per il loop è esplicito:
  ogni ticket che chiede una sessione interattiva, una scelta dell'utente (per esempio il passaggio a `live`) o una
  modifica a Trinity porta nel corpo la riga `Interattivo: richiede l'utente, il loop non lo prende.`. Scartato: niente
  label, con l'eccezione scritta nel playbook.
- **Dimensioni:** la review chiedeva di dividere anche la config (3) e il failcheck in shadow (9); la bozza li tiene
  interi. Se una sessione non basta, il ciclo del §10 li spezza.
- **ICH-233** ha la milestone M4 dal 2026-11-15. La sua descrizione su Linear ha ancora la tabella delle schede di prima
  della decisione del 2026-11-15: vale `spec/ui/spec.md` §13.
