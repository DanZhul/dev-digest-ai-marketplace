import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, test } from 'node:test'
import { listFiles, readText } from '../src/files.mjs'

let root
const write = (file, content = 'x') => {
  mkdirSync(path.dirname(path.join(root, file)), { recursive: true })
  writeFileSync(path.join(root, file), content)
}
const link = (target, file) => {
  mkdirSync(path.dirname(path.join(root, file)), { recursive: true })
  symlinkSync(target, path.join(root, file))
}

beforeEach(() => {
  root = mkdtempSync(path.join(tmpdir(), 'catalog-files-'))
  write('README.md')
  write('plugins/a/skills/s/SKILL.md')
})
afterEach(() => rmSync(root, { recursive: true, force: true }))

test('skips tooling, dependencies, lock files, and env files', () => {
  for (const file of ['.git/x', 'node_modules/x/i.js', '.venv/x', 'vendor/x', 'dist/x', 'package-lock.json',
    'pnpm-lock.yaml', 'bun.lockb', 'yarn.lock', '.env', '.env.local', 'tools/catalog/src/a.mjs']) write(file)
  assert.deepEqual(listFiles(root), ['README.md', 'plugins/a/skills/s/SKILL.md'])
})

test('follows links inside the repository only', () => {
  link('../../a/skills/s', 'plugins/b/skills/s')
  link(tmpdir(), 'plugins/b/out')
  link('..', 'plugins/b/loop')
  link('missing', 'plugins/b/dangling')
  const files = listFiles(root)
  assert.ok(files.includes('plugins/b/skills/s/SKILL.md'))
  assert.ok(!files.some((f) => f.startsWith('plugins/b/out') || f.startsWith('plugins/b/loop')))
  assert.ok(!files.includes('plugins/b/dangling'))
})

test('ends when two directories link to each other', () => {
  link('../d', 'c/to-d')
  link('../c', 'd/to-c')
  write('c/one.md')
  assert.deepEqual(listFiles(root).filter((f) => /^[cd]\//.test(f)), ['c/one.md', 'd/to-c/one.md'])
})

test('a link does not reveal a skipped file', () => {
  write('.env', 'KEY=1')
  write('.git/config')
  link('.env', 'settings.txt')
  link('.git', 'history')
  assert.deepEqual(listFiles(root), ['README.md', 'plugins/a/skills/s/SKILL.md'])
})

test('reads text and skips large and binary files', () => {
  write('ok.txt', 'a'.repeat(204800))
  write('big.txt', 'a'.repeat(204801))
  write('image.png', Buffer.from([0x89, 0x50, 0, 1]))
  assert.equal(readText(root, 'ok.txt').text.length, 204800)
  assert.deepEqual(readText(root, 'big.txt'), { skipped: 'large' })
  assert.deepEqual(readText(root, 'image.png'), { skipped: 'binary' })
})
