# hindsight-mod — progettazione e sviluppo della mod unica per la memoria Hindsight (`hindsight-mod`)

Qui stanno spec, decisioni, memorie e il **codice** della mod in `hindsight-mod/`, che sostituisce gli hook Bash e Python di Hindsight in Trinity (`$TRINITY_PLUGIN_DIR`). Il piano unico è `PLAYBOOK.md`; il lavoro da fare sta su Linear, team ICH, progetto «Hindsight-mod».

## Struttura delle cartelle

| Percorso | Cosa contiene |
|---|---|
| `handoff.md` | passaggio di consegne: cosa fare nella prossima sessione |
| `PLAYBOOK.md` | piano unico: decisioni, fasi M0–M6, ciclo per issue |
| `memory/` | conoscenza durevole del progetto, con l'indice `memory/MEMORY.md` |
| `hindsight-mod/` | codice della mod |
| `bench/` | CLI dei benchmark della mod (`mise run bench`), fuori dal manifest |
| `CHANGELOG.md` | cambi visibili per chi usa la mod: le voci stanno in `[Unreleased]` fino al rilascio (sezione «Rilascio») |
| `mise.toml` | task mise (`mise run test-mod` e altri comandi di verifica) |
| `spec/`, `docs/adr/`, `docs/agents/` | spec per area, ADR e guida al tracker (`docs/agents/issue-tracker.md`) |
| `doc/` | contratto API di Hindsight (`doc/api/`), inventario, baseline e benchmark del legacy |
| `fixtures/`, `spike/` | dataset redatti del benchmark, spike usa-e-getta |
| `LOOP.md`, `loop/` | loop autonomo sulla VPS |
| `hindsight.config.json` | missioni, mental model e pagine del bank Hindsight `hindsight-mod` |
| `.claude/` | hook `SessionStart`, hook della clean room (`hooks/clean-room.sh`), permessi, ricetta `skills/verify/` per le prove dal vivo, skill `skills/hindsight-bank/` (stato del lavoro nel retain e configurazione del bank), worktree delle issue |

Ogni file e cartella in dettaglio: `memory/reference_struttura-cartella.md`.

## PC e VPS

Il repo si usa da tre macchine. Nei comandi usa `$TRINITY_PLUGIN_DIR` per Trinity e percorsi relativi alla radice di questo repo. I percorsi Windows rimasti nei documenti storici valgono solo sul PC.

| | PC Windows (MSYS2) | VPS `infomaniak` (Arch Linux) | Linux locale |
|---|---|---|---|
| Questo repo | `D:\Sviluppo\Progetti\hindsight-mod` | `/Dati/AI/Claude/hindsight-mod` | `/Dati/AI/Claude/hindsight-mod` |
| Trinity (`$TRINITY_PLUGIN_DIR`) | `D:/AI/Claude/Trinity` | `/Dati/AI/Claude/Trinity` | `/Dati/AI/Claude/Trinity` |
| Hindsight su `127.0.0.1:8888` | tramite il tunnel SSH | in locale, senza tunnel né SSH | non verificato |

Spike, misure e benchmark si fanno solo sulla VPS (`PLAYBOOK.md` §1). Le prove dal vivo della mod si fanno sulla VPS o sulla macchina Linux locale, mai sul PC Windows. Insidie di ciascuna macchina: `memory/feedback_insidie-ambiente.md`.

## Riprendere il lavoro

1. Controlla di essere nel checkout principale su `master`. Se sei su un altro branch o in un worktree, fermati e chiedi all'utente.
2. Fai `git pull --ff-only origin master`: anche il loop della VPS lavora su `master` (orari e pausa in `LOOP.md`).
3. Se l'utente chiede di riprendere, leggi `handoff.md` e parti dal suo «Prossimo passo». L'hook `SessionStart` lo ricorda a ogni avvio e dopo `/clear`.
4. Fai il recall in Hindsight sul lavoro da fare (sezione «Memoria Hindsight»).

## Workflow delle issue

