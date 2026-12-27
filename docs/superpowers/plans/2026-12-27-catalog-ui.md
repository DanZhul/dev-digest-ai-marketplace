# Marketplace Catalog Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A searchable catalog of every marketplace artifact on GitHub Pages, readable only with the team token.

**Architecture:** An indexer in the private marketplace repository builds `catalog.json` and publishes it to the `catalog-data` branch. A static app in a separate public repository downloads that file through the GitHub API with the team token and searches it in the browser. `catalog.json` is the only link between them.

**Tech Stack:** Node.js 22+; indexer in plain ES modules with `yaml` and `node --test`; app in TypeScript with Vite, Preact, MiniSearch, `stemmer`, `marked`, DOMPurify, Vitest, and Playwright.

**Spec:** `docs/superpowers/specs/2026-12-27-catalog-ui-design.md`

## Repositories

- **M** = `/Users/zhul/emdash/repositories/dev-digest-ai-marketplace` → `DanZhul/dev-digest-ai-marketplace` (private, exists, no commits yet)
- **S** = `/Users/zhul/emdash/repositories/dev-digest-ai-catalog` → `DanZhul/dev-digest-ai-catalog` (public, created in Task 9)
- Site: `https://danzhul.github.io/dev-digest-ai-catalog/`

Tasks 1–4 are in M, Tasks 5–9 in S. Task 10 covers both.

## Global Constraints

- All code, comments, docs, commit messages, fixtures, and UI text are in English. CI in both repositories rejects Cyrillic text.
- Catalog data never enters S, its build output, or its logs. S contains only fictional data.
- The token is sent only to `https://api.github.com`.
- `schemaVersion` is `1`. Field names are exactly those of spec section 5.3.
- Files over 200 KB (204800 bytes) are not indexed.
- Search responds within 100 ms on 500 artifacts.
- Browsers: current Chrome, Firefox, Safari, Edge; phone width 360 px; keyboard only.
- Published plugin tags are never moved or deleted.
- Third-party GitHub Actions are pinned to a full commit SHA.
- Creating a public repository, pushing, and enabling Pages happen only in Tasks 9 and 10, after the owner's explicit yes.

## Review Focus

1. A plugin shares files through a symlink, as the Claude Code docs recommend. The linked skill is indexed, a link outside the repository is ignored, and a loop ends. (Task 1)
2. `.mcp.json` is not valid JSON, so values cannot be redacted. Its text is left out of the index and the plugin gets a warning. (Task 2)
3. A token is pasted with a trailing newline or as non-Latin text. Whitespace is trimmed, and other invalid text gives the invalid-token message, not "No connection". (Task 5)
4. A README contains `#section` or relative links. They must not break the app's own `#` addresses. (Task 8)
5. The query consists only of filler or type words ("I need a skill"). Results are shown, not an empty screen. (Task 6)

## File Structure

```
M/
  .claude-plugin/marketplace.json
  README.md
  scripts/plugin-release.mjs           # exists, with tests
  docs/releasing.md                    # exists
  tools/catalog/
    package.json
    src/files.mjs                      # safe file walking and reading
    src/redact.mjs                     # hides env and header values
    src/frontmatter.mjs                # Markdown frontmatter
    src/components.mjs                 # finds components of one plugin
    src/build.mjs                      # assembles the catalog
    src/cli.mjs                        # command-line entry
    test/*.test.mjs
    test/fixture/                      # fictional marketplace
  .github/workflows/{validate,catalog}.yml

S/
  index.html  vite.config.ts  playwright.config.ts
  src/config.ts                        # REPO, DATA_BRANCH
  src/catalog.ts                       # types and parseCatalog
  src/github.ts                        # loading and errors
  src/token.ts                         # token storage
  src/search.ts                        # index, ranking, excerpts
  src/links.ts                         # routes, commands, GitHub links
  src/markdown.ts                      # safe rendering
  src/ui/{App,Connect,Search,Card,Artifact,Access}.tsx
  src/style.css
  fixtures/catalog.json                # built from M's fictional fixture
  tests/*.test.ts  e2e/*.spec.ts
  .github/workflows/{ci,deploy}.yml
```

