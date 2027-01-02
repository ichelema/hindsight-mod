# Playbook — Memory Mod `hindsight-mod` (v2)

Data: 2026-10-16 · Claude Code 2.1.301 · Hindsight 1.4.1 sulla VPS (dal 2026-12-29; 1.3.1 dal 2026-12-02, 1.3.0 dal 2026-11-28, 1.2.1 dal 2026-11-14, ICH-468)

Questo è il **piano unico** del progetto. Sostituisce:

- `C:\Download\PROJECT_PLAYBOOK_CLAUDE_MEMORY_MOD.md` (v1);
- `C:\Download\PLAYBOOK_review_trinity-92.md` (revisione della v1: i suoi allegati sono in fondo a questo file);
- il «Piano di migrazione memoria Hindsight da hook Python a mod TypeScript.md» (rev. 2), rimosso dal repo il 2026-10-16: l'ultima versione è nel commit `502cfa2`, i fatti ancora utili sono nell'allegato E;
- la parte di `C:\Download\Hindsight_semplificazione_plan.md` che riguarda il percorso degli hook.

Il lavoro da fare sta su Linear, progetto «Hindsight-mod». I fatti verificati sul codice stanno negli allegati A–D.

## Scopo e regola guida

Ricostruire la memoria Hindsight di Trinity, oggi hook Bash + Python in `hooks/hindsight/` di Trinity, come mod TypeScript nativa di Claude Code: `hindsight-mod`.

**Regola guida (opzione B).** Dal legacy si prende la **logica**: finestre, soglie, filtri, prompt del gate, payload verso Hindsight. Non si prendono né l'architettura né il codice: i **meccanismi** sono nuovi (tempi, consenso con interfaccia, stato, processi) e il codice si riscrive da zero. Ogni scostamento dalla logica del legacy richiede una ADR approvata.

---

## 1. Decisioni prese

