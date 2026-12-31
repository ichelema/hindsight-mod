---
name: insidie-ambiente
description: insidie comuni (Blast Radius rifiuta rm -r/-f e un comando in coda approvato parte intero più tardi, Bash dei subagenti litellm-bridge solo con CLAUDE_CODE_AUTO_MODE_SERVER=0, tsc via bunx, openapi-typescript, Linear (anche la PR parziale che chiude la issue), commit separati costruiti nell'indice, git worktree remove che cancella i file ignorati, push dopo il merge che ricrea il branch, check `trinity/review` legato a un solo commit, transcript che si spostano con `EnterWorktree`, macchina Linux locale), del PC (solo D:, subst E: rimosso; python mise + PYTHONUTF8) e della VPS (PATH negli script, chiavi solo nella shell di login, LiteLLM `disabled` da riaccendere dopo un riavvio, home piccola)
metadata:
  type: feedback
---

# Insidie dell'ambiente

Percorsi delle due macchine: tabella in `CLAUDE.md`.

## Ovunque

- **Blast Radius** (mod in `~/.claude/mods/blast-radius`, sul PC e sulla VPS) rifiuta subito
  l'intero comando Bash che contiene `rm -r`, `rm -f`, `git reset --hard`, `git clean` o
  `git push --force`, anche dentro un comando composto o via SSH, e lo mette in coda per l'utente
  (verificato il 2026-10-17). Evita le cancellazioni nei comandi composti, o chiedi all'utente.
  Passano senza conferma solo `~/.claude/tmp/…` e `.review-tmp/` dentro
  `.claude/worktrees/review+<nome>/` (commit `e25c82c` dei dotfiles, dove chezmoi gestisce la mod).
  La mod divide il comando su `|`, `;` e `&&` anche dentro le virgolette: un `grep 'a\|rm -rf'`
  finisce in coda come un `rm`. Per cercare testo così usa il tool Grep.
  Un comando in coda, se l'utente lo approva, parte **intero e più tardi**, mentre il lavoro è già
  andato avanti: il 2026-10-23 (ICH-194) un `rm -rf ~/.claude/tmp/ich194/prova-lavori; bun … prepara …`
  è partito durante un pilota, ha cancellato log e risultati in corso e ha rifatto `prepara`. Anche
  un `rm -rf` su `~/.claude/tmp/…` dentro un comando composto è finito in coda. Non mettere un `rm`
  insieme ad altri passi; se un comando è in coda e lo rifai in un altro modo, chiedi all'utente di
  rispondere «No». Vale anche per i comandi dei subagenti: il 2026-12-04 (seconda review di ICH-261) un comando del
  reviewer in coda (copie per le mutazioni) è stato approvato dopo che la sessione aveva già rimosso il worktree di
  review; è partito, è fallito e il suo `mkdir -p` ha lasciato `.claude/worktrees/review+ICH-261/.review-tmp/mut`
  vuota. A review finita chiedi all'utente di rispondere «No» ai comandi del reviewer ancora in coda, e dopo la
  pulizia controlla che `.claude/worktrees/` non abbia cartelle orfane (vuote: `rmdir`). Ripetuto il 2026-12-08
  (prima review di ICH-676): lo stesso `mkdir -p` di un comando del reviewer approvato tardi; la pulizia con
  `rm -rf` è finita a sua volta in coda, mentre `rmdir` sulle cartelle vuote passa subito.
- **Subagenti `litellm-bridge:*` assenti** (2026-12-04, macchina Linux locale, ICH-261): tra i tipi di subagente della
  sessione c'era solo `gpt-bridge:worker`, nessun `litellm-bridge:reviewer`. La causa non è controllata (forse il
  plugin non ancora aggiornato alla rinomina). Le due review di ICH-261 sono girate su `trinity:reviewer` (Opus), il
  ripiego di `3_independent-review`.
