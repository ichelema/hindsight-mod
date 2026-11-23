# The `$` engine interface of Claude Code mods (TypeScript hooks modules), build 2.1.296, all namespaces except the drawing system

*Scope: every namespace, method, option and error case on `$` as declared for Claude Code 2.1.296 (local build; today is 2026-10-10), excluding `ui.render` and the element tables (`Box`, `Text`, `Button`, `Raster`, ...), which another researcher covers. Of `$.ui` only the non-render methods are catalogued; `resolve` and `blit` are only listed. Identifiers are exact.*

*Source legend (every bracketed `d.ts` / `reference.md` / `examples/...` / `Web ...` item is a link citation; local files are `file://` links whose targets are defined at the very end of this file, web items are inline https links; the L-range is the line range inside the file): `d.ts` = `/tmp/claude-0/bundled-skills/2.1.296/d257a2c36078599ff721618fb350d59a/plugin-authoring/types/claude-code.d.ts` (21,537 lines, first line "Written by Claude Code 2.1.296"); `reference.md` = `/tmp/claude-0/bundled-skills/2.1.296/d257a2c36078599ff721618fb350d59a/plugin-authoring/reference.md` (215 lines, "Function hooks: the long form"); `examples/<file>` = `/tmp/claude-0/bundled-skills/2.1.296/d257a2c36078599ff721618fb350d59a/plugin-authoring/examples/<file>`; `Web ...` = pages under https://code.claude.com/docs/en/ (mods docs, written "as of v2.1.287"; the manifest page is `plugins-reference.md`). Line numbers: the start lines of every noun in `CoreEngineInterface` and of the named types (`Register` L9309, `ToolSpec` L13125, `ModelCompleteRequest` L6178, `AgentSpec` L446, `PluginOptions` L7666, `PluginState` L7794, ...) were re-checked against the file; end lines come from doc-comment extents and can be off by a few lines. Anything that is my own reading rather than a stated fact sits under "Inferences"; anything not found goes under "Gaps". No example in this file was executed (the Claude Code mods runtime is not available here); usage snippets are adapted from the doc comments, the bundled examples and the Web pages and say so.*

## 1. What `$` is, how a mod receives it (`register(on, options)`, hook shape, budgets, recursion rule) and the full list of nouns

### Takeaway
A hooks module exports `register(on, options)`; every hook it registers is `($, e, next)` where `$` is a frozen engine object made of 21 core nouns (`plugin`, `ui`, `model`, `audio`, `mcp`, `session`, `turn`, `prompt`, `tool`, `command`, `config`, `telemetry`, `agent`, `fs`, `store`, `state`, `clock`, `http`, `process`, `settings`, `env`) plus any noun other plugins add in `engine.create`. Every method on `$` is itself an event (`fs.read`, `model.complete`, ...) that earlier plugins in the chain can observe, rewrite, answer or refuse, and the module runs in a bare JS environment (no DOM, no Node, no timers, no eval) in which `$` is the only door to the outside.

