# architecture-review

A read-only agent that checks a change for architecture problems: wrong import
direction, broken module boundaries, data access in the wrong layer, contracts
changed in one place only, and unsafe migration edits.

## Install

```bash
claude plugin install architecture-review@dev-digest-ai
```

This also installs [`engineering-paved-path`](../engineering-paved-path/README.md),
whose skills the reviewer uses.

## Use

```text
Use architecture-review:architecture-reviewer to review this branch.
```

```text
Use architecture-review:architecture-reviewer on main..HEAD.
Rules: docs/architecture.md and .dependency-cruiser.cjs
```

| Input | Default |
|---|---|
| What to review: a range, a base ref or file paths | The working tree against the default branch |
| Rules: paths to your architecture documents | The agent finds them itself |

It helps most with a new module, a contract, a table or a dependency between
packages. A small fix rarely needs it.

## Which rules it applies

1. Rules you name in the request.
2. Your project's own rules: `CLAUDE.md`, `AGENTS.md`, architecture docs, decision
   records and the config of your import checker.
3. Skills from `engineering-paved-path`, only for technologies you use:
   `onion-architecture`, `fastify-best-practices`, `drizzle-orm-patterns`,
   `postgresql-table-design`, `frontend-architecture` and `next-best-practices`.

A higher source wins. If your project does something differently on purpose, write
it down in `CLAUDE.md` or a decision record, and the reviewer will follow it:

```markdown
## Architecture rules
- `packages/core` imports nothing from `apps/*`.
- Only `*.store.ts` files run SQL.
- Applied migrations in `db/migrations/` are never edited.
```

## What you get

| Verdict | Meaning |
|---|---|
| `BLOCKING` | At least one critical finding |
| `WARNINGS` | Only warnings or suggestions |
| `CLEAN` | No findings |
| `INCOMPLETE` | Nothing critical found, but a check could not run |

Each finding has the file and line, the quoted code, the rule and its source, the
consequence and a fix. A finding is critical only when it breaks a rule your
project documents or enforces, or causes a real defect. The agent checks every
critical finding a second time.

## Limits

- It does not review security, style or test quality.
- It has no tools for editing files. It is told to use Bash only for reading and
  for checks your project already defines; your Claude Code permissions still
  apply.

Releases are in [CHANGELOG.md](CHANGELOG.md).
