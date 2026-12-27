import assert from 'node:assert/strict'
import { test } from 'node:test'
import { redactJson } from '../src/redact.mjs'

test('hides literal env and header values at any depth and keeps references', () => {
  const { text } = redactJson(JSON.stringify({ mcpServers: { db: {
    command: 'run', env: { KEY: 'sekret', HOST: '${DB_HOST}' }, headers: { Authorization: 'Bearer abc' } } } }))
  assert.deepEqual(JSON.parse(text).mcpServers.db, {
    command: 'run', env: { KEY: '***', HOST: '${DB_HOST}' }, headers: { Authorization: '***' } })
})
test('a value mixing text and a reference is hidden', () => {
  assert.ok(!redactJson('{"env":{"A":"abc${B}"}}').text.includes('abc'))
  assert.ok(!redactJson('{"env":{"A":"${B:-abc}"}}').text.includes('abc'))
})
test('hides values that are not strings', () => {
  assert.deepEqual(JSON.parse(redactJson('{"env":{"A":1234,"B":["x"],"C":{"D":"y"}},"headers":"z"}').text),
    { env: { A: '***', B: ['***'], C: { D: '***' } }, headers: '***' })
})
test('hides a value repeated under the same name', () => {
  assert.ok(!redactJson('{"env":{"A":"abc","A":"${B}"}}').text.includes('abc'))
})
test('leaves JSON without env or headers byte for byte', () => {
  assert.equal(redactJson('{ "a":1 }').text, '{ "a":1 }')
})
test('reports invalid JSON', () => assert.ok(redactJson('{bad').error))
