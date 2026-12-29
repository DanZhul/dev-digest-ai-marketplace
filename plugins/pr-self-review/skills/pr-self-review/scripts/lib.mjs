// Shared code for collect.mjs, verdict.mjs and gate.mjs. No dependencies.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const SKILL_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const MAX_TEXT_BYTES = 1024 * 1024;

export const sha = (data) => createHash('sha256').update(data).digest('hex');

export function git(cwd, args, { allowFail = false } = {}) {
  try {
    return execFileSync('git', args, {
      cwd,
      encoding: 'utf8',
      maxBuffer: 256 * 1024 * 1024,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
  } catch (err) {
    if (allowFail) return null;
    const detail = String(err.stderr || err.message).trim();
    throw new Error(`git ${args.join(' ')} failed: ${detail}`);
  }
}

// ---------------------------------------------------------------- globs

const globCache = new Map();

/** `**`, `*`, `?`, `{a,b}` and `[A-Z]`; a pattern always matches a whole repo-relative path. */
export function globToRegExp(glob) {
  let re = '';
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i];
    if (c === '*') {
      if (glob[i + 1] === '*') {
        i++;
        if (glob[i + 1] === '/') {
          i++;
          re += '(?:.*/)?';
        } else {
          re += '.*';
        }
      } else {
        re += '[^/]*';
      }
    } else if (c === '?') {
      re += '[^/]';
    } else if (c === '{') {
      const end = glob.indexOf('}', i);
      const alternatives = glob.slice(i + 1, end).split(',').map(escapeRe);
      re += `(?:${alternatives.join('|')})`;
      i = end;
    } else if (c === '[') {
      const end = glob.indexOf(']', i);
      re += glob.slice(i, end + 1);
      i = end;
    } else {
      re += escapeRe(c);
    }
  }
  return new RegExp(`^${re}$`);
}