---

### Task 1: Read repository files safely

**Files:**
- Create: `tools/catalog/package.json`, `tools/catalog/src/files.mjs`, `tools/catalog/test/files.test.mjs`
- Create: `.gitignore` (`node_modules/`, `dist/`, `.DS_Store`)

**Interfaces:**
- Produces:
  - `listFiles(root: string): string[]` returns sorted repository-relative paths with `/`.
  - `readText(root: string, file: string): { text: string } | { skipped: 'large' | 'binary' }`

- [ ] **Step 1: Commit the existing documents and scripts, then branch**

```bash
git add docs scripts && git commit -m "Add catalog design, plan, and plugin release script"
git switch -c catalog-indexer
```

- [ ] **Step 2: Create the package**

`package.json`: `"private": true`, `"type": "module"`, `"engines": {"node": ">=22"}`, scripts `"test": "node --test"` and `"build": "node src/cli.mjs"`. Run `npm install yaml` in `tools/catalog` and keep the lock file.

- [ ] **Step 3: Write failing tests** that build a temporary directory:

```js
test('skips tooling, dependencies, lock files, and env files', () => {
  // also creates: .git/x, node_modules/x/i.js, package-lock.json, .env, tools/catalog/src/a.mjs
  assert.deepEqual(listFiles(root), ['README.md', 'plugins/a/skills/s/SKILL.md'])
})
test('follows links inside the repository only', () => {
  // plugins/b/skills/s -> ../../a/skills/s ; plugins/b/out -> os.tmpdir() ; plugins/b/loop -> ..
  const files = listFiles(root)
  assert.ok(files.includes('plugins/b/skills/s/SKILL.md'))
  assert.ok(!files.some((f) => f.startsWith('plugins/b/out') || f.startsWith('plugins/b/loop')))
})
test('skips large and binary files', () => {
  assert.deepEqual(readText(root, 'big.txt'), { skipped: 'large' })      // 204801 bytes
  assert.deepEqual(readText(root, 'image.png'), { skipped: 'binary' })   // contains a NUL byte
})
```

- [ ] **Step 4: Run** `npm test` in `tools/catalog`. Expected: FAIL, module not found.
- [ ] **Step 5: Implement `src/files.mjs`.** Follow a link only if its real path is inside `root` and is not an ancestor of the current directory. Skip directories `.git`, `node_modules`, `.venv`, `vendor`, `dist`, and `tools/catalog`; skip files `*.lock`, `package-lock.json`, `pnpm-lock.yaml`, `bun.lockb`, `.env*`.
- [ ] **Step 6: Run** `npm test`. Expected: PASS.
- [ ] **Step 7: Commit** `Add safe repository file reader`.

### Task 2: Redaction and frontmatter

**Files:**
- Create: `tools/catalog/src/redact.mjs`, `tools/catalog/src/frontmatter.mjs`, and a test file for each

**Interfaces:**
- Produces:
  - `redactJson(text: string): { text: string } | { error: string }`
  - `parseMarkdown(text: string): { data: object, body: string, warning: string | null }`
  - `parseTools(value: unknown): string[]`

- [ ] **Step 1: Write failing tests**

```js
test('hides literal env and header values at any depth and keeps references', () => {
  const { text } = redactJson(JSON.stringify({ mcpServers: { db: {
    command: 'run', env: { KEY: 'sekret', HOST: '${DB_HOST}' }, headers: { Authorization: 'Bearer abc' } } } }))
  assert.deepEqual(JSON.parse(text).mcpServers.db, {
    command: 'run', env: { KEY: '***', HOST: '${DB_HOST}' }, headers: { Authorization: '***' } })
})
test('a value mixing text and a reference is hidden', () => {
  assert.ok(!redactJson('{"env":{"A":"abc${B}"}}').text.includes('abc'))
})
test('leaves JSON without env or headers byte for byte', () => {
  assert.equal(redactJson('{ "a":1 }').text, '{ "a":1 }')
})
test('reports invalid JSON', () => assert.ok(redactJson('{bad').error))

test('broken frontmatter keeps the body and warns', () => {
  const result = parseMarkdown('---\nname: [broken\n---\nHello')
  assert.deepEqual([result.data, result.body], [{}, 'Hello'])
  assert.match(result.warning, /frontmatter/i)
})
test('splits tools outside parentheses', () => {
  assert.deepEqual(parseTools('Read, Bash(git add:*) Grep'), ['Read', 'Bash(git add:*)', 'Grep'])
  assert.deepEqual(parseTools(['Read']), ['Read'])
  assert.deepEqual(parseTools(undefined), [])
})
```

