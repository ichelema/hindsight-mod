# Mod TypeScript per Claude Code - Official documentation notes

Track: official online documentation (file 01). State as of 2026-10-10. Mods were introduced on 2026-10-01 with Claude Code v2.1.287; later changes are noted per feature up to v2.1.295 (docs and changelog) and build 2.1.296 (bundled skill).

Reading conventions for the agent that uses these notes:

- `[docs-verified]` means the claim was read on the cited page. Every page was fetched through its `.md` variant, but the URLs below omit `.md`.
- `[docs-verified: skill 2.1.296 local]` means it was read in the `plugin-authoring` skill bundled with Claude Code 2.1.296. That skill is not an online page. Its local path is `/tmp/claude-0/bundled-skills/2.1.296/9b1b56660edd620b8ab652eba8da7e6b/plugin-authoring/` (`reference.md`, `examples/`, `types/claude-code.d.ts`).
- `[docs-verified: repo]` means it was read in the public `anthropics/claude-code` repository (raw files). `[docs-verified: changelog]` means it was read in its CHANGELOG.md.
- `[inferred]` means my own deduction. Never treat it as documented.
- Base URL for docs pages is `https://code.claude.com/docs/en/`. Prose is paraphrased. Every API name, file name, field, command and error message is exact.
- Per instructions, nothing was written under `/root/.claude/dev-mods` and nothing was installed globally.

---

## KQ1 - Which exact pages exist under https://code.claude.com/docs/en/plugins/mods/, and what does each cover?

### Takeaway

The mods section is exactly ten pages: overview, create, reference, interface, gallery, events, api, test, troubleshoot and admin. They were enumerated from the llms.txt index and each was read in full through its `.md` variant. There is no separate mods page for plugin layout, manifest or marketplaces. Those live on the ordinary plugin pages (see KQ4).

### Cited Findings

#### The ten mods pages [docs-verified]

