import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { after, describe, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { buildCatalog } from '../src/build.mjs'

const fixture = fileURLToPath(new URL('./fixture', import.meta.url))
const cli = fileURLToPath(new URL('../src/cli.mjs', import.meta.url))
const temporary = []
after(() => temporary.forEach((dir) => rmSync(dir, { recursive: true, force: true })))

/** Builds a temporary marketplace. Objects are written as JSON. */
const marketplace = (files, plugins = [{ name: 'p', source: './plugins/p' }], extra = {}) => {
  const root = mkdtempSync(path.join(tmpdir(), 'catalog-build-'))
  temporary.push(root)
  const all = { '.claude-plugin/marketplace.json': { name: 'm', owner: { name: 'o' }, plugins, ...extra }, ...files }
  for (const [file, content] of Object.entries(all)) {
    mkdirSync(path.dirname(path.join(root, file)), { recursive: true })
    writeFileSync(path.join(root, file), typeof content === 'string' ? content : JSON.stringify(content))
  }
  return root
}
const build = (root) => {
  const { catalog, skippedLarge } = buildCatalog({ root, repo: 'acme/tools', commit: 'abc', now: new Date(0) })
  return { catalog, skippedLarge, get: (id) => catalog.artifacts.find((a) => a.id === id), ids: catalog.artifacts.map((a) => a.id) }
}

describe('fixture', () => {
  const { catalog, get } = build(fixture)

  test('describes the marketplace', () => {
    assert.deepEqual({ ...catalog, artifacts: null }, {
      schemaVersion: 1, generatedAt: '1970-01-01T00:00:00.000Z', commit: 'abc', artifacts: null,
      marketplace: { name: 'acme-tools', repo: 'acme/tools', description: 'Fictional marketplace for tests' },
    })
  })
  test('indexes every artifact type', () => {
    assert.deepEqual([...new Set(catalog.artifacts.map((a) => a.type))].sort(),
      ['agent', 'command', 'document', 'hook', 'mcp', 'plugin', 'skill'])
  })
  test('fills every field of a skill', () => {
    const { body, files, ...rest } = get('skill:dev-tools/code-review')
    assert.match(body, /^\s*# Code review/)
    assert.deepEqual(files.map((f) => f.path), ['plugins/dev-tools/skills/code-review/references/checklist.md'])
    assert.deepEqual(rest, {
      id: 'skill:dev-tools/code-review', type: 'skill', name: 'code-review', displayName: null,
      description: 'Reviews a diff for bugs before a pull request', keywords: [], plugin: 'dev-tools', version: '1.2.0',
      path: 'plugins/dev-tools/skills/code-review/SKILL.md',
      access: { hooks: [], scripts: [], mcpServers: [], allowedTools: ['Read', 'Bash(git diff:*)'], agentTools: null },
      external: false, warnings: [],
    })
  })
  test('gives a supporting file to its skill, not to the plugin', () => {
    assert.ok(get('skill:dev-tools/code-review').files.some((f) => f.text.includes('idempotency')))
    assert.ok(!get('plugin:dev-tools').files.some((f) => f.text.includes('idempotency')))
  })
  test('never contains secret values', () => assert.ok(!JSON.stringify(catalog).includes('fixture-secret-value')))
  test('keeps a broken skill with a warning', () => {
    assert.equal(get('skill:broken-tools/broken').warnings.length, 1)
    assert.match(get('skill:broken-tools/broken').body, /stays searchable/)
  })
  test('marks external plugins', () => {
    assert.equal(get('plugin:remote-tools').external, true)
    assert.match(get('plugin:remote-tools').description, /spreadsheets/)
  })
  test('lists access', () => {
    const { access } = get('plugin:dev-tools')
    assert.deepEqual(access, {
      hooks: [{ event: 'PostToolUse', matcher: 'Write|Edit', type: 'command', command: '${CLAUDE_PLUGIN_ROOT}/scripts/format.sh' }],
      scripts: ['plugins/dev-tools/scripts/format.sh'],
      mcpServers: [{ name: 'issues', transport: 'stdio', target: 'npx -y acme-issues-server', env: ['ISSUES_KEY'], headers: [] }],
      allowedTools: ['Read', 'Bash(git diff:*)'],
      agentTools: null,
    })
    assert.equal(get('hook:dev-tools/PostToolUse-0').access.hooks.length, 1)
    assert.equal(get('mcp:dev-tools/issues').access.mcpServers.length, 1)
  })
  test('names documents after their first heading', () => {
    assert.equal(get('document:docs/onboarding.md').name, 'Onboarding')
    assert.equal(get('document:docs/onboarding.md').plugin, null)
  })
  test('IDs are unique', () => assert.equal(new Set(catalog.artifacts.map((a) => a.id)).size, catalog.artifacts.length))
})

const manifest = (extra) => ({ name: 'p', version: '1.0.0', ...extra })
const MANIFEST = 'plugins/p/.claude-plugin/plugin.json'

test('custom commands replace the default location', () => {
  const { ids } = build(marketplace({
    [MANIFEST]: manifest({ commands: './extra' }), 'plugins/p/commands/a.md': 'a', 'plugins/p/extra/deep/b.md': 'b' }))
  assert.ok(ids.includes('command:p/b') && !ids.includes('command:p/a'))
})
test('custom skills add to the default location, as a parent or as the skill itself', () => {
  const { ids } = build(marketplace({
    [MANIFEST]: manifest({ skills: ['./more', './single'] }), 'plugins/p/skills/a/SKILL.md': 'a',
    'plugins/p/more/b/SKILL.md': 'b', 'plugins/p/single/SKILL.md': 'c' }))
  assert.deepEqual(ids.filter((id) => id.startsWith('skill:')).sort(), ['skill:p/a', 'skill:p/b', 'skill:p/single'])
})
test('a root SKILL.md is a skill only without other skills', () => {
  assert.ok(build(marketplace({ 'plugins/p/SKILL.md': '---\nname: root\n---\n' })).ids.includes('skill:p/root'))
  const { ids } = build(marketplace({ 'plugins/p/SKILL.md': '---\nname: root\n---\n', 'plugins/p/skills/a/SKILL.md': 'a' }))
  assert.deepEqual(ids.filter((id) => id.startsWith('skill:')), ['skill:p/a'])
})
test('without plugin.json the entry is the manifest', () => {
  const { get, ids } = build(marketplace({ 'plugins/p/x/a.md': 'a', 'plugins/p/agents/b.md': 'b' },
    [{ name: 'p', source: './plugins/p', version: '2.0.0', agents: ['./x/a.md'] }]))
  assert.deepEqual(ids, ['plugin:p', 'agent:p/a'])
  assert.equal(get('agent:p/a').version, '2.0.0')
})
test('entry paths are appended and entry hooks replace the same event', () => {
  const hook = (command) => [{ hooks: [{ type: 'command', command }] }]
  const { get, ids } = build(marketplace({
    [MANIFEST]: manifest({ hooks: { Stop: hook('from-manifest') } }), 'plugins/p/commands/a.md': 'a', 'plugins/p/x/b.md': 'b',
    'plugins/p/hooks/hooks.json': { hooks: { Stop: hook('from-file'), SessionStart: hook('start') } },
  }, [{ name: 'p', source: './plugins/p', commands: './x/b.md', hooks: { Stop: hook('from-entry') } }]))
  assert.ok(ids.includes('command:p/a') && ids.includes('command:p/b'))
  assert.deepEqual(get('plugin:p').access.hooks.map((h) => h.command).sort(), ['from-entry', 'start'])
})
test('default and manifest hooks are merged and numbered per event', () => {
  const hook = (command) => [{ matcher: 'X', hooks: [{ type: 'command', command }] }]
  const { ids } = build(marketplace({
    [MANIFEST]: manifest({ hooks: ['./hooks/hooks.json', { Stop: hook('two') }] }),
    'plugins/p/hooks/hooks.json': { hooks: { Stop: hook('one') } } }))
  assert.deepEqual(ids.filter((id) => id.startsWith('hook:')), ['hook:p/Stop-0', 'hook:p/Stop-1'])
})
test('MCP servers come from the default file and the manifest', () => {
  const { get } = build(marketplace({
    [MANIFEST]: manifest({ mcpServers: { web: { type: 'http', url: 'https://mcp.example', headers: { Authorization: 'Bearer hush' } } } }),
    'plugins/p/.mcp.json': { local: { command: 'run' } } }))
  assert.deepEqual(get('plugin:p').access.mcpServers, [
    { name: 'local', transport: 'stdio', target: 'run', env: [], headers: [] },
    { name: 'web', transport: 'http', target: 'https://mcp.example', env: [], headers: ['Authorization'] }])
  assert.ok(!JSON.stringify(get('mcp:p/web')).includes('hush'))
})
test('secrets in marketplace.json are hidden', () => {
  const { catalog } = build(marketplace({ 'plugins/p/README.md': 'x' },
    [{ name: 'p', source: './plugins/p', mcpServers: { a: { command: 'run', env: { KEY: 'hush' } } } }]))
  assert.ok(!JSON.stringify(catalog).includes('hush'))
})
test('agent tools distinguish a limit from all tools', () => {
  const { get } = build(marketplace({ 'plugins/p/agents/a.md': '---\ntools: Read, Grep\n---\n', 'plugins/p/agents/b.md': 'b' }))
  assert.deepEqual(get('agent:p/a').access.agentTools, ['Read', 'Grep'])
  assert.equal(get('agent:p/b').access.agentTools, null)
})
test('hooks declared by a skill are listed as access', () => {
  const { get } = build(marketplace({
    'plugins/p/skills/a/SKILL.md': '---\nhooks:\n  Stop:\n    - hooks:\n        - type: command\n          command: check\n---\n' }))
  assert.equal(get('skill:p/a').access.hooks[0].command, 'check')
  assert.equal(get('plugin:p').access.hooks[0].command, 'check')
})
test('a bare source resolves under pluginRoot', () => {
  const { get } = build(marketplace({ 'plugins/p/README.md': 'Hello' }, [{ name: 'p', source: 'p' }], { metadata: { pluginRoot: './plugins' } }))
  assert.equal(get('plugin:p').body, 'Hello')
})
test('a missing or outside plugin directory gives a warning', () => {
  const { get } = build(marketplace({}, [{ name: 'p', source: './plugins/p' }, { name: 'q', source: './../q' }]))
  assert.equal(get('plugin:p').warnings.length, 1)
  assert.equal(get('plugin:q').warnings.length, 1)
})
test('a missing or outside component path gives a warning', () => {
  const { get } = build(marketplace({ [MANIFEST]: manifest({ skills: './none', agents: '../../README.md' }), 'README.md': 'x' }))
  assert.equal(get('plugin:p').warnings.length, 2)
})
test('invalid JSON is left out of the index with a warning', () => {
  const { catalog, get } = build(marketplace({ 'plugins/p/.mcp.json': '{"env":{"KEY":"hush"},' , 'plugins/p/README.md': 'x' }))
  assert.ok(!JSON.stringify(catalog).includes('hush'))
  assert.equal(get('plugin:p').warnings.length, 1)
})
test('secrets are hidden in a configuration file without the .json extension', () => {
  const { catalog, get } = build(marketplace({
    [MANIFEST]: manifest({ mcpServers: './servers.conf' }),
    'plugins/p/servers.conf': { mcpServers: { a: { command: 'run', env: { KEY: 'hush' } } } },
    'plugins/p/servers.conf.example': { mcpServers: { a: { command: 'run', env: { KEY: 'hush' } } } } }))
  assert.ok(!JSON.stringify(catalog).includes('hush'))
  assert.deepEqual(get('mcp:p/a').access.mcpServers[0].env, ['KEY'])
})
test('an invalid configuration file without the .json extension is left out of the index', () => {
  const { catalog, get } = build(marketplace({
    [MANIFEST]: manifest({ mcpServers: './servers.conf' }),
    'plugins/p/servers.conf': '{ // comment\n"a": { "command": "run", "env": { "KEY": "hush" } } }' }))
  assert.ok(!JSON.stringify(catalog).includes('hush'))
  assert.equal(get('plugin:p').warnings.length, 1)
})
test('a linked configuration file is withheld under its own path too', () => {
  const root = marketplace({
    [MANIFEST]: manifest({ mcpServers: './servers.conf' }), 'shared/servers.conf': '{ "env": { "KEY": "hush" }, }' })
  symlinkSync('../../shared/servers.conf', path.join(root, 'plugins/p/servers.conf'))
  assert.ok(!JSON.stringify(build(root).catalog).includes('hush'))
})
test('paths of linked files are their real paths, because GitHub does not follow links', () => {
  const root = marketplace({ 'plugins/p/skills/own/SKILL.md': 'a', 'shared/review/SKILL.md': 'b', 'shared/review/notes.md': 'c' })
  symlinkSync('../../../shared/review', path.join(root, 'plugins/p/skills/review'))
  const { get } = build(root)
  assert.equal(get('skill:p/review').path, 'shared/review/SKILL.md')
  assert.deepEqual(get('skill:p/review').files.map((file) => file.path), ['shared/review/notes.md'])
  assert.equal(get('skill:p/own').path, 'plugins/p/skills/own/SKILL.md')
})
test('invalid plugin.json does not stop the build', () => {
  const { get } = build(marketplace({ [MANIFEST]: '{', 'plugins/p/skills/a/SKILL.md': 'a' }))
  assert.equal(get('plugin:p').warnings.length, 1)
  assert.ok(get('skill:p/a'))
})
test('components with unexpected value types do not stop the build', () => {
  const { get } = build(marketplace({
    [MANIFEST]: manifest({ description: 5, keywords: 'x', hooks: { Stop: 'x' }, mcpServers: { a: null }, commands: 7 }),
    'plugins/p/skills/a/SKILL.md': '---\nname: 12\ndescription: [a]\nhooks: x\n---\n' }))
  assert.equal(get('plugin:p').description, '')
  assert.deepEqual(get('plugin:p').keywords, [])
  assert.equal(get('skill:p/12').description, '')
})
test('two skills with one name keep separate IDs', () => {
  const { ids } = build(marketplace({
    'plugins/p/skills/a/SKILL.md': '---\nname: same\n---\n', 'plugins/p/skills/b/SKILL.md': '---\nname: same\n---\n' }))
  assert.equal(new Set(ids).size, 3)
})
test('counts large files once and keeps their artifact', () => {
  const { get, skippedLarge } = build(marketplace({ 'plugins/p/skills/a/SKILL.md': 'a'.repeat(204801) }))
  assert.equal(skippedLarge, 1)
  assert.equal(get('skill:p/a').warnings.length, 1)
})
test('a document that is not Markdown is shown as code', () => {
  const { get } = build(marketplace({ 'plugins/p/README.md': 'x', 'run.sh': '# comment\n```\n' }))
  assert.equal(get('document:run.sh').name, 'run.sh')
  assert.equal(get('document:run.sh').body, '````sh\n# comment\n```\n````')
})
test('a heading inside a code block does not name a document', () => {
  const { get } = build(marketplace({ 'plugins/p/README.md': 'x', 'a.md': '```sh\n# not this\n```\n\n## This one\n' }))
  assert.equal(get('document:a.md').name, 'This one')
})
test('an invalid marketplace.json stops the build and leaves the old index', () => {
  for (const content of ['{', '[]', { name: 'm' }, { name: 'm', plugins: [{}] },
    { name: 'm', plugins: [{ name: 'p', source: './p' }, { name: 'p', source: './q' }] }]) {
    const root = marketplace({ '.claude-plugin/marketplace.json': content })
    assert.throws(() => build(root), /marketplace\.json/)
    const out = path.join(root, 'out/catalog.json')
    const { status } = spawnSync(process.execPath, [cli, '--root', root, '--repo', 'a/b', '--commit', 'c', '--out', out])
    assert.equal(status, 1)
    assert.ok(!existsSync(out))
  }
})
test('the command writes the catalog and prints a summary', () => {
  const out = path.join(marketplace({}), 'out/catalog.json')
  const { status, stdout } = spawnSync(process.execPath,
    [cli, '--root', fixture, '--repo', 'acme/tools', '--commit', 'abc', '--out', out], { encoding: 'utf8' })
  assert.equal(status, 0)
  assert.equal(JSON.parse(readFileSync(out, 'utf8')).commit, 'abc')
  assert.match(stdout, /Skipped large files: 0/)
  assert.match(stdout, /skill:broken-tools\/broken: Invalid frontmatter/)
})
