import { createHash } from 'node:crypto'

const words = (name) =>
  name
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .toLowerCase()
    .split(/[\s_$-]+/)
const draftTokens = new Set([
  'temp',
  'tmp',
  'temporary',
  'todo',
  'wip',
  'dummy',
  'unfinished',
  'scratch',
  'fixme',
  'noop',
  'tbd',
  'provisional',
])

export function draftName(name) {
  const tokens = words(name).filter(Boolean)
  if (
    [
      'is',
      'has',
      'detect',
      'check',
      'find',
      'classify',
      'identify',
      'collect',
      'count',
      'inspect',
    ].includes(tokens[0])
  )
    return false
  return (
    ['stub', 'placeholder'].includes(tokens[0]) ||
    tokens.some((word) => draftTokens.has(word)) ||
    /(?:^| )(?:future implement(?:ation)?|not implemented|implement later|rename me)(?:$| )/.test(
      tokens.join(' '),
    )
  )
}

export function classifyIncompleteBody(fn) {
  const body = fn.body
  if (body.type !== 'BlockStatement') return
  const statements = body.body.filter((s) => s.type !== 'EmptyStatement')
  if (!statements.length) return 'Empty function'
  if (statements.length !== 1 || statements[0].type !== 'ThrowStatement') return
  const arg = statements[0].argument
  const value = arg.callee?.name === 'Error' ? arg.arguments?.[0] : arg
  if (
    value?.type === 'StringLiteral' &&
    /^(not (yet )?implemented|todo|unimplemented|stub)\b/i.test(value.value.trim())
  )
    return 'Not implemented'
}

function hasNoImplementation(fn) {
  if (classifyIncompleteBody(fn)) return true
  let body = fn.body
  if (
    body.type === 'BlockStatement' &&
    body.body.length === 1 &&
    body.body[0].type === 'ReturnStatement'
  ) {
    body = body.body[0].argument
    if (!body) return true
  }
  return body.type === 'NullLiteral' || (body.type === 'Identifier' && body.name === 'undefined')
}

const ignore = new Set([
  'start',
  'end',
  'loc',
  'extra',
  'leadingComments',
  'innerComments',
  'trailingComments',
  'typeAnnotation',
  'returnType',
])
// Normalize only lexical locals. Keep property names, external identifiers, operators and literal values.
function signature({ node, scope }) {
  if (node.end - node.start > 12000 || node.params.some((p) => p.type !== 'Identifier')) return
  const localNames = new WeakMap()
  const bindings = Object.values(scope.bindings).sort(
    (a, b) => a.identifier.start - b.identifier.start,
  )
  for (const [i, binding] of bindings.entries()) {
    if (!['param', 'let', 'const', 'var'].includes(binding.kind)) continue
    localNames.set(binding.identifier, i)
    for (const ref of binding.referencePaths) localNames.set(ref.node, i)
  }
  let count = 0,
    nested = false
  let body = node.body
  if (
    body.type === 'BlockStatement' &&
    body.body.length === 1 &&
    body.body[0].type === 'ReturnStatement'
  )
    body = body.body[0].argument
  const shape = JSON.stringify(
    [node.async, node.generator, node.params.length, body],
    (key, value) => {
      if (ignore.has(key)) return
      if (value?.type) {
        if (/Function|Method|JSX/.test(value.type)) nested = true
        count++
        if (localNames.has(value)) return ['local', localNames.get(value)]
      }
      return value
    },
  )
  if (!nested && count >= 8) return createHash('sha256').update(shape).digest('hex')
}

export function inspectName(path, item) {
  item.stub = hasNoImplementation(path.node)
  if (!item.stub) item.signature = signature(path)
  if (!item.issue && draftName(item.name)) item.issue = 'Temporary name'
}

function uniqueNames(items) {
  const names = new Map()
  for (const item of items) {
    if (item.event || item.name === 'default' || item.name.length >= 120) continue
    names.set(item.name, names.has(item.name) ? null : item)
  }
  return names
}
export function compareBase(items, prior) {
  const before = uniqueNames(prior)
  for (const entry of uniqueNames(items).values()) {
    if (!entry || entry.stub) continue
    const old = before.get(entry.name)
    if (old?.stub) {
      entry.issue = 'Same name after stub'
      entry.baseLine = old.line
    }
  }
}

export function linkAlternatives(items) {
  const signatures = new Map(),
    names = new Map()
  for (const [id, item] of items.entries()) {
    if (item.event) continue
    if (item.signature) {
      if (!signatures.has(item.signature)) signatures.set(item.signature, [])
      signatures.get(item.signature).push(id)
    }
    const key = item.file + '#' + item.name.toLowerCase()
    names.set(key, names.has(key) ? null : id)
  }
  for (const ids of signatures.values()) {
    const first = ids[0]
    const second = ids.find((id) => items[id].name !== items[first].name)
    if (second === undefined) continue
    for (const id of ids) {
      const item = items[id]
      item.related = items[first].name === item.name ? second : first
      item.issue ??= 'Matching implementation'
    }
  }
  for (const item of items) {
    delete item.signature
    delete item.stub
    if (item.event || item.related !== undefined) continue
    const base = item.name.replace(
      /(?:_?(?:v\d+|new|old|alt|copy|backup|final|legacy|temp|tmp)|_?\d+)$/i,
      '',
    )
    if (!base || base === item.name) continue
    const sibling = names.get(item.file + '#' + base.toLowerCase())
    if (Number.isInteger(sibling)) {
      item.related = sibling
      item.issue ??= 'Similar function names'
    }
  }
}
