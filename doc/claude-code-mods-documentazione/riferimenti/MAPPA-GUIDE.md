# Mappa della documentazione ufficiale

Per ogni guida sono riportate sezioni presenti nella pagina acquisita. I titoli originali sono locator della fonte, non traduzioni integrali. Guide italiane e raccomandazioni sono nella cartella documentazione.

## S01 · Plugins overview

Fonte: https://code.claude.com/docs/en/plugins/overview.md

- Understand what a plugin is
- Decide whether you need a plugin
- What an enabled plugin adds to your sessions
- Get plugins from a marketplace
- Make an installed plugin available in your session
- Tell Anthropic's marketplaces from third-party ones
- Understand install scopes
- Next steps

## S02 · Install and manage plugins

Fonte: https://code.claude.com/docs/en/plugins/install.md

- Install a plugin
- Choose an install scope
- Install from your shell
- Add a marketplace
- Add a marketplace and install in one command
- Add a private marketplace
- Manage installed plugins
- Manage plugins synced from claude.ai
- Uninstall a plugin the project enables
- See what an installed plugin adds to your sessions
- Find plugins you no longer use
- Plugins with dependencies
- Manage plugins from your shell
- Keep plugins updated
- Turn auto-update on or off for a marketplace
- Update plugins now
- Auto-update from a private marketplace
- Manage marketplaces
- Next steps

## S03 · Anthropic's marketplaces

Fonte: https://code.claude.com/docs/en/plugins/anthropic-marketplaces.md

- Anthropic's marketplaces
- The demo marketplace in `anthropics/claude-code`
- Find plugins in the official marketplace
- Browse and install from Anthropic's marketplaces
- Add the community or demo marketplace
- Third-party marketplaces
- Next steps

## S04 · Code intelligence plugins

Fonte: https://code.claude.com/docs/en/plugins/code-intelligence.md

- Install a code intelligence plugin
- See what Claude gains
- Read the diagnostics yourself
- Accept or dismiss the recommendation dialog
- When the recommendation dialog appears
- Respond to the recommendation dialog
- Turn recommendations back on
- Troubleshoot code intelligence
- Add a language without an official plugin
- Next steps

## S05 · Plugin security and trust

Fonte: https://code.claude.com/docs/en/plugins/security.md

- Understand what a plugin can do
- Official marketplace names
- Review a plugin before you install
- Remove a plugin you no longer trust
- Recognize when Claude Code refuses or warns
- Trust warning before you install
- Untrusted marketplace sources and failed integrity checks
- Enforce plugin controls for your organization
- Find plugins in telemetry
- Next steps

## S06 · Create a Claude Code plugin

Fonte: https://code.claude.com/docs/en/plugins/create.md

- Decide when to use a plugin
- Create your first plugin
- Plugin layout
- Develop without a marketplace
- Test and debug
- A component path isn't found
- `--plugin-dir` at a marketplace root doesn't load the plugins under `plugins/`
- The plugin loads but its skills are missing
- The `userConfig` dialog never appears
- Check that the plugin changes Claude's behavior
- Next steps

## S07 · Add components to a plugin

Fonte: https://code.claude.com/docs/en/plugins/components.md

- Explore the plugin directory
- Add each kind of component
- Skills
- Commands
- Agents
- Hooks
- MCP servers
- LSP servers
- Executables
- Default settings
- Themes and output styles
- Channels
- Monitors
- When the configuration dialog appears
- Install dependencies into the data directory
- Next steps

## S08 · Plugin dependencies

Fonte: https://code.claude.com/docs/en/plugins/dependencies.md

- Declare dependencies
- Declare a dependency with a version constraint
- Bundle plugins for a team
- Depend on a plugin from another marketplace
- Test a plugin and its dependency locally
- Create a release tag
- Constrain a dependency that has a non-git source
- How dependencies behave for your users
- How a constraint resolves against tags
- Confirm the resolved version
- Combine constraints from several plugins
- See also

## S09 · Test plugins with evals

Fonte: https://code.claude.com/docs/en/plugin-evals.md