- **`litellm-bridge:reviewer` non crea il worktree di review** (2026-12-04, macchina Linux locale, review di ICH-262):
  ora il subagente compare tra i tipi della sessione, ma si è fermato due volte con `BLOCCATO: INFORMAZIONI
  INSUFFICIENTI` senza recensire. Le sue istruzioni di ruolo (sola lettura, nessuna operazione Git che cambia stato) gli
  vietano `git worktree add --detach`, anche se `subagents/review.md` gli affida quel passo e anche dopo un
  `SendMessage` che citava il command. `3_independent-review` vieta all'orchestratore di creare il worktree, quindi vale
  il ripiego: un solo rilancio su `trinity:reviewer` (Opus), che lo crea. Da sistemare in Trinity (definizione
  dell'agente o command). Ripetuto nella review di ICH-263 (stesso giorno): il subagente si è fermato in 11 secondi
  anche con un prompt che dichiarava il passo come suo e previsto dalla procedura. Un prompt diverso non serve: la
  review costa un lancio a vuoto e poi gira su Opus. **Non più vero il 2026-12-05** (stessa macchina, ICH-264): nelle
  prime tre review il subagente ha creato da solo il worktree `review+ICH-264` e ha consegnato il report, con lo
  stesso tipo di prompt. Alla quarta si è fermato in 25 secondi, senza chiamate ai tool, senza report e senza
  worktree: è il caso «fermo senza report» qui sotto, e il rilancio su `trinity:reviewer` ha funzionato.
- **`litellm-bridge:reviewer` (fino al 2026-12-04 `gpt-bridge:reviewer`) fermo senza report** (2026-12-02, terza
  review di ICH-258): il subagente si è fermato dopo
  circa un minuto e 10 chiamate senza consegnare il report, e lo stesso dopo un `SendMessage` che gli chiedeva di
  riprendere. Non insistere: rimuovi il worktree `review+<nome>` lasciato a metà e rilancia una sola volta con
  `trinity:reviewer`, come dice `3_independent-review`. Le due review prima, nella stessa sessione, erano arrivate.
- **Bash dei subagenti `litellm-bridge:*` (fino al 2026-12-04 `gpt-bridge:*`) in auto mode** (verificato il
  2026-10-21, Claude Code
  2.1.306): la mod risponde da sola al `turn.step` (curl a LiteLLM), quindi il classificatore
  server-side non vede le loro tool call e le nega (`server_not_requested`: «the request that
  produced this action did not ask for one»; nella UI «Classifier unavailable»). Non è un
  disservizio e ripetere non serve. Funzionano solo con il classificatore locale:
  `CLAUDE_CODE_AUTO_MODE_SERVER=0` nell'`env` di `settings.json`, che il template chezmoi
  `.chezmoitemplates/claude-settings.json` mette su tutte le macchine dai dotfiles `c9a486f`
  (prima solo su Windows). Vale dal riavvio di Claude Code; il classificatore locale conta nei
  consumi e aggiunge circa 2 s a ogni comando da giudicare. Senza la variabile passano solo Read,
  Grep, Glob, le regole `allow` e i comandi riconosciuti in sola lettura; in auto mode
  `Bash(python *)` e `Bash(ruby *)` sono ignorate.
- **Legacy congelato (tag `legacy-baseline`):** prima di leggere il legacy lancia
  `git -C "$TRINITY_PLUGIN_DIR" diff --stat legacy-baseline master -- hooks/hindsight/`. Fino al
  2026-11-08 i file di `hooks/hindsight/` erano uguali al tag, tranne le righe cambiate da `75c67ef` (due
  benchmark; il commit cambia anche due descrizioni di `mise.toml`). Stato controllato il 2026-12-19: il diff mostra 16 file (602 righe aggiunte, 62 tolte).
  Oltre ai file di `75c67ef` (due benchmark) e ai commit dell'elenco atteso `aaf567f` (2026-11-08,
  tunnel via unit systemd utente), `49a718e` (2026-11-15, tunnel anche su macOS), `802b792` e
  `1dd02b8` (2026-11-21, cache dello slug e mental model dal bank del progetto), `52b1326`
  (2026-11-22, set-mission sul bank del progetto), ci sono `a05058d` (2026-11-24, test di
  inject-core-behavior per SubagentStart), `744d8e7` (2026-11-28, seed delle pagine in delta con
  refresh a cron), `e7d3a1a` (2026-11-30, shim MCP che riduce le recall, ADR 0033), `4ddc216`
  (2026-11-30) e `7f9fdc8` (2026-12-01) sul filtro MCP. Fra i file nuovi:
  `mcp/hindsight-mcp-filter.mjs`, `mcp/hindsight-mcp-shim.sh`, `test_hindsight_mcp_filter.py`,
  `ops/hindsight-mental-models.sh`, `test_inject_core_behavior.py`. Il 2026-11-22 l'utente ha
  deciso che i commit fino a `52b1326` sono cambi attesi (`loop/prompt.md` §4 li elenca); gli ultimi
  cinque (`a05058d`, `744d8e7`, `e7d3a1a`, `4ddc216`, `7f9fdc8`) non sono nella lista di
  `loop/prompt.md` §4: il loop li segnerà in `handoff.md` come commit non attesi finché l'utente
  non li accetta o aggiorna la lista. Dal 2026-12-29 si aggiungono i commit della PR ichelema/Trinity#110 (ICH-504,
  merge `c1f9ef7`), che in quella cartella cambia solo `test_inject_core_behavior.py`.
