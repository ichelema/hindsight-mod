---
name: api-mod-verificate
description: API delle mod Claude Code verificate: $.model.complete/classify/fork, $.http, $.store, $.fs, $.env, fascia AbovePrompt e pannelli, comandi, session.start/end, hook classic.*
metadata:
  type: reference
---

# API delle mod (verificate)

Tipi: `<mod>/.claude-plugin/types/claude-code/index.d.ts` (generati dal motore; esempio in
`~/.claude/mods/jev-skill-suggestion/`). I tipi installati prevalgono sulla doc. Le mod si
caricano da `~/.claude/mods` (`CLAUDE_CODE_PLUGIN_DIRS` in `~/.claude/settings.json`) all'avvio;
**reload senza riavvio** (doc 2.1.290, 2026-10-09): `/reload-plugins` ricarica le mod installate,
`claude --plugin-dir <dir>` ricarica il modulo hook al salvataggio. Non verificato: se il reload
al salvataggio vale anche per `CLAUDE_CODE_PLUGIN_DIRS`. Struttura minima: `.claude-plugin/plugin.json`,
`hooks/hooks.json` (`{"modules": ["./register.ts"]}`), `hooks/register.ts` (`.tsx` per JSX, con `h`
e `Fragment` globali). Claude Code scrive i tipi solo per le mod installate, non per quelle caricate
con `--plugin-dir`: per `tsc` vanno copiati da una mod installata (spike ICH-191, 2.1.308).