- Una issue, una sessione, un branch (`PLAYBOOK.md` §10).
- I command li avvia solo l'utente: `/trinity:workflow:1_create-worktree master ICH-NNN` crea worktree e branch; `/trinity:issue-cycle` e i suoi step `/trinity:workflow:*` portano avanti il ciclo (hanno `disable-model-invocation`). Scrivi il comando e fermati: non rifare il ciclo a mano.
- Branch `<prefisso>/ICH-NNN` (prefisso `bug` o `improvments`), worktree `.claude/worktrees/<prefisso>+ICH-NNN`, PR con `Fixes ICH-NNN`. Il merge lo fa solo l'utente.
- Unisci `master` nel branch prima che l'utente faccia il merge, mai mentre lo fa: un push dopo il merge ricrea il branch remoto.
- Dopo il merge l'utente avvia `/trinity:workflow:5_remove-worktree <prefisso>+ICH-NNN`, che la review propone insieme al merge: il comando rimuove worktree e branch, poi esegue la «Chiusura dopo il merge».
- Una issue si chiude solo con il merge di una PR con `Fixes`; a mano solo su decisione dell'utente, con un commento (`docs/agents/issue-tracker.md`).
- Chiedi le decisioni all'utente con `AskUserQuestion`: comportamenti e non funzioni, una domanda per dialogo, la scelta consigliata per prima (`memory/feedback_decisioni-utente.md`). Nel loop la domanda va in `handoff.md` e sulla issue.
- **Prima di una domanda all'utente** cerca la risposta in `memory/project_decisioni-prese.md`, nella pagina «Decisions» del bank e con un recall sul tema. Se una decisione dell'utente o un'ADR risponde già per questo caso, applicala e dillo all'utente in una riga, con la fonte. Se la memoria non risponde, o il caso è diverso da quello deciso, chiedi e scrivi nella domanda cosa hai trovato, oppure «niente in memoria». Uno scostamento dal legacy richiede comunque un'ADR approvata dall'utente (`memory/feedback_regole-porting.md`).
- **Memoria nel piano:** il piano di `2_work-issue` ha una sezione «Memoria consultata» con la query del recall e i fatti utili trovati, con la data (vale il recall fatto all'inizio della issue nella stessa sessione), i file di `memory/` aperti secondo l'indice e cosa dicono per la issue, e le pagine del bank lette. Copia questi fatti nel prompt dei subagenti, che non leggono Hindsight: solo comportamenti, decisioni e insidie, mai dettagli del codice Python del legacy (clean room, regola 3 di `memory/feedback_regole-porting.md`), e scrivi che il Python del legacy non si legge.
- **Verifica prima della PR, dopo `2_work-simplify` e dopo ogni fix della review:** esegui `mise run test-mod` dal worktree e assicurati che esca verde prima di aprire la PR o spingere i fix (il repo non ha CI).
- **Fallimento inatteso:** quando `mise run test-mod`, un comando o una prova dal vivo falliscono per un motivo che il diff non spiega, prima del debug apri `memory/reference_comandi.md` e `memory/feedback_insidie-ambiente.md` (per una prova dal vivo anche `memory/reference_verifica-dal-vivo.md`) e fai un recall sul sintomo: comando, messaggio d'errore, macchina. Se il problema è già noto, segui quello che dice la memoria.
- Sulla mod valgono le regole di `memory/feedback_regole-porting.md`: stessa logica del legacy, un'ADR approvata dall'utente per ogni scostamento (anche per un bug evidente, ADR 0001), clean room.
- **Documenti allineati a ogni commit, non solo nel passo 2.** Quando un commit (fix, semplificazione, fix della review) cambia una regola o toglie un simbolo, prima del commit cerca con `ugrep` il nome della funzione o del campo che la regola governa (es. `explicit`, `hideInLog`) in `memory/`, `spec/`, `docs/adr/`, nei commenti dei test toccati e nel corpo della PR, e rileggi ogni riga trovata. Correggi nello stesso commit, o in un commit `docs:` subito dopo. Perché: nelle due review di ICH-633 5 finding su 11 erano documenti rimasti alla regola o al simbolo di prima.
- Lingue: commit, documenti, issue e spec in italiano; prompt dei modelli in inglese.

### Passi del ciclo di una issue

Alla fine di ogni passo proponi il comando del passo dopo, con i suoi argomenti, in un blocco di codice e fermati.
La regola vale anche quando il command dice di non proporlo, per esempio dopo i fix della review.

| Passo | Comando | Cosa fa |
|---|---|---|
| 1 | `/trinity:workflow:1_create-worktree master ICH-NNN` | Crea worktree e branch |
| 2 | `/trinity:workflow:2_work-issue ICH-NNN` | Piano, implementazione e PR, senza merge |
| 3 | `/trinity:workflow:2_work-simplify ICH-NNN` | Semplifica il codice della PR |
| 4 | `/trinity:workflow:2_work-verify ICH-NNN` | Facoltativo: prova dal vivo (`.claude/skills/verify/`) |
| 5 | `/trinity:workflow:3_independent-review ICH-NNN model=<reviewer> verify=<verify>` | Review in sola lettura, con reviewer e verify passati sempre per esteso: di solito `model=fable-high verify=deepseek` (l'ex `soft`), per modifiche più delicate `model=fable-xhigh verify=gpt-sol-high` (l'ex `hard`). Dopo i fix proponi una review mirata con lo stesso comando, oppure il merge se restano solo finding LOW e nessun fix ha introdotto un meccanismo nuovo (una regola, un controllo, un ordine diverso delle trasformazioni) |
| 6 | `/trinity:workflow:4_review-fix-loop ICH-NNN [round=N] [model=…] [model2=…] [lastcheck=…]` | Al posto della review mirata, se l'utente lo sceglie; senza argomenti usa i modelli del comando e al massimo 3 round |
| 7 | `gh pr merge <branch> --merge` | Lo fa l'utente, con `mise run test-mod` verde sull'ultimo commit, `master` unito nel branch e nessun finding BLOCKER o HIGH aperto |
| 8 | `/trinity:workflow:5_remove-worktree <prefisso>+ICH-NNN` | Rimuove worktree e branch ed esegue «Chiusura dopo il merge» |

## Chiusura dopo il merge

Vale nelle sessioni interattive: il loop non fa merge e su `master` committa solo `handoff.md` (`LOOP.md` §4). La esegue `/trinity:workflow:5_remove-worktree` dopo aver rimosso worktree e branch, per intero e in ordine. Senza il comando la esegui tu quando l'utente la chiede, dopo `git pull` su `master`.

Prima di scrivere controlla che il checkout principale sia su `master`, in pari con `origin/master` e con `git status` vuoto. Se una condizione manca o un controllo del passo 1 fallisce, lascia i file come sono e di' all'utente che la chiusura resta da fare.

1. **Controlli.** `mise run test-mod` dal checkout principale: il repo non ha una CI (con la memoria esaurita: `memory/feedback_insidie-ambiente.md`). Su Linear la issue è a Done, messa dall'automazione: se non lo è, dillo all'utente. Dopo una PR parziale riportala in Todo (stesso file, «PR parziale e Linear»). Nella stessa richiesta a Linear chiedi le issue aperte della milestone corrente: servono al paragrafo «Stato del lavoro» del retain del passo 5.
   Sulla VPS, se la PR ha cambiato `hindsight-mod/`, la mod installata è già quella nuova: chiedi il consenso con `AskUserQuestion` e lancia `bun spike/ich-505/pagine.mjs nuova mod trinity`, che apre una sessione vera e deve dare `PASS`. Se l'utente rifiuta, scrivi nell'esito che il controllo non è stato fatto e prosegui.
2. **Scrivi ciò che solo il merge rende vero.**
   - `memory/project_stato-e-roadmap.md`: la issue tra le unite, con PR e commit di merge; la data nel titolo e nella `description`; la milestone se cambia.
   - `memory/project_prove-dal-vivo.md`: togli le prove fatte nella issue, dopo aver controllato che l'esito sia nel file indicato in testa; aggiungi i comportamenti della issue provati solo nei test.
3. **Controlla ciò che la PR doveva già scrivere.** Elenca i file con `git diff --name-only <merge>^ <merge> -- memory spec docs/adr` e confrontali con il lavoro della issue: meccanismi in `project_architettura-mod.md`, decisioni e ADR in `project_decisioni-prese.md`, comportamenti provati dal vivo in `reference_api-mod-verificate.md`, poi gli altri temi dell'indice. Scrivi solo ciò che manca. Se la sessione non ha lavorato la issue, prendi i fatti dalla PR e dal commento del ciclo su Linear.
4. Committa i file dei passi 2 e 3 con `docs: ICH-NNN unita (PR #NN)`.
5. Esegui «Fine della sessione» per intero (`handoff.md`, retain di ciò che manca, commit e push), poi chiudi la sessione. La issue dopo parte in una sessione nuova, dalla creazione del worktree: il passo successivo da proporre è `/trinity:workflow:1_create-worktree`.

## Fine della sessione: riscrivi `handoff.md`

`handoff.md` dice solo cosa fare nella prossima sessione. Riscrivilo per intero alla fine di ogni sessione; il loop fa lo stesso a ogni iterazione.

1. Prima sposta ciò che deve durare: un fatto in `memory/`, una decisione in `PLAYBOOK.md` o in un'ADR, una regola di comportamento in questo file.
2. Intestazione: data, nome della sessione e la riga `Milestone corrente: **M<n> — <nome>**`. `loop/iterazione.sh` legge quella riga: non cambiarne la forma.
3. «Prossimo passo»: le azioni concrete in ordine (issue, comando o prompt), una riga ciascuna, con il rimando alla memoria da leggere se serve.
4. «In attesa dell'utente»: solo le domande e le azioni che spettano all'utente; togli quelle risolte.
5. Niente storia, elenchi del lavoro fatto, regole o conoscenza: stanno in git, su Linear, in `memory/` e in questo file. Al massimo circa 30 righe.
6. Solo nelle sessioni interattive: fai il retain in Hindsight di ciò che manca (sezione «Memoria Hindsight»). Il loop salta questo passo.
7. Fai il commit su `master` con il messaggio `docs: ripresa dopo la sessione <nome>`, poi il push: il file non passa da PR.

## Rilascio

Un rilascio non fa parte del ciclo di una issue: parte solo quando l'utente lo chiede, da `master`, senza worktree di issue aperti e mai dal loop della VPS. Lo guida la skill `trinity:github-pr-release`, con lo script `git bumpversion` (`scripts/bin/git-bumpversion.mjs` di Trinity, collegato nel PATH come `git-bumpversion`).

- **Voci:** una modifica con un effetto visibile per chi usa la mod aggiunge la sua voce in `[Unreleased]` di `CHANGELOG.md`, dentro la PR: in italiano, sotto `Added`, `Changed`, `Deprecated`, `Removed`, `Fixed` o `Security`, con l'ID della issue nudo (`ICH-662`). Refactor, test e documenti interni non hanno una voce.
- **Prima release:** il changelog è nato vuoto il 2026-12-13. I cambi precedenti non hanno una voce: prima del primo bump la skill li ricava dalla storia di git, e l'utente li approva.
- **Numero:** `git bumpversion --dry-run` lo propone dai tipi dei commit dopo l'ultimo tag: un `feat` porta al MINOR, il resto al PATCH, e in `0.x` anche un cambio incompatibile porta al MINOR. Lo conferma l'utente. La versione sta solo in `hindsight-mod/.claude-plugin/plugin.json`.
- **Bump:** prima `mise run test-mod` verde dal checkout principale, poi `git bumpversion <X.Y.Z>`: aggiorna versione e changelog, crea il commit `chore(release): X.Y.Z` e il tag `vX.Y.Z`, tutto in locale.
- **Pubblicazione:** `git bumpversion --publish` fa il push di `master` e del tag e crea la GitHub Release. Serve una conferma esplicita dell'utente, a parte da quella sul numero.

## Memoria del progetto (`memory/`)

- `memory/` contiene la conoscenza durevole: decisioni, fatti verificati, insidie e regole di lavoro.
- Prima di decidere, leggi il file che l'indice `memory/MEMORY.md` indica per il tema.
- Un fatto nuovo o cambiato va nel suo file. Se nessun file è adatto, creane uno nuovo con lo stesso frontmatter degli altri e aggiungi una riga nell'indice: `- [Titolo](file.md) — gancio breve`. Il gancio dice di cosa parla il file e quando leggerlo; il contenuto sta nel file, mai nell'indice.
- Il prefisso del file dice il tipo: `project_` (lavoro in corso, decisioni), `reference_` (fatti verificati, puntatori), `feedback_` (insidie e regole di lavoro).

## Memoria Hindsight: recall e retain manuali dell'agente

La memoria è consultiva: repo, `memory/`, Linear e `handoff.md` valgono di più. Usa i tool `mcp__hindsight__*` come dice la skill `trinity:hindsight`; il bank lo risolve lo shim MCP. Tag sempre e solo `["claude-code", "repo:hindsight-mod"]`.

- **Recall** (`budget: "high"`, `max_tokens: 2500`, `tags_match: "any"`): dopo aver letto `handoff.md` (se la sessione apre un lavoro, non nel turno che propone solo `1_create-worktree`), dopo `/clear` o una compattazione, all'avvio di `2_work-issue` (query sul tema della issue), prima di una decisione architetturale, prima di una domanda all'utente e davanti a un fallimento inatteso (regole in «Workflow delle issue»). Ogni fatto mutabile richiamato si controlla nel repo.
- **Pagine:** all'avvio la mod (sulla VPS, dal 2026-12-24, ICH-505; altrove nessuna pagina finché la macchina non si migra) mostra solo il mental model «Apprendimenti ricorrenti e criticità». Le 5 pagine di conoscenza del bank non vengono iniettate all'avvio; si leggono con `mcp__hindsight__get_page` e il loro id:

  <!-- prettier-ignore -->
  | Pagina | `page_id` |
  |---|---|
  | Decisions | `kp-fe703c345cc04b1abac7e149c6a814c4` |
  | Conventions | `kp-63c6a38fe3454cb3ae6f5edfe33f38dc` |
  | Feature Work | `kp-1a08ff9ca4904970a1c25ea570a48fa3` |
  | Components | `kp-77d5838f1cdb48afbd6950247c0a8ce6` |
  | Concepts | `kp-ed6ac91e157e468c98c57a2422d7323b` |

  Se `get_page` risponde che la pagina non esiste, trova l'id con `mcp__hindsight__search_pages` e correggi questa tabella. È testo già sintetizzato, senza chiamate LLM; come il recall, vale meno di `memory/` e del repo.
- **Reflect** (`mcp__hindsight__reflect`): solo nelle sessioni interattive, prima di proporre un'ADR o una decisione architetturale, per mettere insieme decisioni, ADR, misure dei benchmark e approcci scartati. Costa una decina di chiamate LLM: per un fatto singolo bastano recall, pagine e `memory/`.
- **Retain subito, non a fine sessione,** quando succede una di queste cose: una decisione dell'utente o un'ADR; una scelta architetturale o un cambio di convenzione; una causa radice non ovvia, un workaround, un'incompatibilità o un requisito di versione; un comportamento di Claude Code, del server o degli strumenti provato dal vivo; un vincolo o una preferenza dell'utente; lavoro aperto che una sessione futura deve conoscere.
- **Forma:** `content` ricco e crudo, con il perché e i riferimenti (issue, PR, commit, file); azioni in forma attiva con soggetto `Claude Code`; `context` di una riga che comincia con `Claude Code riferisce il proprio lavoro:` e nomina il dominio. Nessun tag oltre ai due.
- **Mai:** segreti, dati personali, log e stack trace interi, ciò che sta già nel codice o nella git history, lo stato effimero della sessione.
- **Non sostituisce `memory/`:** un fatto durevole va anche nel suo file di `memory/`.
- **Fine sessione:** il passo 6 di «Fine della sessione» salva ciò che manca. Dopo una «Chiusura dopo il merge» o un rilascio quel retain chiude con il paragrafo «Stato del lavoro» di `.claude/skills/hindsight-bank/SKILL.md`.
- **Configurazione:** `hindsight.config.json` non arriva da solo nel bank. Dopo ogni modifica del file applicala al bank come dice «Configurazione del bank» di `.claude/skills/hindsight-bank/SKILL.md`: sono chiamate REST, un'eccezione ai soli tool `mcp__hindsight__*`.
- **Loop autonomo:** solo recall e pagine; il retain resta vietato (`LOOP.md` §1 e §5) e `reflect` non si usa.

## Agent skills

### Issue tracker

Le skill di Matt Pocock (`/trinity:to-spec`, `/trinity:to-tickets`, `/trinity:code-review`, `/trinity:triage`) usano Linear, team ICH, progetto «Hindsight-mod»; `to-spec` e `to-tickets` pubblicano in italiano con la label `ready-for-agent`, stato Todo e priorità media. Comandi, ID e label di triage: `docs/agents/issue-tracker.md`.

`/trinity:to-spec` e `/trinity:to-tickets` le avvia solo l'utente. Prima di pubblicare, fai la review con `litellm-bridge:reviewer`, poi il controllo delle correzioni con lo stesso reviewer (`SendMessage`). Controlla ogni finding sulle fonti prima di correggere.

@memory/MEMORY.md
