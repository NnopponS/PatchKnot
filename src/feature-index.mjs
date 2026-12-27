import traversal from '@babel/traverse'
import { compareBase, inspectName, linkAlternatives, classifyIncompleteBody } from './cleanup.mjs'
import { parseModule } from './graph.mjs'

const traverse = traversal.default
const maxItems = 25000
const maxReferences = 75000
const events =
  /^(click|dblclick|submit|change|input|press|select|tap|keydown|keyup|pointerdown|pointerup|touchstart|touchend|reset|toggle|drop|dragstart|focus|blur)$/i
const text = (value) =>
  value
    ?.replace(/\s+/gu, ' ')
    .trim()
    .slice(0, 120)
    .replace(/[\ud800-\udbff]$/, '')
const line = (node) => node.loc.start.line
const key = (node) => node?.name ?? node?.value
function unwrap(node) {
  while (
    [
      'TSAsExpression',
      'TSSatisfiesExpression',
      'TSNonNullExpression',
      'TypeCastExpression',
      'JSXExpressionContainer',
    ].includes(node?.type)
  )
    node = node.expression
  return node
}
const literal = (node) => (unwrap(node)?.type === 'StringLiteral' ? unwrap(node).value : undefined)
const callable = (node) =>
  ['FunctionDeclaration', 'FunctionExpression', 'ArrowFunctionExpression'].includes(node?.type)

function jsxLabel(element) {
  const { openingElement, children } = element
  const attr = (name) =>
    text(literal(openingElement.attributes.find((a) => a.name?.name === name)?.value))
  const label = attr('aria-label') || attr('title')
  if (label) return label
  const parts = []
  function collect(nodes, depth) {
    for (const n of nodes) {
      if (n.type === 'JSXText') parts.push(n.value)
      else if (literal(n)) parts.push(literal(n))
      else if (
        depth &&
        n.type === 'JSXElement' &&
        ['span', 'b', 'strong', 'em', 'i', 'small'].includes(n.openingElement.name.name)
      )
        collect(n.children, depth - 1)
    }
  }
  collect(children, 3)
  return (
    text(parts.join(' ')) ||
    attr('id') ||
    attr('name') ||
    (typeof openingElement.name.name === 'string' && openingElement.name.name) ||
    'Element'
  )
}

