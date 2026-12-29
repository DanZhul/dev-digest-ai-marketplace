# security-review

A read-only agent that checks a change for security problems. It looks for input that an
attacker controls and follows it to the unsafe line, instead of listing every suspicious
pattern.

## Install

```bash
claude plugin install security-review@dev-digest-ai
```

This also installs [`engineering-paved-path`](../engineering-paved-path/README.md), whose
`security` skill the reviewer uses.

## Use

```text
Use security-review:security-reviewer to review this branch.
```

```text
Use security-review:security-reviewer on main..HEAD. Rules: docs/security.md
```

| Input | Default |
|---|---|
| What to review: a range, a base ref or file paths | The working tree against the default branch |
| Rules: paths to your security rules | `CLAUDE.md`, `AGENTS.md`, `SECURITY.md` and your docs |

Use it when a change handles user input, auth, uploads, secrets, external calls or LLM
prompts.

## What it checks

Hardcoded secrets, command and query injection, unsafe HTML, path traversal, SSRF, missing
access checks, untrusted text in LLM prompts, and secrets that reach logs, responses or
storage. Your project's own rules come first.

## What you get

| Verdict | Meaning |
|---|---|
| `BLOCKING` | At least one critical finding |
| `WARNINGS` | Only warnings or suggestions |
| `CLEAN` | No findings |
| `INCOMPLETE` | No critical finding, but a file could not be read |

Each finding has the file and line, the quoted code, where the attacker's input comes from,
the consequence and a fix. The agent checks every critical finding a second time.

## Limits

- `CLEAN` means that this review found nothing, not that the code is secure.
- It does not scan dependencies for known vulnerabilities, and it leaves out denial of
  service, rate limits and missing hardening headers.
- It has no tools for editing files. It is told to use Bash only for reading; your Claude
  Code permissions still apply.
- It uses Opus.

Claude Code also has a built-in `/security-review` command. This agent adds your project's
rules and a fixed report, and other agents can start it.

Releases are in [CHANGELOG.md](CHANGELOG.md).
