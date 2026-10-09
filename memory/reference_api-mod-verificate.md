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
| `$.http.fetch(url, {method, headers, body})` | HTTP dal processo host; raggiunge `127.0.0.1:8888`. |
| `$.fs.read/write/list/exists/stat` | `write` crea le cartelle; **nessun delete**; limite 4 MiB. |
| `$.env.get/set(name)` | `set` vale per il processo e i figli avviati dopo (hook, Bash). Nome come stringa letterale. Propagazione agli hook **da verificare** (spike ICH-171). |
| `$.clock.now/every(ms, fn)` | timer; `every` per polling e heartbeat. |
| `$.process.run([...])` | lancia un processo. |
| `$.ui.log(msg, {to:"debug"})`, `$.ui.toast`, `$.ui.status`, `AbovePrompt` | UI fuori dal contesto del modello. |
| `on('classic.<Evento>', ($, e, next) => …)` | Hook classici. La catena è [managed settings hooks, hooks delle mod, altri settings hooks]: `next(e)` esegue quelli sotto. `UserPromptSubmit` restituisce `additionalContext` come **array di stringhe**. |
