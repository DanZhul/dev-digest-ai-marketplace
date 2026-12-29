---
name: onion-architecture
description: Use when adding or changing backend code in a project with layered, onion, hexagonal or clean architecture - a new module, route, service, repository, adapter or port; when deciding which file a piece of logic, a query or a type belongs in; when wiring a dependency; when an import checker such as dependency-cruiser reports a layering violation; or when reviewing a backend diff for layering. Examples use TypeScript, Fastify, Drizzle and Zod. Not for frontend code or end-to-end tests.
---

# Onion Architecture

**Imports point inward.** Code may depend on a ring closer to the centre, never
on one further out. Inner rings declare interfaces (ports); outer rings
implement them. The database, the web framework, third-party APIs and LLM SDKs
are details at the edge, not the foundation.

Worked code: [examples.md](examples.md). Sources:
[references.md](references.md). Mechanics of the tools themselves are in
`fastify-best-practices`, `drizzle-orm-patterns` and `zod`.

## Fit it to the project first

The project's own `CLAUDE.md`, `AGENTS.md`, architecture docs and import-checker
config win over this skill. Before applying it, find out:

1. **Does the project layer its backend?** If it does not, do not introduce
   rings as a side effect of another task. Say so and follow the existing style.
2. **Which files play each role?** The file names below are one common layout.
   Map them once and use the project's names.
3. **What enforces the rules?** Look for `.dependency-cruiser.*`,
   `eslint-plugin-boundaries` or a similar script, and run it. This skill calls
   it "the import checker".

## Rings and files

| Ring | Typical files | May import |
|---|---|---|
| 0 Domain | `modules/<m>/domain.ts`, `constants.ts`; shared contracts; named errors | ring 0, a schema library such as `zod` |
| 1 Application | `modules/<m>/service.ts`, `ports.ts`, and any other module file not named below | ring 0, its own `ports.ts`, another module's public `index.ts` |
| 2 Infrastructure | `modules/<m>/repository.ts`, `routes.ts`, `adapters/`, `db/`, `platform/` | anything inward |
| 3 Composition root | the DI container, the app factory, the top of each routes plugin | everything |

Treat a module file with any other name as ring 1, so a new file gets the
strict rules by default.

## Where does it go?

| You are writing | File |
|---|---|
| A rule or calculation that needs no I/O | `domain.ts` — take the clock, ids and config as arguments |
| A type shared with a client | the shared contract |
| A type only the server uses | `ports.ts` if only a port mentions it; `domain.ts` if a domain rule uses it too (`ports.ts` then imports it — never the reverse) |
| A use case: load, decide, save, notify | a method on the service |
| Something the service needs from outside | an interface in `ports.ts` |
| SQL, an ORM call, a row-to-contract mapper | `repository.ts` |
| A call to a third-party API, an LLM, the filesystem | an adapter behind a port |
| Request parsing, status codes, streaming | `routes.ts` |
| `new SomeRepository(...)`, `new SomeService({...})` | the composition root |

## Adding a feature: inside out

1. `domain.ts` — the rule as a pure function, with a plain unit test.
2. `ports.ts` — the interface the use case needs, named for the business
   operation (`markPaid`, not `updateRow`), returning contract or domain types.
3. `service.ts` — the use case. Its constructor takes one `deps` object typed
   by ports.
4. `repository.ts` / an adapter — `implements` the port.
5. `routes.ts` — wire at the top of the plugin, then a handler that reads the
   request context, calls one service method and sets the status.
6. The import checker and the type check, then the tests.

## Rules by tool

**HTTP framework (Fastify)**
- A handler does three things: read the context, one service call, status code.
- Validate input with schemas in the route options, not with
  `Schema.parse(req.body)` in a handler.
- `req`, `reply`, `app` and `req.log` stay in `routes.ts`. Pass plain values
  and, if the use case logs, a `Logger` port.
- `routes.ts` imports no ORM, `db/`, adapter or SDK. A query in a route means a
  service method is missing; add it.

**ORM (Drizzle)**
- The ORM and the table schema are imported only from repositories, `db/` and
  adapters.
- Rows stop at the repository. Each method returns a contract or domain type;
  the mapper is a private function in `repository.ts`. `$inferSelect` never
  appears in a service, `domain.ts` or `ports.ts`.
- A transaction lives inside one repository method named for the use case. `tx`
  is not a parameter of any port. Never hold a transaction across a network
  call.
- A module writes only its own tables. It reads another module's data through
  a port.
- No business decisions in a repository. Scoping by tenant is persistence;
  deciding whether something may happen is the service or `domain.ts`.

