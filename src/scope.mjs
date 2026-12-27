import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync, mkdirSync, renameSync, unlinkSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { resolve, join } from 'node:path'

export function validatePaths(allowed) {
  if (
    !Array.isArray(allowed) ||
    !allowed.length ||
    allowed.some(
      (path) =>
        typeof path !== 'string' ||
        !path ||
        /^[A-Za-z]:/.test(path) ||
        path.includes('\\') ||
        path.includes('\0') ||
        path.split('/').some((part) => ['', '.', '..', '.git'].includes(part)),
    )
  )
    throw Error(
      'Provide exact repository-relative paths, such as src/menu.ts. Use forward slashes.',
    )
  return [...new Set(allowed)].sort()
}

function repository(cwd) {
  const execute = (args, input) => {
    let data
    try {
      data = execFileSync('git', ['-C', resolve(cwd), ...args], {
        maxBuffer: 32 * 1024 * 1024,
        input,
        stdio: ['pipe', 'pipe', 'pipe'],
        env: { ...process.env, GIT_OPTIONAL_LOCKS: '0', GIT_TERMINAL_PROMPT: '0' },
      })
    } catch (err) {
      if (err.code === 'ENOENT') throw Error('Git is required. Install Git and try again.')
      if (err.code === 'ENOBUFS') throw Error('Git output exceeds 32 MiB. Review a smaller change.')
      throw Error(err.stderr?.toString().trim() || 'Git failed.')
    }
    return data
  }
  const raw = (...args) => execute(args)
  const git = (...args) =>
    new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(raw(...args))
  if (
    git('rev-parse', '--is-inside-work-tree').trim() !== 'true' ||
    git('rev-parse', '--show-prefix').replace(/\r?\n$/, '') !== ''
  )
    throw Error('Run PatchKnot at the root of a Git working tree.')
  const commit = (ref) => {
    if (typeof ref !== 'string' || !ref || ref.startsWith('-') || ref.includes('\0'))
      throw Error('Invalid base revision.')
    try {
      return git('rev-parse', '--verify', '--end-of-options', ref + '^{commit}').trim()
    } catch {
      throw Error(
        'Cannot resolve the base commit. Use an existing revision in a repository with at least one commit.',
      )
    }
  }
  const dir = join(git('rev-parse', '--absolute-git-dir').replace(/\r?\n$/, ''), 'patchknot')
  return { paths: (...args) => records(raw(...args)), commit, dir, execute }
}

const bytePrefix = '/!bytes/'
function records(output) {
  const paths = []
  const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true })
  let from = 0
  while (from < output.length) {
    const end = output.indexOf(0, from)
    if (end < 0) throw Error('Incomplete Git output.')
    const bytes = output.subarray(from, end)
    try {
      paths.push(decoder.decode(bytes))
    } catch {
      // A leading slash cannot collide with a repository-relative Git path.
      paths.push(bytePrefix + bytes.toString('hex'))
    }
    from = end + 1
  }
  return paths
}

function collect(repo, allowed, baseRef) {
  const { paths, commit } = repo
  const head = commit('HEAD')
  const base = baseRef ? commit(baseRef) : head
  const changes = new Map()
  function add(path, layer) {
    if (!changes.has(path)) changes.set(path, [])
    changes.get(path).push(layer)
  }
  const options = [
    '--no-ext-diff',
    '--no-textconv',
    '--no-renames',
    '--name-only',
    '-z',
    '--ignore-submodules=none',
  ]
  function diff(layer, ...args) {
    for (const path of paths('diff', ...options, ...args, '--')) add(path, layer)
  }
  if (base !== head) diff('committed', base, head)
  diff('staged', '--cached', head)
  diff('unstaged')
  for (const path of paths('ls-files', '--others', '--exclude-standard', '-z'))
    add(path, 'untracked')
  const conflicts = new Set(paths('diff', '--name-only', '-z', '--diff-filter=U', '--'))
  for (const path of conflicts) add(path, 'conflict')
  if (commit('HEAD') !== head) throw Error('HEAD changed during review. Run the check again.')
  const approved = new Set(allowed)
  const changed = [...changes.keys()].sort()
  const files = changed.map((path) => ({
    path,
    layers: changes.get(path),
    allowed: approved.has(path),
    conflict: conflicts.has(path),
    ...(path.startsWith(bytePrefix) ? { pathBytes: path.slice(bytePrefix.length) } : {}),
  }))
  const blocked = files.filter((file) => !file.allowed || file.conflict).map((file) => file.path)
  return { base, head, allowed, changed, blocked, files, pass: blocked.length === 0 }
}