- Requirements
- How an eval run works
- What happens in a run
- How a case is scored
- The no-plugin baseline
- Create your first eval suite
- Write a case manually
- Use a different eval directory
- Set up fixtures and mocks
- Run evals
- Choose what to evaluate
- Grant tools
- Command options
- Read the results
- HTML report
- JSON result
- Trust the plugin directory
- Eval suite reference
- Grader frontmatter
- Troubleshooting
- "plugin eval is currently in early access"
- "plugin eval is currently unavailable"
- "is not a trusted plugin directory, and this run cannot stop to ask you about it"
- "No eval cases found"
- The baseline arm shows no plugin, or delta is zero
- "Agent type '...' not found" for one of your plugin's agents
- Everything scores zero although the right files were produced
- A regex over the trace doesn't match text I can see
- Tools are denied, MCP tools are missing, or Bash won't run
- The run exits 1 but the results look fine
- A grader shows passed: false under a run that scored 1.0
- Runs fail with a usage-limit or rate-limit error partway through
- Runs time out or hit the turn cap
- See also

## S10 · Publish and distribute a plugin

Fonte: https://code.claude.com/docs/en/plugins/publish.md

- Choose how to distribute
- Prepare your plugin for release
- Share a plugin without a marketplace
- Ship a plugin with your own tool
- Publish through your own marketplace
- Add the marketplace file to your repository
- Control who can install
- Tell users how to install
- Ship updates to users
- How a listed plugin reaches Claude Code users
- Ship updates, renames, and removals
- Release a new version
- Tag a release
- Rename or remove a plugin
- Declare dependencies
- Next steps

## S11 · Measure plugin cost and usage

Fonte: https://code.claude.com/docs/en/plugins/measure.md

- Measure what a plugin costs
- Lower the always-on figure
- Cost shown to users before install
- Check whether a plugin is used
- Not used recently in `/plugin`
- Find skills that never run
- Unused plugins in `/doctor`
- Usage share in `/usage`
- Measure across a fleet
- Redacted plugin names in your backend
- Query the Analytics API
- Next steps

## S12 · Recommend your plugin from your CLI

Fonte: https://code.claude.com/docs/en/plugins/cli-hints.md

- Emit the hint
- Hint format
- Check when the prompt appears
- Preview what the user sees
- Next steps

## S13 · Mods overview

Fonte: https://code.claude.com/docs/en/plugins/mods/overview.md

- What a mod can do
- Get a mod
- Install or update a mod
- Try a sample mod
- Decide whether to trust a mod
- What a mod can reach
- List what a mod does before you install one
- Turn mods on or off
- See which mods a session loaded
- How a mod works
- What a hook can do with an event
- Where mods run
- Control mods for your organization
- Compare mods, settings hooks, skills, and MCP servers
- Mods built into Claude Code
- Read the source of built-in mods
- Next steps

## S14 · Create a mod

Fonte: https://code.claude.com/docs/en/plugins/mods/create.md

- Ask Claude for a mod
- Use the mod in other sessions
- Write a mod yourself
- How the example mod works
- Keep working on a mod
- Change a mod with Claude
- Check what Claude Code reads from your mod
- Test the mod
- Share your mod
- Next steps

## S15 · Mods reference

Fonte: https://code.claude.com/docs/en/plugins/mods/reference.md

- Files
- The hook function
- Events
- Tools
- Prompts and what Claude reads
- Commands and configuration
- Turns
- Subagents
- Interface
- Other mods
- Telemetry
- Settings hook events
- Mods API calls
- Mods API methods
- Render sites
- Elements
- Limits
- Settings and environment variables
- Commands

## S16 · Draw in the interface with a mod

Fonte: https://code.claude.com/docs/en/plugins/mods/interface.md

- Build a pane with tabs
- Pick where to draw
- Change what Claude Code already draws
- Open a pane at the right time
- Build a tree from elements
- Draw a grid of colored cells
- Respond to presses and typing
- Take typed input and draw a row for each item
- When Claude Code redraws without being asked
- Redraw when your data changes
- Redraw on a timer
- How often a site can redraw
- Keep state
- Keep a value in `$.state`
- Save from more than one session
- Next steps

