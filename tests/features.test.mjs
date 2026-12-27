import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, rmSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname } from 'node:path'
import { project } from './project.mjs'

const demo = {
  'panel.tsx': [
    "import { commit as save } from './service.js'",
    'const note = "private instructions"',
    'export function Panel() {',
    '  const handle = () => save()',
    '  return <button onClick={handle}><span>Save order</span></button>',
    '}',
  ].join('\n'),
  'service.ts': "import format from './format'\nexport function commit() { return format() }",
  'format.ts': 'export default function normalize() { return 3 }',
  'service.test.ts': "import {commit} from './service'\ncommit()",
}
function json(run, ...args) {
  const r = run(...args, '--json')
  assert.equal(r.status, 0, r.stderr)
  return JSON.parse(r.stdout)
}
test('find follows a JSX action through local and imported bindings with a related test', (t) => {
  const { run } = project(t, demo)
  const r = run('find', 'SAVE order')
  assert.equal(r.status, 0, r.stderr)
  assert.match(r.stdout, /onClick "Save order".+"panel.tsx":5/)
  assert.match(
    r.stdout,
    /handle.*panel.tsx.*4[\s\S]*commit.*service.ts.*2[\s\S]*normalize.*format.ts.*1/,
  )
  assert.match(r.stdout, /Test "service.test.ts"/)
  assert.doesNotMatch(r.stdout, /private instructions/)
  assert.deepEqual(json(run, 'find', 'save order').matches[0].calls, [
    { name: 'handle', path: 'panel.tsx', line: 4, at: 5 },
  ])
  assert.equal(json(run, 'find', 'no result').matches.length, 0)
  assert.equal(json(run, 'find', 'normalize').matches[0].name, 'normalize')
  assert.equal(run('find', 'a', 'b').status, 2)
  assert.equal(run('find', '--brief', '--json').status, 2)
})
test('feature indexing is opt-in and shares the original map and scope verdict', (t) => {
  const { run, write } = project(t, demo)
  assert.equal(run('init', 'format.ts').status, 0)
  const normal = json(run, 'map')
  assert.ok(!normal.graph.features)
  assert.doesNotMatch(JSON.stringify(normal), /handle|Save order/)
  const indexed = json(run, 'map', '--features')
  const features = indexed.graph.features
  delete indexed.graph.features
  assert.deepEqual(indexed, normal)
  assert.equal(features.items.find((x) => x.event).name, 'Save order')
  assert.doesNotMatch(JSON.stringify(features), /private instructions/)
  write('panel.tsx', demo['panel.tsx'] + '\n')
  const r = run('review', '--map', '--features', '--no-open')
  assert.equal(r.status, 1, r.stderr)
  const path = fileURLToPath(r.stdout.trim().split('\n').at(-1))
  t.after(() => rmSync(dirname(path), { recursive: true, force: true }))
  assert.match(readFileSync(path, 'utf8'), /Save order/)
  assert.match(run('find', 'Save order').stdout, /1 blocked/)
  assert.equal(run('check', '--features').status, 2)
  assert.equal(run('review', '--features', '--no-open').status, 2)
})
test('actions respect shadowed parameters, unbound props, recursion and aliases', (t) => {
  const { run } = project(t, {
    'ui.jsx': [
      "import {save} from './x'",
      "import * as api from './barrel'",
      'function Panel({ save }) { return <button onClick={save}>Local</button> }',
      'function Wrapper(){const act=()=>api.reset();return <a onClick={act} aria-label="Reset now">0</a>}',
      'export const Card=()=> <button onClick={()=>save()}>Global</button>',
      'const H=()=> <input onChange={e=>save(e)} aria-label="Change quantity"/>',
    ].join('\n'),
    'x.js': 'export function save(){ save() }',
    'barrel.js': "export { save as reset } from './x'",
  })
  const items = json(run, 'map', '--features').graph.features.items
  const get = (name) => items.find((i) => i.name === name)
  assert.equal(get('Local').calls.length, 0)
  assert.equal(get('Local').unknown, 1)
  for (const name of ['act', 'Global', 'Change quantity'])
    assert.equal(items[get(name).calls[0].to], get('save'))
  assert.equal(items[get('Reset now').calls[0].to], get('act'))
  assert.ok(Buffer.byteLength(run('find', 'Global').stdout) <= 768)
})
test('issue search finds evidence for empty and placeholder handlers, independent of Git approval', (t) => {
  const { run, write } = project(t, { 'old.js': 'function old(){}', 'ui.tsx': '' })
  assert.equal(run('init', 'ui.tsx').status, 0)
  const updated = [
    'function future_implement(){ return 42 }',
    'const x=<button onClick={future_implement}>Later</button>',
    'const y=<button onClick={()=>{/* pending */}}>Confirm</button>',
    'const cancel=()=>{throw new Error("Not implemented")}',
    'document.getElementById("back").addEventListener("click",cancel)',
    'const done=()=>"todo"',
    'const z=<a onClick={null}>Direct</a>',
    'const normal=()=>{console.log("Not implemented")}',
  ].join('\n')
  write('ui.tsx', updated)
  const r = run('find', '--issues', '--changed', '--json')
  assert.equal(r.status, 1, r.stderr)
  assert.deepEqual(
    JSON.parse(r.stdout)
      .matches.map((x) => x.name)
      .sort(),
    ['Confirm', 'Direct', 'cancel', 'future_implement'],
  )
  assert.match(run('find', 'back').stdout, /cancel.*Not implemented/)
  assert.equal(run('check').status, 0)
  write('ui.tsx', 'function fixed(){return 1}')
  assert.equal(run('find', '--issues', '--changed').status, 0)
  assert.equal(run('find', '--issues').status, 1)
})
test('DOM events and Unicode briefs stay bounded and expose incomplete scans', (t) => {
  const { run } = project(t, {
    'main.js': "const saveNow=()=>1;\n$('download').onclick=saveNow",
    'bad.js': 'function()',
    'x.tsx': Array.from(
      { length: 80 },
      (_, i) => 'const b' + i + '=<button onClick={()=>{}} aria-label="温度' + i + '"/>',
    ).join('\n'),
  })
  const r = run('find', '温度')
  assert.equal(r.status, 0, r.stderr)
  assert.match(r.stdout, /80 matches/)
  assert.match(r.stdout, /Omitted/)
  assert.match(r.stdout, /1 gap/)
  assert.ok(Buffer.byteLength(r.stdout) <= 768)
  assert.doesNotMatch(r.stdout, /\ufffd/)
  assert.equal(run('find', '--issues', 'absent').status, 2)
  assert.match(run('find', 'download').stdout, /saveNow/)
})

