#!/usr/bin/env node
// Release or roll back one plugin of this marketplace. See docs/releasing.md.
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'

const USAGE = `Usage:
  node scripts/plugin-release.mjs release  <plugin> <patch|minor|major|x.y.z> [--push] [--dry-run]
  node scripts/plugin-release.mjs rollback <plugin> <x.y.z>                   [--push] [--dry-run]

release   Sets the version, dates the "## Unreleased" changelog section, validates, commits,
          and tags <plugin>--v<version>.
rollback  Restores the files of an earlier release and ships them as a NEW, higher version.
          CHANGELOG.md keeps its history and gets a rollback entry.

--push     Push the commit and the tag to origin/main. Without it, nothing leaves this machine.
--dry-run  Run the checks and print what would happen. Changes no files.`

class ReleaseError extends Error {}
const fail = (message) => { throw new ReleaseError(message) }

const run = (cmd, args) =>
  execFileSync(cmd, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()
const git = (...args) => run('git', args)
const succeeds = (fn) => { try { fn(); return true } catch { return false } }

const parse = (version) => {
  const match = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.exec(version ?? '')
  return match && match.slice(1).map(Number)
}
const compare = (a, b) => {
  const [x, y] = [parse(a), parse(b)]
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] - y[i]
  return 0
}
const bump = (version, kind) => {
  const [major, minor, patch] = parse(version)
  if (kind === 'major') return `${major + 1}.0.0`
  if (kind === 'minor') return `${major}.${minor + 1}.0`
  return `${major}.${minor}.${patch + 1}`
}

const readJson = (file) => {
  try { return JSON.parse(readFileSync(file, 'utf8')) } catch (error) { fail(`Cannot read ${file}: ${error.message}`) }
}

function findPlugin(name) {
  const marketplace = readJson('.claude-plugin/marketplace.json')
  const entry = marketplace.plugins?.find((plugin) => plugin.name === name)
  if (!entry) fail(`Plugin "${name}" is not listed in .claude-plugin/marketplace.json`)
  if (typeof entry.source !== 'string' || !entry.source.startsWith('./')) {
    fail(`"${name}" is not stored in this repository (its source must be a ./ path)`)
  }
  if (entry.version !== undefined) fail(`Remove "version" from the marketplace entry of "${name}"; keep it only in plugin.json`)
  const dir = path.posix.normalize(entry.source).replace(/\/$/, '')
  if (dir === '.' || dir.startsWith('..')) fail(`"${name}" must be in its own subdirectory of this repository`)
  const manifest = `${dir}/.claude-plugin/plugin.json`
  const { name: manifestName, version } = readJson(manifest)
  if (manifestName !== name) fail(`${manifest} has the name "${manifestName}", expected "${name}"`)
  if (!parse(version)) fail(`${manifest} needs a version in x.y.z form`)
  return { name, dir, manifest, version }
}

function checkRepository(push) {
  if (git('status', '--porcelain')) fail('The working tree has uncommitted or untracked files. Commit or stash them first')
  if (git('rev-parse', '--abbrev-ref', 'HEAD') !== 'main') fail('Switch to the main branch first')
  if (!git('remote').split('\n').includes('origin')) {
    if (push) fail('There is no "origin" remote to push to')
    return
  }
  // Tags are the release history, so stale local tags could reuse a published version.
  try { git('fetch', '--quiet', '--tags', 'origin') } catch (error) { fail(`Cannot fetch origin: ${error.stderr || error.message}`) }
  if (!succeeds(() => git('rev-parse', '--verify', '--quiet', 'origin/main'))) return
  if (!succeeds(() => git('merge-base', '--is-ancestor', 'origin/main', 'HEAD'))) fail('main is behind origin/main. Pull first')
  if (push && git('rev-parse', 'HEAD') !== git('rev-parse', 'origin/main')) {
    fail('main has unpushed commits, and --push would publish them too. Push them first')
  }
}

const releasedVersions = (name) =>
  git('tag', '--list', `${name}--v*`).split('\n')
    .map((tag) => tag.slice(`${name}--v`.length)).filter(parse).sort(compare)

function writeVersion(manifest, version) {
  const data = readJson(manifest)
  data.version = version
  writeFileSync(manifest, `${JSON.stringify(data, null, 2)}\n`)
}

const today = () => new Date().toISOString().slice(0, 10)
const hasSection = (text, title) => text.split(/\r?\n/).some((line) => line === `## ${title}` || line.startsWith(`## ${title} `))

