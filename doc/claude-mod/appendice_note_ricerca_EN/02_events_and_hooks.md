# Event and hook surface of Claude Code mods (TypeScript hooks modules), build 2.1.296

Scope: every event a mod can subscribe to with `on(event, matcher?, hook)`, the middleware-chain rules, built-in tool typings, streaming events and reload semantics, exact to the local build 2.1.296 (today 2026-10-10), cross-checked against the public web docs (stamped "as of v2.1.287").

Source legend (all links are reference-style so each claim carries a link; `D:n` = line n of the file, counted from 1):
- `[D:n][D]` = `types/claude-code.d.ts` of the plugin-authoring skill for 2.1.296 (21,537 lines). `n` is the line of the declaration or event key; its doc comment sits in the 5-20 lines directly above it. Ranges `D:a-b` span the declaration.
- `[R:n][R]` = `reference.md` of the same skill (215 lines).
- `[EX][EX]` = `examples/tool-call.ts` of the same skill.
- `[W-ref][W-ref]`, `[W-ev][W-ev]`, `[W-api][W-api]` = the public pages on code.claude.com (fetched 2026-10-10).
- Counts (46 / 33 / 62 events, 79 tools) were computed by script over the .d.ts, not read from a sentence.

[D]: file:///tmp/claude-0/bundled-skills/2.1.296/d257a2c36078599ff721618fb350d59a/plugin-authoring/types/claude-code.d.ts
[R]: file:///tmp/claude-0/bundled-skills/2.1.296/d257a2c36078599ff721618fb350d59a/plugin-authoring/reference.md
[EX]: file:///tmp/claude-0/bundled-skills/2.1.296/d257a2c36078599ff721618fb350d59a/plugin-authoring/examples/tool-call.ts
[W-ref]: https://code.claude.com/docs/en/plugins/mods/reference.md
[W-ev]: https://code.claude.com/docs/en/plugins/mods/events.md
[W-api]: https://code.claude.com/docs/en/plugins/mods/api.md

## 1. Which events exist, how are they named and grouped, and which patterns select them?

### Takeaway
In 2.1.296 `on()` accepts four families of event names: 46 engine events (`tool.call`, `turn.step`, ...), 33 settings-hook events named `classic.<Event>`, 62 "op" events (every `$` method that is not already an engine event, e.g. `fs.read`, `ui.toast`) and the `<noun>.<method>` events of nouns that plugins add to `$`. A pattern is a name, `*`, `<namespace>.*` or `!<name-or-glob>`; telemetry events are never selected by `*` or a negation for an installed plugin.

### Cited Findings
- `EventName = keyof EventOf`, and `EventOf = CoreEventOf & NounEventOf`: the engine's own events (which include the calls a plugin makes on `$`) plus the methods of plugin-declared nouns — [D:4779-4800][D]
- The 46 engine events are the keys of `EngineEventOf` — [D:3950-4481][D]:
  - Tools: `tool.call`, `tool.check`, `tool.describe`
  - Prompts: `prompt.submit`, `prompt.fill`, `prompt.suggest`, `prompt.edit`, `prompt.autocomplete`, `prompt.section`, `prompt.context`, `prompt.compose`, `prompt.attachment`, `prompt.mention`; plus `skill.prompt`, `attribution.text`
  - Commands and config: `command.run`, `command.describe`, `config.set`, `config.describe`
  - Turns: `turn.start`, `turn.step` (streams), `turn.complete`
  - Session: `session.start`, `session.receive`, `session.append`, `session.send`, `session.compact`, `session.attach`, `session.detach`, `session.measure`, `session.end`
  - Agents: `agent.offer`, `agent.spawn`
  - Interface: `ui.render`, `ui.resolve`, `ui.press`, `ui.input`, `ui.select`, `ui.message`, `ui.fault`, `ui.scroll`, `ui.focus`
  - Plugins: `plugin.register`, `engine.create`
  - Telemetry: `telemetry.log`, `telemetry.mark`
- The engine raises its events through the same calls a plugin can make (`EventCalls`): `$.tool.call/check/describe`, `$.command.run/describe`, `$.config.set/describe`, `$.prompt.submit/fill/suggest/section/context/attachment/mention/compose`, `$.skill.prompt`, `$.attribution.text`, `$.agent.offer/spawn`, `$.session.start/receive/append/send/compact/attach/detach/measure/end`, `$.telemetry.log/mark`, `$.turn.start/step/complete`, `$.ui.render/resolve/scroll/focus`; "a plugin's call runs the same chain with the calling hook alone skipped" — [D:4706-4773][D]
- `$.ui.ask(...)` is not an event of its own: it raises a `tool.call` of `AskUserQuestion` through every hook but the calling one, drawn by `ui.render` on `AskUserQuestion` — [D:2420-2436][D]
- The 33 classic events are `classic.` + the settings-hook name, one per member of `HookInput`; each fires wherever the engine runs the classic hook "whether or not any settings hook is configured" and reaches `*` or `classic.*` hooks as a named one — [D:1244-1272][D], [D:5182][D]
- The 62 op events are the keys of `OpEventOf`: every call on `$` the host serves; "a hook above the caller passes it on, rewrites it, refuses it with `{ deny }` or answers with `{ value }`; core is the host's implementation. The calling hook alone is skipped, and `next.origin` names the caller" — [D:6833-6843][D], result `OpEventResult<N> = ValueOrDeny<OpValueOf[N]>` [D:7195-7199][D]
- Plugin nouns: each function member of a noun a plugin adds in `engine.create` becomes an event `<noun>.<method>` whose `e` is the method's first parameter and whose result is `{ value } | { deny }` — [D:6690-6750][D], [D:7652][D], `NounEventResult` [D:6748][D]
- Pattern grammar: `Pattern = EventName | Glob | Negation`; ``Glob = '*' | `${Namespace}.*` ``; ``Negation = `!${Exclude<EventName | Glob, '*'>}` `` (`!*` is no pattern); a hook on `*` has `e: unknown` and `next: StarNext` until `next.is(pattern, e)` narrows it — [D:7474][D], [D:5049][D], [D:6520-6530][D], [D:11965-11992][D]
- `*` and a negation select no telemetry event for an installed plugin: hook `telemetry.log`/`telemetry.mark` by name or `telemetry.*` — [D:5040-5049][D], [D:6520-6528][D]; same on the web — [W-ev][W-ev] ("Filter which events a hook handles"), [W-ref][W-ref] (Telemetry)
- `next.is(pattern, e)` is a type predicate on `e`; `next.event` is the event name as a value (for glob hooks) — [D:6543-6616][D]
- `on(pattern, hook)` / `on(pattern, matcher, hook)`: "One function stands on every selected event (`next.event` says which), under a matcher for the inputs it matches; a plugin's registrations nest in order, first outermost; a repeat throws. Returns the Registration." — [D:6770-6781][D]. Web gives the message: `on("session.start") is registered twice without a matcher` — [W-ev][W-ev]
- A hooks module is one file named under `modules` in `hooks/hooks.json`, exporting `register(on, options)`; its return is dropped, a promise is awaited — [R:11-24][R], [D:9298-9310][D]

### Inferences
- The 33 + 46 + 62 = 141 fixed event names are a closed set in 2.1.296; the open part is the noun events (plugin-defined), which is why `*` hooks must treat `e` as `unknown`.
- Because op events exist for almost every `$` method, a single `on('*', ...)` or `on('fs.*', ...)` hook in a policy mod can see all I/O a lower mod performs (calling hook excluded).

### Gaps
- The `Namespace` type is derived from the event names; I did not enumerate every legal glob (`tool.*`, `prompt.*`, `ui.*`, `session.*`, `classic.*`, `fs.*`, `store.*`, `state.*`, `clock.*`, `model.*`, `audio.*`, `mcp.*`, `agent.*`, `command.*`, `config.*`, `turn.*`, `telemetry.*`, `settings.*`, `env.*`, `http.*`, `process.*`, `skill.*`, `attribution.*`, `plugin.*`, `engine.*` follow from the names but were not each tested).
- No runtime test was run (no `claude` session loaded a probe mod for this note), so every statement is from declarations and docs.

## 2. Engine events: exact input, result, `next(e)`, answering without `next`, rewriting, matcher keys

### Takeaway
All 46 engine events have a typed input (`e`, deeply frozen) and a typed result that is both what the hook returns and what `next(e)` resolves to (`tool.call` narrows by tool; `turn.step` streams). The tables below give, per event, the exact fields, the result shape, what core answers, and what answering alone or rewriting with `next({ ...e, x })` does; fields marked pinned are refused or put back if changed.

### Cited Findings
Table 2a: input, result, matcher keys. The matcher keys are the top-level keys of `e`; any key may be matched at any depth (see section 6). Result column: the type the hook returns and `next(e)` resolves to.