## S17 · Interface gallery for mods

Fonte: https://code.claude.com/docs/en/plugins/mods/gallery.md

- Try a sample
- Pick an element
- Show text
- `Text`
- `Markdown`
- `Link`
- Show code and changes
- `Code`
- `Code` as a diff
- Arrange elements
- `Box`
- Take input
- `Button`
- `Input`
- `Select`
- Draw pictures
- `Raster`
- `Svg`
- `Image` and `Client`
- See where a mod can draw
- Next steps

## S18 · React to events with a mod

Fonte: https://code.claude.com/docs/en/plugins/mods/events.md

- How a hook handles an event
- Observe an event
- Rewrite an event
- Answer an event
- Filter which events a hook handles
- Hook what Claude is doing
- Guard or change a tool call
- Rewrite or add to a prompt
- Follow a turn
- Run alongside other mods
- The order mods run in
- Handle a hook that fails
- Next steps

## S19 · Use the mods API

Fonte: https://code.claude.com/docs/en/plugins/mods/api.md

- Add a command or a tool
- Add a command
- Add a tool
- Call a model
- Send one prompt
- Use prompt caching
- What a `model.complete` hook receives
- Run work in the background
- Show something without starting a turn
- Start a turn from a background job
- Stop background work
- Send and receive messages between sessions
- Reach files, processes, and the network
- Next steps

## S20 · Test a mod

Fonte: https://code.claude.com/docs/en/plugins/mods/test.md

- Write a test
- Stub what Claude Code would answer
- Follow the test kit's rules
- Look up what a stub returns
- Test a timer
- Test a drawing
- Next steps

## S21 · Troubleshoot a mod

Fonte: https://code.claude.com/docs/en/plugins/mods/troubleshoot.md

- Find out why a mod does nothing
- Check whether mods can load
- The mod doesn't load
- Your version is too old
- The `mods active` line doesn't name the mod
- A `claude -p` run prints `hooks module not loaded`
- Refusal messages
- Messages from the built-in guard
- `validate` passes and lists no `hooks` line
- `hooks module did not load`
- `options do not fit plugin.json userConfig`
- `code nested too deep to scan: more than 2000 scopes`
- No mod loads in a directory you opened for the first time
- No installed plugin loads at all
- Claude Code stops asking to enable hot reloading
- A hook is skipped or a mod is unloaded
- `hook skipped`
- `no command.run hook answered it`
- `it crashed the hooks worker`
- `its session.start ran again in a fresh copy`
- `mods that run in the hooks worker are off for this session`
- A tool call is denied
- `a hook changed this call's input after the model wrote it`
- A message about the deny rules in your settings
- A drawing doesn't appear or respond
- A pane or band is empty or shows Claude Code's usual content
- A `ui.render` line says `threw while drawn`
- `the module failed without a message`
- `$.ui.open` runs and no pane appears
- A toast doesn't appear
- Hotkeys do nothing
- A drawing works in the terminal and not in the Desktop app
- An edit or a value is lost
- Your edits don't take effect
- A value resets when the module reloads
- A value resets after `/clear`, `/resume`, or `/branch`
- Read the debug log
- Next steps

## S22 · Create a marketplace

Fonte: https://code.claude.com/docs/en/plugins/create-marketplace.md

- Create a marketplace
- Add plugin entries
- Rules for plugin entries
- Write relative paths from the marketplace root
- Keep the entry name and the manifest name the same
- Choose a plugin source
- Validate and test
- Problems that validation reports
- Problems that surface when you add or install
- Test an edit to a plugin
- Remove the marketplace to start over
- Host your marketplace
- Next steps

## S23 · Host and maintain a marketplace

Fonte: https://code.claude.com/docs/en/plugins/host-marketplace.md

