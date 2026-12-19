---
name: hindsight-bank
description: Work-state paragraph of the closing retain and configuration of the Hindsight bank `hindsight-mod` (missions, knowledge pages, mental model, refresh mode). Read it before the retain of step 6 of «Fine della sessione» when the session ran «Chiusura dopo il merge» or a release, and after every change to `hindsight.config.json`, to apply the change to the bank.
---

# Hindsight bank of this repo: work state and configuration

Bank, recall, pages and the retain format are in `CLAUDE.md`, section «Memoria Hindsight». This
skill adds two things: the paragraph that closes the retain after a merge («Stato del lavoro») and
how to apply `hindsight.config.json` to the bank («Configurazione del bank»). Both are for
interactive sessions only: the loop never retains (`LOOP.md` §1 and §5) and must not change the
configuration of the bank.

## Work-state paragraph («Stato del lavoro»)

In the retain of step 6 of «Fine della sessione», when the session ran «Chiusura dopo il merge» or
a release, end the `content` with a dated paragraph on the state of the work. The pages of the bank
are written only from retained facts: without this paragraph «Feature Work» does not know which
issues are closed. On 2026-12-19, after a full rewrite, it still listed ICH-259, ICH-260, ICH-633
and ICH-498 as work to do, all merged between 2026-12-02 and 2026-12-15.

Write these lines in Italian, in this order, with every issue written out:

```text
Stato del lavoro di hindsight-mod al <AAAA-MM-GG>, dopo <issue>.
Chiuso: <issue>, PR #<n>, issue a <stato>.
Milestone corrente: M<n> — <nome>. Issue aperte della milestone: <issue> (<tema>), <issue> (<tema>).
Prossima issue: <issue> (<tema>), oppure «da scegliere con l'utente fra <issue>, <issue>».
Bloccate: <issue> da <issue>, oppure «nessuna».
Prove dal vivo aperte: <issue>, <issue>, oppure «nessuna».
Decisioni aperte: <domanda in attesa dell'utente>, oppure «nessuna».
Ultima versione: v<X.Y.Z> del <AAAA-MM-GG>, oppure «nessun rilascio».
[Unreleased] ha voci non rilasciate, oppure è vuota.
```

Where each line comes from:

- Closed issue, PR and current milestone: `memory/project_stato-e-roadmap.md`, which step 2 of
  «Chiusura dopo il merge» has just updated, and the `Milestone corrente:` line of `handoff.md`.