| Event | Input `e` (fields) | Result | Source |
| :- | :- | :- | :- |
| `tool.call` | `ToolCallInput` = `{ tool, tool_use_id, ...tool's own arguments }` & `{ agentId? }` & `{ requestMeta?: Record<string,string> }`; union discriminated by `tool` | `{ deny: string }` \| `{ result, context?, ref?, text?, isReadOnly? }` \| `{ isError: true, result, text?, ref?, context?, isReadOnly? }` | in D:12673, D:12662, D:1002, D:5974; out D:12709-12798; event D:3962 |
| `tool.check` | `{ tool, input: unknown, tool_use_id?, agentId?, ceiling?: 'allow'\|'ask'\|'deny' }` | `{ decision: 'allow'\|'ask'\|'deny', reason?, rule?, hook?, ceiling? }` | in D:12820-12857; out D:12867-12903; event D:3976 |
| `tool.describe` | `{ tool, description, isDeferred?: true, provider: Origin }` | `{ description: string, isDeferred?: boolean }` | D:12917-12957; event D:4232 |
| `prompt.submit` | `{ text, attachments?: {type:'image'\|'audio'\|'document', mediaType?, filename?}[], context?: string[], turnId?, wait: boolean, origin: PromptOrigin }` | `{ text, context?, origin? }` \| `{ drop: string }` | in D:9059-9102; out D:9112-9148; event D:4110 |
| `prompt.fill` | `{ text, mode: 'replace'\|'append'\|'insert', origin: {kind:'engine'}\|{kind:'plugin',name}, decorations? }` | `{ isFilled: boolean, refusal?: 'no_composer'\|'dialog' }` | D:8680-8770; event D:4122 |
| `prompt.suggest` | `{ text, origin: {kind:'suggestion'}\|{kind:'plugin',name} }` | `{ isShown: boolean }` | D:9160-9210; event D:4134 |
| `prompt.edit` | `{ origin: {kind:'composer'}, key?: ClientKeyEvent, text, cursor, start, end, inputText }` | `{ text, cursor, decorations? }` (PromptBox & decorations) | D:8540-8615; event D:4146 |
| `prompt.autocomplete` | `{ text, cursor, token, start }` (all pinned) | `{ suggestions: {text, label?, description?}[] }` | D:8238-8298; event D:4158 |
| `prompt.section` | `{ name: string, text: string\|null }` | `{ text: string\|null }` | D:8994-9012; event D:4170 |
| `prompt.context` | `{ blocks: {name,text}[], instructionFiles?: InstructionFile[] }` | `{ blocks, instructionFiles? }` | D:8478-8511; event D:4182 |
| `prompt.compose` | `{ model, promptModel, surfaces: RenderSurface[], tools: string[], outputStyle: {name, isKeepingCodingInstructions}\|null, traits: ('bare'\|'lean'\|'sdk-preset'\|'teammate'\|'analysis'\|'print'\|'skills'\|'send-user-message')[] }` | `{ sections: {id, text, scope}[] }` | D:8329-8441; event D:4191 |
| `prompt.attachment` | `{ type, text, origin: PromptAttachmentOrigin, agentId?, detail? }`; declared `type`s with `detail`: `plan_mode`, `plan_mode_reentry`, `plan_mode_exit` | `{ text: string\|null }` | D:8141-8229, D:3645, D:14532; event D:4203 |
| `prompt.mention` | `{ mention, path, offset?, limit?, agentId? }` | `{ type: 'file'\|'already_read_file'\|'pdf_reference'\|null, context? }` \| `{ deny: string }` | D:8790-8863; event D:4217 |
| `skill.prompt` | `{ skill, text }` | `{ text }` | D:11897-11914; event D:4318 |
| `attribution.text` | `{ kind: 'commit'\|'pr'\|'exemption'\|'remedy', text }` | `{ text }` | D:737-761; event D:4329 |
| `command.run` | `{ command, args, origin: PromptOrigin, presentation: {isFullscreen, columns} }` | `{ text?, context?, exitCode?, ref? }` | D:1798-1878; event D:4246 |
| `command.describe` | `{ command, description, argumentHint?, isHidden, immediate, provider }` | `{ description, argumentHint?, isHidden }` | D:1695-1733; event D:4258 |
| `config.set` | `{ key, value: boolean\|string\|number\|string[], previous, provider: Origin, origin: {kind:'composer'}\|{kind:'bridge'}\|{kind:'plugin',name} }` | `{ value }` \| `{ deny: string }` | D:2046-2095; event D:4272 |
| `config.describe` | `{ key, label, description?, isHidden, provider }` | `{ label, description?, isHidden }` | D:1927-1957; event D:4284 |
| `turn.start` | `{ text, turnId }` | `{ turnId }` | D:13382-13401; event D:4453 |
| `turn.step` (streams) | `{ turnId, index, model, effort?: 'low'\|'medium'\|'high'\|'xhigh'\|'max'\|number, messageCount, agentId? }` | chunks `TurnStepChunk`; result `{ turnId, index, answer, toolUses: {name,input}[], serverToolUses?, stopReason, usage: TurnUsage\|null }` | D:13438-13539, D:13411; event D:4462 |
| `turn.complete` | `{ answer, durationMs, isAborted, turnId, agentId?, usage? }` & (`{reason:'refusal', refusal:{category,explanation}}` \| `{reason:'answer'\|'aborted'\|'error'}`) | `{ text: string, usage? }` | D:13284-13367; event D:4471 |
| `session.start` | `{ cwd, surface: RenderSurface\|null, isInteractive }` | `{ cwd }` | D:11679-11702; event D:4341 |
| `session.receive` | `{ origin: SessionReceiveOrigin, text, event?: {source,kind,from?,data,untrustedKeys}, agentId? }` | `{ text }` \| `{ consumed: string }` | D:11347-11465; event D:4354 |
| `session.append` | `{ message: {type:'user'\|'assistant'\|'attachment'\|'system', name?, role?, isMeta?, content: ApiContentBlock[]}, door, origin, uuid, agentId? }`; `door`: `'prompt'\|'command'\|'response'\|'tool-result'\|'tool-message'\|'delivery'\|'attachment'\|'hook-context'\|'note'\|'compaction'\|'notice'` | `{ message, uuid }` \| `{ deny: string }` | D:10564-10701; event D:4366 |
| `session.send` | `{ to, text, origin: {kind:'model'}\|{kind:'plugin',name}, agentId? }` | `{ isDelivered: true }` \| `{ isDelivered: false, reason }` | D:11561-11649; event D:4378 |
| `session.compact` | `{ trigger: 'manual'\|'auto'\|'plugin'\|'precompute', agentId?, instructions?, messages: SessionMessage[] }` | `{ messages, tokensBefore?, tokensAfter?, usage? }` \| `{ skip: string }` | D:10764-10864; event D:4390 |
| `session.attach` | `{ surface, clientId, viewport? }` | `{ clientId }` | D:10711-10734; event D:4402 |
| `session.detach` | `{ surface, clientId, reason: 'detach'\|'end' }` | `{ clientId }` | D:11015-11042; event D:4410 |
| `session.measure` | `{ context, rateLimits[], cost?, changed: ('context'\|'rateLimits'\|'cost')[] }` | `{ changed }` | D:11103-11137, D:14602; event D:4422 |
| `session.end` | `{ reason: 'clear'\|'resume'\|'logout'\|'prompt_input_exit'\|'other', sessionId, resume: {id} }` | `{ sessionId }` | D:11057-11093, D:4816; event D:4434 |
| `agent.offer` | `{ agent, description, source, provider: Origin }` | `{ isOffered: boolean }` | D:214-242; event D:4084 |
| `agent.spawn` | `{ tool_use_id, prompt, description, subagentType, provider, model?, parentModel, parentAgentId?, permissionMode?, background, fork, isTeammate?: true, workflow?: {runId, agentIndex}, name?, cwd? }` | `{ model, agentId?, teammateId? }` \| `{ deny: string }` | D:264-437; event D:4098 |
| `plugin.register` | `{ name, tier: 'prepend'\|'user'\|'append'\|'builtin', root, version?, provenance, uses: {events, calls, env?: {reads,writes}, state?: {reads,writes}} }` (every field pinned) | `{ allow: true }` \| `{ refuse: string }` | D:7676-7770; event D:4448 |
| `engine.create` | `{ plugins: string[] }` | `Partial<EngineInterface> & { [noun: string]: unknown }` (`$` built so far) | D:3916-3937; event D:4480 |
| `telemetry.log` | `{ to: 'anthropic', event, props? }` \| `{ to: 'collector', event, attributes, loggedAt, span? }` | `{ value: undefined }` \| `{ deny: string }` | D:12406-12412, D:12462-12522; event D:4296 |
| `telemetry.mark` | `{ feature, kind: 'ok'\|'sad'\|'bad', reason?, props? }` | `{ value: undefined }` \| `{ deny: string }` | D:12420-12451; event D:4307 |
| `ui.render` | union by `component` x `surface`: `{ surface: 'terminal'\|'desktop'\|'mobile'\|'vscode', component, requestId, viewport?: {columns, rows, isFullscreen?}, props }` | `RenderElement` (tree) | D:9718-9756, D:9378-9478, D:9368, D:10388; event D:3988 |
| `ui.resolve` | `{ surface, component }` | `ElementTable` of that surface | D:10434-10449, D:3881; event D:3997 |
| `ui.press` | `{ plugin, element, component, requestId, surface, link?: {href} }` | `{ element }` | D:14210-14257; event D:4006 |
| `ui.input` | `{ plugin, element, component, requestId, surface, kind: 'change'\|'submit', value }` | `{ element, value }` | D:13952-14003; event D:4015 |
| `ui.select` | `{ plugin, element, component, requestId, surface, value }` | `{ element, value }` | D:14455-14526; event D:4024 |
| `ui.message` | `{ surface, component, requestId, element, module, data: unknown }` | `{ props?: unknown }` | D:14033-14078; event D:4033 |
| `ui.fault` | `{ surface, component, requestId, element, module, phase: 'load'\|'render'\|'run', reason }` | `{}` (`Record<string, never>`) | D:13764-13830; event D:4047 |
| `ui.scroll` | `{ component: 'Pane'\|'AbovePrompt', requestId, offset, by, bodyRows, contentRows, origin: {kind:'person'}\|{kind:'plugin',name}, pointer? }` | `{ deny?: string }` (`{}` otherwise) | D:14303-14429; event D:4059 |
| `ui.focus` | `{ component: 'Pane'\|'AbovePrompt', requestId, plugin?, element?, origin: {kind:'person'}\|{kind:'plugin',name} }` | `{ deny?: string }` (`{}` otherwise) | D:13861-13943; event D:4071 |

Table 2b: behavior per event. "Core answers" = what `next(e)` resolves to at the bottom of the chain; "no `next`" = hook returns an answer without calling `next`; "rewrite" = `next({ ...e, x })`; "failure" = default when the hook throws, overruns or returns a wrong shape (see section 5 for the general rule). All text is paraphrased from the doc comment above each event key in [D:3950-4481][D].

