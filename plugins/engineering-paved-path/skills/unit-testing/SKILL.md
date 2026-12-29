---
name: unit-testing
description: Use when writing, fixing or reviewing a plain TypeScript or JavaScript unit test (`*.test.ts`) - a test that reads the current time or a timer, sets env vars, globals, spies or temp files, replaces a dependency with a double, calls code that talks to an LLM, or compares generated output (timestamps, ids, prompts, costs). Examples use Vitest. Not for component tests (react-testing-library), integration tests against a real database, or end-to-end flows.
---

# Unit tests — `*.test.ts`

**A unit test gives the same result on every run, on every machine, in any
order.** Each rule below removes one source of non-determinism or one way a
test passes without proving anything.

The project's own testing guide (`TESTING.md`, `CONTRIBUTING.md`, `CLAUDE.md`)
wins over this skill. Copy the setup of the nearest existing test of the same
kind. Without other guidance, cover one happy path plus the edge that matters.
Examples use Vitest; in Jest, replace `vi` with `jest`.

## 1. Fixed clock

Code that reads `Date.now()`, `new Date()` or a timer runs against a frozen
clock, set in the test:

```ts
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-01-15T10:00:00Z'));
});
afterEach(() => {
  vi.useRealTimers();
});
```

- Advance time with `vi.advanceTimersByTime(ms)` / `await vi.advanceTimersByTimeAsync(ms)`,
  never with a real wait (`setTimeout` in the test, `sleep`, polling).
- Write expected dates as literals derived from the frozen time
  (`'2026-01-15T10:05:00.000Z'`), not by calling `new Date()` again in the test.
- When the unit takes a clock or `now` as a parameter, pass it instead of
  faking timers.

## 2. Clean up after every test

Whatever a test changes outside its own locals, it restores in `afterEach`
(or `finally`), so no test sees another's state:

| Changed | Restored with |
|---|---|
| fake timers | `vi.useRealTimers()` |
| `vi.spyOn`, `vi.fn` on a shared object | `vi.restoreAllMocks()` |
| `vi.stubGlobal`, `vi.stubEnv` | `vi.unstubAllGlobals()`, `vi.unstubAllEnvs()` |
| `process.env.X = …` assigned directly | save the old value, put it back (delete it if it was unset) |
| temp dir / file (`fs.mkdtemp`) | `fs.rm(dir, { recursive: true, force: true })` |
| module-level cache, singleton, registry | its reset function, or a fresh instance per test |

Build fixtures and doubles inside the test or a `beforeEach`, not once at
module top level, when the test mutates them (a fake's recorded `calls` grows).

## 3. Replace only the I/O boundaries

Doubles stand in for what leaves the process — LLM, third-party APIs, network
(`fetch`), the database in a unit test, the filesystem when the test is not
about it, and the clock. Everything between the call and those boundaries runs
for real: domain functions, services, mappers, Zod schemas, prompt builders.

- Never mock the unit under test, or a function in the same module it calls.
- Reuse the project's existing fakes and stubs (search the test folders for
  `mock`, `fake`, `stub`), or write a small in-memory object that implements
  the interface. Prefer both to `vi.mock` of a module path.
- Assert on what reached the boundary (`provider.calls`, the fake's recorded
  requests) or on the returned value — not on which internal helper ran.

## 4. LLM only through a fake provider

No test reaches a real model, a real key or the network.

- Pass a fake object that implements the provider interface and returns a fixed
  response. For a flow with several calls, key the responses by request type or
  schema name, not by call order.
- Record the requests the fake receives, so the test can assert on the prompt or
  schema that was sent.
- Fixture text that stands for untrusted user content is data; fence it the way
  production does.

## 5. No snapshots of dynamic output

Do not `toMatchSnapshot()` / `toMatchInlineSnapshot()` anything that carries
time, ids, ordering from a `Set`/`Map`/DB, token counts, costs, file paths or
an assembled prompt. A snapshot there either flakes or gets re-recorded
without being read.

Assert the parts that are the behaviour instead:

```ts
expect(result.findings).toHaveLength(1);
expect(result.findings[0]).toMatchObject({ file: 'src/a.ts', line: 12 });
expect(prompt).toContain('<untrusted');
expect(run.id).toEqual(expect.any(String));
```

## Check before you finish

```sh
# real clock left in a test that times something
grep -nE "Date\.now\(\)|new Date\(\)" <file>      # each hit: frozen clock or injected now?
# snapshots
grep -nE "toMatch(Inline)?Snapshot" <file>         # must be none on dynamic output
# module mocks instead of project doubles
grep -nE "vi\.mock\(" <file>                       # justify each, or replace with a double
# setup without teardown
grep -nE "useFakeTimers|spyOn|stubGlobal|stubEnv|mkdtemp|process\.env\." <file>
```

Then run only that file, with the project's test command and a file filter.