- Host your marketplace
- Register the marketplace for everyone in a repository
- Avoid relative-path entries in a URL-hosted marketplace
- Stay within the download limits for hosted files
- Edit plugins in place on a shared directory
- Keep plugin files out of Git LFS
- Share files within a marketplace with symlinks
- Distribute through organization settings
- Grant access to a private marketplace
- Serve users who have no git-host account
- What background auto-update does with credentials
- Roll out to a whole company
- Keep users up to date
- Turn on auto-update
- Release a new version
- Hold users on one version
- Change the command of a command source
- Run release channels
- Rename or remove a plugin
- Migrate users with a renames map
- Uninstall removed plugins from users' machines
- Authenticate archive downloads
- Add a headersHelper to a plugin entry
- Write the headersHelper command
- When Claude Code skips a headersHelper command or drops its output
- How users accept a headersHelper command
- Depend on and recommend other plugins
- Work around what a marketplace can't do
- Next steps

## S24 · Recommend plugins for your org

Fonte: https://code.claude.com/docs/en/plugins/relevance.md

- Understand how plugin relevance works
- Add relevance to a plugin entry
- Field reference
- `relevance`
- `relevance.signals`
- Validate your marketplace
- Enable suggestions in managed settings
- Preview what the user sees
- See also

## S25 · Manage Claude Code plugins for your organization

Fonte: https://code.claude.com/docs/en/plugins/org.md

- Pre-install and require plugins
- Choose a delivery mechanism
- Require a marketplace and its plugins
- Require plugins per repository
- When each surface applies the plugin keys
- Confirm the rollout
- Seed containers and CI
- Restrict what users can install
- Control matrix
- Allowlist with `strictKnownMarketplaces`
- Blocklist with `blockedMarketplaces`
- Allow the official marketplace and your own
- Set update policy
- Turn auto-update on or off per marketplace
- Turn updates off for the whole fleet
- Assign release channels to user groups
- Recommend plugins
- Audit and review
- OpenTelemetry events
- Analytics API
- Plan for what managed settings can't enforce
- Troubleshoot policy
- Next steps

## S26 · Manage mods for your organization

Fonte: https://code.claude.com/docs/en/plugins/mods/admin.md

- Stop user-installed mods from loading
- Know what happens by default
- Know which controls still apply
- Decide whether to leave mods on
- Review what a mod can do
- Choose how much to allow
- Allow only your organization's mods
- Apply your plugin controls to mods
- Set options on the built-in guard
- Run your organization's own mods
- Enforce a policy with a mod of your own
- Next steps

## S27 · Troubleshoot plugins

Fonte: https://code.claude.com/docs/en/plugins/troubleshooting.md

- Find where `/plugin` runs
- Add a marketplace
- Install a plugin
- Plugin installed but not working
- Build a plugin
- Host a marketplace
- Blocked by your organization
- Next steps

## S28 · Plugin loading reference

Fonte: https://code.claude.com/docs/en/plugins/loading.md

- Check which stage a plugin reached
- Plugins and marketplaces that aren't on disk at session start
- Find where a plugin came from
- Entry name and manifest name
- Plugins shared through a repository
- Find where a plugin is enabled
- Disabled in user settings but still loads
- Enabled in project settings but not installed
- Find plugins on disk
- In-place and copied plugins
- Paths that escape the plugin directory
- Cleanup of previous versions
- Node.js package dependencies
- Versions and updates
- How Claude Code computes the version
- When Claude Code refreshes a marketplace before an install
- When auto-update runs
- When a command source re-runs
- Name conflicts
- Keep a session-only plugin from loading
- Next steps

## S29 · Plugin manifest reference

Fonte: https://code.claude.com/docs/en/plugins/manifest-reference.md

- Manifest file
- Unrecognized fields
- Validate the manifest
- Fields
- `name`
- `displayName`
- `version`
- `metadata`
- Directory listing fields
- `defaultEnabled`
- `dependencies`
- `settings`
- Component path forms
- Path-only fields
- `commands`
- `hooks`
- `mcpServers`
- `lspServers`
- `monitors`
- Path rules
- Containment and existence
- How each key combines with its default location
- User configuration
- Limit a field to fixed options
- Where values are stored
- Reference a saved value
- Fields that run through a shell
- Channels
- Environment variables
- Where each variable resolves
- Quoting and path separators
- Standard layout
- Marketplace entries and the manifest
- How entry fields combine with `plugin.json`
- Metadata precedence
- Next steps

