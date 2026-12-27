#!/usr/bin/env node
// Usage: node src/cli.mjs --root <dir> --repo <owner/repo> --commit <sha> --out <file>
import { mkdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { parseArgs } from 'node:util'
import { buildCatalog } from './build.mjs'

try {
  const option = { type: 'string' }
  const { values } = parseArgs({ options: { root: option, repo: option, commit: option, out: option } })
  for (const name of ['root', 'repo', 'commit', 'out']) if (!values[name]) throw new Error(`Missing --${name}`)
  const { root, repo, commit, out } = values
  const { catalog, skippedLarge } = buildCatalog({ root, repo, commit, now: new Date() })
  mkdirSync(path.dirname(path.resolve(out)), { recursive: true })
  writeFileSync(out, JSON.stringify(catalog))
  console.log(`Indexed artifacts: ${catalog.artifacts.length}`)
  for (const { id, warnings } of catalog.artifacts) for (const warning of warnings) console.log(`Warning: ${id}: ${warning}`)
  console.log(`Skipped large files: ${skippedLarge}`)
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
}
