# pr-self-review

A review of your branch before you open a pull request. Fresh reviewers check every changed
file against the skill that covers it and your project's own rules. A script, not Claude,
decides the verdict.

## Install

```bash
claude plugin install pr-self-review@dev-digest-ai
```

This also installs [`engineering-paved-path`](../engineering-paved-path/README.md), whose
skills the reviewers use. You need Node.js 18 or later and Git.

## Use

```text
/pr-self-review:pr-self-review
```

Add a ref to compare with another branch: `/pr-self-review:pr-self-review origin/develop`.
Only you can start it; Claude does not start it by itself, because one run starts up to seven
reviewers.

| Verdict | Meaning |
|---|---|
| `PASS`, `PASS_WITH_WARNINGS` | You can open the pull request |
| `BLOCKED` | There is a verified critical finding on a line you changed |
| `INCOMPLETE` | A reviewer did not finish, or a check could not run. It blocks too |

After a fix, run it again: only the groups whose files changed are reviewed again. Any edit
makes the old verdict invalid.

## What it checks

| Group | Rules |
|---|---|
| Backend architecture, backend data, frontend architecture, React, cross-cutting, security | The matching `engineering-paved-path` skills, only for files that use the technology |
| Repository rules | Your `CLAUDE.md` and `AGENTS.md` |
| Checks by script | Edited migrations, real keys, `.env` files, and optional checks you configure |

Only the rules in [criticals.md](skills/pr-self-review/criticals.md) can block. Your project's
documented choices win over a skill.

## Set it up for your project

It works without configuration. To change it, commit `.claude/pr-self-review.json`:

```json
{
  "gate": true,
  "exclude": ["apps/web/src/generated/**"],
  "skipSkills": ["engineering-paved-path:onion-architecture"]
}
```

With `"gate": true`, a hook refuses `gh pr create` and `gh pr merge` in this repository until the
current code has a passing verdict. Without it, the hook does nothing. All settings, and how to
add your own critical rules, are in
[configuration.md](skills/pr-self-review/configuration.md).

## Limits

- The gate works only for people who have this plugin, and only for the `gh` command in Claude
  Code. A pull request opened in the browser, in your own terminal or through an MCP server is not
  stopped. Use branch protection for a rule that nobody can skip.
- The default routing is for TypeScript and JavaScript. Files in other languages get the security
  and repository rules only.
- If you set `importCheck`, the review runs that command from your repository's settings.
- Verdicts are stored in the Git directory and are never committed.

Releases are in [CHANGELOG.md](CHANGELOG.md).
