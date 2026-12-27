import { test } from 'node:test'
import { strict as assert } from 'node:assert'
import { spawnSync, execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { reportPage } from '../src/report.mjs'

const cliPath = fileURLToPath(new URL('../cli.mjs', import.meta.url))
function cli(cwd, ...args) {
  return spawnSync(process.execPath, [cliPath, ...args], { cwd, encoding: 'utf8' })
}
function fixture(t) {
  const cwd = mkdtempSync(join(tmpdir(), 'pk trial '))
  t.after(() => rmSync(cwd, { recursive: true, force: true }))
  const git = (...args) =>
    execFileSync('git', ['-c', 'user.name=Test', '-c', 'user.email=t@example.invalid', ...args], {
      cwd,
      encoding: 'utf8',
    })
  const write = (path, body) => writeFileSync(join(cwd, path), body)
  git('init', '-q', '-b', 'main')
  write('room.ts', 'saved')
  write('ui.ts', 'before')
  write('.gitignore', '*.log\n')
  git('add', '.')
  git('commit', '-qm', 'start')
  return { cwd, git, write, run: (...args) => cli(cwd, ...args) }
}
test('help, version, CLI errors and standalone demos', () => {
  assert.match(cli(tmpdir()).stdout, /patchknot init/)
  assert.equal(
    cli(tmpdir(), '-v').stdout.trim(),
    JSON.parse(readFileSync(new URL('../package.json', import.meta.url))).version,
  )
  assert.equal(cli(tmpdir(), 'misspelled').status, 2)
  for (const example of [[], ['csv'], ['map']]) {
    const out = cli(tmpdir(), 'demo', ...example, '--no-open')
    assert.equal(out.status, 0, out.stderr)
    assert.ok(existsSync(fileURLToPath(out.stdout.trim())))
  }
})
test('saved scopes survive commits and leave no tracked state', (t) => {
  const { run, write, git } = fixture(t)
  const base = git('rev-parse', 'HEAD').trim()
  assert.equal(run('check').status, 2)
  assert.equal(run('init', 'ui.ts').status, 0)
  assert.equal(git('status', '--porcelain'), '')
  assert.equal(run('init', 'room.ts').status, 2)
  write('ui.ts', 'after')
  assert.equal(run('check').status, 0)
  write('room.ts', 'unrelated')
  git('commit', '-qam', 'agent edits')
  const result = run('check', '--json')
  assert.equal(result.status, 1)
  const report = JSON.parse(result.stdout)
  assert.equal(report.base, base)
  assert.deepEqual(report.blocked, ['room.ts'])
  assert.deepEqual(report.files[0].layers, ['committed'])
  assert.equal(run('init', '--replace', 'room.ts').status, 0)
  assert.equal(run('check').status, 0)
})
test('dirty worktree rejects saved setup but supports explicit paths', (t) => {
  const { run, write } = fixture(t)
  write('new file', 'x')
  write('ignored.log', 'x')
  assert.equal(run('init', 'new file').status, 2)
  assert.equal(run('check', '--allow', 'new file').status, 0)
  assert.equal(run('check', '--allow', 'ui.ts').status, 1)
  assert.equal(run('check', '--base', 'HEAD').status, 2)
  assert.equal(run('check', '--base', 'invalid-rev', '--allow', 'ui.ts').status, 2)
  assert.equal(run('check', '--allow', 'new file', '--allow', 'ui.ts', '--base', 'HEAD').status, 0)
})
test('a committed edit remains visible despite staged restoration', (t) => {
  const { run, git, write } = fixture(t)
  write('room.ts', 'changed')
  git('commit', '-qam', 'first')
  write('room.ts', 'saved')
  git('add', 'room.ts')
  const result = run('check', '--base', 'HEAD~1', '--allow', 'ui.ts', '--json')
  assert.equal(result.status, 1)
  assert.deepEqual(JSON.parse(result.stdout).files[0].layers, ['committed', 'staged'])
})
test('conflicts fail even on allowed paths', (t) => {
  const { run, git, write } = fixture(t)
  git('checkout', '-qb', 'topic')
  write('room.ts', 'topic')
  git('commit', '-qam', 'topic')
  git('checkout', '-q', 'main')
  write('room.ts', 'main')
  git('commit', '-qam', 'main')
  assert.throws(() => git('merge', 'topic'))
  const result = run('check', '--allow', 'room.ts', '--json')
  assert.equal(result.status, 1)
  assert.equal(JSON.parse(result.stdout).files[0].conflict, true)
})
test('HTML output is outside the worktree and contains paths without contents', (t) => {
  const { run, write, cwd } = fixture(t)
  write('other.txt', 'content never displayed')
  const result = run('review', '--allow', 'ui.ts', '--no-open')
  assert.equal(result.status, 1, result.stderr)
  const path = fileURLToPath(result.stdout.trim().split('\n').at(-1))
  assert.ok(!path.startsWith(cwd))
  const html = readFileSync(path, 'utf8')
  assert.ok(html.includes('other.txt'))
  assert.ok(!html.includes('content never displayed'))
  rmSync(dirname(path), { recursive: true, force: true })
})
test('HTML data cannot break out of its script tag', async () => {
  const sample = '</script><b>test</b>'
  const html = await reportPage({ allowed: [sample] })
  assert.ok(!html.includes(sample))
  const data = html.match(/<script id="data" type="application\/json">([^<]+)<\/script>/)
  assert.deepEqual(JSON.parse(data[1]).allowed, [sample])
})
test('CLI fails outside Git and rejects extra arguments', () => {
  assert.equal(cli(tmpdir(), 'check', '--allow', 'x').status, 2)
  assert.equal(cli(tmpdir(), 'check', '--json', 'oops').status, 2)
  assert.equal(cli(tmpdir(), 'first').status, 1)
  assert.equal(cli(tmpdir(), 'fixed').status, 0)
})
test('dash-prefixed paths use a separator for init and an equals sign for --allow', (t) => {
  const { run, write } = fixture(t)
  assert.equal(run('init', '--', '--name.ts').status, 0)
  write('--name.ts', 'ok')
  assert.equal(run('check').status, 0)
  assert.equal(run('check', '--allow=--name.ts').status, 0)
})
test('brief mode preserves exit status and emits only a bounded handoff', (t) => {
  const { run, write } = fixture(t)
  write('room.ts', "import './ui'; const privateValue=12")
  const blocked = run('check', '--allow', 'ui.ts', '--brief')
  assert.equal(blocked.status, 1)
  assert.match(blocked.stdout, /Blocked "room.ts"/)
  assert.equal(run('check', '--allow', 'room.ts', '--brief').status, 0)
  const mapped = run('map', '--focus', 'ui.ts', '--brief')
  assert.equal(mapped.status, 0, mapped.stderr)
  assert.match(mapped.stdout, /UNSCOPED/)
  assert.match(mapped.stdout, /Imported by "room.ts" L1/)
  assert.doesNotMatch(mapped.stdout, /file:\/\/|privateValue/)
  assert.equal(run('map', '--allow', 'ui.ts', '--brief').status, 1)
  assert.equal(run('map', '--brief', '--json').status, 2)
  assert.equal(run('map', '--brief', '--focus', 'no.ts').status, 2)
  assert.equal(run('map', '--focus', 'ui.ts').status, 2)
})
