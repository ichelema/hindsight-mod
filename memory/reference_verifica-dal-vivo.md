---
name: Verifica dal vivo della mod
description: come avviare la mod dal vivo senza il legacy (ricetta in .claude/skills/verify/), cosa spegne Trinity e cosa no, regola tmux per il loop
metadata:
  type: reference
---

Provato il 2026-11-19 con Claude Code 2.1.328 sulla VPS. La ricetta è `.claude/skills/verify/SKILL.md`,
con lo script `avvia.sh`; la legge `2_work-verify` di Trinity e, da quando sta su `master`, il loop
non salta più lo step 2c di `issue-cycle` (`loop/prompt.md` §4).

- **Trinity si carica da `~/.claude/skills/trinity`** (un link verso `/Dati/AI/Claude/Trinity`), non da
  `enabledPlugins`. `--setting-sources project,local` lo esclude: nella riga `init` di
  `stream-json` Trinity non c'è, e gli hook della mod partono.
- **`--safe-mode` non serve:** esclude Trinity, ma spegne anche gli hook della mod (nessun log).
- **`--bare` non serve:** vuole `ANTHROPIC_API_KEY` (niente OAuth).
- **`--strict-mcp-config`** senza `--mcp-config`: `mcp_servers` vuoto, niente tool `mcp__hindsight__*`.
- **Seconda protezione per il legacy:** `HS_CFG_RECALL_ENABLED`, `HS_CFG_RETAIN_ENABLED`,
  `HS_CFG_FAILCHECK_ENABLED`, `HS_CFG_MENTAL_MODELS_INJECT_ON_START` a `false` e `HINDSIGHT_API_URL`
  sulla porta 9 (dall'inventario: l'ambiente vince sui file). Non provata da sola.
- **Opzioni della mod senza `/config`:** `--settings` con
  `{"pluginConfigs":{"hindsight-mod@inline":{"options":{...}}}}`. Un valore fuori dalle `options`
  del manifest carica il modulo senza errori, ma `register` riceve il default del manifest al suo
  posto: `recall_mode: "sbagliato"` arriva come `off` (provato il 2026-11-19 con ICH-237). Le chiavi
  senza campo nel manifest arrivano invariate (`retain_jev_threshold: 7`, `anthropic_api_key`): su
  quelle lavora il controllo della mod.
- **Regole manuali nelle prove di ICH-507 e ICH-508:** con Trinity acceso, `inject-core-behavior.sh` non vede i flag passati
  con `--settings` e considera non installata una mod caricata solo con `--plugin-dir`. In quelle sessioni le regole
  manuali RECALL e RETAIN possono essere doppie o mancare: non è un difetto della mod (ICH-504, PR ichelema/Trinity#110).
- **Log di debug:** di default in `hindsight-mod/logs/` (ignorata da git); la ricetta lo porta in
  `~/.claude/tmp/verify.*/logs`.
- **Prova in Claude Code Desktop (macchina Linux locale, 2026-11-23):** `avvia.sh` non serve. In
  `~/.claude/settings.json` aggiungi `:/Dati/AI/Claude/hindsight-mod/hindsight-mod` a
  `env.CLAUDE_CODE_PLUGIN_DIRS` e le options in `pluginConfigs["hindsight-mod@inline"].options`.
  Poi chiudi e riapri Desktop e apri una sessione nuova nella scheda Code. Il log va in
  `hindsight-mod/logs/`. Trinity resta acceso, quindi gira anche il legacy. Dopo la prova togli le
  due modifiche: finché restano, la mod si carica in ogni sessione nuova. Il file nasce dal template di
  chezmoi, e un `chezmoi apply` lo riscrive.
- **Il server Hindsight non registra le richieste HTTP** nel journal: non prova l'assenza di retain.
- **REPL in tmux:** il classificatore della modalità auto blocca il pilotaggio di Claude Code in
  tmux («Tmux Self Drive»). La regola `Bash(tmux -L hsverify *)` in `.claude/settings.json` lo
  permette, scelta dell'utente del 2026-11-19 (Zellij in background non ha una dimensione fissa e
  il classificatore lo tratterebbe allo stesso modo). Un comando tmux per chiamata, senza niente
  davanti. Il dialogo di fiducia compare in ogni cartella nuova, anche dopo sessioni `-p`.
