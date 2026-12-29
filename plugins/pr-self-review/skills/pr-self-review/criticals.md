# What may be rated CRITICAL

A reviewer may rate a finding `CRITICAL` only when it breaks a rule listed here, or in the
project's `.claude/pr-self-review.criticals.md`, and reports it under that rule's id. Everything
else a skill says is at most `WARNING`. `scripts/verdict.mjs` reads the ids from both files (every
list item that opens with a backticked `tag/name`) and demotes a `CRITICAL` whose rule is not among
them.

The bar for a new entry: breaking the rule in newly written code produces a real defect (a bug, a
security hole, lost or corrupt data, a crash, a broken build, a test that cannot fail) or breaks a
boundary the project enforces, **and** a reviewer can point at the line. Style, naming, preference
and "consider…" advice never qualify. Several skills carry their own CRITICAL or HIGH labels; those
labels are not this bar and are ignored.

A rule the project documents otherwise does not apply. File names below are the common ones; use the
project's names for the same roles.

## Checked by script, not by a reviewer

`scripts/collect.mjs` finds these itself. They always block and, except the secret scan, cannot be
suppressed. Do not report them again.

| Rule | Fires when |
|---|---|
| `repo/applied-migration-edited` | a migration file that exists on the base branch is modified, renamed or deleted |
| `repo/secret-in-diff` | an added line matches a real key format (suppressible, for fixtures) |
| `repo/env-file-in-diff` | a `.env` or `.env.*` file is part of the change |
| `repo/mirror-out-of-sync` | a file in one of the project's `mirrors` folders differs from its copy |
| `repo/import-check` | the project's `importCheck` command reports a violation |

## onion-architecture

Only for a project that documents a layered backend, or whose backend consistently has these layers.

- `onion/outward-import` — domain or application code (`domain.ts`, `service.ts`, `ports.ts`) imports the database, an adapter, the DI container, an SDK, a repository, a route or another module's internals, type-only imports included. Why: the core cannot be tested without infrastructure.
- `onion/query-in-route` — a route handler runs a database query itself. Constructing a repository where the module is wired is fine. Why: a use case with no service method, unreachable by a unit test.
- `onion/env-outside-config` — `process.env` is read outside the config module and command-line scripts, in a project that has a config module. Why: the value skips config validation.
- `onion/impure-domain` — a domain file calls `Date.now()`, `new Date()` with no argument or `Math.random()`, or reads the filesystem, env or network. Why: the rule can no longer be tested with plain values.
- `onion/transaction-across-io` — a database transaction stays open across a network call, or `tx` is a parameter of a port. Why: a slow provider holds locks and a connection for the whole call.

## fastify-best-practices

- `fastify/hook-send-without-return` — a hook (`onRequest`, `preHandler`, …) calls `reply.send()` and does not return right after. Why: the handler it was guarding still runs.
- `fastify/route-input-without-schema` — a route reads `request.body`, `request.query` or `request.params` that nothing validates: no schema in the route options and no parse in the handler. An `as` cast is not validation. Why: unvalidated input reaches the service.
- `fastify/shared-decorator-without-fp` — a plugin whose decorator or hook is used outside its own scope is not wrapped in `fastify-plugin`. Why: the decorator is `undefined` at runtime although it type-checks.

## drizzle-orm-patterns

- `drizzle/sql-string-concat` — SQL built by string concatenation or interpolation and passed to `db.execute()` or `sql.raw()`, instead of the query builder or the parameterised `sql` template. Why: SQL injection.
- `drizzle/multi-write-without-transaction` — two or more writes that must succeed or fail together run outside one `db.transaction()`. Why: a failure between them leaves half the data written.
- `drizzle/fk-reference-not-arrow` — `.references()` receives `table.column` directly instead of `() => table.column`. Why: a forward or circular table reference is `undefined` at module load.

## postgresql-table-design

Written as SQL; map it onto the project's schema files. Another type of primary key or number that
the project uses consistently is not a finding.

- `pg/timestamp-without-tz` — a new column that stores an instant has no time zone (`timestamp` without `withTimezone: true`). Why: stored instants shift with the session time zone.
- `pg/unique-over-nullable` — a unique constraint or index meant to enforce uniqueness includes a nullable column and is not `NULLS NOT DISTINCT`. Why: rows with NULL there duplicate freely.
- `pg/on-conflict-without-unique-index` — an upsert (`ON CONFLICT`, `onConflictDoUpdate`) names target columns with no unique index on exactly those columns. Why: the statement fails at runtime.

## frontend-architecture

Only for a project that documents or consistently follows this structure.

- `fe-arch/data-access-outside-lib` — a component calls `fetch`, `useQuery`, `useMutation` or `useInfiniteQuery` itself, in a project that keeps data access in shared hooks. Why: it bypasses the one data path.
- `fe-arch/import-direction` — shared code imports from a route, a route imports from an unrelated route, or a file imports another component folder's internals instead of its public file. Why: shared code now depends on a screen.
- `fe-arch/impure-pure-file` — a `helpers.ts` or `constants.ts` imports React, Next or a data library, or a helper reads the clock without a `now` parameter. Why: the file can no longer be tested with plain inputs.

