import { execFileSync, spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildGraph } from '../src/graph.mjs'
import { readScope } from '../src/scope.mjs'

const cli = fileURLToPath(new URL('../cli.mjs', import.meta.url))
export function project(t, files = {}) {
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