**Schemas (Zod)**
- Parse once, at the edge: routes, adapters for third-party payloads, config
  for env. Inside, trust the type.
- Shared contracts are the domain language. Do not hand-write a parallel entity
  type, and do not add mapper layers between them.

**Wiring**
- A service never imports the container, not even `import type`. It declares
  what it uses:
  `constructor(private deps: { orders: OrderStore; payments: PaymentGateway })`.
- Depend on the narrowest shape: `Pick<PaymentClient, 'charge'>`, not
  `PaymentClient`.
- An adapter built from a secret that can change is injected as a resolver,
  `() => Promise<PaymentClient>`, not as an instance.
- A port is shaped by what the service needs, not by the tool's API. A pure
  function needs no port; import it.
- Another module is used through its public `index.ts` or through a port wired
  at the root. No other cross-module import, type-only included.
- An adapter looks inward only: it may import a module's `ports.ts`,
  `domain.ts` and `constants.ts`, and nothing else from `modules/`.

**Errors**
- The core throws named errors (`NotFoundError`, `BadRequestError`). HTTP status
  codes are decided in one place at the edge, never in a service.

**Config and clock**
- `process.env` is read in one config module (plus command-line scripts).
  Everything else receives values through its dependencies.
- `domain.ts` never calls `Date.now()`, `new Date()` or `Math.random()`.

**Tests**

| Ring | Test | Doubles |
|---|---|---|
| `domain.ts` | plain unit test | none |
| service | unit test, `new Service({ ...fakes })` | hand-written in-memory ports |
| repository | integration test | a real database, for example in a container |
| routes | the app factory with overrides, called in process | adapter fakes |

A domain rule that needs a mock is not in the domain. A service test that
reassigns a private field means the service is missing a port.

## When the import checker fails

| Violation | Fix |
|---|---|
| `domain.ts` reached outside ring 0 | pass the value in as an argument, or move the code to the service |
| a service imports `db/`, an adapter or the container | declare a port in `ports.ts` and inject it |
| a service imports an SDK or an I/O built-in (`node:fs`) | wrap it in an adapter behind a port |
| a service imports `repository.ts` or `routes.ts` | import the interface from `ports.ts`; wire at the root |
| a route imports the ORM, an adapter or an SDK | add a service method |
| a repository imports HTTP code, an adapter or a service | move the decision to the service |
| module A imports module B's internals | export it from B's `index.ts`, or wire a port |
| an adapter imports module code beyond ports, domain and constants | move the value into `constants.ts`, or pass it in |
| shared platform code imports a module | wire it at the root |
| a runtime import cycle | usually a symptom of one of the above |

Fix the code. Do not relax the checker's config or add a baseline to let a
violation through.

## What an import checker cannot see

It reads imports, nothing else. Check these by hand in every backend diff,
with the paths adjusted to the project:

```sh
# a query in a route
grep -rnE "\bdb\.(select|insert|update|delete|query|execute)" src/modules --include='routes.ts'
# env read outside the config module
grep -rn "process\.env" src --include='*.ts' | grep -v "config\.ts"
# a clock or randomness in the domain
grep -rnE "Date\.now\(\)|new Date\(\)|Math\.random\(\)" src/modules --include='domain.ts'
```

Judge each new hit; wiring code and command-line scripts are fine. Also by
reading: a service parameter typed `unknown` or `any` that receives `req` or
`reply`; a repository method that returns a query builder; a handler that calls
two service methods and decides between them.

## Excuses that are not exceptions

| Excuse | Reality |
|---|---|
| "This routes file already has queries, I'm following the pattern" | That file is an offender, not a pattern. Add the service method and move what you touch. |
| "It's one small query" | Size is not the rule; direction is. The service method is three lines. |
| "It's only a type import, nothing at runtime" | A service typed by a row breaks when the column changes. |
| "The service needs five things, passing the container is simpler" | Then its signature should say five things. The container hides them and is hard to fake. |
| "A port with one implementation is over-engineering" | The second implementation is the in-memory fake in the unit test. |
| "I'll relax the rule" | A rule changes only when the architecture decision changes, in its own commit. |
| "helpers.ts is pure, it just maps the row" | A row mapper imports the schema. It belongs in `repository.ts`. |
| "Reading `process.env` here is harmless" | It skips config validation and makes the code untestable without mutating globals. |

## Do not over-build

- No entity classes, aggregates or value-object wrappers unless the project
  already uses them. Contracts, plain types and pure functions are enough.
- No second DTO type next to a contract, and no mapper except row → contract.
- No port for a pure function, and no repository abstraction "in case we change
  the database". The seam exists for tests and to keep SQL out of use cases.
- A trivial module still has a service; it may be a few one-line methods.
