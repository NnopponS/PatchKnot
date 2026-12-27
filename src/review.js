const byId = (id) => document.getElementById(id)
const snapshot = JSON.parse(byId('data').textContent)
const permitted = ['src/Lobby.tsx', 'tests/lobby.test.ts']
const extra = 'src/roomStore.ts'
const steps = [
  {
    title: 'Set the boundaries',
    subtitle: 'Allow the lobby and its test to change. Keep room storage outside the task.',
    command: 'patchknot init ' + permitted.join(' '),
    next: 'Check edits',
    files: [],
  },
  {
    title: 'Catch an extra edit',
    subtitle: 'The agent also changed room storage. Select a file to see why it passed or failed.',
    command: 'patchknot check',
    next: 'Review fix',
    files: [
      { path: extra, layers: ['unstaged'], allowed: false },
      { path: permitted[0], layers: ['staged'], allowed: true },
      { path: permitted[1], layers: ['untracked'], allowed: true },
    ],
  },
  {
    title: 'Verify the smaller patch',
    subtitle:
      'The agent removed the unrelated edit. Review both files, then run your project tests.',
    command: 'patchknot review',
    next: 'Replay',
    files: [
      { path: permitted[0], layers: ['committed'], allowed: true },
      { path: permitted[1], layers: ['staged'], allowed: true },
    ],
  },
]
const icons = {
  pass: 'M4 12l5 5L20 6',
  warn: 'M12 7v6m0 4v.1M12 2 2 21h20L12 2Z',
  file: 'M5 2h9l5 5v15H5zM14 2v6h5M9 13h6M9 17h4',
  lock: 'M5 10h14v11H5zM8 10V7a4 4 0 018 0v3',
  open: 'M5 10h14v11H5zM8 10V7a4 4 0 018 0',
  branch: 'M6 3v12m0 0a3 3 0 1 0 .01 0M18 9a3 3 0 1 0-.01 0M18 9q0 7-9 8',
  arrow: 'M4 12h16m-6-6 6 6-6 6',
  replay: 'M3 11a9 9 0 1 1 2 7M3 4v7h7',
}
function icon(key, size = 18) {
  const el = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  el.setAttribute('viewBox', '0 0 24 24')
  el.setAttribute('width', size)
  el.setAttribute('height', size)
  el.setAttribute('aria-hidden', 'true')
  const path = document.createElementNS(el.namespaceURI, 'path')
  path.setAttribute('d', icons[key])
  el.append(path)
  return el
}
function el(tag, cls, text) {
  const element = document.createElement(tag)
  element.className = cls
  if (text !== undefined) element.textContent = text
  return element
}
const display = (path) =>
  JSON.stringify(path)
    .slice(1, -1)
    .replace(
      /[\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g,
      (c) => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'),
    )
const blocked = (f) => f.conflict || !f.allowed
let step = 0,
  filter = 'All',
  selected = null
const allowed = snapshot ? snapshot.allowed : permitted
const label = (f) =>
  f.conflict ? 'Conflict' : !f.allowed ? 'Blocked' : f.layers.length ? 'Allowed' : 'In scope'
const blockedFirst = (a, b) => Number(blocked(b)) - Number(blocked(a))

function inspect(file) {
  byId('filename').textContent = file ? display(file.path) : 'No file selected'
  const failed = file && blocked(file)
  byId('flow').replaceChildren()
  byId('flow').hidden = !file
  if (file) {
    const stages = [
      ['branch', file.layers.join(' + ') || 'Unchanged', 'Git state'],
      [file.allowed ? 'open' : 'lock', file.allowed ? 'Listed' : 'Unlisted', 'Scope'],
      [failed ? 'warn' : 'pass', label(file), 'Result'],
    ]
    stages.forEach(([key, value, name], i) => {
      const node = el('div', 'stage' + (i === 2 ? (failed ? ' danger' : ' success') : ''))
      node.append(icon(key, 22), el('small', '', name), el('b', '', value))
      if (i) byId('flow').append(icon('arrow', 16))
      byId('flow').append(node)
    })
  }
  const [reason, advice] = !file
    ? ['No matching files', 'Choose another filter to inspect the snapshot.']
    : file.conflict
      ? [
          'Unresolved merge conflict',
          'Resolve the conflict and check again. Conflicts block even approved paths.',
        ]
      : failed
        ? [
            'Outside the approved list',
            'Inspect this edit with the agent. Keep unrelated work separate and run the check again.',
          ]
        : !file.layers.length
          ? [
              'Approved for this task',
              'This path can change. New files and renamed paths must be listed explicitly.',
            ]
          : [
              'Matches the approved list',
              'The path is in scope. Review the diff and test the behavior before accepting it.',
            ]
  byId('reason').textContent = reason
  byId('advice').textContent = advice
}
function renderFiles(files) {
  const visible = files.filter(
    (f) => filter === 'All' || (filter === 'Blocked' ? blocked(f) : !blocked(f)),
  )
  if (!visible.includes(selected)) selected = visible[0]
  const list = byId('list')
  list.replaceChildren()
  if (!visible.length) list.append(el('p', 'empty', 'No matching files.'))
  for (const f of visible) {
    const row = el('button', 'entry' + (blocked(f) ? ' bad' : ''))
    const name = el('span', 'file')
    name.append(
      el('code', '', display(f.path)),
      el('small', '', f.layers.join(' · ') || 'Unchanged'),
    )
    const state = el('span', 'chip')
    state.append(icon(blocked(f) ? 'lock' : 'pass', 15), label(f))
    row.append(icon('file', 21), name, state)
    row.setAttribute('aria-pressed', selected === f)
    row.onclick = () => {
      selected = f
      for (const item of list.children) item.setAttribute('aria-pressed', item === row)
      inspect(f)
      if (matchMedia('(max-width:740px)').matches) byId('info').scrollIntoView({ block: 'nearest' })
    }
    list.append(row)
  }
  inspect(selected)
}
function render() {
  const tour = steps[step]
  const actual = snapshot ? snapshot.files : tour.files
  const failures = actual.filter(blocked).length
  const files = actual.length
    ? [...actual].sort(blockedFirst)
    : allowed.map((path) => ({ path, layers: [], allowed: true }))
  if (!snapshot) {
    byId('index').textContent = 'GUIDED DEMO    /    0' + (step + 1) + ' OF 0' + steps.length
    byId('title').textContent = tour.title
    byId('subtitle').textContent = tour.subtitle
    byId('cmd').textContent = tour.command
    byId('copy').textContent = 'Copy'
    byId('prev').disabled = step === 0
    byId('next').replaceChildren(tour.next, icon(step === steps.length - 1 ? 'replay' : 'arrow'))
    Array.from(byId('steps').children).forEach((b, n) => b.setAttribute('aria-pressed', step === n))
  }
  byId('summary').className = failures ? 'bad' : ''
  byId('pill').replaceChildren(
    icon(failures ? 'warn' : 'pass', 16),
    failures ? 'Blocked' : actual.length ? 'Passed' : snapshot ? 'Clean' : 'Ready',
  )
  byId('headline').textContent = failures
    ? failures +
      ' file' +
      (failures === 1 ? '' : 's') +
      ' need' +
      (failures === 1 ? 's' : '') +
      ' review'
    : actual.length
      ? 'All changes are in scope'
      : snapshot
        ? 'No changes detected'
        : 'Scope saved'
  byId('totals').textContent = allowed.length + ' approved  /  ' + actual.length + ' changed'
  const filters = byId('filters')
  filters.replaceChildren()
  if (actual.length) {
    for (const option of ['All', 'Allowed', 'Blocked']) {
      const btn = el('button', '', option)
      btn.setAttribute('aria-pressed', option === filter)
      btn.onclick = () => {
        filter = option
        for (const item of filters.children) item.setAttribute('aria-pressed', item === btn)
        renderFiles(files)
      }
      filters.append(btn)
    }
  }
  renderFiles(files)
}
function jump(n) {
  step = n
  filter = 'All'
  selected = null
  byId('scope').open = false
  render()
}
byId('allowTitle').textContent = 'Approved paths (' + allowed.length + ')'
for (const path of allowed) byId('allowed').append(el('li', '', display(path)))
if (snapshot) {
  byId('save').hidden = false
  byId('real').hidden = false
  byId('revs').textContent =
    'Base ' + snapshot.base.slice(0, 8) + ' → HEAD ' + snapshot.head.slice(0, 8)
  byId('foot').textContent = 'Static report. Rerun patchknot review after editing.'
  byId('save').onclick = () => {
    const a = document.createElement('a')
    a.download = 'patchknot-review.json'
    a.href = URL.createObjectURL(
      new Blob([JSON.stringify(snapshot, null, 2)], { type: 'application/json' }),
    )
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 2000)
  }
} else {
  for (const id of ['tour', 'command', 'steps']) byId(id).hidden = false
  byId('mode').textContent = 'Lobby example'
  byId('foot').textContent = 'Sample changes only. No repository access.'
  byId('prev').onclick = () => jump(Math.max(0, step - 1))
  byId('next').onclick = () => jump((step + 1) % steps.length)
  steps.forEach((s, i) => {
    const btn = el('button', '', i + 1)
    btn.title = s.title
    btn.setAttribute('aria-label', s.title)
    btn.onclick = () => jump(i)
    byId('steps').append(btn)
  })
  byId('copy').onclick = async () => {
    try {
      await navigator.clipboard.writeText(byId('cmd').textContent)
      byId('copy').textContent = 'Copied'
    } catch {
      const range = document.createRange()
      range.selectNodeContents(byId('cmd'))
      getSelection().removeAllRanges()
      getSelection().addRange(range)
      byId('copy').textContent = 'Selected'
    }
  }
}
render()