function escapeRe(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function matchAny(file, globs = []) {
  for (const glob of globs) {
    let re = globCache.get(glob);
    if (!re) {
      re = globToRegExp(glob);
      globCache.set(glob, re);
    }
    if (re.test(file)) return true;
  }
  return false;
}

// ---------------------------------------------------------------- config

/** Optional project settings, read from the repository under review. */
export const PROJECT_CONFIG = '.claude/pr-self-review.json';
export const PROJECT_CRITICALS = '.claude/pr-self-review.criticals.md';

const CONFIG_KEYS = new Set([
  'gate', 'base', 'exclude', 'skipSkills', 'notReviewSkills', 'groups', 'migrations', 'mirrors', 'importCheck',
]);

/** The project's settings, or `{}` without a file. A broken file throws: it must not silently weaken the review. */
export function loadProjectConfig(root) {
  const file = path.join(root, PROJECT_CONFIG);
  if (!fs.existsSync(file)) return {};
  let config;
  try {
    config = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (err) {
    throw new Error(`${PROJECT_CONFIG} is not valid JSON: ${err.message}`);
  }
  if (config === null || typeof config !== 'object' || Array.isArray(config)) {
    throw new Error(`${PROJECT_CONFIG} must be a JSON object`);
  }
  const unknown = Object.keys(config).filter((key) => !CONFIG_KEYS.has(key));
  if (unknown.length) throw new Error(`${PROJECT_CONFIG} has unknown settings: ${unknown.join(', ')}`);
  for (const key of ['exclude', 'skipSkills', 'notReviewSkills', 'groups', 'migrations', 'mirrors']) {
    if (config[key] !== undefined && !Array.isArray(config[key])) throw new Error(`${PROJECT_CONFIG}: "${key}" must be a list`);
  }
  if (config.gate !== undefined && typeof config.gate !== 'boolean') {
    throw new Error(`${PROJECT_CONFIG}: "gate" must be true or false`);
  }
  return config;
}

/** The default routing with the project's settings applied. A project group replaces the default one with its id. */
export function loadRouting(root, skillDir = SKILL_DIR) {
  const defaults = JSON.parse(fs.readFileSync(path.join(skillDir, 'routing.json'), 'utf8'));
  const config = loadProjectConfig(root);
  const own = config.groups ?? [];
  const replaced = new Set(own.map((group) => group.id));
  const skipped = new Set(config.skipSkills ?? []);
  return {
    base: config.base,
    exclude: [...defaults.exclude, ...(config.exclude ?? [])],
    notReviewSkills: config.notReviewSkills ?? [],
    migrations: config.migrations ?? defaults.migrations,
    mirrors: config.mirrors ?? [],
    importCheck: config.importCheck,
    groups: [...defaults.groups.filter((group) => !replaced.has(group.id)), ...own]
      .map((group) => ({ ...group, lenses: group.lenses.filter((lens) => !skipped.has(lens.skill)) })),
  };
}

const criticalFiles = (root, skillDir) => [path.join(skillDir, 'criticals.md'), path.join(root, PROJECT_CRITICALS)];

/** Rule ids a reviewer may rate CRITICAL: every `tag/name` id that opens a list item in a criticals file. */
export function loadCriticalIds(root, skillDir = SKILL_DIR) {
  const ids = new Set();
  for (const file of criticalFiles(root, skillDir)) {
    if (!fs.existsSync(file)) continue;
    for (const m of fs.readFileSync(file, 'utf8').matchAll(/^\s*-\s*`([a-z0-9-]+\/[a-z0-9-]+)`/gm)) ids.add(m[1]);
  }
  return ids;
}

/** A dotenv file that may hold real keys. Never read, never diffed. */
export function isEnvFile(file) {
  const name = path.basename(file);
  return /^\.env(\..+)?$/.test(name) && !/\.(example|sample|template)$/.test(name);
}

// ---------------------------------------------------------------- snapshot

function resolveBase(root, base) {
  const remoteHead = git(root, ['symbolic-ref', '--quiet', '--short', 'refs/remotes/origin/HEAD'], { allowFail: true })?.trim();
  const candidates = base ? [base] : [remoteHead, 'origin/main', 'origin/master', 'main', 'master'].filter(Boolean);
  for (const ref of candidates) {
    if (git(root, ['rev-parse', '--verify', '--quiet', `${ref}^{commit}`], { allowFail: true })) return ref;
  }
  throw new Error(`base ref not found: tried ${candidates.join(', ')}`);
}

function splitZ(output) {
  return output.split('\0').filter(Boolean);
}

function hashEntry(root, entry) {
  if (entry.status === 'D') return 'deleted';
  if (isEnvFile(entry.path)) return 'env-not-read';
  const abs = path.join(root, entry.path);
  let stat;
  try {
    stat = fs.lstatSync(abs);
  } catch {
    return 'missing';
  }
  if (stat.isSymbolicLink()) return sha(`link:${fs.readlinkSync(abs)}`);
  if (!stat.isFile()) return 'not-a-file';
  return sha(fs.readFileSync(abs));
}

export function readText(root, file) {
  if (isEnvFile(file)) return null;
  const abs = path.join(root, file);
  try {
    const stat = fs.statSync(abs);
    if (!stat.isFile() || stat.size > MAX_TEXT_BYTES) return null;
    const buf = fs.readFileSync(abs);
    if (buf.includes(0)) return null;
    return buf.toString('utf8');
  } catch {
    return null;
  }
}

function lensMatches(lens, file, text) {
  if (matchAny(file, lens.exclude)) return false;
  if (matchAny(file, lens.include)) return true;
  const byContent = lens.includeIfContent;
  if (byContent && matchAny(file, byContent.paths)) {
    const content = text();
    return content != null && new RegExp(byContent.pattern, 'm').test(content);
  }
  return false;
}

/** CLAUDE.md and AGENTS.md at the root and in every folder above a changed file; a link and its target count once. */
function projectDocs(root, files) {
  const dirs = new Set(['.']);
  for (const file of files) {
    for (let dir = path.posix.dirname(file); dir !== '.'; dir = path.posix.dirname(dir)) dirs.add(dir);
  }
  const seen = new Set();
  const docs = [];
  for (const dir of [...dirs].sort()) {
    for (const name of ['AGENTS.md', 'CLAUDE.md']) {
      const abs = path.join(root, dir, name);
      if (!fs.existsSync(abs)) continue;
      const real = fs.realpathSync(abs);
      if (seen.has(real)) continue;
      seen.add(real);
      docs.push(path.posix.join(dir, name));
    }
  }
  return docs;
}

/** A skill of a plugin has a `plugin:` prefix and is loaded by name; a skill of the project is also a file here. */
const skillFile = (skill) => (skill.includes(':') ? null : `.claude/skills/${skill}/SKILL.md`);

function lensSources(root, lens, matched) {
  if (lens.skill) return [skillFile(lens.skill)].filter(Boolean);
  return [...(lens.docs ?? []), ...(lens.projectDocs ? projectDocs(root, matched) : [])];
}

function sharedHash(root, skillDir) {
  return [...criticalFiles(root, skillDir), path.join(skillDir, 'reviewer-prompt.md')]
    .map((file) => (fs.existsSync(file) ? sha(fs.readFileSync(file)) : 'absent'))
    .join(':');
}

/**
 * What the branch changes and which lens reviews which file. Cheap: no line
 * ranges, no checks. `key` identifies the reviewed content, so a rebase or an
 * amend that changes no file content keeps it.
 */
export function snapshot({ cwd = process.cwd(), base, routing, skillDir = SKILL_DIR } = {}) {
  const root = git(cwd, ['rev-parse', '--show-toplevel']).trim();
  routing ??= loadRouting(root, skillDir);
  const gitDir = git(root, ['rev-parse', '--absolute-git-dir']).trim();
  const baseRef = resolveBase(root, base ?? routing.base);
  const mergeBase = git(root, ['merge-base', 'HEAD', baseRef]).trim();
  const head = git(root, ['rev-parse', 'HEAD']).trim();

  const tracked = splitZ(git(root, ['diff', '--name-status', '--no-renames', '-z', mergeBase]));
  const entries = [];
  for (let i = 0; i + 1 < tracked.length; i += 2) {
    entries.push({ path: tracked[i + 1], status: tracked[i][0], untracked: false });
  }
  const untracked = splitZ(git(root, ['ls-files', '--others', '--exclude-standard', '-z']));
  for (const file of untracked) {
    if (!file.endsWith('/')) entries.push({ path: file, status: 'A', untracked: true });
  }

  const files = entries
    .filter((entry) => !matchAny(entry.path, routing.exclude))
    .sort((a, b) => a.path.localeCompare(b.path))
    .map((entry) => ({ ...entry, hash: hashEntry(root, entry) }));
  const byPath = new Map(files.map((file) => [file.path, file]));

  const dirty = new Set([
    ...splitZ(git(root, ['diff', '--name-only', '--no-renames', '-z', 'HEAD'])),
    ...untracked,
  ]);
  const uncommitted = files.filter((file) => dirty.has(file.path)).map((file) => file.path);

  const problems = [];
  const routed = new Set();
  const shared = sharedHash(root, skillDir);
  const groups = [];
  for (const group of routing.groups) {
    const lenses = [];
    for (const lens of group.lenses) {
      const matched = files
        .filter((file) => file.status !== 'D')
        .filter((file) => lensMatches(lens, file.path, () => readText(root, file.path)))
        .map((file) => file.path);
      if (matched.length === 0) continue;
      const sources = lensSources(root, lens, matched).filter((source) => {
        if (fs.existsSync(path.join(root, source))) return true;
        problems.push(`the review settings name ${source}, which does not exist`);
        return false;
      });
      if (lens.skill) for (const file of matched) routed.add(file);
      if (!lens.skill && sources.length === 0 && !lens.projectDocs) continue;
      lenses.push({
        name: lens.skill ?? lens.name ?? 'docs',
        kind: lens.skill ? 'skill' : 'docs',
        read: sources,
        files: matched,
      });
    }
    if (lenses.length === 0) continue;
    const groupFiles = [...new Set(lenses.flatMap((lens) => lens.files))].sort();
    const key = sha(
      JSON.stringify({
        id: group.id,
        shared,
        lenses: lenses.map((lens) => ({
          name: lens.name,
          sources: lens.read.map((source) => sha(fs.readFileSync(path.join(root, source)))),
          files: lens.files.map((file) => [file, byPath.get(file).status, byPath.get(file).hash]),
        })),
      }),
    );
    groups.push({ id: group.id, key, lenses, files: groupFiles });
  }

  const unroutedFiles = files
    .filter((file) => file.status !== 'D' && !routed.has(file.path))
    .map((file) => file.path);

  const skillsRoot = path.join(root, '.claude', 'skills');
  const known = new Set([
    ...routing.groups.flatMap((group) => group.lenses.map((lens) => lens.skill).filter(Boolean)),
    ...(routing.notReviewSkills ?? []),
  ]);
  const unroutedSkills = fs.existsSync(skillsRoot)
    ? fs
        .readdirSync(skillsRoot, { withFileTypes: true })
        .filter((dirent) => dirent.isDirectory())
        .filter((dirent) => fs.existsSync(path.join(skillsRoot, dirent.name, 'SKILL.md')))
        .map((dirent) => dirent.name)
        .filter((name) => !known.has(name))
        .sort()
    : [];

  const key = sha(
    JSON.stringify({
      files: files.map((file) => [file.path, file.status, file.hash]),
      groups: groups.map((group) => group.key),
    }),
  );

  return {
    key,
    root,
    stateDir: path.join(gitDir, 'pr-self-review'),
    base: baseRef,
    mergeBase,
    head,
    files,
    uncommitted,
    groups,
    unroutedFiles,
    unroutedSkills,
    problems,
  };
}

// ---------------------------------------------------------------- state

/** Where verdicts live: inside the git dir, so they are never committed. */
export function locateState(cwd = process.cwd()) {
  const gitDir = git(cwd, ['rev-parse', '--absolute-git-dir']).trim();
  return path.join(gitDir, 'pr-self-review');
}

export function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
}

export function writeJson(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`);
}

export const statePaths = (stateDir) => ({
  last: path.join(stateDir, 'last.json'),
  manifest: (key) => path.join(stateDir, `manifest-${key}.json`),
  verdict: (key) => path.join(stateDir, `verdict-${key}.json`),
  group: (groupKey) => path.join(stateDir, 'groups', `${groupKey}.json`),
});

export const PASSING = new Set(['PASS', 'PASS_WITH_WARNINGS']);