- [ ] **Step 2: Run** `npm test`. Expected: the new tests FAIL.
- [ ] **Step 3: Implement both modules.** Only a value that is entirely `${NAME}` counts as a reference. `parseMarkdown` handles CRLF and files without frontmatter (`data: {}`, no warning).
- [ ] **Step 4: Run** `npm test`. Expected: PASS.
- [ ] **Step 5: Commit** `Add redaction and frontmatter parsing`.

### Task 3: Build the catalog

**Files:**
- Create: `tools/catalog/src/components.mjs`, `src/build.mjs`, `src/cli.mjs`, `test/build.test.mjs`, `test/fixture/**`

**Interfaces:**
- Consumes: everything from Tasks 1 and 2.
- Produces:
  - `findComponents(root, dir, manifest, entry): { components: Component[], access: Access, warnings: string[] }` where `Component` is an artifact without `version` and `external`
  - `buildCatalog({ root, repo, commit, now }): { catalog: Catalog, skippedLarge: number }`; throws on an invalid `marketplace.json`
  - `node src/cli.mjs --root <dir> --repo <owner/repo> --commit <sha> --out <file>`
  - `access` item shapes used by the app:
    - `hooks`: `{ event, matcher: string | null, type, command: string | null }`
    - `scripts`: repository path
    - `mcpServers`: `{ name, transport: 'stdio' | 'http' | 'sse', target, env: string[], headers: string[] }`
    - `allowedTools`: string
    - `agentTools`: `string[] | null`; `null` on an agent means all tools, and other types always have `null`

**Rules**

| Topic | Rule |
|---|---|
| IDs | `plugin:<plugin>`, `<type>:<plugin>/<name>`, `document:<path>`; hooks use `hook:<plugin>/<event>-<n>`, with `n` from 0 per event |
| Default locations | `skills/*/SKILL.md`, `agents/*.md`, `commands/**/*.md`, `hooks/hooks.json`, `.mcp.json` |
| Manifest paths | `skills` adds to the default; `commands` and `agents` replace it; `mcpServers` and `hooks` are merged with the default file and may be a path, an object, or an array |
| Root skill | A plugin-root `SKILL.md` is a skill only without a `skills/` directory and a `skills` key |
| Entry fields | Without `plugin.json`, the entry is the manifest. Otherwise its component paths are appended, and its hooks replace the manifest's for the same event |
| Metadata | `description`, `displayName`, `keywords`: entry first, then `plugin.json`. `version`: `plugin.json` first, then entry. Components inherit the plugin version |
| Names | Skill: frontmatter `name`, else directory. Agent and command: frontmatter `name`, else file name |
| Plugin body | The plugin's `README.md`, or an empty string |
| File ownership | A file belongs to the skill whose directory contains it, otherwise to the plugin. Each artifact's main file is not repeated in `files` |
| Scripts | Files in `scripts/` or `bin/`, or with the executable bit |
| Plugin access | Union of its components' access; `agentTools` stays `null` |
| Redaction | Applies to every `.json` file. If the JSON is invalid, omit its text and add a warning |
| Document name | First Markdown heading, else the path |
| Source | Bare names resolve under `metadata.pluginRoot`. A missing directory or a path outside the repository gives a plugin with a warning. An object source gives `external: true` with entry data only |

