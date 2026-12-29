# SDD Engineering plugins

## Goal

Installing `sdd-engineering` gives a complete spec-driven workflow. The parts it
reuses are separate plugins that also work on their own, in any repository.

## Plugins

Six plugins; the graph and its rules are in
[dependency-graph.md](../../dependency-graph.md).

- `engineering-paved-path`: 15 shared skills.
- `research-tools`: the read-only `researcher` agent.
- `architecture-review`: the read-only `architecture-reviewer` agent. Depends on
  `engineering-paved-path`.
- `security-review`: the read-only `security-reviewer` agent. Depends on
  `engineering-paved-path`.
- `pr-self-review`: the `pr-self-review` skill with its scripts and an opt-in hook.
  Depends on `engineering-paved-path`.
- `sdd-engineering`: the agents `brainstorm`, `spec-creator`,
  `implementation-planner`, `test-writer`, `implementer`, `plan-verifier` and
  `doc-writer`, and the skills `run-plan` and `workflow-retro`. Depends on all of the
  above except `pr-self-review`.

All start at 1.0.0, and dependencies use the range `^1.0.0`.

## Source

The team's `dev-digest` repository, branch `main`, commit `dfffca6`, which is
under the MIT license. The course marketplace was used only as a reference for
the plugin split, because it has no license. Origins of third-party skills are in
the `NOTICE.md` of `engineering-paved-path`.

## Decisions

- **No project details.** Agents take the spec folder, plan folder and rules as
  inputs, then look in the project's `CLAUDE.md` and docs, then use a default. CI
  checks for mentions of Dev Digest.
- **Project rules win over skills.** A skill is a default, not a decision for the
  project.
- **Verify, review, verify.** The verifier checks completeness before the review
  and confirms the result after it.
- **Everything is ported.** The first version left out seven parts of the source; they
  were added on 2026-12-29. General parts are in `engineering-paved-path`
  (`engineering-insights`, `dependency-checker`) or in their own plugin
  (`security-review`, `pr-self-review`); the parts of the workflow are in
  `sdd-engineering`.
- **The implementer still writes tests.** `test-writer` runs only for steps the plan marks
  as tests first, for test gaps, or on request.
- **`pr-self-review` is not a dependency of the workflow.** It is a check for any branch.
  Its source had fixed paths and rules of one repository; now it routes files by name and
  content, and a project adds its own rules in `.claude/pr-self-review.json`.
- **The gate is opt-in.** The hook runs only for `gh` commands and does nothing in a
  repository that does not set `"gate": true`.
- **No guard hook.** The source limited each agent's writes and shell commands
  with a hook in the agent file. Claude Code ignores hooks in plugin agents, so
  these limits are now instructions. A plugin-level hook would run on every
  matching tool call in every session of every user.
- **Versions.** `version` stays only in `plugin.json`. The release script dates the
  `## Unreleased` section of the changelog, and a rollback keeps its history.

## Checks

- Strict validation, unit tests and the catalog build.
- References between plugins match the declared dependencies.
- An installation in an empty configuration brings in the dependencies.
- `evals/namespaces.mjs` finds every agent and skill under its full name.
- The chain plan, implement, verify, review and retro runs on a small project.
