import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildGraph } from '../src/graph.mjs'
import { readScope } from '../src/scope.mjs'

const cli = fileURLToPath(new URL('../cli.mjs', import.meta.url))
function project(t, files = {}) {
  const root = mkdtempSync(join(tmpdir(), 'pk graph '))
  const cwd = join(root, 'work')
  mkdirSync(cwd)
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const write = (name, body) => {
    const path = join(cwd, name)
    mkdirSync(dirname(path), { recursive: true })
    writeFileSync(path, body)
    return path
  }
  const git = (...args) =>
    execFileSync(
      'git',
      ['-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', ...args],
      { cwd, encoding: 'utf8' },
    ).trim()
  for (const [path, contents] of Object.entries(files)) write(path, contents)
  git('init', '-q')
  git('add', '.')
  git('commit', '--allow-empty', '-qm', 'baseline')
  const run = (...args) => spawnSync(process.execPath, [cli, ...args], { cwd, encoding: 'utf8' })
  const snapshot = () => buildGraph(readScope(cwd, { allowMissing: true }), cwd)
  return { cwd, write, git, run, snapshot }
}
test('maps literal relative links with line evidence and keeps source private', (t) => {
  const { snapshot } = project(t, {
    'src/app.tsx': [
      "import type {Props} from './types.js'",
      "export {ui} from './ui'",
      "const next=()=>import('../worker.mjs')",
      "const data = require('./values.json')",
      "import './theme.css'",
      "import './missing'",
      "import 'react'",
      "import dynamic from '@/lib'",
      'const text="require(\'./unrelated\')"',
      "// import './unrelated'",
      'const example=<div>secret-value</div>',
      'require(variable)',
    ].join('\n'),
    'src/types.ts': 'export type Props={label:string}',
    'src/ui/index.tsx': 'export const ui = <header/>',
    'src/values.json': '{}',
    'src/theme.css': '',
    'src/unrelated.js': '',
    'worker.mjs': "throw Error('never execute source')",
  })
  const graph = snapshot()
  assert.deepEqual(
    graph.links.map((l) => [graph.nodes[l.to].path, l.kind, l.line]),
    [
      ['src/types.ts', 'type', 1],
      ['src/ui/index.tsx', 're-export', 2],
      ['worker.mjs', 'dynamic', 3],
      ['src/values.json', 'require', 4],
      ['src/theme.css', 'import', 5],
    ],
  )
  assert.equal(graph.nodes.find((n) => n.path === 'src/app.tsx').unresolved, 1)
  assert.doesNotMatch(JSON.stringify(graph), /secret-value|never execute/)
})
test('marks cycles without including files outside the loop and deduplicates edges', (t) => {
  const { snapshot } = project(t, {
    'a.js': "import './b'; require('./b')",
    'b.js': "export * from './a'; import './c'",
    'c.js': "import './c'",
    'start.js': "import './b'",
  })
  const { cycles, nodes, links } = snapshot()
  assert.equal(cycles, 2)
  assert.equal(links.length, 5)
  assert.ok(nodes[0].cycle && nodes[0].cycle === nodes[1].cycle)
  assert.notEqual(nodes[2].cycle, nodes[1].cycle)
  assert.equal(nodes[3].cycle, undefined)
})
test('working tree inventory includes changes and diagnoses missing, broken, large and ignored files', (t) => {
  const { snapshot, write, cwd } = project(t, {
    'invalid.ts': 'const =',
    'removed.js': '',
    '.gitignore': 'ignored.js\n',
    'oversize.js': ' '.repeat(1048577),
  })
  write('ignored.js', '')
  write('untracked.ts', "import './ignored'; import './invalid'")
  rmSync(join(cwd, 'removed.js'))
  const { nodes, links } = snapshot()
  const get = (path) => nodes.find((n) => n.path === path)
  assert.equal(get('invalid.ts').status, 'unparsed')
  assert.equal(get('oversize.js').status, 'oversize')
  assert.equal(get('removed.js').status, 'missing')
  assert.equal(get('ignored.js'), undefined)
  assert.equal(get('untracked.ts').unresolved, 1)
  assert.equal(links.length, 1)
})
test('does not scan through symlinks', { skip: process.platform === 'win32' }, (t) => {
  const { write, cwd, snapshot } = project(t, { 'other.ts': '' })
  symlinkSync(write('../outside.ts', "import './other'"), join(cwd, 'alias.ts'))
  const { nodes, links } = snapshot()
  assert.equal(nodes.find((n) => n.path === 'alias.ts').status, 'symlink')
  assert.equal(links.length, 0)
})
test('unscoped mapping never implies approval, even with edits', (t) => {
  const { run, write, git } = project(t)
  assert.equal(JSON.parse(run('map', '--json').stdout).graph.nodes.length, 0)
  write('untracked.ts', 'const n=2')
  const res = run('map', '--json')
  assert.equal(res.status, 0, res.stderr)
  const map = JSON.parse(res.stdout)
  assert.equal(map.pass, null)
  assert.equal(map.files[0].allowed, null)
  assert.equal(run('review', '--map', '--no-open').status, 2)
  assert.equal(run('check', '--map').status, 2)
  assert.equal(git('status', '--porcelain'), '?? untracked.ts')
})
test('scoped map and one-off draft preserve the Git verdict and never silently replace a task', (t) => {
  const { run, write, git } = project(t, { 'one.ts': '', 'two.ts': '' })
  const base = git('rev-parse', 'HEAD')
  const file = write('../draft.json', JSON.stringify({ version: 1, base, allowed: ['one.ts'] }))
  assert.equal(run('init', '--from', file).status, 0)
  assert.equal(run('init', '--from', file).status, 2)
  assert.equal(run('init', '--from', file, 'two.ts').status, 2)
  write('two.ts', 'const privateMarker=24')
  git('add', 'two.ts')
  const mapped = run('map', '--json')
  assert.equal(mapped.status, 1, mapped.stderr)
  const { graph, ...review } = JSON.parse(mapped.stdout)
  assert.deepEqual(review, JSON.parse(run('check', '--json').stdout))
  assert.equal(graph.nodes.length, 2)
  const html = run('review', '--map', '--no-open')
  assert.equal(html.status, 1, html.stderr)
  const page = fileURLToPath(html.stdout.trim().split('\n').at(-1))
  t.after(() => rmSync(dirname(page), { recursive: true, force: true }))
  assert.doesNotMatch(readFileSync(page, 'utf8'), /privateMarker/)
  write('../draft.json', JSON.stringify({ version: 1, base, allowed: ['two.ts'] }))
  assert.equal(run('map', '--scope', file, '--json').status, 0)
  assert.equal(run('check', '--scope', file).status, 0)
  assert.equal(run('check', '--scope', file, '--allow', 'one.ts').status, 2)
  assert.equal(run('check').status, 1)
  git('commit', '-qm', 'another commit')
  assert.equal(run('init', '--replace', '--from', file).status, 2)
  assert.equal(run('check', '--scope', file).status, 0)
  assert.equal(run('check').status, 1)
})
test('rejects missing and malformed scope files instead of dropping to exploration mode', (t) => {
  const { run, write, git } = project(t)
  const path = write('../draft.json', '{')
  assert.equal(run('map', '--scope', path).status, 2)
  assert.equal(run('map', '--scope', path + '.missing').status, 2)
  write(
    '../draft.json',
    JSON.stringify({ version: 1, base: git('rev-parse', 'HEAD'), allowed: ['../secret.ts'] }),
  )
  assert.equal(run('map', '--scope', path).status, 2)
  assert.equal(run('init', '--from', path).status, 2)
})