- [ ] **Step 1: Create the fixture**, a fictional marketplace `acme-tools`:
  - `dev-tools` 1.2.0: skill `code-review` (described as "Reviews a diff for bugs before a pull request", `allowed-tools: Read Bash(git diff:*)`, and `references/checklist.md` containing the word `idempotency`); agent `test-writer` without `tools`; command `changelog`; a `PostToolUse` hook running `scripts/format.sh`; `.mcp.json` server `issues` with env `ISSUES_KEY=fixture-secret-value`; README with `## Examples`
  - `broken-tools`: a `SKILL.md` with invalid frontmatter and a body containing `<script>window.hacked = true</script>`
  - `remote-tools`: an external `github` source
  - `docs/onboarding.md` outside the plugins
- [ ] **Step 2: Write failing tests**

```js
const { catalog } = buildCatalog({ root: fixture, repo: 'acme/tools', commit: 'abc', now: new Date(0) })
const get = (id) => catalog.artifacts.find((a) => a.id === id)

test('indexes every artifact type', () => {
  assert.deepEqual([...new Set(catalog.artifacts.map((a) => a.type))].sort(),
    ['agent', 'command', 'document', 'hook', 'mcp', 'plugin', 'skill'])
})
test('gives a supporting file to its skill, not to the plugin', () => {
  assert.ok(get('skill:dev-tools/code-review').files.some((f) => f.text.includes('idempotency')))
  assert.ok(!get('plugin:dev-tools').files.some((f) => f.text.includes('idempotency')))
})
test('never contains secret values', () => assert.ok(!JSON.stringify(catalog).includes('fixture-secret-value')))
test('keeps a broken skill with a warning', () => assert.equal(get('skill:broken-tools/broken').warnings.length, 1))
test('marks external plugins', () => assert.equal(get('plugin:remote-tools').external, true))
test('lists access', () => {
  const { access } = get('plugin:dev-tools')
  assert.deepEqual(access.mcpServers[0].env, ['ISSUES_KEY'])
  assert.deepEqual(access.allowedTools, ['Read', 'Bash(git diff:*)'])
  assert.equal(access.hooks[0].event, 'PostToolUse')
})
test('IDs are unique', () => assert.equal(new Set(catalog.artifacts.map((a) => a.id)).size, catalog.artifacts.length))
```

Add one test, on a temporary marketplace, for each of these: a custom `commands` path replaces the default; a custom `skills` path adds to it; a bare source resolves under `pluginRoot`; a missing plugin directory gives a warning; invalid `.mcp.json` text is absent from the catalog and gives a warning; invalid `marketplace.json` throws.

- [ ] **Step 3: Run** `npm test`. Expected: the new tests FAIL.
- [ ] **Step 4: Implement the three modules.** The CLI writes the file only after a successful build and prints the artifact count, warnings, and `Skipped large files: <n>`.
- [ ] **Step 5: Run** `npm test`. Expected: PASS.
- [ ] **Step 6: Commit** `Build catalog from marketplace contents`.

### Task 4: Marketplace file and workflows

**Files:**
- Create: `.claude-plugin/marketplace.json`, `README.md`, `.github/workflows/validate.yml`, `.github/workflows/catalog.yml`

**Interfaces:**
- Consumes: the Task 3 CLI.
- Produces: `catalog.json` at the root of the `catalog-data` branch.

- [ ] **Step 1: Create the marketplace file**

```json
{
  "name": "dev-digest-ai",
  "description": "Dev Digest plugins for Claude Code",
  "owner": { "name": "Dev Digest" },
  "plugins": []
}
```

- [ ] **Step 2: Write `README.md`**: what the marketplace is, the two install commands, access requirements (collaborator, `gh auth login`, `gh auth setup-git`), that auto-update is off by default, the catalog link, and links to `docs/releasing.md` and the token section below. Token section for the owner: create a fine-grained token with only this repository and Contents: Read-only, 90 days; share it through the password manager; replace it when someone leaves, on expiry, or after a suspected leak.
- [ ] **Step 3: Write `validate.yml`** for pull requests and pushes to `main`, `permissions: contents: read`, full history. Steps:
  1. `npm ci && npm test` in `tools/catalog`, then `node --test scripts/plugin-release.test.mjs`.
  2. Install `@anthropic-ai/claude-code`, run `claude plugin validate .`, then `claude plugin validate --strict <dir>` for each `plugins/*/`. The first command is not strict because an empty marketplace gives a warning.
  3. Build the catalog to a temporary file, so indexing errors appear before merge.
  4. Fail on Cyrillic text:

```bash
if LC_ALL=C.UTF-8 git grep -nP '\p{Cyrillic}'; then echo "All materials must be in English"; exit 1; fi
```

- [ ] **Step 4: Write `catalog.yml`** for pushes to `main` and `workflow_dispatch`, `permissions: contents: write`, `concurrency: { group: catalog, cancel-in-progress: true }`. After building to `$RUNNER_TEMP/catalog/catalog.json`, publish a single commit:

```bash
cd "$RUNNER_TEMP/catalog"
git init -q -b catalog-data
git add catalog.json
git -c user.name=github-actions -c user.email=41898282+github-actions[bot]@users.noreply.github.com commit -qm "Catalog for $GITHUB_SHA"
git push --force "https://x-access-token:${GH_TOKEN}@github.com/${GITHUB_REPOSITORY}.git" catalog-data
```

- [ ] **Step 5: Verify locally**

Run: `claude plugin validate . && node tools/catalog/src/cli.mjs --root . --repo DanZhul/dev-digest-ai-marketplace --commit test --out /tmp/catalog.json && docker run --rm -v "$PWD:/repo" -w /repo rhysd/actionlint:latest`
Expected: validation passes with one "no plugins" warning, the catalog contains only documents, and actionlint prints nothing. If Docker is unavailable, install `actionlint` with Homebrew.

- [ ] **Step 6: Commit** `Add marketplace file and workflows`.

### Task 5: App project, catalog loading, and token

**Files (S):**
- Create: project files, `src/{config,catalog,github,token}.ts`, `fixtures/catalog.json`, `tests/{catalog,github,token}.test.ts`

**Interfaces:**
- Produces:
  - `Artifact`, `Access`, `Catalog`, `ArtifactType` types matching spec 5.3 and Task 3
  - `parseCatalog(raw: unknown): Catalog`; throws `LoadError('unsupported')`
  - `class LoadError extends Error { kind: 'invalid-token' | 'no-access' | 'not-built' | 'rate-limit' | 'offline' | 'unsupported'; retryAt?: Date }`
  - `loadCatalog(token: string, fetchFn?: typeof fetch): Promise<Catalog>`
  - `readToken(): string | null`, `saveToken(token: string, remember: boolean): void`, `clearToken(): void`
  - `REPO = 'DanZhul/dev-digest-ai-marketplace'`, `DATA_BRANCH = 'catalog-data'`

- [ ] **Step 1: Create the project** with `git init -b main` and the Vite `preact-ts` template, remove its demo content, and set `base: '/dev-digest-ai-catalog/'`. Add Vitest with jsdom. Build `fixtures/catalog.json` from M's fictional fixture with `--repo acme/tools`.
- [ ] **Step 2: Write failing tests**

| Response | Expected |
|---|---|
| 200 with the fixture | returns the catalog |
| 200 with `schemaVersion: 2`, or a body that is not a catalog | `unsupported` |
| 401 | `invalid-token` |
| 404, then repository request 200 | `not-built` |
| 404, then repository request 404 | `no-access` |
| 403 or 429 with `x-ratelimit-remaining: 0`, `x-ratelimit-reset: 1700000000` | `rate-limit`, `retryAt` = that time |
| 403 without those headers | `no-access` |
| `fetch` rejects | `offline` |
| token `"abc\n"` | the header is `Bearer abc` |
| token with a non-Latin character | `invalid-token`, and `fetch` is not called |

```ts
test('requests raw content without storing it', async () => {
  await loadCatalog('abc', fetchFn)
  const [url, init] = fetchFn.mock.calls[0]
  expect(url).toBe('https://api.github.com/repos/DanZhul/dev-digest-ai-marketplace/contents/catalog.json?ref=catalog-data')
  expect(init.cache).toBe('no-store')
  expect(new Headers(init.headers).get('accept')).toBe('application/vnd.github.raw+json')
})
test('switching storage leaves no old copy', () => {
  saveToken('a', true); saveToken('b', false)
  expect([localStorage.length, readToken()]).toEqual([0, 'b'])
  clearToken()
  expect(readToken()).toBeNull()
})
```