- **`--resume <sid>` con `-p`** riprende la sessione: il log riceve un altro `session_start`.
- **Durante una misura dal vivo non toccare `hindsight-mod/`:** con `--plugin-dir` ogni modifica a un file
  della mod la ricarica nella sessione aperta (`mise run test-mod` non ricarica).
- **Provato il 2026-11-21 (2.1.330, ICH-571):** `avvia.sh` è in git senza il bit di esecuzione
  (`100644`), quindi in un worktree nuovo va lanciato come `bash avvia.sh …`. Un prompt scartato da
  un hook con `{ drop }` torna nella casella: due `send-keys` di seguito si uniscono e il testo
  arriva al modello. Manda un prompt alla volta, con `C-u` davanti, dopo la fine del precedente.
  `--session-id <uuid>` sceglie l'id della sessione, così le chiavi `s:<id>:` si mettono nello
  store prima dell'avvio (file `~/.claude/plugins/store/hindsight-mod_inline-<hash>.json`, lo
  stesso anche dal worktree). In `claude -p` lo stato non nasce: per `session.end` con lo store
  serve la REPL.
- **Prova contro il server vero (2026-12-01, ICH-256, solo con il consenso dell'utente per quella prova):**
  `avvia.sh` resta com'è. In `$R` un proxy Bun su `127.0.0.1:18897` inoltra a 8888 solo i percorsi
  `/banks/<bank di prova>/…` e risponde 403 a tutto il resto; registra metodo, percorso, stato e corpo in un JSONL, così
  la POST si legge intera. Un file flag nel proxy ritarda il recall dei candidati (per `/clear` con il gate in volo);
  il server spento si ottiene fermando il proxy. Un lanciatore in `$R` esporta `HSV_API_BASE` sul proxy e
  `HSV_OPZIONI` con `retain_bank`, `recall_banks`, `core_bank` e `mental_model_inject_banks` sul bank di prova e le
  chiavi lette da `OPENAI_API_KEY` e `TYPESAFE_API_KEY` dell'ambiente: le chiavi non passano mai dal comando tmux né
  dal transcript (l'evento `config` le mostra solo come `set`). Il bank si crea alla prima POST `/memories`.
- **Altre mod nella sessione di prova (2026-12-01; dal 2026-12-23 `avvia.sh` non ne carica nessuna, salvo
  `HSV_PLUGIN_DIRS`):** con `avvia.sh` si caricavano anche le mod dell'utente fuori da
  Trinity (si è visto `jev-skill-suggestion` scrivere righe nel transcript): non sono hook di Hindsight, ma sporcano
  la schermata catturata.
- **Prova con le domande (2026-12-05, ICH-501, Claude Code 2.1.337):** `consent_retain_sure: ask` trasforma ogni
  salvataggio in una domanda. Per rispondere: `/hindsight-domande` (apre il pannello con il focus), poi `s` o `n` in
  una chiamata tmux a sé; dopo Ctrl+X Tab il tasto è finito nel prompt, perché il primo Ctrl+X Tab va alla fascia
  quando ha righe (qui quella di `prompt-rail`, ICH-662). Il focus sul pannello si riconosce dalla riga
  in basso, che perde `(shift+tab to cycle)`. Una smentita nasce seminando prima nel bank di prova un fatto con una
  POST `async: false`, poi un turno che lo contraddice. Il proxy deve **aggiungere** al suo JSONL
  (`appendFileSync`): un `Bun.file().writer()` riparte da capo a ogni riavvio e perde le righe di prima. Un file
  flag nel proxy che fa rispondere 500 a una PATCH prova il ritiro parziale. Per attendere un evento del log usa un
  ciclo `until ugrep …` in background: un Monitor con `cut` in coda non emette niente (buffer), e uno con `awk`
  `fflush()` ripete le righe vecchie in ogni notifica.
- **Pannello senza server (2026-12-12, ICH-662, Claude Code 2.1.346, `doc/prova-ich662.md`):** una domanda di
  salvataggio si scrive nello store prima dell'avvio, come chiave `s:<id>:q:<uuid>` con i campi che `openQuestions`
  controlla (`kind`, `createdAt`, `why`, `preview`, `context`, `contextSource`, `bank`, `bankUrl`, `item` completo), e
  la sessione parte con `--session-id <id>`. Senza una scheda `s:<id>:meta` la nascita non tocca la chiave. La domanda
  compare subito nella fascia; `/hindsight-domande` apre il pannello con il focus, Esc rende i tasti al prompt e il
  pannello resta. Sì tenta la POST verso il server di `avvia.sh` e, senza server, la rimette con «NON riuscito»; No la
  toglie e la mod chiude il pannello, senza la chiusura della persona che toglierebbe l'id da `pluginPanes.asked`.
  Una mod di prova in `$R` con un comando che chiama `$.ui.open` e un pannello che scrive nella prima riga
  `e.props.placement` e `e.props.scroll.bodyRows` misura l'altezza data da Claude Code; si carica con un secondo
  `--plugin-dir` in coda ad `avvia.sh`. Layout, altre mod e focus: `.claude/skills/verify/SKILL.md`.
- **Misure del recall contro il server vero (2026-12-18, ICH-503, Claude Code 2.1.352, VPS):** al posto di `avvia.sh`
  si usa `spike/ich-503/lancia.sh`. Ha le stesse protezioni, ma passa le chiavi lette dall'ambiente in un file di
  settings `0600`, carica il cronometro e punta al proxy in sola lettura `spike/ich-503/proxy.ts`, che inoltra solo i
  recall di due bank. Comandi in `doc/verifica-recall-ich503.md` §2. Insidie:
  - `~/.claude/tmp` è un link a `/mnt/data/home-offload/claude-tmp`: i transcript delle prove stanno in
    `~/.claude/projects/-mnt-data-home-offload-claude-tmp-…`. Fa eccezione il gruppo `veri` di `corsa.mjs`, che gira
    nella cartella vera del progetto: i suoi transcript finiscono nella cronologia di Trinity e di questo repo e
    compaiono in `/resume` (40 dopo ICH-503; gli id sono in `mappa.jsonl` della corsa);
  - in `claude -p` haiku risponde a un prompt reale anche in 77 s: `--append-system-prompt` con «una parola» porta il
    processo a 8 s. Per lo shadow serve il contrario, una risposta lunga: la sessione deve restare aperta finché il
    recall staccato finisce;
  - dopo `mise run install-memory-mod` ogni lancio con `--plugin-dir` della mod carica due copie (la seconda arriva da
    `CLAUDE_CODE_PLUGIN_DIRS`): con la mod installata usa `ICH503_MOD=installata` o togli la variabile. **Sulla VPS la mod
    è installata dal 2026-12-23 (ICH-505)**: `avvia.sh` svuota la variabile da sé, gli altri lanci a mano no.
- **Prove con Trinity attivo (2026-12-22, ICH-499, Claude Code 2.1.354, VPS):** per confrontare la mod con il legacy si
  usa `spike/ich-499/corsa.mjs`, con la mod installata: niente `--setting-sources`, `HS_CFG_FAILCHECK_ENABLED=false`, una
  sessione `claude -p` in circa 3 s. Insidie:
  - `/compact` in una conversazione corta lo rifiuta la mod `vcc-compact`: usa `/compact keep:0`;
  - la mod installata parte anche nelle sessioni aperte dell'utente e scrive in `hindsight-mod/logs/` del checkout
    principale. **Il link resta**: dal 2026-12-24 (ICH-505) le pagine di inizio sessione vengono da lì, e senza il link
    ogni sessione della VPS resta senza pagine, senza avviso;
  - il legacy si carica dal working tree di Trinity: controlla commit e `git status` prima e dopo;
  - prima di fermare o riavviare `hindsight.service`: niente backup in corso o previsto entro 30 minuti (parte alle 00:20 circa), nessuna operazione
    `pending` o `processing`, memoria libera. Con il server fermo una sessione con Trinity ci mette circa 43 s ad aprirsi.
- **Casi fuori dal confronto con il legacy (2026-12-22, ICH-798, Claude Code 2.1.354, VPS):** uno script che importa
  `comando` e `LOGS` da `spike/ich-499/comune.mjs` ed `eventi(session, LOGS)` da `spike/ich-499/testo.mjs` e riscrive
  le `options` nel file di `--settings` prova ogni chiave
  (`live`, `mental_model_inject_banks`) senza toccare `/config`. Deve tenere `debug_log_dir: LOGS`: senza, il log va nella
  cartella della mod ed `eventi` dà un elenco vuoto senza errore; `trinity: false` toglie il legacy. Un proxy Bun in
  `api_base` che risponde 503 alle prime N richieste simula il server in avvio senza fermare quello vero. Insidie:
  - per sapere se il modello vede un blocco, chiedi «sì o no» e ripeti con la mod a `off`: alla richiesta di citare il
    blocco alla lettera haiku rifiuta, e la prova sembra fallita. Il testo esatto si legge nel transcript (`contesto`);
  - in una REPL di tmux aperta da Claude, prima del primo turno la riga di stato (mod `statusline`) mostra modello, id e
    uso della sessione che l'ha lanciata: la sessione giusta si riconosce dall'intestazione e dagli argomenti del
    processo (`--session-id`). Le righe «new in mods/; restart to apply» compaiono anche se la mod è attiva.
- **Chi dà le knowledge page, con la configurazione vera (2026-12-23, ICH-505):** `bun spike/ich-505/pagine.mjs` conta i
  blocchi di ogni avvio (`nuova`, `ripresa`, `repl`, `esamina`) e controlla le sessioni vere dopo un momento dato
  (`osserva <ISO>`). `nuova`, `ripresa` e `repl` aprono sessioni vere, con Trinity e il server vero: chiedi prima il
  consenso dell'utente. `spike/ich-499/corsa.mjs` resta per il confronto in shadow, che vuole il legacy acceso.
- **Failcheck accanto al legacy (2026-12-29, ICH-500, Claude Code 2.1.358, VPS):** `spike/ich-500/sessione.mjs <caso>`
  apre una REPL con Trinity acceso, `esamina.mjs` la controlla mentre è aperta, `osserva.mjs <ISO>` legge l'uso vero (exit 0 PASS, 1 FAIL,
  3 UNVERIFIED; da lanciare con il limite di memoria di `feedback_insidie-ambiente.md`). Il
  failcheck non gira in `claude -p`: servono REPL in tmux. Insidie:
  - `XDG_CACHE_HOME` per sessione tiene separati i «già mostrati» del legacy; il server finto per il legacy si dà con
    `HS_CONFIG_FILE` (una copia di `hindsight.config.json` con un altro `bank.api_base`). `HS_CFG_API_BASE` non fa niente:
    `api_base` sta nel blocco `bank`;
  - un avviso lungo del legacy nel transcript è un'anteprima `<persisted-output>` con il percorso del file intero;
  - l'avviso del legacy ha `hookName` `UserPromptSubmit`; il contesto delle mod ha `prompt.submit`;
  - il primo prompt si passa come argomento di `claude` e arriva come scritto dalla persona (`composer`). Un testo lungo con
    `Enter` nello stesso `send-keys` resta nella casella: manda `Enter` da solo;
  - i record falliti spariscono dal server dopo circa 30 giorni (dedotto): il confronto su dati veri ha una scadenza.