Index: [llms.txt](https://code.claude.com/docs/llms.txt). The "Title" column is the page title as llms.txt lists it.

| # | URL | Title | What the page contains |
| :- | :- | :- | :- |
| 1 | [plugins/mods/overview](https://code.claude.com/docs/en/plugins/mods/overview) | Mods overview | Definition of a mod; "What a mod can do"; get a mod (ask Claude, install, sample mods); trust (what a mod can reach, `claude plugin validate` to list hooks and calls); turn mods on/off; `/plugin` "mods active" line; the three-file anatomy plus a complete `register.js`; observe/rewrite/answer; "Where mods run" table; comparison table (mod vs settings hook vs skill vs MCP); table of built-in mods; links to built-in mod sources |
| 2 | [plugins/mods/create](https://code.claude.com/docs/en/plugins/mods/create) | Create a mod | "Ask Claude for a mod" (the `plugin-authoring` skill, `~/.claude/dev-mods/<session id>/`, hot-reload approval, `cleanupPeriodDays`); tutorial that builds `first-mod` (`plugin.json`, `hooks/hooks.json`, `hooks/register.js`, `--plugin-dir`, `/tally`); how the three hook arguments work; generated type files in `.claude-plugin/types/`; `claude plugin validate` and its static-analysis rules; `claude plugin test`; "Share your mod" |
| 3 | [plugins/mods/reference](https://code.claude.com/docs/en/plugins/mods/reference) | Mods reference | Files table; the hook function (`on`, `$`, `e`, `next` and its properties); every event with when it fires and what a hook can return; table of `$` namespaces and methods; render sites; elements by surface; limits; settings and environment variables; commands |
| 4 | [plugins/mods/interface](https://code.claude.com/docs/en/plugins/mods/interface) | Draw in the interface with a mod | `hello-tabs` pane tutorial; Pane vs band above the prompt; changing what Claude Code already draws (change a detail / replace / leave alone); `$.ui.open` fields; element trees and `$.ui.resolve(e)`; presses, typing, keyboard focus and hotkeys; redraw and `$.ui.invalidate`; "Keep state" (module variable vs `$.state` vs `$.store`) |
| 5 | [plugins/mods/gallery](https://code.claude.com/docs/en/plugins/mods/gallery) | Interface gallery for mods | A `gallery` harness mod (`/gallery` command opening a pane); samples per element: `Text`, `Markdown`, `Link`, `Code` (also as a diff), `Box`, `Button`, `Input`, `Select`, `Raster`, `Svg`, `Image` and `Client`; "See where a mod can draw" |
| 6 | [plugins/mods/events](https://code.claude.com/docs/en/plugins/mods/events) | React to events with a mod | The middleware model (observe, rewrite, answer); matchers and wildcard event names; guarding or changing a tool call; holding a tool call with `$.ui.ask`; rewriting prompts; following a turn (`turn.start`, `turn.step`, `turn.complete`); `classic.<Event>` hooks; the order mods run in; how a failing hook is handled and `.catch` |
| 7 | [plugins/mods/api](https://code.claude.com/docs/en/plugins/mods/api) | Use the mods API | Commands and tools (`$.command.register`, `$.tool.register`); `$.model.complete`/`$.model.fork`; timers (`$.clock`); `$.ui.status`/`toast`/`log`; `$.prompt.submit`; `next.signal`; cross-session messaging (`$.session.send`, `session.receive`, `session.send`); `$.fs`, `$.process`, `$.http`, `$.store`, `$.env`, `$.settings`, `$.session`, `$.mcp` |
| 8 | [plugins/mods/test](https://code.claude.com/docs/en/plugins/mods/test) | Test a mod | `claude plugin test`; the `claude-code/testing` kit; stubs; kit rules; stub lookup table; mock clock; drawing tests with `$.ui.mount`; testing after `/clear`; testing a policy mod with `tier()` and inline `plugins` |
| 9 | [plugins/mods/troubleshoot](https://code.claude.com/docs/en/plugins/mods/troubleshoot) | Troubleshoot a mod | "Find out why a mod does nothing"; "Check whether mods can load" (`claude plugin test` message table); refusal messages; built-in guard messages; hook skipped / worker crashed; denied tool calls; drawing problems; lost edits and values; reading the debug log |
| 10 | [plugins/mods/admin](https://code.claude.com/docs/en/plugins/mods/admin) | Manage mods for your organization | `allowManagedModsOnly`; what happens by default (the built-in guard); controls that still apply; what a user can load under each existing control; reviewing a mod with `validate`; the settings that choose how much to allow; the options of the guard; deploying the organization's own mods (`extraKnownMarketplaces`, `enabledPlugins`, `prependPlugins`, `appendPlugins`); writing a policy mod with `plugin.register`; failing closed |

#### Facts about the page set itself [docs-verified]

- The reference page says it is not the complete reference. The complete reference is the set of TypeScript declarations Claude Code writes for the running version, and events and methods can change between releases. The create page tells the reader to trust those generated files over any page when they disagree. [reference](https://code.claude.com/docs/en/plugins/mods/reference), [create](https://code.claude.com/docs/en/plugins/mods/create)
- The reference page describes itself as covering "the Claude Code CLI and the Desktop app as of v2.1.287". [reference](https://code.claude.com/docs/en/plugins/mods/reference)
- The events and api pages both tell the reader to build the first mod (create page) before starting them, and the test page's first example tests the create page's mod. In practice the learning order is overview, create, then interface/events/api, with test and troubleshoot as companions. [events](https://code.claude.com/docs/en/plugins/mods/events), [api](https://code.claude.com/docs/en/plugins/mods/api), [test](https://code.claude.com/docs/en/plugins/mods/test)

#### Adjacent pages listed in the llms.txt index [docs-verified]

Source: [llms.txt](https://code.claude.com/docs/llms.txt). These are plugin/marketplace/hook pages that the mods pages link to or that complete the picture:

- Plugin pages: `plugins/overview`, `plugins/install`, `plugins/anthropic-marketplaces`, `plugins/code-intelligence`, `plugins/security`, `plugins/create`, `plugins/components`, `plugins/dependencies`, `plugins/plugin-evals`, `plugins/publish`, `plugins/measure`, `plugins/cli-hints`, `plugins/org`, `plugins/troubleshooting`, `plugins/loading`, `plugins/manifest-reference`, `plugins/cli-reference`, `plugins/create-marketplace`, `plugins/host-marketplace`, `plugins/relevance`, `plugins/marketplace-reference`.
- Hook and SDK pages: `hooks-guide`, `hooks`, `agent-sdk/hooks`, `agent-sdk/plugins`, `features-overview`.
- Pages I fetched and read for KQ4: `plugins/{manifest-reference,components,dependencies,loading,cli-reference,org,create,publish,troubleshooting,install,security,marketplace-reference}`, `settings-reference` (index rows only), `env-vars`, `cli-reference`, `permission-modes`, `permissions`, `hooks`, `claude-directory`, `managed-settings`, `agent-sdk/plugins`.

#### Non-docs primary sources used (for cross-checking) [docs-verified]

- Launch article: [claude.com/resources/articles/claude-code-mods](https://claude.com/resources/articles/claude-code-mods) (announced 2026-10-01; no version number in it; the design discussion is GitHub issue #91870 as the article points to it).
- Public repo directory `mods/` (listing via [api.github.com contents](https://api.github.com/repos/anthropics/claude-code/contents/mods)): `README.md`, `diff`, `sec-default`, `telemetry`. The overview also names `agents-md` as public source. [mods/README.md](https://raw.githubusercontent.com/anthropics/claude-code/main/mods/README.md), [types/claude-code.d.ts](https://raw.githubusercontent.com/anthropics/claude-code/main/mods/types/claude-code.d.ts)
- Sample mods repo: [claude-code-playground/claude-code/mods](https://github.com/anthropics/claude-code-playground/tree/main/claude-code/mods) with `token-weather`, `blast-radius` and `replay-theater` (shared without support). [overview](https://code.claude.com/docs/en/plugins/mods/overview)
- Bundled `plugin-authoring` skill (build 2.1.296, local): `reference.md` (215 lines), `examples/{band.tsx,band-state.d.ts,pane.tsx,pane-state.d.ts,tool-call.ts}`, `types/claude-code.d.ts` (about 17,000 lines). [docs-verified: skill 2.1.296 local]

### Inferences

- [inferred] Because no mods page documents the manifest, `hooks.json` anatomy beyond `modules`, `userConfig` or marketplaces, an agent building a complex mod must read the plugin reference pages as well (KQ4). A mod is documented as "a plugin plus `modules`", not as a separate package type.
- [inferred] The generated `.d.ts` is the intended contract for exact event inputs and results. The online reference only lists names and shorthand return shapes.

### Gaps

- The gallery and interface pages contain many per-element samples and screenshots. I recorded only their structure and the rules stated in prose and tables; the full element prop lists live in the generated d.ts (sibling tracks cover UI and API detail).
- llms.txt is a flat index; I cannot rule out unlisted pages. I found none linked from the ten mods pages.
- Page-level "last updated" dates are not shown by the `.md` variants, so per-page revision dates are unknown.

---

## KQ2 - What exact file names, JSON shapes and field names do plugin.json and hooks.json have when a plugin contains a mod, and how is a mod created, loaded and shared?

### Takeaway

A mod is a normal plugin whose `hooks/hooks.json` has a `modules` key holding an array with one path (relative to that file) to an ES-module "hooks module" that exports `register(on, options)`. `.claude-plugin/plugin.json` takes no required mod-specific fields, apart from an optional `types` path when the mod uses `$.state` or adds a namespace to `$`. Create with a prompt (Claude uses the `plugin-authoring` skill and writes under `~/.claude/dev-mods/<session id>/`), or by hand and load with `--plugin-dir` or `CLAUDE_CODE_PLUGIN_DIRS` (hot-reloaded). Share through a marketplace (`.claude-plugin/marketplace.json`) and `/plugin install <mod>@<marketplace>`.

### Cited Findings

#### Minimal layout and the Files table [docs-verified]

Source: [reference#files](https://code.claude.com/docs/en/plugins/mods/reference#files), [create](https://code.claude.com/docs/en/plugins/mods/create#write-a-mod-yourself), [overview](https://code.claude.com/docs/en/plugins/mods/overview#how-a-mod-works)

```text
first-mod/
├── .claude-plugin/
│   └── plugin.json
└── hooks/
    ├── hooks.json
    └── register.js
```

| File | Required | Contents |
| :- | :- | :- |
| `.claude-plugin/plugin.json` | Yes | The plugin manifest. "Mods add no required fields." |
| `hooks/hooks.json` | Yes | `modules`: an array with one path, relative to this file, to the hooks module, as in `"modules": ["./register.js"]`. Can also hold settings hooks under `hooks`. |
| The hooks module (for example `hooks/register.js`) | Yes | Entry point. Exports `register(on, options)`. Extension `.js .mjs .cjs .jsx .ts .mts .cts .tsx`. An ES module. |
| `types/index.d.ts`, named by `types` in the manifest | When the mod uses `$.state` or adds a namespace to `$` | Declares `PluginState` values and any namespace the mod adds |
| `*.test.ts` / `*.test.tsx` anywhere in the plugin | No | Tests run by `claude plugin test` |

- Having the `modules` key in `hooks/hooks.json` is what makes the plugin a mod. [create](https://code.claude.com/docs/en/plugins/mods/create#write-a-mod-yourself)
- If `claude plugin validate` passes and lists no `hooks` line, `hooks/hooks.json` has no `modules` key or the key is misspelled. [troubleshoot](https://code.claude.com/docs/en/plugins/mods/troubleshoot#validate-passes-and-lists-no-hooks-line)

#### hooks/hooks.json [docs-verified]

Source: [create](https://code.claude.com/docs/en/plugins/mods/create#write-a-mod-yourself), [gallery](https://code.claude.com/docs/en/plugins/mods/gallery)

```json
{
  "description": "The first-mod hooks module",
  "modules": ["./register.js"]
}
```

- `description` is optional. The gallery's hooks.json is just `{ "modules": ["./register.js"] }`.
- Settings hooks (command, HTTP, prompt, agent) may live in the same file under `hooks`, in the usual settings-hook shape; the [hooks page](https://code.claude.com/docs/en/hooks) says a plugin's `hooks/hooks.json` has an optional top-level `description` and a `hooks` key. Settings hooks "keep working alongside mods" and nothing about them is deprecated. [admin](https://code.claude.com/docs/en/plugins/mods/admin#know-which-controls-still-apply)
- The built-in `sec-default` mod's `hooks/hooks.json` uses `modules: ["./register.ts"]`, so a TypeScript hooks module is used as shipped. [docs-verified: repo] [sec-default hooks.json](https://raw.githubusercontent.com/anthropics/claude-code/main/mods/sec-default/hooks/hooks.json)

#### .claude-plugin/plugin.json for a mod [docs-verified]

Source: [create](https://code.claude.com/docs/en/plugins/mods/create#write-a-mod-yourself), [interface#point-the-manifest-at-the-declaration](https://code.claude.com/docs/en/plugins/mods/interface)

Plain mod:

```json
{
  "name": "first-mod",
  "version": "0.1.0",
  "description": "Counts Claude's tool calls, shows the count beside the spinner, and adds a /tally command",
  "author": { "name": "Your Name" }
}
```

Mod that keeps `$.state` (adds `types`):

```json
{
  "name": "hello-tabs",
  "version": "0.1.0",
  "description": "Opens a pane with two tabs and a counter",
  "author": { "name": "Your Name" },
  "types": "./types/index.d.ts"
}
```

- The `types` field makes `claude plugin validate` hold the module's `$.state` keys to the declared contract. It is documented on the interface page, in the generated d.ts header and in the telemetry mod's manifest, but NOT in the manifest-reference Fields table (see Gaps). [docs-verified: repo] [telemetry plugin.json](https://raw.githubusercontent.com/anthropics/claude-code/main/mods/telemetry/.claude-plugin/plugin.json): `name`, `version` "0.1.0", `description`, `author {name:"Anthropic"}`, `types: "./types/index.d.ts"`, no `dependencies`, no `userConfig`.
- `sec-default`'s manifest: name `sec-default`, version `0.1.0`, author Anthropic. [docs-verified: repo] [sec-default plugin.json](https://raw.githubusercontent.com/anthropics/claude-code/main/mods/sec-default/.claude-plugin/plugin.json)
- The plugin `name` must not look like an Anthropic name (for example, starting with `claude-`): `claude plugin validate` fails it. [create#share-your-mod](https://code.claude.com/docs/en/plugins/mods/create#share-your-mod)
- The state contract file `types/index.d.ts` declares `PluginState` under the plugin's name:

```typescript
declare module 'claude-code' {
  interface PluginState {
    'hello-tabs': { tab: 'one' | 'two'; count: number }
  }
}
```

  [interface#declare-the-values](https://code.claude.com/docs/en/plugins/mods/interface) [docs-verified]. A plugin that adds a noun to `$` in `engine.create` ships the noun in the same kind of file: `export type Topo = {...}` plus `declare module 'claude-code' { interface EngineInterface { topo: Topo } }`, with no imports, exported names led by the noun's PascalCase name. [docs-verified: skill 2.1.296 local]

#### The hooks module and `register` [docs-verified]

Source: [reference#the-hook-function](https://code.claude.com/docs/en/plugins/mods/reference#the-hook-function), [create#how-the-example-mod-works](https://code.claude.com/docs/en/plugins/mods/create#how-the-example-mod-works), [api](https://code.claude.com/docs/en/plugins/mods/api#reach-files-processes-and-the-network)

- `export function register(on, options)` is called once when the mod loads. `options` holds the `userConfig` values with defaults filled in. Each `on(...)` call registers a hook.
- `on(eventName, matcher?, hook)`; `on` returns a registration with one method, `.catch(handler)`.
- Every hook is `($, e, next)`: `$` is the mods API, `e` is the deeply frozen event input, `next(e)` runs the later hooks and then Claude Code's own behavior and resolves to the event's result.
- Typing with TypeScript: `export const register: Register = (on, options) => {...}` with `import type { Register } from 'claude-code'`; in `.js`: `/** @type {import('claude-code').Register} */`. [docs-verified: skill 2.1.296 local; d.ts header]
- Environment: no DOM, no Node.js APIs, no `setTimeout`/timer globals, no network or file access of its own. `URL`, `TextEncoder`, `AbortController` and `crypto.subtle` exist. [api](https://code.claude.com/docs/en/plugins/mods/api#reach-files-processes-and-the-network)
- The module and every file it imports are ES modules whatever the suffix; there is no `require`. A file is imported with an `import` declaration; a module with `import()` does not load. Files named other than `.ts .tsx .jsx .js .mjs .cjs .mts .cts` are not loaded. [docs-verified: skill 2.1.296 local; d.ts header]
- No Node.js, bundler or build step: Claude Code loads `.js` and `.ts` directly. [create](https://code.claude.com/docs/en/plugins/mods/create)
- JSX compiles against the globals `h` and `Fragment`. Elements (`Box`, `Text`, `Button`, ...) are not globals; take them from `$.ui.resolve(e)`: `const { Box, Text } = $.ui.resolve(e)`. [docs-verified: skill 2.1.296 local; d.ts header]
- Imports allowed: relative paths to files inside the plugin directory, plus the one bare import `claude-code` (types and a few helpers: `atom`, `read`, `update`, `derive`, `memberOf`). Test files also import `claude-code/testing`. [create](https://code.claude.com/docs/en/plugins/mods/create#check-what-claude-code-reads-from-your-mod), [reference](https://code.claude.com/docs/en/plugins/mods/reference#mods-api-methods)

Suggested `tsconfig` from the generated header (TypeScript 5.4 or newer reads the d.ts): `target es2023`, `lib ["es2023"]` (no DOM), `types []`, `module esnext`, `moduleResolution bundler`, `strict`, `noUncheckedIndexedAccess`, `noEmit`, `skipLibCheck`, `jsx react`, `jsxFactory h`, `jsxFragmentFactory Fragment`, `include [".claude-plugin/types","hooks","types","tests"]`. [docs-verified: skill 2.1.296 local; d.ts header]

#### The first-mod example, end to end [docs-verified]

Source: [create](https://code.claude.com/docs/en/plugins/mods/create#write-a-mod-yourself)

```javascript
let calls = 0
export function register(on) {
  on('session.start', async ($, e, next) => {
    await $.command.register({ name: 'tally', description: 'Show how many tool calls Claude has made' })
    return next(e)
  })
  on('tool.call', async ($, e, next) => { calls += 1; $.ui.invalidate('ui.render'); return next(e) })
  on('command.run', { command: 'tally' }, async () => ({ text: 'Claude has made ' + calls + ' tool calls since this mod loaded' }))
  on('ui.render', { component: 'Spinner' }, async ($, e, next) =>
    next({ ...e, props: { ...e.props, suffix: ' · tool calls: ' + calls + '…' } }))
}
```

- Verification without an interactive session: `claude -p "/tally" --plugin-dir ./first-mod` prints `first-mod: Claude has made 0 tool calls since this mod loaded`. Claude Code puts the plugin's name in front of the command's text.
- Validate output for this mod shows `hooks: session.start, tool.call, command.run{command=tally}, ui.render{component=Spinner}` and `calls: $.command.register, $.ui.invalidate`, then `✔ Validation passed`.
- A test needs `tests/first-mod.test.ts` with `import { expect, test } from 'claude-code/testing'` and is run with `claude plugin test` from the plugin directory.

#### userConfig, defaults and `pluginConfigs` [docs-verified]

Source: [manifest-reference](https://code.claude.com/docs/en/plugins/manifest-reference), [components#user-configuration](https://code.claude.com/docs/en/plugins/components), [reference#settings-and-environment-variables](https://code.claude.com/docs/en/plugins/mods/reference#settings-and-environment-variables)

- Each `userConfig` key is an object with: `type` (`string|number|boolean|directory|file`), `title` and `description` (both required), `required`, `default`, `options` (string fields only, v2.1.271+; each option a 1-64 character label; a plugin using `options` cannot load on older versions), `multiple`, `sensitive` (stored in secure storage), `min`/`max`.
- `register(on, options)` receives these values with defaults filled in. Values are stored under `pluginConfigs` in settings, keyed by plugin id (for example `acme-guard@acme-tools`) or, for a mod loaded with `--plugin-dir`, by `<name>@inline` (also accepted: `<name>`). Non-sensitive, non-multiple options appear as rows in `/config` (v2.1.269+) and a change there reloads the module with the new options. [docs-verified: skill 2.1.296 local]
- The `userConfig` dialog appears only when installing or configuring through the interactive `/plugin` UI. `--plugin-dir` and `claude plugin install` do not show it (use `--config KEY=VALUE` or `claude plugin configure`).
- `${user_config.KEY}` is substituted in MCP/LSP config, exec-form hook args and skill/agent content; `CLAUDE_PLUGIN_OPTION_<KEY>` is exported to hook processes; shell-form hook commands, monitor commands and `headersHelper` reject `${user_config.*}`.
- A value that does not fit its field produces `hooks module did not load: options do not fit plugin.json userConfig:` (the end of the line names the `pluginConfigs` entry). [troubleshoot](https://code.claude.com/docs/en/plugins/mods/troubleshoot#options-do-not-fit-pluginjson-userconfig)
- Example in the wild: the built-in `agents-md` mod has a `userConfig` option with modes `claude-md-or-agents-md` (default), `claude-md-and-agents-md` and `managed-only`. [docs-verified: repo] [mods/README.md](https://raw.githubusercontent.com/anthropics/claude-code/main/mods/README.md)

#### dependencies [docs-verified]

Source: [dependencies](https://code.claude.com/docs/en/plugins/dependencies), [create#get-the-types-for-your-build](https://code.claude.com/docs/en/plugins/mods/create#get-the-types-for-your-build), [events#the-order-mods-run-in](https://code.claude.com/docs/en/plugins/mods/events#the-order-mods-run-in)

- `dependencies` entries are a string (`"name"` or `"name@marketplace"`) or an object `{ name, version (semver range), marketplace }`.
- Versions resolve against git tags named `<plugin-name>--v<version>` (`claude plugin tag [--push] [--dry-run]`). `allowCrossMarketplaceDependenciesOn` in `marketplace.json` permits cross-marketplace dependencies. `claude plugin prune` removes auto-installed dependencies no plugin needs.
- Local testing: `claude --plugin-dir ./dep --plugin-dir ./plugin`. A folder of plugins in `--plugin-dir` is supported from v2.1.265.
- Mod-specific effects: the generated types folder gets one directory per plugin the manifest lists under `dependencies` (`.claude-plugin/types/<plugin>/index.d.ts`) so the dependency's `$` additions are typed; and among installed mods, a mod runs before the mods it lists under `dependencies`.
- The `telemetry` built-in mod "adds methods that other mods can call, and ships their types" (this is the documented example of a namespace-adding plugin). [overview](https://code.claude.com/docs/en/plugins/mods/overview#read-the-source-of-built-in-mods)

#### Generated type files: `.claude-plugin/types/` [docs-verified]

Source: [create#get-the-types-for-your-build](https://code.claude.com/docs/en/plugins/mods/create#get-the-types-for-your-build)

| Path (inside the mod's directory) | Declares |
| :- | :- |
| `.claude-plugin/types/claude-code/index.d.ts` | Every event with input and result, every `$` namespace and method, the elements each surface can draw |
| `.claude-plugin/types/claude-code-tools/index.d.ts` | Built-in tools' inputs/results so `e.tool === 'Bash'` narrows `e` |
| `.claude-plugin/types/claude-code-mcp/index.d.ts` | Inputs of MCP tools connected at the last save of a file in the mod |
| `.claude-plugin/types/<plugin>/index.d.ts` | What a `dependencies` plugin adds to `$` |
| `.claude-plugin/types/tsconfig.json` | Compiler options for a hooks module |

- Written each time Claude Code loads or reloads a mod from a `--plugin-dir` directory or from a mod Claude wrote; written again after an update rather than edited. If the mod has no `tsconfig.json`, Claude Code adds one at the mod's root that extends the generated one, so `tsc -p ./first-mod` works. The first line of the main file names the Claude Code version that wrote it. [create](https://code.claude.com/docs/en/plugins/mods/create#get-the-types-for-your-build)
- The changelog says types go only where a mod is developed (v2.1.295). A folder the session loads from but does not hot-reload (a `--plugin-dir` under `claude -p`/SDK, an installed plugin's folder) is never written to, so type-check it with the header's `tsconfig.json` kept outside the mod. [docs-verified: changelog] [docs-verified: skill 2.1.296 local]
- Online copy: [mods/types/claude-code.d.ts](https://raw.githubusercontent.com/anthropics/claude-code/main/mods/types/claude-code.d.ts) in the repo (the copy I fetched was stamped 2.1.271 and is older than the 2.1.296 file bundled with the skill). The repo README says to produce types with `/plugin-types`. [docs-verified: repo]

#### Creating a mod: ask Claude [docs-verified]

Source: [create#ask-claude-for-a-mod](https://code.claude.com/docs/en/plugins/mods/create#ask-claude-for-a-mod)

- Describe the mod in an interactive session. Claude works from the built-in skill `plugin-authoring` (it can load it itself, or you run `/plugin-authoring`). The skill lives in the built-in plugin `cc-plugin-plugin-authoring`, which holds a skill and no mod code.
- Claude writes the mod to `~/.claude/dev-mods/<session id>/<mod-name>/` (example: `~/.claude/dev-mods/3f2a9c1e-5b7d-4e8a-9c21-6d0f4b8a7e13/git-branch/`). In `default` and `acceptEdits` permission modes each file write asks for approval because `~/.claude` is a protected path.
- When Claude saves the first file, Claude Code asks whether to enable hot reloading for the session. Answers: `Enable for this session` (mods load when the turn ends and reload at the end of each turn that changes them; the answer lasts for the session, including after a resume) or `Not now` (files stay; the mods load the next time that session starts; delete the directory to keep a mod from ever loading). The skill adds the exact question text `Enable hot reloading for this session?` with a `How does this work?` entry first, and four notice outcomes (enabled, declined, still open, off with a reason). [docs-verified: skill 2.1.296 local]
- Verify with `/plugin`, Installed tab.
- A mod Claude wrote loads only in the session that made it. Claude Code deletes that session's mods folder once it is older than `cleanupPeriodDays`. To keep a mod, copy it out (for example to `~/mods/git-branch`) and use `claude --plugin-dir ~/mods/git-branch` or add it to a marketplace.
- Sessions where a Claude-written mod cannot load: nobody to approve (`claude -p`, `dontAsk` mode), workspace not trusted, or mods disabled (`--safe-mode`, `--bare`, `disableAllHooks`, or managed settings block it).
- To change an existing mod with Claude, start with `claude --plugin-dir ./first-mod`; Claude edits, runs `claude plugin validate`, and fixes what it reports. A `--plugin-dir` directory is a protected path, so edits are prompted in `default`/`acceptEdits`. Saves during Claude's turn reload when the turn ends.
- `cleanupPeriodDays` itself (default 30, minimum 1, 0 fails validation) is documented on [claude-directory](https://code.claude.com/docs/en/claude-directory) and [settings-reference](https://code.claude.com/docs/en/settings-reference#cleanupperioddays) (anchor linked from the mods pages; its detail section could not be retrieved). The claude-directory page has no `dev-mods` entry. [docs-verified]
- The skill's instructions use the same folder (`/root/.claude/dev-mods/<session>/<mod-name>/`) and say that a cloud session draws in no terminal of its own and the folder ends with the container. [docs-verified: skill 2.1.296 local] (This research did not write there.)

#### Loading a mod you develop yourself [docs-verified]

Source: [create](https://code.claude.com/docs/en/plugins/mods/create), [reference#settings-and-environment-variables](https://code.claude.com/docs/en/plugins/mods/reference#settings-and-environment-variables), [env-vars](https://code.claude.com/docs/en/env-vars), [cli-reference](https://code.claude.com/docs/en/cli-reference), [plugins/create](https://code.claude.com/docs/en/plugins/create)

| Mechanism | Detail |
| :- | :- |
| `claude --plugin-dir <directory>` | Loads a plugin directory (or a `.zip`) for one session without installing; repeat the flag for several; hot-reloads the hooks module on save. Id is `<name>@inline`. A folder of plugins works from v2.1.265. |
| `--plugin-url` | Also exists; `disableSideloadFlags` rejects it and `--plugin-dir` at startup |
| `CLAUDE_CODE_PLUGIN_DIRS` (v2.1.280+) | Environment variable, or `env` in `~/.claude/settings.json` (never a project's settings). Absolute paths separated by `:` (`;` on Windows); the skill adds that `~` is allowed. Loaded exactly as `--plugin-dir`, for hosts where no flag can be passed (Desktop, SDK). |
| `CLAUDE_CODE_PLUGIN_DIR_WATCH=1` (v2.1.287+) | Makes a long-running non-interactive session reload `--plugin-dir` mods on save. A plain `claude -p` always loads fresh. |
| `~/.claude/skills/<name>/` containing `.claude-plugin/plugin.json` | Loaded as a plugin in every session with no flag or install; id `<name>@skills-dir`. `claude plugin init` scaffolds one (v2.1.157+) but it is a command-hook scaffold, not a mod scaffold. The skill says such a folder is watched like `--plugin-dir`. |
| `/reload-plugins` | Reloads plugins; reload summary line `Reloaded: N plugins · N skills · N agents · N hooks · ...`; works in non-interactive sessions from v2.1.260 |

- Hot reload semantics (skill): a reload is a fresh load of the module. `register` runs again, `session.start` fires again, timers of the previous environment are dropped; module-level variables start over; `$.state` and `$.store` stay. Saves during the model's own turn reload once when the turn ends (or earlier when a tool/command the plugin registered is about to run). Other saves reload after the folder has been quiet (a lone save within about a quarter second; a run of saves once the run stops). [docs-verified: skill 2.1.296 local]
- A mod installed from a marketplace is cached by version, so edits never reach it until the version is bumped. Develop against `--plugin-dir`, not the installed copy. [create#share-your-mod](https://code.claude.com/docs/en/plugins/mods/create#share-your-mod), [troubleshoot](https://code.claude.com/docs/en/plugins/mods/troubleshoot#your-edits-dont-take-effect)
- A relative-path plugin in a local-folder marketplace is read in place (no copy) and `/reload-plugins` re-reads the folder; `claude plugin list` shows `Read from:`. [docs-verified: skill 2.1.296 local; loading page]
- Reload feedback: while a `--plugin-dir` mod is edited, the transcript shows a line per reload that names the mod and lists its hooks. A broken save yields `reload failed, the previous version stays loaded:` plus the reason and the last working version keeps running. [troubleshoot](https://code.claude.com/docs/en/plugins/mods/troubleshoot#read-the-debug-log)
- Debug: `claude --debug` or `claude --debug-file <path>`; a loaded mod logs `hooks module first-mod@inline loaded (worker, environment 2, tier user); events: session.start,tool.call,command.run,ui.render`. `$.ui.log('message', { to: 'debug' })` writes your own lines to the debug log. [troubleshoot](https://code.claude.com/docs/en/plugins/mods/troubleshoot#read-the-debug-log)

#### Install and share: `/plugin`, marketplaces, `marketplace.json` [docs-verified]

Source: [overview#install-or-update-a-mod](https://code.claude.com/docs/en/plugins/mods/overview#install-or-update-a-mod), [create#share-your-mod](https://code.claude.com/docs/en/plugins/mods/create#share-your-mod), [install](https://code.claude.com/docs/en/plugins/install), [publish](https://code.claude.com/docs/en/plugins/publish), [marketplace-reference](https://code.claude.com/docs/en/plugins/marketplace-reference)

- A mod installs like any plugin: in a session `/plugin install token-chart@your-org` (opens the `/plugin` panel on the plugin's details so you can pick a scope); in a shell `claude plugin install token-chart@your-org`. Scopes: user (entry in `enabledPlugins` in `~/.claude/settings.json`), project (`.claude/settings.json`) and local. `/plugin install <plugin> --marketplace <source>` adds a marketplace and installs in one step (v2.1.275+).
- After installing or updating from a shell while a session is open, run `/reload-plugins`; otherwise it loads at next start.
- Minimal marketplace file `.claude-plugin/marketplace.json` for a one-mod repository (source `./` means the repository root):

```json
{ "name": "your-marketplace", "owner": { "name": "Your Name" }, "plugins": [ { "name": "deploy-helper", "source": "./" } ] }
```

- Consumers: `claude plugin marketplace add owner/repo`, then `claude plugin install name@marketplace`. The `renames` map in a marketplace redirects old plugin names.
- Sharing options listed by the create page: send the directory or a `.zip`; your own team marketplace (a private repo with one directory per plugin, registered for a repository via settings); an organization via managed settings; public marketplace or a submission to Anthropic's directory (the community marketplace is `claude-community`). The README of a shared mod should state the Claude Code version it was tested with, because events and methods can change between releases.
- The skill says the one-line install `/plugin install <mod> --marketplace <owner>/<repo>` is terminal-only; the Desktop Code tab answers that the command is not available, but a mod installed from a terminal at user scope also loads in the Desktop local session and draws for the `desktop` surface. The consumer flow it documents: `Add marketplace?` (answer `y`), the plugin's details, a scope, a screen for `userConfig` options, then `Installed <mod>. Plugin is now active.`; errors `Marketplace file not found at <path>` and `Plugin "<mod>" not found in marketplace "<marketplace>"`. [docs-verified: skill 2.1.296 local]
- Before installing a third-party mod, list its events and calls without running it: `claude plugin validate ./some-mod` (the `hooks:` and `calls:` lines). [overview](https://code.claude.com/docs/en/plugins/mods/overview#list-what-a-mod-does-before-you-install-one)

### Inferences

- [inferred] Because only `modules[0]` is documented (an array "with one path"), a complex mod must fan out into several files through relative `import` declarations from that single entry file. That fits the import rules in the static-analysis section of KQ3.
- [inferred] Because the module can import only relative files and `claude-code`, third-party npm packages are unusable unless their code is vendored (copied or bundled into a plugin file). The docs say the loader needs no bundler but give no way to resolve bare package imports. The loading page's Node-dependency install (only with `package.json` plus a lockfile, `--ignore-scripts`, 60 s timeout) is documented for plugins in general and is not said to serve hooks modules.
- [inferred] `.ts` files are probably transformed by type stripping without type-checking at load (the docs say validation is static analysis and type-checking is a separate `tsc -p` step). The docs do not state this.
- [inferred] The `types` manifest field is accepted by the loader even though the manifest-reference Fields table omits it, because three official sources use it. Unknown top-level manifest keys are otherwise stripped with a warning.
- [inferred] `modules` is read from `hooks/hooks.json` only. The manifest `hooks` key (path, inline object or array) merges with that file, but the docs never say a manifest-level `hooks` can carry `modules`. Use the file.

### Gaps

- `types` is missing from the manifest-reference Fields table. Whether declaring `modules` through an inline manifest `hooks` object works is undocumented.
- The `/plugin-types` command named by the repo README and the d.ts header does not appear on the official docs pages I read; on those pages the type files are written automatically.
- The settings-reference detail sections for `cleanupPeriodDays`, `pluginConfigs`, `prependPlugins` and `appendPlugins` could not be retrieved (only index rows and the mods-page summaries were seen).
- No documented upper bound on the number of files or size of a mod beyond general plugin limits.
- The behavior of more than one path in `modules` is not documented (the docs only say "one path").

---

## KQ3 - What requirements, limits and error messages do the docs state?

### Takeaway

Mods need Claude Code v2.1.287 or later, are on by default, run unsandboxed with the user's permissions inside Claude Code's process, and are stopped only by specific switches (`disableAllHooks`, `--safe-mode`, `--bare`, managed policies, a remote kill switch, a worker that crashes three times). Execution is a middleware chain with documented ordering, failure semantics, time/size limits and a long list of exact load, hook, draw and policy messages, all collected below.

### Cited Findings

#### Version and availability [docs-verified]

Source: [overview](https://code.claude.com/docs/en/plugins/mods/overview#turn-mods-on-or-off), [troubleshoot](https://code.claude.com/docs/en/plugins/mods/troubleshoot#your-version-is-older-than-2.1.287)

- "Mods require Claude Code v2.1.287 or later, and they're on by default." Check with `claude --version`.
- `CLAUDE_CODE_ENABLE_FUNCTION_HOOKS` (an early-access variable) is ignored from v2.1.287 at any value; setting it to `0` does NOT keep mods off. Use `disableAllHooks` or `allowManagedModsOnly`.
- The generated d.ts header still says "EARLY ACCESS: this surface may change between releases without notice". The mods README in the repo also calls the API early access. [docs-verified: skill 2.1.296 local; repo]

| Where you run Claude Code | Hooks run | What the mod draws appears |
| :- | :- | :- |
| `claude` in a terminal (including an editor's integrated terminal and the JetBrains plugin) | Yes | Yes |
| Code tab of the Desktop app (not WSL) | Yes | Yes, except elements marked terminal-only (`Raster`, `Image`) |
| A WSL session in the Desktop app | No (plugins are not available in WSL sessions) | No |
| VS Code extension chat panel | Yes | No |
| `claude -p` and the Agent SDK | Yes | No |
| Remote Control (claude.ai or mobile app) | Yes, in the session on your machine | In the terminal on your machine |
| A cloud session | Yes, for a plugin that reaches the cloud session | No |

Source: [overview#where-mods-run](https://code.claude.com/docs/en/plugins/mods/overview#where-mods-run) [docs-verified]. A mod that draws can check which app it runs in and fall back to a transcript line or a command's text reply. The launch article also lists CLI and Desktop as the available surfaces. [launch article](https://claude.com/resources/articles/claude-code-mods) [docs-verified]

#### How to turn mods on/off, and what blocks them [docs-verified]

Source: [overview](https://code.claude.com/docs/en/plugins/mods/overview#turn-mods-on-or-off), [troubleshoot](https://code.claude.com/docs/en/plugins/mods/troubleshoot), [admin](https://code.claude.com/docs/en/plugins/mods/admin)

- One mod: disable or uninstall its plugin in `/plugin` (Installed tab).
- Every installed mod for one session: `--safe-mode` (also disables other customizations).
- Every installed mod always: `"disableAllHooks": true` in `~/.claude/settings.json` (also stops settings hooks and the custom status line; what the organization manages keeps running). In managed settings it also stops the organization's mods and managed hooks.
- `disableAllHooks` and `allowManagedModsOnly` stop only the mod; the plugin stays installed and its skills, commands, agents and MCP servers still load.
- `--bare` and `--safe-mode` do not stop built-in mods. `disableAllHooks` does not either.
- In an interactive session in a directory the user has not trusted, no mod loads until the trust prompt is accepted (start `claude` in that directory and accept).
- `/plugin` shows a dim line such as `1 mod active · first-mod` under its tabs. It omits built-in mods.
- `claude plugin test`, run in a directory that holds no mod, tells whether mods can load:

| Message includes | Meaning |
| :- | :- |
| `no hooks module to load` | Mods can load; no mod found in this directory |
| `hooks modules are turned off here` | `disableAllHooks` in your settings, or organization policy |
| `hooks modules are turned off in this process` | Anthropic turned installed mods off remotely; no local setting reverses it |

(`allowManagedModsOnly` is not reported by this command.)

#### Execution model: the hook function, `next` and the chain [docs-verified]

Source: [reference#the-hook-function](https://code.claude.com/docs/en/plugins/mods/reference#the-hook-function), [events](https://code.claude.com/docs/en/plugins/mods/events)

- A hook can observe (`return next(e)`), rewrite (`next({ ...e, field })`; `e` is frozen at every depth, assigning throws), or answer (return a result without calling `next`, which short-circuits later mods and Claude Code's own behavior). To act after the event: `const r = await next(e); ...; return r`.
- Matchers (second argument to `on`) are objects whose fields are compared with the event's; a field may be a value, an array of allowed values or a RegExp: `{ tool: 'Bash' }`, `{ tool: ['Edit','Write'] }`, `{ tool: /^mcp__github__/ }`.
- Wildcard event names: `'classic.*'` (every settings-hook event), `'*'` (every event except telemetry events), `'telemetry.*'` (telemetry events; hook them by name or as `telemetry.*` because `*` in an installed mod does not select them).
- Registering the same event twice with no matcher makes the module fail to load: `on("session.start") is registered twice without a matcher`. Put everything for an event in one hook (use different matchers otherwise).
- Hooks on `turn.step` and `process.spawn` are async generators (`on('turn.step', async function* ($, e, next) { const result = yield* next(e); ... return result })`). All other hooks are async functions.
- `session.start` is awaited before the first prompt, so what it registers (commands, tools) exists from turn one.

| `next` member | Meaning |
| :- | :- |
| `next(e)` | Run later hooks, then Claude Code's behavior; resolves to the event's result |
| `next.signal` | `AbortSignal` that fires when the event is abandoned (for example the user interrupts) |
| `next.origin` | `{ plugin, tier }` of whoever raised the event; Claude Code itself is `{ plugin: 'engine', tier: 'core' }`; mod tiers are `prepend`, `user`, `append`, `builtin` |
| `next.budget` | `{ ms, remainingMs }` of the hook's time limit |
| `next.to(e, tier)` | Skip to a later tier (`append`, `builtin` or `core`). Only a mod in `prependPlugins` or `appendPlugins` can call it. |
| `next.error`, `next.called` | In a `.catch` handler only. `next.error.kind` is `throw` or `timeout` (the skill adds `re-entry`), `next.error.message` is the text; `next.called` is true if the failed hook had called `next` |

- Every `$` call is also an event named without the `$.` (`fs.read`, `model.complete`, `ui.open`); a hook on it intercepts calls from the mods after it and can return `next(e)`, `{ deny: reason }` or `{ value }`. A mod earlier in the chain can therefore observe, rewrite or refuse a later mod's calls. [reference](https://code.claude.com/docs/en/plugins/mods/reference#mods-api-calls), [api](https://code.claude.com/docs/en/plugins/mods/api#reach-files-processes-and-the-network)
- Settings-hook events are events named `classic.<Event>` (for example `classic.Stop`, `classic.PostToolUse`, `classic.SessionStart`); `e` is the hook's stdin JSON including `transcript_path`.

#### Order of mods (stacking) [docs-verified]

Source: [events#the-order-mods-run-in](https://code.claude.com/docs/en/plugins/mods/events#the-order-mods-run-in)

1. `sec-default@builtin` (guard), mods in `prependPlugins`, and then any other mod that counts as the organization's and is not in `appendPlugins`.
2. Mods the user installs. Among them, a mod runs before the mods it lists under `dependencies`.
3. Mods in `appendPlugins`.
4. Other built-in mods.

- The first mod is outermost: it sees the event first and the result last, and decides whether others run. A later mod cannot stop an earlier one from seeing an event.
- Within one module, hooks run in the order `register` called `on`.
- Wider reading: the launch article says the same (load order; the first mod sees an event first and the result last) and that Anthropic plans to move more built-in features into mods. [launch article](https://claude.com/resources/articles/claude-code-mods)
- `PreToolUse` settings hooks sit at fixed points: managed-settings `PreToolUse` hooks run before the first mod's `tool.call`, and their block is final. All other `PreToolUse` hooks (settings files and plugins' `hooks/hooks.json`) run after the last mod calls `next`, as part of Claude Code's own behavior; a mod that answers `tool.call` without `next` keeps them from running. If a mod rewrites the call, the managed hooks run again on the rewritten call.
- `tool.check` is where Claude Code decides whether a call may run. It fires after the `tool.call` and `PreToolUse` hooks and the rules; `next(e)` resolves to their decision. A hook can return `{ decision: 'allow' | 'ask' | 'deny' }`, so it can approve a call that a `PreToolUse` hook outside managed settings blocked. The changelog adds `ceiling` to `tool.check` in v2.1.290. [docs-verified: changelog]

#### Failure semantics [docs-verified]

Source: [events#handle-a-hook-that-fails](https://code.claude.com/docs/en/plugins/mods/events#handle-a-hook-that-fails), [admin#refuse-mods-when-your-check-fails](https://code.claude.com/docs/en/plugins/mods/admin#refuse-mods-when-your-check-fails)

- A hook with no `.catch` that throws, times out, or returns a wrong-shaped result is skipped if it failed before calling `next` (the next handler runs in its place); if it failed after `next` resolved, that result stands and nothing runs twice. The session continues; one line names the mod, the event and the reason (`my-mod: tool.call hook skipped: threw Error: boom`), once per event and kind of failure until the mod reloads.
- `.catch(handler)` is the fail-closed mechanism and has 1 second to answer. Pattern:

```javascript
on('tool.call', { tool: 'Bash' }, guard).catch(async ($, e, next) => {
  return { deny: 'The command guard failed, so this command was not run: ' + next.error.kind }
})
```

- Without `.catch`, a failing `plugin.register` check fails open (the mod it was checking loads). Give it a `.catch` that refuses when `e.tier === 'user'` and passes other tiers with `next(e)`.
- The skill's recommended guard idiom: `on(...).catch(($, e, next) => next.called ? next(e) : { deny: 'why' })`; where `next.called` is true `next(e)` replays what that call settled to and nothing runs twice, and a guard should judge before it calls `next`. `tool.check` is special (the handler answers `{ decision: 'deny' }` either way). A third failure kind, `next.error.kind === 're-entry'` (`next.called` false), arises for a call another hook makes beneath this hook's own `$` call; `next.error.cause` is `'lent'` when a noun called beneath this hook raised the event. A handler that itself throws leaves the hook skipped. [docs-verified: skill 2.1.296 local]
- If a `ui.render` hook returns a tree that does not validate, the engine draws its own (see messages below).
- A `prompt.submit` drop returned after `next(e)` used to be silently ignored; the changelog lists that as fixed in v2.1.290. [docs-verified: changelog]

#### Limits table [docs-verified]

Source: [reference#limits](https://code.claude.com/docs/en/plugins/mods/reference#limits)

| Limit | Value |
| :- | :- |
| A hook's own running time for one event (excluding time inside `next` or a `$` call other than `$.clock.sleep`) | 10 seconds |
| A `.catch` handler's running time | 1 second |
| All `session.end` hooks together | 1.5 seconds |
| `$.process.run` timeout | 30 seconds by default, 10 minutes at most |
| `$.model.complete` `maxTokens` | 1024 by default, up to 64,000 or the model's output limit |
| `$.fs.read` and `$.fs.write` | 4 MiB for one file |
| One string child of a `Text` | 10,000 characters |
| `$.store` | 4 MiB of JSON in total |
| `$.session.messages()` | The newest 4,096 entries |
| `$.ui.invalidate('ui.render')` redraws | Throttled to 10 a second, 30 for the visible pane and the band; faster calls coalesce |
| `$.ui.toast` | Shown 4 seconds unless `{ timeoutMs }` is passed |
| A pane opened without the user asking | Placed from 144 terminal columns, 110 after the user opened it once |
| Command, tool, subagent type and pane names | Letters, digits, `_`, `-`; up to 64 characters |
| One `claude plugin test` test | 5 seconds unless the test sets `timeoutMs` |

More limits from the elements table and skill: `Code` and `Markdown` text up to 10,000 characters; `Svg` source 131,072 characters; `Raster` up to 512 columns by 256 rows; `Image` up to 2 MiB (PNG or RGBA bytes) or a file path. A tree draws the first 100,000 characters of its texts; naming fields have length caps (for example 10,000 characters for `Code` `language`/`path`, a `Client` `key`/`module`; 2,048 for a `Link` address). `$.ui.log`/`toast`/`status` text draws the first 2,000 characters on the terminal (10,000 on a remote surface). A command's or agent's `description`, a `command.describe` `argumentHint` and a pane `title` are kept to 4,096 characters; a tool `description` up to 4,096 (16,384 once the model loads it through tool search); a prompt-drop or `turn.complete` text is kept to its first 4,096 characters. [docs-verified: elements table; skill 2.1.296 local]

#### Static analysis, `claude plugin validate`, and its exact messages [docs-verified]

Source: [create#check-what-claude-code-reads-from-your-mod](https://code.claude.com/docs/en/plugins/mods/create#check-what-claude-code-reads-from-your-mod), [admin#review-what-a-mod-can-do](https://code.claude.com/docs/en/plugins/mods/admin#review-what-a-mod-can-do), [plugins/cli-reference](https://code.claude.com/docs/en/plugins/cli-reference)

Command: `claude plugin validate <path> [--strict] [--json]` (`--strict` v2.1.145+ treats warnings as errors; `--json` v2.1.259+ with fields `success`, `strict`, `target`, `manifest`, `contents`). Exit codes 0/1/2. Verdict lines: `Validation passed`, `Validation passed with warnings`, `Validation failed`, `Validation failed (--strict treats warnings as errors)`, `Unexpected error during validation: <reason>`. It reads the manifest and runs the same static analysis on the hooks module that the loader runs, without running the code or a session.

Output lines for a mod: `hooks:` (events with filters in braces, for example `command.run{command=tally}`), `calls:` (every `$` method), `env reads:` and `env writes:`, `state reads:` and `state writes:` (for `$.state` use). From v2.1.290: `gating hook with .catch:` / `gating hook without .catch:` lines name each hook at a site whose answer can refuse something (`tool.call`, `tool.check`, `prompt.submit`, `prompt.mention`, `config.set`, `plugin.register`, `command.run`, a call on `$`, and others; JSON report key `gatingHooks`). A `command.run` hook that answers its own command (matcher names only commands the module registers on `$` by literal name, and neither hook nor `.catch` reads `next`) shows as `answers its own command:` instead. [docs-verified: changelog; skill 2.1.296 local]

Rules so that static analysis can see every hook and call:

- Write every `$` call in full, namespace then method (`$.store.get('notes')`). `$` may be passed to a function declared at the top level of the same file (the `calls:` line then reads `$.store.get (via loadNotes)`). Passing `$` to a method, to a function defined inside the hook, or to a function imported from another file fails validation. The `read` and `update` functions of `$.state` are the imports that may take it.
- Do not assign `$` or a namespace to a variable, destructure it, or index it by computed name. `const ui = $.ui` fails with `$.ui is used as a value`.
- The event name in each `on` call must be a string literal (`the event name passed to on() is not a string literal`).
- Do not declare another variable or parameter named `on` inside `register` (`"on" is declared again (shadowed)`).
- Import only from files in the plugin directory by relative path; the one bare import allowed is `claude-code`.
- Use `import` declarations at the top; a dynamic `import()` fails with `a dynamic import(); a hooks module imports its own files with an import declaration`.
- ES modules only, no `require`.
- `$.state`: write `plugin` and `key` of each `atom` as literal strings; declare each value in the types file (otherwise `hello-tabs.count is not declared`); write state from a callback or another event's hook, not from a `ui.render` hook (a render hook may read but not write).
- Write `$.env` names as literal strings (the `env reads:`/`env writes:` lines name each variable). [api](https://code.claude.com/docs/en/plugins/mods/api#reach-files-processes-and-the-network)
- A misspelled event is an error such as `"tool.calls" is not an event`. If an event is missing from the `hooks:` line, Claude Code will not call that hook either.
- "Claude Code refuses to load a mod that uses the mods API in a way this command can't read." [admin](https://code.claude.com/docs/en/plugins/mods/admin#review-what-a-mod-can-do)
- Also checked at validate time or load time: manifest component paths must start with `./`, resolve inside the plugin root and exist (errors `<component> path escapes plugin directory: <path>` and `<component> path not found: <path>`); strict objects such as `userConfig` options reject unknown keys. [docs-verified: manifest-reference]

What the `calls:` entries signal (admin page): `$.fs.read`/`write` (files anywhere the user can), `$.process.run`/`spawn` (programs as the user), `$.http.fetch` (network), `$.env.get`/`$.settings.read` (secrets; `env reads:` names variables), `$.env.set` (sets a variable for Claude Code and everything it starts; `env writes:`), `$.mcp.call`, `$.model.complete` (user's plan or key), `$.prompt.submit` (can send as the user), `$.session.send`. In `hooks:`, `tool.call` and `prompt.submit` mean the mod sees every tool call and prompt; `session.append` means it can rewrite each stored row; `ui.render{component=AskUserQuestion}` means it can redraw the question dialog; `tool.check` means it can approve or deny before a permission prompt appears.

#### Error and message catalogue [docs-verified]

Source: [troubleshoot](https://code.claude.com/docs/en/plugins/mods/troubleshoot) unless another link is given.

Where the line appears: in a session that hot-reloads a plugin directory (a `--plugin-dir` session, or one where hot reloading was enabled for mods Claude wrote) it is a dim transcript line; in any other interactive session (for example a marketplace-installed mod) it is in the debug log only (`claude --debug`); a `claude -p` run with `--plugin-dir` prints it to stderr in the default text output format (a refusal by another mod goes to the debug log only). The debug log has a line for every occurrence.

Refusal reasons, in the debug log as `hooks module <id> not loaded: <reason>` (example: `hooks module first-mod@inline not loaded: disableAllHooks in managed settings`):

| Reason starts with | Meaning |
| :- | :- |
| `hooks modules are turned off for installed plugins in this process` | Anthropic turned installed mods off remotely |
| `disableAllHooks in managed settings` | Organization turned off hooks from installed plugins |
| `only managed plugins and built-in plugins run` | `allowManagedHooksOnly` is set, or `disableAllHooks` is set in a settings file other than managed settings |
| `installed plugins that are not managed load no hooks module in this mode (--bare)` | Started with `--bare` |
| `another plugin of that name loads first` | Two plugins share a name; the managed or first-loaded one wins |

Messages from the built-in guard (on a machine with managed settings, or for a Team/Enterprise user):

| Message contains | Meaning |
| :- | :- |
| `mods are limited to your organization's by policy (allowManagedModsOnly)` | Only the organization's mods load; yours was not loaded (debug log, and the transcript in a hot-reloading session) |
| `tried to lift a deny rule in your settings` | Your `tool.check` hook approved a call a `deny` rule refuses; the call stays denied (transcript and debug log once per mod per session; debug log only in `claude -p`) |
| `the deny rules in your settings could not be checked for this call, so it is refused` | The guard failed while checking a call a mod approved; this is the reason Claude reads for the denied call |

Load and hook failures:

| Line | Cause and fix |
| :- | :- |
| `hooks module did not load:` + reason (file and line when it is in your code) | Top-level code threw or module could not load; fix the named error |
| `hooks module did not load: options do not fit plugin.json userConfig:` | An option violates its `userConfig` field (over `max`, a required field unset); set the value in the `pluginConfigs` entry named at the end of the line |
| `<mod>: <event> hook skipped: threw Error: boom` (general form `<mod>: <event> hook skipped: <reason>`) | A hook threw, exceeded its 10 s limit or returned the wrong shape |
| `<mod> was unloaded: it crashed the hooks worker` | Installed mods share one worker thread; a hook that blocks it (a loop that never awaits) was traced and the mod unloaded |
| `hooks: mods that run in the hooks worker are off for this session: it crashed 3 times` | The worker stopped three times with no single culprit; every non-built-in mod (the organization's included) is unloaded; reaches the transcript in every interactive session; `/reload-plugins` loads them again |
| `reload failed, the previous version stays loaded:` + reason | A saved edit broke the module; the last working version keeps running |
| `on("session.start") is registered twice without a matcher` | Same event registered twice with no matcher |
| `"/focus" refused: it is the built-in /focus` | `$.command.register` throws for a taken name; the throw skips the rest of the `session.start` hook, so register commands last or wrap in `try`/`catch` [api](https://code.claude.com/docs/en/plugins/mods/api#add-a-command) |
| `a hook changed this call's input after the model wrote it` | Auto mode denial reason when a mod's `tool.call`/`turn.step` hook or a `PreToolUse` settings hook changed the input after the classifier reviewed it; Claude is told to reissue the call as recorded; if it recurs, turn off that mod or hook or leave auto mode |

Drawing problems:

| Symptom or line | Cause and fix |
| :- | :- |
| Pane or band empty or shows Claude Code's usual content; transcript line `first-mod: ui.render (Pane) refused: Box prop "flexDirection" must be one of row, column, row-reverse, column-reverse; the engine drew its own`; debug log `ui.render (<Component>): a hook returned a tree that does not validate` + reason | The returned tree did not validate (a prop the element does not take, an element the app lacks) |
| `$.ui.open` runs and no pane appears | Call did not come from a user action and the terminal is narrower than 144 columns; open from a command or button, or check `isPlaced` |
| Hotkeys do nothing | The pane lacks keyboard focus: Ctrl+X then Tab, click, or open with `focus: true` from a command |
| Works in the terminal, not Desktop | Site or element not available there; check the render-sites and elements tables |

Other lost-state entries: edits ignored because an installed (cached) copy runs; module variables reset on every reload (use `$.state` or `$.store`); `$.state` resets on `/clear`, `/resume`, `/branch` and `session.start` does not fire again (reload in a `classic.SessionStart` hook).

Test-kit messages ([test](https://code.claude.com/docs/en/plugins/mods/test)): `declares no test(): nothing ran`; `returned neither { value } nor { deny }` (a stub for a `$` call returned a bare value); `no implementation for <name>` (for example `no implementation for clock.now`, `no implementation for command.register`, `no implementation for ui.render`); `on("ui.render") after the test first called $` (register stubs before the first call on `$`); `claude plugin test: hooks modules are turned off` plus reason with exit status 1. A failed test output has a block headed `the engine reported:`. A refused mod in a test throws on the first `$` call with a message such as `runner: refused by acme-guard: Acme policy: mods may not call process.run`.

Policy mod and org debug lines ([admin](https://code.claude.com/docs/en/plugins/mods/admin)): `refused by acme-guard:` + reason; `hooks module acme-guard@acme-tools loaded` with `tier prepend` (the mod counts as the organization's) or `tier user` (treated as a user's mod); `prependPlugins names acme-guard@acme-tools, which is not an enabled managed plugin with a hooks module; skipped`; `<id> is enabled by managed settings, but` (a plugin copied into the cache from github/git/url/npm counts as the user's).

Skill-documented transcript/debug lines for drawing: `<plugin>: ui.render (<Component>) threw while drawn: <reason>; the engine drew its own`; `<plugin>: ui.render (<Component>): <n> characters of text are drawn up to the first <m>`; `Box borderStyle "<style>" is not a border style`; `Code <n> is drawn as plain code, its source not a unified diff: <reason>`. [docs-verified: skill 2.1.296 local]

#### Events a mod can hook [docs-verified]

Source: [reference#events](https://code.claude.com/docs/en/plugins/mods/reference#events)

| Group | Events (fires when; what a hook can return) |
| :- | :- |
| Tools | `tool.call` (tool about to run; `next(e)`, `{ deny: reason }`, `{ result }`); `tool.check` (permission decision, after `tool.call` and `PreToolUse` hooks; `{ decision }` = `allow`/`ask`/`deny`); `tool.describe` (once per tool when its description is first sent; `{ description }`) |
| Prompts | `prompt.submit` (`next({ ...e, text })`, `next({ ...e, context })`, `{ drop: reason }`); `prompt.fill`, `prompt.suggest` (draft or dim suggestion text); `prompt.edit`; `prompt.compose` (system prompt render; `{ sections }` of `{ id, text, scope }`); `prompt.section` (per section; `{ text }` or `{ text: null }`); `prompt.context` (context for the first message; `{ blocks }`); `prompt.attachment` (Claude Code's own reminder messages; `{ text }` or `{ text: null }`); `skill.prompt` (`{ text }`); `attribution.text` (commit/PR attribution; `{ text }`) |
| Commands/config | `command.run` (`{ text }`, `{}`, or `next(e)`); `command.describe` (`{ description, argumentHint, isHidden }`); `config.set` (`next({ ...e, value })` or `{ deny: reason }`); `config.describe` (`{ label, description, isHidden }`) |
| Turns | `turn.start`; `turn.step` (async generator; `yield* next(e)`, or `next({ ...e, model })` / `next({ ...e, effort })`); `turn.complete` (`next(e)` or `{ text }` to show a line under the answer) |
| Session | `session.start` (once per loaded mod before the first prompt and again after a reload of that mod; NOT after `/clear`, `/resume`, `/branch`); `session.end` (`e.reason` is `clear`, `resume`, `logout`, `prompt_input_exit`, or `other`; `/branch` reports `resume`); `session.compact` (`{ skip: reason }`); `session.receive` (`{ consumed: reason }`); `session.send` (`{ isDelivered: false, reason }`); `session.append` (`next({ ...e, message })` rewrites a row's `content`); `session.attach`, `session.detach`; `session.measure` |
| Subagents | `agent.offer` (`{ isOffered: false }`); `agent.spawn` (`{ model }` or `{ deny: reason }`) |
| Interface | `ui.render`; `ui.resolve`; `ui.press`, `ui.input`, `ui.select`; `ui.focus`, `ui.scroll`; `ui.close` (`e.origin.kind` is `plugin`, `person` or `unload`); `ui.message` (a `Client` posts to its mod) |
| Other mods | `plugin.register` (a hooks module is about to load; `e.uses`; `{ refuse: reason }`); `engine.create` (the `$` for this mod is being built; return a changed `$` to add or withhold a namespace) |
| Telemetry | `telemetry.log`, `telemetry.mark` (`next(e)` or `{ deny: reason }`) |
| Settings hooks | `classic.<Event>` |
| `$` calls | every `$.ns.method` as `ns.method` (`next(e)`, `{ deny }`, `{ value }`) |

Later additions found in changelog/skill (not in the reference table I read): `prompt.autocomplete` (v2.1.292), `prompt.mention`, `process.spawn`, `ui.fault` (v2.1.289), `ui.copy`, `ui.notify` (v2.1.295), `state.set`, `env.set`. [docs-verified: changelog; skill 2.1.296 local]

#### The `$` API namespaces [docs-verified]

Source: [reference#mods-api-methods](https://code.claude.com/docs/en/plugins/mods/reference#mods-api-methods)

| Namespace | Methods |
| :- | :- |
| `$.plugin` | `name`, `root` |
| `$.ui` | `resolve`, `invalidate`, `open`, `close`, `panes`, `focus`, `scroll`, `toast`, `status`, `log`, `notice`, `ask`, `copy`, `blit` (later: `selection` v2.1.288, `notify` v2.1.295) |
| `$.command` | `register`, `run`, `list` |
| `$.tool` | `register`, `call`, `check`, `list` |
| `$.agent` | `register`, `spawn`, `list` |
| `$.model` | `complete`, `fork`, `classify` |
| `$.prompt` | `submit`, `read`, `fill`, `suggest`, `compose` (`submit({ text, asUser: true })` sends as the user's own words) |
| `$.turn` | `abort` |
| `$.session` | `messages`, `cwd`, `root`, `model`, `turns`, `id`, `repo`, `surfaces`, `usage`, `version`, `compact`, `send`, `append`, `authorize` |
| `$.config` | `list`, `set` |
| `$.settings` | `read` |
| `$.env` | `get`, `set` |
| `$.fs` | `read`, `write` (not atomic), `list`, `exists`, `stat`, `ancestors` |
| `$.store` | `get`, `set`, `delete`, `keys` |
| `$.state` | `get`, `set` (helpers `atom`, `read`, `update`, `derive`, `memberOf` imported from `claude-code`) |
| `$.clock` | `now`, `sleep`, `after`, `every` |
| `$.http` | `fetch` |
| `$.process` | `run`, `spawn` |
| `$.mcp` | `call`, `connect` |
| `$.audio` | `play`, `speak` |
| `$.telemetry` | `log`, `mark` (a record is sent only when Claude Code or a built-in mod raised it) |

Key behaviors from the guides [docs-verified: api, interface]:

- `$.command.register({ name, description, argumentHint?, immediate? })` then `command.run` returning `{ text }` or `{}`; `immediate: true` lets it run while Claude works.
- `$.tool.register({ name, description, inputSchema })` is seen by Claude as `mcp__<plugin>__<name>` (served by a `tool.call` hook filtered to that full name and returning `{ result }`). The skill adds that it sits behind ToolSearch unless `isDeferred: false` (v2.1.293 changelog) and that `$.agent.register` makes `<plugin>:<name>`. [docs-verified: skill 2.1.296 local]
- `$.model.complete({ model, system, prompt, maxTokens, timeoutMs })` resolves to `{ isAnswered, text, usage }` or `{ isAnswered: false, reason }`; it rejects only for a request Claude Code will not send. `$.model.fork({ prompt })` asks over the current conversation, served from the prompt cache. Both use the user's plan or key. From v2.1.292 `prompt`/`system` accept `{ text, cache }` blocks. [docs-verified: changelog; skill]
- `$.clock.every(ms, fn)`/`after(ms, fn)` return a timer with `cancel()`; timers stop when the module reloads; a throwing callback goes to the debug log and the timer keeps running.
- `$.ui.status(text)` (a line under the prompt starting `⚠` and the mod name), `$.ui.toast(text)` (top right), `$.ui.log(text)` (dim transcript line starting `●` that Claude does not read), `$.ui.ask(question, options)` (the dialog Claude uses to ask; rejects on dismissal, on "Chat about this", and in `claude -p`; the wait inside a `$` call does not count against the 10 s limit).
- `$.prompt.submit({ text })` queues a turn and resolves when that turn starts, so do not await it in a handler that runs while Claude works.
- `$.session.send({ to, text })` with `to` as `{ sessionId }`, `{ agentId }` or a string address; resolves `{ isDelivered: true }` or `{ isDelivered: false, reason }`.
- `$.process.run(argv)` has no shell; resolves `{ exitCode, stdout, stderr }` for any exit code; rejects if the program cannot start or is still running at the timeout. `$.http.fetch(url, init)` resolves `{ status, ok, headers, text }`. `$.fs.list` returns `{ name, kind, size, isLink }`; relative paths are under the session's working directory.

#### Render sites and elements [docs-verified]

Source: [reference#render-sites](https://code.claude.com/docs/en/plugins/mods/reference#render-sites), [interface](https://code.claude.com/docs/en/plugins/mods/interface), [gallery](https://code.claude.com/docs/en/plugins/mods/gallery)

- Render sites (value of `e.component` in a `ui.render` hook; `e.surface` is `terminal` or `desktop`): `Pane` (title, isFocused, bodyColumns, placement, scroll, view; requestId is the pane id), `AbovePrompt` (hasSurvey, isWorking, maxRows, bodyColumns, scroll, view), `UserMessage`, `AssistantMessage`, `ToolUse`/`ToolResult`/`ToolGroup`, `CommandOutput`, `AskUserQuestion`, `ToolProgress` (terminal only), `Spinner` (word, message, suffix, mode), `TurnDuration` (terminal only), `InfoNotice` (terminal only), `SessionMode`, `PromptHint`. The permission prompt is not a render site and cannot be changed.
- Elements from `$.ui.resolve(e)`: `Box`, `Text`, `Button`, `Link`, `Code`, `Markdown`, `Input`, `Select`, `Client` (both), `Svg` (desktop only), `Raster` and `Image` (terminal only).
- `Button` rules: `action` names a keybinding action; a digit `hotkey` on a band button also fires when the digit is typed alone into an empty prompt and pauses; two buttons with the same hotkey give it to the later one; `autoFocus: false` is refused (omit the prop); `hotkey` is one digit or lowercase letter; `plain: true` drops the brackets (`1: One`). Esc returns focus to the prompt; a mod cannot bind Tab or arrows.
- A pane: `await $.ui.open({ id, title, focus, closeOnEscape, holdToasts, rows, columns })` resolves `{ isPlaced }` (and `reason` when false); `closeOnEscape: false` is refused; a pane opens with keyboard focus only while the prompt is empty. Pane keyboard: Ctrl+X then Tab focuses a pane; Tab/Up/Down/Enter/Esc as documented in the interface page.
- A pane is a sidebar beside the transcript in a wide fullscreen terminal, otherwise a framed region above the prompt. The band above the prompt is shared by all mods: a returned tree replaces what later mods draw there; keep theirs by placing `await next(e)`'s result among the children of a `Box`.
- Claude Code redraws a site when its props or the terminal width change, never on a timer; call `$.ui.invalidate('ui.render')` after your own data changes (or use `$.state`, which redraws the readers automatically).

#### State [docs-verified]

Source: [interface#keep-state](https://code.claude.com/docs/en/plugins/mods/interface#keep-state)

| Keep it in | It lasts until | Use it for |
| :- | :- | :- |
| A module-level variable | The module reloads (every save during development) | Values you can lose |
| `$.state` | The session ends, or `/clear`, `/resume`, `/branch` runs; survives a module reload | Values a drawing depends on |
| `$.store` | The mod deletes it, or no session reads/writes the store for `cleanupPeriodDays`; kept as a JSON file of the plugin's own under `~/.claude/plugins/store/` | Settings, history |

- `$.store` is shared by every session on the machine; `get` then `set` is not atomic. Mitigate with one key per item and by re-reading right before writing. `$.fs.write` is also not atomic.
- After `/clear`/`/resume`/`/branch`, copy saved values from `$.store` into `$.state` in a `classic.SessionStart` hook with `{ source: ['clear', 'resume', 'fork'] }` (a `/branch` reports `fork`). `classic.SessionStart` also fires at startup and after compaction (which does not reset `$.state`), hence the filter.
- State helpers: `import { atom, read, update } from 'claude-code'`; `const count = atom({ plugin: 'hello-tabs', key: 'count' }, 0)`; `await read($, count)` in a render hook subscribes the site; `update($, count, v => v + 1)` writes from a callback.

#### The test kit [docs-verified]

Source: [test](https://code.claude.com/docs/en/plugins/mods/test)

- `claude plugin test [directory]` runs `*.test.ts` / `*.test.tsx`; exit 1 on failure. No session, sign-in or network.
- Kit imports: `import { expect, mock, test, tier } from 'claude-code/testing'` (also `describe` per the d.ts header). `test(name, [{ plugins, options, timeoutMs }], async ($, on) => ...)`.
- In a test `$` raises events by name and runs them through your hooks (`$.tool.call`, `$.command.run`, `$.prompt.submit`, `$.session.start`, `$.turn.complete`, `$.classic.Stop`, ...), and `on` registers stubs that stand where Claude Code does. Stubs for `$` API calls return `{ value }` (or `{ deny }` which makes the call reject); stubs for events return the event's own result (`{ result: 'ok' }` for `tool.call`). `$.ui.invalidate` and `$.state` are answered by the kit; `$.clock` needs `mock.clock(on)` (`advance`, `set`, `now`, `settle`, `sleep`); `mock.store(on, entries)`, `mock.env(on, vars)`, `mock.session(on)`.
- Rules: register every stub before the first call on `$`; `session.start` does not auto-run (raise it with `$.session.start({ surface: 'terminal', isInteractive: true, cwd: '/work' })`); a `ui.render` hook that returns `next(e)` needs a `ui.render` stub; a `turn.step` stub is an async generator.
- Drawings: `const ui = await $.ui.mount({ plugin, component, requestId, surface, viewport, props })` returns a handle with `press({ key })`, `input({ key, text, kind? })`, `select({ key, value })`, `find({ key | type, text })`, `unmount()` (the d.ts header adds `key` for keys). Mount once per surface (`terminal`, `desktop`, and per the header `vscode`, `mobile`). It tests the tree and its validity, not paint.
- Judging mods: `tier('prepend'|'append'|'builtin')` at the top of the file, and `test(name, { plugins: [{ name, register, tier? }] }, ...)` for inline mods to be admitted or refused.
- `expect` assertions: `toBe`, `toEqual`, `toMatch`, `toMatchObject`, `toContain`, `toBeDefined`, `toBeUndefined`, `toThrow`, and `.not`.

#### Security model and enterprise controls [docs-verified]

Source: [overview#decide-whether-to-trust-a-mod](https://code.claude.com/docs/en/plugins/mods/overview#decide-whether-to-trust-a-mod), [admin](https://code.claude.com/docs/en/plugins/mods/admin), [permissions](https://code.claude.com/docs/en/permissions), [permission-modes](https://code.claude.com/docs/en/permission-modes)

- A mod is code that runs with the user's permissions inside Claude Code's process. It is not sandboxed. With sandboxing on, the sandbox isolates the Bash commands Claude runs; a process a mod starts runs outside it. A mod can read and write any file the user can, start processes, make network requests, read environment variables and settings (including API keys), see every prompt and tool call, rewrite them, submit a prompt as if typed, message other sessions, approve a tool call before the user is asked, and spend the user's usage. A mod cannot change the permission prompt.
- A mod that approves tool calls (`tool.check`) can approve a call that an `ask` rule would prompt for or that a non-managed `PreToolUse` hook blocked. In auto mode a mod-approved call skips the classifier. Where the guard loads, it cannot approve a call that a `deny` rule refuses (unless `allowModsToOverrideDenyRules`), and a managed `PreToolUse` block is final. Neither covers a mod's own `$.fs`/`$.process` calls (with `Read(.env)` denied a mod can still read it via `$.fs.read`). `$.http.fetch` obeys network policy (web fetching off, nonessential traffic off); a program started by `$.process.run` does not.
- A `--plugin-dir` directory is a protected path "because Claude Code reloads and runs a mod's code from it when a file changes": `default`/`acceptEdits` prompt, `auto` routes to the classifier, `dontAsk` denies, `plan` allows or routes depending on availability, `bypassPermissions` allows. `~/.claude` is a protected path too. [permission-modes](https://code.claude.com/docs/en/permission-modes)
- Built-in guard `sec-default@builtin` (id `cc-plugin-sec-default@builtin` in `/plugin`, `pluginConfigs` and the debug log) loads ahead of every installed mod when the machine has managed settings OR the user is signed in with a Team/Enterprise plan. API-key, Bedrock, Vertex/Agent Platform and Foundry users get it only with managed settings. It cannot be turned off by users. It protects: managed hooks (what they receive/decide), the system prompt, managed `CLAUDE.md` and instructions, settings reads, and managed MCP tools/descriptions. Everything else is allowed. It fails closed (if it cannot read managed settings it refuses every user's mod; if it cannot check deny rules for an approved call it refuses the call).
- Guard options go in managed settings under `pluginConfigs["cc-plugin-sec-default@builtin"].options`:

```json
{ "pluginConfigs": { "cc-plugin-sec-default@builtin": { "options": { "allowManagedModsOnly": true } } } }
```

  `allowManagedModsOnly` (only the organization's mods and built-ins load; no `--plugin-dir`, installed or Claude-written mod loads; users' settings hooks, status lines and `/goal` keep working) and `allowModsToOverrideDenyRules` (a user's mod may approve a call a `deny` rule refuses). Options are read only under this exact id and only from managed settings (not user/project/local settings or `--settings`). If `prependPlugins` is set it must name the guard (`prependPlugins` accepts `sec-default@builtin`; `pluginConfigs` does not).
- Policy ladder (admin "Choose how much to allow"): no installed mods with hooks untouched = `allowManagedModsOnly`; no mods and no hooks at all = managed `disableAllHooks: true`; only the organization's mods = guard option plus organization-owned mods; any mod from approved marketplaces = marketplace restrictions plus `disableSideloadFlags: true` (also rejects `--agents`/`--mcp-config` and keeps Claude-written mods from loading); any mod with your own mod as checker = your mod and `sec-default@builtin` in `prependPlugins`. `allowManagedHooksOnly` is wider: it also blocks hooks in user settings files.
- A mod counts as the organization's only when all three hold: managed `enabledPlugins` is `true` for it; managed settings name its marketplace as a directory by absolute path (an `extraKnownMarketplaces` entry does that); and the marketplace lists the plugin by a relative path so it loads in place. A plugin copied into the cache (github, git, url, npm) counts as the user's. The directory must be writable only by an administrator. Example managed settings:

```json
{ "extraKnownMarketplaces": { "acme-tools": { "source": { "source": "directory", "path": "/opt/acme/claude-plugins" } } },
  "enabledPlugins": { "acme-guard@acme-tools": true },
  "prependPlugins": ["acme-guard@acme-tools", "sec-default@builtin"] }
```

- `prependPlugins`/`appendPlugins` come from managed settings only (user settings only on a machine with no managed settings for a user not on Team/Enterprise). `prependPlugins` replaces the default list, so name `sec-default@builtin` to keep the guard.
- Policy mod: hook `plugin.register` and return `{ refuse: 'reason' }` (for example when `e.tier === 'user'` and `e.uses.calls` includes `process.run` or `process.spawn`). `e.tier` is `prepend`, `user`, `append` or `builtin`; `e.uses.calls` entries are spelled without `$.`. Audit by hooking `tool.call` and `fs.write` and logging `next.origin.plugin` with `$.ui.log(..., { to: 'debug' })`. To block one call without refusing the whole mod, return `{ deny }` from a hook on that call's name. Add `.catch` to fail closed. If the worker crashes three times, every non-built-in mod (yours included) is unloaded until `/reload-plugins`; `--safe-mode` also runs without them.

#### Built-in mods [docs-verified]

Source: [overview#mods-built-into-claude-code](https://code.claude.com/docs/en/plugins/mods/overview#mods-built-into-claude-code)

| Name in `/plugin` | What it does | How to turn it off |
| :- | :- | :- |
| `cc-plugin-agents-md` | Loads `AGENTS.md` as project instructions | Disable in `/plugin`, or choose which instruction files load |
| `cc-plugin-diff` | Takes over `/diff` and draws its pane (interactive terminal sessions) | Disable in `/plugin` (`/diff` stays with the built-in version) |
| `cc-plugin-plugin-authoring` | Gives Claude the `plugin-authoring` skill; no mod code | Disable in `/plugin` |
| `cc-plugin-sec-default` | The guard | Cannot be turned off by users |
| `cc-plugin-telemetry` | Sends analytics records of Claude Code and built-in mods | Disable in `/plugin`, or `DISABLE_TELEMETRY` |
| `cc-plugin-you-should-know` | Side agent that surfaces notes above the prompt on long tasks (v2.1.287); disabled by default; `/plugin enable cc-plugin-you-should-know@builtin` | Disable in `/plugin` |

Built-ins cannot be updated or uninstalled and are listed under **Built-in** in the Installed tab. Public source: `diff`, `agents-md`, `sec-default`, `telemetry` in the repo `mods/` directory, each a complete plugin with hooks module and tests.

#### Feature and version timeline [docs-verified: changelog / docs / skill]

| Version | Feature |
| :- | :- |
| v2.1.145 | `claude plugin validate --strict` |
| v2.1.157 | `claude plugin init` |
| v2.1.259 | `claude plugin validate --json` |
| v2.1.260 | `/reload-plugins` in non-interactive sessions |
| v2.1.265 | A folder of plugins via `--plugin-dir` |
| v2.1.269 | `userConfig` rows in `/config` |
| v2.1.271 | `userConfig` string `options`; (repo d.ts stamped 2.1.271) |
| v2.1.275 | `/plugin install <plugin> --marketplace <source>` |
| v2.1.280 | `CLAUDE_CODE_PLUGIN_DIRS` |
| v2.1.287 | Claude Mods on by default; `CLAUDE_CODE_PLUGIN_DIR_WATCH`; `you-should-know` built-in; `CLAUDE_CODE_ENABLE_FUNCTION_HOOKS` ignored |
| v2.1.288 | `$.ui.selection()` |
| v2.1.289 | `ui.fault`; fix for installed mods not loading in the first session after an upgrade |
| v2.1.290 | `serverToolUses`; `ceiling` in `tool.check`; gating-hook lines in validate; fix for a `prompt.submit` drop after `next(e)` being silently ignored; `ThemeKey`/`Color` types |
| v2.1.292 | `prompt.autocomplete`; caching in `$.model.complete`; workflow agents in `agent.spawn` |
| v2.1.293 | `isDeferred` (tool registration/describe) |
| v2.1.295 | `$.ui.notify`; Button children; types written only where a mod is developed; message when a mod denies after the tool already ran; organization toasts first |
| build 2.1.296 | Bundled `plugin-authoring` skill and d.ts used for cross-checking |

The 2.1.280 to 2.1.286 changelog entries could not be retrieved.

### Inferences

- [inferred] Time budget design: since waiting inside `next` or a `$` call does not count against the 10 s limit but time spent awaiting your own promises does, long work must be done through `$.process.run`, `$.model.complete`, `$.clock` or other `$` calls and not in a hook's own code. A hook that holds a tool call should do its waiting inside `$.ui.ask` (as the docs' example does).
- [inferred] A guard `tool.call` hook is safest as the skill pattern `.catch(($, e, next) => next.called ? next(e) : { deny })` combined with matching `tool.check` logic if the guard is meant to override approvals, because skipped hooks fail open by default.
- [inferred] Only one module per mod (single `modules` entry) shares module-level variables across all of that mod's hooks; mods cannot share variables with each other, only through `$.store`, `$.state`, or the `engine.create`-added namespaces (as the telemetry built-in does).
- [inferred] A mod loaded from a skills-dir folder (`~/.claude/skills/<name>`) is a convenient always-on personal mod: the skill says such folders are watched like `--plugin-dir` folders, and the plugins docs say they load in every session with no flag.
- [inferred] Windows paths: `CLAUDE_CODE_PLUGIN_DIRS` uses `;` as separator on Windows (documented), but the docs say nothing else platform-specific about hooks modules.

### Gaps

- Exact per-event `Args`/result type details are only in the generated d.ts (not on pages); the docs list shorthand returns only.
- The reference lists events without `prompt.autocomplete`, `prompt.mention`, `process.spawn`, `ui.fault`, `ui.copy`, `ui.notify`, `state.set`, `env.set`; I know of them from the changelog and skill, not from a docs table.
- The VS Code and mobile surfaces appear in the d.ts (`terminal`, `desktop`, `vscode`, `mobile`) while the docs say VS Code and mobile do not draw mods; I could not reconcile the two. Likewise `session.start` "not after `/clear`" vs `session.end` with `reason: 'clear'` is as written; treat the `classic.SessionStart` workaround as the documented path.
- Whether `$.store` entries are namespaced per plugin is stated as "of your plugin's own" in the guides but the exact file name is not given beyond `~/.claude/plugins/store/`.
- The docs do not state the format or location of the worker's crash diagnostics beyond the log lines above.
- Mods in Windows-native environments, and any per-OS differences, are not discussed in the mods pages.

---

## KQ4 - What do the related plugin, marketplace, settings and hook docs say that applies to mods?

### Takeaway

Everything about manifests, userConfig, dependencies, loading precedence, CLI commands, marketplaces and organization controls is in the ordinary plugin docs and applies to a plugin that contains a mod unchanged. The only mod-specific entries outside the mods section are protected-path and `tool.check` notes in the permissions pages, the `hooks` page intro, and rows in the CLI/settings/env references. Several settings-reference detail sections could not be retrieved.

### Cited Findings

#### Manifest reference [docs-verified]

Source: [plugins/manifest-reference](https://code.claude.com/docs/en/plugins/manifest-reference), [plugins/components](https://code.claude.com/docs/en/plugins/components)

- `name` is the only required field: kebab-case, no spaces, `@`, `:` or path separators. Anthropic-looking names (such as a `claude-` prefix) fail validation.
- Fields: `$schema`, `displayName`, `version`, `description`, `author { name (required), email, url }`, `homepage` (must parse as a URL), `repository`, `license`, `keywords`, `metadata` (v2.1.222), `defaultEnabled` (default true), `dependencies`, `settings` (only `agent` and `subagentStatusLine` take effect), `userConfig`, `channels`, `skills`, `commands`, `agents`, `hooks`, `mcpServers`, `lspServers`, `outputStyles`, `workflows`, `experimental.{themes,monitors,evals}`.
- Unknown top-level keys are stripped with a warning. Strict objects (`userConfig` options, `channels`, `lspServers`, `monitors`) error on unknown keys.
- Component paths must start with `./`, resolve inside the plugin root and exist. Errors: `<component> path escapes plugin directory: <path>`, `<component> path not found: <path>`.
- The manifest `hooks` key (path, inline object or array) merges with `hooks/hooks.json`; the docs do not say whether a manifest-level `hooks` object can carry `modules`.
- Variables: `${CLAUDE_PLUGIN_ROOT}`, `${CLAUDE_PLUGIN_DATA}` (a persistent per-plugin directory, `~/.claude/plugins/data/<id>/`), `${CLAUDE_PROJECT_DIR}`. Only `plugin.json` goes inside `.claude-plugin/`; other directories sit at the plugin root.

#### Dependencies [docs-verified]

Source: [plugins/dependencies](https://code.claude.com/docs/en/plugins/dependencies)

- Dependency forms and tag scheme as listed in KQ2.
- Exact error strings: `Dependency "X@mkt" ... is not in the allowlist`; `has no git tag satisfying`; `has conflicting version requirements`; `Requires "..." ~2.1.0, installed 3.0.0`; `is disabled — enable it or remove the dependency`.

#### Loading, ids, precedence and caching [docs-verified]

Source: [plugins/loading](https://code.claude.com/docs/en/plugins/loading)

- Plugin id suffixes: `@<marketplace>`, `@inline` (from `--plugin-dir`, `--plugin-url`, `CLAUDE_CODE_PLUGIN_DIRS`), `@skills-dir`, `@synced`; `inline`, `skills-dir` and `synced` are reserved marketplace names. `@builtin` is the id suffix of built-in mods (for example `sec-default@builtin`, `cc-plugin-you-should-know@builtin`).
- Precedence when plugins share a name: (1) managed `enabledPlugins`; (2) `--plugin-dir` / `--plugin-url` / `CLAUDE_CODE_PLUGIN_DIRS`; (3) installed marketplace plugin; (4) skills-dir plugin; (5) synced plugin. Error line `--plugin-dir copy of "<name>" ignored: plugin is locked by managed settings`; debug line `Plugin "<name>" from --plugin-dir overrides installed version`. This is the same mechanism behind the mod refusal reason `another plugin of that name loads first`.
- A marketplace-installed plugin is copied to `~/.claude/plugins/cache/<marketplace>/<plugin>/<version>/` and cached by version; orphaned versions are removed after 14 days. A relative-path plugin in a local-directory marketplace loads in place.
- Version resolution: manifest `version` first, then the marketplace entry `version`, then the commit SHA (12 characters).
- Node dependency install runs only when `package.json` plus a lockfile (`bun.lock`, `bun.lockb`, `npm-shrinkwrap.json`, `package-lock.json`) exist, with `--ignore-scripts`, a 60 s timeout, and no way to turn it off.

#### CLI reference [docs-verified]

Source: [plugins/cli-reference](https://code.claude.com/docs/en/plugins/cli-reference), [cli-reference](https://code.claude.com/docs/en/cli-reference)

- `claude plugin test [directory]` runs `*.test.ts`/`*.test.tsx` and exits 1 on failure. `claude plugin validate <path> [--strict] [--json]` as described in KQ3. `claude plugin install`, `list` (prints `Version`, `Scope`, `Status`), `update`, `disable`, `configure`, `tag`, `prune`, `marketplace add`.
- Session commands: `/plugin`, `/plugin validate <path>`, `/plugin install <plugin> --marketplace <source>` (v2.1.275+), `/plugin configure`, `/plugin enable <id>`, `/reload-plugins [--force]`.
- `--plugin-dir` accepts a directory or `.zip`; `--plugin-url`; `--safe-mode`; `--bare`; `disableSideloadFlags` rejects the sideload flags.
- `claude plugin init` (v2.1.157+) scaffolds a plugin under `~/.claude/skills` that loads every session; it is not a mod scaffold.

#### Marketplace, publish and organization controls [docs-verified]

Source: [marketplace-reference](https://code.claude.com/docs/en/plugins/marketplace-reference), [publish](https://code.claude.com/docs/en/plugins/publish), [org](https://code.claude.com/docs/en/plugins/org), [install](https://code.claude.com/docs/en/plugins/install), [managed-settings](https://code.claude.com/docs/en/managed-settings)

- `marketplace.json` required fields are `name`, `owner` and `plugins`; optional `metadata`, `allowCrossMarketplaceDependenciesOn`, `renames`. Plugin entries carry `name` and `source` (relative path, GitHub/git/URL/npm).
- Org control matrix keys: `strictKnownMarketplaces`, `blockedMarketplaces`, `syncClaudeAiPlugins`, `disableSideloadFlags`, `disableCommandPluginSources`, `allowManagedHooksOnly`, `strictPluginOnlyCustomization`, `pluginSuggestionMarketplaces`, `pluginTrustMessage`, `allowedChannelPlugins`. Aliases `allowedMarketplaces` and `additionalMarketplaces` require v2.1.232.
- Environment: `CLAUDE_CODE_PLUGIN_SEED_DIR`, `CLAUDE_CODE_PLUGIN_CACHE_DIR`, `CLAUDE_CODE_SYNC_PLUGIN_INSTALL`.
- Org marketplace pattern: `extraKnownMarketplaces` + `enabledPlugins` + `prependPlugins` (see KQ3). The admin page's table of "what a user can load as a mod" under each existing plugin control: no controls = any marketplace, any `--plugin-dir`, and Claude-written mods; marketplace allowlist = approved marketplaces and `--plugin-dir` (Claude-written mods load only if the allowlist includes `skills-dir`); allowlist plus `disableSideloadFlags` = approved marketplaces only.
- `allowManagedHooksOnly` blocks user, project, local and plugin hooks except plugins force-enabled in managed `enabledPlugins`.
- Installing a plugin that contains a mod is covered by the standard plugin install flow "without changes". [overview](https://code.claude.com/docs/en/plugins/mods/overview#install-or-update-a-mod)

#### Settings reference and environment variables [docs-verified for what is stated; detail sections not retrieved]

Source: [settings-reference](https://code.claude.com/docs/en/settings-reference), [env-vars](https://code.claude.com/docs/en/env-vars), [reference#settings-and-environment-variables](https://code.claude.com/docs/en/plugins/mods/reference#settings-and-environment-variables)

| Name | Where | Effect (as the mods reference states it) |
| :- | :- | :- |
| `CLAUDE_CODE_PLUGIN_DIRS` | Environment, or `env` in `~/.claude/settings.json` | Plugin directories to load like `--plugin-dir` |
| `CLAUDE_CODE_PLUGIN_DIR_WATCH` | Environment | `1` reloads `--plugin-dir` mods on save in long-running non-interactive sessions |
| `prependPlugins`, `appendPlugins` | Managed settings (user settings only on a machine with no managed settings, for a user not on Team/Enterprise) | Lists of plugin ids; run before/after all user-installed mods, in listed order |
| `allowManagedModsOnly`, `allowModsToOverrideDenyRules` | Managed settings, as options on the built-in guard | See KQ3 |
| `allowManagedHooksOnly` | Managed settings | Blocks hooks and installed mods that are not the organization's |
| `disableAllHooks` | Any settings file | In managed settings, no mod or hook from an installed plugin runs; in your own settings, what your organization manages keeps running |
| `disableSideloadFlags` | Managed settings | Rejects `--plugin-dir` and `--plugin-url` at startup |
| `pluginConfigs` | User or managed settings | `userConfig` values keyed by plugin id, or `<name>@inline` |
| `cleanupPeriodDays` | Settings | Default 30, minimum 1, 0 fails validation ([claude-directory](https://code.claude.com/docs/en/claude-directory)); per create/interface pages it ages out the session's `dev-mods` folder and idle `$.store` data |
| `CLAUDE_CODE_ENABLE_FUNCTION_HOOKS` | Environment | Ignored from v2.1.287 |
| `DISABLE_TELEMETRY` | Environment | One way to turn off the `telemetry` built-in mod's records |

- The mods pages link to settings-reference anchors `#disableallhooks`, `#what-runs-under-allowmanagedhooksonly`, `#disablesideloadflags` and `#cleanupperioddays`; the settings-reference page I could read had those as index rows only.

#### Permissions and permission modes [docs-verified]

Source: [permissions#extend-permissions-with-hooks](https://code.claude.com/docs/en/permissions), [permission-modes#protected-paths](https://code.claude.com/docs/en/permission-modes)

- A mod handling `tool.check` can approve an action before the auto-mode classifier, and the classifier then does not check it; `ask` rules and non-managed `PreToolUse` blocks can be overridden; `deny` rules hold where the guard loads.
- Protected-path behavior for a `--plugin-dir` directory and `~/.claude` is listed in KQ3.

#### Hooks page [docs-verified]

Source: [hooks](https://code.claude.com/docs/en/hooks)

- The intro defines a mod and says the settings hooks on the page keep working alongside mods. Plugin `hooks/hooks.json` has an optional top-level `description` and a `hooks` key in the settings shape. Settings hook events (`SessionStart`, `Setup`, `UserPromptSubmit`, `PreToolUse`, `PostToolUse`, `Stop`, `SessionEnd`, `PreCompact`, and more) map to `classic.<Event>` events that mods can hook.

#### Agent SDK and claude-directory [docs-verified]

- Agent SDK plugins: `plugins: [{ type: "local", path }]`, `~` is not expanded. The page does not mention mods or hooks modules. [agent-sdk/plugins](https://code.claude.com/docs/en/agent-sdk/plugins) The overview's where-mods-run table says hooks run in `claude -p` and the Agent SDK without drawing.
- `claude-directory` documents `cleanupPeriodDays` (default 30, min 1) but has no `dev-mods` entry. [claude-directory](https://code.claude.com/docs/en/claude-directory)
- The `plugins/security` page text I fetched contained no mention of mods; the mods pages link to it for what any plugin can do. [security](https://code.claude.com/docs/en/plugins/security)

#### Discrepancies found while cross-reading [docs-verified]

- Repo README says "Hooks modules load only where function hooks are enabled" and calls the API "early access"; the docs say mods are on by default from v2.1.287 and `CLAUDE_CODE_ENABLE_FUNCTION_HOOKS` is ignored. The README is stale relative to the docs. [mods/README.md](https://raw.githubusercontent.com/anthropics/claude-code/main/mods/README.md)
- The repo `mods/types/claude-code.d.ts` is stamped 2.1.271; the file bundled with 2.1.296 is newer. Prefer the generated copy beside your mod.
- Launch article gives no version number; the version (v2.1.287) comes from the docs and changelog.
- README test and type-check commands: `claude plugin test mods/diff`, `tsc -p mods/tsconfig.json`.

### Inferences

- [inferred] For publishing a mod, use the standard plugin flow (marketplace.json, version in plugin.json, git tags if others depend on it) and treat the mods pages only for runtime behavior.
- [inferred] The settings-reference rows for `disableAllHooks`, `allowManagedHooksOnly`, `disableSideloadFlags` are consistent with the mods pages (which restate their effects), so the missing detail sections are low risk.
- [inferred] A mod author who wants to depend on another mod's added namespace must list it in `dependencies` and publish it in the same or an allowed marketplace (cross-marketplace dependencies need `allowCrossMarketplaceDependenciesOn`).

### Gaps

- Not retrieved: settings-reference detail sections for `disableAllHooks`, `allowManagedHooksOnly` (and "What runs under allowManagedHooksOnly"), `disableSideloadFlags`, `cleanupPeriodDays`, `pluginConfigs`, `prependPlugins`, `appendPlugins`; the tail of env-vars; changelog entries 2.1.280 to 2.1.286; the portion of the repo d.ts beyond about character 100,000.
- No official docs page documents `claude plugin test` options beyond the `[directory]` argument and exit code, nor `claude plugin validate`'s `--json` schema in full.
- No dedicated documentation for publishing mods to Anthropic's directory beyond the general `plugins/publish` flow.
- GitHub issue #91870 (design discussion) and the `claude-code-playground` sample READMEs were not read.