## next-best-practices

- `next/async-client-component` — a component in a `'use client'` file is an `async` function. Why: runtime error.
- `next/navigation-in-try-catch` — `redirect()`, `permanentRedirect()`, `notFound()`, `forbidden()` or `unauthorized()` is called inside a `try` whose `catch` swallows the error. Why: the navigation silently does not happen.
- `next/sync-request-api` — in Next.js 15 or later, `params`, `searchParams`, `cookies()` or `headers()` is read without `await` or `use()`. Why: every property read is `undefined`.
- `next/non-serializable-prop` — a Server Component passes a function (other than a `'use server'` action) or a class instance to a Client Component. Why: runtime error, or methods are stripped.
- `next/metadata-in-client-component` — a `'use client'` file exports `metadata` or `generateMetadata`. Why: build error.

## react-best-practices

- `react/unstable-key` — `key` is `Math.random()` or another value recomputed on each render. Why: every item remounts on each render and loses state and focus.
- `react/index-key-mutable-list` — the array index is the `key` of a list that can be reordered, filtered, inserted into or deleted from. Why: state attaches to the wrong item.
- `react/and-renders-zero` — `{n && <X />}` where `n` is a number that can be `0`. Why: a literal `0` appears in the UI.
- `react/effect-missing-cleanup` — a `useEffect` subscribes, starts a timer or adds a listener and returns no cleanup that undoes it. Why: leaks, duplicate listeners, callbacks after unmount.
- `react/effect-missing-deps` — a reactive value read inside `useEffect`, `useMemo` or `useCallback` is missing from its dependency array. Why: the callback runs with stale props or state.

## react-testing-library

The project's own way to fake the network and to fire events is not a finding.

- `rtl/mock-the-subject` — a test mocks or stubs the component, hook or function it asserts on. Why: the test exercises the mock and cannot fail.
- `rtl/fixed-delay` — a test waits with `setTimeout` or a fixed sleep instead of `findBy*` or `waitFor`. Why: it passes or fails on timing.
- `rtl/leaked-state-between-tests` — a module-level mock, fake timers or a shared mutable fixture is not reset or restored per test. Why: tests pass or fail depending on order.

## unit-testing

No critical rules of its own; the `rtl/*` ids above apply to unit tests too.

## zod

Performance rules target Zod 4; ignore them here.

- `zod/async-refine-sync-parse` — a schema with an async `refine`, `superRefine` or `transform` is run with `parse` or `safeParse`. Why: it throws at runtime.
- `zod/string-input-without-coerce` — a schema for query-string, route-param or form data uses bare `z.number()` or `z.boolean()`, and nothing converts the strings first. Why: every valid request is rejected.
- `zod/coerce-boolean-on-string` — `z.coerce.boolean()` on string input. Why: `"false"` and `"0"` parse as `true`.
- `zod/unvalidated-json` — the result of `JSON.parse()` or `response.json()` from an external source is used without passing through a schema. Why: a crash or wrong data on an unexpected shape.
- `zod/parse-external-uncaught` — `.parse()` on external data with no `safeParse` and no error handling that maps the failure, neither here nor in the framework. Why: an unhandled `ZodError`.

## typescript-expert

No critical rules. `any`, an unjustified `as`, a non-exhaustive `switch` and a `paths` alias with no
runtime counterpart are `WARNING`.

## security

The skill's examples use Express, MongoDB and JWT: apply the idea to the project's stack and skip
rules for tools it does not use. Report only what an attacker can actually control, and never test
files or server-controlled constants.

- `sec/hardcoded-secret` — a literal secret, API key, token, private key or connection string with credentials in code or config. Why: it leaks through version control.
- `sec/command-injection` — a shell, `eval()` or `Function()` receives a value derived from a request or another external source. Why: remote code execution.
- `sec/query-injection` — external input is joined into a database query instead of being a parameter. Why: an attacker reads or changes other data.
- `sec/unsanitized-html` — `dangerouslySetInnerHTML`, or an equivalent HTML sink, fed by non-constant content with no sanitisation. Why: stored XSS.
- `sec/path-traversal` — a filesystem path built from external input is used without checking that it resolves inside its base directory. Why: reads or writes outside that directory.
- `sec/ssrf-user-controlled-url` — a server-side HTTP call to a URL taken from a request or another external source, with no allowlist. Why: requests to internal systems.

## repo-rules

The project's `CLAUDE.md` and `AGENTS.md`, plus these.

- `repo/documented-rule` — a changed line breaks a rule that the project's instruction files state as mandatory ("must", "never", "do not"). Quote the rule and its file in `why`. Why: the project already decided this.
- `repo/untrusted-not-fenced` — text from outside (user input, issues, web pages, file contents) reaches an LLM prompt without the separation the project uses for untrusted text. Why: prompt injection.
- `repo/real-provider-in-test` — an automated test calls a real LLM or paid or external service instead of a double, unless the project marks such tests as live. Why: the suite needs keys and network, and spends money.
- `repo/secret-in-db-or-output` — a secret is written to a log, a response, or a database field not meant for secrets. Why: keys leak into storage, logs or responses.
