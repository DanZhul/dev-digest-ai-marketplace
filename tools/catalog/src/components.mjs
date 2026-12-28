// Finds the components of one plugin and what they can access.
import path from 'node:path'
import { parseMarkdown, parseTools } from './frontmatter.mjs'
import { isInside, openRepository } from './repository.mjs'

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)
const toList = (value) => (value === undefined || value === null ? [] : Array.isArray(value) ? value : [value])
const unique = (items) => [...new Map(items.map((item) => [JSON.stringify(item), item])).values()]
export const toText = (value) => (typeof value === 'string' ? value : '')
export const emptyAccess = () => ({ hooks: [], scripts: [], mcpServers: [], allowedTools: [], agentTools: null })

/** Wraps text in a Markdown code block that the text itself cannot close. */
export function codeBlock(text, language = '') {
  const longest = Math.max(2, ...(text.match(/`+/g) ?? []).map((run) => run.length))
  const fence = '`'.repeat(longest + 1)
  return `${fence}${language}\n${text.replace(/\n$/, '')}\n${fence}`
}

function parseHooks(value) {
  const events = isObject(value?.hooks) ? value.hooks : value
  if (!isObject(events)) return []
  return Object.entries(events).flatMap(([event, groups]) =>
    toList(groups).filter(isObject).flatMap((group) =>
      toList(group.hooks).filter(isObject).map((hook) => ({
        source: hook,
        access: {
          event,
          matcher: typeof group.matcher === 'string' ? group.matcher : null,
          type: typeof hook.type === 'string' ? hook.type : 'command',
          command: commandLine(hook.command ?? hook.url, hook.args) || null,
        },
      }))))
}

const commandLine = (command, args) => [command, ...toList(args)].filter((part) => part !== undefined && part !== null).join(' ')

function parseServers(value) {
  const servers = isObject(value?.mcpServers) ? value.mcpServers : value
  if (!isObject(servers)) return []
  return Object.entries(servers).filter(([, server]) => isObject(server)).map(([name, server]) => ({
    source: server,
    access: {
      name,
      transport: server.type === 'sse' ? 'sse' : server.url ? 'http' : 'stdio',
      target: server.url ? String(server.url) : commandLine(server.command, server.args),
      env: isObject(server.env) ? Object.keys(server.env) : [],
      headers: isObject(server.headers) ? Object.keys(server.headers) : [],
    },
  }))
}

export function findComponents(root, dir, manifest, entry, repository = openRepository(root)) {
  const warnings = new Set()
  const files = repository.files.filter((file) => isInside(dir, file))
  const inPlugin = (relative) => path.posix.join(dir, relative)
  // Without plugin.json, the entry is the manifest and nothing is appended.
  const main = manifest ?? entry
  const extra = manifest ? entry : {}

  /** Turns a path from a manifest into a repository path, or null with a warning. */
  const resolve = (value) => {
    if (typeof value !== 'string') {
      warnings.add(`Unsupported component path: ${JSON.stringify(value)}`)
      return null
    }
    const joined = path.posix.join(dir, value.replace(/^\$\{CLAUDE_PLUGIN_ROOT\}/, '.')).replace(/\/$/, '')
    const file = joined === '.' ? '' : joined
    const inside = file === dir || (isInside(dir, file) && !file.startsWith('../') && file !== '..')
    if (!inside || !(repository.has(file) || files.some((other) => isInside(file, other)))) {
      warnings.add(`Component path not found in the plugin: ${value}`)
      return null
    }
    return file
  }
  const resolveAll = (...values) => values.flatMap(toList).map(resolve).filter((file) => file !== null)

  const component = (type, name, file, fields) => ({
    id: `${type}:${entry.name}/${name}`, type, name, displayName: null, description: '', keywords: [],
    plugin: entry.name, path: file, body: '', files: [], access: emptyAccess(), warnings: [], ...fields,
  })
  const markdown = (type, file, fallbackName) => {
    const { text, warning } = repository.read(file)
    const { data, body, warning: broken } = parseMarkdown(text ?? '')
    const name = ['string', 'number'].includes(typeof data.name) && String(data.name).trim() ? String(data.name).trim() : fallbackName
    const access = {
      ...emptyAccess(),
      hooks: parseHooks(data.hooks).map((hook) => hook.access),
      allowedTools: type === 'agent' ? [] : parseTools(data['allowed-tools']),
      agentTools: type === 'agent' && data.tools !== undefined && data.tools !== null ? parseTools(data.tools) : null,
    }
    return component(type, name, file, {
      description: toText(data.description).trim(), body, access, warnings: [warning, broken].filter(Boolean),
    })
  }

  // Skills
  const childSkills = (parent) => files.filter((file) =>
    isInside(parent, file) && /^[^/]+\/SKILL\.md$/.test(parent ? file.slice(parent.length + 1) : file))
  const skillFiles = childSkills(inPlugin('skills'))
  for (const target of resolveAll(main.skills, extra.skills)) {
    const own = path.posix.join(target, 'SKILL.md')
    if (path.posix.basename(target) === 'SKILL.md') skillFiles.push(target)
    else if (repository.has(own)) skillFiles.push(own)
    else skillFiles.push(...childSkills(target))
  }
  const hasSkills = files.some((file) => isInside(inPlugin('skills'), file)) || main.skills !== undefined || extra.skills !== undefined
  if (!hasSkills && repository.has(inPlugin('SKILL.md'))) skillFiles.push(inPlugin('SKILL.md'))
  const skills = unique(skillFiles).map((file) => {
    const skillDir = path.posix.dirname(file) === '.' ? '' : path.posix.dirname(file)
    return { dir: skillDir, artifact: markdown('skill', file, path.posix.basename(skillDir) || entry.name) }
  })

  // Agents and commands
  const markdownFiles = (type, key, nested) => {
    const inDirectory = (parent) => files.filter((file) =>
      isInside(parent, file) && file.endsWith('.md') && (nested || !file.slice(parent.length + 1).includes('/')))
    const targets = [...(main[key] === undefined ? [inPlugin(key)] : []), ...resolveAll(main[key], extra[key])]
    const found = targets.flatMap((target) => (repository.has(target) ? [target] : inDirectory(target)))
    return unique(found).map((file) => markdown(type, file, path.posix.basename(file, '.md')))
  }
  const agents = markdownFiles('agent', 'agents', false)
  const commands = markdownFiles('command', 'commands', true)

  // Hooks and MCP servers: each source is a configuration file or an object inside a manifest.
  const manifestFile = manifest ? inPlugin('.claude-plugin/plugin.json') : '.claude-plugin/marketplace.json'
  const configurations = (value, parse, inlineFile) => toList(value).flatMap((source) => {
    if (isObject(source)) return parse(source).map((item) => ({ ...item, file: inlineFile }))
    const file = resolve(source)
    if (file === null) return []
    const { text, warning } = repository.readConfiguration(file)
    if (text === null) {
      warnings.add(warning)
      return []
    }
    try {
      return parse(JSON.parse(text)).map((item) => ({ ...item, file }))
    } catch {
      warnings.add(`${file}: expected a JSON file`)
      return []
    }
  })
  const withDefault = (file, value) => {
    const normalized = toList(value).filter((item) => typeof item !== 'string' || path.posix.normalize(item) !== file)
    return repository.has(inPlugin(file)) ? [`./${file}`, ...normalized] : normalized
  }

  const entryHooks = configurations(extra.hooks, parseHooks, '.claude-plugin/marketplace.json')
  const replaced = new Set(entryHooks.map((hook) => hook.access.event))
  const allHooks = [
    ...configurations(withDefault('hooks/hooks.json', main.hooks), parseHooks, manifestFile).filter((hook) => !replaced.has(hook.access.event)),
    ...entryHooks,
  ]
  const perEvent = new Map()
  const hooks = allHooks.map(({ source, access, file }) => {
    const n = perEvent.get(access.event) ?? 0
    perEvent.set(access.event, n + 1)
    const when = access.matcher ? `${access.event} (${access.matcher})` : access.event
    return component('hook', `${access.event}-${n}`, file, {
      description: access.command ? `On ${when}, runs ${access.command}` : `Runs on ${when}`,
      body: codeBlock(JSON.stringify(source, null, 2), 'json'),
      access: { ...emptyAccess(), hooks: [access] },
    })
  })

  const servers = new Map([
    ...configurations(withDefault('.mcp.json', main.mcpServers), parseServers, manifestFile),
    ...configurations(extra.mcpServers, parseServers, '.claude-plugin/marketplace.json'),
  ].map((server) => [server.access.name, server]))
  const mcp = [...servers.values()].map(({ source, access, file }) => component('mcp', access.name, file, {
    description: `MCP server: ${access.target}`,
    body: codeBlock(JSON.stringify(source, null, 2), 'json'),
    access: { ...emptyAccess(), mcpServers: [access] },
  }))

  // Every remaining file belongs to the closest skill, otherwise to the plugin.
  const components = [...skills.map((skill) => skill.artifact), ...agents, ...commands, ...hooks, ...mcp]
  const mainFiles = new Set([...components.map((item) => item.path), inPlugin('README.md')])
  const isScript = (file) =>
    file.slice(dir ? dir.length + 1 : 0).split('/').slice(0, -1).some((name) => name === 'scripts' || name === 'bin') ||
    repository.isExecutable(file)
  const pluginFiles = []
  const scripts = []
  for (const file of files) {
    const owner = skills.filter((skill) => isInside(skill.dir, file)).sort((a, b) => b.dir.length - a.dir.length)[0]?.artifact
    if (isScript(file)) (owner?.access.scripts ?? scripts).push(file)
    if (mainFiles.has(file)) continue
    const { text, skipped, warning } = repository.read(file)
    if (text !== null) (owner?.files ?? pluginFiles).push({ path: file, text })
    else if (!skipped && owner) owner.warnings.push(warning)
    else if (!skipped) warnings.add(warning)
  }

  const union = (key) => unique(components.flatMap((item) => item.access[key]))
  const access = {
    hooks: union('hooks'), scripts: unique([...scripts, ...union('scripts')]).sort(),
    mcpServers: union('mcpServers'), allowedTools: union('allowedTools'), agentTools: null,
  }
  return { components, access, warnings: [...warnings], files: pluginFiles }
}