- **Clean room e subagenti:** nella review di ICH-247 (2026-11-24, macchina Linux locale) un subagente
  `trinity:reviewer` ha letto `hooks/hindsight/` di Trinity: i deny di `PLAYBOOK.md` §5 non lo hanno fermato. Nel
  prompt di un reviewer o di un implementer scrivi che il Python del legacy non si legge. Dal 2026-12-01 c'è anche
  l'hook `PreToolUse` `.claude/hooks/clean-room.sh` (decisione dell'utente): ferma `Read`, `Grep`, `Glob`, `LSP` e
  `Bash` quando il testo della chiamata nomina la cartella con `Trinity/`, `trinity/` o `$TRINITY_PLUGIN_DIR` davanti.
  Provato sulla VPS con Claude Code in sessione: l'hook parte appena `settings.json` cambia, senza riavvio; in un
  subagente ferma `Bash`, mentre `Read` lo ferma già il `deny` (da quale tool sia passata la lettura del 2026-11-24
  non è noto). `Grep` e `Glob` non esistono in questa installazione: per loro vale solo
  `bash .claude/hooks/clean-room.test.sh`. La prova passa anche sulla macchina Linux locale (2026-12-04, 17 casi,
  `PASS`); sul PC Windows manca ancora. Conseguenze: un comando che nomina il percorso intero è fermato anche se non
  legge (un `git commit -m` con il percorso nel messaggio, `ugrep 'Trinity/hooks/hindsight'` nei file del repo: cerca
  `hooks/hindsight` da solo); gli script del legacy (test, benchmark, `hindsight-check.sh`) li esegue l'utente.
  `git -C "$TRINITY_PLUGIN_DIR" log -- hooks/hindsight/` passa. Resta un paletto: `cd` in Trinity e poi un percorso
  relativo lo aggirano.
- Su MSYS2 `grep -c $'\r'` conta tutte le righe: per contare i CR usa `tr -cd '\r' < f | wc -c`.
  Il tool Write scrive i file con fine riga LF. `PLAYBOOK.md` è CRLF in ogni riga; ADR, spec e memorie
  sono LF.
- JavaScript: in `String.replace` con una stringa come secondo argomento, `` $` `` e `$'` sono segnaposti:
  usa una funzione come secondo argomento.
- zsh: `====` all'inizio di una parola è un'espansione (usa `'----'`); un glob senza corrispondenze ferma il
  comando (usa `bash -c` con `nullglob`); una variabile con spazi non si divide in parole; `$VAR:q` (o `:h`, `:t`,
  `:r`, `:e`) applica un modificatore alla variabile, quindi `"s:$SID:q:$QID"` perde `:q` (ICH-662): scrivi `${SID}`.