test('detects an implemented stub even when its name contains no draft keyword', (t) => {
  const { run, git, write } = project(t, {
    'pricing.js': 'export function orchid(x){ /* decide later */ }\nexport const tax = x => x * 2',
    'buy.jsx':
      'import {orchid} from "./pricing"\nconst buy = <button onClick={orchid}>Pay</button>',
  })
  assert.equal(run('init', 'pricing.js').status, 0)
  write(
    'pricing.js',
    'export function orchid(x){return x.total + 12}\nexport const tax = x => x * 3',
  )
  git('commit', '-qam', 'finish code but keep the name')
  const r = run('find', '--changed', '--issues', '--json')
  assert.equal(r.status, 1, r.stderr)
  const { matches } = JSON.parse(r.stdout)
  assert.equal(matches.length, 1)
  assert.equal(matches[0].name, 'orchid')
  assert.equal(matches[0].issue, 'Same name after stub')
  assert.equal(matches[0].baseLine, 1)
  assert.equal(matches[0].callers[0].name, 'Pay')
  assert.match(run('find', '--issues').stdout, /orchid[\s\S]*Pay/)
  assert.equal(run('check').status, 0)
  write('pricing.js', 'export function calculateTotal(x){return x.total + 12}')
  assert.equal(run('find', '--issues').status, 0)
})
test('groups duplicate bodies with different names and identifies version siblings and real callers', (t) => {
  const { run, write } = project(t, {
    'bill.js': 'export function reconcile(sum){const item=sum * 3;return Math.round(item + 1)}',
  })
  write(
    'action.jsx',
    [
      'function loadCart(){return sessionStorage.getItem("cart")}',
      'function loadCartV2(){return window.name}',
      'function lucy(num){const val=num*3; return Math.round(val+1)}',
      'function unrelated(num){const val=num*3; return Math.round(val+2)}',
      'function downloadLaterTemp(){return 13}',
      'function jsonTemplate(){return 17}',
      'function formatV2(){return 3}',
      'const b=<button onClick={lucy}>Update</button>',
    ].join('\n'),
  )
  const raw = run('find', '--issues', '--changed', '--json')
  assert.equal(raw.status, 1, raw.stderr)
  const { matches } = JSON.parse(raw.stdout)
  const byName = Object.fromEntries(matches.map((m) => [m.name, m]))
  assert.deepEqual(Object.keys(byName).sort(), ['downloadLaterTemp', 'loadCartV2', 'lucy'])
  assert.equal(byName.lucy.related.name, 'reconcile')
  assert.equal(byName.lucy.callers[0].name, 'Update')
  assert.equal(byName.loadCartV2.related.name, 'loadCart')
  assert.match(run('find', '--issues', 'lucy').stdout, /lucy[\s\S]*reconcile[\s\S]*Update/)
  assert.doesNotMatch(raw.stdout, /Math.round|return sessionStorage|signature/)
})

test('terms inside diagnostic names are not evidence of a temporary implementation', (t) => {
  const { run } = project(t, {
    'helpers.js': [
      'function isStub(x){return x==null}',
      'function readPlaceholder(element){return element.placeholder}',
      'function inspectTemporaryName(symbol){return symbol.name}',
      'function findTodo(items){return items[0]}',
      'function baseStub(x){return x.body}',
    ].join('\n'),
    'older.js': 'const =',
  })
  assert.deepEqual(json(run, 'find', '--issues', '--changed').matches, [])
  const fullScan = run('find', '--issues', '--json')
  assert.equal(fullScan.status, 2)
  assert.deepEqual(JSON.parse(fullScan.stdout).matches, [])
})

test('the offline example uses the same feature extraction as a real Git project', (t) => {
  const { before, files } = JSON.parse(
    readFileSync(new URL('../examples/checkout-source.json', import.meta.url), 'utf8'),
  )
  const { run, write } = project(t, { ...files, ...before })
  for (const path of Object.keys(before)) write(path, files[path])
  const recorded = JSON.parse(
    readFileSync(new URL('../examples/Repository.html', import.meta.url), 'utf8').match(
      /<script id="data" type="application\/json">([\s\S]*?)<\/script>/,
    )[1],
  )
  const { graph } = json(run, 'map', '--features')
  const shape = (g) =>
    g.features.items
      .map((i) => [
        i.name,
        i.line,
        i.issue,
        i.baseLine,
        i.calls.map((c) => g.features.items[c.to].name),
      ])
      .sort()
  assert.deepEqual(graph.nodes, recorded.graph.nodes)
  assert.deepEqual(
    graph.links.map((l) => [l.from, l.to, l.line, l.kind]).sort(),
    recorded.graph.links.map((l) => [l.from, l.to, l.line, l.kind]).sort(),
  )
  assert.deepEqual(shape(graph), shape(recorded.graph))
  assert.equal(graph.features.historyGaps.length, 0)
})
