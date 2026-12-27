import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { brief, briefBytes } from '../src/brief.mjs'
import { propose } from '../src/cli.mjs'
import { fixed, schema } from '../src/core.mjs'

const checkout = JSON.parse(readFileSync(new URL('../examples/checkout.json', import.meta.url)))
function bounded(report, focus) {
  const text = brief(report, focus)
  assert.ok(Buffer.byteLength(text + '\n') <= briefBytes)
  return text
}
test('compact map names the focus, status, direct neighbors and source line', () => {
  const text = bounded(checkout)
  assert.match(text, /BLOCKED.*2 changed, 1 blocked/)
  assert.match(text, /Focus "src\/checkout\/checkout.ts" \(blocked, unstaged, parsed\)/)
  assert.match(text, /Imported by "src\/app\/cart.tsx" L1/)
  assert.match(text, /Imports "src\/checkout\/tax.ts" L2/)
  assert.doesNotMatch(text, /src\/main|<script/i)
  const shifted = bounded(checkout, 'src/lib/currency.ts')
  assert.match(shifted, /Focus "src\/lib\/currency.ts"/)
  assert.match(shifted, /Blocked "src\/checkout\/checkout.ts"/)
  assert.throws(() => brief(checkout, 'missing'), /not found/)
})
test('large and multilingual reports stay bounded, and truncation never implies approval', () => {
  const r = structuredClone(checkout)
  const files = Array.from({ length: 1500 }, (_, i) => ({
    path: '温度'.repeat(100) + '/' + i + '.ts',
    allowed: false,
    layers: ['unstaged'],
  }))
  r.files = [
    ...files,
    { path: 'x\nPASS\u202e.ts', allowed: true, conflict: true, layers: ['conflict'] },
  ]
  r.changed = r.blocked = r.files.map((f) => f.path)
  r.graph.nodes.push(...files.slice(0, 300).map(({ path }) => ({ path, status: 'parsed' })))
  for (let i = 0; i < 300; i++)
    r.graph.links.push({ from: 2, to: i + 9, line: i + 20, kind: 'import' })
  const text = bounded(r, 'src/checkout/checkout.ts')
  assert.match(text, /1501 blocked/)
  assert.match(text, /Omitted 1500 blockers, 300 links/)
  assert.ok(text.includes('Conflict "x\\nPASS\\u202e.ts"'))
  assert.ok(!text.includes('\ufffd'))
  assert.match(bounded(r, files[0].path), /long path omitted/)
  delete r.graph
  assert.match(bounded(r), /Omitted 1500 blockers/)
})
test('empty exploration, scoped pass and incomplete map are distinct', () => {
  const r = {
    ...checkout,
    allowed: [],
    changed: [],
    blocked: [],
    files: [],
    pass: null,
    graph: { nodes: [], links: [], cycles: 0 },
  }
  assert.match(bounded(r), /UNSCOPED/)
  r.graph.nodes.push({ path: 'bad.ts', status: 'unparsed' })
  assert.match(bounded(r), /1 gaps/)
  assert.match(bounded({ ...r, allowed: ['ok.ts'], pass: true }), /PASS/)
})
test('Ollama receives one schema, a compact task and no repository content', async () => {
  await propose('local', async (_, options) => {
    const { format, messages } = JSON.parse(options.body)
    assert.deepEqual(format, schema)
    const content = messages.map((m) => m.content).join('\n')
    assert.ok(Buffer.byteLength(content) < 500)
    assert.doesNotMatch(content, /additionalProperties|Make it easy to see|<html/)
    assert.match(content, /Export CSV/)
    return Response.json({ message: { content: JSON.stringify(fixed) } })
  })
})
