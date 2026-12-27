import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parseMarkdown, parseTools } from '../src/frontmatter.mjs'

test('reads frontmatter with either line ending', () => {
  for (const eol of ['\n', '\r\n']) {
    assert.deepEqual(parseMarkdown(['---', 'name: a', '---', 'Hello'].join(eol)),
      { data: { name: 'a' }, body: 'Hello', warning: null })
  }
})
test('a file without frontmatter is all body', () => {
  assert.deepEqual(parseMarkdown('# Hi\n---\ntext'), { data: {}, body: '# Hi\n---\ntext', warning: null })
})
test('empty frontmatter gives no warning', () => {
  assert.deepEqual(parseMarkdown('---\n---\nHello'), { data: {}, body: 'Hello', warning: null })
})
test('broken frontmatter keeps the body and warns', () => {
  const result = parseMarkdown('---\nname: [broken\n---\nHello')
  assert.deepEqual([result.data, result.body], [{}, 'Hello'])
  assert.match(result.warning, /frontmatter/i)
})
test('frontmatter that is not a mapping warns', () => {
  const result = parseMarkdown('---\n- a\n---\nHello')
  assert.deepEqual(result.data, {})
  assert.match(result.warning, /frontmatter/i)
})
test('splits tools outside parentheses', () => {
  assert.deepEqual(parseTools('Read, Bash(git add:*) Grep'), ['Read', 'Bash(git add:*)', 'Grep'])
  assert.deepEqual(parseTools(['Read']), ['Read'])
  assert.deepEqual(parseTools(undefined), [])
})
test('a colon inside a plain value does not lose the metadata', () => {
  const result = parseMarkdown('---\nname: plans\ndescription: Reviews plans. Use when: the user asks\n  for zebra checks\nallowed-tools: [Read, Grep]\n---\nHello')
  assert.deepEqual(result, {
    data: { name: 'plans', description: 'Reviews plans. Use when: the user asks for zebra checks', 'allowed-tools': ['Read', 'Grep'] },
    body: 'Hello', warning: null })
})
test('one unreadable value keeps the others and warns', () => {
  const { data, warning } = parseMarkdown('---\nname: [broken\ndescription: Works\n---\n')
  assert.deepEqual(data, { description: 'Works' })
  assert.match(warning, /frontmatter/i)
})
