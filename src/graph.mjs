import { parse } from '@babel/parser'
import { basename, posix, resolve } from 'node:path'
import { closeSync, constants, fstatSync, openSync, readSync, realpathSync } from 'node:fs'
import { workingPaths } from './scope.mjs'

const extensions = ['.ts', '.tsx', '.js', '.jsx', '.mjs', '.mts', '.cjs', '.cts', '.json', '.d.ts']
const substitutes = { '.js': ['.ts', '.tsx'], '.jsx': ['.tsx'], '.mjs': ['.mts'], '.cjs': ['.cts'] }
const sourceFile = /\.[cm]?[jt]sx?$/i
const limits = { files: 5000, perFile: 1024 * 1024, bytes: 48 * 1024 * 1024, links: 50000 }

export function localTarget(path, specifier, ids) {
  const base = posix.join(posix.dirname(path), specifier)
  if (ids.has(base)) return ids.get(base)
  const ext = posix.extname(base)
  for (const replacement of substitutes[ext] ?? []) {
    const name = base.slice(0, -ext.length) + replacement
    if (ids.has(name)) return ids.get(name)
  }
  for (const prefix of [base, posix.join(base, 'index')]) {
    for (const suffix of extensions) if (ids.has(prefix + suffix)) return ids.get(prefix + suffix)
  }
}

export function parseModule(path, text) {
  const plugins = ['decorators-legacy', 'importAttributes', 'deprecatedImportAssert']
  if (/\.[cm]?tsx?$/i.test(path)) plugins.push('typescript')
  if (!/\.[cm]?ts$/i.test(path)) plugins.push('jsx')
  return parse(text, {
    sourceType: 'unambiguous',
    plugins,
    createImportExpressions: true,
    attachComment: false,
    allowReturnOutsideFunction: true,
  })
}

function references(tree) {
  const stack = [tree.program]
  const refs = []
  while (stack.length) {
    const n = stack.pop()
    let source, kind
    switch (n.type) {
      case 'ImportDeclaration':
      case 'ExportNamedDeclaration':
      case 'ExportAllDeclaration':
        source = n.source
        kind =
          n.importKind === 'type' || n.exportKind === 'type'
            ? 'type'
            : n.type === 'ImportDeclaration'
              ? 'import'
              : 're-export'
        break
      case 'ImportExpression':
        source = n.source
        kind = 'dynamic'
        break
      case 'CallExpression':
        if (
          n.callee.type === 'Identifier' &&
          n.callee.name === 'require' &&
          n.arguments.length === 1
        ) {
          source = n.arguments[0]
          kind = 'require'
        }
        break
      case 'TSExternalModuleReference':
        source = n.expression
        kind = 'require'
        break
      case 'TSImportType':
        source = n.argument
        kind = 'type'
        break
    }
    if (source?.type === 'StringLiteral' && /^\.{1,2}(?:\/|$)/.test(source.value)) {
      refs.push({ specifier: source.value, kind, line: source.loc.start.line })
    }
    for (const child of Object.values(n)) {
      if (Array.isArray(child)) {
        for (const item of child) if (item?.type) stack.push(item)
      } else if (child?.type) stack.push(child)
    }
  }
  return refs.sort((a, b) => a.line - b.line)
}

// Find strongly connected components without recursing on deep import chains.
function markCycles(nodes, links) {
  const out = nodes.map(() => []),
    into = nodes.map(() => [])
  for (const { from, to } of links) {
    out[from].push(to)
    into[to].push(from)
  }
  const seen = new Set(),
    order = []
  for (let i = 0; i < nodes.length; i++) {
    const stack = [i]
    while (stack.length) {
      const v = stack.pop()
      if (v < 0) {
        order.push(~v)
        continue
      }
      if (seen.has(v)) continue
      seen.add(v)
      stack.push(~v)
      for (const next of out[v]) stack.push(next)
    }
  }
  seen.clear()
  let cycles = 0
  while (order.length) {
    const start = order.pop()
    if (seen.has(start)) continue
    const group = [],
      stack = [start]
    while (stack.length) {
      const v = stack.pop()
      if (seen.has(v)) continue
      seen.add(v)
      group.push(v)
      for (const next of into[v]) stack.push(next)
    }
    if (group.length > 1 || out[start].includes(start)) {
      cycles++
      for (const v of group) nodes[v].cycle = cycles
    }
  }
  return cycles
}

function readSource(root, path, budget) {
  let fd
  try {
    const absolute = resolve(root, path)
    if (realpathSync(absolute) !== absolute) return { status: 'symlink' }
    fd = openSync(
      absolute,
      constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0),
    )
    const stat = fstatSync(fd)
    if (!stat.isFile()) return { status: 'skipped' }
    if (stat.size > limits.perFile) return { status: 'oversize' }
    if (stat.size > budget) return { status: 'limit' }
    const bytes = Buffer.alloc(stat.size)
    let offset = 0
    while (offset < stat.size) {
      const size = readSync(fd, bytes, offset, stat.size - offset, offset)
      if (!size) return { status: 'unreadable' }
      offset += size
    }
    return { bytes }
  } catch (err) {
    return { status: err.code === 'ENOENT' ? 'missing' : 'unreadable' }
  } finally {
    if (fd !== undefined) closeSync(fd)
  }
}

export function buildGraph(report, cwd = process.cwd(), featureIndex) {
  const root = realpathSync(cwd)
  const tracked = workingPaths(cwd, report.head)
  const inventory = [...new Set([...tracked, ...report.changed, ...report.allowed])].sort()
  const nodes = inventory.map((path) => ({ path, status: 'asset' }))
  const ids = new Map(inventory.map((path, i) => [path, i]).filter(([path]) => tracked.has(path)))
  const links = []
  const changed = new Set(report.changed)
  let bytes = 0,
    scanned = 0
  const queue = [...nodes.keys()].sort(
    (a, b) => Number(changed.has(nodes[b].path)) - Number(changed.has(nodes[a].path)),
  )
  for (const from of queue) {
    const node = nodes[from],
      path = node.path
    if (
      path.startsWith('/') ||
      path.includes('\\') ||
      path.split('/').some((p) => p === '..' || p === '.git') ||
      /^[a-z]:/i.test(path)
    ) {
      node.status = 'unsupported'
    } else if (!tracked.has(path)) {
      node.status = 'missing'
    } else if (sourceFile.test(path)) {
      if (scanned >= limits.files || links.length >= limits.links) {
        node.status = 'limit'
        continue
      }
      const result = readSource(root, path, limits.bytes - bytes)
      if (result.status) {
        node.status = result.status
        continue
      }
      scanned++
      bytes += result.bytes.length
      let refs
      try {
        const tree = parseModule(
          path,
          new TextDecoder('utf-8', { fatal: true }).decode(result.bytes),
        )
        refs = references(tree)
        featureIndex?.add(tree, from, (specifier) => localTarget(path, specifier, ids), path)
      } catch {
        node.status = 'unparsed'
        continue
      }
      node.status = 'parsed'
      const targets = new Set()
      for (const { specifier, kind, line } of refs) {
        const to = localTarget(path, specifier, ids)
        if (to === undefined) {
          node.unresolved = (node.unresolved || 0) + 1
          continue
        }
        if (targets.has(to)) continue
        if (links.length >= limits.links) {
          node.status = 'limit'
          break
        }
        targets.add(to)
        links.push({ from, to, kind, line })
      }
    }
  }
  const cycles = markCycles(nodes, links)
  const graph = { version: 1, name: basename(root), nodes, links, cycles }
  if (featureIndex) graph.features = featureIndex.finish()
  return graph
}
