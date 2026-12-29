import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, test } from 'node:test'
import { fileURLToPath } from 'node:url'

const script = fileURLToPath(new URL('./plugin-release.mjs', import.meta.url))
let root, repo, env
const git = (...args) => execFileSync('git', args, { cwd: repo, env, encoding: 'utf8', stdio: 'pipe' }).trim()
const cli = (...args) => {
  const result = spawnSync(process.execPath, [script, ...args], { cwd: repo, env, encoding: 'utf8' })
  return { code: result.status, out: result.stdout + result.stderr }
}
const write = (file, text) => {
  mkdirSync(path.dirname(path.join(repo, file)), { recursive: true })
  writeFileSync(path.join(repo, file), text)
}
const commit = (message) => { git('add', '-A'); git('commit', '-qm', message) }
const version = () => JSON.parse(readFileSync(path.join(repo, 'plugins/demo/.claude-plugin/plugin.json'), 'utf8')).version
const stubClaude = (exitCode) => {
  writeFileSync(path.join(root, 'bin/claude'), `#!/bin/sh\nexit ${exitCode}\n`)
  chmodSync(path.join(root, 'bin/claude'), 0o755)
}

beforeEach(() => {
  root = mkdtempSync(path.join(tmpdir(), 'plugin-release-'))
  repo = path.join(root, 'repo')
  mkdirSync(repo)
  mkdirSync(path.join(root, 'bin'))
  env = {
    ...process.env, PATH: `${path.join(root, 'bin')}:${process.env.PATH}`,
    GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_SYSTEM: '/dev/null',
    GIT_AUTHOR_NAME: 'T', GIT_AUTHOR_EMAIL: 't@example.com', GIT_COMMITTER_NAME: 'T', GIT_COMMITTER_EMAIL: 't@example.com',
  }
  stubClaude(0)
  git('init', '-qb', 'main')
  execFileSync('git', ['init', '-q', '--bare', '-b', 'main', path.join(root, 'origin.git')], { env })
  git('remote', 'add', 'origin', path.join(root, 'origin.git'))
  write('.claude-plugin/marketplace.json', JSON.stringify({ name: 'm', owner: { name: 'o' }, plugins: [{ name: 'demo', source: './plugins/demo' }] }))
  write('plugins/demo/.claude-plugin/plugin.json', JSON.stringify({ name: 'demo', version: '1.0.0' }))
  write('plugins/demo/skills/a/SKILL.md', 'one')
  commit('init')
  git('push', '-q', '-u', 'origin', 'main')
})
afterEach(() => rmSync(root, { recursive: true, force: true }))

const releaseTwoVersions = () => {
  assert.equal(cli('release', 'demo', '1.0.0', '--push').code, 0)
  write('plugins/demo/skills/a/SKILL.md', 'two')
  write('plugins/demo/skills/b/SKILL.md', 'new')
  commit('change')
  git('push', '-q', 'origin', 'main')
  assert.equal(cli('release', 'demo', 'minor', '--push').code, 0)
}

test('first release can tag the version already in plugin.json', () => {
  const result = cli('release', 'demo', '1.0.0')
  assert.equal(result.code, 0, result.out)
  assert.equal(git('tag'), 'demo--v1.0.0')
  assert.match(result.out, /Not pushed/)
  assert.equal(git('ls-remote', '--tags', 'origin'), '')
})

test('release bumps, commits, tags, and pushes', () => {
  releaseTwoVersions()
  assert.equal(version(), '1.1.0')
  assert.match(git('ls-remote', '--tags', 'origin'), /demo--v1\.1\.0/)
  assert.equal(git('rev-parse', 'HEAD'), git('rev-parse', 'origin/main'))
})

test('rollback restores old files, removes newer ones, and uses a higher version', () => {
  releaseTwoVersions()
  const result = cli('rollback', 'demo', '1.0.0', '--push')
  assert.equal(result.code, 0, result.out)
  assert.equal(version(), '1.1.1')
  assert.equal(readFileSync(path.join(repo, 'plugins/demo/skills/a/SKILL.md'), 'utf8'), 'one')
  assert.equal(existsSync(path.join(repo, 'plugins/demo/skills/b')), false)
  assert.match(git('ls-remote', '--tags', 'origin'), /demo--v1\.1\.1/)
  assert.equal(git('status', '--porcelain'), '')
})

