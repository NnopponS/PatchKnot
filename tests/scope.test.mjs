import { execFileSync } from 'node:child_process'
import { mkdtempSync, writeFileSync, rmSync, renameSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import assert from 'node:assert/strict'
import { reviewScope } from '../src/scope.mjs'

function repo(t) {
  const dir = mkdtempSync(join(tmpdir(), 'patchknot-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const git = (...args) => execFileSync('git', args, { cwd: dir })
  const write = (file, value) => writeFileSync(join(dir, file), value)
  git('init', '-q')
  write('menu.js', 'a')
  write('locked file.js', 'b')
  git('add', '.')
  git('-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', 'commit', '-qm', 'baseline')
  return { git, write, dir, run: () => reviewScope(['menu.js'], dir) }
}
test('only approved changes pass', (t) => {
  const { write, run } = repo(t)
  write('menu.js', 'new')
  assert.equal(run().pass, true)
  write('locked file.js', 'edited')
  assert.deepEqual(run().blocked, ['locked file.js'])
})
test('both sides of a staged rename and new files count', (t) => {
  const { dir, git, write, run } = repo(t)
  renameSync(join(dir, 'locked file.js'), join(dir, 'other.js'))
  git('add', '-A')
  write('new.js', 'hello')
  assert.deepEqual(run().blocked, ['locked file.js', 'new.js', 'other.js'])
})
test('staged edits remain visible after working copy restoration', (t) => {
  const { write, git, run } = repo(t)
  write('locked file.js', 'changed')
  git('add', '.')
  write('locked file.js', 'b')
  assert.equal(run().pass, false)
})
test('invalid approvals fail', () => {
  for (const paths of [[], ['../file'], ['/root'], ['./test']])
    assert.throws(() => reviewScope(paths))
})
test(
  'non-UTF8 paths stay blocked without masking other files',
  { skip: process.platform !== 'linux' },
  (t) => {
    const { dir, write, git, run } = repo(t)
    write('menu.js', 'edited')
    write('locked file.js', 'outside')
    const raw = Buffer.from([0x61, 0xff])
    writeFileSync(Buffer.concat([Buffer.from(dir + '/'), raw]), 'x')
    const r = run()
    assert.equal(r.pass, false)
    assert.deepEqual(r.blocked, ['/!bytes/61ff', 'locked file.js'])
    assert.deepEqual(r.files.find((f) => f.pathBytes).layers, ['untracked'])
    assert.equal(r.files.find((f) => f.path === 'menu.js').allowed, true)
    git('add', '-A')
    const staged = run().files.find((f) => f.pathBytes)
    assert.deepEqual(staged.layers, ['staged'])
    assert.deepEqual(Buffer.from(staged.pathBytes, 'hex'), raw)
  },
)
