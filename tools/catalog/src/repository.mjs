// The indexable files of one repository. Text leaves this module only after redaction.
import { statSync } from 'node:fs'
import path from 'node:path'
import { listFiles, readText } from './files.mjs'
import { redactJson } from './redact.mjs'

export const isInside = (dir, file) => dir === '' || file.startsWith(`${dir}/`)

export function openRepository(root) {
  const files = listFiles(root)
  const known = new Set(files)
  const cache = new Map()
  const load = (file) => {
    const { text, skipped } = readText(root, file)
    if (skipped === 'large') return { text: null, skipped, warning: `${file}: larger than 200 KB, left out of the index` }
    if (skipped) return { text: null, skipped, warning: `${file}: not a text file` }
    if (!/\.json$/i.test(file)) return { text, warning: null }
    const redacted = redactJson(text)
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
    isExecutable: (file) => (statSync(path.join(root, file)).mode & 0o111) !== 0,
  }
}
