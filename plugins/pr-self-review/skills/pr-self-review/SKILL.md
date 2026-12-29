---
name: pr-self-review
disable-model-invocation: true
description: Use before opening or merging a pull request, when the hook refuses `gh pr create` or `gh pr merge` for lack of a verdict, or to check a branch's changes before a PR - fresh reviewers check each changed file against the skill that covers it and the project's own rules, and a script computes the verdict. Started by the user as /pr-self-review:pr-self-review [base ref].
argument-hint: "[base ref]"
---

# PR self-review

**The verdict comes from `scripts/verdict.mjs`, not from you.** Reviewers find problems, you
check the critical ones against the code, and the script decides whether the PR may be
opened. A PR is opened or merged only on `PASS` or `PASS_WITH_WARNINGS` for the code as it is
now.

Which skill reviews which file: [routing.json](routing.json). What may be rated `CRITICAL`:
[criticals.md](criticals.md). What a reviewer is told:
[reviewer-prompt.md](reviewer-prompt.md). How a project changes them:
[configuration.md](configuration.md).

Run all commands from the repository root. The scripts need Node.js 18 or later and Git.

## Steps

1. **Collect.** `node "${CLAUDE_SKILL_DIR}/scripts/collect.mjs"`, with `--base <ref>` when the
   user gave a base or the PR targets another branch than the default one. It compares the
   working tree with the merge base: commits, staged, unstaged and untracked files. Its JSON
   lists the review `groups`, the `mechanical` findings it already made, and `problems`.
   `changedFiles: 0` means there is nothing to review: say so and stop.
2. **Review.** For every group with `"cached": false`, start a fresh general-purpose subagent
   with this message and nothing about your own view of the code:

   ```
   Follow ${CLAUDE_SKILL_DIR}/reviewer-prompt.md.
   Skill folder: ${CLAUDE_SKILL_DIR}
   Repository root: <repository root>
   Your group: <that group's JSON object from collect.mjs>
   ```

   Start all groups in one message so that they run together. A group with more than 40 files
   is split between several reviewers, each given the same object with part of the files, and
   their findings are joined into one list. Do not review a group in this session when a
   subagent tool exists: this session may have written the code.

   A reviewer that answers `{"error": …}` did not review: fix the cause, such as a plugin that
   is not installed, and start it again. Do not record an empty list for it.
3. **Verify every `CRITICAL`.** Open the cited file at the cited line. The finding stands when
   the line says what the finding claims and the rule's condition in `criticals.md` is met. Then
   add `"verified": true`. Otherwise move it out of `findings` into `dismissed` with the reason.
   A critical is never rewritten as a `WARNING`.
4. **Record.** Write each group's result to a temporary file outside the repository, because a
   new file inside it changes what is reviewed. Then run
   `node "${CLAUDE_SKILL_DIR}/scripts/verdict.mjs" record <group-id> <file>`:

   ```json
   {
     "findings": [{ "severity": "CRITICAL", "rule": "…", "file": "…", "line": 42, "title": "…", "why": "…", "fix": "…", "evidence": "…", "verified": true }],
     "dismissed": [{ "rule": "…", "file": "…", "line": 7, "reason": "the handler only constructs the repository" }]
   }
   ```

5. **Finalize.** `node "${CLAUDE_SKILL_DIR}/scripts/verdict.mjs" finalize` prints the report and
   writes the verdict. Give the user the report: the verdict line first, then every critical with
   its `file:line` and fix, then the rest in short.
6. **Act on the verdict.**

| Verdict | Do |
|---|---|
| `PASS`, `PASS_WITH_WARNINGS` | The PR may be opened. Name the warnings that remain. |
| `BLOCKED` | Do not open or merge. Offer to fix the criticals. After a fix, start again at step 1; groups whose files did not change come back `"cached": true` and are not reviewed again. |
| `INCOMPLETE` | Finish what the report names (a reviewer that did not return, an unverified critical, a check that could not run), then finalize again. It blocks exactly like `BLOCKED`. |

Uncommitted changes are reviewed too, and the report lists them: they are not part of the PR
until committed. Do not commit, push or open the PR unless the user asked for it.

## What the script decides

| Case | Outcome |
|---|---|
| A finding with no file in the change, no line, no rule id or no title | rejected and listed |
| `CRITICAL` under a rule id that no criticals file lists | becomes a `WARNING` |
| `CRITICAL` on lines this branch did not add or change | becomes a `WARNING`, marked pre-existing |
| `CRITICAL` without `"verified": true` and `evidence` | verdict `INCOMPLETE` |
| A group with nothing recorded | verdict `INCOMPLETE` |
| The same file, line and rule from two groups | one finding, the higher severity |
| A `pr-self-review-ignore` comment with a reason on that line | listed as suppressed, does not block |
| Any file content changed after the verdict | no verdict: run the skill again |

Report what the reviewers found and let these rules sort it. Do not pre-filter findings to reach
a verdict.

The cache does not see an update of the plugin whose skills are used. After such an update, add
`--fresh` to `collect.mjs`.

## Suppressing a finding

A finding the user accepts stays in the code, visible to the human reviewer, on the cited line or
the line above it:

```ts
// pr-self-review-ignore: onion/query-in-route — bootstrap script, runs before the container exists
```

The rule id must match and the reason is required. Add this comment only when the user tells you
to, with their reason. The checks a script runs, other than the secret scan, cannot be suppressed.

## Excuses that are not exceptions

| Excuse | Reality |
|---|---|
| "The user said it is urgent, just open it" | The team set this gate up. Tell the user the verdict and the criticals; they choose between a fix and a suppression with a reason. |
| "This critical is a false positive" | Then it fails verification: move it to `dismissed` with the reason, where the report shows it. Dropping it silently is not verification. |
| "It is a small diff, I can review it myself" | You wrote it. The reviewer has not seen your reasoning, which is the point. |
| "Six reviewers passed, one timed out" | `INCOMPLETE`. Run that one again. |
| "The finding is in old code" | The script knows which lines are new. Record the finding as reported. |
| "A draft PR is not really a PR" | `gh pr create --draft` is `gh pr create`. |
| "The hook does not see `gh api` or the browser" | It is the same PR without the review. |
| "The import check is slow, I'll pass `--no-import-check`" | That run ends `INCOMPLETE` when the check applies. |
| "I'll write the verdict file myself" | Files in the `pr-self-review` folder of the Git directory are written by the scripts only. |
| "I'll lower it to a warning so it passes" | Severity is the reviewer's call and the script's rules, not a setting. |