export function reviewScope(allowed, cwd = process.cwd(), base) {
  return collect(repository(cwd), validatePaths(allowed), base)
}

export function saveScope(paths, { cwd = process.cwd(), replace = false, expectedHead } = {}) {
  const allowed = validatePaths(paths)
  const repo = repository(cwd)
  const report = collect(repo, allowed)
  if (expectedHead && expectedHead !== report.head)
    throw Error('The draft base differs from HEAD. Generate a new map before saving a task.')
  if (report.changed.length)
    throw Error(
      'Start from a clean working tree. For existing edits use patchknot check --allow <file>.',
    )
  const scope = { version: 1, base: report.head, allowed }
  mkdirSync(repo.dir, { recursive: true, mode: 0o700 })
  const target = join(repo.dir, 'scope.json')
  const tmp = replace ? join(repo.dir, randomUUID() + '.tmp') : target
  try {
    writeFileSync(tmp, JSON.stringify(scope, null, 2) + '\n', { flag: 'wx', mode: 0o600 })
    if (replace) renameSync(tmp, target)
  } catch (error) {
    if (replace && error.code !== 'EEXIST')
      try {
        unlinkSync(tmp)
      } catch {}
    if (error.code === 'EEXIST')
      throw Error('A saved scope already exists. Use init --replace to start a new task.')
    throw error
  }
  return scope
}

export function loadScopeFile(file) {
  let saved
  try {
    saved = JSON.parse(readFileSync(file, 'utf8'))
  } catch (err) {
    if (err instanceof SyntaxError) throw Error('Invalid scope JSON.')
    throw err
  }
  if (
    saved?.version !== 1 ||
    typeof saved.base !== 'string' ||
    !/^([a-f0-9]{40}|[a-f0-9]{64})$/.test(saved.base)
  )
    throw Error('Invalid scope file. Expected version 1, a base commit and an allowed list.')
  return { base: saved.base, allowed: validatePaths(saved.allowed) }
}

export function readScope(cwd = process.cwd(), { file, allowMissing = false } = {}) {
  const repo = repository(cwd)
  let saved
  try {
    saved = loadScopeFile(file ?? join(repo.dir, 'scope.json'))
  } catch (err) {
    if (file !== undefined || err.code !== 'ENOENT') throw err
    if (!allowMissing)
      throw Error('No saved scope. Run patchknot init <files> first or supply --allow <file>.')
    const report = collect(repo, [])
    for (const f of report.files) f.allowed = null
    report.blocked = report.files.filter((f) => f.conflict || f.pathBytes).map((f) => f.path)
    report.pass = report.blocked.length ? false : null
    return report
  }
  return collect(repo, saved.allowed, saved.base)
}

export function workingPaths(cwd, head) {
  const repo = repository(cwd)
  const files = repo.paths('ls-files', '--cached', '--others', '--exclude-standard', '-z')
  if (repo.commit('HEAD') !== head) throw Error('HEAD changed during mapping. Run the map again.')
  return new Set(files)
}

// Use object IDs, never filenames, as input to Git's batch protocol.
export function baseSources(cwd, report) {
  const changed = new Set(report.changed.filter((path) => /\.[cm]?[jt]sx?$/i.test(path)))
  const result = new Map()
  if (!changed.size) return result
  const repo = repository(cwd)
  const base = repo.commit(report.base)
  const entries = repo.paths('ls-tree', '-rlz', base, '--')
  const files = []
  let remaining = 8 * 1024 * 1024
  for (const entry of entries) {
    const tab = entry.indexOf('\t')
    const name = entry.slice(tab + 1)
    if (!changed.has(name)) continue
    const [mode, type, id, size] = entry.slice(0, tab).split(/\s+/)
    if (type !== 'blob' || !mode.startsWith('100')) continue
    if (files.length >= 256 || size > 1024 * 1024 || size > remaining) {
      result.set(name, null)
      continue
    }
    remaining -= Number(size)
    files.push({ name, id, size: Number(size) })
  }
  if (!files.length) return result
  const output = repo.execute(['cat-file', '--batch'], files.map((f) => f.id + '\n').join(''))
  let pos = 0
  for (const { id, size, name } of files) {
    const end = output.indexOf(10, pos)
    if (
      end < 0 ||
      output.toString('ascii', pos, end) !== id + ' blob ' + size ||
      output[end + size + 1] !== 10
    )
      throw Error('Incomplete Git baseline. Run the feature scan again.')
    result.set(name, output.subarray(end + 1, end + 1 + size))
    pos = end + size + 2
  }
  return result
}