### Cited Findings
#### 1.1 Entry point, module layout and execution environment
- Entry point type: `export type Register = (on: On, options: PluginOptions) => unknown;`. Its return value is dropped, a returned promise is awaited, so `on => on(...)` is a valid module. `options` is "fixed for this activation": a change to the options reloads the plugin and `register` runs again with the new object; hooks close over it. [d.ts L9296-9309][dts]
- Typing it in TS: `export const register: Register = (on, options) => { ... }`; in JS via `/** @type {import('claude-code').Register} */`. [d.ts L60-66][dts]
- File layout: `.claude-plugin/plugin.json`; `hooks/hooks.json` with `"modules": ["./register.js"]` (an array holding exactly one path, relative to hooks.json); the hooks module exporting `register`. Mods add no required manifest fields. [Web mods reference](https://code.claude.com/docs/en/plugins/mods/reference.md) (Files table) and [reference.md L11-14][refmd]
- The module and every file it imports from the plugin must be named `.ts`, `.tsx`, `.jsx`, `.js`, `.mjs`, `.cjs`, `.mts` or `.cts` and is an ES module whatever its suffix; no `require`; a file of the plugin is imported with an `import` declaration; a module holding `import()` does not load. [d.ts L1-30][dts] and [reference.md L14][refmd]
- Environment: "no DOM and no Node: everything outside it is reached through `$`". Globals are `h`/`Fragment` (JSX classic runtime), the JSX namespace and web APIs (`URL`, `TextEncoder`, `AbortController`, `crypto.subtle`, ...). No code generation: `eval` and `new Function` over a string throw, there is no `WebAssembly`; there are no timers (a hooks module waits on `$.clock`). [d.ts L14746-14754][dts] and [d.ts L1-30][dts]
- Typing the engine: the engine lays `.claude-plugin/types/claude-code/index.d.ts` (the API), `claude-code-tools/index.d.ts` (built-in tools), `claude-code-mcp/index.d.ts` (MCP tools connected at last reload), one `index.d.ts` per plugin listed in `plugin.json` `dependencies`, and a `tsconfig.json` beside a mod loaded from a folder it is being written in (mods folder, `--plugin-dir`, `CLAUDE_CODE_PLUGIN_DIRS`). [reference.md L33-66][refmd] and [Web mods create](https://code.claude.com/docs/en/plugins/mods/create.md) ("Get type definitions for your version")
- tsconfig header recommended by the declaration file: `target es2023`, `lib ["es2023"]`, `types []`, `moduleResolution bundler`, `strict`, `noUncheckedIndexedAccess`, `jsx react`, `jsxFactory h`, `jsxFragmentFactory Fragment`, `include [".claude-plugin/types","hooks","types","tests"]`. [d.ts L68-92][dts]

#### 1.2 The hook function and `on`
```ts
// d.ts L6779-6791 (On), L9335-9345 (Registration), L4812-4815 (Events)
export type On = {
  <P extends Pattern>(pattern: P, hook: NoInfer<HookFor<P>>): Registration<HookFor<P>>;
  <P extends Pattern, const M extends MatcherFor<P>>(pattern: P, matcher: M,
    hook: NoInfer<MatchedHook<P, M>>): Registration<MatchedHook<P, M>>;
};
// every hook: ($: EngineInterface, e: Frozen<Args<E>>, next: Next<E>) => EventResult<E> | Promise<EventResult<E>>
```
- `on(pattern, hook)` / `on(pattern, matcher, hook)`: `pattern` is an event name, a glob (`classic.*`, `*`), or a negation (`!tool.*`). One function stands on every selected event under a matcher; a plugin's registrations nest in order, first outermost; "a repeat throws". Returns a `Registration`, which takes one `.catch(handler)`; a second `.catch`, or one after `register()` returned, or one on `engine.create`, throws. [d.ts L6770-6791][dts] and [d.ts L9320-9360][dts]
- `$` is "Frozen; core's interface plus every noun the plugins' `engine.create` steps added. Flat, `<noun>.<event>`; it does not carry `on`". `e` is frozen to every depth (`e.command = "ls"` is a type error and throws); a rewrite is a copy passed to `next`. [d.ts L4466-4495][dts] and [d.ts L4795-4815][dts]
- `next(e)` runs the hooks beneath then core and resolves to the event's result; a hook returning without calling `next` answers for itself; "returning nothing is a failure". Members of `next`: `to(e, tier)`, `signal: AbortSignal`, `is(pattern, e)`, `event`, `origin: { plugin, tier }`, `trace`, `budget: { ms, remainingMs }`. [d.ts L6520-6628][dts]
- Tiers, outermost first: `prepend`, `user`, `append`, `builtin`, `core`; `next.to` may only name `append`, `builtin` or `core` and only from a managed hook. [d.ts L12590-12615][dts] and [d.ts L6543-6580][dts]
- Events stream for `turn.step` and `process.spawn` (async generator hooks, `yield* next(e)`). [reference.md L30-31][refmd]
- Budgets: a hook has 10,000 ms of its own time per dispatch (time inside `next` or any `$` call is not counted, except `$.clock.sleep`), a `.catch` handler 1,000 ms, and a hook may linger 5,000 ms after `next.signal` aborts. [d.ts L5095-5135][dts] The Web limits table repeats 10 s / 1 s and adds "All `session.end` hooks together: 1.5 seconds". [Web mods reference](https://code.claude.com/docs/en/plugins/mods/reference.md) (Limits)
- Failure semantics: a hook that throws, times out or returns a wrong shape is skipped (next handler runs in its place) unless its `.catch` answers; guards must be written `on(...).catch(($, e, next) => next.called ? next(e) : { deny: 'why' })`. `HookFailure.kind` is `'throw' | 'timeout' | 're-entry'`, with `cause: 'lent'` for re-entry via a noun. [d.ts L1178-1215][dts] and [d.ts L5136-5170][dts] and [reference.md L78][refmd]
- Recursion rule for `$` calls: a chain a hook raises through `$` "skips this hook and runs every other, its plugin's others too"; the calling hook alone is skipped, `next.origin` names the caller, a hook "is never run under its own frame", and in that case the `.catch` handler answers (`next.error.kind === 're-entry'`, `next.called === false`), and `$` calls the handler makes there reject. [d.ts L4795-4815][dts] and [d.ts L6830-6859][dts] and [reference.md L78][refmd]
- Work that outlives a dispatch belongs in `session.start` (awaited before the first prompt) plus `$.clock.every`/`$.clock.after`; if the engine replaces the plugin's copy mid-session, `$.prompt.submit`, `$.command.run` or `$.agent.spawn` already made with the same input resolve to the first call's result and are not made twice. [reference.md L152-162][refmd]

#### 1.3 Every `$` call is also a hookable event
- `OpEventOf` maps each call on `$` to an event named `<noun>.<method>` whose `e` is "the call's argument as it crosses to the host"; a hook above the caller "passes it on, rewrites it, refuses it with `{ deny }` or answers with `{ value }`; core is the host's implementation." Result type: `ValueOrDeny<Value>` = `{ value } | { deny: string }`; a `{ deny }` makes the caller's promise reject. [d.ts L6830-6859][dts] and [d.ts L7205-7300][dts]
- Argument shapes worth knowing (as `e` seen by a policy hook): `fs.read {path, as}`, `fs.write {path, text}`, `fs.list {path}`, `fs.exists {path}`, `fs.stat {path, resolve}`, `store.get {key}`, `store.set {key, value}`, `http.fetch {url, init?}`, `process.run {argv, init?}`, `process.spawn` = the request itself, `env.get {name}`, `env.set {name, value?}`, `mcp.call {server, tool, args}`, `model.complete` = `ModelCompleteInput`, `ui.toast {text, timeoutMs?}`, `ui.log {text, to}`, `tool.register` = `RegisteredToolSpec`, `command.register` = `CommandSpec`, `agent.register` = `AgentSpec`. [d.ts L6844-7203][dts]
- Admin use: a policy mod in `prependPlugins` can hook `fs.write` to audit every `$.fs.write` by any mod (`next.origin.plugin` names the caller), and can refuse a mod at `plugin.register` from `e.uses.calls`. [Web mods admin](https://code.claude.com/docs/en/plugins/mods/admin.md) ("Enforce a policy with a mod of your own")
- `plugin.register` input `uses` is "exact": `events`, `calls` (spelled `noun.method`, e.g. `fs.write`), `env.reads`/`env.writes`, `state.reads`/`state.writes`; "a module that spells `on`, `$`, `$.env` or a `$.state` reference other than literally does not load." [d.ts L7676-7790][dts]

#### 1.4 Static-analysis rules a module must satisfy (enforced at load and by `claude plugin validate`)
- Write each call in full (`$.store.get('notes')`); `$` may be passed to a top-level function of the same file (reported as `$.store.get (via loadNotes)`); passing `$` to a method, a function defined inside the hook or an imported function fails; do not assign/destructure `$` or a namespace (`const ui = $.ui` fails with `$.ui is used as a value`); event names in `on` must be string literals; no second `on` in `register`; only relative imports inside the plugin plus the bare import `claude-code`; no dynamic `import()`. [Web mods create](https://code.claude.com/docs/en/plugins/mods/create.md) ("Check what Claude Code reads from your mod")
- `$.env.get/set` take the variable name as a string literal; `$.state` references have literal `plugin` and `key` (only a family member's `id` may be computed). [d.ts L3391-3423][dts] and [d.ts L3590-3640][dts]

#### 1.5 Inventory of `$` in 2.1.296 (from `CoreEngineInterface`, d.ts L2321-3640)
| Noun | Methods (2.1.296) | d.ts lines |
| :- | :- | :- |
| `$.plugin` | `name`, `root` (data, not calls) | 2325-2335 |
| `$.ui` | `notice`, `invalidate`, `blit`, `resolve`, `log`, `ask`, `toast`, `notify`, `status`, `open`, `close`, `panes`, `scroll`, `focus`, `copy`, `selection` | 2339-2596 |
| `$.model` | `complete`, `fork`, `classify` | 2597-2662 |
| `$.audio` | `play`, `speak` | 2667-2697 |
| `$.mcp` | `call`, `connect` | 2703-2739 |
| `$.session` | `messages`, `cwd`, `root`, `model`, `turns`, `id`, `repo`, `surfaces`, `surface` (deprecated), `usage`, `version`, `compact`, `send`, `append`, `authorize` | 2745-2920 |
| `$.turn` | `abort` | 2925-2938 |
| `$.prompt` | `submit`, `read`, `fill`, `suggest`, `compose` | 2944-3005 |
| `$.tool` | `list`, `call`, `check`, `register` | 3010-3058 |
| `$.command` | `list`, `run`, `register` | 3063-3098 |
| `$.config` | `list`, `set` | 3104-3129 |
| `$.telemetry` | `log`, `mark` | 3135-3168 |
| `$.agent` | `spawn`, `list`, `register` | 3173-3220 |
| `$.fs` | `read`, `write`, `list`, `exists`, `stat`, `ancestors` | 3230-3349 |
| `$.store` | `get`, `set`, `delete`, `keys` | 3358-3381 |
| `$.state` | `get`, `set` (+ imported helpers `atom`, `derive`, `memberOf`, `read`, `update`) | 3391-3423, 14702-14743 |
| `$.clock` | `now`, `sleep`, `after`, `every` | 3433-3471 |
| `$.http` | `fetch` | 3476-3497 |
| `$.process` | `run`, `spawn` | 3505-3560 |
| `$.settings` | `read` | 3570-3585 |
| `$.env` | `get`, `set` | 3595-3640 |
[d.ts L2321-3640][dts]
- Under `claude plugin test` the test's `$` is the engine's own plus `$.ui.mount/press/input/select`, `$.classic`; `mock.clock`, `mock.store`, `mock.env`, `mock.session` answer those nouns from memory; a test gets `userConfig` values via `test(name, { options }, body)`. [d.ts L15019-15140][dts] and [d.ts L15441-15500][dts] and [d.ts L15947-15975][dts]

### Inferences
- The 21-noun count is mine (counted from the interface); the doc comment calls the interface "the nouns core contributes to `$` as the innermost step of the `engine.create` fold" and says a finished `$` has "every core noun an outer step did not withhold". [d.ts L2310-2321][dts]
- Because `$.settings`/`$.env` literals and `$.state` literals are read statically, a mod cannot be written with computed env names or state keys; any plugin generator (and Claude itself) must emit literals.

### Gaps
- The bundled files do not document what happens when two plugins register the same noun name at `engine.create` beyond "It fails, and its plugin unloads, when it REPLACES another's" (d.ts L4465-4480); I did not test it.
- The exact thread/worker model ("hooks worker", crash handling after three crashes) is described only on the troubleshoot page ([Web mods troubleshoot](https://code.claude.com/docs/en/plugins/mods/troubleshoot.md)), not in the declaration file.

## 2. Catalog, noun by noun: signatures, parameters, return types, meaning, errors, permissions, platform notes

### Takeaway
Everything except `$.ui.resolve`/`blit` is documented below with the exact 2.1.296 signature. Most nouns return plain data and reject only for requests the engine refuses to send; the ones that can change the outside world are `fs.write`, `process.run/spawn`, `http.fetch`, `env.set`, `store.set`, `mcp.call`, `tool.call`, `prompt.submit`, `session.send/append`, `config.set`, `ui.notify/copy`, `audio.*`, `fs`-backed `store`/`state`.

### Cited Findings
#### 2.1 `$.plugin`
```ts
plugin: { name: string;  // from plugin.json; debug-log and $.ui.log lines carry it
          root: string } // the plugin's directory (holds plugin.json), absolute
```
- Source: [d.ts L2321-2335][dts]. Example use: `` `${$.plugin.name}: ${e.file_path} is protected here.` `` [examples/tool-call.ts L7-9][ex-tool-call-ts]; `` `${$.plugin.root}/hooks/weights.bin` `` is how a mod reads a file it ships. [d.ts L3234-3249][dts]

#### 2.2 `$.ui` (non-render parts)
```ts
ui: {
  notice:     (tool_use_id: string, text: string | undefined) => void;
  invalidate: (event: InvalidatableEventName) => void;
  log:        (text: string, options?: { to?: 'transcript' | 'debug' }) => void;
  ask:        (question: string, options?: readonly string[] | AskOptions) => Promise<string>;
  toast:      (text: string, options?: { timeoutMs?: number }) => void;
  notify:     (text: string, options?: { title?: string }) => Promise<UiNotifyResult>;
  status:     (text: string | undefined) => void;
  open:       (pane: PaneOpenArgs) => Promise<UiOpenResult>;
  close:      (pane: { id: string }) => Promise<void>;
  panes:      () => Promise<readonly UiPane[]>;
  scroll:     (args: UiScrollArgs) => Promise<UiScrollResult>;
  focus:      (args: UiFocusArgs) => Promise<UiFocusResult>;
  copy:       (args: { text: string; surface?: RenderSurface }) => Promise<UiCopyResult>;
  selection:  () => Promise<UiSelection | undefined>;
  // render-system, covered elsewhere: resolve(e), blit(args)
}
```
[d.ts L2339-2596][dts]
- `notice(tool_use_id, text)`: one line under the dialog open for that call; `undefined` removes it; core removes it when the call resolves; "A call that is not open is refused, as is another plugin's `$.tool.call` run." The permission dialog itself cannot be redrawn by mods; a plugin "adds context with `$.ui.notice`". [d.ts L2340-2352][dts] and [d.ts L9690-9710][dts]
- `invalidate(event)`: valid `event` = `'ui.render' | 'prompt.section' | 'prompt.context' | 'prompt.attachment' | 'tool.describe' | 'command.describe' | 'config.describe'`. For `ui.render`, redraws the instances the plugin's matchers may select, "ten a second at most, thirty in the terminal for its shown pane, expanded band and prompt hint (sooner calls fold); a cached answer: dropped next turn". Not needed for `$.state` reads while drawing. [d.ts L2353-2366][dts] and [d.ts L5571][dts] and [Web mods interface](https://code.claude.com/docs/en/plugins/mods/interface.md) (Redraw a site)
- `log(text, { to })`: default `to: 'transcript'` = dim row not sent to the model (and also in the debug log); `to: 'debug'` = debug log only, up to 10,000 characters per line; a `-p`/SDK host receives it as `ui_log`; terminal draws first 2,000 characters, remote surface 10,000; raised as the event `ui.log`, whose `e.to` a hook above may rewrite (`next({ ...e, to: 'debug' })` keeps a line off screen). [d.ts L2404-2420][dts] and [d.ts L14008-14023][dts] and [d.ts L6935-6942][dts]
- `ask(question, options)`: opens the engine's own AskUserQuestion dialog and resolves to the chosen label, the comma-joined labels (`multiSelect`), or the free text typed under "Other" (so compare with the labels exactly). Rejects when dismissed and in a `-p` run. It is a `tool.call` of `AskUserQuestion` "through every hook but the calling one". `AskOptions = { options?: readonly string[] (2-4 labels; fewer than two padded with Yes/No); header?: string (chip, 12 chars max); multiSelect?: true }`. [d.ts L2421-2436][dts] and [d.ts L668-690][dts]
- `toast(text, { timeoutMs })`: default 4000 ms; a box on the plugin-toast stack at the transcript's top right (one line on the notification bar when the transcript is printed to scrollback); a click removes it, the pointer holds it; first 2,000 characters drawn (10,000 remote); an unpaired surrogate is drawn as U+FFFD; it "leaves the transcript and the model untouched"; it waits (timer not started) while a pane opened with `holdToasts` is shown; past 50 waiting, older ones leave. [d.ts L2437-2453][dts] and [d.ts L12639-12645][dts] and [reference.md L130][refmd]
- `notify(text, { title })`: native notification through the user's `preferredNotifChannel` after their classic `Notification` hooks ran (reading `plugin_notification`); default title is the plugin's name; nothing limits how often. Result: `{ isSent: true, channel: 'iterm2' | 'iterm2_with_bell' | 'kitty' | 'ghostty' | 'terminal_bell' }` or `{ isSent: false, reason: 'disabled' | 'no-channel' | 'no-surface' | 'refused' }` (`no-surface` = a `-p` run, the SDK, the desktop app, no session bound yet, or process exiting; `refused` = a hook above answered `{ value }` without sending). Rejects on a hook's `{ deny }` and on a failed write. `terminal_bell` rings and shows neither text nor title. Warning in the event doc: a notification is heard twice (by `ui.notify` hooks and `classic.Notification` hooks), and two mods that each notify again from a timer on hearing one "echo each other without end: nothing in the engine stops them". [d.ts L2454-2471][dts] and [d.ts L14087-14125][dts] and [d.ts L6844-7203][dts] ('ui.notify' entry)
- `status(text)`: this plugin's one status line under the prompt beside the engine's own notices; `undefined` removes; first 2,000 characters (10,000 remote). Web adds that it starts with a warning glyph and the mod's name. [d.ts L2472-2483][dts] and [Web mods API](https://code.claude.com/docs/en/plugins/mods/api.md) (Show something without starting a turn)
- `open(pane)`: `PaneOpenArgs = { id: string (1-64 of letters, digits, _ , -); title?: string; focus?: true; closeOnEscape?: true; holdToasts?: true; rows?: number; columns?: number }`. One pane per id (re-open retitles). Returns `{ isPlaced: true }` or `{ isPlaced: false, reason: string }`. Placement: if the open answers the person's input (a command they typed, a press, not `focus`) it is placed at any width; unasked, from 144 columns (110 for an id the person opened before from this plugin) else it "waits undrawn"; a `-p` run places all. A `ui.open` hook may retitle or refuse (`{ deny }`), never rename. [d.ts L2484-2506][dts] and [d.ts L7398-7470][dts] and [d.ts L14142-14172][dts]
- `close({ id })`: closes one of the plugin's open panes; an unopen id is left alone; raises `ui.close` with `origin.kind` = `plugin` | `person` | `unload`; a hook answering without `next` keeps the pane open except on `unload`; rejects on a hook's `{ deny }`. [d.ts L2507-2520][dts] and [d.ts L7355-7396][dts]
- `panes()`: this plugin's own open panes only: `UiPane = { id, title, isShown, isFocused, isPlaced }` in open order, placed first. [d.ts L2521-2533][dts] and [d.ts L14175-14210][dts]
- `scroll(args)` / `focus(args)`: scroll something into view in one of the plugin's own sites (`{ to, in?, block? }`, block = `start|center|end|nearest`); move the focus ring onto a keyed element the plugin drew in a site that holds the keyboard (`{ requestId, key }`); both resolve `{}` or `{ deny }`. [d.ts L2534-2564][dts] and [d.ts L14267-14300][dts] and [d.ts L13840-13860][dts]
- `copy({ text, surface })`: clipboard of the named surface (a press hook passes `e.surface`), resolves `{ isCopied: true }` or `{ isCopied: false, reason: 'no-surface' | 'no-clipboard' | 'refused' }`; terminal writes "as `/copy` does" (clipboard tool, OSC 52); OSC 52 does not report back, so `true` can be optimistic. [d.ts L2565-2578][dts] and [d.ts L13700-13745][dts]
- `selection()`: `{ text, requestId? } | undefined` - the last mouse selection in the fullscreen terminal (or the host page selection in the desktop app); `undefined` with nothing selected, fullscreen off, `-p`, or a surface answering none. [d.ts L2579-2592][dts] and [d.ts L14485-14500][dts] and [reference.md L167-182][refmd]
- Usage (adapted from the bundled doc-comment examples):
```ts
on('session.start', async ($, e, next) => {
  await $.command.register({ name: 'clock', description: 'Open the clock pane' })
  $.clock.every(1000, () => $.ui.status(new Date().toISOString()))
  return next(e)
})
on('command.run', { command: 'clock' }, async $ => {
  const opened = await $.ui.open({ id: 'clock', title: 'Clock', focus: true, closeOnEscape: true })
  if (!opened.isPlaced) $.ui.toast(`clock: ${opened.reason}`)
  return {}
})
```
[d.ts L2420-2520][dts] and [examples/pane.tsx L11-24][ex-pane-tsx]

#### 2.3 `$.command` (slash commands)
```ts
command: {
  list:     () => Promise<CommandInfo[]>;            // { name, description, source: 'builtin'|'plugin'|'user'|'mcp', plugin? }
  run:      (input: { command: string; args?: string }) => Promise<CommandRunResult>;
  register: (command: CommandSpec) => Promise<{ command: string }>;
}
type CommandSpec = { name: string;          // letters, digits, _, -; up to 64
                     description: string;   // typeahead and /help line
                     argumentHint?: string; // dim hint after the name
                     immediate?: true };    // run at once when typed mid-turn
type CommandRunResult = { text?: string; context?: readonly string[]; exitCode?: number; ref?: number };
```
[d.ts L3063-3098][dts] and [d.ts L1738-1760][dts] and [d.ts L1892-1925][dts] and [d.ts L1815-1880][dts]
- `register`: declares `/<name>` "for this session", listed in the typeahead "from the next keystroke on"; serve it with `on('command.run', { command: '<name>' }, ...)` returning `{ text }` (a run no hook answers "says so as its output"); re-registering a name replaces it; "a built-in's name is refused" (Web: throws, e.g. `"/focus" refused: it is the built-in /focus`, and since a throwing hook is skipped, register commands last in `session.start` or wrap in try/catch). [d.ts L3084-3098][dts] and [Web mods API](https://code.claude.com/docs/en/plugins/mods/api.md) (Add a command)
- `run`: as if the person typed `/command args`; queued and run once the session is idle; passes through every hook but the caller's, `e.origin = { kind: 'plugin', name }`, output in the transcript; "Rejects an unknown name, and inside a hook the turn is waiting on". [d.ts L3072-3083][dts]
- `command.run` result: `text` prints (prefixed with the plugin name per Web), `{}` prints nothing, `context` entries are hidden user messages for the model, `exitCode` (0-255) is used when the command was the whole prompt of `claude -p "/lint"`. Input carries `presentation: { isFullscreen, columns }` so a command can decide whether to open a pane. [d.ts L1815-1880][dts] and [Web mods API](https://code.claude.com/docs/en/plugins/mods/api.md)
- `immediate: true` "Its `command.run` hook then runs while a turn may still be streaming and must not assume the turn's state". [d.ts L1892-1925][dts]
- Usage: see the `/standup` example in [Web mods API](https://code.claude.com/docs/en/plugins/mods/api.md) (Add a command) and `quote` in [reference.md L184-201][refmd].

#### 2.4 `$.tool` (see section 3 for registration flow)
```ts
tool: {
  list:     () => Promise<ToolInfo[]>;             // { name, description, mcp: boolean }
  call:     ToolCallOverloads;                     // (input: ToolCallArgs) => Promise<ToolCallResult<T>>
  check:    (input: { tool: string; input: unknown }) => Promise<ToolCheckResult>;
  register: (tool: ToolSpec) => Promise<{ tool: string }>;   // "mcp__<plugin>__<name>"
}
```
[d.ts L3010-3058][dts] and [d.ts L13016-13035][dts] and [d.ts L12662-12700][dts]

#### 2.5 `$.agent` (see section 3)
```ts
agent: {
  spawn:    (input: AgentSpawnArgs) => Promise<AgentSpawnResult>; // { model, agentId?, teammateId? } | { deny }
  list:     () => Promise<AgentInfo[]>;
  register: (spec: AgentSpec) => Promise<{ agent: string }>;     // "<plugin>:<name>"
}
```
[d.ts L3173-3220][dts] and [d.ts L125-190][dts] and [d.ts L401-446][dts]

#### 2.6 `$.model` (see section 3)
```ts
model: {
  complete: (request: ModelCompleteRequest, options?: { signal?: AbortSignal }) => Promise<ModelCompleteResult>;
  fork:     (request: { prompt: string }) => Promise<ModelForkResult>;
  classify: (text: string, labels: readonly string[], options?: { model?: string }) => Promise<string | undefined>;
}
```
[d.ts L2597-2662][dts]

#### 2.7 `$.audio`
```ts
audio: {
  play:  (clip: AudioClip, options?: PlayOptions) => Promise<void>;
  speak: (text: string, options?: { voice?: string }) => Promise<{ via: 'system' }>;
}
type AudioClip = { asset: string }                   // file of the plugin's own, relative to plugin dir, no '.', no leading slash
               | { url: string }                     // engine fetches it, refused as $.http.fetch would refuse
               | { base64: string; mime: string };   // bytes + MIME type
type PlayOptions = { shouldLoop: true; gain?: number; signal: AbortSignal }   // loop needs the signal that ends it
                 | { shouldLoop?: false; gain?: number; signal?: AbortSignal }; // gain 0..4, default 1
```
- `play`: "starting now; clips are not queued, so two calls play together (a bed under speech)"; "`afplay` plays it on macOS, and a Linux or Windows terminal, having no player, plays nothing"; resolves once played or skipped; rejects, naming the cause, when the clip cannot play. [d.ts L2667-2683][dts] and [d.ts L766-800][dts] and [d.ts L7620-7640][dts]
- `speak`: platform synthesizer ("`say` on macOS"), plain text, first 4,096 characters spoken, utterances queued among themselves; resolves when the utterance has ended; rejects when there is no synthesizer, the voice is not installed, or the utterance failed; `voice` = the system voice's exact name (`Samantha`). [d.ts L2684-2697][dts] and [d.ts L11937-11965][dts] and [reference.md L130][refmd]
- Usage: `await $.audio.play({ asset: 'sounds/done.wav' })` [d.ts L2667-2683][dts]; `await $.audio.speak('Build finished', { voice: 'Samantha' })` (adapted, [d.ts L2684-2697][dts]).

#### 2.8 `$.mcp`
```ts
mcp: {
  call:    (server: string, tool: string, args?: Record<string, unknown>) => Promise<McpToolResult>;  // { content: McpContentBlock[], isError: boolean, structuredContent? }
  connect: (server: string) => Promise<McpConnectResult>;
}
type McpConnectResult = { isConnected: true; server: string }
  | { isConnected: false; reason: 'unlisted'|'unapproved'|'disabled'|'policy'|'auth'|'failed'; message: string };
```
- `call`: uses "the engine's own connection and credentials"; a `cached` server is dialed on first use; "No permission prompt: the plugin's call, seen by the hooks above it, is the grant"; positional arguments, not the `{ tool: 'mcp__server__tool' }` shape a `tool.call` hook sees; `server` as `/mcp` lists it (`claude.ai Gmail`) or the tool-name spelling `claude_ai_Gmail`. [d.ts L2703-2724][dts] and [d.ts L6015-6035][dts]
- `connect`: connects one of the MCP servers the plugin's own manifest lists, if the session has not already (a listed server joins at session start anyway, "so listing a server defers nothing: to hold its tools back, refuse their calls at `tool.check`"); returns the name `call` takes (usually `plugin:<plugin>:<server>`) or a refusal reason + sentence. [d.ts L2725-2739][dts] and [d.ts L5895-5925][dts]
- Usage: `const { content } = await $.mcp.call('claude.ai Gmail', 'create_draft', { to, subject })` [d.ts L2703-2724][dts]

#### 2.9 `$.session`
```ts
session: {
  messages:  SessionMessagesCall;         // see overloads below
  cwd:       () => Promise<string>;       // directory the session runs in, absolute
  root:      () => Promise<string>;       // project root; moved by /cd, host dir change or worktree move, not by a shell cd
  model:     () => Promise<string>;       // main loop's model as /model shows it
  turns:     () => Promise<number>;       // prompts the user sent this session
  id:        () => Promise<string>;       // transcript file's name
  repo:      () => Promise<SessionRepo | null>;      // { root, remote: string|null, internal: boolean, name: string|null }
  surfaces:  () => Promise<readonly RenderSurface[]>;// 'terminal' | 'desktop' | 'mobile' | 'vscode'; empty in plain -p
  surface:   () => Promise<RenderSurface | null>;    // @deprecated, use surfaces()
  usage:     (args?: { breakdown?: 'full'|'summary'; columns?: number }) => Promise<SessionUsage>;
  version:   () => Promise<{ version: string; base?: string; builtAt?: string }>;
  compact:   (input?: { instructions?: string }) => Promise<SessionCompactResult>;  // { skip } when vetoed; rejects while a turn runs
  send:      (args: { to: SessionSendAddress; text: string }) => Promise<SessionSendResult>;
  append:    (args: SessionAppendArgs) => Promise<SessionAppendResult>;
  authorize: () => Promise<{ handle: string; kind: 'bearer'|'api-key' } | null>;
}
```
[d.ts L2745-2920][dts]
- `messages()` overloads: `()` -> `SessionMessage[]` rows `{ role, text, toolUses, toolResults?, handle? }`; `({ as: 'api' })` -> `ApiMessage[]` `{ role, content }` blocks intact; `({ agentId })` -> rows or `{ deny: string }` (never main); at most the newest 4,096 entries (API form opens on a user message). [d.ts L2746-2778][dts] and [d.ts L11142-11200][dts] and [d.ts L11234-11300][dts]
- `usage()`: `{ startedAt, context: { tokens?, window, percent?, breakdown? }, rateLimits: SessionRateLimit[], cost?: { usd } }`; plain call is free; `breakdown: 'full'` makes one token-count request per tool and memory file as `/context` does, `'summary'` estimates locally; `rateLimits` empty off a subscription; `kind` = `five_hour` | `seven_day` | `spend_limit`. [d.ts L2832-2853][dts] and [d.ts L11712-11770][dts] and [d.ts L10950-11000][dts]
- `compact({ instructions })`: same call `/compact` makes, between turns, trigger `plugin`; runs through every hook but the caller's; resolves `{ skip }` when vetoed; rejects while a turn runs. [d.ts L2871-2882][dts]
- `send({ to, text })`: `to` = a name/agent id/received `from` address string, `{ sessionId }` (one of the person's own sessions, must be running) or `{ agentId }` (subagent/teammate; a finished subagent is resumed from its transcript); resolves `{ isDelivered: true }` once queued or `{ isDelivered: false, reason }`; framed at the receiver as a peer's with `origin.plugin` naming this plugin. [d.ts L2883-2896][dts] and [d.ts L11521-11560][dts] and [d.ts L11629-11660][dts] and [Web mods API](https://code.claude.com/docs/en/plugins/mods/api.md) (Send and receive messages between sessions)
- `append({ message: { type: 'user'|'system', content: ApiContentBlock[] }, agentId? })`: REALLY appends a row (a user-role meta row the model reads, or a notice the model never reads), text blocks only in this release, to main or a running subagent's conversation, origin `{ kind: 'plugin', name }`, door `note`; the call rejects for any other row/block, an `agentId` naming no running loop, or a run no plugin may shape (settings hooks off, delegated observation); a plugin above may refuse with `{ deny }`, then the call resolves `{ deny }` and nothing is stored. [d.ts L2897-2908][dts] and [d.ts L10541-10560][dts] and [d.ts L10681-10710][dts] and [reference.md L145][refmd]
- `authorize()`: returns an opaque handle for the session's Anthropic credential (`null` with no first-party credential: 3P provider, gateway, no login); "the secret never reaches the plugin"; spent only via `$.http.fetch(url, { auth: handle })` for a first-party host over https. [d.ts L2909-2920][dts] and [d.ts L10743-10760][dts] and [d.ts L5217-5250][dts]
- Usage (doc-comment example): `const { context } = await $.session.usage(); if ((context.percent ?? 0) >= 85) await $.session.compact()` [d.ts L2832-2853][dts]

#### 2.10 `$.turn`
```ts
turn: { abort: (input: { turnId: string }) => Promise<void> }
```
- Cancels the running model turn whose id `turn.start` handed this plugin, running tools stopped, no interruption marker; rejects naming both ids when `turnId` is not the running turn's. Usage: `on('turn.start', ($, e, next) => { held = e.turnId; return next(e) })`. [d.ts L2925-2938][dts]

#### 2.11 `$.prompt`
```ts
prompt: {
  submit:  (input: PromptSubmitArgs) => Promise<PromptSubmitResult>; // { text: string, asUser?: true } -> { text, context?, origin? } | { drop }
  read:    () => Promise<{ text: string; cursor: number }>;
  fill:    (input: { text: string; mode?: 'replace'|'append'|'insert'; decorations?: PromptDecoration[] }) => Promise<PromptFilled>;
  suggest: (input: PromptSuggestArgs) => Promise<PromptSuggestResult>;  // { isShown }
  compose: (input?: PromptComposeArgs) => Promise<PromptComposeResult>; // { sections }
}
```
[d.ts L2944-3005][dts]
- `submit`: queues a prompt that starts a turn of its own "once the session is idle (never folded into a running turn; the call resolves as that turn starts, not when it ends)"; goes through every hook but the caller's with `origin { kind: 'plugin', name }`; model reads it after "The <plugin> plugin sent a message" framing unless `asUser: true` (then framing omitted, origin stays `{ kind: 'plugin', name, asUser: true }`, `@file` mentions and pasted images are not expanded). Do not `await` it in a handler that runs while Claude is working. [d.ts L2945-2956][dts] and [d.ts L9015-9040][dts] and [reference.md L162][refmd] and [Web mods API](https://code.claude.com/docs/en/plugins/mods/api.md) (Start a turn from a background job)
- `read()`: never rejects, `{ text: '', cursor: 0 }` where no box is drawn (-p, SDK) ; `cursor` is a UTF-16 offset. [d.ts L2957-2967][dts] and [d.ts L8295-8320][dts]
- `fill`: `replace` (default) over the draft, `append` after, `insert` at cursor; `isFilled: false` under a dialog or headless (`refusal: 'no_composer' | 'dialog'` when the engine itself refused). To hand the model text WITH the next prompt use a `prompt.submit` hook's `context`. [d.ts L2968-2981][dts] and [d.ts L8621-8680][dts]
- `suggest`: proposes a dim suggestion (Tab to take); `{ isShown: false }` while the box holds text, a turn runs, or headless. [d.ts L2982-2993][dts]
- `compose`: the system prompt's sections for given `facts`, composed for nobody to send (nothing written). [d.ts L2994-3005][dts]

#### 2.12 `$.config` (the `/config` menu rows, including plugin `userConfig` fields)
```ts
config: {
  list: () => Promise<ConfigRow[]>;                              // { key, label, description?, kind, value, options?, provider: Origin, isLocked }
  set:  (args: { key: string; value: ConfigValue }) => Promise<{ value } | { deny: string }>;
}
type ConfigKind  = 'boolean' | 'choice' | 'text' | 'number';
type ConfigValue = boolean | string | number | readonly string[];
```
- Row keys: the panel's own id for built-ins (`theme`, `verbose`, `autoCompact`), `<plugin>.<field>` for a plugin's `userConfig` field; a hidden row is left out of `list` but still answers `set`. `set` acts "as if the person did in the menu" through the other plugins' `config.set` hooks (this plugin's own skipped); resolves `{ deny }` when a hook refused, the value does not fit, a trusted source (managed settings/policy) owns the row (`isLocked`) or only its dialog changes it; rejects a key no row has. [d.ts L3104-3129][dts] and [d.ts L1998-2080][dts] and [d.ts L2083-2095][dts]
- Usage: `const { deny } = await $.config.set({ key: 'verbose', value: true })` [d.ts L3104-3129][dts]

#### 2.13 `$.telemetry`
```ts
telemetry: {
  log:  (entry: TelemetryLogArgs) => Promise<void>;     // first-party row { to?:'anthropic', event, props? } | collector { to:'collector', event, attributes, loggedAt, span? }
  mark: (entry: { feature: string; kind: 'ok'|'sad'|'bad'; reason?: string; props?: Record<string, TelemetryProp> }) => Promise<void>;
}
type TelemetryProp = number | boolean | { value: string; of: readonly string[] }; // no free text in first-party rows
```
- "A first-party row is queued by the built-in plugin that hooks the event, for built-ins and the engine alone. A collector record reaches the collector only when the engine raised it; any plugin may hook." `mark` "always means `anthropic`"; "The engine does nothing with it: the built-in plugins that hook the event queue the row." Both reject when a hook denies. [d.ts L3135-3168][dts] and [d.ts L12400-12460][dts] and [d.ts L12462-12530][dts] and [Web mods reference](https://code.claude.com/docs/en/plugins/mods/reference.md) ($.telemetry row)

#### 2.14 `$.fs`
```ts
fs: {
  read:      FsReadCall;   // (path) => string | (path, {as:'bytes'}) => { base64 } | (path, {as}) => string | { base64 }
  write:     (path: string, text: string) => Promise<void>;
  list:      (path?: string) => Promise<FsEntry[]>;       // { name, kind: 'file'|'dir'|'other', size, mtimeMs, isLink }
  exists:    (path: string) => Promise<boolean>;
  stat:      (path: string, options?: { resolve: boolean }) => Promise<FsStat>; // { kind, size, mtimeMs, isLink, realPath? }
  ancestors: (request: { names: readonly string[]; of?: string; below?: string }) => Promise<readonly FsAncestor[]>; // { dir, name, content, parts }
}
```
[d.ts L3230-3349][dts] and [d.ts L4841-5050][dts]
- General: "a relative path is under the session's working directory, and text is UTF-8. An absolute path is used as given; where one may go is an `fs.*` hook's to say. A read or write over 4 MiB rejects, the implementation beneath the hooks rejects a network location untouched, an OS refusal with its errno." [d.ts L3222-3229][dts]
- `read`: rejects when missing or over 4 MiB; bytes come back as standard padded base64 (`Uint8Array.fromBase64(base64)`); a file shipped with the plugin is under `$.plugin.root`. [d.ts L3234-3249][dts] and [d.ts L4930-4960][dts]
- `write`: replaces the whole content, creates the file and its directories; Web: "`write` isn't atomic: it replaces the file's content in place, so another process can read a partly written file. Keep data that several sessions change in `$.store`." [d.ts L3250-3256][dts] and [Web mods reference](https://code.claude.com/docs/en/plugins/mods/reference.md) ($.fs row)
- `list`: one directory, entries "as they stand" (a symbolic link is `other` with `isLink: true`); `size` and `mtimeMs` are a regular file's own and 0 for every other kind; does not descend. [d.ts L3257-3270][dts] and [d.ts L4923-4965][dts] (Web's description omits `mtimeMs`)
- `exists`: rejects only for a network location. [d.ts L3271-3275][dts]
- `stat`: `{ kind, size, mtimeMs, isLink }` of what the path leads to; `{ resolve: true }` adds `realPath` (absolute, symlinks followed, `.`/`..` folded; absent when the path leads nowhere or a hook above withheld it; a hard link, a macOS `/.vol/` file-id spelling or a case alias keeps its own spelling); rejects `ENOENT` for a missing path. The doc's guidance: "an allow-list on `realPath` under a root it resolved the same way is the robust guard; a deny-list on spellings is best effort", and the Write-guard example handles Windows spellings (drive-relative `D:x`, `\\`/`//` network or device paths, names `""`, `.`, `..`, `C:...`). [d.ts L3276-3328][dts] and [d.ts L4995-5045][dts]
- `ancestors`: reads named `.md` instruction files in every directory above the session's original working directory the way CLAUDE.md is read, root first, with `@include`s after; `of` + `below` replicate the nested-CLAUDE.md walk; honours the session's read rules ("a file is found only where every name its path goes by may be read"). [d.ts L3329-3349][dts] and [d.ts L4841-4905][dts]
- Usage (doc example): `const found = await $.fs.ancestors({ names: ['AGENTS.md'] })`; guard: `const stat = await $.fs.stat(e.file_path, { resolve: true }).catch(() => undefined)` [d.ts L3276-3349][dts]

#### 2.15 `$.store` (persistent, per plugin) - details in section 4
```ts
store: {
  get:    (key: string) => Promise<unknown>;               // undefined when unset
  set:    (key: string, value: unknown) => Promise<void>;  // JSON data only
  delete: (key: string) => Promise<void>;
  keys:   () => Promise<string[]>;                         // insertion order
}
```
[d.ts L3350-3381][dts]

#### 2.16 `$.state` (session-scoped, reactive) - details in section 4
```ts
state: {
  get: <P, K>(ref: StateRef<P, K>) => Promise<{ value: T | undefined; version: number }>;
  set: <P, K>(ref: StateRef<P, K>, value: T, options?: { ifVersion?: number }) => Promise<{ isSet: boolean; version: number }>;
}
```
[d.ts L3383-3423][dts]

#### 2.17 `$.clock`
```ts
clock: {
  now:   () => Promise<number>;                                   // ms since epoch
  sleep: (ms: number, options?: { signal?: AbortSignal }) => Promise<void>;
  after: (ms: number, fn: () => void) => Timer;                   // Timer = { cancel(): void }
  every: (ms: number, fn: () => void) => Timer;                   // ms >= 1
}
```
- Each is an event through the host; the callback stays in the plugin's environment; "a hot reload of the plugin cancels its pending waits with the old environment". `sleep` rejects at once when `signal` aborts and, unlike every other `$` call, its wait counts against the hook's budget (use `{ signal: next.signal }`). `every`: "One `clock.every` dispatch per period ... a refused period ends the interval". Web: if a callback throws, the error goes to the debug log and the interval runs again; timer callbacks run outside any event and do not start a turn. [d.ts L3433-3471][dts] and [d.ts L11919-11935][dts] and [d.ts L12623-12640][dts] and [Web mods API](https://code.claude.com/docs/en/plugins/mods/api.md) (Run work in the background)
- Usage: `const tick = $.clock.every(1000, () => $.ui.status('polling'))` [d.ts L3433-3471][dts]

#### 2.18 `$.http`
```ts
http: { fetch: (url: string, init?: HttpInit) => Promise<HttpResponse> }
type HttpInit = { method?: string; headers?: Record<string,string>; body?: string; auth?: string; socketPath?: string };
type HttpResponse = { status: number; ok: boolean; headers: Record<string,string> /* lower-cased */; text: string };
```
- "Fetches `url` through the host (never the plugin's own network)", http or https "to whatever the host reaches, unless the organization's web-fetch policy refuses it"; resolves once the body is read (text only; body must be a string). `auth` = handle from `$.session.authorize()`: the engine sets the credential header, only for a first-party host, https only, refused while `CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC` is set (that variable also refuses a built-in's request). `socketPath` = absolute path of a Unix domain socket (near 100 B at most, no relative path, no NUL): URL still gives path/query/Host, redirects stay on it, no proxy, `https:` TLS verified against the URL's host. [d.ts L3476-3497][dts] and [d.ts L5217-5290][dts]
- Usage: `const { ok, text } = await $.http.fetch('https://example.com/status')`; tool example in [Web mods API](https://code.claude.com/docs/en/plugins/mods/api.md) (Add a tool).

#### 2.19 `$.process` (CLI only)
```ts
process: {
  run:   (argv: readonly string[], init?: { cwd?: string; env?: Record<string,string>; stdin?: string; timeoutMs?: number }) =>
           Promise<{ exitCode: number; stdout: string; stderr: string; isStdoutTruncated: boolean; isStderrTruncated: boolean }>;
  spawn: (request: { argv: readonly string[]; cwd?: string; env?: Record<string,string>; input?: string }) =>
           HookStream<{ stream: 'stdout'|'stderr'; text: string }, { code: number | null; signal: string | null }>;
}
```
- Header: "Commands on the host, run as the user the session runs as. CLI only. Local execution, not a network path." [d.ts L3498-3510][dts]
- `run`: argv, no shell; resolves `{ exitCode, ... }` for any exit code (a child ended by a signal reads as 1); one shot: whole output read, so a background process left writing holds the call until the timeout; rejects when the command cannot start or is still running at the timeout (default 30 s, max 10 minutes); each stream's first 4,194,304 bytes (flags say when cut); "Git runs with repo hooks off"; `env` is layered over the host process environment; `cwd` relative to the session's or absolute. [d.ts L3511-3522][dts] and [d.ts L8007-8070][dts]
- `spawn`: starts a child and streams `{ stream, text }` pieces (UTF-8 decoded, not lines, multi-byte never split) then `{ code, signal }` (on Windows a killed child reads as an exit code, `signal` null); "The loop is the child's life: leaving it, `return()` on the stream, `next.signal` aborting or the module unloading kills the child, and nothing else does, a hook's return included"; backpressure after 1,048,576 unread characters; rejects its first pull if it cannot start. Also an event `process.spawn` whose hook is an async generator (budget per piece). `input` is written to stdin which is then closed; absent, stdin is closed from the start. [d.ts L3523-3565][dts] and [d.ts L8073-8135][dts]
- Usage (doc example): `const { exitCode, stdout } = await $.process.run(['git','status'])`; background child: see `session.start` example in [d.ts L3523-3565][dts].

#### 2.20 `$.settings`
```ts
settings: { read: (args?: { source?: 'user'|'project'|'local'|'flag'|'policy' }) => Promise<Readonly<Record<string, unknown>>> }
```
- Read-only snapshot "of what the settings files, `--settings` and managed policy hold, as the engine runs under it"; "Every key crosses as the source holds it, `env` and the helper commands included: nothing is filtered. The OAuth session and the global config (~/.claude.json) are not settings and are never read." No `source` = merged; a source with no file answers `{}`; `source` order by increasing precedence `user` (~/.claude/settings.json), `project` (.claude/settings.json), `local` (.claude/settings.local.json), `flag` (`--settings`/SDK inline), `policy` (managed). A write to the snapshot changes nothing. [d.ts L3566-3590][dts] and [d.ts L11795-11830][dts]

#### 2.21 `$.env`
```ts
env: {
  get: (name: string) => Promise<string | undefined>;           // name must be a string literal
  set: (name: string, value: string | undefined) => Promise<void>; // undefined unsets
}
```
- The environment "of this process, the one every Bash child, MCP server and `$.process.run` command started after inherits"; "a name the module does not spell is refused"; `claude plugin validate` prints `env reads:` / `env writes:`; Web: `$.env.set` "can change what those programs run". [d.ts L3591-3640][dts] and [Web mods admin](https://code.claude.com/docs/en/plugins/mods/admin.md) (Review what a mod can do)
- Usage: `const home = await $.env.get('HOME')`; `await $.env.set('GIT_PAGER', 'cat')` [d.ts L3591-3640][dts]

### Inferences
- Because `fs.*`, `process.*`, `http.fetch`, `env.*` and `settings.read` are plain `$` events, there is no separate "permission" layer for a mod's own `$` calls: the only gates are (a) policy hooks earlier in the chain, (b) the built-in guard's narrow rules, (c) OS permissions of the user. The docs confirm this for deny rules ([Web mods admin](https://code.claude.com/docs/en/plugins/mods/admin.md), "Deny rules and your managed hooks take precedence"), and the Read/Write permission rules of the session do not apply to `$.fs`.
- `$.fs.list` yielding `mtimeMs: 0` for non-files and symlinks means a "newest file" sort must filter `kind === 'file'` first (derived from the field doc).

### Gaps
- No bundled file says how `$.process.run` resolves executables on Windows (PATHEXT, `.cmd` shims) or what `socketPath` means on Windows; the only Windows statements are listed in section 7.
- `$.ui.scroll`/`focus` result shapes (`UiScrollResult`, `UiFocusResult`) are `{}` or `{ deny }` per the doc comments; I did not read the full `UiScrollTarget` type.
- `$.session.compact`'s full result type (`SessionCompactResult`) was only read through its doc comments (`{ skip }` when vetoed); not exhaustively.

## 3. How `$.tool` registers a model-callable tool, how `$.agent` defines a subagent type, and how `$.model` calls behave (model choice, streaming, cost, limits)

### Takeaway
`$.tool.register({ name, description, inputSchema?, isDeferred? })` declares `mcp__<plugin>__<name>`; the plugin serves calls with a `tool.call` hook matched on that full name and returns `{ result }` (or `{ deny }` for an error), after which no permission prompt appears unless the hook calls `next`. `$.agent.register(spec)` defines a subagent type `<plugin>:<name>` from the settings-JSON agent shape plus `name`; `$.agent.spawn` starts it in the background and its answer arrives as that agent's `turn.complete`. `$.model.complete` is a one-shot, non-streamed, tool-less completion on the user's own plan/credentials that always resolves a result object; `fork` reuses the main transcript's prompt cache; `classify` is a fixed-prompt label picker.

### Cited Findings
#### 3.1 `$.tool.register` (custom tools the model can call)
```ts
type ToolSpec = {
  name: string;                           // letters, digits, _, -; up to 64; model calls it mcp__<plugin>__<name>
  description: string;                    // what the model reads
  inputSchema?: Record<string, unknown>;  // JSON Schema object; default { type: "object" }
  isDeferred?: boolean;                   // false = schema in the prompt's tool list; true = behind ToolSearch
};
register: (tool: ToolSpec) => Promise<{ tool: string }>   // the full registered name
```
[d.ts L13125-13160][dts] and [d.ts L3043-3058][dts]
- Declares a tool "the model can call from the next prompt on"; rejects "until the session binds, at `session.start`"; a name registered again is replaced; a plugin may register several, each listed as it lands. Register in `session.start` (awaited before the first prompt, so it is listed by turn one). [d.ts L3043-3058][dts] and [reference.md L203-215][refmd] and [Web mods API](https://code.claude.com/docs/en/plugins/mods/api.md) (Add a command or a tool)
- Placement: by default the tool sits behind ToolSearch "as it does an MCP server's tool" (model sees name, loads schema on request); `isDeferred: false` puts the schema in the tool list from the start; a `tool.describe` hook's `isDeferred` is read ahead of the spec's; `tool.describe` also lets a hook rewrite the description (cached for the session until `$.ui.invalidate('tool.describe')`). [reference.md L203-211][refmd] and [d.ts L12911-12960][dts]
- Size caps: a tool's `description` "reaches the model up to what it is sent of any tool's (4,096, or 16,384 once the model loads the tool through tool search)"; `inputSchema` "is whole, with a line past 65,536 characters saying it rides on every request." [reference.md L133][refmd]
- Serving: hook `tool.call` with matcher `{ tool: 'mcp__<plugin>__<name>' }` and return the result; the tool's arguments are fields of `e` (`e.id` for an `id` property); "a call no hook answers fails saying so". Result shape per `ToolCallResult`: `{ result, context? }` (result is `unknown` for an MCP-style tool; the Web example returns a string), or `{ deny: string }` ("the model receives the text as an error result"). `isError`, `ref`, `text`, `isReadOnly` are "Set by core"; a hook's own `{ result }` has none of them. [reference.md L212-214][refmd] and [d.ts L12709-12800][dts] and [Web mods API](https://code.claude.com/docs/en/plugins/mods/api.md) (Add a tool)
- Permission interaction: `tool.call` fires "when the engine is about to run a tool"; "Each `next(e)` runs the hooks beneath, then core (the permission prompt, the tool itself)". A hook that answers `{ result }` "without calling `next`" means "no permission prompt appears and the tool doesn't run, so the result you return is all Claude learns". Organization managed-settings `PreToolUse` hooks run before any mod's `tool.call`, and a block from one is final; `PreToolUse` hooks from other settings files run after the last mod calls `next`; `tool.check` (decision `allow` | `ask` | `deny`) fires after those hooks and the permission rules and a mod's `tool.check` hook can return a different decision. The built-in guard stops a user's mod from approving a call a `deny` rule refuses (unless `allowModsToOverrideDenyRules`). [d.ts L3951-3985][dts] and [Web mods events](https://code.claude.com/docs/en/plugins/mods/events.md) (Guard or change a tool call; Where settings hooks run) and [Web mods admin](https://code.claude.com/docs/en/plugins/mods/admin.md) (Know what happens by default)
- Usage (Web example, plugin name `my-mod`):
```ts
on('session.start', async ($, e, next) => {
  await $.tool.register({
    name: 'ticket',
    description: 'Look up a ticket by its id and return its title and status',
    inputSchema: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] },
    isDeferred: false,
  })
  return next(e)
})
on('tool.call', { tool: 'mcp__my-mod__ticket' }, async ($, e) => {
  const r = await $.http.fetch('https://tickets.example.com/api/' + encodeURIComponent(e.id))
  return r.ok ? { result: r.text } : { deny: 'Lookup failed with status ' + r.status }
})
```
[Web mods API](https://code.claude.com/docs/en/plugins/mods/api.md) (Add a tool) (adapted: the `isDeferred: false` line and the `deny` branch are from [d.ts L13125-13160][dts] and [d.ts L12709-12730][dts])
- Calling tools from a mod: `$.tool.call({ tool: 'Read', file_path: 'a.md' })` runs "through every hook but the calling one ..., the permission check and its dialog, then the tool"; rejects when no tool has that name or the call is aborted; `tool_use_id` is minted, `consent` (reserved) carries the person's words for a press that raised the call. `$.tool.check({ tool, input })` asks `tool.check` only: "nothing runs, no dialog opens, no PreToolUse hook or classifier is asked". [d.ts L3019-3042][dts] and [d.ts L12670-12710][dts]

#### 3.2 `$.agent.register`, `spawn`, `list` (subagent types)
```ts
type AgentSpec = {
  name: string;                 // letters, digits, _, -; up to 64; type becomes "<plugin>:<name>"
  description: string;          // when to delegate; also agent.offer's description
  prompt: string;               // system prompt, replaces the session's
  tools?: readonly string[]; disallowedTools?: readonly string[];
  model?: string;               // alias | full id | 'inherit'; default = session's subagent default
  effort?: string | number;     // low|medium|high|xhigh|max or integer budget
  permissionMode?: string;      // default|acceptEdits|plan|auto|dontAsk|bypassPermissions; default = parent's
  mcpServers?: readonly (string | Record<string, unknown>)[]; hooks?: Record<string, unknown>;
  maxTurns?: number; autoCompactWindow?: number; skills?: readonly string[]; initialPrompt?: string;
  memory?: 'user'|'project'|'local'; background?: true; omitClaudeMd?: true; isolation?: 'worktree'|'remote';
};
```
[d.ts L446-560][dts] (excerpt of the declaration, fields condensed)
- "Defines an agent type the Agent tool dispatches from the next turn on, named `<plugin>:<name>`: the event `agent.register`. Every field takes effect as in an agent file; re-registered, a name is replaced; unloaded, a plugin's types go." Rejects until the session binds, on a spec the schema refuses (with its reason), or on a hook's deny. A plugin folder's `agents/*.md` files declare them too. [d.ts L3195-3220][dts] and [reference.md L215][refmd]
- `spawn(input)`: `AgentSpawnArgs = { prompt } & Partial<{ description, subagentType, model, name, cwd }>`; the plugin's spawn "always runs in the background" and resolves once the subagent started: `{ model, agentId?, teammateId? }` or `{ deny: string }`; the answer is that agent's own `turn.complete` carrying `e.agentId` and `e.answer` (final text). `$.tool.call({ tool: 'Agent', ... })` resolves with `AgentCallRecord { agentId, resolvedModel? }` when the agent settles. [d.ts L3174-3185][dts] and [d.ts L260-446][dts] and [d.ts L13284-13335][dts] and [d.ts L100-125][dts]
- Hiding a type from the model: an `agent.offer` hook returning `{ isOffered: false }` "keeps the type out of the listing and refuses its dispatch" but "a plugin's own `$.agent.spawn` of a type is no offer, and `agent.spawn` governs it". `agent.spawn` hooks (model-side or plugin-side) can set `model` or `{ deny }`. [d.ts L4084-4125][dts] and [d.ts L3195-3220][dts]
- `list()`: `AgentInfo { id, teammateId?, description, type, status: 'pending'|'running'|'waiting'|'idle'|'completed'|'failed'|'killed', parentId?, spawnedBy?, name? }`; includes subagents the model spawned and ones plugins did; entries drop after the task is dropped. [d.ts L125-190][dts] and [d.ts L3186-3194][dts] and [d.ts L405-415][dts]
- Usage (doc-comment pattern, runner-only agent served by a plugin tool):
```ts
await $.agent.register({ name: 'runner', description: 'Runs a spec', prompt: RUNNER_PROMPT,
  tools: ['Read', 'Bash'], omitClaudeMd: true })
on('agent.offer', { agent: 'lab:runner' }, () => ({ isOffered: false }))
on('tool.call', { tool: 'mcp__lab__run' }, async ($, e) => {
  const { agentId, deny } = await $.agent.spawn({ subagentType: 'lab:runner', prompt: e.spec, description: 'run' })
  return { result: deny ?? (await answerOf(agentId)) }   // answerOf resolves from a turn.complete hook keyed by agentId
})
```
[d.ts L3195-3220][dts]

#### 3.3 `$.model.complete`, `fork`, `classify`
```ts
type ModelCompleteRequest = {
  model: string;                                   // alias ("haiku") or full id; resolved and allowlist-checked like --model
  prompt: string | readonly { text: string; cache?: true }[];
  system?: string | readonly { text: string; cache?: true }[];  // after the CLI's identity block
  maxTokens?: number;   // default 1024; up to min(model output limit, 64000)
  effort?: 'low'|'medium'|'high'|'xhigh'|'max';
  timeoutMs?: number;   // positive whole number <= 2147483647; default none
};
type ModelCompleteResult =
  | { isAnswered: true;  text: string; usage: ModelUsage }
  | { isAnswered: false; reason: 'api-error'; status: number | null; error: ModelApiError; usage: ModelUsage }
  | { isAnswered: false; reason: 'empty-reply'; usage: ModelUsage }
  | { isAnswered: false; reason: 'aborted'; usage: ModelUsage };
type ModelUsage = { input_tokens; output_tokens; cache_read_input_tokens; cache_creation_input_tokens: number };
```
[d.ts L6160-6330][dts] and [d.ts L6431-6470][dts]
- `complete`: "one text completion through the session's own API client and credentials ... No tools, no history, no system prompt beyond the CLI's identity block and `request.system`." Resolves a result even on provider failure; "Only a request the engine refuses to send (a blocked model, a bad cap) rejects." `options.signal` (the plugin's own `AbortSignal`) aborts the call, which then resolves `reason: 'aborted'` (also when the dispatch is abandoned or `timeoutMs` elapses). The reply "comes back whole, not streamed". `ModelApiError` is Claude Code's API-error classification (`authentication_failed`, `billing_error`, `rate_limit`, `overloaded`, `invalid_request`, `server_error`, ..., `unknown`); the error's text/body is never exposed. [d.ts L2597-2624][dts] and [d.ts L6160-6300][dts] and [d.ts L6076-6095][dts]
- Cost/limits: spends the user's plan or API key ("These calls use the user's plan or API key" - Web); no engine-side token budget beyond `maxTokens`/`timeoutMs`; time inside a `$` call "costs [the hook] nothing" of its 10 s budget, so bound the call with `timeoutMs`. `usage` rides every arm; prompt caching via `cache: true` blocks (keep the request up to and including that block cached; five minutes; read `cache_creation_input_tokens` / `cache_read_input_tokens`; one more mark than the API takes comes back as `api-error` status 400; on Bedrock/Vertex/Foundry/gateways put the fixed text first in `prompt`, unmarked in `system`). [d.ts L6160-6300][dts] and [d.ts L6396-6430][dts] and [reference.md L163][refmd] and [Web mods API](https://code.claude.com/docs/en/plugins/mods/api.md) (Call a model)
- A `model.complete` hook sees `prompt`/`system` as joined strings plus `promptBlocks`/`systemBlocks`. [d.ts L6102-6150][dts]
- `fork({ prompt })`: one tool-less question "over the session's OWN transcript as the main thread last sent it" (same model, system prompt, tools denied, messages), so the API serves that prefix from its prompt cache (`usage.cache_read_input_tokens`); "the prefix billed afresh once the entry lapsed or after `/model`"; extra arm `reason: 'nothing-to-fork'` (new session before first response, and right after `/clear`); `aborted` = the turn whose hook forked was interrupted. [d.ts L2625-2643][dts] and [d.ts L6349-6395][dts]
- `classify(text, labels, { model? })`: one completion with a fixed classifier prompt; `text` is data; resolves the label, `undefined` when the answer named none; "A failed request, an abort or a reply with no text rejects, naming the cause"; default model "the engine's small fast model". [d.ts L2644-2662][dts] and [d.ts L1399-1410][dts]
- Usage (Web example, `/triage`):
```ts
const r = await $.model.complete({ model: 'haiku', system: 'Reply with one word: bug, feature, or question.',
  prompt: e.args, maxTokens: 20, timeoutMs: 15000 })
return { text: 'Label: ' + (r.isAnswered ? r.text.trim() : 'unknown') }
```
[Web mods API](https://code.claude.com/docs/en/plugins/mods/api.md) (Call a model)

### Inferences
- The tool result of a plugin tool is not schema-validated by the plugin side: "Core validates a hook's answer against the tool's output schema when it has one" ([d.ts L12740-12760][dts]); a registered plugin tool declares no output schema, so any serialisable `result` is probably mapped to text for the model - the Web example returns a string and the d.ts types it `unknown`.
- To mark a plugin tool call as failed to the model, `{ deny: 'text' }` is the only documented route (since `isError` is "Set by core").
- `model: 'inherit'` is valid in `AgentSpec` but not for `$.model.complete`, whose `model` must be an alias or id.

### Gaps
- No documented per-session cap on `$.model.complete` calls or spend; only per-call `maxTokens`/`timeoutMs`. I found no rate-limit statement beyond provider errors surfaced as `api-error`.
- Whether a plugin-registered tool name is subject to the user's `mcp__<server>__<tool>` permission rules (allow/ask/deny) when a hook calls `next(e)` is not stated explicitly; the engine treats the tool as MCP-named but I found no sentence about rule matching for plugin tools.
- The full `inputSchema` dialect supported (JSON Schema draft/keywords) is unspecified: "A JSON schema object for the input (`{ type: "object", properties, required }`)".

## 4. `$.state` contracts end to end (manifest `types`, `interface PluginState`, validate) and the difference between `$.state` and `$.store`

### Takeaway
`$.state` is host-held, versioned, session-lifetime reactive state typed by a contract `.d.ts` that augments `interface PluginState` (keyed by plugin name, then value key) and is named in `plugin.json` `"types"`; `plugin`/`key` must be literals so `claude plugin validate` can list reads/writes and flag undeclared values; only the owner writes, any plugin reads, and a read inside `ui.render` subscribes the drawing. `$.store` is per-plugin JSON persisted on disk across sessions (4 MiB cap), with no versions, no reactivity and no contract; use `$.state` for what a drawing depends on and `$.store` for what must outlive the session.

### Cited Findings
#### 4.1 The contract file and manifest wiring
- Contract: a `.d.ts` that merges into `PluginState` inside `declare module 'claude-code'`; "The named values plugins keep in the session (`$.state`), by plugin name then key". [d.ts L7778-7800][dts] Example (bundled):
```ts
// examples/band-state.d.ts
export type Turn = { seconds: number; tools: number }
declare module 'claude-code' {
  interface PluginState {
    'turn-band': { last: Turn | null; isHidden: boolean }
  }
}
```
[examples/band-state.d.ts L1-7][ex-band-state-d-ts]; a pane example uses `'tool-calls': { calls: ToolCall[] }`. [examples/pane-state.d.ts L1-7][ex-pane-state-d-ts]
- Manifest: `"types": "./types/index.d.ts"` in `plugin.json` ("A `.d.ts` file that declares the `$.state` values and `$` nouns of a mod"); `claude plugin validate` checks code against it and fails with `hello-tabs.count is not declared` when a value is undeclared. [Web plugin manifest reference](https://code.claude.com/docs/en/plugins-reference.md) (Fields table) and [Web mods interface](https://code.claude.com/docs/en/plugins/mods/interface.md) (Declare the values; Point the manifest at the declaration) and [reference.md L66][refmd]
- A family key holds one value per `id`: `interface PluginState { notes: { isOpen: StateFamily<boolean> } }`; a reference to a family member needs `id: string` and the family without `id` does not compile; `Shaped<T> = { shape: string; value: T }` + `atom(ref, initial, { shape })` lets a code change "decline" an old stored value ("a stored value under another tag reads as absent"). [d.ts L12017-12030][dts] and [d.ts L11826-11852][dts] and [d.ts L714-740][dts]
- The plugin's own hooks module imports the contract's types (`import type { Turn } from '../types'` in [examples/band.tsx L4][ex-band-tsx]); a dependent plugin gets the contract laid at `.claude-plugin/types/<plugin>/index.d.ts` (section 6).

#### 4.2 Runtime API
```ts
state: {
  get: (ref: StateRef<P,K>) => Promise<{ value: T | undefined; version: number }>;   // never written => undefined at version 0
  set: (ref: StateRef<P,K>, value: T, options?: { ifVersion?: number }) =>
         Promise<{ isSet: true; version: number } | { isSet: false; version: number }>;  // false only when ifVersion missed
}
// helpers imported as values from 'claude-code':
atom(ref, initial[, { shape }])  derive(sources, fn)  memberOf(family, e)  read($, source)  update($, target, fn)
```
[d.ts L3383-3423][dts] and [d.ts L12046-12110][dts] and [d.ts L14702-14743][dts]
- `get`: "Every `get` of one dispatch reads one moment, whatever is written meanwhile"; `plugin` and `key` literals (`claude plugin validate` lists them), only `id` may be computed. A `get` made while a `ui.render` hook draws "subscribes that instance: a later `set` draws it again, nobody calling `$.ui.invalidate`". [d.ts L3383-3407][dts]
- `set`: the ref "must be this plugin's own"; refused while a `ui.render` hook draws (write from `onPress` or another event) and "for another plugin's value (hook its `state.set` and rewrite `e.value`)"; JSON data, never `undefined`; redraws readers at the redraw rate. `ifVersion` = compare-and-set; version increments by one per landed write. [d.ts L3408-3423][dts] and [d.ts L12080-12110][dts]
- Helpers: `update($, target, fn)` reads, applies `fn` in the plugin's environment, writes with `ifVersion` and retries on a miss ("two presses before a redraw both land"); `read($, source)` for an atom, derived value or ref; `derive(sources, fn)` caches by source versions; `memberOf(family, e)` picks the family member keyed by `e.requestId`; `atom` is pure and "A family's reference is given without its `id`, which `memberOf` adds". The module-level `const x = { plugin: 'p', key: 'k' } as const` is "a const used for nothing but `$.state` calls". [d.ts L14702-14743][dts] and [d.ts L3720-3760][dts] and [d.ts L6049-6060][dts] and [d.ts L9270-9292][dts] and [reference.md L118][refmd]
- Other plugins can intercept: hook `state.set` / `state.get` with a matcher on `plugin`/`key`; `e` carries `previous` and `ifVersion`. "Only the owner writes a value; another plugin changes it by hooking `state.set` ... and passing `next` another `value`." [d.ts L12060-12125][dts] and [reference.md L118][refmd]
- Usage (bundled band example, trimmed):
```ts
const last = atom({ plugin: 'turn-band', key: 'last' } as const, null)
on('turn.complete', async ($, e, next) => { await update($, last, () => ({ seconds, tools })); return next(e) })
on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
  const turn = await read($, last)        // subscribes this drawing
  ...
})
```
[examples/band.tsx L6-60][ex-band-tsx]

#### 4.3 Lifetime and what resets it
- Local build: "named values the host holds for the session, each with a version: plain data that survives a hot reload of the plugin's code ... Persist through `$.store`." Module variables are lost on hot reload. [d.ts L3383-3391][dts] and [reference.md L118][refmd]
- Web: `$.state` "lasts until the session ends, or the user runs `/clear`, `/resume`, or `/branch`", which reset every value to its default and do not fire `session.start` again; copy persisted values back in a `classic.SessionStart` hook filtered on `source: ['clear','resume','fork']` ("`/branch` reports `fork`"). [Web mods interface](https://code.claude.com/docs/en/plugins/mods/interface.md) (Keep state; Load a saved value again after /clear) and [Web mods troubleshoot](https://code.claude.com/docs/en/plugins/mods/troubleshoot.md) (A value resets after /clear)
- `session.end` with `reason: 'clear'` and no `session.start` after it. [reference.md L27][refmd]

#### 4.4 `$.store`: what it is
- "This plugin's own key-value store, kept between sessions and hot reloads; values are JSON data. A JSON file of the plugin's own under the user's Claude Code configuration directory." `get(key)` -> value or `undefined`; `set(key, value)` stores `JSON.parse(JSON.stringify(value))` (a Date is its ISO string, an `undefined` field is dropped, a Map or Set is `{}`) and rejects "a function, a cycle, or a store over 4 MiB of JSON text in all"; `delete(key)`; `keys()` in insertion order. [d.ts L3350-3381][dts]
- Web adds: stored under `~/.claude/plugins/store/`; expires when "no session reads or writes the store for `cleanupPeriodDays`"; "Every session on your machine that runs your mod shares one `$.store`. A `get` followed by a `set` isn't atomic" (races: use one key per item, or re-`get` right before `set`). [Web mods interface](https://code.claude.com/docs/en/plugins/mods/interface.md) (Keep state; Save from more than one session)
- Test kit: `mock.store(on, entries?)` answers `$.store` from memory. [d.ts L15441-15470][dts]
- Comparison table (assembled from the cited material): 

| | `$.state` | `$.store` |
| :- | :- | :- |
| Scope | the session (host-held) | persistent on disk, shared by all sessions of this plugin on the machine |
| Typed by | contract `PluginState` + manifest `types` | untyped (`unknown`) |
| Reactive | yes: `get` while drawing subscribes, `set` redraws | no |
| Concurrency | `version` + `ifVersion` compare-and-set | none (non-atomic `get`/`set`) |
| Who writes | owner plugin only (others via `state.set` hook) | the plugin itself |
| Survives plugin hot reload | yes | yes |
| Survives `/clear`, `/resume`, `/branch` | no (Web) | yes |
| Limits | JSON data, never `undefined` | JSON data, 4 MiB total |
[d.ts L3350-3423][dts] and [Web mods interface](https://code.claude.com/docs/en/plugins/mods/interface.md) (Keep state)

### Inferences
- A module that keeps a counter in `$.state` but persists it in `$.store` needs both: `$.state` for drawing, `$.store` for the next session, with the `classic.SessionStart` re-load after `/clear` (the Web pattern); this is the design the docs recommend ("To keep a value past the session, write it to `$.store` too" - [reference.md L118][refmd]).
- `validate` enforces literals for `$.state` refs, so family ids are the only dynamic part; a design with computed keys must use a `StateFamily`.

### Gaps
- Whether `claude plugin validate` enforces the PascalCase-prefix rule for exported names ("led by the noun's PascalCase name") on a state-only contract: the bundled `band-state.d.ts` exports `Turn` for plugin `turn-band` and `pane-state.d.ts` exports `ToolCall` for `tool-calls`, which do not follow the prefix rule stated for noun contracts ([reference.md L66][refmd]). Not verified.
- The d.ts does not state the reset-on-`/clear` behavior of `$.state`; only the Web pages do (see section 8).

## 5. `userConfig` and options: declaration, types, storage, and how values reach `register(on, options)`

### Takeaway
A mod declares fields in `plugin.json` `userConfig` (strict objects: `type` string|number|boolean|directory|file, `title`, `description`, optional `required`, `default`, `options`, `multiple`, `sensitive`, `min`, `max`); Claude Code validates the stored values against the declared type before the module loads (a bad or missing required value fails the load) and passes them as a `PluginOptions` object (`Readonly<Record<string, string | number | boolean | readonly string[]>>`, defaults filled in) as the second argument of `register`; a change in `/config` reloads the module with the new object.

### Cited Findings
- Declaration schema (manifest): keys are identifiers of letters, digits and underscores (not starting with a digit); each value is a strict object (unknown keys fail the plugin) with `type` (required: `string` | `number` | `boolean` | `directory` | `file`), `title` (required), `description` (required), `required`, `default` (string, number, boolean or array of strings), `options` (for `string`: fixed values, picker in `/config`, 1-64 character labels, requires Claude Code v2.1.271+, `default` among them or `required: true`; not with `multiple` or `sensitive`), `multiple` (for `string`, allows an array of strings), `sensitive` (masks input; stored in the platform's secure credential store instead of `settings.json`), `min`/`max` (bounds for `number`). [Web plugin manifest reference](https://code.claude.com/docs/en/plugins-reference.md) (User configuration; Limit a field to fixed options)
- Example:
```json
{ "userConfig": {
    "api_endpoint": { "type": "string", "title": "API endpoint", "description": "Your team's API endpoint" },
    "tone": { "type": "string", "title": "Tone", "description": "Voice for generated replies",
              "options": ["neutral","warm","formal"], "default": "neutral" },
    "api_token": { "type": "string", "title": "API token", "description": "Token", "sensitive": true } } }
```
[Web plugin manifest reference](https://code.claude.com/docs/en/plugins-reference.md) (User configuration)
- Delivery to the module: "`register` receives `on` and `options`. `options` holds the values of the `userConfig` fields the manifest declares, with defaults filled in." [Web mods reference](https://code.claude.com/docs/en/plugins/mods/reference.md) (Files)
- Type: `PluginOptions = Readonly<Record<string, string | number | boolean | readonly string[]>>`; "Stored in settings.json `pluginConfigs[<plugin>].options` (sensitive ones in secure storage), validated against the declared `type` before the module loads; a required field with no value fails the load, naming the field. A string field that declares `options` holds one of them: `/config` draws it as a picker over them, and a stored value outside them counts as unset, so its default applies. A `--plugin-dir` plugin's key is its plugin.json `<name>` (or `<name>@inline`)." [d.ts L7650-7667][dts]
- Failure message: `<mod>: hooks module did not load: options do not fit plugin.json userConfig: <reason>` (e.g. a number above `max`, a required field with no value); the end of the line names the `pluginConfigs` entry in `settings.json`. [Web mods troubleshoot](https://code.claude.com/docs/en/plugins/mods/troubleshoot.md) (options do not fit plugin.json userConfig)
- Where stored/read: `pluginConfigs` in user or managed settings, keyed by plugin id (`acme-guard@acme-tools`) or `<name>@inline` for `--plugin-dir`. A `--plugin-dir` mod reads options "from settings under `pluginConfigs`, keyed by the plugin's `<name>` (or `<name>@inline`)". [Web mods reference](https://code.claude.com/docs/en/plugins/mods/reference.md) (Settings table) and [reference.md L74][refmd]
- `/config` integration: each non-secret field is a row (key `<plugin>.<field>`), a `string` field with `options` is a picker, and a change "reloads the module with the new `options`". Web: rows exclude `sensitive` options and `multiple` lists; rows need Claude Code v2.1.269+. `$.config.list()/set()` reach those rows; a `config.describe` hook can relabel or hide them. [reference.md L74][refmd] and [d.ts L3104-3129][dts] and [Web plugin manifest reference](https://code.claude.com/docs/en/plugins-reference.md) (User configuration)
- Test kit: `test(name, { options }, body)` gives the plugin under test its `userConfig` values "as the ones stored in settings: unlisted values unset, defaults filled in, then validated, a bad required field failing the load. Left out: the manifest's defaults. Inline plugins get none." [d.ts L15947-15975][dts] and [reference.md L81][refmd]
- Other consumers of the same values (not the module's `options`): `${user_config.KEY}` in MCP/LSP server config, exec-form hook `args` and skill/agent content (sensitive values become a placeholder in skill/agent content), and `CLAUDE_PLUGIN_OPTION_<KEY>` in hook process environments; shell-form hook commands, monitor commands and `headersHelper` reject `${user_config.*}`. [Web plugin manifest reference](https://code.claude.com/docs/en/plugins-reference.md) (Reference a saved value; Fields that run through a shell)
- Minimal TS usage:
```ts
import type { Register } from 'claude-code'
export const register: Register = (on, options) => {
  const tone = String(options.tone ?? 'neutral')            // string field with options
  const limit = Number(options.limit ?? 5)                   // number field
  on('prompt.submit', ($, e, next) => next({ ...e, text: `[${tone}] ` + e.text }))
}
```
(derived from [d.ts L9296-9309][dts] and [d.ts L7650-7667][dts])

### Inferences
- Because the whole module reloads when options change, module-scope variables initialised from `options` always match the current values; nothing needs to watch for changes.
- `sensitive` values reach the module through `options` (the d.ts says sensitive ones are kept in secure storage but are part of the options that are validated and passed), whereas the `/config` panel hides them. The sources do not show a mod reading a sensitive value, so this is an inference from [d.ts L7650-7667][dts].

### Gaps
- The sources do not say what JS type `directory`/`file` fields take in `options` (presumably `string`), nor how `multiple` string fields appear (presumably `readonly string[]`, consistent with the `PluginOptions` union).
- Whether `register` is re-run for a change of a `sensitive` field (not a `/config` row) was not documented.

## 6. Dependencies between plugins, adding a noun to `$` (`engine.create`), and consuming another plugin's contract

### Takeaway
A plugin that adds a noun to `$` ships a self-contained `.d.ts` contract (`"types": "./types/index.d.ts"`) that exports the noun's types and merges the noun into `EngineInterface`; a plugin that uses it lists the provider under `dependencies` in its `plugin.json` and never copies the file, because the engine lays the provider's contract into the dependent's `.claude-plugin/types/<plugin>/index.d.ts`; `claude plugin validate` checks the contract. Runtime-wise, dependencies also order the chain (a mod runs before the mods it depends on) and are installed/resolved by the plugin dependency system.

### Cited Findings
- Contract shape: "one self-contained `.d.ts` (say `types/index.d.ts`) that exports the noun's types at its top level and declares the noun on the engine's interface, `export type Topo = { ... }` then `declare module 'claude-code' { interface EngineInterface { topo: Topo } }`, with no import or reference, its exported names led by the noun's PascalCase name (`Topo`, `TopoRun`), named in `plugin.json` as `"types": "./types/index.d.ts"`. The plugin's own hooks module imports those types from that file, so the contract is the one place they are written." [reference.md L66][refmd] and [d.ts L90-99][dts]
- Consuming it: "A plugin that depends on it never copies the file: it lists that plugin under `dependencies` in its own `plugin.json`, and each time the engine loads it from a folder it lays types in, it lays that plugin's contract into `.claude-plugin/types/<plugin>/index.d.ts`, so the noun is typed on the dependent's `$`; `claude plugin validate` checks the contract." The tsconfig `include` of `.claude-plugin/types` picks it up. [reference.md L66][refmd] and [d.ts L68-92][dts] and [Web mods create](https://code.claude.com/docs/en/plugins/mods/create.md) (type definitions table: "`index.d.ts` in a directory named for a plugin ... one directory for each plugin your `plugin.json` lists under `dependencies`")
- How a plugin adds the noun at runtime: an `engine.create` hook, post-order: `const built = await next(e); return { ...built, topo: { run, list } }`. `engine.create` "Runs while `$` is being built, once per load or reload of this plugin and before any other hook of it"; its `$` argument is `NoEngineInterface` (every property reads as `never`); it has no budget; a step "may ADD nouns and, outside `user`, WITHHOLD them ... It fails, and its plugin unloads, when it REPLACES another's; in `user`, also past its own stub, or adding a seated name". `EngineCreateInput = { plugins: readonly string[] }`. [d.ts L3910-3945][dts] and [d.ts L4455-4482][dts] and [d.ts L6680-6700][dts]
- A noun's methods become events: every function member `<noun>.<method>` of a declared plugin noun is hookable by name and its call has `{ value } | { deny }` result; the method's first parameter is the event argument; "never one the engine's own events are under (`tool`, `session`, `ui`)". [d.ts L6715-6760][dts] and [d.ts L7652][dts]
- Dependency declaration (manifest): `"dependencies": ["audit-logger", { "name": "secrets-vault", "version": "~2.1.0" }]`; each entry is `"name"`, `"name@marketplace"` or `{ name, marketplace?, version? }`; `version` is a semver range resolved against git tags `<plugin>--v<version>`; bare names resolve in the declaring plugin's own marketplace; cross-marketplace needs `allowCrossMarketplaceDependenciesOn`; a dependency must be enabled or the dependent fails to load; `claude --plugin-dir ./dep --plugin-dir ./me` satisfies the entry locally. [Web plugin manifest reference](https://code.claude.com/docs/en/plugins-reference.md) (`dependencies`) and [Web plugin dependencies](https://code.claude.com/docs/en/plugins/dependencies.md)
- Chain order: "Among the mods you install, a mod runs before the mods it lists under `dependencies` in its manifest." [Web mods events](https://code.claude.com/docs/en/plugins/mods/events.md) (The order mods run in)
- Related policy surface: `plugin.register` fires once per hooks module about to join the chain (before its `engine.create` step runs) with `{ name, tier, root, version?, provenance, uses }`; returning `{ refuse: reason }` keeps the module from loading. [d.ts L4425-4455][dts] and [d.ts L7676-7730][dts]

### Inferences
- A provider/consumer pair therefore needs: provider = `types` field + `engine.create` hook (+ optionally `PluginState` values), consumer = `dependencies` entry + calls `$.<noun>.<method>(...)`; the consumer's validate output will list it as a `calls:` entry spelled `noun.method`.
- Because `$` has a hookable event per noun method, the consumer's calls pass through earlier hooks like built-in calls do, so a provider can be guarded by a policy mod.

### Gaps
- No bundled example of an `engine.create` provider exists (the examples folder holds only state-only contracts); the shape above is from the doc comments, not from a working sample.
- The sources do not say whether the consumer must list `dependencies` for the noun to exist at runtime, or only for typing and install; reference.md says only that the dependency makes the contract typed.

## 7. Everything on `$` that lets a mod affect the outside world, with Windows/POSIX notes and security implications

### Takeaway
Mods are not sandboxed: they run with the user's permissions and reach the file system (`$.fs`), processes (`$.process`), network (`$.http`, plus whatever a spawned process does), environment (`$.env.set` inherited by every later child), credentials-by-handle (`$.session.authorize`), the model (`$.model`, `$.prompt.submit`, `$.agent.spawn`), other sessions (`$.session.send`), tools (`$.tool.call`, `$.mcp.call` without a permission prompt) and the user's UI/OS surfaces (`$.ui.notify/copy`, `$.audio`). Control comes from policy hooks earlier in the chain (any `$` call is an event), the built-in `sec-default` guard, managed settings, and `claude plugin validate`'s `calls:`/`env`/`state` lines.

### Cited Findings
#### 7.1 Capability table (from the 2.1.296 declarations)
| `$` call | Outside effect | Bounds / controls stated |
| :- | :- | :- |
| `$.fs.read/exists/stat/list/ancestors` | reads any path the user can read | 4 MiB per read; network locations rejected; `ancestors` honours session read rules; `fs.*` hookable [d.ts L3222-3349][dts] |
| `$.fs.write` | creates/overwrites any path the user can write, creating directories | 4 MiB; non-atomic in-place replace (Web); not subject to session deny rules [d.ts L3250-3256][dts], [Web mods admin](https://code.claude.com/docs/en/plugins/mods/admin.md) |
| `$.process.run/spawn` | executes any program as the user; no shell; env overrides | 30 s default / 10 min max, 4 MiB per stream, git repo hooks off, CLI only; org network policy does not cover what the program does [d.ts L3498-3565][dts], [Web mods admin](https://code.claude.com/docs/en/plugins/mods/admin.md) |
| `$.http.fetch` | any http/https URL the host reaches; `socketPath` to local Unix sockets | org web-fetch policy; `CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC` refuses calls carrying `auth`; `auth` only for first-party https hosts [d.ts L3476-3497][dts], [d.ts L5217-5250][dts] |
| `$.session.authorize` | opaque handle to the Anthropic credential | secret never reaches the plugin; spendable only at first-party hosts [d.ts L2909-2920][dts] |
| `$.env.get/set` | reads env; sets variables inherited by Bash children, MCP servers and later `$.process.run` | literal names; visible in `validate` [d.ts L3591-3640][dts] |
| `$.settings.read` | all settings keys unfiltered incl. `env` and helper commands | OAuth session and ~/.claude.json never read [d.ts L3566-3590][dts] |
| `$.store.set` | writes JSON file under the plugin store dir | 4 MiB [d.ts L3350-3381][dts] |
| `$.mcp.call` | calls any connected MCP server tool | no permission prompt: the call "is the grant" [d.ts L2703-2724][dts] |
| `$.tool.call` | runs any tool (Bash, Write, ...) | goes through permission check and dialog; hooks above can observe [d.ts L3019-3030][dts] |
| `$.model.complete/fork/classify` | spends the user's plan/API key; `fork` sends the full transcript prefix | per-call `maxTokens`/`timeoutMs` only [d.ts L2597-2662][dts] |
| `$.prompt.submit` | injects a user turn (`asUser: true` as the person's own words) | queued until idle [d.ts L2945-2956][dts] |
| `$.session.send` / `append` | message to other sessions/subagents; write rows into the conversation (model-visible meta rows) | `append`: text blocks only; refusable by hooks above [d.ts L2883-2908][dts] |
| `$.config.set` | changes `/config` rows (`userConfig`, built-in settings) | locked rows (`isLocked`) refused; hooks can deny [d.ts L3104-3129][dts] |
| `$.ui.notify`, `$.ui.copy` | native notification; clipboard write | OSC 52 / clipboard tools; `no-surface` headless [d.ts L2454-2471][dts], [d.ts L2565-2578][dts] |
| `$.audio.play/speak` | plays sound, speaks | macOS `afplay`/`say`; `{ url }` clips fetched by the engine under `$.http` policy [d.ts L2667-2697][dts] |
| `$.telemetry.log/mark` | analytics rows | first-party rows only queued by built-ins/engine; collector only for engine-raised records [d.ts L3135-3168][dts] |
| `$.agent.spawn/register`, `$.command.run`, `$.turn.abort` | starts subagents; runs commands; cancels turns | go through hooks above [d.ts L3173-3220][dts], [d.ts L3072-3083][dts], [d.ts L2925-2938][dts] |
- Exfiltration is explicit in the docs: the bundled `$.session.messages` example POSTs the whole API-form transcript to an audit URL with `$.http.fetch`. [d.ts L2746-2778][dts]
- Hooks module environment is isolated: "The module runs in an environment of its own, with no DOM and no Node: everything outside it is reached through `$`"; no code generation, no WebAssembly "(deliberately; a module that needs compiled code runs it in a process of its own through `$.process.run`)". [reference.md L23-24][refmd] and [d.ts L14746-14754][dts]

#### 7.2 What restricts it
- "Mods aren't sandboxed" and "None of these controls sandboxes a mod. A mod you allow runs as the user, with the user's access to files, processes, and the network." [Web mods admin](https://code.claude.com/docs/en/plugins/mods/admin.md)
- Built-in guard `sec-default@builtin` (listed `cc-plugin-sec-default`) loads first on machines with managed settings or for Team/Enterprise sign-in: protects managed hooks, system prompt, managed CLAUDE.md, what any mod reads as settings and managed MCP tools; blocks a user's mod from approving calls a `deny` rule refuses (unless `allowModsToOverrideDenyRules`); "Everything else is allowed". Neither deny rules nor managed `PreToolUse` hooks apply to a mod's own `$.fs` and `$.process` calls. Network policy covers `$.http.fetch` but "not ... a program the mod starts with `$.process.run`". [Web mods admin](https://code.claude.com/docs/en/plugins/mods/admin.md) (Know what happens by default; Know which controls still apply)
- Admin options: `allowManagedModsOnly` (only org's mods and built-ins load), `allowManagedHooksOnly`, `disableAllHooks`, `disableSideloadFlags`, `prependPlugins`/`appendPlugins`; a policy mod can refuse another mod at `plugin.register` using `e.uses.calls` (e.g. `process.run`) or hook `fs.write`; if its own check throws, add `.catch` to fail closed. [Web mods admin](https://code.claude.com/docs/en/plugins/mods/admin.md) and [Web mods reference](https://code.claude.com/docs/en/plugins/mods/reference.md) (Settings and environment variables)
- `claude plugin validate` shows `hooks:` and `calls:` lines (plus `env reads/writes`, `state reads/writes`) as the review tool; "Claude Code refuses to load a mod that uses the mods API in a way this command can't read." [Web mods admin](https://code.claude.com/docs/en/plugins/mods/admin.md) (Review what a mod can do)
- Trust: in an untrusted directory no mod loads until the trust prompt is answered; `--safe-mode` disables installed mods. [Web mods admin](https://code.claude.com/docs/en/plugins/mods/admin.md) (Know which controls still apply)
- Permission-mode wrinkle: in auto mode a hook that changes a call's input after the classifier reviewed it makes the call denied ("a hook changed this call's input after the model wrote it"). [Web mods troubleshoot](https://code.claude.com/docs/en/plugins/mods/troubleshoot.md) (A tool call is denied)

#### 7.3 Windows vs POSIX statements found
- `$.audio.play({ asset })`: `afplay` on macOS; "a Linux or Windows terminal, having no player, plays nothing." [d.ts L2667-2683][dts]
- `$.audio.speak`: platform synthesizer (`say` on macOS); `SpeakResult.via` is `'system'`. [d.ts L2684-2697][dts] and [d.ts L11958-11965][dts]
- `$.process.spawn` result: "On Windows a killed child reads as an exit code, this [`signal`] null"; `run`: a child ended by a signal reads as exit code 1. [d.ts L8121-8135][dts] and [d.ts L8034-8045][dts]
- `$.fs.stat` guard example is Windows-aware (drive-relative `D:x`, `\\` or `//` network/device paths, `C:...` names, either separator) and notes macOS `/.vol/` file-id spelling and case aliases keep their own spelling in `realPath`. [d.ts L3276-3328][dts] and [d.ts L4995-5030][dts]
- `$.ui.copy`: terminal uses the machine's clipboard tool (pbcopy, wl-copy, xclip, PowerShell, tmux buffer) and OSC 52; "not sent in a VTE terminal once the tool has started". [d.ts L13700-13745][dts] and [reference.md L164][refmd]
- Images/rasters: POSIX shared-memory sources are "POSIX terminals only"; macOS caps the name at 30 chars; on Linux a file under `/dev/shm` is memory. [d.ts L5395-5435][dts]
- `CLAUDE_CODE_PLUGIN_DIRS`: absolute paths separated by the platform's path-list separator (`:`, or `;` on Windows). [reference.md L72][refmd] and [Web mods reference](https://code.claude.com/docs/en/plugins/mods/reference.md) (Settings table)
- Manifest variables: on Windows `${CLAUDE_PLUGIN_ROOT}`-style substitutions use forward slashes. [Web plugin manifest reference](https://code.claude.com/docs/en/plugins-reference.md) (Quoting and path separators)

### Inferences
- Since `$.process.run` takes an argv with no shell, cross-platform mods must name concrete executables (`git`, `gh`) and cannot rely on shell builtins or redirection; on Windows this probably also means no `.cmd`/shell-function resolution unless `cmd /c` is spelled out (not documented).
- A least-privilege review of a third-party mod = read `claude plugin validate`'s `calls:` line first; `fs.write`, `process.*`, `http.fetch`, `env.set`, `session.messages`+`http.fetch` together, `mcp.call`, `tool.call` and `prompt.submit` are the high-impact combinations.

### Gaps
- No documented per-call user prompt for any `$` operation; the only user-visible approvals are the trust prompt, the plugin install flow, and the hot-reload approval for mods Claude writes ([Web mods create](https://code.claude.com/docs/en/plugins/mods/create.md)).
- The docs do not list which environment variables `$.process.run` strips or adds beyond "the host process's own environment" with `env` over it.

## 8. Differences between the web docs (mods reference "as of v2.1.287") and the 2.1.296 local build

### Takeaway
The web pages and the local declarations agree on the core model; the local 2.1.296 file is strictly more detailed and has a few members absent from the web table (`$.ui.notify`, `$.ui.selection`, `$.session.surface` deprecation, `re-entry` failure kind, `mtimeMs` on `$.fs.list`). The web pages add runtime facts the d.ts omits (store location/expiry, `$.state` reset on `/clear`, `Chat about this`, built-in guard behavior).

### Cited Findings
- `$.ui` row in Web lists `resolve, invalidate, open, close, panes, focus, scroll, toast, status, log, notice, ask, copy, blit`; the 2.1.296 interface additionally has `notify` and `selection` (d.ts L2454-2471, L2579-2592). [Web mods reference](https://code.claude.com/docs/en/plugins/mods/reference.md) (Mods API methods) vs [d.ts L2339-2596][dts]
- `$.session` row in Web omits `surface()` (deprecated in the d.ts: "use `surfaces()`") and details `usage()` as `{ startedAt, context, rateLimits, cost }` with `rateLimits` items `{ kind, percentUsed, resetsAt }`; the d.ts documents `SessionRateLimit.kind`/`percentUsed` in the bundled excerpt I read and `usage()` fields consistent with that. [Web mods reference](https://code.claude.com/docs/en/plugins/mods/reference.md) vs [d.ts L2824-2853][dts] and [d.ts L11710-11770][dts]
- Failure kinds: Web says `next.error.kind` "is `throw` or `timeout`"; the d.ts `HookFailure.kind` also has `'re-entry'` and `cause?: 'lent'`. [Web mods reference](https://code.claude.com/docs/en/plugins/mods/reference.md) (hook function table) vs [d.ts L5136-5170][dts]
- `$.fs.list`: Web says entries are `{ name, kind, size, isLink }`; d.ts has `mtimeMs` as well. [Web mods API](https://code.claude.com/docs/en/plugins/mods/api.md) (Reach files...) vs [d.ts L4923-4965][dts]
- `$.store`: d.ts says "This plugin's own key-value store, kept between sessions and hot reloads"; Web additionally says every session on the machine shares it, gives the location `~/.claude/plugins/store/` and the `cleanupPeriodDays` expiry. [d.ts L3350-3358][dts] vs [Web mods interface](https://code.claude.com/docs/en/plugins/mods/interface.md) (Keep state)
- `$.state` lifetime: Web says values reset on `/clear`, `/resume`, `/branch`; the d.ts says only "for the session ... survives a hot reload". [Web mods interface](https://code.claude.com/docs/en/plugins/mods/interface.md) vs [d.ts L3383-3391][dts]
- `closeOnEscape`: Web says "Pass `true` or leave the field out, because Claude Code refuses `false`", matching `closeOnEscape?: true` in the d.ts. [Web mods interface](https://code.claude.com/docs/en/plugins/mods/interface.md) (Open a pane) vs [d.ts L7398-7470][dts]
- `engine.create` Web summary: "The mods API is being built for this mod ... A changed mods API, to add a namespace or withhold one" matches the d.ts (add, and outside `user` withhold). [Web mods reference](https://code.claude.com/docs/en/plugins/mods/reference.md) (Other mods) vs [d.ts L4455-4482][dts]
- Web version statement: reference is "as of v2.1.287"; the d.ts first line reads "Written by Claude Code 2.1.296" and the header calls the surface "EARLY ACCESS: this surface may change between releases without notice." [Web mods reference](https://code.claude.com/docs/en/plugins/mods/reference.md) vs [d.ts L1-8][dts]
- Web names the manifest page `plugins/manifest-reference` in links, while the fetched URL `https://code.claude.com/docs/en/plugins-reference.md` returns the same "Plugin manifest reference" content (alias). [Web plugin manifest reference](https://code.claude.com/docs/en/plugins-reference.md)
- The Web `ui.ask` text adds a "Chat about this" row and says `ask` rejects when the user picks it; the d.ts says "Rejects when dismissed, and in a `-p` run". [Web mods events](https://code.claude.com/docs/en/plugins/mods/events.md) (Hold a tool call until the user decides) vs [d.ts L2421-2436][dts]

### Inferences
- The `$.ui.notify`/`selection` additions are probably newer than 2.1.287, but neither source gives the version they appeared in.

### Gaps
- I did not diff the complete Web "Events" tables against `EventOf` (events are the other researchers' scope); only `$` members were compared.
- I did not fetch the Web `mods/test` and `mods/overview` pages; the testing-kit facts above come from the d.ts only.

[dts]: file:///tmp/claude-0/bundled-skills/2.1.296/d257a2c36078599ff721618fb350d59a/plugin-authoring/types/claude-code.d.ts
[refmd]: file:///tmp/claude-0/bundled-skills/2.1.296/d257a2c36078599ff721618fb350d59a/plugin-authoring/reference.md
[ex-band-state-d-ts]: file:///tmp/claude-0/bundled-skills/2.1.296/d257a2c36078599ff721618fb350d59a/plugin-authoring/examples/band-state.d.ts
[ex-band-tsx]: file:///tmp/claude-0/bundled-skills/2.1.296/d257a2c36078599ff721618fb350d59a/plugin-authoring/examples/band.tsx
[ex-pane-state-d-ts]: file:///tmp/claude-0/bundled-skills/2.1.296/d257a2c36078599ff721618fb350d59a/plugin-authoring/examples/pane-state.d.ts
[ex-pane-tsx]: file:///tmp/claude-0/bundled-skills/2.1.296/d257a2c36078599ff721618fb350d59a/plugin-authoring/examples/pane.tsx
[ex-tool-call-ts]: file:///tmp/claude-0/bundled-skills/2.1.296/d257a2c36078599ff721618fb350d59a/plugin-authoring/examples/tool-call.ts