- [ ] **Step 3: Run** `npx vitest run`. Expected: FAIL.
- [ ] **Step 4: Implement the modules.** Accept only tokens matching `^[A-Za-z0-9_]+$` after trimming.
- [ ] **Step 5: Run** `npx vitest run`. Expected: PASS.
- [ ] **Step 6: Commit** `Load catalog with team token`.

### Task 6: Search

**Files (S):**
- Create: `src/search.ts`, `tests/search.test.ts`

**Interfaces:**
- Consumes: `Artifact`, `ArtifactType`.
- Produces:
  - `createSearch(artifacts: Artifact[]): (query: string, type: ArtifactType | null) => Result[]`
  - `Result = { artifact: Artifact, excerpt: { before: string, match: string, after: string } | null }`
  - `hasCyrillic(query: string): boolean`

**Algorithm**
1. Lowercase the query and split it into words. Remove filler words: `i me my we you a an the to for of in on with and or is that need want looking find show give please some something`.
2. Remove type words (`plugin skill agent command hook mcp document doc`, singular or plural) and remember them as type hints. If only type words are left, return all artifacts, hinted types first, then alphabetically. If nothing is left, treat the query as empty.
3. Query MiniSearch with `combineWith: 'OR'`, `prefix: true`, and one typo for words of 5 letters or more. `processTerm` lowercases and applies `stemmer`. Boost: name 10, keywords 6, description 4, body 2, files 1.
4. Sort by the number of distinct `queryTerms`, then hinted type, then score.
5. Take the excerpt from the first of description, body, and files that contains a matched term: up to 80 characters on each side, cut at word boundaries.

An empty query returns plugins alphabetically, or every artifact of the selected type.

- [ ] **Step 1: Write failing tests**

```ts
const search = createSearch(fixture.artifacts)
const ids = (q: string, type = null) => search(q, type).map((r) => r.artifact.id)

test('finds the skill first', () => expect(ids('I need a skill for code review')[0]).toBe('skill:dev-tools/code-review'))
test('finds a word from a supporting file', () => {
  const [first] = search('idempotency', null)
  expect(first.artifact.id).toBe('skill:dev-tools/code-review')
  expect(first.excerpt?.match.toLowerCase()).toBe('idempotency')
})
test('handles word forms and one typo', () => {
  expect(ids('reviewing')).toContain('skill:dev-tools/code-review')
  expect(ids('reviwe')).toContain('skill:dev-tools/code-review')
})
test('type words alone still show results', () => expect(ids('I need a skill')[0]).toMatch(/^skill:/))
test('filler words alone behave like an empty query', () => expect(ids('I need')).toEqual(ids('')))
test('empty query lists plugins', () => expect(ids('').every((id) => id.startsWith('plugin:'))).toBe(true))
test('filter limits the type', () => expect(ids('review', 'agent').every((id) => id.startsWith('agent:'))).toBe(true))
test('detects Cyrillic', () => expect(hasCyrillic('\u0441\u043a\u0456\u043b')).toBe(true))
test('more matched words rank higher')   // two synthetic artifacts: "alpha beta" in body beats "alpha" in name
test('answers within 100 ms on 500 artifacts')   // 500 synthetic artifacts, 10 KB each; median of 20 queries
```

- [ ] **Step 2: Run** `npx vitest run tests/search.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement `src/search.ts`.**
- [ ] **Step 4: Run** the same command. Expected: PASS.
- [ ] **Step 5: Commit** `Add catalog search`.

### Task 7: Connect and search screens

**Files (S):**
- Create: `src/links.ts`, `src/ui/{App,Connect,Search,Card}.tsx`, `src/style.css`, `tests/links.test.ts`, `playwright.config.ts`, `e2e/app.spec.ts`
- Modify: `index.html`, `src/main.tsx`

**Interfaces:**
- Consumes: Tasks 5 and 6.
- Produces:
  - `Route = { page: 'search', query: string, type: ArtifactType | null } | { page: 'artifact', id: string }`
  - `parseRoute(hash: string): Route`, `formatRoute(route: Route): string` for `#/search?q=...&type=...` and `#/artifact/<encoded id>`; an unknown address gives an empty search
  - `installCommands(catalog: Catalog, artifact: Artifact): { add: string, install: string } | null`; `null` for documents outside plugins and for names not matching `^[A-Za-z0-9._-]+$`
  - `githubUrl(catalog: Catalog, path: string): string` using the indexed commit
  - `suggestUrl(query: string): string`