## S30 · Marketplace reference

Fonte: https://code.claude.com/docs/en/plugins/marketplace-reference.md

- Marketplace file
- Reserved names
- Top-level fields
- Plugin entries
- Strict mode
- Plugin sources
- Relative path plugin source
- github plugin source
- url plugin source
- git-subdir plugin source
- npm plugin source
- archive plugin source
- command plugin source
- Marketplace sources
- Fields by type
- Source values valid only in policy lists
- Source objects in settings
- Validation messages
- Invalid input on a source
- Failures that validation doesn't catch
- Next steps

## S31 · Plugin commands reference

Fonte: https://code.claude.com/docs/en/plugins/cli-reference.md

- claude plugin commands
- plugin init
- plugin install
- plugin uninstall
- plugin enable
- plugin disable
- plugin update
- plugin list
- plugin details
- plugin configure
- plugin prune
- plugin eval
- plugin eval init
- plugin tag
- plugin test
- plugin validate
- claude plugin marketplace commands
- plugin marketplace add
- plugin marketplace list
- plugin marketplace remove
- plugin marketplace update
- Reload summary
- Reloads that change MCP tools
- Sessions without an interactive terminal
- Flags that load a plugin for one session
- Next steps

## S32 · Hooks reference

Fonte: https://code.claude.com/docs/en/hooks.md

- Hook lifecycle
- How a hook resolves
- Configuration
- Hook locations
- Matcher patterns
- Hook handler fields
- Reference scripts by path
- Hooks in skills and agents
- The `/hooks` menu
- Disable or remove hooks
- Hook input and output
- Common input fields
- Exit code output
- Reads JSON input from stdin, checks the command
- HTTP response handling
- JSON output
- Notification hook: ping the desktop when Claude Code needs attention.
- Hook events
- SessionStart
- Run your setup commands that modify the environment
- Setup
- InstructionsLoaded
- UserPromptSubmit
- UserPromptExpansion
- MessageDisplay
- PreToolUse
- PermissionRequest
- PostToolUse
- PostToolUseFailure
- PostToolBatch
- PermissionDenied
- Notification
- SubagentStart
- SubagentStop
- TaskCreated
- TaskCompleted
- Run the test suite
- Stop
- StopFailure
- TeammateIdle
- ConfigChange
- CwdChanged
- DirectoryAdded
- FileChanged
- WorktreeCreate
- WorktreeRemove
- PreCompact
- PostCompact
- PreModelSwitch
- PostModelSwitch
- SessionEnd
- Elicitation
- ElicitationResult
- Prompt-based hooks
- How prompt-based hooks work
- Prompt hook configuration
- Response schema
- Check multiple conditions before stopping
- Agent-based hooks
- How agent hooks work
- Agent hook configuration
- Run hooks in the background
- Configure an async hook
- How async hooks execute
- Run tests after file changes
- run-tests-async.sh
- Read hook input from stdin
- Only run tests for source files
- Run tests and report results to Claude via additionalContext
- Limitations
- Security considerations
- Disclaimer
- Workspace trust
- Security best practices
- Windows PowerShell tool
- Debug hooks

## S33 · Connect Claude Code to tools via MCP

Fonte: https://code.claude.com/docs/en/mcp.md

