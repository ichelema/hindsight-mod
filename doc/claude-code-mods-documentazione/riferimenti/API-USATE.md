# Inventario API osservate negli esempi

Questa è una mappa fattuale del codice incluso, non la reference completa né una garanzia di firma/compatibilità. Per firme e result shapes usare i tipi della build target. Gli event pattern wildcard possono coprire più eventi.

## Eventi registrati

- `Page.screencastFrame`
- `SIGINT`
- `SIGTERM`
- `agent.spawn`
- `classic.SessionStart`
- `close`
- `command.run`
- `load`
- `prompt.edit`
- `prompt.submit`
- `session.compact`
- `session.end`
- `session.measure`
- `session.start`
- `tool.call`
- `turn.complete`
- `turn.start`
- `turn.step`
- `ui.close`
- `ui.message`
- `ui.render`

## Calls su `$`

- `$.agent.list`
- `$.clock.after`
- `$.clock.every`
- `$.clock.now`
- `$.clock.sleep`
- `$.command.register`
- `$.env.get`
- `$.fs.exists`
- `$.fs.read`
- `$.fs.stat`
- `$.fs.write`
- `$.http.fetch`
- `$.mcp.call`
- `$.model.complete`
- `$.noun.method`
- `$.process.run`
- `$.process.spawn`
- `$.session.cwd`
- `$.session.id`
- `$.session.messages`
- `$.session.root`
- `$.session.surfaces`
- `$.session.turns`
- `$.session.usage`
- `$.session.version`
- `$.settings.read`
- `$.state.get`
- `$.store.get`
- `$.store.set`
- `$.ui.ask`
- `$.ui.blit`
- `$.ui.close`
- `$.ui.invalidate`
- `$.ui.log`
- `$.ui.open`
- `$.ui.panes`
- `$.ui.resolve`
- `$.ui.status`
- `$.ui.toast`

I path esatti sono in rag/code-index.json. Il conteggio esclude i tests; non interpreta call indirette o matcher.