- TypeScript: `bunx -p typescript@5 tsc --noEmit --strict <file>` (non `npx`).
- Tipi OpenAPI: `bunx openapi-typescript@7 … --default-non-nullable false` (vedi `doc/api/endpoints.md`).
- Linear: usa la skill `trinity:linear` (`/trinity:linear`), caricata in ogni progetto dal plugin
  Trinity: `SKILL.md` + `references/` (auth, query comuni, mutazioni, workflow git/PR). Script
  `$TRINITY_PLUGIN_DIR/skills/linear/scripts/linear.py` (team `ICH`): legge la chiave anche dal
  suo `.env` (`load_dotenv`), non solo dall'ambiente. Tutte le issue della migrazione vanno nel
  progetto `Hindsight-mod` (deciso dall'utente il 2026-10-09).
  Ciclo di una issue nei command `commands/workflow/0_create-issue.md`, `2_work-issue.md`,
  `4_review-fix-loop.md`. I documenti Linear si collegano a una issue con `documentCreate` +
  `issueId`. Issue e spec Linear in italiano: la lingua la decide il progetto, e senza label
  `lang:en` vale l'italiano (2026-10-21).
- **PR parziale e Linear:** il merge di una PR collegata a una issue la porta in Done anche senza
  `Fixes`, con `Part of ICH-NNN` nel testo e da un branch senza l'id (PR #12, ICH-193, 2026-10-27).
  Dopo il merge di una PR parziale riporta la issue in Todo con `issueUpdate`.
- **`Refs ICH-NNN` e Linear:** anche una riga `Refs` nel corpo di una PR collega la issue citata, e all'apertura della PR
  la issue passa da Todo a In Progress. La PR #74 (ICH-503) ha `Refs ICH-507`: ICH-507 è passata a In Progress il
  2026-12-18, 6 s dopo l'apertura, e ci è rimasta dopo il merge fino al 2026-12-21 (causa dedotta dagli orari). Dopo il
  merge controlla anche le issue citate con `Refs` e riportale in Todo con `issueUpdate`.
- **Sulla VPS la mod installata è il checkout principale** (2026-12-23, ICH-505): un merge su `master`, un revert o un branch
  aperto lì valgono per tutte le sessioni nuove dell'utente e, con un pull, anche per quelle aperte (la mod si ricarica,
  di solito entro 3 minuti); un errore toglie le knowledge page senza avviso. Tieni il
  checkout principale su `master`; dopo un merge che tocca `hindsight-mod/` si
  controllano le pagine con `bun spike/ich-505/pagine.mjs nuova mod trinity`: apre una sessione vera, quindi solo con il
  consenso dell'utente («Chiusura dopo il merge» in `CLAUDE.md`, passo 1).
- **`/config` e chezmoi** (2026-12-23, ICH-505): `chezmoi apply` toglie da `~/.claude/settings.json` ciò che `/config` ha
  scritto, tranne `model`, `modelSettings` e `fastMode`. Un'opzione della mod che deve durare va anche nel template dei
  dotfile, `.chezmoitemplates/claude-settings.json`, sezione `pluginConfigs`.