- What you can do with MCP
- Find and build MCP servers
- Installing MCP servers
- Option 1: Add a remote HTTP server
- Basic syntax
- Real example: Connect to Notion
- Example with Bearer token
- Option 2: Add a remote SSE server
- Basic syntax
- Real example: Connect to Asana
- Example with authentication header
- Option 3: Add a local stdio server
- Basic syntax
- Real example: Add Airtable server
- Option 4: Add a remote WebSocket server
- Add a server from setup instructions written for another client
- Managing your servers
- List all configured servers
- Get details for a specific server
- Remove a server
- (within Claude Code) Check server status
- Disable a server without removing it
- MCP client runtimes
- Dynamic tool updates
- Automatic reconnection
- Push messages with channels
- Automatic backgrounding of long tool calls
- Plugin-provided MCP servers
- MCP installation scopes
- Local scope
- Add a local-scoped server (default)
- Explicitly specify local scope
- Project scope
- Add a project-scoped server
- User scope
- Add a user server
- Scope hierarchy and precedence
- Environment variable expansion in `.mcp.json`
- Practical examples
- Example: Connect to GitHub for code reviews
- Example: Query your PostgreSQL database
- Authenticate with remote MCP servers
- Authenticate from the command line
- Use a fixed OAuth callback port
- Fixed callback port with dynamic client registration
- Use pre-configured OAuth credentials
- Override OAuth metadata discovery
- Restrict OAuth scopes
- Use dynamic headers for custom authentication
- Add MCP servers from JSON configuration
- Import MCP servers from Claude Desktop
- Use MCP servers from claude.ai
- How connectors reach Claude Code
- Organization controls on connector tools
- Disable claude.ai connectors
- Use Claude Code as an MCP server
- Start Claude as a stdio MCP server
- MCP output limits and warnings
- Raise the limit for a specific tool
- Images in tool results
- Tool input schemas with a root-level combinator
- Tools with invalid input schemas
- Require approval for a specific tool
- Respond to MCP elicitation requests
- Use MCP resources
- Reference MCP resources
- Scale with MCP tool search
- Tool search for MCP server authors
- Configure tool search
- Use a custom 5% threshold
- Disable tool search entirely
- Exempt a server from deferral
- Use MCP prompts as commands
- Execute MCP prompts
- Managed MCP configuration

## S34 · Extend Claude with skills

Fonte: https://code.claude.com/docs/en/skills.md

- Bundled skills
- Check your setup with `/doctor`
- Run and verify your app
- Run your checks before each commit
- Work on Claude API projects
- Getting started
- Create your first skill
- Resolve skills that share a name
- Remove a skill
- Configure skills
- Types of skill content
- Frontmatter reference
- Add supporting files
- Additional resources
- Control who invokes a skill
- Skill content lifecycle
- Pre-approve tools for a skill
- Pass arguments to skills
- Advanced patterns
- Inject dynamic context
- Pull request context
- Your task
- Environment
- Run skills in a subagent
- Restrict Claude's skill access
- Add to deny rules:
- Allow only specific skills
- Deny specific skills
- Override skill visibility from settings
- Find unused skills
- Evaluate and iterate on a skill
- Run evals with skill-creator
- Share skills
- Generate visual output
- Codebase Visualizer
- Usage
- What the visualization shows
- Troubleshooting
- Skill not triggering
- Skill triggers too often
- Claude stops following a skill
- Skill descriptions are cut short
- Personal skills disappeared
- Related resources

## S35 · Create custom subagents

Fonte: https://code.claude.com/docs/en/sub-agents.md

- Built-in subagents
- Quickstart: create your first subagent
- Configure subagents
- Choose the subagent scope
- Write subagent files
- Choose a model
- Choose an effort level
- Control subagent capabilities
- ./scripts/validate-readonly-query.sh
- Block SQL write operations (case-insensitive)
- Define hooks for subagents
- Work with subagents
- Understand automatic delegation
- Invoke subagents explicitly
- Run subagents in foreground or background
- Subagent names
- API errors in subagents
- Subagent output scanning
- Common patterns
- Choose between subagents and main conversation
- Let subagents spawn their own subagents
- Concurrent subagent limit
- Manage subagent context
- Fork the current conversation
- Observe and steer running forks
- How forks differ from other subagents
- Turn fork mode on or off
- Example subagents
- Code reviewer
- Debugger
- Data scientist
- Database query validator
- Blocks SQL write operations, allows SELECT queries
- Read JSON input from stdin
- Extract the command field from tool_input using jq
- Block write operations (case-insensitive)
- Next steps
