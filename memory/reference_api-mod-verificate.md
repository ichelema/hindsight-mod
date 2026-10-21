---
name: api-mod-verificate
description: API delle mod Claude Code verificate: $.model.complete/classify/fork, $.http, $.fs, $.env, hook classic.*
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
`hooks/hooks.json` (`{"modules": ["./register.ts"]}`), `hooks/register.ts`.

| API | Fatti |
|---|---|
| `$.model.complete({model, prompt, system?, maxTokens?, effort?, timeoutMs?})` | Usa client e OAuth della sessione. Alias `haiku` o id completo `claude-haiku-5-5`. **Nessun parametro per lo schema JSON**: lo schema va nel prompt come testo. Risultato `{isAnswered, text, usage}` oppure `{isAnswered:false, reason: api-error/empty-reply/aborted}`. `usage` non contiene il nome del modello. Testato: 1200 chiamate, 4 in parallelo, 1 sola interrotta. |
| `$.model.classify(text, labels, {model?})` | Una etichetta fra `labels`; candidato per il filtro del recall. |
| `$.model.fork({prompt})` | Riusa il transcript con il modello **principale**: non serve per Haiku. |
| `$.http.fetch(url, {method, headers, body})` | HTTP dal processo host; raggiunge `127.0.0.1:8888`. Niente `signal` né timeout: limite interno 30000 ms (`aborted: no complete answer within 30000ms`), visto una volta su un server muto. Un gate lanciato senza `await` a `turn.complete` tiene aperta `claude -p` fino alla sua fine; dopo un `Promise.race` perso la sessione `-p` resta aperta circa 25 s, causa non provata (spike ICH-191, `doc/spike-ich191.md`). |
| `$.store.get/set/delete/keys` | Un file JSON per plugin in `~/.claude/plugins/store/<plugin>_inline-<hash>.json` (caricato con `--plugin-dir`), 4 MiB in tutto. Con 2 e 4 sessioni in parallelo nessuna chiave distinta si perde; il read-modify-write della stessa chiave perde aggiornamenti: niente compare-and-set (spike ICH-191). |
| `session.end` | `next.budget.ms` 1499 ms per tutta la catena; 60 KB salvati in `$.store` in 2–6 ms (11 sessioni `-p` su 11; anche `/exit` nella REPL, `reason: prompt_input_exit`, 6 ms). Una sessione REPL chiusa in altro modo non ha salvato niente. Non provati Ctrl+C, SIGTERM, `/clear` (spike ICH-191). |
| Senza UI | In `claude -p`: `session.start` dà `isInteractive: false`, `surface: null`; `$.session.surfaces()` è `[]`. Nella REPL: `isInteractive: true`, `surface: "terminal"`, `surfaces()` = `["terminal"]`. I turni dei subagenti arrivano a `turn.complete` con `agentId` e non generano `session.start` (spike ICH-191). |
| `turn.complete` e gate | Scatta anche dopo un'interruzione dell'utente (nella prova 42 ms dopo; i tipi: `isAborted`, `reason === 'aborted'`). Un gate lanciato senza `await` non blocca il turno e sopravvive a un turno nuovo e all'interruzione: i gate si sovrappongono e finiscono da soli (spike ICH-191, REPL). Con `editorMode: vim` un solo Esc non interrompe il turno e ne servono due di seguito (dichiarato dall'utente). |
| `$.fs.read/write/list/exists/stat` | `write` crea le cartelle; **nessun delete**; limite 4 MiB. |
| `$.env.get/set(name)` | `set` vale per il processo e i figli avviati dopo (hook, Bash). Nome come stringa letterale. Propagazione agli hook **da verificare** (spike ICH-171). |
| `$.clock.now/every(ms, fn)` | timer; `every` per polling e heartbeat. |
| `$.process.run([...])` | lancia un processo. |
| `$.ui.log(msg, {to:"debug"})`, `$.ui.toast`, `$.ui.status`, `AbovePrompt` | UI fuori dal contesto del modello. |
| `on('classic.<Evento>', ($, e, next) => …)` | Hook classici. La catena è [managed settings hooks, hooks delle mod, altri settings hooks]: `next(e)` esegue quelli sotto. `UserPromptSubmit` restituisce `additionalContext` come **array di stringhe**. |