- [ ] **Step 1: Write failing unit tests**

```ts
test('routes survive a round trip', () => {
  for (const route of [{ page: 'search', query: 'c++ & #1', type: 'skill' }, { page: 'artifact', id: 'document:docs/a b.md' }] as Route[])
    expect(parseRoute(formatRoute(route))).toEqual(route)
})
test('a skill installs its plugin', () => expect(installCommands(fixture, skill)).toEqual({
  add: 'claude plugin marketplace add acme/tools', install: 'claude plugin install dev-tools@acme-tools' }))
test('an unsafe name gives no command', () => expect(installCommands(fixture, { ...skill, plugin: 'a; rm -rf ~' })).toBeNull())
test('suggestion carries the query', () => expect(new URL(suggestUrl('pdf & csv')).searchParams.get('title')).toBe('Suggestion: pdf & csv'))
```

- [ ] **Step 2: Implement `src/links.ts`** and run `npx vitest run`. Expected: PASS.
- [ ] **Step 3: Write failing Playwright tests** against `vite preview`, with `api.github.com` routed to the fixture:
  - A shared search link opened without a token shows the connect form, then the same results after connecting.
  - The token survives a reload when remembered. After "Disconnect", the form returns and both storages are empty.
  - Each error in the table below shows its text.
  - Typing updates results and the address. Reload and the Back button restore them.
  - A Cyrillic query shows "Search in English".
  - No results shows the suggestion link.
  - "Copy install command" puts the install command in the clipboard and says that the whole plugin is installed.
  - Connecting, searching, filtering, and copying work with the keyboard only.
  - At 360 px width, the page does not scroll horizontally.
- [ ] **Step 4: Build the screens** as in spec 6.1, 6.2, 6.4, and 6.6. The marketplace command is shown separately with "Run once". The footer shows the index date and short commit. Exact messages:

| Error | Text |
|---|---|
| `invalid-token` | This token no longer works. Get a new one from the owner. |
| `no-access` | This token cannot access DanZhul/dev-digest-ai-marketplace. Check that you copied the team token. |
| `not-built` | The catalog has not been built yet. |
| `rate-limit` | Too many requests. Try again at {time}. |
| `offline` | No connection. (with a "Try again" button) |
| `unsupported` | Reload the page or contact the marketplace owner. |

- [ ] **Step 5: Run** `npx vitest run && npm run build && npx playwright test`. Expected: PASS in Chromium, Firefox, and WebKit. Clipboard content is checked in Chromium only.
- [ ] **Step 6: Commit** `Add connect and search screens`.

### Task 8: Artifact page

**Files (S):**
- Create: `src/markdown.ts`, `src/ui/{Artifact,Access}.tsx`, `tests/markdown.test.ts`, `e2e/artifact.spec.ts`
- Modify: `src/ui/App.tsx`, `vite.config.ts`

**Interfaces:**
- Consumes: `githubUrl`, `installCommands`, `Artifact`, `Access`.
- Produces: `renderMarkdown(text: string, resolve: (path: string) => string): string`; `extractExamples(text: string): string | null` returning the text under `## Examples` up to the next level 1 or 2 heading

- [ ] **Step 1: Write failing tests**

```ts
const html = (text: string) => renderMarkdown(text, (path) => `https://github.com/x/${path}`)
test('removes scripts and handlers', () =>
  expect(html('<script>x()</script><a onclick="x()" href="javascript:x()">a</a>')).not.toMatch(/script|onclick/i))
