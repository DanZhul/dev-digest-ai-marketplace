# Configuration

The review works without configuration. A project can add two files, both committed, so that
the whole team gets the same review.

## `.claude/pr-self-review.json`

Every setting is optional. An unknown setting is an error.

```json
{
  "gate": true,
  "base": "origin/develop",
  "exclude": ["apps/web/src/generated/**"],
  "skipSkills": ["engineering-paved-path:onion-architecture"],
  "mirrors": [["apps/api/src/contracts/", "apps/web/src/contracts/"]],
  "importCheck": {
    "when": ["apps/api/src/**"],
    "cwd": "apps/api",
    "command": ["pnpm", "lint:imports"],
    "violationPattern": "violation"
  }
}
```

| Setting | Meaning | Default |
|---|---|---|
| `gate` | The hook refuses `gh pr create` and `gh pr merge` without a passing verdict | `false` |
| `base` | The ref to compare with | the default branch of `origin`, else `main` or `master` |
| `exclude` | More files to leave out | build output, lock files |
| `skipSkills` | Skills that take no part, by the name in `routing.json` | none |
| `groups` | More review groups, in the format of `routing.json`; one with the id of a default group replaces it | none |
| `notReviewSkills` | Skills in `.claude/skills/` that are not for reviewing, so the report does not list them | none |
| `migrations` | Migration files that must never be edited; replaces the default | `**/migrations/**/*.sql`, `**/drizzle/**/*.sql` |
| `mirrors` | Lists of folders whose files must stay identical | none |
| `importCheck` | A command of the project that checks import boundaries. It runs when a file matching `when` changed. Failed output that does not match `violationPattern` counts as "could not run" | none |

Globs match the whole path from the repository root and support `**`, `*`, `?`, `{a,b}` and
`[A-Z]`.

### A review group for the project's own skill

```json
{
  "groups": [
    {
      "id": "billing",
      "lenses": [
        { "skill": "billing-rules", "include": ["apps/api/src/billing/**/*.ts"], "exclude": ["**/*.test.ts"] },
        { "name": "billing-docs", "docs": ["docs/billing.md"], "include": ["apps/api/src/billing/**"] }
      ]
    }
  ]
}
```

A name without a prefix is a skill in `.claude/skills/`; a skill of a plugin needs its full name,
such as `my-plugin:my-skill`. `includeIfContent` selects files by a regular expression over
their content; see `routing.json`.

## `.claude/pr-self-review.criticals.md`

Rules of the project that may block a PR. A section is named after a lens, and each rule is a
list item that opens with an id in backticks:

```markdown
## billing-rules

- `billing/float-money` — an amount of money is a `number` with a fraction instead of integer cents. Why: rounding errors on invoices.
```

Add a rule only when it meets the bar in `criticals.md`.