| API | Fatti |
|---|---|
| `$.model.complete({model, prompt, system?, maxTokens?, effort?, timeoutMs?})` | Usa client e OAuth della sessione. Alias `haiku` o id completo `claude-haiku-5-5`. **Nessun parametro per lo schema JSON**: lo schema va nel prompt come testo. Risultato `{isAnswered, text, usage}` oppure `{isAnswered:false, reason: api-error/empty-reply/aborted}`. `usage` non contiene il nome del modello. Testato: 1200 chiamate, 4 in parallelo, 1 sola interrotta. |
| `$.model.classify(text, labels, {model?})` | Una etichetta fra `labels`; candidato per il filtro del recall. |
| `$.model.fork({prompt})` | Riusa il transcript con il modello **principale**: non serve per Haiku. |
| `$.http.fetch(url, {method, headers, body})` | HTTP dal processo host; raggiunge `127.0.0.1:8888`. Niente `signal` né timeout: limite interno 30000 ms (`aborted: no complete answer within 30000ms`). Un gate lanciato senza `await` a `turn.complete` tiene aperta `claude -p` fino alla sua fine. Il fetch che perde un `Promise.race` resta in volo e `claude -p` lo aspetta: con 2.1.308 `session.end` arriva 30082 ms dopo l'avvio del fetch; con 2.1.301 25,5 s dopo il turno, prima dei 30 s (differenza non spiegata). Recall vero della VPS in `prompt.submit`: p50 775 ms, p95 1462 ms, +14 ms (p50) su un fetch diretto da Bun, 57 query (spike ICH-191, `doc/spike-ich191.md` §4). |
| Budget degli hook | `prompt.submit` 10000 ms. Il budget non scende mentre una chiamata `$` è in volo (fetch, `$.process.run`), anche con un `$.clock.sleep` nello stesso race; scende solo con le attese di `$.clock` da sole (`sleep(800)`: da 9999 a 9198 ms). Quindi `prompt.submit` può aspettare un clic con un ciclo su `$.process.run(['sleep', '0.25'])`: 26,3 s di attesa, budget da 10000 a 9956 (spike ICH-191). |
| `$.store.get/set/delete/keys` | Un file JSON per plugin in `~/.claude/plugins/store/<plugin>_inline-<hash>.json` (caricato con `--plugin-dir`), 4 MiB in tutto. Con 2 e 4 sessioni in parallelo nessuna chiave distinta si perde; il read-modify-write della stessa chiave perde aggiornamenti: niente compare-and-set. File `0600` (umask `022`), cartella `0700`; ogni scrittura riscrive il file intero con un inode nuovo e riporta i permessi a `0600` (spike ICH-191). |
| `session.end` | `next.budget.ms` 1499 ms per tutta la catena; 60 KB salvati in `$.store` in 2–6 ms. `reason`: `other` in `-p` e con SIGTERM; `prompt_input_exit` con `/exit` e Ctrl+C; `clear` con `/clear`, e dopo `/clear` arriva un id di sessione nuovo **senza `session.start`**. La coda è salvata in tutti i modi di chiusura provati; non provati la finestra chiusa (SIGHUP) e un crash (spike ICH-191). |
| `session.start` e cartelle | `e.cwd` = `$.session.root()` = `$.session.cwd()` = cartella di avvio = `CLAUDE_PROJECT_DIR` degli hook classici, anche da una sottocartella del repo (e da lì partono solo i settings di quella sottocartella). `$.session.repo()` dà un oggetto `SessionRepo` con la radice git nel campo `root`, `null` fuori da un repo. I tipi 2.1.309 dicono che `root()` segue anche `/cd`, un cambio di cartella dell'host e lo spostamento in un worktree, non un `cd` nella shell: non è sempre la cartella di avvio (ADR 0005). Nella mod `$.env.get('CLAUDE_PROJECT_DIR')` vale `null` (spike ICH-191). |
| `$.command.register({name, description})` | Crea `/<name>` **senza prefisso** (`/<plugin>:<name>` non esiste); il testo della risposta compare con `<plugin>: ` davanti. Un hook `command.run` che risponde `{text}` senza `next` sostituisce il comando, anche `/exit` (la sessione resta aperta). I tipi: un nome registrato di nuovo sostituisce il precedente (spike ICH-191). |
| Fascia `AbovePrompt` (`ui.render`) | Un solo disegno: lo decide l'hook più esterno. `next(e)` restituisce il disegno delle mod più interne (blast-radius); senza `next` le nasconde. L'ordine fra due mod della persona non è documentato (lo spike con `--plugin-dir` era più esterno di blast-radius). Il `[-]` lo disegna Claude Code. Un numero con il prompt vuoto preme il bottone della fascia con quel tasto, non quelli di un pannello; con due bottoni sullo stesso tasto vince quello disegnato dopo (spike ICH-191, REPL). `hotkey` accetta una cifra o una lettera minuscola; le lettere valgono solo nella fascia con il focus (clic o Ctrl+X Tab) o in un pannello con il focus, mai dal prompt (tipi 2.1.308). Replay usa `r` e `h`. |
| Pannelli (`$.ui.open`, `ui.render` di `Pane`) | Pannello chiesto (comando, prompt o bottone della persona dietro l'apertura): collocato a ogni larghezza, in fullscreen `inline` sopra il prompt sotto le 110 colonne e `dock` a destra da 110. Pannello aperto da solo (per esempio a `turn.complete`): da 144 colonne, da 110 per un id chiesto almeno una volta, che Claude Code ricorda in `~/.claude.json` (`pluginPanes.asked`) per tutte le sessioni, finché la persona non chiude il pannello a mano: allora torna a 144 (tipi 2.1.308, `PaneOpenArgs`). La soglia non è configurabile dalla mod. Sotto la soglia aspetta senza disegno (`isPlaced: false`) e viene collocato quando il terminale si allarga. In `-p`: `no-surface` (spike ICH-191, REPL). |
| Senza UI | In `claude -p`: `session.start` dà `isInteractive: false`, `surface: null`; `$.session.surfaces()` è `[]`. Nella REPL: `isInteractive: true`, `surface: "terminal"`, `surfaces()` = `["terminal"]`. I turni dei subagenti arrivano a `turn.complete` con `agentId` e non generano `session.start` (spike ICH-191). |
| `turn.complete` e gate | Scatta anche dopo un'interruzione dell'utente (nella prova 42 ms dopo; i tipi: `isAborted`, `reason === 'aborted'`). Un gate lanciato senza `await` non blocca il turno e sopravvive a un turno nuovo e all'interruzione: i gate si sovrappongono e finiscono da soli (spike ICH-191, REPL). Con `editorMode: vim` un solo Esc non interrompe il turno e ne servono due di seguito (dichiarato dall'utente). |
| `$.fs.read/write/list/exists/stat` | `write` crea le cartelle; **nessun delete**; limite 4 MiB. |
| `$.env.get/set(name)` | `set` vale per il processo e i figli avviati dopo (hook, Bash). Nome come stringa letterale. Propagazione agli hook **da verificare** (spike ICH-171). |
| `$.clock.now/every(ms, fn)` | timer; `every` per polling e heartbeat. |
| `$.process.run([...])` | lancia un processo. |
| `$.ui.log(msg, {to:"debug"})`, `$.ui.toast`, `$.ui.status` | UI fuori dal contesto del modello. |
| `on('classic.<Evento>', ($, e, next) => …)` | Hook classici. La catena è [managed settings hooks, hooks delle mod, altri settings hooks]: `next(e)` esegue quelli sotto. `UserPromptSubmit` restituisce `additionalContext` come **array di stringhe**. |
