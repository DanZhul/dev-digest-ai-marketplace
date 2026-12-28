// Assembles catalog.json from a marketplace repository.
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { codeBlock, emptyAccess, findComponents, toText } from './components.mjs'
import { parseMarkdown } from './frontmatter.mjs'
import { redactJson } from './redact.mjs'
import { isInside, openRepository } from './repository.mjs'

const MARKETPLACE = '.claude-plugin/marketplace.json'
const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)

function readMarketplace(root) {
  const invalid = (reason) => { throw new Error(`Invalid ${MARKETPLACE}: ${reason}`) }
  let source
  try { source = readFileSync(path.join(root, MARKETPLACE), 'utf8') } catch { invalid('cannot read the file') }
  const { text, error } = redactJson(source)
  if (error) invalid('not valid JSON')
  const data = JSON.parse(text)
  if (!isObject(data) || typeof data.name !== 'string') invalid('"name" is missing')
  if (!Array.isArray(data.plugins)) invalid('"plugins" must be a list')
  const names = new Set()
  for (const plugin of data.plugins) {
    if (!isObject(plugin) || typeof plugin.name !== 'string' || !plugin.name) invalid('every plugin needs a "name"')
    if (names.has(plugin.name)) invalid(`plugin "${plugin.name}" is listed twice`)
    names.add(plugin.name)
  }
  return data
}

function pluginDirectory(source, pluginRoot) {
  if (typeof source !== 'string') return null
  const base = source.startsWith('.') ? '' : toText(pluginRoot)
  const dir = path.posix.join(base, source).replace(/\/$/, '')
  return dir === '.' ? '' : dir
}

function localPlugin(root, repository, entry, dir) {
  const plugin = pluginArtifact(entry, {}, MARKETPLACE)
  if (dir === null || !repository.files.some((file) => isInside(dir, file))) {
    plugin.warnings.push(`Plugin directory not found in the repository: ${JSON.stringify(entry.source ?? null)}`)
    return [plugin]
  }
  const manifestFile = path.posix.join(dir, '.claude-plugin/plugin.json')
  const readme = path.posix.join(dir, 'README.md')
  let manifest = null
  if (repository.has(manifestFile)) {
    const { text } = repository.read(manifestFile)
    const data = text === null ? null : JSON.parse(text)
    if (isObject(data)) manifest = data
    else if (text !== null) plugin.warnings.push(`${manifestFile}: expected an object`)
  }
  const { components, access, warnings, files } = findComponents(root, dir, manifest, entry, repository)
  const main = repository.has(readme) ? readme : repository.has(manifestFile) ? manifestFile : dir
  Object.assign(plugin, pluginArtifact(entry, manifest ?? {}, main), {
    access, files: files.filter((file) => file.path !== main), warnings: [...plugin.warnings, ...warnings],
  })
  if (repository.has(readme)) {
    const { text, warning } = repository.read(readme)
    plugin.body = text ?? ''
    if (warning) plugin.warnings.push(warning)
  }
  return [plugin, ...components.map((component) => ({ ...component, version: plugin.version, external: false }))]
}

function pluginArtifact(entry, manifest, file) {
  const pick = (key) => toText(entry[key]) || toText(manifest[key])
  const keywords = [entry.keywords, manifest.keywords].find(Array.isArray) ?? []
  return {
    id: `plugin:${entry.name}`, type: 'plugin', name: entry.name, displayName: pick('displayName') || null,
    description: pick('description'), keywords: keywords.filter((word) => typeof word === 'string'), plugin: entry.name,
    version: toText(manifest.version) || toText(entry.version) || null, path: file, body: '', files: [],
    access: emptyAccess(), external: false, warnings: [],
  }
}

function firstHeading(markdown) {
  let fence = null
  for (const line of markdown.split(/\r?\n/)) {
    const marker = /^ {0,3}(`{3,}|~{3,})/.exec(line)?.[1]
    if (fence) {
      if (marker?.startsWith(fence)) fence = null
    } else if (marker) fence = marker
    else {
      const heading = /^ {0,3}#{1,6}[ \t]+(.+?)[ \t]*#*[ \t]*$/.exec(line)
      if (heading) return heading[1]
    }
  }
  return null
}

function documentArtifact(repository, file) {
  const { text, skipped, warning } = repository.read(file)
  if (skipped) return null
  const isMarkdown = /\.(md|markdown)$/i.test(file)
  const parsed = isMarkdown ? parseMarkdown(text) : { data: {}, warning, body: text === null ? '' : codeBlock(text, path.extname(file).slice(1)) }
  return {
    id: `document:${file}`, type: 'document', name: (isMarkdown && firstHeading(parsed.body)) || file, displayName: null,
    description: toText(parsed.data.description), keywords: [], plugin: null, version: null, path: file, body: parsed.body,
    files: [], access: emptyAccess(), external: false, warnings: parsed.warning ? [parsed.warning] : [],
  }
}

/** Two components of one plugin can share a name. Each still needs its own address. */
function makeIdsUnique(artifacts) {
  const seen = new Set()
  for (const artifact of artifacts) {
    const { id } = artifact
    for (let n = 2; seen.has(artifact.id); n++) artifact.id = `${id}~${n}`
    if (artifact.id !== id) artifact.warnings.push(`Another ${artifact.type} in this plugin has the same name`)
    seen.add(artifact.id)
  }
}

export function buildCatalog({ root, repo, commit, now }) {
  const marketplace = readMarketplace(root)
  const repository = openRepository(root)
  const artifacts = []
  const pluginDirs = []
  for (const entry of marketplace.plugins) {
    if (isObject(entry.source)) {
      artifacts.push({ ...pluginArtifact(entry, {}, MARKETPLACE), external: true })
      continue
    }
    const dir = pluginDirectory(entry.source, marketplace.metadata?.pluginRoot)
    if (dir !== null) pluginDirs.push(dir)
    artifacts.push(...localPlugin(root, repository, entry, dir))
  }
  for (const file of repository.files) {
    if (file === MARKETPLACE || pluginDirs.some((dir) => isInside(dir, file))) continue
    const document = documentArtifact(repository, file)
    if (document) artifacts.push(document)
  }
  makeIdsUnique(artifacts)
  // GitHub does not follow links, so published paths are the real ones. IDs keep the path of the link.
  for (const artifact of artifacts) {
    artifact.path = repository.realPath(artifact.path)
    artifact.files = artifact.files.map(({ path: file, text }) => ({ path: repository.realPath(file), text }))
  }
  return {
    catalog: {
      schemaVersion: 1,
      generatedAt: now.toISOString(),
      commit,
      marketplace: {
        name: marketplace.name, repo, description: toText(marketplace.description) || toText(marketplace.metadata?.description),
      },
      artifacts,
    },
    skippedLarge: repository.files.filter((file) => repository.read(file).skipped === 'large').length,
  }
}
