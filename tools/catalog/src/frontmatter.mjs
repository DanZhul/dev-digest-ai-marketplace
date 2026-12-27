// Reads Markdown files with optional YAML frontmatter.
import { parse } from 'yaml'

const FRONTMATTER = /^\uFEFF?---[ \t]*\r?\n([\s\S]*?\r?\n)??---[ \t]*(?:\r?\n|$)/

export function parseMarkdown(text) {
  const match = FRONTMATTER.exec(text)
  if (!match) return { data: {}, body: text, warning: null }
  const body = text.slice(match[0].length)
  try {
    const data = parse(match[1] ?? '', { logLevel: 'error' }) ?? {}
    if (typeof data !== 'object' || Array.isArray(data)) throw new Error('expected "key: value" lines')
    return { data, body, warning: null }
  } catch (error) {
    return { data: {}, body, warning: `Invalid frontmatter: ${error.message.split('\n')[0]}` }
  }
}

/** Splits "Read, Bash(git add:*)" on commas and spaces outside parentheses. */
export function parseTools(value) {
  if (Array.isArray(value)) return value.map(String)
  if (typeof value !== 'string') return []
  return value.match(/(?:\([^)]*\)|[^\s,(])+/g) ?? []
}