test('changelog: release dates the unreleased section, rollback keeps history and adds an entry', () => {
  const changelog = () => readFileSync(path.join(repo, 'plugins/demo/CHANGELOG.md'), 'utf8')
  const change = (text, skill) => {
    write('plugins/demo/CHANGELOG.md', text)
    write('plugins/demo/skills/a/SKILL.md', skill)
    commit('change')
    git('push', '-q', 'origin', 'main')
  }
  change('# Changelog\n\n## Unreleased\n\n- First.\n', 'one')
  assert.equal(cli('release', 'demo', '1.0.0', '--push').code, 0)
  assert.match(changelog(), /^## 1\.0\.0 - \d{4}-\d{2}-\d{2}\n\n- First\.$/m)

  change(changelog(), 'two')
  assert.match(cli('release', 'demo', 'minor', '--push').out, /describes no changes for demo 1\.1\.0/)
  change(changelog().replace('## 1.0.0', '## Unreleased\n\n- Second.\n\n## 1.0.0'), 'two')
  assert.equal(cli('release', 'demo', 'minor', '--push').code, 0)

  const result = cli('rollback', 'demo', '1.0.0', '--push')
  assert.equal(result.code, 0, result.out)
  assert.equal(readFileSync(path.join(repo, 'plugins/demo/skills/a/SKILL.md'), 'utf8'), 'one')
  assert.deepEqual(changelog().match(/^## \S+/gm), ['## 1.1.1', '## 1.1.0', '## 1.0.0'])
  assert.match(changelog(), /Roll back to the files of 1\.0\.0\./)
  assert.match(changelog(), /- Second\./)
})

test('a failed validation leaves the repository unchanged', () => {
  releaseTwoVersions()
  const before = git('rev-parse', 'HEAD')
  stubClaude(1)
  const result = cli('rollback', 'demo', '1.0.0')
  assert.equal(result.code, 1)
  assert.match(result.out, /Validation failed/)
  assert.equal(git('rev-parse', 'HEAD'), before)
  assert.equal(git('status', '--porcelain'), '')
  assert.equal(readFileSync(path.join(repo, 'plugins/demo/skills/b/SKILL.md'), 'utf8'), 'new')
})

test('dry run changes nothing', () => {
  assert.equal(cli('release', 'demo', 'patch', '--dry-run').code, 0)
  assert.equal(version(), '1.0.0')
  assert.equal(git('tag'), '')
})

test('refuses a dirty tree, another branch, and unpushed commits with --push', () => {
  write('note.txt', 'x')
  assert.match(cli('release', 'demo', 'patch').out, /uncommitted or untracked/)
  commit('note')
  assert.match(cli('release', 'demo', 'patch', '--push').out, /unpushed commits/)
  git('switch', '-qc', 'other')
  assert.match(cli('release', 'demo', 'patch').out, /Switch to the main branch/)
})

test('refuses when main is behind origin', () => {
  write('note.txt', 'x')
  commit('note')
  git('push', '-q', 'origin', 'main')
  git('reset', '-q', '--hard', 'HEAD~1')
  assert.match(cli('release', 'demo', 'patch').out, /behind origin/)
})

test('refuses bad targets', () => {
  assert.match(cli('release', 'nope', 'patch').out, /not listed/)
  assert.match(cli('release', 'demo', '0.9.0').out, /lower than the current/)
  assert.match(cli('release', 'demo', 'latest').out, /not patch, minor, major/)
  assert.match(cli('rollback', 'demo', '9.9.9').out, /no release demo--v9\.9\.9/)
  assert.equal(cli('release', 'demo', '1.0.0').code, 0)
  assert.match(cli('release', 'demo', 'patch').out, /no changes since 1\.0\.0/)
  assert.match(cli('rollback', 'demo', '1.0.0').out, /already matches/)
})