- Open issues of the milestone: Linear, from the request of step 1 of «Chiusura dopo il merge».
- Next issue, blocked issues and open decisions: the `handoff.md` rewritten in the same «Fine della
  sessione» («Prossimo passo» and «In attesa dell'utente»).
- Open live tests: `memory/project_prove-dal-vivo.md`.
- Version: `hindsight-mod/.claude-plugin/plugin.json`, the `v*` git tags and `[Unreleased]` in
  `CHANGELOG.md`.

The state of the work goes only in this paragraph: the rest of the `content` follows the «Mai»
rule of `CLAUDE.md`.

## Bank configuration («Configurazione del bank»)

`hindsight.config.json` does not reach the bank by itself. After every change to the file, apply
the changed part to the bank, in the same piece of work. The calls below are REST calls to
`http://127.0.0.1:8888`: an exception to the rule of `trinity:hindsight` that allows only the
`mcp__hindsight__*` tools. Run them from the root of the main checkout. A rewrite of a page or of
the mental model is a reflect on the server: it costs LLM calls.

Clean room: the legacy scripts that do part of this work (`hindsight-set-mission.sh`, and
`hindsight-mental-models.sh` with `seed` and `seed-kp`) live in the Trinity folder that this repo
must not read or name in a command. Use the calls below; a legacy script is run by the user.

- **Missions** (`retain_mission`, `reflect_mission`, `observations_mission`): one `PATCH` on the
  bank config with the three texts of the file (run on 2026-12-19: HTTP 200, the other keys of the
  bank config unchanged). The new missions apply to the retains, consolidations and reflects that
  follow.

  ```bash
  jq '{updates: {retain_mission, reflect_mission, observations_mission}}' hindsight.config.json \
    | curl -fsS -X PATCH http://127.0.0.1:8888/v1/default/banks/hindsight-mod/config \
        -H 'Content-Type: application/json' --data-binary @-
  ```

- **Pages** (`knowledge_pages`): send `source_query` and `tags` of an existing page with its
  `page_id` from the table in `CLAUDE.md`. This `PATCH` starts the rewrite of the page by itself,
  also when both values are already on the bank (run on 2026-12-19): send it only for a page that
  changed. `"tags": []` builds the page from the whole bank: «Feature Work» has no tag filter on
  purpose, so that it reads the work-state paragraphs.

  ```bash
  jq '.knowledge_pages[] | select(.name == "<name>") | {source_query, tags}' hindsight.config.json \
    | curl -fsS -X PATCH http://127.0.0.1:8888/v1/default/banks/hindsight-mod/pages/nodes/<page_id> \
        -H 'Content-Type: application/json' --data-binary @-
  ```

- **Mental model** `recurring-learnings` (`mental_models`): send the changed fields with a `PATCH`:
  `source_query`, and `max_tokens` with the value of `mental_model_max_tokens`. Here the `PATCH`
  does not start the rewrite (checked on 2026-12-18 on the bank `notcursesruby`, same server; on
  2026-12-19 here, with unchanged values): start it yourself with the second call.

  ```bash
  jq '{source_query: .mental_models[0].source_query, max_tokens: .mental_model_max_tokens}' \
    hindsight.config.json \
    | curl -fsS -X PATCH \
        http://127.0.0.1:8888/v1/default/banks/hindsight-mod/mental-models/recurring-learnings \
        -H 'Content-Type: application/json' --data-binary @-
  curl -fsS -X POST \
    http://127.0.0.1:8888/v1/default/banks/hindsight-mod/mental-models/recurring-learnings/refresh \
    -H 'Content-Type: application/json' -d '{"mode": "full"}'
  ```

  Keep `mental_model_max_tokens` above the size of the text: past the limit a `delta` refresh
  removes blocks to make room, valid lessons included (on the bank `notcursesruby`, 2026-12-18: 19
  paragraphs out of 35). On 2026-12-19 this bank had the limit at 1024 and a text of 6293
  characters.

- **Mode** (`trigger.mode`): the 5 pages and the mental model are lists and stay in `full` mode,
  which rewrites the whole text at every refresh. The mode is not in `hindsight.config.json`, and
  the legacy `seed` and `seed-kp` create in `delta`: after a seed, set every new page to `full`.
  `trigger` is a partial patch: the other fields (`refresh_cron`, `full_refresh_cron`,
  `fact_types`, `exclude_mental_models`) keep their values, and a `PATCH` with only `trigger` does
  not start a rewrite (run on 2026-12-19 on a page and on the mental model).

  ```bash
  curl -fsS -X PATCH http://127.0.0.1:8888/v1/default/banks/hindsight-mod/pages/nodes/<page_id> \
    -H 'Content-Type: application/json' -d '{"trigger": {"mode": "full"}}'
  curl -fsS -X PATCH \
    http://127.0.0.1:8888/v1/default/banks/hindsight-mod/mental-models/recurring-learnings \
    -H 'Content-Type: application/json' -d '{"trigger": {"mode": "full"}}'
  ```

  In `delta` mode a refresh works block by block, and a whole list is one block: to change one
  entry the refresh replaces or removes the whole list (checked on 2026-12-18 on the bank
  `notcursesruby`). Until 2026-12-19 the six entries of this bank were in `delta`.

- **Check**: read the changed value back from the bank and compare it with the file. Missions:
  `curl -fsS http://127.0.0.1:8888/v1/default/banks/hindsight-mod/config`. Text of a page:
  `mcp__hindsight__get_page`. `source_query`, `max_tokens` and `trigger`: a GET on
  `/mental-models/<id>`. The list `/mental-models` gives the `mm-...` ids of the pages, but leaves
  those fields null.
