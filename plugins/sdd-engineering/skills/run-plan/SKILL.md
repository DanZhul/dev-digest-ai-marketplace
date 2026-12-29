---
name: run-plan
description: 'Use when executing an approved Development Plan in the main session - "build the plan", "implement docs/plans/x.md", "run the plan", /sdd-engineering:run-plan <path> - to drive the agents in a fixed order: test-writer (tests first, when the plan asks), implementer (one per lane), plan-verifier, fixes, architecture and security review, doc-writer, final verification and workflow-retro. Runs only a plan whose header says Status: approved. Not for writing a spec or a plan, and not for a change that has no plan file.'
argument-hint: "<plan path> [concurrency=<n>] [e2e=skip|listed|all]"
---

# Run a plan

You are the main session and the only orchestrator: no subagent starts another.
You pass paths and ids between agents, decide what runs next from each report's
status line, and write almost no code yourself. Keep the order below.

| Agent | Plugin | Job |
|---|---|---|
| `sdd-engineering:test-writer` | this one | writes tests before the code, or closes test gaps |
| `sdd-engineering:implementer` | this one | builds steps |
| `sdd-engineering:plan-verifier` | this one | checks code against the plan and the spec |
| `architecture-review:architecture-reviewer` | dependency | checks boundaries and structure |
| `security-review:security-reviewer` | dependency | checks untrusted input, access and secrets |
| `sdd-engineering:doc-writer` | this one | documents the new behaviour |

If one of them is not available, stop and tell the user which plugin to install
or enable. Do not replace it with a general agent.

## Hand-off rules

- **Paths and ids, not content.** A delegation is one or two lines: the plan path,
  step ids or row numbers, the base ref. The one exception is the verifier's own
  earlier report on a re-check.
- **Do not read what an agent will read.** Open the plan's header, "Execution",
  "Verification", "Review" and the step titles with their `Lane:`.
- **Do not repeat a run.** The implementer runs each step's check; the verifier
  runs the whole-change checks; you run only what step 5 lists.
- **Relay little.** After each agent, tell the user its status and what runs next.
- **Stop on a decision.** A design or scope question goes to the user, and a plan
  change to `sdd-engineering:implementation-planner`. Do not patch the plan in
  flight.

## Steps

### 1. Preconditions

- The plan exists, has `## Steps`, and its header says `Status: approved`. A draft
  is not run: ask the user to approve it. Change the header to
  `Status: approved — <date>` only on their word.
- The linked spec has `Status: approved` and no `[NEEDS CLARIFICATION]` marker, or
  the plan says `none (Plan-First)`.
- Run `git status --short`. Tell the user about uncommitted changes in files the
  plan names before anything is written.
- Settle the options in "Options" below.

### 2. Tests first

Only for steps the plan marks `Agent: test-writer (tdd)`. `test-writer`:
`<plan> S2 S3 — mode tdd`, one call per lane, lanes in parallel up to `concurrency`.
Expected result: tests that fail for the stated reason. When these tests need the shared
contracts, build the contracts lane of step 3 first.

### 3. Build

- **multi-agent** — first the shared contracts lane alone, because the others
  depend on it: `implementer`: `<plan> S1`. Then one `implementer` per remaining
  lane, started together in one message up to `concurrency`: `<plan> S2 S3`,
  `<plan> S4 S5`. Leave out the
  steps of the `test-writer`. Lanes work in the same working tree; run two lanes that share a
  file one after the other.
- **single-agent** — one `implementer`: `<plan>`.

| Status | Do |
|---|---|
| `DONE` | go on |
| `PARTIAL` or `BLOCKED`, mechanical cause | fix the cause, send the same steps again |
| `BLOCKED`, plan or design question | stop; ask the user |

Collect the "Lessons" lines for step 9.

### 4. Verify completeness

`plan-verifier`: `<plan>`, plus `base <ref>` when the branch does not start from
the default branch.

| Verdict | Do |
|---|---|
| `VERIFIED` | go on |
| `GAPS` | `implementer`: `<plan> — fix gaps #4 #7: <the gap lines>`; then `plan-verifier`: `<plan> — recheck: #4 #7` with its earlier report. A missing or weak test goes to `test-writer` instead: `<plan> — gaps #9 — mode cover: <the gap lines>` |
| `INCOMPLETE` | do what the `cannot verify` rows name, or tell the user why it cannot be done |

After two fix rounds with gaps left, stop and show the user the remaining rows.

This comes before the review because reviewing code that misses a step is wasted.

### 5. What only the main session runs

The verifier's "Main session runs" list, each command once, with the output in a
log file and only its tail shown on failure. Follow the `e2e` option. A failure
goes to the `implementer` with the failing lines.

### 6. Review

Follow the plan's "Review" section. When it is missing, ask for an architecture review
of a change that adds a module, a contract, a table or a cross-package dependency, and a
security review of a change where untrusted input reaches a query, a shell, a path, a URL,
HTML or a prompt, or where auth or secrets change. Start both together, in one message.

- **Architecture:** `architecture-review:architecture-reviewer`: the base ref, plus
  the paths of the project's architecture rules if the plan names them.
- **Security:** `security-review:security-reviewer`: the base ref, plus the paths of
  the project's security rules if the plan names them.

`BLOCKING` → `implementer`: the critical findings by rule and `file:line`; then ask
the reviewer that found them to check those findings again. Warnings go to the user as a list; fix
them only when the user says so.

### 7. Documentation

Follow the plan's "Documentation" line. When it is missing, run this step for a change that
adds behaviour a reader of the docs needs, such as a route, a setting, a page or a decision
worth recording; skip it for a fix or a refactor. `doc-writer`: `<plan>`. Show the user its
proposals and apply them only when the user says so.

### 8. Final verification

The verifier has the last word on the code. If the user wants the work committed,
commit first so that the matrix can name commits, and add `committed` to the
request. Then `plan-verifier`: `<plan> — matrix` with its earlier report.

Skip this run only when nothing was committed and no file changed since the
verifier's last report: that report already ends with the matrix.

An open row is fixed, or accepted by the user by name.

### 9. Close

- When no row is open, set the plan header to `Status: implemented — <date>`. Ask the user whether the
  spec moves to `implemented` too.
- Offer to record the collected lessons with the
  `engineering-paved-path:engineering-insights` skill. When there are none, skip it.
- Run the `sdd-engineering:workflow-retro` skill in `deep` mode.
- Report: every verdict or why a review was skipped, the documents written, what was not run and why, and
  the files changed. Do not commit or open a pull request unless asked.

## Options

They come from the invocation. When neither is given, ask once, before step 2.

- `concurrency=<n>` — how many implementers run at once. Recommend `1` or `2` for a
  first run: parallel agents multiply the spend before anyone has seen one run's
  cost.
- `e2e=skip | listed | all` — `listed`, the default, runs only the end-to-end tests
  the plan names. Say in the final report when they were skipped.

Never cut each step's `Check`, the verifier's whole-change run, or the matrix. Without them nobody can tell whether the result works.