function domLabel(target) {
  if (target.type === 'Identifier') return target.name
  if (target.type === 'CallExpression') {
    const method = target.callee.name || target.callee.property?.name
    const name = literal(target.arguments[0])
    if (
      ['getElementById', 'querySelector', '$'].includes(method) &&
      /^[.#]?[\p{L}\p{N}_:-]+$/u.test(name || '')
    )
      return text(name)
  }
  return 'Element'
}

// Bindings are resolved while Babel's lexical scopes exist. Keep only compact references between files.
function scan(tree, file, resolve, budget) {
  const items = [],
    links = [],
    exports = [],
    owners = new Map()
  const local = (fn) => file + ':' + fn.start
  function external(source, name) {
    if (!/^\.{1,2}(?:\/|$)/.test(source)) return
    const target = resolve(source)
    if (target !== undefined) return target + '#' + name
  }
  function reference(scope, expression) {
    const expr = unwrap(expression)
    const member = expr?.type === 'MemberExpression' && !expr.computed
    const id = member ? expr.object : expr
    if (id?.type !== 'Identifier') return
    const binding = scope.getBinding(id.name)
    if (!binding?.constant) return
    const node = binding.path.node
    if (binding.kind === 'module') {
      const decl = binding.path.parent
      if (node.importKind === 'type' || decl.importKind === 'type' || !decl.source) return
      if (member)
        return node.type === 'ImportNamespaceSpecifier'
          ? external(decl.source.value, expr.property.name)
          : undefined
      if (node.type === 'ImportNamespaceSpecifier') return
      return external(decl.source.value, key(node.imported) ?? 'default')
    }
    if (member) return
    const fn = node.type === 'VariableDeclarator' ? unwrap(node.init) : node
    if (callable(fn)) return local(fn)
  }
  function add(item) {
    if (items.length >= budget.items) throw Error('Feature limit')
    items.push({ ...item, file, calls: [] })
    return items.at(-1)
  }
  function record(list, row) {
    if (links.length + exports.length >= budget.refs) throw Error('Reference limit')
    list.push(row)
  }
  function action(path, event, name, expression) {
    const fn = unwrap(expression)
    const item = add({ name: text(name), event, line: line(path.node) })
    if (callable(fn)) {
      owners.set(fn, item)
      item.issue = classifyIncompleteBody(fn)
    } else if (
      !fn ||
      fn.type === 'NullLiteral' ||
      (fn.name === 'undefined' && !path.scope.getBinding('undefined'))
    ) {
      item.issue = 'Missing handler'
    } else {
      record(links, [item, reference(path.scope, fn), line(fn)])
    }
  }
  function addExport(name, target) {
    if (target) record(exports, [file + '#' + name, target])
  }
  function visitCall(path) {
    const { node } = path
    const callee = unwrap(node.callee)
    if (
      callee.type === 'MemberExpression' &&
      !callee.computed &&
      callee.property.name === 'addEventListener'
    ) {
      const event = literal(node.arguments[0])
      if (event && events.test(event))
        action(path, event, domLabel(callee.object), node.arguments[1])
      return
    }
    const item = owners.get(path.getFunctionParent()?.node)
    if (item) record(links, [item, reference(path.scope, callee), line(node)])
  }
  traverse(tree, {
    ExportDefaultDeclaration({ node, scope }) {
      const decl = unwrap(node.declaration)
      addExport('default', callable(decl) ? local(decl) : reference(scope, decl))
    },
    ExportNamedDeclaration({ node, scope }) {
      if (node.exportKind === 'type') return
      const decl = node.declaration
      if (decl?.type === 'FunctionDeclaration') addExport(decl.id.name, local(decl))
      if (decl?.type === 'VariableDeclaration') {
        for (const d of decl.declarations)
          if (d.id.type === 'Identifier') addExport(d.id.name, reference(scope, d.id))
      }
      for (const s of node.specifiers) {
        if (!s.local || s.exportKind === 'type') continue
        addExport(
          key(s.exported),
          node.source ? external(node.source.value, key(s.local)) : reference(scope, s.local),
        )
      }
    },
    Function(path) {
      const { node, parent } = path
      if (!callable(node) || owners.has(node)) return
      const name =
        (parent.type === 'VariableDeclarator' && parent.id.name) ||
        node.id?.name ||
        (parent.type === 'ExportDefaultDeclaration' && 'default')
      if (!name) return
      const item = add({ name: text(name), line: line(node), issue: classifyIncompleteBody(node) })
      inspectName(path, item)
      owners.set(node, item)
      item.key = local(node)
    },
    JSXAttribute(path) {
      const event = path.node.name.name
      if (typeof event === 'string' && /^on[A-Z]/.test(event) && events.test(event.slice(2)))
        action(path, event, jsxLabel(path.parentPath.parent), path.node.value)
    },
    AssignmentExpression(path) {
      const { left, operator, right } = path.node
      const prop = left.property?.name
      if (
        operator === '=' &&
        left.type === 'MemberExpression' &&
        !left.computed &&
        prop?.startsWith('on') &&
        events.test(prop.slice(2)) &&
        right.type !== 'NullLiteral'
      )
        action(path, prop, domLabel(left.object), right)
    },
    CallExpression: visitCall,
    OptionalCallExpression: visitCall,
  })
  return { items, links, exports }
}

export function createFeatureIndex(baseline = new Map()) {
  const items = [],
    links = [],
    targets = new Map(),
    skipped = [],
    historyGaps = []
  let references = 0
  return {
    add(tree, file, resolve, path) {
      if (items.length >= maxItems || references >= maxReferences) {
        skipped.push(file)
        return
      }
      let chunk
      try {
        chunk = scan(tree, file, resolve, {
          items: maxItems - items.length,
          refs: maxReferences - references,
        })
      } catch {
        // Keep a failed or over-budget module out of the index, including its partial call links.
        skipped.push(file)
        return
      }
      if (baseline.has(path)) {
        const bytes = baseline.get(path)
        try {
          if (!bytes) throw Error('Base limit')
          const prior = parseModule(path, new TextDecoder('utf-8', { fatal: true }).decode(bytes))
          const before = scan(prior, file, resolve, { items: maxItems, refs: maxReferences })
          compareBase(chunk.items, before.items)
        } catch {
          historyGaps.push(file)
        }
      }
      references += chunk.links.length + chunk.exports.length
      for (const item of chunk.items) {
        if (item.key) targets.set(item.key, items.length)
        delete item.key
        items.push(item)
      }
      for (const pair of chunk.exports) targets.set(...pair)
      for (const ref of chunk.links) links.push(ref)
    },
    finish() {
      const seen = new Map()
      for (const [item, ref, line] of links) {
        let to = targets.get(ref)
        for (let depth = 0; typeof to === 'string' && depth < 32; depth++) to = targets.get(to)
        if (!Number.isInteger(to)) {
          item.unknown = (item.unknown || 0) + 1
          continue
        }
        if (!seen.has(item)) seen.set(item, new Set())
        if (seen.get(item).has(to)) continue
        seen.get(item).add(to)
        item.calls.push({ to, line })
      }
      linkAlternatives(items)
      return { version: 1, items, skipped, historyGaps }
    },
  }
}
