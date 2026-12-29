// Every plugin part that an agent or a skill names must exist, and its plugin must be a declared dependency.
import assert from 'node:assert/strict'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../plugins/', import.meta.url))
const plugins = readdirSync(root, { withFileTypes: true }).filter((entry) => entry.isDirectory()).map((entry) => entry.name)
const reference = new RegExp(`\\b(${plugins.join('|')}):([a-z][a-z0-9-]*)`, 'g')
const exists = (plugin, name) =>
  existsSync(path.join(root, plugin, 'agents', `${name}.md`)) || existsSync(path.join(root, plugin, 'skills', name, 'SKILL.md'))

for (const plugin of plugins) {
  test(`${plugin}: references exist and their plugins are declared`, () => {
    const manifest = JSON.parse(readFileSync(path.join(root, plugin, '.claude-plugin/plugin.json'), 'utf8'))
    const declared = new Set((manifest.dependencies ?? []).map((dependency) => dependency.name ?? dependency))
    for (const name of declared) assert.ok(plugins.includes(name), `the dependency ${name} is not in this marketplace`)

    const used = new Set()
    for (const kind of ['agents', 'skills']) {
      if (!existsSync(path.join(root, plugin, kind))) continue
      for (const file of readdirSync(path.join(root, plugin, kind), { recursive: true }).filter((name) => name.endsWith('.md'))) {
        for (const [full, target, name] of readFileSync(path.join(root, plugin, kind, file), 'utf8').matchAll(reference)) {
          assert.ok(exists(target, name), `${kind}/${file} names ${full}, which does not exist`)
          if (target !== plugin) used.add(target)
        }
      }
    }
    assert.deepEqual([...used].sort(), [...declared].sort(), 'used plugins and declared dependencies differ')
  })
}
