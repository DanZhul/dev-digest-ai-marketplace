# engineering-paved-path

Shared engineering skills for TypeScript teams. Each skill teaches Claude how to
write or review one kind of code. Other plugins in this marketplace build on
them, and you can use them on their own.

## Install

```bash
claude plugin install engineering-paved-path@dev-digest-ai
```

It has no dependencies. The other plugins of this
marketplace that use its skills install it automatically.

## Use

Claude loads a skill by itself when your task matches. To load one yourself, use
its full name:

```text
/engineering-paved-path:react-best-practices review the OrderList component
```

`next-best-practices` cannot be started with a slash command: Claude loads it
when it works on Next.js code. You can still ask for it by name.

In your own agents and skills, always write the full name with the plugin prefix,
such as `engineering-paved-path:zod`.

## Skills

| Area | Skill | Use it for |
|---|---|---|
| Frontend | `react-best-practices` | Components, hooks, state and common React mistakes |
| | `next-best-practices` | App Router files, Server Components, data loading, metadata |
| | `frontend-architecture` | Which file or folder a piece of frontend code belongs in |
| Backend | `fastify-best-practices` | Routes, plugins, validation, errors, logging |
| | `onion-architecture` | Layers, ports and adapters, and import direction |
| Data | `drizzle-orm-patterns` | Schemas, queries, relations, transactions, migrations |
| | `postgresql-table-design` | Data types, constraints and indexes |
| | `zod` | Schemas, parsing, errors and type inference |
| Testing | `unit-testing` | Unit tests that give the same result on every run |
| | `react-testing-library` | Component and hook tests from the user's point of view |
| Security | `security` | OWASP Top 10 risks in code and reviews |
| General | `typescript-expert` | Advanced types, compiler settings, performance |
| | `mermaid-diagram` | Diagrams in Markdown |
| Upkeep | `dependency-checker` | A report on npm packages and on imports between packages: graph, sizes, findings |
| | `engineering-insights` | Recording non-obvious lessons in the module's `INSIGHTS.md` |

## How the skills fit your project

Your project's own rules in `CLAUDE.md`, `AGENTS.md` and its docs come first.

`onion-architecture` and `frontend-architecture` describe one common layout. They
start by mapping it to your folders, and they do not restructure a project that
works another way. To skip that search, write the mapping in your `CLAUDE.md`:

```markdown
## Architecture
- Backend modules live in `apps/api/src/features/<name>/`.
- Use cases are in `*.usecase.ts`, SQL only in `*.store.ts`.
- `pnpm lint:imports` checks the layers.
```

## Good to know

- `engineering-insights` writes to `INSIGHTS.md`, or to the lessons file your project
  already has. Claude reads such a file only when `CLAUDE.md` tells it to, so add a line
  there.
- `dependency-checker` only reports. It runs a vulnerability audit, which contacts the
  package registry, only when you ask for one.
- Examples use TypeScript, Vitest, Fastify, Drizzle and TanStack Query. The
  `security` examples use Express, MongoDB and JWT. The ideas carry over to other
  tools; the code does not.
- `typescript-expert` includes an optional Python script that prints diagnostics.
  Nothing runs until Claude starts it, under your usual permissions.

Releases are in [CHANGELOG.md](CHANGELOG.md). Sources and licenses are in
[NOTICE.md](NOTICE.md).
