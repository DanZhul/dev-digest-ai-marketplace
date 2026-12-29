#!/usr/bin/env node
// Starts one short Claude session with this plugin and its dependencies loaded from disk, and checks
// that every agent and skill is available under its full name. See README.md in this folder.
import { execFileSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const plugins = fileURLToPath(new URL('../../', import.meta.url))
const manifest = (name) => JSON.parse(readFileSync(path.join(plugins, name, '.claude-plugin/plugin.json'), 'utf8'))
const main = 'sdd-engineering'
const names = [main, ...manifest(main).dependencies.map((dependency) => dependency.name)]
const list = (name, kind) => (existsSync(path.join(plugins, name, kind)) ? readdirSync(path.join(plugins, name, kind)) : [])

const agents = names.flatMap((name) => list(name, 'agents').filter((file) => file.endsWith('.md')).map((file) => `${name}:${file.slice(0, -3)}`))
// A session start lists only the skills that a user can start.
const skills = names.flatMap((name) => list(name, 'skills')
  .filter((dir) => !/^user-invocable: false$/m.test(readFileSync(path.join(plugins, name, 'skills', dir, 'SKILL.md'), 'utf8')))
  .map((dir) => `${name}:${dir}`))

const output = execFileSync('claude', [
  '-p', 'Reply with OK.', '--model', 'haiku', '--setting-sources', 'project', '--no-session-persistence',
  '--output-format', 'stream-json', '--verbose', ...names.flatMap((name) => ['--plugin-dir', path.join(plugins, name)]),
], { cwd: tmpdir(), encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'], timeout: 60_000 })
const start = output.split('\n').filter(Boolean).map((line) => JSON.parse(line)).find((event) => event.subtype === 'init')

const missing = [...agents.filter((name) => !start.agents.includes(name)), ...skills.filter((name) => !start.skills.includes(name))]
for (const error of start.plugin_errors ?? []) console.error(`${error.plugin}: ${error.message}`)
for (const name of missing) console.error(`Not available: ${name}`)
if (missing.length || start.plugin_errors?.length) process.exit(1)
console.log(`Available: ${agents.length} agents and ${skills.length} skills from ${names.length} plugins`)