- **PR unita per errore:** GitHub non riapre una PR unita, e il merge cancella il branch remoto e porta la issue in
  Done. Ricetta usata per ICH-255 (2026-12-01, PR #46 → #47), su scelta dell'utente: `git revert -m 1 <merge>` su
  `master` e push (controlla che l'albero sia uguale al commit prima del merge); sul branch del worktree merge
  `--ff-only` di `origin/master` e `git revert` del revert (l'albero torna uguale all'ultimo commit testato); push del
  branch, issue di nuovo In Progress con `issueUpdate`, PR nuova con `Fixes ICH-NNN` e un commento sulla PR vecchia.
  Senza il revert del revert, la PR nuova dallo stesso branch non avrebbe diff. Usata di nuovo per ICH-259
  (2026-12-02, PR #51 → #52): l'utente ha unito la PR mentre la review mirata era ancora in corso. Mentre un reviewer
  lavora, scrivi nel messaggio che la PR non va unita finché non arriva il verdetto. Terza volta per ICH-260
  (2026-12-03, PR #53 → #54): l'utente ha unito la PR subito dopo `2_work-issue`, prima di semplificazione, prova dal
  vivo e review; alla domanda ha scelto di annullare il merge. Alla fine di `2_work-issue` scrivi accanto al comando
  del passo dopo che la PR non va ancora unita. Insidie della ricetta: `git revert` non ha `-q` (con un'opzione
  sbagliata non parte, e un `git commit --amend` messo in fila riscrive il commit di merge: controlla il soggetto di
  `HEAD` prima di ogni `--amend`); il merge porta la issue in Done e la PR nuova non la riporta indietro, serve
  `issueUpdate`.
- **Fix della review interrotti a metà** (2026-12-03, ICH-260, macchina Linux locale): il report della review sta solo
  nella conversazione, non sulla PR né su Linear, e `handoff.md` si riscrive solo a fine sessione. Una sessione nuova
  trova commit non pushati e file cambiati nel worktree senza l'elenco dei finding. L'elenco e la scelta dell'utente
  si recuperano dal transcript della sessione del worktree, in
  `~/.claude/projects/<percorso del worktree con i trattini>/<id>.jsonl`, con `jq` sui messaggi `assistant` e `user`.
  Prima di ogni altra cosa confronta `git status -sb` del worktree con il remoto e rilancia `mise run test-mod`.
- **Un commit per fix** (`4_review-fix-loop.md`) con più fix negli stessi file: non riportare il
  worktree indietro con Edit, perché il classificatore dell'auto mode blocca come "Security
  Weaken" una Edit che rimette codice di sicurezza alla versione vecchia (2026-10-10, ICH-173).
  Si costruiscono gli stati intermedi solo nell'indice, in avanti da HEAD:
  `git show HEAD:<path>`, si applicano i fix in ordine, poi `git hash-object -w --path=<path>`,
  `git update-index --cacheinfo 100644,<sha>,<path>` e `git commit`. L'ultimo commit è
  `git add` dello stato finale. Il worktree resta sempre allo stato finale.
- `git worktree remove` senza `--force` rifiuta solo file cambiati o non tracciati: i file
  ignorati (`*.bak`, la copia di `fixtures/redact.local.json`) li cancella insieme alla cartella.
  Guardali prima con `git -C <worktree> status --porcelain --ignored` (2026-10-22, ICH-186).
  Mai `git worktree prune`, anche nelle sessioni interattive (al loop lo vietano già `LOOP.md` e
  `loop/prompt.md`).
- **Sessione entrata con `EnterWorktree`:** Claude Code rifiuta un comando Bash che nomina git in una forma che non
  sa controllare (variabili nei percorsi, catene con `&&` e sottocomandi): usa comandi git semplici, uno per
  chiamata, con percorsi letterali (2026-11-28, ICH-598). Rifiuta anche `git commit -F - <<'EOF'`: scrivi il
  messaggio con Write in un file dello scratchpad e usa `git commit -F <file>` (2026-12-10, ICH-663). Rifiuta anche
  `git -C <checkout principale> …` («a worktree-isolated session's git commands must stay in its own worktree»): per
  il ramo del checkout principale leggi `.git/HEAD`, per il codice confronta le cartelle con `diff -rq`, e un comando
  che deve girare lì senza git (es. `mise -C <checkout principale> run install-memory-mod`) passa (2026-12-18, ICH-503).
- **`+` nei nomi dei worktree:** in `ugrep` (e in ogni regex) `improvments+ICH-NNN` vuol dire «una o più `s`» e non
  trova la riga di `git worktree list`: cerca il nome con `ugrep -F` (2026-12-01, ICH-256).
- **Hindsight senza credito di Gemini** (2026-12-01): il recall fallisce con `402 RESOURCE_EXHAUSTED` («prepayment
  credits are depleted»), perché gli embedding del server passano da Gemini con credito prepagato. Il retain viene
  accettato in coda, ma l'elaborazione può fallire. Avvisa l'utente, che ricarica il credito su AI Studio; dopo
  controlla con `get_operation` che i retain fatti nel frattempo siano `completed`.
- **`git rm` mette subito la cancellazione in staging:** il primo `git commit` dopo la prende, anche se aggiungi
  altri file per nome. Fai `git rm` subito prima del commit che deve contenerla (2026-11-28, ICH-598).
- Con `/trinity:issue-cycle` in modalità `loop` il report dei reviewer arriva come messaggio del subagente.
- **Push e merge:** dopo il merge GitHub cancella il branch della PR; un push sul branch arrivato dopo il
  merge lo ricrea (risposta `pull/new/...`). Non fare push sul branch di una PR mentre l'utente può unirla;
  se succede, `git push origin --delete <branch>` e `git branch -D` (2026-11-17, PR #15).
- **Check `trinity/review` legato a un solo commit** (2026-12-31, ICH-500): il ruleset di `master` lo chiede per il merge e la
  review lo pubblica sulla HEAD recensita. Un commit dopo, anche il solo merge di `master` nel branch, resta senza check e
  GitHub segna la PR `BLOCKED`. Unisci `master` prima della review, oppure ripubblica lo status sul nuovo commit con
  `commands/script/review-gate.mjs status` di Trinity, se l'utente è d'accordo a non rifare la review. Precedente: per la PR
  #81 (ICH-265) l'utente ha detto sì, perché dal commit recensito `hindsight-mod/` era identico (`git diff --name-only
  <recensito> <HEAD>` dava solo file già su `master`) e `mise run test-mod` era verde. Chiedilo di nuovo per ogni PR.
- **Transcript di Claude Code** (2026-12-31, VPS, ICH-500): `~/.claude/projects` è un link simbolico, e `bfs` non lo segue
  senza la `/` finale: dà zero file senza errori. Il transcript di una sessione si sposta nella cartella del worktree con
  `EnterWorktree` e torna indietro con `ExitWorktree`: cercalo per id, non per cartella.
- **`toMatchObject` di Bun cambia l'oggetto ricevuto** (2026-12-31, Bun 1.4.3, ICH-502): con `expect.stringContaining` nel
  valore atteso, il campo dell'oggetto ricevuto diventa il matcher, e un `expect` dopo sullo stesso campo fallisce. Leggi il
  campo prima, o ripeti la chiamata.
- **`master` che si muove durante `5_remove-worktree`** (2026-12-09, VPS, ICH-677): mentre il comando girava un altro
  processo ha riscritto `memory/metriche.jsonl` nel checkout principale e ha fatto un commit locale non spinto
  (`chore(metrics): aggiunge by_severity ai record delle review`). Il fast-forward di `master` è fallito («Fast
  forward non possibile», 1 avanti e 7 indietro). Non toccare quel commit: fermati, dillo all'utente e ricontrolla
  con `git fetch` e `git status -sb`; pochi minuti dopo l'altro processo aveva già riallineato e spinto. Poi finisci
  i passi rimasti (branch locale, metriche, chiusura).
- **Mod di spike con lo store vicino ai 4 MiB** (2026-12-09, ICH-677): se la mod scrive i suoi esiti nello store,
  dopo pochi giri lo riempie e le chiamate rifiutano («the store would be N characters, over the 4194304 limit»).
  Gli esiti vanno nel testo di `{ drop }`. Per misurare tempi, conta i rifiuti per messaggio invece di fermarti al
  primo, e registra i tempi di ogni chiamata delle catene oltre soglia: minimo, mediana e massimo per processo non
  dicono quale chiamata ha fatto sforare una catena (review di ICH-677, #1).
- **Macchina Linux locale** (dal 2026-11-17): l'utente lancia `claude` anche sulla sua macchina Linux, con
  repo e Trinity in `/Dati/AI/Claude/` come sulla VPS. Un testo incollato può venire da lì: una sessione
  che dice «sono sulla VPS» non lo prova. I percorsi `D:` esistono solo sul PC Windows.
- **Test con la memoria esaurita** (2026-11-22, host `ov-beb073`, 11 GiB e 4 CPU, `/Dati` → `/mnt/data`): con
  la RAM finita e lo swap pieno (`zellij` a 3 GiB, più sessioni `claude`) `mise run test-mod` è durato fino a
  54 minuti e ha fallito più volte su due test di `tests/unit/failcheck.spec.ts` («una pagina da un milione
  di record», «un task_type uguale a un nome di Object.prototype ha rango 9») per il timeout di 5 s. Lanciato
  subito dopo, `bun test tests/unit` passava 379/0 in 1,5 s. Prima di leggerlo come un difetto guarda `free -h`
  e riesegui il file da solo; lancia `test-mod` con `run_in_background`.
- **Test a bassa priorità** (2026-12-18, ICH-774, richiesta dell'utente): il PC dell'utente è andato in crash mentre
  sulla VPS giravano `bun test` su due file; l'utente lo lega alla mancanza di risorse. Da allora i test si lanciano un
  file alla volta, con `free -m` prima, `nice -n 19 ionice -c3 bun test tests/unit/<file>` dalla cartella
  `hindsight-mod/` e `nice -n 19 ionice -c3 mise run test-mod` in background (`reference_comandi.md`).
- **VPS bloccata da una scansione dei transcript** (2026-12-29, ICH-500): dalle 05:10 la VPS si è bloccata, fino al
  riavvio delle 05:32. Il verify di una review aveva lanciato un `bun -e` che leggeva tutto `~/.claude/projects` (2,9 GB
  al primo livello) e teneva in una `Map` un pezzo di ogni riga: in Bun una sottostringa può tenere in memoria il testo
  intero (causa dedotta, non riprodotta). Il prefisso `systemd-run --user --scope -q -p MemoryMax=1500M
  -p MemorySwapMax=0 nice -n 19 ionice -c3 <comando>` uccide solo il processo che supera il limite (exit 137, provato).
  **I subagenti non leggono questo file:** copia il prefisso e «niente scansioni di tutto `~/.claude/projects`, un comando
  pesante alla volta» nel prompt di ogni reviewer e verify.

## Solo PC (Windows, MSYS2)

- Dal 2026-10-19 il subst `E:` non c'è più (Trinity `75c67ef`): usa solo `D:\msys64\…`. Nei
  documenti storici `E:\msys64\…` era la stessa cartella.
- Python: lo shim mise `~/.local/share/mise/shims/python` (`~` è `/d/msys64/home/Sphynx`), con
  `PYTHONUTF8=1`.
- **MSYS2 lento per `db` in `/etc/nsswitch.conf`:** l'utente l'ha corretto sul PC il 2026-12-29, prima di lanciare i test
  di ICH-504 (fonte: corpo della PR ichelema/Trinity#110). Se bash torna lento, controlla prima quel file.

## Solo VPS (Arch Linux, verificato il 2026-10-16)

- Il nome host della VPS è `ov-beb073` (`/Dati` → `/mnt/data`); il server Hindsight su `127.0.0.1:8888` è il
  processo `hindsight-local-mcp` (`hindsight-api-slim` 1.4.1 dal 2026-12-29,
  `reference_server-hindsight.md`). Il pacchetto si aggiorna senza avvisi: prima di fidarsi della versione scritta
  nella memoria, leggere `/version` (il 2026-12-10 la memoria diceva ancora 1.3.0).
- Dal PC: `SSH_AUTH_SOCK=~/.ssh/agent-claude.sock ssh -o BatchMode=yes infomaniak '<cmd>'`.
  `zsh -lic` sporca l'output: meglio impostare il `PATH` a mano.
- Negli script e nei servizi systemd il `PATH` non ha mise né `~/.local/bin`:
  `export PATH="$HOME/.local/bin:$HOME/.local/share/mise/shims:$PATH"`. L'alias `claude` di zsh
  (`--system-prompt-file`, `--disallowedTools`) negli script non vale: le opzioni vanno ripetute.
- `OPENAI_API_KEY`, `VOYAGE_API_KEY`, `GEMINI_API_KEY`, `LINEAR_API_KEY`, `TYPESAFE_API_KEY`,
  `OPENROUTER_API_KEY` e `HINDSIGHT_ANTHROPIC_API_KEY` esistono solo nella shell zsh, da
  `~/.config/zsh/api-keys.zsh` (cifrato con age nei dotfiles, caricato da `~/.zshenv`): i servizi
  systemd non li vedono. In uno script: `source ~/.config/zsh/api-keys.zsh`. Per aggiungere una
  chiave: `chezmoi edit --apply ~/.config/zsh/api-keys.zsh`, poi commit e push con `chezmoi git`.
- La chiave API Anthropic del filtro (ADR 0014) si chiama `HINDSIGHT_ANTHROPIC_API_KEY`, mai
  `ANTHROPIC_API_KEY`: con quel nome ogni Claude Code avviato da zsh userebbe l'API a pagamento al
  posto dell'abbonamento.
- Sulla VPS `chezmoi diff` passa da `delta` (colori): per filtrarlo serve
  `chezmoi diff --use-builtin-diff --no-pager`. Sul PC `jq -r` scrive `\r\n`: per le impronte
  togli anche `\r`.
- Il proxy LiteLLM (`127.0.0.1:4000`, servizio utente `litellm`) serve ai subagenti `litellm-bridge:*`.
  La unit è `disabled`: dopo un riavvio della VPS resta spenta (riavvio del 2026-10-21 alle 19:47
  UTC, riaccesa dall'utente il 2026-10-22). Si riaccende con `systemctl --user start litellm`;
  `systemctl --user enable --now litellm` la fa ripartire anche al boot (linger attivo). Lo script
  `~/.local/bin/litellm-start-proxy.sh` avvia anche il suo PostgreSQL sulla porta 5433; l'avviso
  «Prisma Client Exception connect()» compare a ogni avvio ed è innocuo. Controllo:
  `curl -s http://127.0.0.1:4000/health/liveliness` (HTTP 200).
- La home sta sulla partizione di sistema (20 GB, circa 9 liberi): dati e log vanno in `/Dati`,
  collegamento a `/mnt/data` (246 GB).
- `commands/workflow/1_create-worktree.md` di Trinity chiede il «percorso assoluto Windows»: sulla
  VPS vale il percorso Linux.
- Remote Control è spento (`disableRemoteControl`): `PushNotification` non arriva al telefono.
  Gli avvisi passano da `~/.local/bin/avviso <fonte> <evento> <testo> [url]` (ntfy, solo VPS,
  fuori da git; canale in `~/.config/avviso/ntfy-topic`): `LOOP.md` §6.
- **ntfy.sh e IPv6:** su IPv6 ntfy.sh conta la quota giornaliera sul prefisso condiviso di
  Infomaniak, sempre esaurita (`429`, `daily message quota reached`): dal 2026-11-10 al 2026-11-19
  nessun avviso è arrivato. Con `curl -4` passa: `avviso` e `claude-notifica` (dotfiles) lo usano
  dal 2026-11-19. Un `curl` nuovo verso ntfy.sh vuole `-4`. `avviso` scrive
  `~/.local/state/avviso/<fonte>` solo se ntfy accetta il messaggio.
- **Avvisi delle unit:** `hindsight.service` e `hindsight-backup.service` hanno un drop-in
  `avviso.conf` con `ExecStopPost=` (avviso se `$SERVICE_RESULT` non è `success`, al massimo uno
  al giorno). Non `OnFailure=`: con `Restart=always` la unit non entra mai in `failed`.
- Claude Code risolve il collegamento `/Dati` → `/mnt/data`: per lui questo repo è
  `/mnt/data/AI/Claude/hindsight-mod` (transcript in `~/.claude/projects/-mnt-data-AI-Claude-hindsight-mod/`),
  quindi le regole dei permessi con percorsi vanno scritte anche con `/mnt/data/…`. Nelle regole
  un percorso assoluto comincia con `//` (`Edit(//Dati/…)`); con una sola `/` è relativo al file
  delle impostazioni.
- Il `settings.json` della VPS ha regole `allow` larghe, tra cui `Bash(python *)`, `Bash(ruby *)`
  e `Read`.
- Il contesto del timer si prova con `systemd-run --user --pipe --wait --collect <script>`:
  `claude -p`, `--system-prompt-file` e la CLI di Linear funzionano lì (2026-10-16).
- **Blast Radius e variabili (2026-11-21):** in `rm -r "$R/.review-tmp"` la variabile non viene espansa
  nell'analisi del comando, che finisce in coda anche sotto `.review-tmp/`: scrivi il percorso per esteso.
- `fixtures/redact.local.json` (valori aziendali da redigere, fuori da git) sta solo sulla VPS: copialo sul PC
  se serve rigenerare i fixtures.