| Decisione | Contenuto | Fonte |
|---|---|---|
| G2 | Progetto a sé: repo `ichelema/hindsight-mod` (percorsi sul PC e sulla VPS in `CLAUDE.md`), codice in `hindsight-mod/` | 2026-10-10, `spec/00-macro.md` §6 |
| Opzione B | Regola guida qui sopra | 2026-10-16 |
| Passaggio graduale | Una funzione alla volta con gli interruttori del legacy: knowledge page → failcheck → recall → retain, poi gli strumenti uno alla volta; rollback = riaccendere l'interruttore | 2026-10-16; strumenti 2026-10-21, ICH-190 |
| ICH-171 | Cancellata: il bridge via file tiene vivo il Python. Haiku nel gate diventa una ADR (ICH-192) | 2026-10-16 |
| Clean room | Chi scrive il TypeScript non legge il Python (regola `deny` di lettura nel repo della mod); prompt, soglie e formati esatti stanno nelle specifiche | 2026-10-16 |
| G1 | «Il Python sparisce» vale per il percorso degli hook e, dopo il retain, per gli strumenti manuali (`/promote`, `/reflect`, `/dream`, mission, mental model e knowledge pages, export/import, `hindsight-check.sh`, benchmark; il bench degli embedding resta accanto al server, ADR 0021) e per lo shim MCP. Fino al loro passaggio restano in Trinity come sono. Dal 2026-10-16 al 2026-10-21 valeva solo per il percorso degli hook («G1 ridotto») | 2026-10-16; cambiata il 2026-10-21, ICH-190 |
| Infrastruttura fuori | Restano fuori dalla mod il server Hindsight (con `mise.toml`), il backup notturno (`hs-db-dump.sh` e il timer), il restore (`hs-db-restore.sh`) e il tunnel SSH (`hindsight-ensure-up.sh`). Lo shim MCP entra nella mod: tool `mcp__hindsight-mod__*` | 2026-10-16; cambiata il 2026-10-21, ICH-190 |
| Baseline | Dai dati che esistono già, in una sessione sulla VPS: log di debug dell'uso reale, benchmark del gate del legacy sulle 200 finestre di `jev2`, hook del recall rilanciato con `HINDSIGHT_RECORD=1` su domande gold e prompt reali. Nessuna config cambia e nessun bank riceve scritture. Tutte le registrazioni del rilancio vanno in git redatte, anche quelle dei prompt reali, che la issue teneva fuori. Dal 2026-10-16 al 2026-10-21 valeva «1–2 progetti pilota, con recall e retain accesi solo lì» | 2026-10-16; cambiata il 2026-10-21 e il 2026-10-22, ICH-186 |
| Macchina di lavoro | L'utente lavora solo sulla VPS; il PC serve solo in emergenza. Baseline, spike e misure si fanno sulla VPS, dove il server è locale; via tunnel dal PC solo se il PC torna in uso. Le prove dal vivo della mod si fanno sulla VPS o sulla macchina Linux locale, mai sul PC Windows (2026-11-17) | 2026-10-21 |
| Legacy congelato | Il percorso hook non si semplifica: resta com'è come riferimento fino al passaggio, poi si toglie. Solo correzioni di bug che bloccano la baseline | 2026-10-16 |
| Linear | Milestone M0–M6, label `adr`, `spike`, `evolve`, `ready-for-agent`, nessuno stato custom | 2026-10-16 |
| Skill di Matt Pocock | Le 26 skill 1.2.3 sono in Trinity (`skills/mattpocock-skills/`, commit `5fd4174`) | 2026-10-16 |
| Consenso | Sempre con i bottoni Sì / No, mai in chat, per salvataggio, ritiro e memorie medium del recall: pannello laterale con il contenuto. Per salvataggio e ritiro, sotto la soglia del pannello (144 colonne, 110 dopo il primo clic su «Apri il pannello») la fascia sopra il prompt, con i tasti `s` e `n`. I casi in cui chiedere stanno in un config per tipo di memoria, con i default di oggi. La domanda del recall trattiene il prompt fino al clic, al massimo 60 s, nel pannello a ogni larghezza e mai nella fascia (2026-10-23; prima «fino al prompt dopo»); quelle di salvataggio e ritiro restano aperte finché l'utente risponde e a fine sessione si scartano, con avvisi. Senza interfaccia il consenso salta e non salva | ADR 0006, 0007, 0008; `spec/retain/us-01-domanda-consenso.md` D1 e D4; 2026-10-21, ICH-190; 2026-10-23, ICH-192 |
| Priorità | Una memoria sbagliata costa più di una memoria persa | `memory/project_decisioni-prese.md` |
| Lingua | Prompt dei modelli in inglese; issue e spec Linear in italiano (la lingua la decide il progetto Linear: senza label `lang:en` vale l'italiano); documenti di lavoro in italiano | idem |
| Nome della mod | `hindsight-mod`, come il progetto (prima `trinity-memory`); i tool che la mod registra si chiamano `mcp__hindsight-mod__<nome>`. `spec/spec.md` (ICH-171, storico) tiene il nome vecchio | 2026-10-21, ICH-190 |
| Config della mod | Config globale in `/config` più un file di override per progetto, con il paletto di `PROJECT_BLOCKED_KEYS`; il file del progetto vince su `/config` e sta alla radice git (fuori da git, in `$.session.root()`, che segue anche `/cd`). La mod non legge il `hindsight.config.json` di Trinity e non legge override dall'ambiente; i default sono i valori effettivi di oggi | ADR 0005; 2026-10-21, ICH-190; radice git 2026-10-23, ICH-192 |
| Debug | Stessi dati di oggi, nel pannello di debug e mai nel contesto del modello | ADR 0009; 2026-10-21, ICH-190 |
| Matrice (Gate A) | Approvata: `doc/inventario-legacy.md`, sezione «Matrice approvata» | 2026-10-21, ICH-190 |
| ADR del primo rilascio | 15 ADR in `docs/adr/`. Gate a fine turno senza processi né outbox (0010); stato in `$.store` con una chiave per sessione o per domanda, senza lock (0011); gli ultimi turni della sessione non si valutano, come oggi (0012); redazione dei segreti estesa a dialogo, prompt del recall e debug (0013) | 2026-10-23, ICH-192 |
| Memoria manuale dell'agente | Nelle sessioni interattive l'agente fa `recall` all'inizio della sessione, di ogni issue e prima delle decisioni architetturali, e `retain` subito dopo decisioni, scelte architetturali, cause radice, comportamenti provati dal vivo e lavoro aperto; regole in `CLAUDE.md`, «Memoria Hindsight». Il loop resta solo con il recall (`LOOP.md` §1) | 2026-11-19, decisione dell'utente |
| Modelli | Prima il benchmark (ICH-194): Haiku contro luna su gate (`jev2`, con e senza Jev) e filtro (18 domande gold); la scelta resta all'utente (ADR 0014, proposta). La soglia di Jev si ricalibra anche se resta luna: scelta su metà di `jev2`, controllata sull'altra, massima precisione a copertura non inferiore a oggi (ADR 0015). Scelta dopo il benchmark: gate `gpt-5.6-luna` + Jev a 0.49, filtro `claude-haiku-5-5` via API Anthropic con una chiave solo per il filtro (ADR 0014 e 0015, accettate) | 2026-10-23, ICH-192; scelta 2026-10-23, ICH-194 |

Input già misurato per le ADR: benchmark ICH-170, Haiku 5.5 `low` + addendum con precisione 72,2% contro 54,9% di `gpt-5.6-luna` su 117 finestre (p50 2,7 s contro 4,4 s). Il prompt è stato messo a punto sulle stesse finestre: serve una controprova sulle 200 di `jev2`. Il legacy su `jev2` (ICH-186): `gpt-5.6-luna` + Jev ha precisione 76,7% e copertura 49,3%, mediana di 3 giri (`doc/baseline-legacy.md`). Benchmark di ICH-194 (2026-10-23, `doc/benchmark-modelli.md`): con Jev luna 69,2% / 52,2%, Haiku 65,5% / 53,7%, Haiku via API con schema nativo (variante fuori vincolo) 74,4% / 43,3%; `jev-latest` è più permissivo del 2026-10-21; soglie candidate 0.49 (luna), 0.44 (Haiku) e 0.42 (Haiku via API).

## 2. Dove vive cosa

| Cosa | Dove |
|---|---|
| Legacy (riferimento, congelato) | Trinity: `hooks/hindsight/`, `hindsight.config.json`, `hooks/hooks.json`. Tag `legacy-baseline` sul commit di riferimento `2e58aaf`, creato il 2026-10-17 (ICH-184) |
| Mod | `hindsight-mod/` in questo repo. In sviluppo si carica con `claude --plugin-dir`. La junction in `~/.claude/mods/hindsight-mod` si crea solo dallo shadow in poi: tutto ciò che sta in `~/.claude/mods` si carica in ogni sessione |
| Progettazione | Questo repo: `PLAYBOOK.md`, `spec/`, `docs/adr/`, `doc/api/`, `memory/` |
| Lavoro da fare | Linear, team ICH, progetto «Hindsight-mod» |
| Server Hindsight | Solo sulla VPS `infomaniak`, su `127.0.0.1:8888`: dai PC tramite tunnel SSH, sulla VPS in locale (allegato C) |
| Loop autonomo | Sulla VPS, una sessione nuova ogni 2 ore: `LOOP.md` |
| Copia completa dei dati | Server locale Arch Linux con ZFS |

## 3. Benefici attesi

```text
OGGI · hook Bash + Python
 prompt ─► bash ─► python ─► recall ─► filtro LLM ─► risposta di Claude
                   └─► worker staccato: gate + JEV sui turni precedenti
                       └─► "Vuoi che salvi?" dentro la chat
 un prompt che non è sì/no scarta la memoria · scade dopo 900 s
 fine sessione ─► gli ultimi turni (fino a 3) non si valutano mai

CON LA MOD · dentro Claude Code
 prompt ─► recall (con tetto di tempo) ─► risposta di Claude
                                          └─► gate + JEV a fine turno
                                              └─► Sì / No nel pannello
 la domanda resta aperta · niente token · un clic
 fine sessione ─► gli ultimi turni non si valutano, come oggi (ADR 0012)
```

| Beneficio | Oggi | Con la mod | Prova |
|---|---|---|---|
| Nessun processo per prompt | bash + python avviati a ogni prompt, insidie MSYS2 (`PYTHONUTF8`, path) | Codice nel processo di Claude Code, uguale su Windows e Linux | B.A |
| Gate a fine turno | Worker staccato; esito atteso fino a 3 s al prompt successivo | `turn.complete`; `$` resta usabile dopo il ritorno dell'hook | B.B, B.G |
| Consenso senza rumore | 22 `uncertain` su 184 eventi del gate (6–9 ottobre); domanda in chat, un prompt per rispondere, ogni altro prompt scarta la memoria | Bottoni che non toccano la conversazione | B.E |
| Modelli scelti dal benchmark (ICH-194, ADR 0014) | OpenAI con `OPENAI_API_KEY` dalla shell del PC | gate su luna e filtro su Haiku via API Anthropic, con `$.http.fetch` e le chiavi da `userConfig` | B.D |
| Pannello di debug (ICH-165) | `*_debug_in_context` sporca il contesto; log JSONL | Pane per turno: candidate, punteggi, verdetti, testo iniettato, tempi | B.E |
| Riga di stato | Il failcheck inietta avvisi | `$.ui.status`: tunnel, pending, ultimo retain | B.E |
| Impostazioni (ICH-172) | `hindsight.config.json` a mano | `userConfig` in `/config`, chiavi `sensitive` nel secure storage | B.F |

## 4. Ambiente e strumenti

- **Claude Code 2.1.301** (mod attive di default da 2.1.287). L'API delle mod è in EARLY ACCESS: i tipi generati in `.claude-plugin/types/` della build installata prevalgono su qualsiasi documentazione (allegato B).
- **Niente build e niente Node/npm a runtime:** il motore carica il `.ts` direttamente. Typecheck: `bunx -p typescript@5 tsc --noEmit --strict`.
- **Test:** `bun test` per il core (nessuna dipendenza nuova), `claude plugin test` per gli handler, `claude plugin validate` per manifest e struttura.
- **Linear:** CLI `$TRINITY_PLUGIN_DIR/skills/linear/scripts/linear.py` (skill `trinity:linear`).
- **Due macchine:** PC Windows e VPS `infomaniak`; percorsi e differenze in `CLAUDE.md`.
- **Aggiornamenti:** durante le misure di M5 va bloccato l'aggiornamento automatico di Claude Code; dopo ogni aggiornamento si rilanciano `validate` e test.
- **Niente infrastruttura nuova:** niente Redis, broker, database aggiuntivi o framework TUI esterni. Le chiamate HTTP verso Hindsight, OpenAI, TypeSafe e Voyage restano.

## 5. Ruoli, agenti e strumenti di lavoro

| Ruolo | Chi o cosa |
|---|---|
| Orchestrator | Sessione principale con i command `trinity:workflow:*` |
| Legacy Analyst | `trinity:scoper` / `trinity:deep-reasoner` lanciati da una sessione in Trinity; produce fatti con path:linea |
| Target Architect | Sessione principale + `trinity:deep-reasoner` |
| Developer | `trinity:fast-worker` o sessione dedicata nel repo della mod, con la regola di clean room |
| Adversarial Reviewer | `/trinity:workflow:3_independent-review` con `model=` e `verify=`: per un reviewer di un'altra famiglia di modelli, per esempio `model=gpt-sol-high verify=sonnet-high` |
| Legacy Verifier | Script di confronto con la baseline (M5) |

**Permessi.** Developer e Reviewer lavorano nel repo della mod con una regola `deny` sulla lettura di `hooks/hindsight/**` di Trinity, scritta con i percorsi di ogni macchina: `D:/AI/Claude/Trinity/…` sul PC, `/Dati/AI/Claude/Trinity/…` e `/mnt/data/AI/Claude/Trinity/…` sulla VPS (`/Dati` è un collegamento). Dal 2026-12-01 un hook `PreToolUse` del repo (`.claude/hooks/clean-room.sh`) ferma anche `Grep`, `Glob`, `LSP` e `Bash` quando la chiamata nomina quella cartella, per la sessione e per i subagenti. È un paletto, non una sandbox. Il merge lo fa solo l'utente.

**Strumenti per fase.**

| Fase | Strumento |
|---|---|
| Interrogatorio su ambiguità, glossario e ADR (M1) | `/trinity:grill-with-docs` |
| Specifiche (ICH-193) | `/trinity:to-spec` |
| Issue di M2–M6 dalle specifiche | `/trinity:to-tickets`: Linear, blocchi nativi, label `ready-for-agent` |
| Worktree per issue | `/trinity:workflow:1_create-worktree` |
| Implementazione | `/trinity:workflow:2_work-issue` con `trinity:tdd`; prima review con `trinity:code-review` |
| Semplificazione (facoltativa) | `/trinity:workflow:2_work-simplify` |
| Verifica end-to-end (facoltativa) | `/trinity:workflow:2_work-verify`; nel loop solo con la ricetta `.claude/skills/verify/SKILL.md` |
| Review avversaria | `/trinity:workflow:3_independent-review` |
| Correzioni | `/trinity:workflow:4_review-fix-loop` (massimo 3 giri) |
| Pulizia | `/trinity:workflow:5_remove-worktree` |

Non si usano `/trinity:implement` né `/trinity:implement-spec`, che si sovrappongono a `2_work-issue`. La configurazione delle skill di Matt per Linear è ICH-189, perché `/setup-matt-pocock-skills` non esiste nella 1.2.3.

---

## 6. Fasi

### M0 — Evidence

Obiettivo: fatti verificati sul legacy e misure di riferimento. Niente codice applicativo.

Issue: ICH-184 inventario, ICH-185 dataset, ICH-186 baseline, ICH-187 tipi API 1.0.0, ICH-188 knowledge base di questo repo, ICH-189 skill di Matt per Linear, ICH-174 regole manuali di `inject-core-behavior.sh`.

**Metodo dell'inventario (ICH-184)**

- Una riga per file, funzione, chiave di config, test e comportamento del percorso hook.
- Colonne: elemento · righe · chiamanti reali · destino (nella mod / resta fuori / si toglie) · proposta PRESERVE/REDESIGN/REPLACE/REMOVE/EVOLVE · prova (path:linea) · VERIFIED / UNVERIFIED / INTENTIONAL CHANGE.
- Un chiamante conta solo se gira davvero: `hooks/hooks.json`, `mise.toml`, unit systemd sulla VPS, comandi slash, altri script. Un riferimento solo nella documentazione o nei test non conta.
- Codice morto: `mise x pipx:vulture -- vulture hooks/hindsight --min-confidence 60`, poi conferma cercando i chiamanti. Attenzione agli heredoc Python dentro gli `.sh` e ai moduli caricati per path.
- Copertura: `mise x pipx:coverage -- coverage run -m unittest`, che non misura il codice nei subprocess.
- Si parte dall'allegato A, già verificato, e lo si completa.
- Non si deduce niente che non sia nel codice o in una traccia.

**Baseline (ICH-186).** Si fa in una sessione sulla VPS, con i dati che esistono già: niente progetti pilota e niente giorni di raccolta. Il log di debug di Trinity (dal 2026-08-10 al 2026-10-15) dà i numeri dell'uso reale: recall, verdetti del gate, consensi, errori. Il benchmark del gate del legacy sulle 200 finestre etichettate di `fixtures/jev2` dà le decisioni con la risposta giusta. L'hook del recall, rilanciato con `HINDSIGHT_RECORD=1` sulle domande gold e su prompt reali del log, dà i casi e il p50/p95 della durata sulla VPS. Nessuna config cambia e nessun bank di produzione riceve scritture. Le conversazioni a più turni non hanno un dataset: consenso in chat e outbox cambiano con il Gate A. Vincoli e criteri di accettazione stanno nella issue. Risultati del 2026-10-21: `doc/baseline-legacy.md`.

**Gate di uscita.**
- Inventario completo con le prove.
- Baseline registrata.
- Dataset salvati e redatti.
- Tipi API della versione sulla VPS.
- Skill configurate.
- Tag `legacy-baseline`.

### M1 — Design & Feasibility

**Gate A — matrice (ICH-190).**
- Ogni riga dell'inventario ha una decisione approvata dall'utente.
- Ogni REMOVE o REPLACE indica ragione, comportamento eliminato, sostituto e test impattati.
- Ogni INTENTIONAL CHANGE rimanda a una ADR.
- Valori di partenza, finché l'utente non decide diversamente:
  - PRESERVE della logica: finestre, gate, JEV, controllo delle contraddizioni, selezione del recall, soglie, timeout, payload;
  - REPLACE dei meccanismi: processi staccati, outbox, file di pending e lock, consenso via chat, debug nel contesto;
  - aggiunte: UI del consenso, Inspector, riga di stato, Settings.
- **Esito (2026-10-21):** matrice approvata, con le incertezze rimaste: `doc/inventario-legacy.md`, sezione «Matrice approvata».

**Gate B — spike (ICH-191).** Mod usa-e-getta in una cartella fuori da `~/.claude/mods`, caricata con `--plugin-dir` in una sessione dedicata, senza scritture sui bank di produzione. Le sei domande:
1. `$.store` è un solo file JSON per plugin: con due sessioni che scrivono insieme si perdono scritture?
2. Un gate lanciato a `turn.complete`: `$.model.complete` e `$.http.fetch` sopravvivono a Esc e al turno successivo?
3. La fascia `AbovePrompt` convive con blast-radius e replay, che la usano già?
4. Recall in `prompt.submit` sulla VPS, dove il server è locale: latenza reale, `Promise.race` con `$.clock.sleep`, comportamento con Hindsight spento. Via tunnel dal PC solo se il PC torna in uso.
5. `session.end` ha 1,5 s in tutto: bastano per salvare la coda in `$.store`?
6. In `claude -p` e nei subagenti non c'è UI: il consenso deve saltare senza salvare.

Se un requisito non è supportato, si decide un compromesso e lo si fa approvare prima delle specifiche.

**ADR (ICH-192).**
- Si registrano le decisioni del §1.
- Si decidono:
  - modello del gate: luna, oppure Haiku + addendum con la controprova su `jev2`;
  - modello del filtro del recall: prima il benchmark;
  - consenso e stato in `$.store`, con le decisioni dell'utente del 2026-10-21: domanda aperta senza TTL, scarto a fine sessione con avvisi, config dei casi;
  - coda di fine sessione;
  - redazione dei segreti: è un cambiamento voluto, perché oggi si redige solo l'output dei comandi Bash;
  - ricalibrazione della soglia JEV 0.47 se cambia il modello del gate;
  - precedenza tra `/config` (`userConfig`) e il file di override della mod nel progetto.
- **Esito (2026-10-23):** 15 ADR in `docs/adr/`, 14 accettate. L'ADR 0014 (modelli) resta proposta fino al benchmark di ICH-194, che blocca ICH-193; dopo il benchmark l'utente la accetta il 2026-10-23. Gli ultimi turni della sessione non si valutano, come oggi (ADR 0012): niente coda di fine sessione.

**Gate C — specifiche (ICH-193).**
- Specifiche per area (fondamenta, knowledge page e failcheck, recall, retain, UI), con prompt, soglie e payload esatti come li vuole la clean room.
- Contratti testabili, cose fuori perimetro, differenze legate ad ADR.
- Poi `/trinity:to-tickets` crea le issue di M2–M6: piccole, verticali, con le dipendenze native.
- Le evoluzioni non necessarie al primo rilascio vanno nel backlog `evolve`.

**Contratti obbligatori**

- **Retain:**
  - definizione di turno, con `turn_incomplete` e `drop_unanswered_tail`;
  - finestra di 4 turni ogni 3 prompt valutati, con 1 turno in comune con la precedente;
  - budget di 10.000 caratteri;
  - gate con prompt versionato;
  - JEV binario sui soli `retain`;
  - controllo delle contraddizioni;
  - consenso e ritiri;
  - idempotenza (`document_id` stabile);
  - ultimi turni della sessione non valutati, come oggi (ADR 0012).
- **Recall:**
  - soglia di 24 caratteri e taglio a 1500;
  - multi-bank e rerank, sia del server sia del client in multi-bank;
  - filtro LLM con bypass da 0,8;
  - consenso per i medium;
  - taglio a 3 o 5 risultati;
  - formato iniettato;
  - tetto di tempo, oltre il quale il prompt parte senza memoria.
- **Knowledge page e failcheck:** come nell'allegato A.10.
- **Sicurezza:** redazione secondo la ADR. Le memorie sono dati non attendibili, non istruzioni.
- **Stato:**
  - eventi ripetuti e retain doppi;
  - pending dopo un riavvio;
  - più sessioni sullo stesso `$.store`;
  - memorie cambiate dopo la domanda.
- **UI:** pannello del consenso con il contenuto e Sì / No (per salvataggio e ritiro la fascia sotto la soglia del pannello, 144 colonne o 110 dopo la prima apertura; la domanda del recall sempre nel pannello; ADR 0007 e 0008; il context lo decide la spec), riga di stato, Inspector, Settings.
- **Configurazione:**
  - `userConfig` globale, con `sensitive` per le chiavi;
  - file di override della mod nel progetto, con le chiavi che un progetto non può cambiare (`PROJECT_BLOCKED_KEYS`);
  - niente override dall'ambiente; la mod non legge il `hindsight.config.json` di Trinity.

### M2 — Foundation

- **La prima issue è un pilota di infrastruttura** che percorre tutto il ciclo del §10, fino al merge.
- **Scheletro:**
  - `hindsight-mod/` (struttura al §7), con il core puro dietro porte (`HttpPort`, `StorePort`, `ClockPort`, `ModelPort`…);
  - client Hindsight tipizzato con i tipi generati (ICH-187);
  - configurazione, debug log, regola `deny` della clean room;
  - task mise: `test-mod`, `install-memory-mod`.

### M3 — Memory Engine

- Stessa logica del legacy, meccanismi nuovi, in quest'ordine: knowledge page → failcheck → recall → retain.
- Dopo il retain, uno alla volta, gli strumenti: comandi, tool MCP, export e import, diagnostica, benchmark (decisione del 2026-10-21). Milestone e issue le fissano le spec di ICH-193.
- Ogni funzione nasce dietro un flag `off | shadow | live` in `userConfig`.

### M4 — Native Control UI

- **Pannello del consenso** con il contenuto e Sì / No; per salvataggio e ritiro, sotto la soglia del pannello (144 colonne, 110 dopo la prima apertura) la fascia sopra il prompt, affiancata a blast-radius e replay con `next(e)`, con i tasti `s` e `n` (ADR 0008).
- **Riga di stato** con `$.ui.status`.
- **Inspector** (ICH-165): Pane con un'alternativa sotto le 144 colonne.
- **Settings** (ICH-172): `userConfig`.

### M5 — Verification

Per ogni funzione:
- shadow;
- confronto con la baseline;
- benchmark sui dataset;
- latenze sulla VPS;
- prove di resilienza.

Dettagli ai §11 e §12.

### M6 — Release

- **Passaggio per funzione:** nello stesso momento flag `live` nella mod e interruttore spento nel legacy.
- **ICH-174:** le regole manuali iniettate da `inject-core-behavior.sh` devono seguire lo stato della mod.
- **Pulizia:** alla fine si rimuovono il percorso hook da `hooks/hooks.json` e i file Python, con una PR su Trinity.
- **Chiusura:** documentazione e osservazione dopo il passaggio.

---

## 7. Struttura di questo repo

```text
hindsight-mod/                      # repo ichelema/hindsight-mod (G2)
├── PLAYBOOK.md                     # questo file
├── CLAUDE.md                       # regole brevi (§8) e puntatori
├── LOOP.md                         # loop autonomo sulla VPS
├── loop/                           # script, prompt, regole e unit systemd del loop
├── memory/                         # base di conoscenza indicizzata
├── spec/                           # specifiche per area (Gate C)
├── docs/adr/                       # ADR
├── docs/agents/issue-tracker.md    # config delle skill di Matt (ICH-189)
├── doc/api/                        # contratto OpenAPI e tipi generati
├── doc/claude-mod/, doc/claude-code-mods-documentazione/   # documentazione sulle mod, fuori da git
└── hindsight-mod/                  # la mod
    ├── .claude-plugin/plugin.json  # manifest e userConfig (flag per funzione)
    ├── .claude-plugin/types/       # generati dal motore, ignorati da git
    ├── hooks/hooks.json            # { "modules": ["./register.ts"] }
    ├── hooks/register.ts           # unico punto che conosce $
    ├── src/core/                   # logica pura, nessun import di claude-code
    ├── src/hindsight/              # client tipizzato e .d.ts copiato
    ├── src/ports/                  # porte, adapter su $, fake per i test
    ├── src/ui/                     # fascia, riga di stato, Inspector
    ├── tests/unit/                 # bun test
    ├── tests/mod/                  # claude plugin test
    ├── fixtures/                   # dataset e casi redatti
    └── bench/                      # misure e report
```

Nessuna build e nessun `package.json` necessari. La struttura si conferma dopo lo spike (Gate B).

## 8. Regole per il `CLAUDE.md` di questo repo

- Chi sviluppa non legge il legacy (regola `deny`).
- Niente funzionalità inventate; niente `any` né cast per nascondere problemi.
- Test obbligatori; niente chiamate remote nei test unitari.
- Niente scritture su bank Hindsight di produzione nei test.
- Niente segreti nei log, nelle fixture o nei commit.
- Niente import di `claude-code` in `src/core`.
- Tipi Hindsight generati, mai scritti a mano.
- Niente merge automatico.
- Comandi unici e documentati per test, typecheck e validazione.

## 9. Modello di issue (il testo delle issue è in italiano; i nomi dei campi restano in inglese)

```text
Title: [verb + concrete behavior]
Milestone / Labels / Dependencies:
Objective:
Source spec + version:
Scenario / input:
Expected behavior + side effects:
Intentionally different from legacy? [No / approved ADR]:
Scope / Out of scope:
Acceptance criteria (measurable):
Required automated tests:
Performance / security constraints (if any):
Definition of Done:
```

## 10. Ciclo standard per ogni issue

1. **Selezione.** Si prende la prossima issue in `Todo` senza blocker; quelle nate dalle specifiche hanno la label `ready-for-agent`. Si congela la versione della specifica e si crea il worktree con `/trinity:workflow:1_create-worktree`. Ogni issue parte in una sessione nuova.
2. **Implementazione.** `/trinity:workflow:2_work-issue`:
   - TDD sui contratti con `trinity:tdd`, solo lo scope della issue;
   - test mirati, typecheck, suite completa e `claude plugin validate`;
   - prima review con `trinity:code-review`;
   - poi, facoltativi, `/trinity:workflow:2_work-simplify` (semplificazione) e `/trinity:workflow:2_work-verify` (verifica end-to-end; nel loop solo con la ricetta di progetto);
   - davanti a un'ambiguità ci si ferma e si chiede all'Architect.
3. **Review avversaria.** `/trinity:workflow:3_independent-review`.
   - Cosa cerca: controesempi, input avversi, eventi duplicati, race, errori remoti, regressioni di sicurezza, codice non richiesto.
   - Ogni finding porta prova, gravità e contratto violato.
4. **Correzioni.** `/trinity:workflow:4_review-fix-loop`, massimo 3 giri. Se resta un problema: rapporto e decisione dell'utente. L'accordo tra modelli non vale come test superato.
5. **PR.** Solo con test verdi, nessun finding bloccante e documenti aggiornati. Il testo dice: cosa cambia, riferimenti alla specifica, test eseguiti, differenze, rischi, come tornare indietro.
6. **Merge.** Lo fa solo l'utente. Done lo imposta l'automazione GitHub → Linear al merge.

Si lavora prima in serie. Dopo l'issue pilota, in parallelo solo su issue indipendenti, in worktree separati.

## 11. Test

| Suite | Cosa verifica | Come |
|---|---|---|
| Unit | finestre, soglie, redazione, dedup, stati | `bun test`, dipendenze finte |
| Contratto | input, output e side effect per area | fixture approvate, interfacce pubbliche |
| Mod | eventi, contesto iniettato, UI, riavvio | `claude plugin test` (mock di `http.fetch`, `store`, `clock`), `claude plugin validate`, sessione reale |
| Integrazione | Hindsight, gate, JEV, Voyage | bank usa-e-getta sulla VPS; scritture e ritiri su dati veri solo nell'istanza del server locale, con rollback ZFS |
| Confronto con la baseline | stessa logica del legacy | stessi scenari, confronto di decisioni e chiamate a Hindsight; differenze ammesse solo se c'è una ADR |
| Statistica | qualità di gate, filtro e rerank | dataset etichettati: `jev2` (200), ICH-170 (117), `gold_questions.json` |
| Sicurezza e resilienza | segreti, prompt injection, timeout, tunnel giù, crash, concorrenza | fault injection e prove di recupero |
| Prestazioni | latenza del prompt, p50/p95, token iniettati, chiamate remote | stessa macchina (la VPS) e versioni, cache fredda e calda |

**Casi che non devono mancare**

- [ ] Finestra di 4 turni ogni 3 prompt valutati; turno incompleto (prompt accodato, interruzione); ultimi turni della sessione non valutati (ADR 0012).
- [ ] Gate e JEV:
  - verdetti `retain`, `skip`, `uncertain`;
  - JEV sopra e sotto 0.47, e in errore.
- [ ] Consenso:
  - risposte Sì, No e `context: …`;
  - riavvio con la domanda aperta;
  - domanda ancora aperta dopo un prompt nuovo.
- [ ] Duplicati da overlap o da evento ripetuto; stesso candidato in sessioni diverse.
- [ ] Contraddizione → domanda di ritiro; ritiro rimandato se c'è già una domanda; memoria cambiata nel frattempo.
- [ ] Prompt e candidati del recall:
  - prompt sotto e sopra i 24 caratteri, oltre i 1500;
  - nessun candidato;
  - bypass da 0,8;
  - solo medium → consenso;
  - taglio a 3 o 5;
  - multi-bank con Voyage giù.
- [ ] Testo realmente iniettato e suo accumulo nel transcript.
- [ ] Redazione secondo la ADR: prima delle chiamate esterne, nell'Inspector e nei log; nessun segreto nelle fixture.
- [ ] Tunnel giù, Hindsight lento, timeout di `$.http.fetch` (in gara con `$.clock.sleep`), errore parziale.
- [ ] Due sessioni sullo stesso `$.store`; ricarica della mod; crash; Esc durante il gate.
- [ ] Terminale sotto la soglia del pannello (144 colonne, 110 dopo la prima apertura); fascia condivisa con altre mod; `claude -p` e subagenti senza UI.
- [ ] Ritiri solo su bank isolati; nessun endpoint distruttivo senza scope verificato e dump fresco.

**Come si misura la parità**
- La logica deterministica si confronta in modo esatto.
- Le risposte dei modelli si fissano dalle registrazioni per provare l'orchestrazione; la qualità si prova a parte, sui dataset.
- Le prestazioni si misurano a parità di macchina, versioni e dati, sulla VPS.
- PASS solo con una prova: un comportamento non testato è UNVERIFIED, non «equivalente».

## 12. Shadow, sicurezza, rilascio e rollback

- **Shadow per funzione:**
  - la mod calcola sugli stessi eventi del legacy, senza scrivere su Hindsight e senza iniettare;
  - il recall in shadow legge i bank veri in sola lettura e raddoppia le chiamate a Voyage e OpenAI;
  - se serve, `prompt.attachment` toglie il contesto dell'hook legacy.
- **Prima di ogni passaggio live:** test verdi, nessun finding critico, `pg_dump` fresco sulla VPS.
- **Backup:**
  - `pg_dump` giornaliero sulla VPS, ripristino con `mise run db-restore`;
  - snapshot dalla console Infomaniak solo per modifiche al server;
  - copia completa sul server locale con ZFS.
  - La prova di ripristino si fa dal file `.dump` su un'istanza temporanea nel server locale, mai sopra la produzione.
- **Rollback di una funzione:** interruttore riacceso nel legacy e flag `off` nella mod. Mai tutti e due attivi, per non elaborare due volte.
- **Criterio di rilascio:**
  - contratti accettati;
  - differenze volute dichiarate in ADR;
  - nessuna regressione bloccante;
  - prestazioni misurate;
  - rollback provato.
- **Dopo il passaggio:** si osservano errori, tempi, duplicati e memorie iniettate; la decisione finale è dell'utente.
- **Restano fuori dalla mod** come eccezioni approvate: server Hindsight, backup notturno, restore, tunnel ed `ensure-up`. Lo shim MCP e gli strumenti manuali entrano nella mod dopo il retain (decisione del 2026-10-21).

## 13. Rischi e limiti noti

- **API delle mod:**
  - è in EARLY ACCESS ed è già cambiata tra 2.1.295 e 2.1.301 (B.L);
  - il core resta dietro porte e i tipi della build installata fanno da riferimento.
- **`$.http.fetch`:** non ha un timeout per chiamata (30 s fissi, letti nel binario), quindi va sempre in gara con `$.clock.sleep` (B.G).
- **`$.model.complete`:** non ha un parametro per lo schema JSON. La risposta va validata e, se non è valida, non si salva (B.D).
- **`$.store`:** 4 MiB in tutto, uno per plugin. Le chiavi vanno prefissate per progetto e sessione; con più sessioni le chiavi distinte non si perdono, il read-modify-write della stessa chiave sì (B.F; spike ICH-191 §1; ADR 0011).
- **Ricarica della mod:**
  - interrompe le chiamate al modello in corso e uccide i processi figli;
  - lo stato in sospeso va in `$.store`, non in variabili (B.G).
- **Interfaccia:**
  - un Pane aperto dalla mod di sua iniziativa compare solo da 144 colonne, da 110 dopo che la persona l'ha aperto una volta; aperto da un prompt, un comando o un clic della persona compare a ogni larghezza (spike ICH-191 §3 e §7, ADR 0008);
  - la fascia `AbovePrompt` è condivisa con altre mod (B.E).
- **Contesto iniettato:** resta nel transcript e si accumula (B.C).
- **Chiave TypeSafe:**
  - è in chiaro in `~/.claude/settings.json`, scritta dal template chezmoi;
  - per la mod servono `claude plugin configure` o la variabile d'ambiente;
  - va ruotata, perché è stata stampata per errore in una sessione.
- **Server di produzione unico:** si usano bank isolati e dump prima dei test che scrivono (allegato C).

## 14. Il legacy e gli altri piani

- **Percorso hook del legacy:**
  - non si semplifica: resta com'è fino al passaggio, perché è il riferimento per inventario e baseline;
  - poi si toglie.
- **`Hindsight_semplificazione_plan.md`:** sospeso.
  - La sua Fase 1 confluisce in ICH-184.
  - D1 (tenere il recorder) e D2 (salvare i dataset, ICH-185) sono decise.
  - Il resto riguarda gli strumenti, che dal 2026-10-21 entrano nella mod dopo il retain: si riprende, se serve, al loro passaggio.
- **Piano rev. 2:**
  - superato su bridge (M1–M3), regole di porting 1:1 e replay golden identico;
  - restano validi porte e adapter, flag `off | shadow | live`, tipi generati dall'OpenAPI, il principio «una issue = una sessione»;
  - il file è stato rimosso il 2026-10-16 (ultima versione nel commit `502cfa2`); i fatti sull'API di Hindsight sono nell'allegato E.
- **ICH-171:** cancellata.

## Primo incarico per una sessione nuova

> Lavora su ICH-184 seguendo `PLAYBOOK.md`, milestone M0. Non scrivere codice applicativo e non modificare nulla nel legacy. Parti dall'allegato A, verifica ogni riga sul codice di Trinity al tag `legacy-baseline`, aggiungi ciò che manca e produci l'inventario con la colonna «destino». Alla fine scrivi un rapporto con i punti che richiedono una decisione dell'utente.

---


## Allegato A — Legacy verificato sul codice

Radice: Trinity (`$TRINITY_PLUGIN_DIR`) a HEAD `df0b7f6`. Abbreviazioni: CFG = `hindsight.config.json`; HJ = `hooks/hooks.json`; MISE = `mise.toml`; REC = `hooks/hindsight/hindsight-recall.sh`; W = `hooks/hindsight/hindsight-retain-worker.py`; FC = `hooks/hindsight/hindsight-failcheck.sh`; MM = `hooks/hindsight/hindsight-mm-inject.sh`; EU = `hooks/hindsight/hindsight-ensure-up.sh`; G = `hooks/hindsight/lib/hindsight_retain_gate.py`; F = `hooks/hindsight/lib/hindsight_recall_filter.py`; MB = `hooks/hindsight/lib/hindsight_multibank.py`; RL = `hooks/hindsight/lib/hindsight_recall_lib.py`; C = `hooks/hindsight/lib/hindsight_config.py`; S = `hooks/hindsight/lib/hindsight_secrets.py`; RCD = `hooks/hindsight/lib/hindsight_recorder.py`.

Nota: il commit `a0ed3ce` (16 ottobre) ha tolto lo Stop hook `hindsight-retain.sh` e la coda `hs-retain-queue/`: il retain gira dentro l'hook del recall.

### A.1 Finestre e turni

- Il retain scatta ogni 3 prompt valutati (`retain_every_n_turns`, CFG:40; W:385-415). La finestra copre 3+1 = 4 turni (`retain_overlap_turns`, CFG:38; W:1007-1009); finestre consecutive condividono 1 turno (W:460-469). `HS_RETAIN_FORCE` salta il throttling senza far avanzare il contatore.
- Ultimo blocco incompleto: non gestito. L'ultimo turno di una sessione non viene mai valutato (W:21); fino a 3 turni dopo l'ultimo multiplo di 3 si perdono; non c'è hook Stop né SessionEnd (HJ).
- Un turno inizia con un messaggio `user` con testo umano (non vuoto dopo `strip_memory_block`, che non inizia con «<»): esclusi `tool_result` e wrapper `<system-reminder>` (W:483-511). `drop_unanswered_tail` toglie il prompt appena inviato (W:317-336); al primo prompt l'esito è `no_transcript` (W:997-1000).
- Si leggono solo le ultime 200 righe del transcript (W:223-239): con molto tool use la finestra può avere meno di 4 turni. Budget 10.000 caratteri con priorità all'ultimo prompt e all'ultima risposta (C:167; W:700-757). Tool call escluse (CFG:39); esiti dei Bash falliti e righe dei test entrano sempre (W:620-697).
- `turn_incomplete`: ultimo record assistant con `tool_use` (prompt accodato a metà turno) oppure «The user doesn't want to proceed» / «[Request interrupted by user» (W:128, 339-357); il turno si salta prima del throttling e rientra nella finestra dopo (W:1001-1005).

### A.2 Gate del retain

- Una chiamata LLM: `GATE_PROMPT` (G:128-154); input = finestra + memorie esistenti (G:392-403); schema strict `GATE_SCHEMA` (G:94-124): `durable_claims` (max 5), `covered_by`, `contradicted`, `contradiction_reason`, `action`, `reason`, `preview`, `context`.
- Modello `gpt-5.6-luna`, timeout 20 s (CFG:43-44). Chiamata `urllib` POST diretta a `https://api.openai.com/v1/chat/completions`, Bearer `OPENAI_API_KEY`, `response_format` `json_schema` strict (F:23, 117-157); URL sovrascrivibile con `HS_OPENAI_URL`; chiamata in G:509-516. Niente LiteLLM.
- Candidate di dedup: recall sui `recall_banks`, solo `world`/`experience`, top-8, più completamento per documento con GET `/memories/list?document_id&state=valid`, fino a 40 (G:186-389).
- Estrazione dei fatti sul server, asincrona (`async:true`, W:1149): `gpt-5.6-luna` provider `openai-responses` (MISE:84-86) con `retain_mission` (CFG:55). Il client mette in testa alla finestra claims e preview (G:637-646; W:1135-1136).
- Errore tecnico o schema violato → nessun salvataggio (G:602-608; W:1052-1081).

### A.3 JEV

- TypeSafe Jev (ICH-163), API remota: POST `https://api.typesafe.ai/v1/systemone`, modello `jev-latest` (G:414-415), chiave `TYPESAFE_API_KEY` (G:461-463). 10 domande `"noul"` sulla finestra, ogni risposta è una probabilità 0–1 (G:417-487).
- F1 = max(p_root_cause_or_workaround, p_discarded_approach, p_environment_constraint) × (1−p_ephemeral) × (1−p_repo_recoverable) (G:439-446). Soglia 0.47 (CFG:46; G:625), timeout 5 s (CFG:47).
- Ternario del gate: `retain`/`skip`/`uncertain` (G:73-91). Jev solo sui `retain` (G:609-610); sotto soglia → `skip` `jev_rejected` (G:625-626); errore/timeout/chiave assente → `skip` `gate_error` (G:617-624).

### A.4 `uncertain` e consenso

- `uncertain` o context vuoto → POST pronta in `hs-retain-pending/<sha256(session\0cwd)>.json` (W:1177-1185; G:728-739; F:300-304, 348-391).
- Due canali: `systemMessage` visibile («Hindsight: Vuoi che salvi questa memoria? — … (sì/no)») e `additionalContext` che chiede a Claude di chiudere la risposta con la domanda (W:1189-1260). Con context vuoto: «Salvo questa memoria con context «<PROPOSTA>»? (sì / no / context: …)» (W:1199-1230).
- Esito da un outbox, fuso nel JSON del recall se pronto entro 3 s, altrimenti al prompt dopo (REC:98-105, 147-167; W:1469-1540, 1696-1713).
- Risposta al prompt successivo, sincrona (W:1714-1743; G:742-826). Sì: sì, ok, va bene, certo, procedi, yes, perfetto, «salvala» (F:261-285; G:673-683); anche `context: <testo>` (G:661-664). Dopo un sì: POST, timeout 10 s; context risolto in ordine esplicito → gate → proposta nel transcript → repo/branch (G:698-725, 771-797); POST fallita → pending ripristinato (G:798-817). Qualsiasi altro prompt scarta il pending con avviso (W:1607-1623).
- TTL del retain: costante `RETAIN_PENDING_TTL = 900.0`, non configurabile (G:649, 746). `recall_pending_ttl` (CFG:33) vale solo per i medium del recall (REC:75, 248, 258).

### A.5 Contraddizioni e invalidazione

- Controllo nella stessa chiamata del gate: `contradicted` + `contradiction_reason` sulle candidate (G:105-108, 138-142, 548-571).
- Mai automatica: «Ritiro la memoria contraddetta? — «…» (bank X) Motivo: … (sì/no)» (W:817-879), pending in `hs-invalidate-pending` (G:837-853); PATCH solo dopo un sì (G:856-916), reversibile (W:1637). Se c'è già la domanda del retain, il ritiro va al primo turno libero (W:882-956, 1273-1276).
- Obsolescenza: nessuna logica nel client; sul server recency decay esponenziale a 60 giorni (MISE:225-226).

### A.6 Recall

- Soglia: `len(prompt.strip()) < 24` (CFG:25; REC:266-268; default nel codice 20, C:129); troncamento a 1500 (REC:270-274). Il consenso ai medium si gestisce prima della soglia (REC:242-264).
- POST `{api_base}/banks/{bank}/memories/recall`, timeout 10 s (REC:279-295; CFG:3, 34). Payload: `budget` mid, `max_tokens` 2048, tag `claude-code` any, `types` observation/world/experience, `entities` null, `min_scores.reranker` 0.45 (RL:84-122; CFG:13-28).
- Nel repo Trinity `auto` = core, quindi 1 bank (C:517-526); altrove 2 bank in parallelo, 6 per bank, dedup sul testo (MB:52-88).
- Rerank del server: `litellm-sdk`, modello `voyage/rerank-3`, timeout 8, failover `rrf` (MISE:165-186). Rerank del client solo multi-bank: Voyage REST `https://api.voyageai.com/v1/rerank`, modello `rerank-2.5` (MB:31, 114, 194), soglia ≥0.6, timeout 6 s (CFG:18, 35); se fallisce con la soglia attiva → zero risultati (MB:203-208).
- Filtro LLM (CFG:29-32): bypass se `scores.reranker` del server ≥0.8 (F:172-177); gli altri in una chiamata `gpt-5.6-luna` → high/medium/low (F:25-75, 189-239); filtro rotto → inietta tutto (F:240-252).
- Taglio a 3 risultati (5 multi-bank) prima del filtro (REC:329-334). Se c'è almeno un high (o un bypass) entra solo quello e i medium cadono senza domanda (REC:388-397); se ci sono solo medium → pending e domanda «Ho delle memorie che potrebbero essere utili…?» (REC:399-412).
- Iniezione: `additionalContext` «## Hindsight persistent memory (advisory, source: fresh)» con righe «- (type) testo» + trailer (REC:195-239); marker per reranker degradato (REC:302-327).

### A.7 Redazione dei segreti

- In produzione solo gli esiti dei comandi Bash nella finestra del retain, prima di gate, Jev e POST (W:575-613; S:25-59). Il dialogo non viene filtrato per scelta (S:23-24, «il dialogo no (filtrarlo è fuori perimetro)»). Il prompt del recall va in chiaro a Hindsight, Voyage e OpenAI.
- Debug log non redatto (`hooks/hindsight/lib/hindsight_debug.py`:43-62; REC:361-386; W:1279-1292), né `hs-retain.log`.
- Il recorder redige tutto prima di scrivere (RCD:44-54, 389-447). Sul server solo l'istruzione «NON estrarre segreti» nella mission (CFG:55).

### A.8 Cache, timeout, fallback, asincronia, concorrenza

- Cache: nessuna sui risultati del recall né sulle classificazioni (`tools/hindsight-check.sh`:108-114). Esistono: slug git per cwd, TTL 24 h (C:383-485); path dell'interprete Python (`lib/hs-python.sh`:40-101); verdetti del triage di promote (`ops/hindsight-promote.py`:19-22). `~/.cache/trinity/hs-recall-cache` è un residuo.
- Timeout hook: recall 60, failcheck 30, ensure-up 50, mm-inject 25 s (HJ:8, 26, 52, 57). Chiamate: recall 10, Voyage 6, filtro 10, gate 20, Jev 5 s (CFG); POST e PATCH 10 s (W:1302; G:789, 868); outbox 3 s (REC:105).
- Fallback: filtro → inietta comunque; rerank multi-bank → zero risultati con soglia attiva, altrimenti alternanza (MB:201-210); server → RRF; gate/Jev → nessun salvataggio, un avviso per sessione, contatore indietro di uno (W:418-444); POST non arrivata → riga in `hs-retain-failed.log`, segnalata dal failcheck (W:959-974; FC:143-195); nessun fallback locale (EU:2-6).
- Asincronia: niente coda; a ogni prompt `worker --deferred <session>` staccato (W:1388-1427, 1767-1797); outbox scritto in modo atomico solo se c'è qualcosa da mostrare (W:285-298, 1812-1826); POST `async:true` (W:1149); i fallimenti lato server li vede solo il failcheck (FC:104-141).
- Sessioni interrotte: recuperati turni interrotti o accodati, esito del gate al prompt dopo (W:1509-1516, 1696-1713), finestra rivista dopo un errore del gate, pending ripristinato dopo un sì fallito. Non recuperati: la coda di fine sessione; outbox orfani mai puliti (lo sweep di 24 h tocca solo i pending, F:321-345).
- Duplicati: `document_id` = `session-sha256[:12]` del contenuto → upsert (W:1120-1130); `covered_by` → `skip duplicate` (G:572-586); failcheck dedup in `hs-failcheck-seen.json` (FC:238-263, 342-355); pending consumato una volta sotto lock (F:394-423); lo stesso sì non vale per due domande (REC:179-182; W:1744-1750).
- Concorrenza: file per `session_id`+cwd; lock best-effort flock/msvcrt (`lib/hindsight_file_lock.py`) su pending e `hs-retain-state.json` (W:402, 430); scritture atomiche (W:360-382); race sul log dei fallimenti risolta con rename in `.reading` (FC:148-172). Non protetti: `hs-failcheck-seen.json` (FC:253-259, 350-355); `hs-retain.log` condiviso e azzerato a ogni lancio (W:1414, 1782); due `--deferred` della stessa sessione sovrapposti (W:1780-1785).

### A.9 Operazioni distruttive su Hindsight

- Hook: solo PATCH `{api_base}/banks/{bank}/memories/{id}` con `{"state":"invalidated","reason"}` dopo un sì (G:868-877); scope = id delle candidate di dedup sul loro bank (G:194, 302-303; W:845-851). Sovrascrittura implicita: upsert per `document_id` (W:1126-1130; G:783-789).
- `ops/hindsight-promote.py --move` (manuale): POST sincrona sul core con `document_id` `promoted:{bank}:{doc}`, poi DELETE `{bank}/documents/{doc_id}` sul bank di progetto, annullata se `content_hash` è cambiato (righe 242-301); esclusioni `promote_exclude_banks` (CFG:7; righe 119-128).
- `ops/hindsight-set-mission.sh`: PATCH `/config` (righe 21, 39-44). `tools/hs-db-restore.sh`: restore integrale, solo VPS (righe 1-17). `tools/hs-db-dump.sh`: ultimi 5 dump. `tools/hindsight_import.py`: solo POST; wipe manuale (righe 7-10).
- MCP: allowlist con `invalidate_memory`, `update_memory`, `delete_document` (MISE:249-259). `/trinity:dream apply`: PATCH invalidate, PATCH text, DELETE documents (`commands/dream.md`:290-294).

### A.10 Altre funzionalità

- Mental model a SessionStart, solo `startup` (HJ:22-26): `hindsight-mm-inject.sh`, acceso da `mental_models_inject_on_start` (CFG:66); inietta `user-profile` e `project-conventions` dal core con GET `?detail=content`, tetto 9500 caratteri (MM:31-149).
- Failcheck: GET `/operations?status=failed` (24 h) + marker locali + reranker degradato; `failcheck_enabled` default `true` (C:89-94).
- Ensure-up: sonda MCP `127.0.0.1:8888/mcp/trinity-project/` per 40 s; con `HINDSIGHT_SSH_TUNNEL` apre `ssh -N -L 8888 -L 9999` (EU:11-44).
- Shim MCP `hooks/hindsight/mcp/hindsight-mcp-shim.sh`: scope user, bank per progetto, `mcp-remote` (righe 58-92).
- Multi-bank e confine di fiducia: C:59-79, 293-307, 488-577 (`retain_bank: auto`, `recall_banks [auto, core]`, bank creato al primo retain). Config a strati: C:580-643 (`HS_CFG_*`, `hindsight_config.py --banks/--get`).
- Promote (`ops/hindsight-promote.py` + `commands/promote.md`), reflect (`ops/hindsight-reflect.sh` + `commands/reflect.md`:48), mission (`ops/hindsight-set-mission.sh`, testi CFG:55-59), mental model (`ops/hindsight-mental-models.sh`: seed, seed-kp, list, show, refresh; definizioni CFG:71+ e 92+).
- Recorder `HINDSIGHT_RECORD=1` (`lib/hindsight_recorder.py`, doc in `hooks/hindsight/README.md`:64-94). Debug log JSONL (`lib/hindsight_debug.py`, CFG:61, `logs/hindsight-debug.log`, rotazione 5 MB). Debug in conversazione: `recall_debug_in_context` (REC:204-238), `retain_debug_in_context` (W:760-806).
- Regole manuali RECALL/RETAIN attive con i flag a false: `hooks/bin/inject-core-behavior.sh`:19-44 e `core-behavior.md`:149-198.
- Anti-loop `strip_memory_block` + trailer (RL:14-29). Tag e `observation_scopes` (W:189-220, 1090-1097). Proposta del context e risposta `context: …` (G:651-725).
- Runtime del server (MISE:47-259): embedding `gemini-embedding-001` 1536 dimensioni, audit log, `FAIL_ON_EXTRACTION_ERRORS`, Control Plane.
- Residui: `lib/tls-compat/` contiene solo un `.pyc`; in cache `hs-recall-cache` e `hs-retain-drain.log`.

### A.11 Cosa resta attivo con `recall_enabled` e `retain_enabled` a false

`ensure-up` a ogni SessionStart; `mm-inject` allo startup; `inject-core-behavior` con le regole manuali; `hindsight-recall.sh` a ogni prompt (raccoglie l'outbox, gestisce consenso e invalidazione dei pending ancora validi, non lancia il worker W:1774-1777, esce con `recall_skip disabled` REC:190-192); `failcheck` a ogni prompt; shim MCP.

### A.12 Test e fixture

- Comando (`skills/hindsight/README.md`:174-177): `cd /e/AI/Claude/Trinity/hooks/hindsight && PYTHONUTF8=1 python -m unittest discover -s . -p 'test_*.py'`. Nessun task mise di test; Python 3.13 (MISE:19). Servono `bash` nel PATH; nessun server né chiave (mock HTTP, `HS_OPENAI_URL`, `ask_jev` patchato).
- 252 metodi di test (contati, non eseguiti): `test_hindsight_retain_gate.py` 153, `test_hindsight_check_migrated.py` 34, `test_hindsight_recall_hook.py` 20, `test_hindsight_retain_gate_bench.py` 20, `test_hindsight_recall_filter.py` 16, `test_hindsight_recorder.py` 9; più 33 `subTest`, uno solo su Windows.
- Registrazioni golden: nessuna al tag. `~/.cache/trinity/hs-golden/` non esisteva e nel repo non ce n'erano. Le prime sono della baseline (ICH-186, 2026-10-21), in `fixtures/hs-golden/` di questo repo.
- Dataset: versionati `benchmark/gold_questions.json`, `benchmark/bench_corpus_*.json`; gitignorati (`.gitignore:10`) `benchmark/artifacts/jev2/` (`dataset.jsonl` e `retain_labels.jsonl`, 200 finestre; più `batch01..06.jsonl`), `artifacts/jev/retain_labels.jsonl` (120), `ich84/`, `ich89/`, `ich149/`.
- Incongruenze: il README dice `rerank-2.5` anche per il server, che usa `voyage/rerank-3` (MISE:166-168); un commento in `mise.toml` dà `recall_min_reranker` 0.40, la config 0.45.

---

## Allegato B — API delle mod di Claude Code 2.1.301

Abbreviazioni (verificate sul PC, dove `~` era `E:/msys64/home/Sphynx` e oggi è `D:/msys64/home/Sphynx`): T = `~/.claude/mods/turn-inspector/.claude-plugin/types/claude-code/index.d.ts` (prima riga «Written by Claude Code 2.1.301», identico alle copie di blast-radius, gpt-bridge, jev-skill-suggestion, notify-sound, prismantis, statusline; la copia di `replay` è ferma a 2.1.295 perché `"replay@inline": false`); M = `~/.claude/mods`; S = `~/.claude/settings.json`; BIN = stringhe estratte da `claude.exe` (non API documentata).

Da 2.1.295 a 2.1.301 sono stati aggiunti `prompt.change`, `$.prompt.media`, `$.session.identity`, `PromptSubmitCommand`, `UiViewResult`, `SkillFrontmatter*`, `ToolCheckDecider`, `EnvSetResult`; `Elements` è diventato un'interfaccia.

### B.A Dichiarazione e runtime

- `<mod>/.claude-plugin/plugin.json` (name, version, `userConfig`, `types`/`dependencies` opzionali, T:91-99); `hooks/hooks.json` = `{ "modules": ["./register.ts"] }` (M/turn-inspector/hooks/hooks.json:1-6), anche `.mjs`; convive con i command hook classici.
- Entry point: `export const register: Register = (on, options) => {…}` (T:61-65, 9713); registrazioni `on()` prima che `$` esista (T:4598-4599); registrazione ripetuta = errore (T:6911).
- Nessuna build: il motore carica `.ts .tsx .js .mjs …` come ES module (T:19-24); niente `require` né `import()` dinamico; JSX col pragma `h` (T:15464-15473); tsconfig solo per il typecheck (T:67-89).
- `on`, `$`, nomi di `$.env` e riferimenti `$.state` letterali (T:7880-7886); helper che ricevono `$` top-level.
- Runtime: worker isolato «no DOM, no Node» (T:19-20). Globali: `h`, `Fragment`, `AbortController`/`AbortSignal`, `TextEncoder`/`TextDecoder`, `URL`, `atob`/`btoa`, `structuredClone`, `crypto`, `performance.now` (T:15450-15586). Niente `fetch`, `setTimeout`, `console`, `eval`, WebAssembly. Equivalenti: `$.http.fetch` (T:3549-3574), `$.fs` (T:3298-3426), `$.process.run/spawn` (T:3575-3637), `$.clock` (T:3501-3548), `$.env` (T:3663-3694), `$.settings.read` (T:3638-3662).
- Caricamento qui: `CLAUDE_CODE_PLUGIN_DIRS=~/.claude/mods` (S:12) → ogni sottocartella è `<name>@inline`; attivazione in `enabledPlugins` (S:110-118). Mod attive di default da 2.1.287. Con `allowManagedHooksOnly`/`disableAllHooks` le mod utente non si caricano (T:2777-2778).

### B.B Eventi

- Motore (T:4043-4592): `tool.*`, `ui.*`, `agent.offer/spawn`, `prompt.submit/fill/suggest/edit/change/autocomplete/section/context/compose/attachment/mention`, `command.run/describe`, `config.set/describe`, `session.start/receive/append/send/compact/attach/detach/measure/end`, `turn.start/step/complete`, `plugin.register`, `engine.create`.
- Classici `classic.<Event>` (33, T:5301), anche senza hook nei settings (T:1267-1269); catena [managed, moduli delle mod, hook dei settings come core] (T:1277-1278): la mod vede il risultato degli hook sotto con `await next(e)`. Ogni chiamata `$` è un evento agganciabile (T:6970-7339): è così che i test la mockano.
- `prompt.submit`: riceve `{text, command?, isMeta?, attachments?, context?, turnId?, wait, origin}` (T:9438-9506); restituisce `next({...e, text})`, `next({...e, context:[…]})` o `{drop}` (T:9508-9552); session id da `$.session.id()` (T:2849-2852).
- `classic.UserPromptSubmit`: base comune (T:853-878) + `prompt`, `source?`, `session_title?` (T:15374-15381); restituisce `block`, `additionalContext[]`, `sessionTitle`, `suppressOriginalPrompt` (T:1394, 1309-1385).
- `session.start` `{cwd, surface, isInteractive}`, solo osservazione, ripete a ogni reload (T:12159-12182, 4436-4446). `classic.SessionStart`: `source`, `model`, `context_tokens`…; restituisce `additionalContext`, `initialUserMessage`, `watchPaths` (T:12131-12153, 1396). `/clear` → `session.end` reason `clear` senza `session.start` (T:11482-11483).
- `turn.start` `{text, turnId, agentId?}` (T:14045-14077); `turn.step` in streaming (T:14114-14215); `turn.complete` `{answer, durationMs, isAborted, turnId, agentId?, usage?, reason}`, un `{text}` restituito si vede sotto la risposta (T:13939-13991, 4571-4582).
- `classic.Stop`: `stop_hook_active`, `last_assistant_message?`, `background_tasks?`; restituisce `block` o `additionalContext` (T:12701-12716, 1404).
- `session.compact` riceve i `messages` (T:11219-11284); `classic.PreCompact` può bloccare (T:8042-8046).
- `session.end` `{reason, sessionId, resume}`, solo osservazione, 1,5 s in tutto (T:11469-11495).
- `prompt.attachment` `{type, text, origin: engine|hook{event}|plugin{event}}` → `{text|null}` (T:8324-8385): con `origin.kind==='hook'` ed `event==='UserPromptSubmit'`, `{text:null}` toglie il contesto del vecchio hook (T:8353-8363, 4294-4305).

### B.C Iniezione di contesto

- Per prompt (blocca l'invio): `next({...e, context:[...(e.context ?? []), blocco]})` dentro `prompt.submit` (T:9472-9480); dopo che `next` ha risolto non viene più attaccato (T:9524-9530). Esempi: prismantis `diagramHints` (M/prismantis/hooks/register.tsx:426-440), jev-skill-suggestion (M/jev-skill-suggestion/hooks/jev-skill-suggestion.ts:484-486).
- Statico per conversazione: blocco in `prompt.context` (T:4273-4284, 8750-8761) o sezione di system prompt con `prompt.section`/`prompt.compose` (T:4261-4272, 8606-8657).
- Asincrono: solo `$.session.append` (T:2946-2957, 10956-10973); effetto sulla richiesta in corso non documentato.
- Il contesto non si vede a schermo ma resta nel transcript come attachment `plugin` (T:8364-8376) e si accumula; oltre 100.000 caratteri arriva testa + path (T:9477-9478).
- `$.http.fetch` non consuma il budget dell'hook (T:5230-5240): un recall lento blocca l'invio; schema `Promise.race([$.http.fetch(…), $.clock.sleep(ms)])` (jev-skill-suggestion.ts:280-287).

### B.D Modelli

- `$.model.complete({model, prompt, system?, maxTokens?, effort?, timeoutMs?}, {signal?})` (T:2642-2668, 6292-6375): «through the session's own client and credentials» (T:2639-2649); nessun tool, history o system prompt oltre a quello di identità; `maxTokens` default 1024; nessuno streaming; prompt cache con `cache: true` (T:6523-6551).
- Risultato `{isAnswered:true, text, usage}` o `{isAnswered:false, reason: 'api-error'|'empty-reply'|'aborted'}` (T:6377-6472); non rigetta per errori del provider. Alias `haiku` o id completo, allowlist come `--model` (T:6316-6319). Quota/rate dell'abbonamento: non documentati.
- Esc sul turno che l'ha lanciata o unload della mod → `aborted` (T:6455-6466). Nessun parametro per lo schema JSON (verificato in `hindsight-mod/memory/reference_api-mod-verificate.md`).
- Varianti: `$.model.fork` (T:2669-2687), `$.model.classify` (T:2688-2706).

### B.E Interfaccia

- `ui.render` su AskUserQuestion, messaggi, ToolUse/ToolResult, Spinner, InfoNotice, SessionMode, PromptHint, AbovePrompt, Pane (T:9771, 10179-10778).
- Elementi terminale: Box, Text, Button, Input, Select, Link, Code, Markdown, Client, Raster, Image (T:2415-2430, 3891-3969). Button con `hotkey`, `onPress`… (T:9781-9880); Input multilinea (T:9882-9934); Select (T:9936-9980). Mobile senza Input/Select.
- Pane: `$.ui.open({id, title?, focus?, closeOnEscape?, holdToasts?, rows?, columns?})` → `{isPlaced}` (T:2511-2533, 7540-7620); aperto dalla mod di sua iniziativa solo da 144 colonne (110 se l'utente l'ha già aperto) (T:2515-2519); `$.ui.close/panes/focus/scroll` (T:2534-2591); `dock` o `inline` (T:10751-10758).
- `$.ui.toast` (T:2464-2480), `$.ui.notify` (T:2481-2498), `$.ui.status` una riga per plugin (T:2499-2510), `$.ui.log` non inviato al modello (T:2431-2447), `PromptHint.tail` (T:10637-10664), `AbovePrompt` (T:10665-10721), usata in pratica da una mod alla volta (M/blast-radius/README.md:121). La statusline nativa non è disegnabile da una mod (M/statusline/hooks/register.ts:266-268).
- `$.ui.ask` usa il dialog AskUserQuestion e rigetta in `-p` (T:2448-2463).
- Decisione senza messaggi in conversazione: possibile, gli handler dei bottoni girano nella mod (M/blast-radius/hooks/blast-radius.mjs:485-525, 559-569).
- turn-inspector come esempio di Pane: comando `/turns` (turn-inspector.tsx:82-89, 104-138), render (240-404), click in `on('ui.press')` (211-238), `$.ui.invalidate` (117, 133, 163, 236).

### B.F Stato e configurazione

- `$.store`: JSON tra sessioni e reload, un file per plugin in `~/.claude/plugins/store/`, 4 MiB in tutto (T:3427-3458); globale per plugin.
- `$.state`: per sessione, sopravvive al reload, non su disco (T:3459-3500); contratto `PluginState` (T:7939-7951); helper `atom/read/update/derive` (T:15406-15448).
- `userConfig`: string/number/boolean, `options`, `sensitive:true`, `multiple` (BIN); campo required senza valore → errore (T:7814-7817); lettura da `register(on, options)`; cambio = reload (T:9696-9713); righe di `/config` con `$.config.list()/set()` (T:3176-3206); salvato in `pluginConfigs[<plugin>].options`, i sensitive nel secure storage (T:7814-7815). CLI `claude plugin configure <plugin>`.

### B.G Lavoro in background

- `$.clock.after/every` → `{cancel}` (T:3531-3547); `sleep` conta nel budget (T:3517-3530).
- `$` catturato in una closure resta usabile dopo il ritorno dell'hook (T:2826-2830); fire-and-forget (M/notify-sound/hooks/register.ts:5-9); `$.process.spawn` per figli lunghi (T:3617-3627).
- `next.signal` con 5 s di tolleranza (T:6699-6706, 5259-5266). `$.http.fetch` senza signal né timeout (`HttpInit`, T:5336-5369); timeout di default 30 s (BIN; commento in M/gpt-bridge/hooks/register.ts:158).
- Fine sessione: 1,5 s per tutto; sopravvive solo un processo lasciato andare (T:11469-11476).
- Hot reload: annulla le attese (T:3505-3507), uccide i figli di `spawn`, `model.complete` → `aborted` (T:6459-6461); i pannelli restano (T:2552-2553); `$.store`/`$.state` sopravvivono. Fetch in corso durante un reload: non documentato.

### B.H Transcript

- `$.session.messages()` → ultime 4096 voci `{role, text, toolUses[…]}` (T:2792-2824, 11622-11648); `{as:'api'}` dà la forma della prossima richiesta (T:660-681); `{agentId}` per i subagenti (T:11650-11765). `transcript_path` solo negli eventi classici (T:853-856); `$.fs.read` max 4 MiB (T:3302-3304).

### B.I Comandi e tool

- `$.command.register` + `on('command.run')` (T:3160-3174, 1916-1942); comandi markdown in `commands/*.md` ancora validi.
- `$.tool.register` → `mcp__<plugin>__<name>`, servito da `tool.call`, solo dopo `session.start` (T:3119-3134, 13780-13808). `$.mcp.call(server, tool, args)` usa le connessioni del motore senza prompt di permesso (T:2747-2768).
- Keybinding globali nuovi: non trovati (solo `hotkey` sui Button e `onKey` nei Client).

### B.J Test e validazione

- Kit `claude-code/testing`: `test(name, [{plugins?, timeoutMs?, options?}], async ($, on) => …)` (T:16628-16672); mock con `on('http.fetch', () => ({ value: {status:200, ok:true, headers:{}, text} }))` (M/statusline/tests/statusline.test.ts:61-88); `mock.clock/store/env/session` (T:16154-16282); `$.ui.mount` per i componenti (T:15777-15802). Nell'ambiente di test niente fs, rete, processi (T:29-32); timeout 5000 ms.
- CLI: `claude plugin test [dir]` (ogni `*.test.ts(x)` in un processo figlio); `claude plugin validate [--json] [--strict] <path>`.

### B.K Hot reload

- Stringhe BIN: con l'hot reload attivo le mod si ricaricano al salvataggio; `/reload-plugins` ricarica solo una mod caricata all'avvio; un cambio di opzioni richiede `/reload-plugins`. Mod in sviluppo in `~/.claude/dev-mods/<sessionId>/`.

### B.L Limiti dichiarati

- «EARLY ACCESS: this surface may change between releases without notice» (T:4).
- Budget degli hook: 10 s di tempo proprio, 1 s per `.catch`, 5 s dopo l'abort (T:5230-5267); con 2.1.354, in una build senza JIT, 40 s e 15 s per `.catch` (VPS, ICH-499); un hook che fallisce viene saltato (T:4036-4041).
- I/O: `$.fs` 4 MiB per file (T:3302-3304); `$.store` 4 MiB (T:3447); `process.run` 30 s default, 10 min max, 4 MiB per stream (T:3590-3594); `http.fetch` senza streaming, corpo max 4 MiB, policy web-fetch dell'organizzazione (T:5374-5391, 3557-3559).
- Niente React/Ink: JSX produce dati, props sottoinsieme di Box/Text (T:9773-9779, 15486-15494).
- Il campo sensitive `typesafeApiKey` di jev-skill-suggestion è in chiaro in S:160 (scritto dal template chezmoi `.chezmoitemplates/claude-settings.json:171-174` da `$TYPESAFE_API_KEY`; il valore non è nel repo dotfiles né nella sua storia, verificato).

---

## Allegato C — Infrastruttura, backup, lavoro precedente

- **VPS `infomaniak`:** Hindsight 1.4.1 (`hindsight-api-slim` 1.4.1, `/version` e `info.version` di `/openapi.json`, verificati sulla VPS il 2026-12-29; 1.3.1 dal 2026-12-02, 1.3.0 dal 2026-11-28, 1.2.1 dal 2026-11-14, 1.0.0 dal 2026-10-16), `systemd --user` (`hindsight.service`, `hindsight-cp.service`, `hindsight-backup.timer`); DB Postgres embedded: dati in `/mnt/data/home-offload/.pg0` su **ext4** (`/dev/sdb`, dal 2027-01-02), binari in `~/.pg0` su **btrfs** (`/dev/sda3` su `/`); nessun `zfs`/`zpool` nel PATH dell'utente. Backup: `pg_dump` giornaliero in `~/backups/hindsight` (file `hindsight-<timestamp>.dump` + `LATEST` + `.meta.json`, ultimi 5), ripristino con `mise run db-restore`; snapshot dell'intera VPS fatti a mano dalla console Infomaniak.
- **Server locale Arch Linux:** ZFS, copia completa di tutto ciò che riguarda Trinity. Posto giusto per le prove di restore (dal file `.dump`, non da una copia a caldo di `~/.pg0`) e per un'eventuale istanza di test con dati reali, con snapshot/rollback ZFS tra un giro e l'altro.
- **Client:** tunnel SSH aperto da `hindsight-ensure-up.sh` (`HINDSIGHT_SSH_TUNNEL=hindsight-vps`), porte `127.0.0.1:8888` (API + MCP) e `localhost:9999` (Control Plane); nessun fallback locale.
- **Linear prima delle modifiche:** progetto «Hindsight-mod» in backlog, senza milestone; ICH-145, 165, 172, 174 in Backlog; ICH-171 in Todo; ICH-173 Done. Stati del team ICH: Maybe, Backlog, Todo, In Progress, In Review, Done, Duplicate, Canceled.
- **Workflow Trinity:** `commands/workflow/0_create-issue.md` … `5_remove-worktree.md`; `3_independent-review.md` vuole sempre `model=` e `verify=` (dal 2026-12-13, senza più `hard` e `soft`); `4_review-fix-loop.md` con 3 round al massimo di default, `round=` da 1 a 5; `2_work-simplify.md` e `2_work-verify.md`, facoltativi, dopo `2_work-issue.md`, che accetta anche `auto [review|loop]`; `issue-cycle.md` esegue anche gli step 2b e 2c.
- **Piani paralleli:** `C:\Download\Hindsight_semplificazione_plan.md` (semplificazione a parità di comportamento, D0 deciso: recall e retain torneranno). Proposta di raccordo: un solo inventario con la colonna «destino» (ICH-184); semplificare solo ciò che resta fuori dalla mod; tenere il recorder (D1) e i dataset (D2, ICH-185).

---

## Allegato D — Cosa non è verificato

- Suite di test Python non eseguita (solo contata); `claude plugin test` non eseguito su nessuna mod; `claude plugin validate` eseguito solo su Trinity.
- Timeout di 30 s di `$.http.fetch`, hot reload e campo `multiple` di `userConfig`: letti dalle stringhe del binario, non da API documentata.
- Comportamento di `$.store` con più sessioni, sopravvivenza delle chiamate a Esc, convivenza in `AbovePrompt`: oggetto di ICH-191.
- Le skill di Matt Pocock riportate in Trinity non sono ancora state provate in una sessione nuova (servono riavvio e ICH-189).

---

## Allegato E — Fatti sull'API di Hindsight dal piano rev. 2

Ricontrollati sul contratto 1.4.1 (`doc/api/openapi-1.4.1.local.json`, 2026-12-29; prima 1.3.1 il 2026-12-10, 1.3.0 il 2026-12-01, 1.2.1 con ICH-468 e 1.0.0 con ICH-187). Gli schemi confermano `limit` assente, `type` nei risultati, i campi di `RetainRequest` e i parametri del clone; l'idempotenza con lo stesso `operation_id` è un comportamento del server, da provare dal vivo. Elenco degli endpoint e dei chiamanti: `doc/api/endpoints.md`.

- URL = `bank.api_base` + `/banks/<nome percent-encodato>` + endpoint; nessuna autenticazione sul server.
- `POST /memories/recall` ignora `limit`: con i tipi generati, `limit` è un errore di compilazione.
- Nei risultati del recall il tipo del fatto sta in `type`, non in `fact_type`.
- `RetainRequest` ha `items`, `async`, `document_tags`, `operation_id`. Con lo stesso `operation_id` il server restituisce l'operazione originale senza creare lavoro nuovo: i retry sono idempotenti.
- Le operazioni si leggono solo per bank: `GET /banks/{bank_id}/operations`.
- Clone di un bank: `POST /v1/default/banks/{bank_id}/clone?target_bank_id=<copia>&include_bank_config=false`. Senza `include_bank_config=false` la config clonata include i webhook, e la copia chiamerebbe gli stessi endpoint del bank reale. Il clone è asincrono: attendere `completed` su `GET .../operations/{operation_id}`. Altri parametri: `include_data`, `include_history`.
- I webhook non servono: la mod non riceve HTTP in ingresso.
- Confronto con i casi registrati: timestamp, UUID, `operation_id` e `query_timestamp` vanno sostituiti da segnaposto con una funzione di normalizzazione condivisa e testata.
