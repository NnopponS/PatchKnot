import test from 'node:test'
import assert from 'node:assert/strict'
import { check, first, fixed, run, rows, schema } from '../src/core.mjs'
import { propose } from '../src/cli.mjs'
test('first draft fails six independent checks', () =>
  assert.equal(check(first).gates.filter((g) => !g.pass).length, 6))
test('corrected draft changes only menu and save', () => {
  assert.equal(check(fixed).pass, true)
  assert.deepEqual(check(fixed).changed, ['menu', 'save'])
})
test('pinning export blocks even a good change', () =>
  assert.equal(check(fixed, ['save']).pass, false))
test('unpinning cannot skip the reuse requirement', () =>
  assert.equal(check({ ...fixed, encoder: 'duplicate' }, []).pass, false))
test('private instruction in the accessible name fails', () =>
  assert.equal(check({ ...fixed, label: first.hint }).pass, false))
test('a wired action can still lose rows', () =>
  assert.equal(check({ ...fixed, data: 'clear' }, []).gates.at(-1).pass, false))
test('empty data produces header only', () =>
  run(fixed, [], (name, body) => assert.equal(body, 'time,value\r\n')))
test('download adapter receives a single ordered file', () => {
  const files = []
  run(fixed, rows, (...args) => files.push(args))
  assert.deepEqual(files, [
    ['readings.csv', 'time,value\r\n10:01,23.8\r\n10:02,24.2\r\n10:03,24.1\r\n'],
  ])
})
test('invalid proposals fail closed', () => {
  for (const p of [
    null,
    {},
    [fixed],
    { ...fixed, command: 'run' },
    { ...fixed, action: 'script' },
    { ...fixed, hint: 'a'.repeat(101) },
  ])
    assert.throws(() => check(p))
})
test('local adapter uses the expected request and response contract', async () => {
  const p = await propose('demo', async (url, options) => {
    assert.equal(url, 'http://127.0.0.1:11434/api/chat')
    assert.deepEqual(JSON.parse(options.body).format, schema)
    return Response.json({ message: { content: JSON.stringify(fixed) } })
  })
  assert.equal(check(p).pass, true)
})
test('non-OK model responses stop the run', async () =>
  assert.rejects(propose('demo', async () => new Response(null, { status: 500 }))))
test('model errors explain the next action', async () => {
  await assert.rejects(
    propose('missing', async () => new Response(null, { status: 404 })),
    /ollama list/,
  )
  await assert.rejects(
    propose('offline', async () => {
      throw Error('fetch failed')
    }),
    /Start Ollama/,
  )
  await assert.rejects(
    propose('garbled', async () => Response.json({})),
    /invalid proposal/,
  )
})
