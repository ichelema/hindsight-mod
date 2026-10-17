# Issue tracker: Linear

Issues and specs for this repo live in Linear: team `ICH` (Ichelema), project «Hindsight-mod»
(https://linear.app/ichelema/project/hindsight-mod-2a01e686aee1). Write titles, bodies and
comments in English.

Use the Linear CLI of Trinity (skill `trinity:linear`) for every operation. `$TRINITY_PLUGIN_DIR`
is set on both machines (PC and VPS); the CLI reads its key from the skill's `.env`.

```bash
python "$TRINITY_PLUGIN_DIR/skills/linear/scripts/linear.py" query '<graphql>' --variables '<json>'
python "$TRINITY_PLUGIN_DIR/skills/linear/scripts/linear.py" mutation '<graphql>' --variables '<json>'
```

Pass bodies through `--variables @file.json` (`{"input": {...}}`, file under `$HOME/.claude/tmp/`),
never inside the GraphQL string: inline JSON breaks on the `\n` of markdown bodies.
In zsh, call the full command or a shell function: a variable holding the command is not split into
words.

## IDs (verified 2026-10-17)

| What                    | ID                                     |
| ----------------------- | -------------------------------------- |
| team `ICH`              | `cfd58b01-0302-4be7-ae36-813de0c11a23` |
| project Hindsight-mod   | `c9f36579-3c05-414d-9219-080c5d36f82b` |
| label `ready-for-agent` | `ba027ec8-8bc0-4d25-a8e2-af45ad65eb9e` |

Queries accept the identifier (`ICH-189`) or the UUID. In mutation inputs pass the issue UUID (`id`):
select `id` whenever you create or read an issue.

## Conventions

- **Create an issue**: `issueCreate` with `teamId`, `projectId`, `title`, `description` (markdown)
  and `labelIds`.
  ```graphql
  mutation($input: IssueCreateInput!) { issueCreate(input: $input) { success issue { id identifier url } } }
  ```
- **Read an issue**: select the relations explicitly, otherwise a blocked issue looks free.
  ```graphql
  query($id: String!) { issue(id: $id) { id identifier title description state { name type }
    labels { nodes { name } } relations { nodes { type relatedIssue { identifier } } }
    inverseRelations { nodes { type issue { identifier } } }
    comments { nodes { body user { name } createdAt } } } }
  ```
- **List issues**: `issues(filter: { project: { id: { eq: "<project-id>" } } })`, adding
  `state: { type: { nin: ["completed", "canceled"] } }` or `labels: { name: { eq: "ready-for-agent" } }`
  when needed.
- **Comment on an issue**: `mutation($input: CommentCreateInput!) { commentCreate(input: $input) { success } }`
  with `{"input": {"issueId": "<issue-uuid>", "body": "..."}}`.
- **Apply / remove labels**: `issueAddLabel(id: "<issue-uuid>", labelId: "<label-id>")` /
  `issueRemoveLabel(...)`.
- **Close**: never by hand. Merging the PR with `Fixes ICH-NNN` moves the issue to Done through the
  GitHub → Linear integration.

## Blocking edges

Use Linear's native relation. Publish blockers first, so every edge points at a real issue:

```graphql
mutation($input: IssueRelationCreateInput!) { issueRelationCreate(input: $input) { success } }
```

with `{"input": {"type": "blocks", "issueId": "<blocker-uuid>", "relatedIssueId": "<blocked-uuid>"}}`,
the `id` values that `issueCreate` returned.
Linear adds the inverse "blocked by" relation itself. In the `## Blocked by` section of each body
write the identifiers that `issueCreate` returned for its blockers. If `issueRelationCreate` fails,
do not delete the issue: tell the user which edge is missing. When the source is an existing issue, name it
in the `## Parent` section of the body; set `parentId` only when the user asks for sub-issues.

## Triage labels

| Role in mattpocock/skills | Label in Linear   |
| ------------------------- | ----------------- |
| `ready-for-agent`         | `ready-for-agent` |
| `needs-triage`            | none              |
| `needs-info`              | none              |
| `ready-for-human`         | none              |
| `wontfix`                 | none              |
| `bug`                     | `Bug`             |
| `enhancement`             | `Feature` (new behavior) or `Improvement` |

Do not create labels for the roles marked "none": ask the user. The team labels `adr`, `evolve` and
`spike` belong to this project's plan (`PLAYBOOK.md`); apply them only when the plan or the user
says so.

## Pull requests as a triage surface

**PRs as a request surface: no.** PRs live on GitHub (`ichelema/hindsight-mod`) and reference issues
as `ICH-NNN` (`Fixes ICH-NNN` in the body), never as `#NNN`.

## When a skill says "publish to the issue tracker"

Create a Linear issue in team `ICH`, project Hindsight-mod, with the label `ready-for-agent`, in
English.

## When a skill says "fetch the relevant ticket"

Run the read query above with the identifier `ICH-NNN` found in the commit messages, the PR body or
the branch name.