| Event | Core answers (`next(e)` resolves to) | No `next` (answer alone) | Rewrite with `next({ ...e, x })` | Failure default / advice in the doc |
| :- | :- | :- | :- | :- |
| `tool.call` | `{ ref, result, text }` (+ `isError` on a tool error; + `isReadOnly` when the tool held the input read-only). Runs the hooks beneath, then the permission prompt and the tool | `{ deny: reason }` refuses (model reads the text as an error result); `{ result }` answers in place of the tool: no prompt, tool not run | Arguments rewrite, checked against the tool's schema; `tool`, `tool_use_id`, `agentId` are reserved (refused); `requestMeta` is the hook's to set | Skipped, tool runs: use `.catch(($, e, next) => next.called ? next(e) : { deny: "no" })`. `deny` after `next` resolved undoes nothing; the model then reads `<tool> ran, and a plugin withheld its result: <text>`. Returning with `next` pending aborts what runs beneath. Managed-settings hooks' deny comes first |
| `tool.check` | Engine's verdict (rules, mode, tool's own check, PreToolUse decision); runs no tool | Any `{ decision }`; a deny after `next` too ("the last word up the chain is the decision") | All input fields pinned: "a hook decides about this call, it does not change it" | Skipped, verdict beneath stands; advice `.catch(() => ({ decision: "deny" }))`. For a tool that requires the person (a question, a plan) a hook only tightens: its `allow` does not dismiss the dialog. A hook's own `ceiling` is dropped |
| `tool.describe` | `{ description, isDeferred? }` as computed | `{ ...e, description }`, or `isDeferred` true (behind ToolSearch) / false (in prompt's list) | Same | Cached for the session until `$.ui.invalidate("tool.describe")`; an unstable answer spends the model's prompt cache. Fires twice for an MCP tool behind ToolSearch (short text, then the loaded one) |
| `prompt.submit` | Prompt as it entered; resolves once the prompt entered the session and its turn started or was queued behind the running one, not when the turn ends | `{ drop: reason }` stops it (reason shown to user). Returned after `next` resolved, a drop fails the hook | `text` (user message on screen follows), `context` (blocks only the model reads); `origin` may be put back, not changed; context added after `next` resolved is not attached and is logged | A broken plugin never blocks a prompt: guard needs `.catch(($, e, next) => next.called ? next(e) : { drop: "no" })`. Runs hooks beneath and the UserPromptSubmit settings hooks, then enters. Typed while a turn ran, it fires at Enter with that turn's `turnId` |
| `prompt.fill` | Writes `text` into the draft by `mode` | `{ isFilled: false }` keeps it out (core does so under a dialog or headless) | `text` or `mode` | `origin` pinned |
| `prompt.suggest` | Shows the dim suggestion: `{ isShown }` | `{ isShown: false }` drops it (core answers false while the box holds text or a turn runs) | `text` | `origin` pinned |
| `prompt.edit` | The box the editor shows | `{ text: e.text, cursor: e.cursor }` consumes the edit | `inputText` going down, or the box coming up | `origin`, `key` pinned; a burst of keys is one edit |
| `prompt.autocomplete` | `{ suggestions }` rows for the typeahead | Return your rows | - | Nothing waits on it; engine rows draw first and these join beneath, unhighlighted. `text`, `cursor`, `token`, `start` pinned (rewrite that changes one is refused). Only while a plugin hooks it |
| `prompt.section` | `{ text }` as core computed; `e.name` is the section id (same ids as `prompt.compose`) | `{ text: null }` leaves the section out | `text` | Cached until `$.ui.invalidate("prompt.section")`; failed hook passes through |
| `prompt.context` | `{ blocks }` (once per conversation, first user message) | `{ blocks: [] }` etc. | Append, drop, reorder, rewrite `blocks` | Re-read on compaction, `/clear` or `$.ui.invalidate("prompt.context")` |
| `prompt.compose` | `{ sections }` as sent | Own `{ sections }` | Append (as `session`), replace, reorder or drop sections | A list with a `shared` section after a `session` one skips the hook; ids depend on the prompt composed (`lean`, `bare` traits): read them off `next(e)` |
| `prompt.attachment` | `{ text }` | `{ text: null }` leaves it out | `text` | Answer holds per attachment for the process (asked again on resume or `$.ui.invalidate`); transcript keeps the engine's record. `type`, `origin`, `detail` pinned |
| `prompt.mention` | Reads the path, resolves `{ type }`; no `tool.call` is raised for this read | `{ deny: reason }`: nothing is read | `path` (read another), add `context` to what `next` gave | Skipped, file is read: use `.catch(... { deny: "no" })`. `mention` and `agentId` pinned |
| `skill.prompt` | `{ text }` as computed | `{ text }` the model reads instead | - | Failed hook passes through |
| `attribution.text` | `{ text }` | `{ text }` (e.g. `""`) | - | Failed hook passes through |
| `command.run` | `{ text }` command output (a registered command has no core) | `{ text }` answers in place of the command | Rewrite `args` | Skipped, command runs; advice `.catch(... { text: "no" })`. A result after `next` replaces a printed output, not a panel or prompt it opened |
| `command.describe` | `{ description, argumentHint, isHidden }` | Own object | `isHidden: true`, new `description` | Cached until `$.ui.invalidate("command.describe")`; failed hook passes through |
| `config.set` | `{ value }` once written | `{ deny: reason }` leaves the row (menu says why) | Clamp with `next({ ...e, value })`; a value of the wrong kind for the row is refused | Skipped, row written: `.catch(... { deny: "no" })`. A row a trusted source owns is core's to refuse. `key`, `previous`, `provider`, `origin` pinned |
| `config.describe` | `{ label, description, isHidden }` | Own object | Relabel, re-describe, hide | Cached until `$.ui.invalidate("config.describe")` or loaded plugins change; failed hook passes the row through |
| `turn.start` | `{ turnId }` | - | - | Observe: a different return changes nothing |
| `turn.step` | Streams chunks; result is the whole response | Yield own chunks and return a result: sends no request | `model` or `effort` only; `turnId`, `index`, `messageCount`, `agentId` pinned | Streaming rules in section 8 |
| `turn.complete` | `{ text }` = the answer | `{ text }` different text shown beneath the answer (transcript never rewritten) | - | Failed hook leaves the answer as it was |
| `session.start` | `{ cwd }` (echo) | Observe only (`cwd` echoed, changes nothing) | - | First one is awaited: a `$.tool.register` is listed by turn one |
| `session.receive` | `{ text }` | `{ consumed: reason }`: nothing queued, shown or read by the model | `text`; `origin`, `event`, `agentId` pass as received | `session.send` is its dual |
| `session.append` | `{ message, uuid }` as stored | `{ deny }` | Rewrite `message.content`; `name`, `role`, `isMeta`, `door`, `origin`, `uuid`, `agentId` pinned ("left out is kept, changed fails the hook") | Screen / SDK stream / Remote Control may show the row just before its rewrite; model and transcript file never read that form |
| `session.send` | `{ isDelivered: true }` (queued) | `{ isDelivered: false, reason }` refuses | `text`, or `to` (new `to` is judged again) | `origin`, `agentId` pinned |
| `session.compact` | `{ messages }` | `{ messages }` of your own; `{ skip: reason }` leaves conversation as is | `instructions` or `messages` going down, `messages` coming up | `trigger` passes as received |
| `session.attach` | `{ clientId }` | - | - | Observe; a different return changes nothing |
| `session.detach` | `{ clientId }` | - | - | Observe; with reason `end` it runs inside `session.end`'s one short bound |
| `session.measure` | `{ changed }` echo | - | - | Observe; one at a time, a burst folding into one more |
| `session.end` | `{ sessionId }` (engine's end step) | - | - | Whole chain shares one short wall-clock bound (1.5 s by default); `next.budget` reads it, `next.signal` aborts at it |
| `agent.offer` | `{ isOffered: true }` | `{ isOffered: false }` hides the type and refuses its dispatch | - | Failed hook passes it through: use `.catch(... { isOffered: false })` |
| `agent.spawn` | `{ model }` | `{ model }` of your own (alias resolves like the tool's parameter) or `{ deny }` | `next({ ...e, model })` | Skipped, subagent starts: `.catch(... { deny: "no" })`. For a workflow script's `agent()` (`e.workflow`) only a deny applies. Identity fields pinned |
| `plugin.register` | `{ allow: true }` | `{ refuse: reason }`: module never joins (no hook, noun or tool of it) | - | A judge that fails is skipped and the module joins: `.catch(... { refuse: "no" })`. Judges are plugins admitted before it and the binary's; judge by `tier` and `uses` |
| `engine.create` | `$` built so far | Return without `next` (withholds nouns, outside `user` tier) | Post-order: `const built = await next(e); return { ...built, voice: { say } }` | No budget; no `.catch` allowed; failure is the load's. A step may ADD nouns and, outside `user`, WITHHOLD them; fails and unloads its plugin when it REPLACES another's (in `user`, also past its own stub, or adding a seated name) |
| `telemetry.log` | `{ value: undefined }` (the engine exports its own collector records beneath the hooks) | `{ deny }` rejects the caller | Rewrite what the record carries; `e.to` pinned | Hook by name; `*`/negation do not select it |
| `telemetry.mark` | `{ value: undefined }` | `{ deny }` | - | "The engine does nothing with a mark: the built-ins hooked here do" |
| `ui.render` | The drawing | Return a tree / wrap / draw your own | Rewrite `props` | Invalid tree, or throw while drawn, draws the engine's; `--plugin-dir` is told. Fires once per input value (props, viewport width), plugin load or `$.ui.invalidate("ui.render")`; a repaint reuses the answer; also on a write of `$.state` it read while drawn |
| `ui.resolve` | The surface's element table | The table, or one with an element restyled for every other plugin, or with a key left out (a fragment there) | - | Fires at plugin load, once per surface, component and plugin; `e` never carries props. The doc ends the sentence with "own table: hook skipped" (its exact meaning is not spelled out further) |
| `ui.press` | Runs the element's own `onPress` in its plugin's environment; `{ element }` | `{ element }` takes the press | - | - |
| `ui.input` | Runs `onInput`/`onSubmit` with `e.value` as chain left it; `{ element, value }` | An answer takes it | `next({ ...e, value })` rewrites the typing | - |
| `ui.select` | Runs `onSelect` with `e.value`; `{ element, value }` | An answer takes it | `next({ ...e, value })` rewrites the pick | - |
| `ui.message` | `{}` | - | `next({ ...e, data })`; `{ props }` hands the posting instance its next props without a redraw | `next.origin` names `client`; only this plugin's hooks see it; one per instance per frame |
| `ui.fault` | `{}` | - | - | Observe only; engine then redraws that site unasked: fall back by leaving the `Client` out; a `Client` born in that redraw that fails is heard too, engine draws nothing again |
| `ui.scroll` | `{}`; moves to `e.offset` and draws | `{}` or `{ deny }` leaves it undrawn (hook draws own rows, moves them by `e.by`, invalidates) | `next({ ...e, offset })` elsewhere; every key but `offset` pinned | - |
| `ui.focus` | `{}`; lands on `e.element` (absent: one of the engine's stops) and draws | `{}` or `{ deny }` keeps it where it was | `next({ ...e, element })` onto another of `e.plugin`'s; every key but `element` pinned | - |

- Doc-comment source for every row of table 2b: the comment above the event key in `EngineEventOf` — [D:3950-4481][D]; pinned-field statements — [D:12816][D], [D:13436-13470][D], [D:14309][D], [D:13867][D], [D:13761][D], [D:10562-10640][D], [D:11371][D], [D:11578][D], [D:8235][D], [D:4289][D]
- The two shipped examples show the idioms: `on('tool.call', { tool: 'Edit' }, ($, e, next) => PROTECTED.test(e.file_path) ? { deny: ... } : next(e)).catch(($, e, next) => next.called ? next(e) : { deny: ... })` and `const ran = await next({ ...e, command: e.command.trim() }); const hasFailed = ran.deny === undefined && ran.isError === true` — [EX][EX]
- `session.start`: "Fires once per process for each loaded plugin, before the first prompt, then once per fresh load of one (never `/clear`); `next(e)` is `{ cwd }`. Observe. The first is awaited ... A later one runs its hooks alone: an enable, a worker respawn, or a reload (changed modules only; all if one hooks `engine.create`/`plugin.register`)" — [D:4331-4341][D]
- `session.end`: fires once when the session ends (exit, /clear, resume, logout, signal, a `-p` run done), after its SessionEnd settings hooks; `clear` means the conversation ends and the process continues under a new session id with no `session.start` — [D:4424-4434][D], [D:11050-11066][D], [R:27][R]
- `turn.start` fires "when a model turn begins, before its first model call"; `turn.complete` "at the point its duration is reported"; `turn.step` fires for main's or a subagent's (`e.agentId`) model request — [D:4453-4475][D]
- `session.measure` fires "after each main-thread turn, and when a rate-limit window moves a whole point" — [D:4412-4422][D]
- Signature excerpt (abridged) of the tool.call result — [D:12709-12798][D]:

```ts
type ToolCallResult<Name extends string = string> =
  | { deny: string }                                    // refuses; others undefined
  | { result: ToolResultOf<Name>; context?: readonly string[]; ref?: number;
      text?: string; isReadOnly?: true }                // answered
  | { isError: true; result: unknown; text?: string; ref?: number;
      context?: readonly string[]; isReadOnly?: true }  // tool reported an error
```

- Hook and result are one type per event: `Events[E] = E extends StreamingEventName ? StreamHook<E> : ($, e: Frozen<Args<E>>, next: Next<E>) => EventResult<E> | Promise<EventResult<E>>`, with `$` replaced by the empty table at `engine.create` — [D:4797-4812][D]

### Inferences
- `drop` (prompt.submit), `deny` (tool.call, config.set, agent.spawn, prompt.mention, session.append, ui.scroll/focus), `refuse` (plugin.register), `consumed` (session.receive), `skip` (session.compact), `isOffered:false`, `isDelivered:false`, `isFilled:false`, `isShown:false`, `{text:null}` and `{decision:'deny'}` are the per-event refusal vocabularies; there is no single universal "block" field. Guards should therefore use the event-specific refusal inside `.catch`.
- Observe-only events (return value ignored or echoed): `turn.start`, `session.start`, `session.attach`, `session.detach`, `session.measure`, `session.end`, `ui.fault`, `telemetry.*` (except `{deny}` rejecting the caller).

### Gaps
- Sub-types not expanded here: `SessionMessage`, `ApiContentBlock`, `SessionRateLimit`/`SessionContextUsage`/`SessionCost`, `InstructionFile`, `PromptDecoration`, `TelemetryProp`/`TelemetryAttribute`/`TelemetrySpan`, `RenderPropsOf[C]` (props per component, D:9771-10366) and the `Elements` tables. They are written in the .d.ts at the cited neighbourhoods but were not catalogued here.
- `agent.spawn`: the doc says `next(e)` resolves to `{ model }`; the type also has `agentId?`/`teammateId?` on the result — I found no sentence saying who sets them.

## 3. Settings-hook events: `classic.<Event>` (33)

### Takeaway
Each settings-hook event is hookable as `classic.<Event>`; `e` is the hook's whole stdin JSON (base fields included) except `classic.PreToolUse`, whose `e` is the `tool.call` envelope (`tool`, `tool_use_id`, tool args) rather than `tool_name`/`tool_input`. Results are a per-event subset of `ClassicResult`; `classic.PreToolUse` returns `allow` / `ask` / `deny` / none plus `updatedInput`, `additionalContext`.

### Cited Findings
- Chain: "[managed settings hooks, ...hooks modules, the other settings hooks as core], so a managed block ends it above every module"; a hook that blocks and fails is skipped and the hooks beneath decide, unless its `.catch` answers — [D:1244-1256][D]
- `classic.PreToolUse` fires inside `tool.call`, "beneath every plugin's `tool.call` hook" — [D:7985-7992][D]; its `e` is `ToolCallEnvelope` (`ClassicEventOf` maps `PreToolUse` to `ToolCallEnvelope`, all others to `ClassicHookInputs[E]`) — [D:1257-1259][D]
- Base fields on every other classic event: `session_id`, `transcript_path`, `cwd`, `prompt_id?`, `permission_mode?`, `agent_id?`, `agent_type?`, `effort?: { level }` — [D:832-858][D]
- Result fold: settings hooks fold into one `ClassicResult` (last write wins, contexts concatenate); a module returns `next(e)`, a copy with fields changed, or its own; "A field of the wrong shape fails the hook, which is skipped"; `block`, `preventContinuation`, `stopReason` are every event's — [D:1270-1285][D], [D:1358-1365][D]
- `ClassicResult` fields: `block?: string`, `preventContinuation?: true`, `stopReason?`, `additionalContext?: string[]`, `sessionTitle?`, `suppressOriginalPrompt?: true`, `initialUserMessage?`, `watchPaths?: string[]`, `reloadSkills?: true`, `permissionDecision?: 'allow'|'deny'|'ask'`, `permissionDecisionReason?`, `decision?: PermissionRequestDecision`, `updatedToolOutput?`, `updatedMCPToolOutput?`, `retry?: true`, `displayContent?`, `worktreePath?` — [D:1282-1358][D]
- `PreToolUseResult = PreToolUseDecision & { updatedInput?: Record<string,unknown>; additionalContext?: string[] }`, `PreToolUseDecision` = `{ allow: true }` | `{ ask: string }` | `{ deny: string }` | none — [D:7949-8002][D]
- `PermissionRequestDecision` = `{ behavior: 'allow', updatedInput?, updatedPermissions? }` | `{ behavior: 'deny', message?, interrupt?: true }` — [D:7505-7513][D]
- The test kit raises a classic event with its `classic` noun (every event but `PreToolUse`, reached through `$.tool.call`) — [R:81][R]

Table 3: input fields beyond the base (from the `hook_event_name` declarations) and the result subset (`ClassicResultFields`, D:1369-1385; every row also has `block`, `preventContinuation`, `stopReason`).

| Event name | Fields beyond base | Extra result fields | Source |
| :- | :- | :- | :- |
| `classic.PreToolUse` | `ToolCallEnvelope`: `tool`, `tool_use_id`, tool args (the classic stdin form is `tool_name`, `tool_input: unknown`, `tool_use_id`, `mcp_server?`) | `PreToolUseResult` (see above) | D:7978, D:1257, D:7992 |
| `classic.PostToolUse` | `tool_name`, `tool_input`, `tool_response`, `tool_use_id`, `duration_ms?`, `mcp_server?` | `additionalContext`, `updatedToolOutput`, `updatedMCPToolOutput` | D:7874 |
| `classic.PostToolUseFailure` | `tool_name`, `tool_input`, `tool_use_id`, `error`, `is_interrupt?`, `duration_ms?`, `mcp_server?` | `additionalContext` | D:7860 |
| `classic.PostToolBatch` | `tool_calls: { tool_name, tool_input, tool_use_id, tool_response? }[]` | `additionalContext` | D:7848, D:7852 |
| `classic.PermissionRequest` | `tool_name`, `tool_input`, `permission_suggestions?: PermissionUpdate[]`, `mcp_server?` | `decision` | D:7516, D:7528 |
| `classic.PermissionDenied` | `tool_name`, `tool_input`, `tool_use_id`, `reason`, `mcp_server?` | `retry` | D:7488 |
| `classic.UserPromptSubmit` | `prompt`, `source?: 'user'\|'sdk'\|'system'\|'loop_wakeup'\|'schedule_wakeup'\|'poll_event'`, `session_title?` | `additionalContext`, `sessionTitle`, `suppressOriginalPrompt` | D:14670 |
| `classic.UserPromptExpansion` | `expansion_type: 'slash_command'\|'mcp_prompt'`, `command_name`, `command_args`, `command_source?`, `prompt` | `additionalContext`, `suppressOriginalPrompt` | D:14661 |
| `classic.SessionStart` | `source: 'startup'\|'resume'\|'clear'\|'compact'\|'fork'`, `agent_type?`, `model?`, `session_title?`, `seconds_since_last_response?`, `context_tokens?`, `prompt_cache_likely_expired?`, `estimated_cache_write_usd?` | `additionalContext`, `initialUserMessage`, `sessionTitle`, `watchPaths`, `reloadSkills` | D:11652 |
| `classic.SessionEnd` | `reason: 'clear'\|'resume'\|'logout'\|'prompt_input_exit'\|'other'` | - | D:11045, D:4816 |
| `classic.Setup` | `trigger: 'init'\|'maintenance'` | `additionalContext` | D:11827 |
| `classic.Stop` | `stop_hook_active`, `last_assistant_message?`, `background_tasks?`, `session_crons?` | `additionalContext` | D:12126 |
| `classic.StopFailure` | `error: SDKAssistantMessageError`, `error_details?`, `last_assistant_message?` | - | D:12119, D:10461 |
| `classic.SubagentStart` | `agent_id`, `agent_type` | `additionalContext` | D:12247 |
| `classic.SubagentStop` | `stop_hook_active`, `agent_id`, `agent_transcript_path`, `agent_type`, `last_assistant_message?`, `background_tasks?`, `session_crons?` | `additionalContext` | D:12253 |
| `classic.PreCompact` | `trigger: 'manual'\|'auto'`, `custom_instructions: string\|null` | - | D:7887 |
| `classic.PostCompact` | `trigger: 'manual'\|'auto'`, `compact_summary` | - | D:7798 |
| `classic.PreModelSwitch` | `from_model`, `to_model`, `requested_model\|null`, `source: 'command'\|'picker'\|'sdk'`, `context_tokens`, `prompt_cache_warm`, `cache_ttl: '5m'\|'1h'`, `estimated_cache_write_usd`, `pricing: 'configured'\|'catalog'\|'default'` | `permissionDecision`, `permissionDecisionReason` | D:7893 |
| `classic.PostModelSwitch` | same fields; `source: 'command'\|'picker'\|'sdk'\|'auto'\|'resume'` | `additionalContext` | D:7807 |
| `classic.Notification` | `message`, `title?`, `notification_type` | - | D:6701 |
| `classic.MessageDisplay` | `turn_id`, `message_id`, `index`, `final`, `delta` | `displayContent` | D:6058 |
| `classic.ConfigChange` | `source: 'user_settings'\|'project_settings'\|'local_settings'\|'policy_settings'\|'skills'`, `file_path?` | - | D:1918 |
| `classic.CwdChanged` | `old_cwd`, `new_cwd` | - | D:3633 |
| `classic.DirectoryAdded` | `directory`, `source: 'slash_command'\|'register_repo_root'` | - | D:3760 |
| `classic.FileChanged` | `file_path`, `event: 'change'\|'add'\|'unlink'` | - | D:4819 |
| `classic.InstructionsLoaded` | `file_path`, `memory_type: 'User'\|'Project'\|'Local'\|'Managed'`, `load_reason: 'session_start'\|'nested_traversal'\|'path_glob_match'\|'include'\|'compact'`, `globs?`, `trigger_file_path?`, `parent_file_path?` | - | D:5558 |
| `classic.Elicitation` | `mcp_server_name`, `message`, `mode?: 'form'\|'url'`, `url?`, `elicitation_id?`, `requested_schema?` | - | D:3887 |
| `classic.ElicitationResult` | `mcp_server_name`, `elicitation_id?`, `mode?`, `action: 'accept'\|'decline'\|'cancel'`, `content?` | - | D:3900 |
| `classic.TaskCreated` | `task_id`, `task_subject`, `task_description?`, `teammate_name?`, `team_name?` | - | D:12337 |
| `classic.TaskCompleted` | same fields as `TaskCreated` | - | D:12325 |
| `classic.TeammateIdle` | `teammate_name`, `team_name` | - | D:12349 |
| `classic.WorktreeCreate` | `name` | `worktreePath` | D:14692 |
| `classic.WorktreeRemove` | `worktree_path` | - | D:14697 |

(Every row's `hook_event_name` equals the part after `classic.`.)

### Inferences
- A mod that wants settings-hook parity should key on `tool` (not `tool_name`) for `classic.PreToolUse` and on `tool_name` for `classic.PostToolUse` / `classic.PostToolUseFailure` / `classic.PermissionRequest` / `classic.PermissionDenied`; the d.ts types the two shapes differently.
- Because these events "fire wherever the engine runs the classic hook, whether or not any settings hook is configured", a mod gets `classic.SessionStart`, `classic.Stop`, etc. without any settings file.

### Gaps
- `BackgroundTaskSummary`, `SessionCronSummary`, `PermissionRuleValue`, `PermissionBehavior`, `PermissionUpdateDestination`, `PermissionMode` field lists were not expanded.
- The d.ts does not say which classic events can actually block (it states `block` is every event's field, but the engine may ignore it for observation-only events). Not verified at runtime.

## 4. Op events (62) and plugin-declared noun events

### Takeaway
Every `$` method not listed as an engine event is an "op event" named `<namespace>.<method>`; `e` is the call's argument as it crosses to the host (frozen) and the result is `{ value }` or `{ deny }`. Hooks above the caller can pass on, rewrite, refuse or answer; core is the host's implementation; the calling hook is skipped.

### Cited Findings
- Result type: `OpEventResult<N> = ValueOrDeny<OpValueOf[N]>` with `ValueOrDeny<V> = { value: V; deny?: undefined } | { deny: string; value?: undefined }` — [D:7195-7199][D], [D:14683-14689][D]
- Identity fields are pinned for some: `state.get/set` `plugin`, `key`, `id`; `env.get/set` `name`; `ui.open` name ("may retitle it or refuse it with `{ deny }`, never rename it"); `ui.close` raised by the engine for the person and an unload too — [D:7119-7130][D], [D:7177-7183][D], [D:7012-7024][D]
- `ui.close` input `{ id, origin: { kind: 'plugin' | 'person' | 'unload' } }` — [D:7361-7386][D]

Table 4: op events, argument type (`e`), and `value` type.

| Event | `e` (argument) | `value` | Source |
| :- | :- | :- | :- |
| `model.complete` | `ModelCompleteInput` | `ModelCompleteResult` | arg D:6851 / value D:7206 |
| `model.classify` | `{ text, labels: string[], options?: { model? } }` | `string \| undefined` | arg D:6855 / value D:7207 |
| `model.fork` | `ModelForkRequest` | `ModelForkResult` | arg D:6863 / value D:7208 |
| `audio.play` | `{ clip: AudioClip, shouldLoop, gain? }` | `void` | arg D:6868 / value D:7209 |
| `audio.speak` | `SpeakRequest` (`text`, first 4096 chars spoken) | `{ via: 'system' }` | arg D:6876 / value D:7210 |
| `mcp.call` | `{ server, tool, args: Record<string,unknown> }` | `McpToolResult` | arg D:6880 / value D:7211 |
| `mcp.connect` | `{ server }` | `McpConnectResult` | arg D:6888 / value D:7212 |
| `session.cwd` / `session.root` / `session.model` / `session.id` | `{}` | `string` | arg D:6894-6910 / value D:7213-7217 |
| `session.turns` | `{}` | `number` | arg D:6906 / value D:7216 |
| `session.messages` | `SessionMessagesArgs` | `SessionMessagesValue` | arg D:6915 / value D:7222 |
| `session.repo` | `{}` | `SessionRepo \| null` | arg D:6919 / value D:7223 |
| `session.surface` | `{}` | `RenderSurface \| null` | arg D:6925 / value D:7224 |
| `session.surfaces` | `{}` | `readonly RenderSurface[]` | arg D:6929 / value D:7225 |
| `session.authorize` | `{}` | `SessionAuthorization` | arg D:6933 / value D:7230 |
| `session.usage` | `SessionUsageArgs` | `SessionUsage` | arg D:6937 / value D:7231 |
| `session.version` | `{}` | `SessionVersion` | arg D:6941 / value D:7235 |
| `turn.abort` | `{ turnId }` | `void` | arg D:6945 / value D:7236 |
| `prompt.read` | `{}` | `{ text, cursor }` | arg D:6951 / value D:7240 |
| `tool.list` | `{}` | `ToolInfo[]` | arg D:6955 / value D:7241 |
| `tool.register` | `RegisteredToolSpec` (`name`, `description`, `inputSchema`, `isDeferred?`) | `{ tool: string }` | arg D:6959 / value D:7242 |
| `command.list` | `{}` | `CommandInfo[]` | arg D:6963 / value D:7245 |
| `command.register` | `CommandSpec` | `{ command: string }` | arg D:6967 / value D:7246 |
| `config.list` | `{}` | `ConfigRow[]` | arg D:6971 / value D:7249 |
| `agent.list` | `{}` | `AgentInfo[]` | arg D:6975 / value D:7250 |
| `agent.register` | `AgentSpec` | `{ agent: string }` | arg D:6980 / value D:7251 |
| `ui.toast` | `{ text, timeoutMs? }` | `void` | arg D:6984 / value D:7254 |
| `ui.status` | `{ text: string \| undefined }` | `void` | arg D:6991 / value D:7255 |
| `ui.log` | `{ text, to: UiLogSink }` | `void` | arg D:6998 / value D:7256 |
| `ui.notice` | `{ tool_use_id, text: string \| undefined }` | `void` | arg D:7005 / value D:7257 |
| `ui.invalidate` | `{ event: InvalidatableEventName }` | `void` | arg D:7012 / value D:7258 |
| `ui.open` | `PaneOpenArgs` | `UiOpenResult` | arg D:7019 / value D:7262 |
| `ui.close` | `{ id, origin }` | `void` | arg D:7024 / value D:7263 |
| `ui.panes` | `{}` | `readonly UiPane[]` | arg D:7028 / value D:7267 |
| `ui.selection` | `{}` | `UiSelection \| undefined` | arg D:7032 / value D:7271 |
| `ui.copy` | `{ text, surface? }` | `UiCopyResult` | arg D:7037 / value D:7272 |
| `ui.notify` | `{ text, title? }` | `UiNotifyResult` | arg D:7046 / value D:7276 |
| `ui.blit` | `UiBlitArgs` | `UiBlitResult` | arg D:7054 / value D:7277 |
| `fs.read` | `{ path, as: FsReadAs }` | `string \| FsBytes` | arg D:7059 / value D:7281 |
| `fs.write` | `{ path, text }` | `void` | arg D:7066 / value D:7282 |
| `fs.list` | `{ path }` | `FsEntry[]` | arg D:7073 / value D:7283 |
| `fs.exists` | `{ path }` | `boolean` | arg D:7079 / value D:7284 |
| `fs.stat` | `{ path, resolve: boolean }` | `FsStat` | arg D:7086 / value D:7285 |
| `fs.ancestors` | `FsAncestorsRequest` | `readonly FsAncestor[]` | arg D:7093 / value D:7286 |
| `store.get` | `{ key }` | `unknown` | arg D:7097 / value D:7287 |
| `store.set` | `{ key, value: unknown }` | `void` | arg D:7103 / value D:7288 |
| `store.delete` | `{ key }` | `void` | arg D:7110 / value D:7289 |
| `store.keys` | `{}` | `string[]` | arg D:7116 / value D:7290 |
| `state.get` | `StateGetEvent` | `StateRead` | arg D:7121 / value D:7295 |
| `state.set` | `StateSetEvent` | `StateSetResult` | arg D:7130 / value D:7299 |
| `clock.now` | `{}` | `number` | arg D:7134 / value D:7303 |
| `clock.sleep` / `clock.after` / `clock.every` | `ClockWait` | `void` | arg D:7139-7149 / value D:7304-7306 |
| `http.fetch` | `{ url, init?: HttpInit }` | `HttpResponse` (`status`, `ok`, `headers`, `text`) | arg D:7153 / value D:7307 |
| `process.run` | `{ argv: string[], init?: { cwd? } }` | `ProcessRunResult` | arg D:7160 / value D:7308 |
| `process.spawn` | `ProcessSpawnRequest` = `{ argv, cwd?, env?, input? }` | `{ code: number\|null, signal: string\|null }`; STREAMS `{ stream: 'stdout'\|'stderr', text }` chunks | arg D:7171 / value D:7309 |
| `settings.read` | `SettingsReadArgs` | `Settings` | arg D:7175 / value D:7310 |
| `env.get` | `{ name }` | `string \| undefined` | arg D:7179 / value D:7311 |
| `env.set` | `{ name, value? }` | `void` | arg D:7189 / value D:7312 |

(Source column: `arg` = the entry's key line in `OpEventOf` D:6844-7193, `value` = its key line in `OpValueOf` D:7205-7313; the doc comment of each op event is directly above its `arg` key line. Grouped rows show the first-last key line of the group.)

- The op list differs from the `$` method list in the web docs: `$.ui.selection`, `$.ui.notify` and `$.session.surface` are events in the build and are not in the web method tables — [D:7032][D], [D:7046][D], [D:6925][D] vs [W-ref][W-ref] ("Mods API methods")

### Inferences
- Because `process.spawn` is both an op event and a streaming event, it is the only op event whose hook is an async generator.
- A policy mod can intercept a lower mod's `fs.write`, `http.fetch`, `process.run`, `env.set` etc. by name or glob (for example `on('fs.*', ...)`); its own calls bypass its own hooks because the calling hook is skipped.

### Gaps
- Several op-argument types were named but not expanded (`ModelCompleteInput`, `ModelForkRequest`, `PaneOpenArgs`, `UiBlitArgs`, `StateGetEvent`, `StateSetEvent`, `ClockWait`, `SettingsReadArgs`, `SessionMessagesArgs`, `SessionUsageArgs`, `CommandSpec`, `AgentSpec`); the `$` namespaces are covered by another researcher.
- The `Source` line numbers for op events are map-key lines; the doc comment for each op event is directly above its key in `OpEventOf`.

## 5. Middleware chain semantics (ordering, `next`, deny, errors, async, timeouts, frozen input)

### Takeaway
Hooks on one event form one chain ordered by five tiers (prepend, user, append, builtin, core) and then by registration order; the first hook is outermost. `next(e)` calls the rest and resolves to the event's result; returning without it answers alone. A hook that throws, overruns its 10 s own-time budget or returns the wrong shape is skipped (or its last `next` result stands) unless the registration's single `.catch` handler answers within 1 s, so every gating hook should have one.

### Cited Findings
- Tiers: `TIERS = ["prepend", "user", "append", "builtin", "core"]`, "outermost first: earlier is outer is more authority, and same-event hooks nest in this order and no other way"; `prepend` and `append` are the managed plugins an administrator lists, `user` everything a person installs, `builtin` plugins bundled in the binary, `core` the engine's innermost link — [D:12595-12620][D]
- Within a plugin: registrations "nest in order, first outermost" — [D:6774][D]; web: "Within one module, hooks run in the order `register` called `on`"; "The first mod is outermost: it sees the event before the others and the result after them, and it decides whether the others run at all. A later mod can't stop an earlier one from seeing an event." — [W-ev][W-ev] ("The order mods run in")
- Settings hooks in the chain: managed-settings `PreToolUse` hooks run before the first mod's `tool.call` and a block from them is final; `PreToolUse` hooks from every other settings file and from plugins' `hooks/hooks.json` run after the last mod calls `next`, as part of core — [W-ev][W-ev] ("Where settings hooks run in the order"), [D:1244-1256][D], [D:3957][D]
- `engine.create` fold order: "in list order, first outermost (managed plugins first, so an org plugin's withholding wins)" — [D:3917-3921][D]
- `Next`: "made once per dispatch per hook, frozen; `next(e)` resolves to the downstream result. Each call runs the hooks below again; core is the last, and below it `next` rejects. Called with no argument it rejects, naming the hook. A hook that returns without calling it ends the chain; returning nothing is a failure." — [D:6531-6543][D]
- `next` members: `to(e, tier)`, `signal`, `is(pattern, e)`, `event`, `origin`, `trace`, `budget` — [D:6552-6616][D]. `next.to(e, tier)` skips every link between the hook's own tier and `tier` (`TargetTier = 'append'|'builtin'|'core'`); "A managed hook's: prepend may name append, builtin or core, append core; it never skips a tier with more authority, so no user hook skips the org's" — [D:6551-6562][D], [D:12322][D]; web: "Only a mod in `prependPlugins` or `appendPlugins` can call it" — [W-ref][W-ref] (The hook function)
- `next.origin`: `{ plugin, tier }` of who raised the dispatch, set by the host alone; the engine reads `{ plugin: 'engine', tier: 'core' }`; `ui.message` posts read `client` — [D:6584-6595][D], [D:7331-7342][D]
- `next.signal` aborts when "the user interrupted, a hook above settled first, or this hook ran out of budget" — [D:6563-6570][D]
- `next.trace`: per link `{ index, plugin, tier, event, outcome, reason?, ms, chunks?, received, returned }` with `outcome` one of `'caught'|'expired'|'kept'|'passed'|'rejected'|'returned'|'skipped'` — [D:13226-13278][D]
- Frozen input: `e` is "frozen to every depth (`e.command = "ls"` is a type error and throws); a rewrite is a copy passed to `next`" — [D:4797-4812][D], `Frozen<T>` [D:4831][D]; web: "frozen at every depth, and assigning to a field throws" — [W-ev][W-ev]
- Rewrite: `next({ ...e, text })` changes what hooks beneath and core see; the result can be changed too (`await next(e)`, return a copy) — [W-ev][W-ev]; pinned fields: a changed value fails the hook, an omitted one is kept (per-event notes in table 2b) — [D:200][D], [D:313][D], [D:10599][D], [D:13311][D]
- Hook may be async: `Events[E]` returns `EventResult<E> | Promise<EventResult<E>>`; a hook can `await` before `next` and the tool call stays pending — [D:4797-4812][D], [W-ev][W-ev] ("Hold a tool call until the user decides")
- A chain a hook raises through `$` "skips this hook and runs every other, its plugin's others too" — [D:4797-4812][D]
- Budgets (`HookBudget`): `ms: 10_000` (per dispatch, from call to return), `catchMs: 1_000`, `lingerMs: 5_000` (how long a hook may keep running after `next.signal` aborted); each bounds the hook's OWN time, the clock stopping while a `next(e)` or any `$` call of the hook is in flight (a `$.clock` wait excepted) — [D:5097-5134][D]; web limits table gives 10 s, 1 s and 1.5 s but not `lingerMs` — [W-ref][W-ref] (Limits)
- Past budget "the hook is absent (its `.catch` asked, else `next(e)` run on its behalf)" — [D:5097-5134][D]; web: "It failed before calling `next`: Claude Code skips it, and the next handler runs in its place. It failed after `next` resolved: that result stands, and nothing runs a second time" — [W-ev][W-ev] ("Handle a hook that fails")
- `session.end`: the whole chain, its `$` waits and core share one short wall-clock bound (1.5 s by default); `next.budget` reads it, at it `next.signal` aborts; only a process a command let go of outlives it — [D:11050-11066][D]; web "All `session.end` hooks together: 1.5 seconds" — [W-ref][W-ref]
- `NextBudget`: `{ ms, remainingMs }`; stands still while a `next`/`$` call is in flight; in a `.catch` handler `ms` is `catchMs`; where nothing meters, `ms` 0 and `remainingMs` Infinity — [D:6629-6660][D]
- `.catch` (`Registration<F>`): one per registration (a second throws; so does one after `register()` returned and one on `engine.create`, which has no budget); `claude plugin validate` lists each gating hook with or without one — [D:9321-9350][D], [D:1178-1215][D]
- `Caught` adds `next.error: HookFailure` and `next.called: boolean` (true when the failed hook had called `next()` or `next.to()` once, settled or in flight); in the handler `next` is replay-safe: when `called`, `next(e)` resolves to what the hook's last call settled to, nothing beneath running again; when not, it runs the hooks beneath once — [D:1188-1215][D]
- `HookFailure`: `{ kind: 'throw'|'timeout'|'re-entry', cause?: 'lent', message?, budget }`; `re-entry` = "the hook was not run, the event being raised beneath a call of its own"; `cause: 'lent'` = a noun beneath it, or its work, raised it — [D:5136-5170][D]
- Handler return: "a return within the grace is the hook's result, `undefined` the hook absent"; a handler that itself throws leaves the hook skipped — [D:1170-1180][D], [R:79][R]
- Canonical guard idiom `on(...).catch(($, e, next) => next.called ? next(e) : { deny: 'why' })`; `{ deny: 'why' }` stands for the event's own refusal; at `tool.check` the handler answers `{ decision: 'deny' }` either way — [R:79][R], [EX][EX]
- Re-entry detail: a hook is never run under its own frame; for a call another hook makes beneath this hook's own `$` call the handler answers in its place with `next.error.kind === 're-entry'`, `next.called` false, `next(e)` runs what is beneath on the event as raised, and a `$` call the handler makes there rejects — [R:79][R]
- Gating events the validator lists: `tool.call`, `tool.check`, `prompt.submit`, `prompt.mention`, `config.set`, `plugin.register`, `command.run` (unless it answers its own registered command) and calls on `$`, "among others" — [R:66][R]
- Logging of skipped hooks: a dim transcript line (`<plugin>: <event> hook skipped: <reason>`) during hot reload of an interactive session, otherwise the debug log; `claude --debug` shows every occurrence — [R:78-80][R], [W-ev][W-ev]
- `deny` returned AFTER `next(e)` was answered: for `tool.call` it undoes nothing the tool ran ([D:3956][D]); for `agent.spawn` ([D:429][D]), `config.set` ([D:2080][D]), `prompt.submit` `drop` ([D:9141][D]), `state.set` ([D:7128][D]), `env.set` ([D:7186][D]), `ui.focus` ([D:13939][D]) and `ui.scroll` ([D:14425][D]) it fails the hook: "its `.catch` is asked (a deny from it fails too), or it is skipped by name and its last `next` stands". Generic statement for ops: "A guard that fails is skipped and the call goes on, unless its `.catch` answers `{ deny }`" — [D:6833-6843][D]
- Registration duplicates: "a repeat throws" — [D:6774][D]; web: error text `on("session.start") is registered twice without a matcher` (once per matcher is allowed) — [W-ev][W-ev]
- Signature excerpt — hook budget and failure — [D:5097-5170][D]:

```ts
type HookBudget = { readonly ms: 10_000; readonly catchMs: 1_000; readonly lingerMs: 5_000 }
type HookFailure = {
  readonly kind: 'throw' | 'timeout' | 're-entry'
  readonly cause?: 'lent'
  readonly message?: string
  readonly budget: number
}
type Registration<F> = { readonly catch: (handler: CatchHandler<F>) => void }
type Caught = { readonly error: HookFailure; readonly called: boolean }
```

- Signature excerpt — `Next` (abridged; generics trimmed) — [D:6543-6616][D]:

```ts
type Next<N extends EventName, E = Args<N>, O = NextResult<N>> = {
  <T extends string>(e: E & ToolNamed<T>): Promise<NextResultFor<N, O, T>> // tool.call narrows
  (e: E): Promise<O>
  readonly to: (e: E, tier: TargetTier) => Promise<O>   // managed hooks only
  readonly signal: AbortSignal
  readonly is: <M extends PatternOver<N>>(pattern: M, e: unknown) => e is Frozen<...>
  readonly event: N
  readonly origin: Origin            // { plugin, tier }
  readonly trace: readonly TraceEntry<N, E, O>[]
  readonly budget: NextBudget        // { ms, remainingMs }
}
type TargetTier = 'append' | 'builtin' | 'core'   // Exclude<Tier, 'prepend' | 'user'>
```

### Inferences
- "Who runs first": managed `PreToolUse` settings hooks, then `prepend` mods (the web also puts the built-in guard `sec-default@builtin` and other organization mods ahead of user mods), then user mods in registration order, then `append`, then `builtin`, then core (permission prompt, `PreToolUse` from other settings files, the tool). The first hook sees the event first and the result last.
- Because the 10 s budget excludes time inside `next` and `$` calls, a hook that `await`s a user dialog through `$.ui.ask` costs nothing, but awaiting its own promise (a `setTimeout`-style wait that is not `$.clock`) counts — the web page says the same.
- A guard without `.catch` is fail-open by construction: a throw before `next` means the tool runs. Every gating hook in a security mod needs `.catch`.

### Gaps
- The d.ts and the web docs do not say where `sec-default@builtin` sits among the five tiers (the web puts it first, ahead of user mods, while `TIERS` lists `builtin` fourth); not resolved from these sources.
- Concurrency of the same event for two simultaneous dispatches (separate chains) is not stated.
- Behavior of a hook that returns an invalid shape for events with no explicit statement (for example `session.start` returning a different `cwd`): the type docs say "a hook's own value does not change the session"; the exact rejection/skip path was not verified at runtime.

## 6. Matcher shapes accepted by `on(event, matcher, hook)`

### Takeaway
A matcher is a partial of the event's `e` at any depth: a scalar matches by `===`, a `RegExp` tests the value as a string, an array is any-of, an object is a partial of an object (recursively). It is checked at compile time against the event's fields; it also narrows `e` inside the hook (to depth 8) and restricts which union variants the hook sees.

### Cited Findings
- `Matcher<I>`: "the shape of the `e` the hook wants, a partial of it at any depth. A leaf is `===` or a RegExp (`{ command: /^p4 / }`); an array is any-of; an object is a partial of an OBJECT, so `{ command: { startsWith } }` is a type error where `e` is typed and free where it is `unknown`" — [D:5800-5808][D]
- `MatcherData` (for fields typed `unknown`): `string | number | boolean | null | RegExp | readonly MatcherData[] | { [key: string]: MatcherData }`; "`{ startsWith: 'p4' }` never matches a string" — [D:5812-5822][D]
- A pattern against an array value holds when some element matches (`MatcherOne` handles array element types) — [D:5836-5848][D]
- `MatcherFor<P>` for globs and negations: "a pattern takes what any event it selects takes" — [D:5825-5832][D]
- `OpenMatcher` for tools with an index signature (MCP tools): keys beyond the declared ones are free, a declared key keeps its type — [D:6816-6824][D]
- Narrowing depth: `NarrowDepth = 8` — [D:6467][D]; "As declared once `D` reaches NarrowDepth, or for a field typed `unknown`" — [D:6516][D]
- `next` in a matched hook accepts the union members the matcher can match as declared, "so a rewrite may change a field the matcher pinned"; a member is dropped when the matcher names a key it lacks or a value no variant can equal — [D:5611-5622][D]
- `next.is(pattern, e)` under a matcher: the narrowing includes the matcher — [D:6574-6583][D]
- `telemetry.log` matcher picks the stream with `to` as a string literal or a list: `on("telemetry.log", { to: "collector" }, hook)` (`collector` = customer's OpenTelemetry collector; `anthropic` = Anthropic's analytics, the stream built-in plugins stand on) — [R:31][R]
- Web examples: `{ tool: 'Bash' }`, `{ tool: ['Edit', 'Write'] }`, `{ tool: /^mcp__github__/ }`, and "the hook runs only when every field matches" — [W-ev][W-ev]
- Doc-comment matcher examples from the events: `{ tool: "Read" }` (tool.check), `{ requestId: "log" }` (ui.scroll), `{ agent: "Plan" }` (agent.offer), `{ path: /\.env$/ }` (prompt.mention), `{ name: "memory" }` (prompt.section), `{ type: "todo_reminder" }` (prompt.attachment), `{ command: "hello" }` (command.run), `{ key: "theme" }` (config.set), `{ to: "collector" }` / `{ kind: "bad" }` (telemetry), `{ skill: "commit" }` (skill.prompt), `{ kind: "commit" }` (attribution.text), `{ origin: "peer" }` (session.receive; note the typed `origin` is an object `{ kind: ... }`, so the typed matcher would be `{ origin: { kind: 'peer' } }`: the doc example looks loosely written), `{ door: "tool-result" }` (session.append), `{ trigger: "precompute" }` (session.compact), `{ surface: "mobile" }` (session.attach), `{ tier: "user" }` (plugin.register) — [D:3976-4480][D]

Table 6: matcher shapes.

| Shape | Example | Matches when |
| :- | :- | :- |
| scalar | `{ tool: 'Bash' }` | `e.tool === 'Bash'` |
| RegExp | `{ tool: /^mcp__github__/ }`, `{ command: /^p4 / }` | the value, as a string, matches |
| array | `{ tool: ['Edit', 'Write'] }` | any element matches (also, against an array-valued field, some element matches) |
| nested object | `{ props: { isWorking: true } }`, `{ origin: { kind: 'plugin' } }` | each given key matches, recursively; unnamed keys ignored |
| unknown-typed field | `{ input: { command: /rm/ } }` on `tool.check` | any `MatcherData` accepted, unchecked by the compiler |
| no matcher | `on('tool.call', hook)` | every instance of the event |
| not valid | `{ command: { startsWith: 'p4' } }` | type error on typed fields; never matches on `unknown` |

### Inferences
- A matcher that names a tool argument (`{ tool: 'Bash', command: /rm -rf/ }`) is legal on `tool.call` because the arguments are fields of `e`; on `tool.check` the arguments are under `input`.
- Glob/negation hooks can take matchers, but only keys that exist on an event they select type-check.

### Gaps
- Behavior of a matcher key absent from the actual runtime `e` (optional field omitted) is not stated; by `===` semantics it presumably does not match, unverified.

## 7. Built-in tool typings: how `e.tool` narrows `e` and `next(e)`

### Takeaway
`ToolCallInput` is a union discriminated by `tool`: built-in tools come from `BuiltinToolInputs` (their input fields are spread beside `tool` and `tool_use_id`) and MCP tools from `McpToolInputs`. After `e.tool === "Bash"` (or a `{ tool: 'Bash' }` matcher) `e.command` is a `string`, a rewrite is checked against Bash's schema, and `next(e)` resolves to `ToolCallResult<'Bash'>` whose `result` is Bash's record. This build declares 79 built-in tools.

### Cited Findings
- `ToolCallEnvelope = BuiltinToolCallInput | McpToolCallInput`; `ToolCallInput = ToolCallEnvelope & AgentLoop & ToolRequestMeta`; "after `if (e.tool === "Bash")`, `e.command` is a string and a rewrite is checked against Bash's schema. `tool`, `tool_use_id` and `agentId` are reserved: a rewrite of any is refused. `requestMeta` is a hook's to set" — [D:12652-12673][D]
- `BuiltinToolCallInput = { [N in BuiltinToolName]: ToolInputOf<N, BuiltinToolInputs[N]> }[BuiltinToolName]`, `ToolInputOf` = `{ tool: Name; tool_use_id: string } & Arguments` — [D:1002][D], [D:12963-13040][D]
- `McpToolCallInput` keys on `McpToolInputs` (declared from the `claude-code-mcp` types when generated); without them it falls back loosely — [D:5974][D], [R:44-47][R]
- Result narrowing: `NextResultFor<N, O, T> = [N] extends ['tool.call'] ? ToolCallResult<T> : O`; "`result` is Bash's record after `e.tool === "Bash"`; an un-narrowed `e` names every tool, and `result` stays `unknown`" — [D:6655-6681][D]
- `ToolResultOf<Name> = string extends Name ? unknown : Name extends keyof BuiltinToolResults ? BuiltinToolResults[Name] | (Name extends 'Agent' ? AgentCallRecord | AgentTeammateRecord : never) : unknown` — [D:13081][D]
- The two tables are `interface BuiltinToolInputs` (from each tool's input schema) and `interface BuiltinToolResults` (from each tool's output schema), merged into `claude-code` — [D:15990-15996][D], [D:16843-16850][D]
- The tables are "what this build registers on this machine: a tool another build has (Glob and Grep, which a native macOS or Linux build does not register) is compared through `String(e.tool)`" — [R:54-56][R]; Glob and Grep are present in this build's tables — [D:16331][D], [D:20697][D]
- After the error branch: `isError: true` results carry `result: unknown` ("the error text, or undefined when nothing was stored; never the tool's typed record"), so narrow on `ran.deny === undefined && ran.isError === true` — [D:12760-12798][D], [EX][EX]
- `$.tool.call(input)` is typed the same way (`ToolCallOverloads`): result typed for the tool the input names literally, loosely otherwise; `tool_use_id`/`agentId` ride along and are dropped — [D:12640-12682][D]
- Web: "`e.tool` is the tool's name and the tool's arguments are fields of `e`, such as `e.command` for Bash"; tool.call "fires when Claude Code is about to run a tool, including calls a subagent makes and calls to MCP tools"; a refused call comes back as `{ deny }`, a failed one has `isError` set — [W-ev][W-ev] ("Guard or change a tool call")
- Detailed fields of the commonly hooked tools (input / result):
  - `Bash`: `command: string`, `timeout?: number`, `description?: string`, `dangerouslyDisableSandbox?: boolean` / `{ stdout, stderr, interrupted, rawOutputPath?, isImage?, backgroundTaskId?, backgroundedByUser?, backgroundedByTurnAbort?, backgroundedToDeliverMessage?, timedOutAfterMs?, backgroundCwdHint?, backgroundEndsWithFinalResponse?, dangerouslyDisableSandbox?, returnCodeInterpretation?, noOutputExpected?, structuredContent?, persistedOutputPath?, persistedOutputSize?, staleReadFileStateHint?, ghRateLimitHint?, gitOperation?: { commit?, push?, branch?, pr? }, bashEditDiff? }` — [D:16192][D], [D:20394-20476][D]
  - `Read`: `file_path`, `offset?`, `limit?`, `pages?`, `allow_large?` / union by `type`: `text` (`file: { filePath, content, numLines, startLine, totalLines, truncatedByTokenCap? }`), `image`, `notebook`, `pdf`, `parts`, `file_unchanged` — [D:16567][D], [D:21002-21094][D]
  - `Edit`: `file_path`, `old_string`, `new_string`, `replace_all?` / `{ filePath, oldString, newString, originalFile, structuredPatch[], userModified, replaceAll, gitDiff?, staged? }` — [D:16278][D], [D:20562][D]
  - `Write`: `file_path`, `content` / `{ type: 'create'|'update', filePath, content, structuredPatch[], originalFile, gitDiff?, userModified?, staged? }` — [D:16836][D], [D:21504][D]
  - `Glob`: `pattern`, `path?` / `{ durationMs, numFiles, filenames, truncated, totalMatches?, countIsComplete? }`; `Grep`: `pattern`, `path?`, `glob?`, `output_mode?: 'content'|'files_with_matches'|'count'`, `-B?`, `-A?`, `-C?`, `context?`, `-n?`, `-i?`, `-o?`, `type?`, `head_limit?`, `offset?`, `multiline?` / `{ mode?, numFiles, filenames, content?, numLines?, numMatches?, totalFiles?, totalLines?, appliedLimit?, appliedOffset? }` — [D:16331-16369][D], [D:20697-20723][D]
  - `WebFetch`: `url`, `prompt`, `offset?` / `{ bytes, code, codeText, result, durationMs, url, artifactRead? }`; `WebSearch`: `query`, `allowed_domains?`, `blocked_domains?`, `mode: 'standard'|'extended'` / `{ query, results, durationSeconds, searchCount? }` — [D:16802-16810][D], [D:21442-21461][D]
  - `Agent`: `description`, `prompt`, `subagent_type?`, `model?: 'sonnet'|'opus'|'haiku'|'fable'`, `effort?: 'low'|'medium'|'high'|'xhigh'|'max'`, `name?`, `team_name?`, `mode?: 'acceptEdits'|'auto'|'bypassPermissions'|'default'|'dontAsk'|'plan'`, `isolation?: 'worktree'|'remote'` / record with `agentId`, `content`, `status`, `totalToolUseCount`, `totalDurationMs`, `totalTokens`, `usage`, ... (plus `AgentCallRecord | AgentTeammateRecord`) — [D:15996][D], [D:16850][D], [D:13081][D]
  - `TodoWrite`: `todos: { content, status: 'pending'|'in_progress'|'completed', activeForm }[]` / `{ oldTodos, newTodos }`; `NotebookEdit`: `notebook_path`, `cell_id?`, `new_source`, `cell_type?`, `edit_mode?` / `{ new_source, old_source?, cell_id?, cell_type, language, edit_mode, error?, notebook_path, original_file, updated_file }` — [D:16784][D], [D:16440][D], [D:20844][D]
  - `ToolSearch`: `query`, `max_results` / `{ matches, query, total_deferred_tools, ... }`; `Skill`: `skill`, `args?`; `Monitor`: `description`, `timeout_ms`, `command?`, `ws?` — [D:16792][D], [D:16710][D], [D:16427][D]

Table 7: all 79 tools in `BuiltinToolInputs` / `BuiltinToolResults` of 2.1.296 (field list truncated where long; the declaration lines in the Source column give the full types; inputs-line / results-line).

| Tool (`e.tool`) | Input fields on `e` (`?` optional) | Result fields on `next(e).result` (top level) | Source |
| :- | :- | :- | :- |
| `Agent` | description, prompt, subagent_type?, model?, effort?, name?, team_name?, mode?, isolation? | agentId, harnessNoteCount?, harnessTailCount?, harnessSectionHash?, agentType?, handback?, handbackReport?, content, resolvedModel?, modelsUsed?, ... | D:15996 / D:16850 |
| `AppifactRepl` | skill?, artifact?, code | output, stderr, exitCode, signal, note?, seen? | D:16016 / D:16950 |
| `Artifact` | action?, file_path?, asset?, file_paths?, from_url?, asset_ids?, favicon?, icon?, files?, root?, pin?, limit?, scope?, type_query?, type?, intent?, design_systems?, ... | created_from_type, already_created?, url, version, path?, title?, type, own_files, type_files, files_written?, files_removed?, auto_open?, warnings?, ... | D:16024 / D:16972 |
| `ArtifactCheck` | action | created_from_type, already_created?, url, version, path?, title?, type, own_files, type_files, files_written?, files_removed?, auto_open?, warnings?, ... | D:16095 / D:17816 |
| `ArtifactComments` | action, url?, thread_id?, text?, cursor?, acknowledge_duplicate?, on? | created_from_type, already_created?, url, version, path?, title?, type, own_files, type_files, files_written?, files_removed?, auto_open?, warnings?, ... | D:16098 / D:18660 |
| `ArtifactData` | action, url?, writes?, collection?, ids?, doc_id?, query?, field?, old_str?, new_str?, replace_all?, if_version?, data?, file_path?, out_dir?, as_level? | created_from_type, already_created?, url, version, path?, title?, type, own_files, type_files, files_written?, files_removed?, auto_open?, warnings?, ... | D:16114 / D:19504 |
| `AskUserQuestion` | questions, answers?, annotations?, metadata? | questions, answers, response?, annotations?, afkTimeoutMs?, followUp? | D:16163 / D:20348 |
| `Bash` | command, timeout?, description?, dangerouslyDisableSandbox? | stdout, stderr, rawOutputPath?, interrupted, isImage?, backgroundTaskId?, backgroundedByUser?, backgroundedByTurnAbort?, ... | D:16192 / D:20394 |
| `ClaudeDesign` | operation, arguments | operation, content, isError? | D:16202 / D:20476 |
| `CronCreate` | cron, prompt, recurring?, durable? | id, humanSchedule, recurring, durable? | D:16208 / D:20481 |
| `CronDelete` | id | id | D:16218 / D:20487 |
| `CronList` | (none) | jobs | D:16222 / D:20490 |
| `DesignSync` | method, projectId?, path?, writes?, deletes?, planId?, files?, paths?, name?, assets?, localDir?, counts? | method, notice?, projects, / or:, method, notice?, projectId, name, type?, ownerDisplayName?, isOwned?, canEdit?, / or:, method, notice?, paths, ... | D:16223 / D:20500 |
| `Edit` | file_path, old_string, new_string, replace_all? | filePath, oldString, newString, originalFile, structuredPatch, userModified, replaceAll, gitDiff?, staged? | D:16278 / D:20562 |
| `enable__mcp__claude-in-chrome` | task? | message | D:16288 / D:20596 |
| `enable__mcp__remote-devices__Claude_Browser` | task? | message | D:16292 / D:20599 |
| `enable__mcp__remote-devices__computer` | task? | message | D:16296 / D:20602 |
| `EndConversation` | (none) | ended, message | D:16300 / D:20605 |
| `EnterPlanMode` | (none) | message | D:16301 / D:20609 |
| `EnterWorktree` | name?, path? | worktreePath, worktreeBranch?, message | D:16302 / D:20613 |
| `ExitPlanMode` | allowedPrompts? | plan, isAgent, filePath?, hasTaskTool?, planWasEdited?, awaitingLeaderApproval?, requestId? | D:16308 / D:20618 |
| `ExitWorktree` | action, discard_changes? | action, originalCwd, worktreePath, worktreeBranch?, tmuxSessionName?, discardedFiles?, discardedCommits?, restoredCwd?, originalCwdMissing?, message | D:16317 / D:20633 |
| `FetchInboxMessage` | file_id | ok, file_id?, message_id?, enveloped_text?, body?, sender_display?, sender_kind?, source?, slack_permalink?, received_at?, attachments_prefix?, ... | D:16323 / D:20647 |
| `GetTask` | taskId | taskId, statusMessage, createdAt, lastUpdatedAt, status, / or:, taskId, statusMessage, createdAt, lastUpdatedAt, status, result, / or:, taskId, ... | D:16327 / D:20661 |
| `Glob` | pattern, path? | durationMs, numFiles, filenames, truncated, totalMatches?, countIsComplete? | D:16331 / D:20697 |
| `Grep` | pattern, path?, glob?, output_mode?, -B?, -A?, -C?, context?, -n?, -i?, -o?, type?, head_limit?, offset?, multiline? | mode?, numFiles, filenames, content?, numLines?, numMatches?, totalFiles?, totalLines?, appliedLimit?, appliedOffset? | D:16337 / D:20711 |
| `ListAgents` | channel?, q? | listing, sections?, notes? | D:16369 / D:20723 |
| `ListConnectors` | keywords? | connectors, opt_in_required?, message? | D:16375 / D:20742 |
| `ListMcpResourcesTool` | server? | uri, name, mimeType?, description?, server | D:16379 / D:20749 |
| `ListPlugins` | keywords? | results | D:16383 / D:20761 |
| `ListSkills` | keywords? | results | D:16387 / D:20772 |
| `LSP` | operation, filePath, line, character, query? | operation, result, filePath, resultCount?, fileCount? | D:16391 / D:20783 |
| `memory_list` | store?, path_prefix?, cursor? | outcome, store_kind?, entries?, remaining?, stores?, reason?, message? | D:16403 / D:20795 |
| `memory_read` | store, path | outcome, path, store_kind?, content?, updatedAt?, version?, reason?, message? | D:16411 / D:20813 |
| `memory_write` | store, path, content, if_version | outcome, path, store_kind?, version?, bytes?, content?, op?, currentVersion?, currentContent?, reason?, message? | D:16417 / D:20823 |
| `Monitor` | description, timeout_ms, command?, ws? | taskId, timeoutMs, persistent? | D:16427 / D:20836 |
| `NotebookEdit` | notebook_path, cell_id?, new_source, cell_type?, edit_mode? | new_source, old_source?, cell_id?, cell_type, language, edit_mode, error?, notebook_path, original_file, updated_file | D:16440 / D:20844 |
| `OfferChromeSetup` | reason? | outcome | D:16452 / D:20866 |
| `Poll` | (none) | content, eventCount, remainingWakeCount, media?, provenance?, declared? | D:16456 / D:20869 |
| `Projects` | method, path?, content?, local_path?, present_to_user?, query?, n? | method, notice?, name, description, instructions, docs, files?, sync_sources?, knowledge, / or:, method, notice?, path, file_kind?, content?, ... | D:16457 / D:20903 |
| `propose_skills` | proposals | proposalCount | D:16472 / D:20979 |
| `ProposeGoal` | condition, ask_user? | condition, askUser | D:16487 / D:20983 |
| `PublishPlugin` | path, destination?, description?, replace?, shown?, question? | state, refusal?, lines | D:16493 / D:20989 |
| `PushNotification` | message, status | message, pushSent?, localSent?, disabledReason?, sentAt? | D:16562 / D:20994 |
| `Read` | file_path, offset?, limit?, pages?, allow_large? | type, file, artifactRead?, / or:, type, file, / or:, type, file, / or:, type, file, / or:, type, file, firstPage?, pages?, / or:, type, file, source? | D:16567 / D:21002 |
| `ReadMcpResourceDirTool` | server, uri | resources, error? | D:16579 / D:21094 |
| `ReadMcpResourceTool` | server, uri | contents, error? | D:16585 / D:21107 |
| `ReadNotifications` | (none) | notifications, remaining, read_at? | D:16591 / D:21121 |
| `RefreshMcpTools` | server? | server, status, toolCount?, added?, removed?, error? | D:16592 / D:21139 |
| `RemoteTrigger` | action, trigger_id?, session_id?, cursor?, body? | status, json, summary? | D:16596 / D:21153 |
| `ReportFindings` | level?, findings | count, level?, findings | D:16607 / D:21158 |
| `request_computer` | task? | message | D:16630 / D:21183 |
| `ScheduleWakeup` | delaySeconds?, reason?, prompt?, stop?, noop? | scheduledFor, clampedDelaySeconds, wasClamped, stopped?, cancelledWakeups? | D:16633 / D:21186 |
| `SearchMcpRegistry` | keywords | results, opt_in_required?, message? | D:16645 / D:21198 |
| `SearchPlugins` | keywords | results | D:16649 / D:21205 |
| `SearchSkills` | keywords | results | D:16653 / D:21216 |
| `SendFeedback` | type, title, details, area?, failure_mode?, task_category? | success, message | D:16657 / D:21227 |
| `SendFile` | to, files, message? | success, message, msg_id?, files | D:16671 / D:21231 |
| `SendMessage` | to, summary?, message, notify_when_idle? | `unknown` | D:16679 / D:21244 |
| `SendUserFile` | files, caption?, status, display? | caption?, display?, attachments, rendered_locally? | D:16689 / D:21245 |
| `SendUserMessage` | message | message, attachments?, sentAt?, rendered_locally? | D:16699 / D:21270 |
| `ShareOnboardingGuide` | mode, short_code? | status, share_url?, short_code?, message | D:16703 / D:21295 |
| `ShowOnboardingRolePicker` | (none) | role?, dismissed? | D:16709 / D:21301 |
| `Skill` | skill, args? | success, commandName, allowedTools?, model?, status?, readOnly?, / or:, success, commandName, status, agentId, result, background? | D:16710 / D:21305 |
| `SuggestConnectors` | uuids | connectors, opt_in_required?, message? | D:16716 / D:21332 |
| `SuggestPluginInstall` | contextLabel, plugins, trigger? | contextLabel, plugins, note, trigger? | D:16720 / D:21339 |
| `SuggestSkills` | keywords, contextLabel?, trigger? | results, trigger? | D:16736 / D:21349 |
| `TaskCreate` | subject, description, activeForm?, metadata? | task | D:16743 / D:21361 |
| `TaskGet` | taskId | task | D:16753 / D:21367 |
| `TaskList` | (none) | tasks | D:16757 / D:21377 |
| `TaskStop` | task_id?, shell_id? | message, task_id, task_type, command? | D:16758 / D:21386 |
| `TaskUpdate` | taskId, subject?, description?, activeForm?, status?, addBlocks?, addBlockedBy?, owner?, metadata? | success, taskId, updatedFields, error?, statusChange? | D:16764 / D:21396 |
| `TodoWrite` | todos | oldTodos, newTodos | D:16784 / D:21406 |
| `ToolSearch` | query, max_results | matches, query, total_deferred_tools, pending_mcp_servers?, failed_mcp_servers? | D:16792 / D:21420 |
| `WaitForMcpServers` | servers? | ready, connected, cached?, failed, stillPending, needsAuth, disabled, unconfigured?, unknown | D:16798 / D:21431 |
| `WebFetch` | url, prompt, offset? | bytes, code, codeText, result, durationMs, url, artifactRead? | D:16802 / D:21442 |
| `WebSearch` | query, allowed_domains?, blocked_domains?, mode | query, results, durationSeconds, searchCount? | D:16810 / D:21461 |
| `Workflow` | script?, name?, description?, title?, args?, scriptPath?, resumeFromRunId? | status, taskId, taskType?, workflowName?, runId?, summary?, transcriptDir?, scriptPath?, sessionUrl?, warning?, error? | D:16820 / D:21483 |
| `Write` | file_path, content | type, filePath, content, structuredPatch, originalFile, gitDiff?, userModified?, staged? | D:16836 / D:21504 |

### Inferences
- The table mirrors this session's registered tools (it contains tools such as `Artifact`, `ArtifactData`, `ToolSearch`, `ScheduleWakeup`, `SendUserFile`, `enable__mcp__...`), so a mod's `e.tool` autocompletion depends on the build and on what is registered on the machine; a mod shared across machines should compare uncertain names through `String(e.tool)` (as the reference says for Glob/Grep) and not rely on a tool existing.
- Since MCP tools are loose unless the `claude-code-mcp` types were generated, `{ tool: /^mcp__server__/ }` hooks see `e` with index-signature typing (`OpenMatcher`) and `next(e).result` as `unknown`.
- `tool.call` result narrowing only works on `tool.call`; `$.tool.call` has the same overloads, but glob hooks (`tool.*`) only narrow through `next.is('tool.call', e)`.

### Gaps
- `McpToolInputs` content depends on the user's connected servers; I did not read any generated `claude-code-mcp/index.d.ts`.
- Result shapes of the long-tail tools (`Artifact*`, `DesignSync`, `Projects`, `GetTask`, `Workflow`, `Poll`) are unions or very large; only top-level fields are listed in table 7.

## 8. Streaming events: `turn.step` and `process.spawn`

### Takeaway
Exactly two events stream: `turn.step` (one model request of a turn; chunks are pieces of the response) and `process.spawn` (a child's stdout/stderr pieces). A hook on either must be an `async function* ($, e, next)`; `next(e)` returns a `HookStream` (an `AsyncGenerator<Chunk, Result>` with `.result`), `yield* next(e)` forwards and evaluates to the result, `for await` rewrites chunks, yielding without `next` answers alone.

### Cited Findings
- `StreamingEventName = 'turn.step' | 'process.spawn'`; reasons: for `turn.step`, "a hook that saw it whole could not change what had already been shown"; for `process.spawn`, the child's output arrives in pieces as long as it runs — [D:12168-12179][D]
- Hook shape: `StreamHook<N> = ($, e: Frozen<Args<N>>, next: StreamNext<N>) => StreamHookBody<Chunk<N>, EventResult<N>>`; "`return yield* next(e)` passes; `for await (const c of next(e)) yield f(c)` transforms; yielding without `next` answers alone. A chunk yielded stays: a hook that fails mid-stream is left, the rest from beneath it" — [D:12143-12156][D]
- `StreamHookBody<C, R> = AsyncGenerator<C, R | void> & { readonly result?: never }`; "Returning nothing lets its last `next(e)`'s result stand. A plain function is a type error here even when it returns `next(e)`" — [D:12156-12165][D]
- `StreamNext`: `Pick<Next, 'signal'|'is'|'event'|'origin'|'budget'> & { (e): HookStream<Chunk<N>, O>; to(e, tier): HookStream; trace }`; "Each call opens a fresh stream (for `turn.step` a model request, for `process.spawn` a child), so a hook that calls it twice makes two. Not calling it yields the hook's own chunks and result; nothing beneath runs"; a streaming link's trace entry counts `chunks` — [D:12181-12210][D]
- `HookStream<C, R> = AsyncGenerator<C, R> & { readonly result: Promise<R> }`; `result` "settles with what beneath returned once the stream has been read to its end; rejects if the stream is closed before that" — [D:5195-5209][D]
- Budget: a streaming hook's `ms` "counts only while its own code runs, never at a `yield` or while it reads beneath: on `turn.step` the sum over the response; on `process.spawn` per piece, anew at each pull" — [D:5097-5134][D]
- Chunk types: `ChunkOf = { 'turn.step': TurnStepChunk, 'process.spawn': ProcessSpawnChunk }` — [D:1210-1220][D]
- `TurnStepChunk` = `{kind:'text', index, text}` | `{kind:'thinking', index, text}` | `{kind:'tool', index, id, name}` | `{kind:'input', index, json}` | `{kind:'stop', stopReason, usage}` (each with `ref?: number`) | `{kind:'engine', ref: number}`; `ref` is the engine's handle: a chunk passed on or rewritten by spreading keeps it, "a chunk built afresh has none and is taken at its word" — [D:13411-13640][D], [D:1222-1233][D]
- `TurnStepInput` pins `turnId`, `index`, `messageCount`, `agentId`; `model`/`effort` rewritable; "An answer without `next` sends no request" — [D:13436-13470][D], [D:4462-4470][D]
- `TurnStepResult` = `{ turnId, index, answer, toolUses: {name,input}[], serverToolUses?, stopReason, usage: TurnUsage|null }`; "From the bottom, the response the engine streamed; a hook's own value changes what the hooks above it read, never what the engine streamed" — [D:13490-13539][D]
- `TurnStopReason` = `'end_turn'|'max_tokens'|'stop_sequence'|'tool_use'|'pause_turn'|'compaction'|'refusal'|'model_context_window_exceeded'|null` — [D:13656][D]
- `process.spawn` input `{ argv, cwd?, env?, input? }`, chunk `{ stream: 'stdout'|'stderr', text }`, result `{ code: number|null, signal: string|null }`; "for the caller `$.process.spawn({ argv })` is the stream and the loop's end is the child's" — [D:8073-8131][D], [R:28-31][R]
- Web: "Hooks on `turn.step` and `process.spawn` are async generators, and every other hook is an async function"; example `on('turn.step', async function* ($, e, next) { const result = yield* next(e); ... return result })` reading `result.usage` — [W-ref][W-ref] (Events), [W-ev][W-ev] ("Follow a turn")
- Signature excerpt — [D:12143-12165][D]:

```ts
type StreamingEventName = 'turn.step' | 'process.spawn'
type StreamHook<N extends StreamingEventName> =
  ($: EngineInterface, e: Frozen<Args<N>>, next: StreamNext<N>) =>
    StreamHookBody<Chunk<N>, EventResult<N>>
type HookStream<C, R> = AsyncGenerator<C, R> & { readonly result: Promise<R> }
// on('turn.step', async function* ($, e, next) { return yield* next(e) })        // pass
// on('turn.step', async function* ($, e, next) {
//   for await (const c of next(e)) yield f(c)                                   // transform
// })
```

### Inferences
- A transforming hook that wants the final result must read `await stream.result` after the `for await` (the doc says so for `HookStream`); a hook that yields nothing and returns a `TurnStepResult` answers without sending a request.
- Since each `next(e)` opens a fresh stream, a retry pattern (call `next` again after an error) costs another model request or child process.

### Gaps
- The exact failure result when a streaming hook returns a wrong-shaped result mid-stream was not verified; the doc says only that the hook "is left where it stood".
- How `for await` rewrites interact with `ref` for `kind:'engine'` chunks in detail (only the quoted sentence is available).

## 9. Reload semantics: `session.start`, module variables, timers, state

### Takeaway
Saving a file in a watched mod folder reloads the hooks module: `register` runs again in a fresh environment, so module-level variables and old `$.clock` timers are lost; `$.state` (host-held) and `$.store` (persisted JSON) survive; `session.start` re-fires for the reloaded plugin (its hooks alone), not after `/clear`.

### Cited Findings
- "saving a file reloads the hooks module, so `register` runs again in a fresh environment and the previous environment's timers are dropped" — [R:72-73][R]
- Which folders are watched: an interactive session watches `--plugin-dir`/`CLAUDE_CODE_PLUGIN_DIRS` folders, the session's mods folder and auto-loaded skills-folder plugins; a headless `claude -p` always loads fresh; a long-lived headless session (SDK, desktop) watches with `CLAUDE_CODE_PLUGIN_DIR_WATCH=1` — [R:72-73][R], [W-ref][W-ref] (Settings and environment variables)
- Timing of reload: saves during the session's own turn reload once when the turn ends, or sooner when a tool or command the plugin registered is about to run; other saves reload once the folder is quiet (a lone save within a quarter second, a run of saves seconds apart once it stops) — [R:73][R]
- Installed plugins: `/reload-plugins` re-reads; a plugin from a folder marketplace with a relative-path source is read from that folder; others only via `claude plugin update` + `/reload-plugins` — [R:76][R], [W-ref][W-ref] (Commands)
- Option changes reload the module: "The options are fixed for this activation: a change to them reloads the plugin and `register` runs again with the new object. Hooks close over it" — [D:9298-9310][D], [R:74][R]
- `session.start`: "once per process for each loaded plugin, before the first prompt, then once per fresh load of one (never `/clear`)"; a later one "runs its hooks alone: an enable, a worker respawn, or a reload (changed modules only; all if one hooks `engine.create`/`plugin.register`)" — [D:4331-4341][D]; `SessionStartInput` = `{ cwd, surface, isInteractive }` — [D:11679-11694][D]
- `/clear`: `session.end` with `reason: 'clear'` and no `session.start` after it; the process goes on under a new session id — [R:27][R], [D:11050-11066][D]. Web: `session.start` is "Not after `/clear`, `/resume`, or `/branch`", and `session.end` also fires for `/clear`, `/resume`, `/branch` (`/branch` reports `resume`) — [W-ref][W-ref] (Session)
- `plugin.register` fires "once per hooks module about to join the chain, at load ... and at reload"; `engine.create` "once per load or reload of this plugin and before any other hook of it" — [D:4436-4448][D], [D:4473-4480][D]
- Timers: "A timer's callback is the plugin's own function, kept in its environment and run there when the wait resolves; a hot reload of the plugin cancels its pending waits with the old environment" — [D:3425-3432][D]
- `$.state`: "Named values held by the host for the session, each with a version: plain data that survives a hot reload of the plugin's code"; a `derive` cache "is the plugin's own, lost with a reload of its code, and rebuilt by the next read"; an atom's `shape` tag lets new code decline old data (a reload whose code names another tag reads the value as absent) — [D:3380-3392][D], [D:3726-3736][D], [D:714-724][D], [D:11830-11836][D]
- `$.store`: "This plugin's own key-value store, kept between sessions and hot reloads; values are JSON data" (4 MiB total on the web page's limits table) — [D:3351-3356][D], [W-ref][W-ref] (Limits)
- Panes persist across a reload: `$.ui.panes()` is "The engine's record, not the module's: a module reloaded while its pane stayed up finds it here" — [D:2520-2527][D]
- In-flight work: a hook still running after its `next.signal` aborted may linger `lingerMs` (5 s) — [D:5097-5134][D]; `ui.fault` observes a `Client` surface module that failed to load — [D:4040-4056][D]
- Hot reload failure reporting: a skipped hook or module that did not load is reported in a dim transcript line while the session hot-reloads the folder; elsewhere to the debug log — [R:79-80][R]

### Inferences
- Treat every module-level `let`/`const` cache, `Map`, counter, and timer handle as ephemeral; anything that must survive a save belongs in `$.state` (live, versioned, redraw-subscribing) or `$.store` (persisted). On reload, rebuild timers inside `register`/`session.start` (which re-fires for the reloaded plugin) and rediscover panes with `await $.ui.panes()`.
- Because `session.start` re-fires on reload "alone" (only that plugin's hooks), a `session.start` hook should be idempotent: it may run again in the same process and conversation.
- Pending hook dispatches that were already running in the old environment at reload are not described in the sources.

### Gaps
- No runtime test of reload; whether a long-running module variable is literally discarded (versus the old environment being kept alive for in-flight hooks) is inferred from "fresh environment".
- Whether `/resume` or `/branch` within one process re-fires `session.start` is stated only on the web page (no); the d.ts says only "never `/clear`".
- Exact interaction of `session.start` re-fire with `userConfig` option reloads: "an enable, a worker respawn, or a reload" are listed; option changes reload the module, so presumably the same path, but not stated.

## 10. Where the 2.1.296 build differs from the web docs (stamped "as of v2.1.287")

### Takeaway
The web reference and events pages agree with the local declarations on structure (middleware semantics, tiers' principle, budgets, streaming events, `.catch`), but the web pages are older (v2.1.287) and omit several events, a failure kind, a budget constant and some `$` methods that the 2.1.296 .d.ts declares. The local .d.ts is the authority.

### Cited Findings
- Version stamp: web "as of v2.1.287" — [W-ref][W-ref]; local build 2.1.296 (skill directory `2.1.296`) — [D][D]
- Events declared locally and absent from the web event tables: `ui.fault` (observe a failed `Client`), `prompt.autocomplete`, `prompt.mention` — [D:4047][D], [D:4158][D], [D:4217][D] vs [W-ref][W-ref] (Events: Prompts / Interface tables list `prompt.fill`, `prompt.suggest`, `prompt.edit`, `prompt.compose`, `prompt.section`, `prompt.context`, `prompt.attachment`, `skill.prompt`, `attribution.text` and, for the interface, `ui.render`, `ui.resolve`, `ui.press`, `ui.input`, `ui.select`, `ui.focus`, `ui.scroll`, `ui.close`, `ui.message`)
- `HookFailure.kind` has three values locally (`'throw'|'timeout'|'re-entry'`, plus `cause: 'lent'`); the web says `next.error.kind` is `throw` or `timeout` — [D:5136-5170][D], [R:79][R] vs [W-ref][W-ref] (The hook function)
- `HookBudget.lingerMs = 5_000` is declared locally; the web limits table lists 10 s hook, 1 s `.catch`, 1.5 s `session.end` and does not mention a linger window — [D:5097-5134][D] vs [W-ref][W-ref] (Limits)
- `ui.close` is listed under "Interface" events on the web, but in the .d.ts it is an op event (`OpEventOf['ui.close']`, result `{ value: void } | { deny }`) with `origin.kind: 'plugin'|'person'|'unload'` — [D:7024][D], [D:7361-7386][D] vs [W-ref][W-ref] (Interface)
- Op events present locally but not in the web `$` method tables: `ui.selection`, `ui.notify`, `session.surface` — [D:7032][D], [D:7046][D], [D:6925][D] vs [W-ref][W-ref] (Mods API methods)
- `ui.ask` is a `$.ui` method on the web and locally, but not an event of its own (it raises `tool.call` for `AskUserQuestion`) — [D:2420-2436][D], [W-ref][W-ref]
- `session.start` firing: local d.ts says "never `/clear`" (and lists enable, worker respawn, reload as later fires); the web says "Not after `/clear`, `/resume`, or `/branch`" — [D:4331-4341][D] vs [W-ref][W-ref] (Session)
- Tiers: local `TIERS` is five tiers (prepend, user, append, builtin, core) — [D:12595-12620][D]; the web groups the order into four: (1) built-in guard `sec-default@builtin`, `prependPlugins` and other organization mods not in `appendPlugins`, (2) user mods, (3) `appendPlugins`, (4) other built-in mods — [W-ev][W-ev] ("The order mods run in"); the web also says a mod runs before the mods it lists under `dependencies`, which the d.ts does not state
- `tool.describe`: the web says "Once for each tool, when its description is first sent"; the d.ts adds that it fires twice for an MCP tool behind ToolSearch and that `isDeferred` moves a tool behind ToolSearch or into the prompt's list — [W-ref][W-ref] (Tools) vs [D:4220-4240][D]
- `session.measure`: web "After each turn, and when a plan limit's percent used changes"; d.ts "after each main-thread turn, and when a rate-limit window moves a whole point" — [W-ref][W-ref] vs [D:4412-4422][D]
- The web `next.to` rule ("Only a mod in `prependPlugins` or `appendPlugins`") equals the d.ts "A managed hook's" — consistent — [W-ref][W-ref], [D:6551-6562][D]
- Web and local agree on: 10 s hook budget, 1 s `.catch`, 1.5 s `session.end`, `*` excluding telemetry, `tool.call` `{ deny }`/`{ result }`, managed `PreToolUse` before mods, other `PreToolUse` beneath the last mod, frozen `e`, the idiom for failing closed with `.catch` — [W-ref][W-ref], [W-ev][W-ev], [D:5097-5134][D]

### Inferences
- A mod written from the web docs alone would miss `prompt.autocomplete`, `prompt.mention` (a gating event!), `ui.fault`, and the `re-entry` failure kind; a `prompt.mention` guard without a `.catch` is fail-open.

### Gaps
- Other web pages (`interface.md`, `test.md`, `admin.md`, `troubleshoot.md`) were not fetched for this note beyond the three cited pages; differences in those areas are not covered here.
- The web page may have been updated after v2.1.287 without the stamp changing; I only compared the version of the page served on 2026-10-10.
