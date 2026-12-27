let importNumber = 0
let p = first,
  locked = new Set(locks),
  selected = 'menu',
  gate = 1,
  local = null
const map = $('map'),
  viewport = $('viewport'),
  diagram = $('diagram'),
  focusMap = $('focus')
const compact = matchMedia('(max-width:600px)')
let scale = 1,
  timer,
  traceIndex = -1
const traceOrder = ['store', 'view', 'csv', 'menu', 'save']
const cards = new Map()
const stage = (id) => nodes.find((n) => n.id === id)
function drawConnections() {
  function port(id, side) {
    const card = cards.get(id)
    const r = {
      left: card.offsetLeft,
      top: card.offsetTop,
      width: card.offsetWidth,
      height: card.offsetHeight,
    }
    return [
      r.left + r.width * (side === 'L' ? 0 : side === 'R' ? 1 : 0.5),
      r.top + r.height * (side === 'T' ? 0 : side === 'B' ? 1 : 0.5),
    ]
  }
  const edges = compact.matches
    ? [
        ['store', 'L', 'view', 'T'],
        ['store', 'R', 'csv', 'T'],
        ['view', 'B', 'menu', 'T'],
        ['csv', 'B', 'save', 'T'],
        ['menu', 'R', 'save', 'L'],
      ]
    : [
        ['store', 'R', 'view', 'L'],
        ['store', 'R', 'csv', 'L'],
        ['view', 'R', 'menu', 'L'],
        ['csv', 'R', 'save', 'L'],
        ['menu', 'B', 'save', 'T'],
      ]
  $('wires').innerHTML = edges
    .map(([a, s, b, t]) => {
      const [x, y] = port(a, s),
        [u, v] = port(b, t)
      const mid = (x + u) / 2
      const d =
        s === 'B'
          ? 'M' + x + ' ' + y + 'L' + u + ' ' + v
          : t === 'T'
            ? `M${x} ${y} Q${u} ${y} ${u} ${v}`
            : `M${x} ${y} C${mid + (u - x) * 0.28} ${y},${mid - (u - x) * 0.28} ${v},${u} ${v}`
      const active = traceIndex >= 0 ? b === selected : a === selected || b === selected
      return `<g class="${active ? 'lit' : ''}"><path class="wire" d="${d}"/><circle cx="${x}" cy="${y}" r="3.4"/><path d="M-11 -5L-2 0L-11 5Z" transform="translate(${u} ${v}) rotate(${t === 'T' ? 90 : 0})"/></g>`
    })
    .join('')
}
function sizeMap() {
  const w = viewport.clientWidth,
    h = viewport.clientHeight
  if (!w || !h) return
  diagram.style.width = w + 'px'
  diagram.style.height = h + 'px'
  diagram.style.transform = 'scale(' + scale + ')'
  $('bounds').style.width = w * scale + 'px'
  $('bounds').style.height = h * scale + 'px'
  $('fit').textContent = Math.round(scale * 100) + '%'
  $('in').disabled = scale >= 2
  $('out').disabled = scale <= 1
  viewport.classList.toggle('zoomed', scale > 1)
  drawConnections()
}
function zoom(next) {
  const target = cards.get(selected)
  scale = Math.min(2, Math.max(1, next))
  sizeMap()
  viewport.scrollTo({
    left: (target.offsetLeft + target.offsetWidth / 2) * scale - viewport.clientWidth / 2,
    top: (target.offsetTop + target.offsetHeight / 2) * scale - viewport.clientHeight / 2,
    behavior: reduced.matches ? 'instant' : 'smooth',
  })
}
$('fit').onclick = () => zoom(1)
$('in').onclick = () => zoom(scale + 0.25)
$('out').onclick = () => zoom(scale - 0.25)
let drag
viewport.onpointerdown = (e) => {
  if (scale === 1 || e.pointerType !== 'mouse' || e.button !== 0 || e.target.closest('button'))
    return
  viewport.setPointerCapture(e.pointerId)
  drag = [e.clientX + viewport.scrollLeft, e.clientY + viewport.scrollTop]
}
viewport.onpointermove = (e) => {
  if (!drag) return
  viewport.scrollTo(drag[0] - e.clientX, drag[1] - e.clientY)
}
viewport.onlostpointercapture = () => {
  drag = null
}
function expansion() {
  const opened = focusMap.open
  $('expand').title = opened ? 'Exit focus view' : 'Expand map'
  $('expand').setAttribute('aria-label', $('expand').title)
  $('expand').replaceChildren(icon(opened ? 'shrink' : 'expand', 19))
  zoom(1)
  $('expand').focus({ preventScroll: true })
}
$('expand').onclick = () => {
  if (focusMap.open) {
    focusMap.close()
    return
  }
  focusMap.prepend(map)
  focusMap.showModal()
  expansion()
}
focusMap.onclose = () => {
  document.querySelector('.maincol').prepend(map)
  expansion()
}
function highlight(id) {
  selected = id
  const group = check(p, [...locked]).gates
  const match = group.find((g) => g.node === id && !g.pass) || group.find((g) => g.node === id)
  gate = group.indexOf(match)
  render()
}
function stop() {
  clearTimeout(timer)
  traceIndex = -1
}
function advance() {
  traceIndex++
  if (traceIndex >= traceOrder.length) {
    stop()
    render()
    return
  }
  highlight(traceOrder[traceIndex])
  if (scale > 1) zoom(scale)
  timer = setTimeout(advance, 1250)
}
$('trace').onclick = () => {
  if (traceIndex >= 0) {
    stop()
    render()
  } else advance()
}
function showDetails() {
  if (!focusMap.open && matchMedia('(max-width:920px)').matches)
    $('inspector').scrollIntoView({
      block: 'start',
      behavior: reduced.matches ? 'instant' : 'smooth',
    })
}
for (const n of nodes) {
  const card = el('button', 'block b-' + n.id)
  card.id = n.id
  card.onclick = () => {
    stop()
    highlight(n.id)
    showDetails()
  }
  diagram.append(card)
  cards.set(n.id, card)
}
function renderGraph({ changed, gates }) {
  for (const n of nodes) {
    const card = cards.get(n.id)
    const isLocked = locked.has(n.id)
    const failed =
      gates.some((g) => !g.pass && g.node === n.id) || (isLocked && changed.includes(n.id))
    const state = failed ? 'Blocked' : changed.includes(n.id) ? 'Changed' : 'Unchanged'
    const activating = selected === n.id && card.getAttribute('aria-pressed') !== 'true'
    const changedState = card.dataset.state !== state
    card.dataset.state = state
    card.setAttribute('aria-pressed', selected === n.id)
    card.setAttribute(
      'aria-label',
      n.name + ', ' + state + ', ' + (isLocked ? 'locked' : 'unlocked'),
    )
    const type = el('span', 'nodeIcon')
    type.append(icon(n.icon, 18))
    if (activating || changedState) pop(type)
    const lockIcon = icon(isLocked ? 'lock' : 'open', 15)
    lockIcon.classList.add('nodeLock')
    card.replaceChildren(type, lockIcon, el('span', 'name', n.name), el('span', 'flag', state))
  }
  $('trace').replaceChildren(
    icon(traceIndex < 0 ? 'play' : 'stop', 15),
    traceIndex < 0 ? 'Trace' : 'Stop',
  )
  $('scope').textContent =
    traceIndex < 0
      ? changed.length + ' changed · ' + locked.size + ' locked'
      : traceIndex + 1 + ' / ' + traceOrder.length + ' · ' + stage(selected).name
  $('focusCaption').replaceChildren(
    el('b', '', stage(selected).name),
    el('p', '', stage(selected).why),
  )
  drawConnections()
}
function renderGates({ gates, pass }) {
  const count = gates.filter((g) => g.pass).length
  const wasReady = $('status').classList.contains('positive')
  if (wasReady !== pass) enter($('status'))
  $('gateProgress').style.setProperty('--progress', count / gates.length)
  $('status').className = 'tag ' + (pass ? 'positive' : 'negative')
  $('status').textContent =
    (pass ? 'Ready' : 'Blocked') + ' · ' + count + '/' + gates.length + ' passed'
  gates.forEach((g, i) => {
    let button = $('gate' + i)
    if (!button) {
      button = el('button')
      button.id = 'gate' + i
      button.onclick = () => {
        stop()
        gate = i
        selected = check(p, [...locked]).gates[i].node
        render()
        if (scale > 1) zoom(scale)
      }
      $('gates').append(button)
    }
    const next = g.pass ? 'pass' : 'fail'
    const flip = button.className !== next
    button.className = next
    button.setAttribute('aria-pressed', gate === i)
    button.setAttribute('aria-label', g.name + (g.pass ? ' passed' : ' failed'))
    const indicator = el('span', 'indicator')
    indicator.append(icon(g.pass ? 'pass' : 'close', 15))
    if (flip) pop(indicator, i * 45)
    button.replaceChildren(indicator, g.name)
  })
  const current = gates[gate]
  const note = el('span')
  if (current) {
    note.append(
      el('b', '', gate === 0 && current.pass ? 'File scope' : stage(current.node).name),
      el('p', '', current.reason),
    )
  } else
    note.append(
      el('b', '', stage(selected).name),
      el('p', '', 'No checks target this block in the current draft.'),
    )
  $('detail').replaceChildren(icon('inspect', 17), note)
}
function renderInspector() {
  const n = stage(selected)
  $('node').textContent = n.name
  $('path').textContent = n.file
  $('why').textContent = n.why
  $('code').textContent = n.code
  $('blockIcon').className = 'nodeIcon b-' + n.id
  $('blockIcon').replaceChildren(icon(n.icon, 22))
  $('lock').replaceChildren(
    icon(locked.has(selected) ? 'open' : 'lock', 16),
    locked.has(selected) ? 'Unlock' : 'Lock',
  )
  const diff = {
    view: [],
    menu: [
      ['Label', p.label],
      ['Style', p.style],
      ['Hint', p.hint || 'None'],
    ],
    store: p.data === 'keep' ? [] : [['Data', 'Clear']],
    csv: p.encoder === 'existing' ? [] : [['Encoder', 'Duplicate']],
    save: [['Click', p.action]],
  }[selected]
  $('diff').replaceChildren()
  if (!diff.length) $('diff').append(el('small', '', 'No changes'))
  for (const [key, value] of diff) {
    const row = el('div', 'row')
    row.append(el('small', '', key), el('code', '', value))
    $('diff').append(row)
  }
  enter($('pad'), 4)
}
function render() {
  const result = check(p, [...locked])
  $('message').hidden = true
  $('source').textContent = p === local ? 'Local JSON' : 'Fixture'
  $('bad').setAttribute('aria-pressed', p === first)
  $('good').setAttribute('aria-pressed', p === fixed)
  $('drafts').style.setProperty('--at', p === fixed ? 1 : 0)
  $('drafts').classList.toggle('inactive', p === local)
  $('custom').hidden = !local
  $('custom').setAttribute('aria-pressed', local === p)
  renderGraph(result)
  renderGates(result)
  renderInspector()
  const dl = $('download')
  if (dl.disabled && result.pass) pop(dl, 120)
  dl.disabled = !result.pass
  dl.replaceChildren(icon('down', 19))
  if (p.style !== 'icon') dl.append(el('span', '', 'Export CSV'))
  dl.title = 'Export CSV'
  dl.setAttribute('aria-label', dl.title)
  $('hint').textContent = result.gates.find((g) => g.name === 'UI copy').pass
    ? ''
    : 'Unapproved copy hidden'
  $('note').replaceChildren(
    icon(result.pass ? 'check' : 'lock', 15),
    result.pass ? 'Ready to export three readings.' : 'Resolve failed checks to export.',
  )
}
$('download').onclick = () => {
  if (!check(p, [...locked]).pass) return
  run(p, rows, (name, body) => downloadFile(name, body, 'text/csv'))
}
function drawReadings() {
  const values = rows.map((r) => Number(r[1])),
    min = Math.min(...values),
    max = Math.max(...values)
  const points = values.map((v, i) => [50 + i * 100, 57 - (44 * (v - min)) / (max - min || 1)])
  const line = 'M' + points.join('L')
  $('plot').insertAdjacentHTML(
    'beforeend',
    `<path d="${line}V70H50Z" fill="url(#area)"/><path class="series" pathLength="1" d="${line}"/>` +
      points.map(([x, y]) => `<circle r="4" cx="${x}" cy="${y}"/>`).join(''),
  )
  function choose(i) {
    $('reading').textContent = rows[i][1] + ' °C'
    enter($('reading'), 4)
    $('marker').style.transform = 'translate(' + points[i][0] + 'px,' + points[i][1] + 'px)'
    for (const [j, button] of Array.from($('samples').children).entries()) {
      button.setAttribute('aria-pressed', j === i)
      $('plot')
        .querySelectorAll('circle')
        [j].setAttribute('r', j === i ? 6 : 3.5)
    }
  }
  rows.forEach(([time, v], i) => {
    const button = el('button')
    button.append(el('small', '', time), el('b', '', v + ' °C'))
    button.onclick = () => choose(i)
    const dot = $('plot').querySelectorAll('circle')[i]
    dot.onclick = button.onclick
    dot.style.cursor = 'pointer'
    $('samples').append(button)
  })
  choose(rows.length - 1)
  return choose
}
const chooseReading = drawReadings()
function draft(candidate) {
  stop()
  p = candidate
  const result = check(p, [...locked])
  gate = p === first ? 1 : result.pass ? 5 : result.gates.findIndex((g) => !g.pass)
  selected = result.gates[gate].node
  render()
  if (scale > 1) zoom(scale)
}
$('bad').onclick = () => draft(first)
$('good').onclick = () => draft(fixed)
$('custom').onclick = () => draft(local)
$('reset').onclick = () => {
  importNumber++
  locked = new Set(locks)
  local = null
  chooseReading(rows.length - 1)
  draft(first)
  zoom(1)
  notify('Demo reset')
}
$('lock').onclick = () => {
  stop()
  if (locked.has(selected)) locked.delete(selected)
  else locked.add(selected)
  gate = 0
  render()
  notify(stage(selected).name + (locked.has(selected) ? ' locked' : ' unlocked'))
}
$('back').onclick = () =>
  map.scrollIntoView({ block: 'start', behavior: reduced.matches ? 'instant' : 'smooth' })
$('load').onclick = () => $('picker').click()
$('picker').onchange = async (event) => {
  const file = event.target.files[0]
  if (!file) return
  const attempt = ++importNumber
  event.target.value = ''
  try {
    if (file.size > 65536) throw Error('Choose a JSON file of 64 KiB or less.')
    const data = JSON.parse(await file.text())
    if (attempt !== importNumber) return
    const candidate = data?.proposal ?? data
    validate(candidate)
    local = candidate
    draft(local)
    notify('Proposal loaded')
  } catch (error) {
    if (attempt !== importNumber) return
    $('message').textContent =
      'Could not load proposal. ' +
      (error instanceof SyntaxError ? 'Check the JSON syntax.' : error.message)
    $('message').hidden = false
    $('message').scrollIntoView({ block: 'nearest' })
  }
}
$('expand').title = 'Expand map'
$('expand').setAttribute('aria-label', 'Expand map')
$('expand').append(icon('expand', 19))
render()
sizeMap()
new ResizeObserver(sizeMap).observe(viewport)
compact.addEventListener('change', sizeMap)
document.fonts.ready.then(sizeMap)
