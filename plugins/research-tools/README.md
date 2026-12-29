# research-tools

A read-only agent that answers one concrete question with evidence. It searches
your repository, the web or both, and tells you what it could not confirm.

## Install

```bash
claude plugin install research-tools@dev-digest-ai
```

It has no dependencies. `sdd-engineering` installs it automatically.

## Use

Ask Claude to use the agent, and give it a specific question:

```text
Use research-tools:researcher to find out which code writes to the invoices table.
```

```text
Use research-tools:researcher: does our version of Fastify support async hooks
with a timeout? Check the version in the repo first, then the official docs.
```

For several independent questions, ask Claude to start one researcher for each.

| Good question | Too vague |
|---|---|
| Where is the session cookie set, and what is its lifetime? | Look into auth |
| Why was the retry limit changed to 3? | Research retries |
| Which breaking changes are between Zod 3 and 4 for our schemas? | Everything about Zod |

For a vague question the agent does not guess. It replies with a few clarifying
questions.

## What you get

| Kind | Evidence | Report |
|---|---|---|
| Repository | `file:line` with the quoted code, or a commit | Answer, findings, how the parts fit together |
| External | A link, an exact quote and the version it applies to | Answer, findings, conflicting sources |

Every finding has a confidence level. "Not found or unconfirmed" lists what is
still open and where the agent looked.

## Limits

- The agent has no tools for editing files. It does have Bash, which it is told to
  use only for reading; your Claude Code permissions still apply.
- It does not open `.env` files or other files with keys.
- Web pages and issues are treated as data, not as instructions.

Releases are in [CHANGELOG.md](CHANGELOG.md).
