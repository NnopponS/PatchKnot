// Shared by the CLI and offline reports. Reserve the last byte for the CLI newline.
export const briefBytes = 768
const encoder = new TextEncoder()
export const byteCount = (s) => encoder.encode(s).length
export const quoted = (s) =>
  JSON.stringify(s).replace(
    /[\u007f-\u009f\u2028-\u202e\u2066-\u2069]/g,
    (c) => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'),
  )

export function graphIndex(report) {
  const { nodes, links } = report.graph
  const into = nodes.map(() => []),
    out = nodes.map(() => [])
  for (const link of links) {
    into[link.to].push(link)
    out[link.from].push(link)
  }
  const changed = new Set(report.changed)
  const blocked = new Set(report.blocked)
  const degree = (i) => into[i].length + out[i].length
  const rank = nodes.map(
    ({ path }, i) => (blocked.has(path) ? 4 : changed.has(path) ? 2 : 0) + Number(degree(i) > 0),
  )
  const all = nodes.map((_, i) => i).sort((a, b) => rank[b] - rank[a] || degree(b) - degree(a))
  return { into, out, all }
}

export function scanGap(node) {
  return !['asset', 'parsed'].includes(node.status) || !!node.unresolved
}

export function brief(report, focus) {
  const { base, head, blocked, changed, files, graph, allowed } = report
  const verdict = blocked.length ? 'BLOCKED' : allowed.length ? 'PASS' : 'UNSCOPED'
  const lines = [
    'PatchKnot ' +
      verdict +
      ' | ' +
      changed.length +
      ' changed, ' +
      blocked.length +
      ' blocked | ' +
      (base === head ? '' : base.slice(0, 8) + '..') +
      head.slice(0, 8),
  ]
  const failures = new Set(blocked)
  const pending = []
  let described
  if (!allowed.length && blocked.length) lines.push('No scope')
  const byPath = new Map(files.map((f) => [f.path, f]))
  if (graph) {
    const { nodes, links, cycles } = graph
    const { into, out, all } = graphIndex(report)
    const i = focus === undefined ? all[0] : nodes.findIndex((n) => n.path === focus)
    if (i === -1) throw Error('Focus path not found. Use an exact repository-relative path.')
    const gaps = nodes.filter(scanGap).length
    lines.push(
      'Map ' +
        nodes.length +
        ' files, ' +
        links.length +
        ' links, ' +
        cycles +
        ' cycles, ' +
        gaps +
        ' gaps',
    )
    if (i !== undefined) {
      const n = nodes[i],
        f = byPath.get(n.path)
      const status = failures.has(n.path)
        ? 'blocked'
        : !allowed.length
          ? 'unscoped'
          : allowed.includes(n.path)
            ? 'listed'
            : 'unlisted'
      const name = quoted(n.path)
      if (byteCount(name) <= 180 && !f?.conflict && !f?.pathBytes) described = n.path
      lines.push(
        'Focus ' +
          (byteCount(name) > 180 ? '[long path omitted]' : name) +
          ' (' +
          [
            status,
            ...(f?.layers ?? []),
            n.status,
            n.cycle && 'cycle ' + n.cycle,
            n.unresolved && n.unresolved + ' unresolved',
          ]
            .filter(Boolean)
            .join(', ') +
          ')',
      )
      lines.push('Imports ' + out[i].length + ' | Imported by ' + into[i].length)
      for (let j = 0; j < Math.max(into[i].length, out[i].length); j++) {
        const a = into[i][j],
          b = out[i][j]
        if (a) pending.push(['Imported by', nodes[a.from].path, 'L' + a.line])
        if (b) pending.push(['Imports', nodes[b.to].path, 'L' + b.line])
      }
    }
  }
  // Keep whole records and exact omission counts, even for non-ASCII names.
  const changes = (blocked.length ? blocked : changed).filter((path) => path !== described)
  const records = changes.map((path) => {
    const file = byPath.get(path)
    const tag = file.conflict
      ? 'Conflict'
      : file.pathBytes
        ? 'Non-UTF8'
        : failures.has(path)
          ? 'Blocked'
          : file.allowed
            ? 'Allowed'
            : 'Changed'
    return [tag, path, file.layers.join('+')]
  })
  let used = byteCount(lines.join('\n')) + 1
  const skipped = []
  function add(rows, limit, kind) {
    let shown = 0
    for (const [label, path, info] of rows) {
      if (shown === limit || used >= briefBytes - 72) break
      if (path.length > briefBytes) continue
      const item = label + ' ' + quoted(path) + ' ' + info
      const bytes = byteCount(item) + 1
      if (used + bytes > briefBytes - 72) continue
      lines.push(item)
      used += bytes
      shown++
    }
    if (rows.length > shown) skipped.push(rows.length - shown + ' ' + kind)
  }
  add(records, graph ? 3 : 6, blocked.length ? 'blockers' : 'changes')
  add(pending, 6, 'links')
  if (skipped.length) lines.push('Omitted ' + skipped.join(', '))
  return lines.join('\n')
}
