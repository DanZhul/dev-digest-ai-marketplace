// Reads Markdown files with optional YAML frontmatter.
import { parse } from 'yaml'

const FRONTMATTER = /^\uFEFF?---[ \t]*\r?\n([\s\S]*?\r?\n)??---[ \t]*(?:\r?\n|$)/

/**
 * Reads each top-level key separately. Claude Code accepts "description: Use when: ...", which is not valid YAML,
 * so a plain value that YAML rejects is taken as text.
 */
function parseLoosely(source) {
  const data = {}
  let complete = true
  for (const chunk of source.split(/\r?\n(?=[^\s#])/)) {
    const [, key, value] = /^([\w-]+):(?:[ \t]+|(?=\r?\n|$))([\s\S]*)$/.exec(chunk) ?? []
    if (key === undefined) {
      if (chunk.trim() && !chunk.startsWith('#')) complete = false
      continue
    }
    try {
      data[key] = parse(chunk, { logLevel: 'error' })[key]
    } catch {
      if (/^[^\s[\]{}"'|>&*!%@`#]/.test(value)) data[key] = value.trim().replace(/\s*\r?\n\s*/g, ' ')
      else complete = false
    }
  }
  return { data, complete }
}

export function parseMarkdown(text) {
  const match = FRONTMATTER.exec(text)
  if (!match) return { data: {}, body: text, warning: null }
  const body = text.slice(match[0].length)
  try {
    const data = parse(match[1] ?? '', { logLevel: 'error' }) ?? {}
    if (typeof data !== 'object' || Array.isArray(data)) throw new Error('expected "key: value" lines')
    return { data, body, warning: null }
  } catch (error) {
    const { data, complete } = parseLoosely(match[1])
    return { data, body, warning: complete ? null : `Invalid frontmatter: ${error.message.split('\n')[0]}` }
  }
}

/** Splits "Read, Bash(git add:*)" on commas and spaces outside parentheses. */
export function parseTools(value) {
  if (Array.isArray(value)) return value.map(String)
  if (typeof value !== 'string') return []
  return value.match(/(?:\([^)]*\)|[^\s,(])+/g) ?? []
}
