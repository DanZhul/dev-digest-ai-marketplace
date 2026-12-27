// Finds and reads the repository files that may be indexed.
import { readdirSync, readFileSync, realpathSync, statSync } from 'node:fs'
import path from 'node:path'

const MAX_BYTES = 200 * 1024
const SKIPPED_NAMES = new Set([
  '.git', 'node_modules', '.venv', 'vendor', 'dist', 'package-lock.json', 'pnpm-lock.yaml', 'bun.lockb',
])
const OWN_CODE = 'tools/catalog'

const isSkipped = (relative) =>
  relative === OWN_CODE || relative.startsWith(`${OWN_CODE}/`) ||
  relative.split('/').some((name) => SKIPPED_NAMES.has(name) || name.endsWith('.lock') || name.startsWith('.env'))

/** Repository-relative paths with "/", sorted. Links are followed only inside the repository. */
export function listFiles(root) {
  const realRoot = realpathSync(root)
  const files = []
  const walk = (relative, realDir, ancestors) => {
    for (const { name } of readdirSync(realDir, { withFileTypes: true })) {
      const file = relative ? `${relative}/${name}` : name
      let real, stat
      try {
        real = realpathSync(path.join(realDir, name))
        stat = statSync(real)
      } catch {
        continue // A dangling link.
      }
      const target = path.relative(realRoot, real).split(path.sep).join('/')
      // The target is checked too, so that a link cannot reveal a skipped file.
      if (target === '..' || target.startsWith('../') || isSkipped(file) || isSkipped(target)) continue
      if (stat.isFile()) files.push(file)
      else if (stat.isDirectory() && !ancestors.includes(real)) walk(file, real, [...ancestors, real])
    }
  }
  walk('', realRoot, [realRoot])
  return files.sort()
}

export function readText(root, file) {
  const full = path.join(root, file)
  if (statSync(full).size > MAX_BYTES) return { skipped: 'large' }
  const buffer = readFileSync(full)
  return buffer.includes(0) ? { skipped: 'binary' } : { text: buffer.toString('utf8') }
}
