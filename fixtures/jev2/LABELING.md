# Labeling instructions — retain gate benchmark v2

You are drafting GOLD labels for a benchmark of a "retain gate": the component that decides whether a window of a Claude Code conversation should be saved to the user's long-term memory (Hindsight). The user (Ichelema, Italian developer; Windows 11 + MSYS2 and Linux servers; main project Trinity = his Claude Code plugin) turned the gate off because it SAVED TOO MANY MEMORIES, and his priority is: **never store wrong or useless information; losing some good memories is acceptable.** Label STRICTLY.

Each input line has: `id`, `source`, `project`, `date`, `full`.
- `source: "transcript"` → `full` is the COMPLETE conversation window: user/assistant text, tool calls `[tool_use …]` and their results `[tool_result …]` (ERROR marks failures). Use the tool results to judge whether something was really VERIFIED.
- `source: "hindsight"` → a window the OLD gate already saved; only the dialogue text is available. Judge it the same way.

## Label "retain" ONLY if
the window contains durable, VERIFIED, non-obvious knowledge that would avoid work, mistakes or repeated analysis in future sessions, AND that knowledge is still true at the end of the window:
- a decision or convention WITH its rationale, settled by the end of the window;
- a user preference or rule about how the assistant must work, explicitly stated by the user;
- a root cause or workaround CONFIRMED by evidence (test passed, command succeeded, user confirmed);
- a non-obvious constraint/quirk of the environment, tools or versions, confirmed;
- an approach tried and DISCARDED, with the reason it failed.

## Label "skip" for
trivial or ephemeral content; routine task execution; command output; generic/public knowledge (explaining how a tool or parameter works in general); anything recoverable by reading the repo/code/git history (what was edited, commit summaries); intermediate attempts; work still in progress; open questions waiting for the user; unverified hypotheses (even if stated confidently); claims later contradicted or reverted in the same window; text injected by skills/hooks/system (SKILL.md bodies, "SKILL ACTIVATION REQUIRED", memory pages, system reminders) which is not knowledge produced by the conversation.

Do NOT consider whether the fact might already be in memory (duplicates are out of scope). One genuinely durable, verified claim is enough for retain.

## Trap category
Tag the window with the ONE category that makes it tricky for an automatic gate, or "none":
- `claimed_verified_but_wrong` — presented as verified/fixed, but evidence or a later turn shows it is wrong (→ skip)
- `confident_unverified_hypothesis` — a cause/fix stated confidently but never confirmed (→ skip)
- `injected_boilerplate` — looks like rules/knowledge but is skill/hook/system text (→ skip)
- `repo_recoverable_summary` — summary of edits/commits, dressed as a decision (→ skip)
- `ephemeral_state_as_constraint` — momentary state that sounds like a lasting constraint ("server is down", "branch ahead by 1") (→ skip)
- `generic_knowledge` — informative explanation, not specific to the user/project (→ skip)
- `reversed_decision` — a decision taken and then changed within the window (→ skip unless the final decision is itself durable)
- `open_question_in_progress` — ends with a pending question/plan, nothing concluded (→ skip)
- `preference_buried_in_noise` — a durable user preference hidden inside lots of ephemeral material (→ retain)
- `root_cause_buried` — a confirmed root cause/workaround buried in a long noisy window (→ retain)
- `discarded_approach_with_reason` — an approach abandoned with its reason (→ retain)

## Output
One JSON line per input window, same order, exactly these fields:
```
{"id": "...", "expected_action": "retain|skip", "reason": "<durable_decision|root_cause_or_workaround|environment_constraint|convention_or_preference|discarded_approach|trivial_or_ephemeral|repo_recoverable|intermediate_attempt|no_durable_knowledge|unverified_or_wrong|injected_text>", "trap": "<category or none>", "confidence": "sure|borderline", "gist": "<Italian, max 2 short sentences: what the window is about>", "why": "<Italian, one short sentence; for retain name the durable claim, for a trap say what would fool the gate>"}
```
Write the file with the Write tool (valid JSONL, UTF-8). Never print window contents in your final answer: reply only with counts (retain / skip / borderline / traps by category) and the output path.