/** Returns the changelog text for a release. A plugin without a changelog returns null. */
function releaseChangelog({ name, dir }, version) {
  const file = `${dir}/CHANGELOG.md`
  if (!existsSync(file)) return null
  const text = readFileSync(file, 'utf8')
  if (hasSection(text, version)) return text
  if (!hasSection(text, 'Unreleased')) fail(`${file} describes no changes for ${name} ${version}. Add a "## Unreleased" section`)
  return text.replace(/^## Unreleased.*$/m, `## ${version} - ${today()}`)
}

/** Returns the current changelog with an entry for the rollback above the latest release. */
function rollbackChangelog({ dir }, target, version) {
  const file = `${dir}/CHANGELOG.md`
  if (!existsSync(file)) return null
  const text = readFileSync(file, 'utf8')
  const entry = `## ${version} - ${today()}\n\n- Roll back to the files of ${target}.\n`
  const latest = text.search(/^## \d/m)
  return latest === -1 ? `${text.trimEnd()}\n\n${entry}` : `${text.slice(0, latest)}${entry}\n${text.slice(latest)}`
}

const writeChangelog = ({ dir }, text) => { if (text !== null) writeFileSync(`${dir}/CHANGELOG.md`, text) }

function validate(target) {
  try { run('claude', ['plugin', 'validate', '--strict', target]) } catch (error) {
    if (error.code === 'ENOENT') fail('The "claude" command is required for validation')
    fail(`Validation failed for ${target}:\n${error.stdout ?? ''}${error.stderr ?? ''}`)
  }
}

function publish({ plugin, version, message, prepare, push }) {
  const tag = `${plugin.name}--v${version}`
  const before = git('rev-parse', 'HEAD')
  try {
    prepare()
    writeVersion(plugin.manifest, version)
    validate(plugin.dir)
    validate('.')
    git('add', '--all', '--', plugin.dir)
    if (git('diff', '--cached', '--name-only')) git('commit', '--quiet', '-m', message)
    git('tag', '-a', tag, '-m', message)
  } catch (error) {
    // The tree was clean at the start, so this undoes only what this run did.
    git('reset', '--quiet', '--soft', before)
    git('restore', `--source=${before}`, '--staged', '--worktree', '--', plugin.dir)
    throw error
  }
  console.log(`Created ${tag}`)
  const pushArgs = ['push', '--atomic', 'origin', 'main', `refs/tags/${tag}`]
  if (!push) return console.log(`Not pushed. To publish: git ${pushArgs.join(' ')}`)
  try { git(...pushArgs) } catch (error) {
    fail(`The commit and tag exist locally, but the push failed. Nothing was published.\n${error.stderr || error.message}\nRetry: git ${pushArgs.join(' ')}`)
  }
  console.log('Pushed to origin. Users receive it on their next plugin update.')
}

function release(plugin, target, options) {
  const versions = releasedVersions(plugin.name)
  const latest = versions.at(-1)
  const version = ['patch', 'minor', 'major'].includes(target) ? bump(plugin.version, target) : target
  if (!parse(version)) fail(`"${target}" is not patch, minor, major, or an x.y.z version`)
  if (compare(version, plugin.version) < 0) fail(`${version} is lower than the current version ${plugin.version}`)
  if (latest && compare(version, latest) <= 0) fail(`${version} is not higher than the latest release ${latest}`)
  if (latest && succeeds(() => git('diff', '--quiet', `${plugin.name}--v${latest}`, 'HEAD', '--', plugin.dir))) {
    fail(`"${plugin.name}" has no changes since ${latest}`)
  }
  const changelog = releaseChangelog(plugin, version)
  console.log(`Release ${plugin.name}: ${latest ?? 'first release'} -> ${version}`)
  if (options.dryRun) return
  publish({ plugin, version, message: `Release ${plugin.name} ${version}`, prepare: () => writeChangelog(plugin, changelog), push: options.push })
}

function rollback(plugin, target, options) {
  if (!parse(target)) fail(`"${target}" is not an x.y.z version`)
  const versions = releasedVersions(plugin.name)
  const tag = `${plugin.name}--v${target}`
  if (!versions.includes(target)) fail(`There is no release ${tag}. Available: ${versions.join(', ') || 'none'}`)
  if (!succeeds(() => git('cat-file', '-e', `${tag}:${plugin.manifest}`))) fail(`${tag} does not contain ${plugin.manifest}. Was the plugin moved?`)
  if (succeeds(() => git('diff', '--quiet', tag, 'HEAD', '--', plugin.dir))) fail(`"${plugin.name}" already matches ${target}`)
  const highest = [plugin.version, ...versions].sort(compare).at(-1)
  const version = bump(highest, 'patch')
  const changelog = rollbackChangelog(plugin, target, version)
  console.log(`Roll back ${plugin.name}: files of ${target}, published as ${version}`)
  console.log(git('diff', '--stat', 'HEAD', tag, '--', plugin.dir))
  console.log(`Only ${plugin.dir} is restored. Its marketplace entry and files linked from outside stay as they are.`)
  if (options.dryRun) return
  publish({
    plugin, version, message: `Roll back ${plugin.name} to ${target} as ${version}`, push: options.push,
    prepare: () => {
      git('restore', `--source=${tag}`, '--staged', '--worktree', '--', plugin.dir)
      writeChangelog(plugin, changelog)
    },
  })
}

function main(argv) {
  const flags = argv.filter((arg) => arg.startsWith('--'))
  const [command, name, target, ...rest] = argv.filter((arg) => !arg.startsWith('--'))
  if (flags.includes('--help')) return console.log(USAGE)
  const unknown = flags.find((flag) => !['--push', '--dry-run'].includes(flag))
  if (unknown) fail(`Unknown option ${unknown}\n\n${USAGE}`)
  const action = { release, rollback }[command]
  if (!action || !name || !target || rest.length) fail(USAGE)
  const options = { push: flags.includes('--push'), dryRun: flags.includes('--dry-run') }
  process.chdir(git('rev-parse', '--show-toplevel'))
  if (!existsSync('.claude-plugin/marketplace.json')) fail('This repository has no .claude-plugin/marketplace.json')
  checkRepository(options.push)
  action(findPlugin(name), target, options)
}

try { main(process.argv.slice(2)) } catch (error) {
  console.error(error instanceof ReleaseError ? error.message : `Unexpected error: ${error.stderr || error.message}`)
  process.exitCode = 1
}
