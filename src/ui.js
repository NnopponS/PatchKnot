const $ = (id) => document.getElementById(id)
const paths = {
  chart: 'M3 3v18h18M7 15l4-5 4 2 6-8',
  cursor: 'M3 3l8 18 2-8 8-2zM14 14l7 7',
  data: 'M3 6C3 1 21 1 21 6S3 11 3 6v12c0 5 18 5 18 0V6M3 12c0 5 18 5 18 0',
  down: 'M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4',
  code: 'M8 7l-5 5 5 5m8-10 5 5-5 5M14 4l-4 16',
  lock: 'M5 10h14v11H5zM8 10V7a4 4 0 018 0v3',
  open: 'M5 10h14v11H5zM8 10V7a4 4 0 018 0',
  ok: 'M4 12l5 5L20 6',
  fail: 'M6 6l12 12M18 6 6 18',
}
function icon(key, size = 18) {
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-linejoin="round" stroke-linecap="round" stroke-width="1.9"><path d="${paths[key]}"/></svg>`
}
let p = first,
  locked = new Set(locks),
  selected = 'menu',
  gate = 1
function wireMap() {
  const box = $('diagram').getBoundingClientRect()
  const compact = matchMedia('(max-width:560px)').matches
  function port(id, side) {
    const r = $(id).getBoundingClientRect()
    return [
      r.left - box.left + r.width * (side === 'L' ? 0 : side === 'R' ? 1 : 0.5),
      r.top - box.top + r.height * (side === 'T' ? 0 : side === 'B' ? 1 : 0.5),
    ]
  }
  const edges = [
    ['store', 'T', 'view', 'B'],
    ['view', 'R', 'menu', 'L'],
    ['store', 'R', 'csv', 'L'],
    ['menu', compact ? 'B' : 'R', 'save', 'T'],
    ['csv', compact ? 'T' : 'R', 'save', 'B'],
  ]
  $('wires').innerHTML = edges
    .map(([a, s, b, t]) => {
      const [x, y] = port(a, s),
        [u, v] = port(b, t)
      const path =
        s === 'R' && t !== 'L'
          ? `M${x} ${y} H${u - 14} Q${u} ${y} ${u} ${y + Math.sign(v - y) * 14} V${v}`
          : `M${x} ${y} L${u} ${v}`
      const angle = t === 'L' ? 0 : t === 'T' ? 90 : -90
      return `<path d="${path}" stroke="#83988d" stroke-width="2" fill="none"/><circle cx="${x}" cy="${y}" r="3.8" fill="#426454"/><path d="M-11 -5L-2 0L-11 5Z" transform="translate(${u} ${v}) rotate(${angle})" fill="#426454"/>`
    })
    .join('')
}
function button(id, parent, action) {
  if (!$(id)) {
    const el = document.createElement('button')
    el.id = id
    el.onclick = action
    $(parent).append(el)
  }
  return $(id)
}
function render() {
  const result = check(p, [...locked])
  const { gates, changed, pass } = result
  $('message').hidden = true
  $('source').textContent = p === first || p === fixed ? 'Fixture' : 'Local JSON'
  $('bad').setAttribute('aria-pressed', p === first)
  $('good').setAttribute('aria-pressed', p === fixed)
  $('scope').textContent = changed.length + ' changed · ' + locked.size + ' locked'
  for (const n of nodes) {
    const el = button(n.id, 'diagram', () => {
      selected = n.id
      render()
      showDetails()
    })
    const failed =
      gates.some((g) => !g.pass && g.node === n.id) || (locked.has(n.id) && changed.includes(n.id))
    const state = failed ? 'failed' : changed.includes(n.id) ? 'changed' : ''
    el.className = 'block b-' + n.id + ' ' + state
    el.setAttribute('aria-pressed', selected === n.id)
    el.innerHTML =
      icon(n.icon, 22) +
      icon(locked.has(n.id) ? 'lock' : 'open', 16) +
      '<span class="name">' +
      n.name +
      '</span><span class="flag">' +
      (failed ? 'Blocked' : state ? 'Changed' : 'Unchanged') +
      ' · ' +
      (locked.has(n.id) ? 'locked' : 'open') +
      '</span>'
  }
  wireMap()
  $('status').className = pass ? 'pass' : 'fail'
  $('status').textContent =
    (pass ? 'Ready' : 'Blocked') +
    ' · ' +
    gates.filter((g) => g.pass).length +
    '/' +
    gates.length +
    ' passed'
  gates.forEach((g, i) => {
    const el = button('gate' + i, 'gates', () => {
      gate = i
      selected = check(p, [...locked]).gates[i].node
      render()
      showDetails()
    })
    el.className = g.pass ? 'pass' : 'fail'
    el.setAttribute('aria-pressed', gate === i)
    el.setAttribute('aria-label', g.name + (g.pass ? ' passed' : ' failed'))
    el.innerHTML = icon(g.pass ? 'ok' : 'fail') + g.name
  })
  $('detail').textContent = (gates[gate].pass ? 'Passed. ' : 'Blocked. ') + gates[gate].reason
  const n = nodes.find((n) => n.id === selected)
  $('node').textContent = n.name
  $('path').textContent = n.file
  $('why').textContent = n.why
  $('code').textContent = n.code
  $('lock').innerHTML =
    icon(locked.has(selected) ? 'lock' : 'open', 16) + (locked.has(selected) ? 'Unlock' : 'Lock')
  $('diff').textContent = {
    view: 'No changes',
    menu: 'name → ' + p.label + '\nstyle → ' + p.style + '\nhint → ' + (p.hint || 'none'),
    store: p.data === 'keep' ? 'No changes' : 'data → clear',
    csv: p.encoder === 'existing' ? 'No changes' : 'encoder → duplicate',
    save: 'click → ' + p.action,
  }[selected]
  const dl = $('download')
  dl.disabled = !pass
  dl.className = p.style
  dl.innerHTML = icon('down', 20)
  if (p.style !== 'icon') dl.append(document.createTextNode(p.label))
  dl.title = p.label
  dl.setAttribute('aria-label', p.label)
  $('hint').textContent = p.hint
  $('note').textContent = pass
    ? 'Select the download icon to try the CSV.'
    : 'Download blocked until all gates pass.'
}
$('download').onclick = () => {
  if (!check(p, [...locked]).pass) return
  run(p, rows, (name, content) => {
    const a = document.createElement('a')
    a.download = name
    a.href = URL.createObjectURL(new Blob([content], { type: 'text/csv' }))
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 2000)
  })
}
$('samples').innerHTML = rows
  .map(([time, t]) => '<div class="row"><span>' + time + '</span><b>' + t + ' °C</b></div>')
  .join('')
$('bad').onclick = () => {
  p = first
  gate = 1
  selected = 'menu'
  render()
}
$('good').onclick = () => {
  p = fixed
  gate = check(p, [...locked]).pass ? 5 : 0
  selected = gate === 5 ? 'save' : check(p, [...locked]).gates[0].node
  render()
}
$('reset').onclick = () => {
  locked = new Set(locks)
  $('bad').click()
}
$('lock').onclick = () => {
  if (locked.has(selected)) locked.delete(selected)
  else locked.add(selected)
  gate = 0
  render()
}
render()
new ResizeObserver(wireMap).observe($('diagram'))
document.fonts.ready.then(wireMap)
function showDetails() {
  if (matchMedia('(max-width:900px)').matches) $('inspector').scrollIntoView({ block: 'start' })
}
$('load').onclick = () => $('picker').click()
$('picker').onchange = async (event) => {
  const file = event.target.files[0]
  if (!file) return
  try {
    if (file.size > 65536) throw Error('Use a JSON file smaller than 64 KiB.')
    const data = JSON.parse(await file.text())
    const candidate = data?.proposal ?? data
    const report = check(candidate, [...locked])
    p = candidate
    gate = report.pass ? 5 : report.gates.findIndex((g) => !g.pass)
    selected = report.gates[gate].node
    render()
  } catch (error) {
    $('message').textContent = 'Could not load proposal. ' + error.message
    $('message').hidden = false
  } finally {
    event.target.value = ''
  }
}