test('replaces images with their description', () => expect(html('![Diagram](https://evil.example/a.png)')).toBe('<p>Diagram</p>\n'))
test('relative links go to GitHub', () => expect(html('[a](docs/a.md)')).toContain('href="https://github.com/x/docs/a.md"'))
test('section links do not change the address', () => expect(html('[a](#usage)')).not.toContain('href'))
test('extracts examples', () => expect(extractExamples('# A\n## Examples\n- one\n## Next\ntwo')?.trim()).toBe('- one'))
```

- [ ] **Step 2: Implement `src/markdown.ts`** with `marked` and DOMPurify. External links get `target="_blank" rel="noopener noreferrer"`. Resolve relative links against the artifact file's directory. Run `npx vitest run`. Expected: PASS.
- [ ] **Step 3: Write failing Playwright tests:** opening the broken skill leaves `window.hacked` undefined and shows its warning; a plugin links to its components and back; the access block shows the hook command, `ISSUES_KEY` without a value, "Runs without asking", and "Can use all available tools"; an external plugin shows "Unknown. Check the source."; an unknown ID shows "Artifact not found" with a link to search; with the built page, a `fetch` to `https://example.com` is blocked.
- [ ] **Step 4: Build the page** as in spec 6.3 and 6.5. The access note reads: "This list is generated automatically. It is not a security review." Agent tools on a plugin page are shown per agent.
- [ ] **Step 5: Add the Content Security Policy** as a `<meta>` tag inserted only in the production build:

```
default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src https://api.github.com; base-uri 'none'; form-action 'none'
```

- [ ] **Step 6: Run** `npx vitest run && npm run build && npx playwright test`. Expected: PASS.
- [ ] **Step 7: Commit** `Add artifact page`.

### Task 9: Publish the site

**Files (S):**
- Create: `README.md`, `.github/workflows/ci.yml`, `.github/workflows/deploy.yml`

- [ ] **Step 1: Write `ci.yml`** for pull requests and as a reusable workflow (`workflow_call` with a `ref` input): `npm ci`, `npx tsc --noEmit`, Vitest, build, Playwright, and the Cyrillic check from Task 4.
- [ ] **Step 2: Write `deploy.yml`** for pushes to `main` and `workflow_dispatch` with an optional input `ref` ("Commit to deploy, for rollback"). It runs `ci.yml` for that ref, then builds and deploys the same ref with the official Pages actions. Pass `ref` through an environment variable, never directly inside a shell command. Use `permissions: { contents: read, pages: write, id-token: write }` on the deploy job only.
- [ ] **Step 3: Write `README.md`**: purpose, that the repository must never contain real catalog data, local development with the fixture, and rollback:

```bash
gh workflow run deploy.yml -R DanZhul/dev-digest-ai-catalog -f ref=<good-commit>
```

State that the next push to `main` replaces a rollback, so the bad commit must also be reverted.

- [ ] **Step 4: Check for leaks.** Run `npm run build && grep -rE "dev-tools|code-review|acme" dist`. Expected: no matches, which proves that fixture data is not bundled.
- [ ] **Step 5: Commit** `Add CI and deployment`.
- [ ] **Step 6: Ask the owner for a yes**, then create the public repository, set Pages to build from GitHub Actions, and push:

```bash
gh repo create DanZhul/dev-digest-ai-catalog --public --source . --remote origin
gh api -X POST repos/DanZhul/dev-digest-ai-catalog/pages -f build_type=workflow
git push -u origin main
```

- [ ] **Step 7: Verify.** `gh run watch` succeeds, and the site shows the connect form.

### Task 10: Go live and accept

- [ ] **Step 1: Ask the owner for a yes**, then merge `catalog-indexer` into `main` in M and push. Check that `catalog-data` has exactly one commit containing only `catalog.json`.
- [ ] **Step 2: The owner creates the team token** by following the README. The token must never be pasted into the chat with the agent.
- [ ] **Step 3: The owner connects** on the live site and confirms that the documents appear.
- [ ] **Step 4: Add the first real plugin** when the owner supplies it, release it with `scripts/plugin-release.mjs`, and confirm that it appears in the catalog within 5 minutes.
- [ ] **Step 5: Go through acceptance criteria 1–10** in spec section 10 and record the result of each. Criteria 4, 5, and 7 need a colleague. Report any that could not be checked.
- [ ] **Step 6: Test site rollback** with the previous commit, then deploy `main` again.
