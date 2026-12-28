// The indexable files of one repository. Text leaves this module only after redaction.
import { realpathSync, statSync } from 'node:fs'
import path from 'node:path'
import { listFiles, readText } from './files.mjs'
import { redactJson } from './redact.mjs'

export const isInside = (dir, file) => dir === '' || file.startsWith(`${dir}/`)

export function openRepository(root) {
  const realRoot = realpathSync(root)
  const realPath = (file) => path.relative(realRoot, realpathSync(path.join(root, file))).split(path.sep).join('/')
  const files = listFiles(root)
  const known = new Set(files)
  const cache = new Map()
  const configurations = new Set()
  const load = (file) => {
    const { text, skipped } = readText(root, file)
    if (skipped === 'large') return { text: null, skipped, warning: `${file}: larger than 200 KB, left out of the index` }
    if (skipped) return { text: null, skipped, warning: `${file}: not a text file` }
    // Any file can hold JSON configuration, so the content decides and not the extension.
    const redacted = redactJson(text)
    const mustBeJson = /\.json$/i.test(file) || configurations.has(realPath(file))
    if (redacted.error && !mustBeJson) return { text, warning: null }
    // The parser's message can quote the file, so it is not repeated here.
    if (redacted.error) return { text: null, warning: `${file}: invalid JSON, left out of the index` }
    return { text: redacted.text, warning: null }
  }
  return {
    files,
    has: (file) => known.has(file),
    read(file) {
      if (!cache.has(file)) cache.set(file, load(file))
      return cache.get(file)
    },
    /** Reads a file that a manifest names as configuration. From then on its text is served only if it is valid JSON. */
    readConfiguration(file) {
      const real = realPath(file)
      if (!configurations.has(real)) {
        configurations.add(real)
        cache.clear() // The file may already be cached, also under the path of a link.
      }
      return this.read(file)
    },
    /** Where a file or directory is stored, with links resolved. */
    realPath,
    isExecutable: (file) => (statSync(path.join(root, file)).mode & 0o111) !== 0,
  }
}
