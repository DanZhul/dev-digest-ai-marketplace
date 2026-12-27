// Hides literal environment variable and header values in JSON configuration.
const REFERENCE = /^\$\{[A-Za-z_][A-Za-z0-9_]*\}$/
const SENSITIVE_KEYS = new Set(['env', 'headers'])

const hide = (value) => {
  if (Array.isArray(value)) return value.map(hide)
  if (value && typeof value === 'object') return mapValues(value, (_, item) => hide(item))
  return typeof value === 'string' && REFERENCE.test(value) ? value : '***'
}
const mapValues = (object, fn) =>
  Object.fromEntries(Object.entries(object).map(([key, value]) => [key, fn(key, value)]))

export function redactJson(text) {
  let data
  try { data = JSON.parse(text) } catch (error) { return { error: error.message } }
  let found = false
  const visit = (value) => {
    if (Array.isArray(value)) return value.map(visit)
    if (!value || typeof value !== 'object') return value
    return mapValues(value, (key, item) => {
      if (!SENSITIVE_KEYS.has(key.toLowerCase())) return visit(item)
      found = true
      return hide(item)
    })
  }
  const redacted = visit(data)
  // Written again whenever a sensitive key exists: the source may repeat a key with another value.
  return { text: found ? JSON.stringify(redacted, null, 2) : text }
}
