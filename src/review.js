const snapshot = JSON.parse($('data').textContent)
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

let files = [],
  visible = [],
  limit = 60
function inspect(file) {
  $('filename').textContent = file ? display(file.path) : 'No file selected'
  $('copyPath').hidden = !file || !!file.pathBytes
  $('copyPath').onclick = () => copyText(file.path, 'File path')
  const failed = file && blocked(file)
  $('flow').replaceChildren()
  $('flow').hidden = !file
  if (file) {
    const stages = [
      ['branch', file.layers.join(' + ') || 'Unchanged', 'Git state', 'git'],
      [file.allowed ? 'open' : 'lock', file.allowed ? 'Listed' : 'Unlisted', 'Scope', 'policy'],
      [failed ? 'warn' : 'pass', label(file), 'Result', failed ? 'stop' : 'ok'],
    ]
    stages.forEach(([key, value, name, kind], i) => {
      const node = el('div', 'stage ' + kind)
      const symbol = el('div', 'symbol')
      symbol.append(icon(key, 22))
      pop(symbol, i * 90)
      node.append(symbol, el('small', '', name), el('b', '', value))
      $('flow').append(node)
    })
  }
  const [reason, advice] = !file
    ? ['No matching files', 'Change the filter or search to see other paths.']
    : file.pathBytes
      ? [
          'Unsupported filename',
          'Git returned a path that is not valid UTF-8. Rename the file and rerun the check.',
        ]
      : file.conflict
        ? ['Unresolved conflict', 'Resolve the merge conflict, then run the check again.']
        : failed
          ? [
              'Outside the approved list',
              'Review this edit separately or ask the agent to remove it from the patch.',
            ]
          : !file.layers.length
            ? [
                'Approved for this task',
                'Only the listed paths can change. Include both paths for renames.',
              ]
            : [
                'Within the approved list',
                'Review the diff and run the project tests to verify behavior.',
              ]
  $('reasonBox').className = failed ? 'stop' : file ? 'ok' : 'git'
  $('sign').replaceChildren(icon(failed ? 'warn' : file ? 'shield' : 'search', 20))
  $('reason').textContent = reason
  $('advice').textContent = advice
  enter($('info'))
}
function makeEntry(f) {
  const row = el('button', 'entry' + (blocked(f) ? ' bad' : ''))
  const column = el('span', 'file')
  column.append(
    el('code', '', display(f.path)),
    el('small', '', f.layers.join(' · ') || 'Unchanged'),
  )
  const chip = el('span', 'chip ' + (blocked(f) ? 'stop' : 'ok'))
  chip.append(icon(blocked(f) ? 'lock' : 'pass', 15), label(f))
  const ext = f.path.split('.').at(-1).toLowerCase()
  const type = el('span', 'type')
  if (['tsx', 'ts', 'js', 'jsx', 'css', 'md', 'py', 'rs', 'go', 'json'].includes(ext)) {
    type.textContent = ext.toUpperCase()
    type.dataset.kind = ext
  } else type.append(icon('file', 19))
  row.append(type, column, chip)
  row.setAttribute('aria-pressed', selected === f)
  row.onclick = () => {
    selected = f
    $('list').querySelector('[aria-pressed=true]')?.setAttribute('aria-pressed', false)
    row.setAttribute('aria-pressed', true)
    inspect(f)
    if (matchMedia('(max-width:760px)').matches && document.activeElement !== $('query')) {
      $('inspect').scrollIntoView({
        block: 'start',
        behavior: reduced.matches ? 'instant' : 'smooth',
      })
    }
  }
  return row
}
function appendPage(start) {
  const batch = visible.slice(start, limit)
  $('list').append(...batch.map(makeEntry))
  $('matches').textContent =
    Math.min(limit, visible.length) +
    ' of ' +
    visible.length +
    (visible.length === 1 ? ' file' : ' files')
  $('more').hidden = limit >= visible.length
}
function renderFiles() {
  const term = $('query').value.toLowerCase()
  visible = files.filter(
    (f) =>
      (filter === 'All' || (filter === 'Blocked' ? blocked(f) : !blocked(f))) &&
      display(f.path).toLowerCase().includes(term),
  )
  limit = 60
  if (!visible.slice(0, limit).includes(selected)) selected = visible[0]
  const list = $('list')
  list.replaceChildren()
  list.scrollTop = 0
  if (!visible.length) {
    const clear = el('button', 'soft', 'Clear filters')
    clear.onclick = () => {
      $('query').value = ''
      setFilter('All')
      $('query').focus()
    }
    const state = el('div', 'empty')
    state.append(icon('search', 26), el('b', '', 'No matching files'), clear)
    list.append(state)
  }
  appendPage(0)
  inspect(selected)
}
$('more').onclick = () => {
  const start = limit
  limit += 60
  appendPage(start)
  $('list').children[start]?.focus()
}
$('query').oninput = renderFiles
$('return').onclick = () => {
  const row = $('list').querySelector('[aria-pressed=true]') || $('query')
  row.focus({ preventScroll: true })
  row.scrollIntoView({ block: 'center' })
}
document.addEventListener('keydown', (e) => {
  if ($('reviewPane').hidden || $('briefDialog').open) return
  if (e.ctrlKey || e.altKey || e.metaKey) return
  if (e.key === '/' && e.target !== $('query')) {
    e.preventDefault()
    $('query').focus()
    $('query').select()
  }
  if (e.target.closest('.entry') && ['ArrowDown', 'ArrowUp'].includes(e.key)) {
    e.preventDefault()
    const next =
      e.key === 'ArrowDown' ? e.target.nextElementSibling : e.target.previousElementSibling
    if (next) {
      next.focus()
      next.click()
    }
  }
})
const options = ['All', 'Allowed', 'Blocked']
function setFilter(value) {
  filter = value
  for (const b of $('stats').querySelectorAll('button'))
    b.setAttribute('aria-pressed', b.dataset.filter === filter)
  $('filters').style.setProperty('--at', options.indexOf(filter))
  for (const b of $('filters').children) b.setAttribute('aria-pressed', b.textContent === filter)
  renderFiles()
}
for (const option of options) {
  const b = el('button', '', option)
  b.onclick = () => setFilter(option)
  $('filters').append(b)
}
function paintSummary(actual, failures) {
  const count = actual.length
  const idle = !count
  const state = failures ? 'stop' : idle ? 'git' : 'ok'
  $('ring').className = state
  $('ringIcon').replaceChildren(icon(failures ? 'warn' : idle ? 'shield' : 'pass', 30))
  $('pill').className = 'tag ' + (failures ? 'negative' : idle ? '' : 'positive')
  $('pill').textContent = failures ? 'Blocked' : count ? 'Passed' : snapshot ? 'Clean' : 'Ready'
  $('headline').textContent = failures
    ? failures + ' file' + (failures === 1 ? ' needs' : 's need') + ' review'
    : count
      ? 'All changes are in scope'
      : snapshot
        ? 'No changes detected'
        : 'Scope saved'
  pop($('ringIcon'))
  const allowedRatio = count ? (count - failures) / count : 1
  const setArc = (id, portion, offset) => {
    const circle = $(id)
    const length = portion * 100
    const gap = portion === 1 ? 0 : Math.min(2.5, length / 3)
    circle.style.strokeDashoffset = -(offset + gap / 2)
    circle.style.strokeDasharray = length - gap + ' 100'
  }
  setArc('clearArc', allowedRatio, 0)
  setArc('stopArc', 1 - allowedRatio, allowedRatio * 100)
  $('stats').replaceChildren()
  const stats = idle
    ? [
        ['shield', 'Listed', allowed.length, 'git'],
        ['files', 'Changed', 0, 'policy'],
      ]
    : [
        ['files', 'Changed', count, 'git'],
        ['check', 'Allowed', count - failures, 'ok'],
        ['lock', 'Blocked', failures, 'stop'],
      ]
  for (const [symbol, title, num, cls] of stats) {
    const stat = el(idle ? 'div' : 'button', 'stat ' + cls)
    if (!idle) {
      const value = title === 'Changed' ? 'All' : title
      stat.setAttribute('aria-label', 'Filter ' + title.toLowerCase() + ' files')
      stat.dataset.filter = value
      stat.onclick = () => {
        $('query').value = ''
        setFilter(value)
        if (!matchMedia('(min-width:761px)').matches)
          document
            .querySelector('.files')
            .scrollIntoView({ behavior: reduced.matches ? 'instant' : 'smooth', block: 'start' })
      }
    }
    const badge = el('div', 'statIcon')
    badge.append(icon(symbol, 20))
    stat.append(badge, el('b', '', num.toLocaleString()), el('small', '', title))
    $('stats').append(stat)
    pop(badge, $('stats').childElementCount * 50)
    enter(stat.querySelector('b'))
  }
}
function render() {
  const tour = steps[step]
  const actual = snapshot ? snapshot.files : tour.files
  files = actual.length
    ? [...actual].sort(blockedFirst)
    : allowed.map((path) => ({ path, layers: [], allowed: true }))
  if (!snapshot) {
    $('index').textContent = 'Step ' + (step + 1) + ' of ' + steps.length
    $('title').textContent = tour.title
    $('subtitle').textContent = tour.subtitle
    $('cmd').textContent = tour.command
    $('prev').disabled = step === 0
    $('next').replaceChildren(tour.next, icon(step === steps.length - 1 ? 'replay' : 'arrow'))
    Array.from($('steps').children).forEach((b, n) => b.setAttribute('aria-pressed', step === n))
    enter($('title'))
    enter($('cmd'))
  }
  paintSummary(actual, actual.filter(blocked).length)
  $('filesTitle').textContent = actual.length ? 'Files' : 'Approved files'
  $('filters').hidden = !actual.length
  $('query').value = ''
  selected = null
  $('scope').open = false
  setFilter('All')
}
$('allowTitle').textContent = 'Approved paths (' + allowed.length + ')'
$('scope').ontoggle = () => {
  if ($('scope').open && !$('allowed').childElementCount) {
    const fragment = document.createDocumentFragment()
    for (const path of allowed) fragment.append(el('li', '', display(path)))
    $('allowed').append(fragment)
  }
}
let mapSelection, selectedFeatureBrief
if (snapshot) {
  for (const id of ['save', 'share', 'real']) $(id).hidden = false
  for (const key of ['base', 'head']) {
    $(key).textContent = snapshot[key].slice(0, 8)
    $(key).title = snapshot[key]
  }
  $('foot').textContent = 'Local snapshot · Run patchknot review to refresh.'
  $('save').onclick = () =>
    downloadFile(
      snapshot.graph ? 'patchknot-map.json' : 'patchknot-review.json',
      JSON.stringify(snapshot, null, 2),
      'application/json',
    )
  function fullReview() {
    return [
      'PatchKnot file review · ' + (snapshot.pass ? 'PASS' : 'BLOCKED'),
      'Base ' + snapshot.base,
      'HEAD ' + snapshot.head,
      ...files.map(
        (f) =>
          label(f) + ' "' + display(f.path) + '" (' + (f.layers.join(', ') || 'unchanged') + ')',
      ),
    ].join('\n')
  }
  function compactText() {
    if (selectedFeatureBrief && !$('featurePane').hidden) return selectedFeatureBrief()
    return brief(
      snapshot,
      snapshot.graph ? ($('reviewPane').hidden ? mapSelection : selected?.path) : undefined,
    )
  }
  const preview = $('briefDialog')
  function previewMode(full) {
    const body = full ? fullReview() : compactText()
    const size = byteCount(body)
    $('briefText').textContent = body
    $('briefText').scrollTop = 0
    $('briefSize').textContent =
      size.toLocaleString() + (full ? ' bytes' : ' / ' + briefBytes + ' bytes')
    $('byteTrack').hidden = full
    $('byteTrack').firstElementChild.style.transform = 'scaleX(' + size / briefBytes + ')'
    $('briefModes').style.setProperty('--at', full ? 1 : 0)
    $('compactMode').setAttribute('aria-pressed', !full)
    $('fullMode').setAttribute('aria-pressed', full)
    $('copyPreview').onclick = () => {
      preview.close()
      copyText(body, full ? 'Review' : 'Brief')
    }
    enter($('briefText'), 4)
  }
  $('handoff').onclick = () => {
    const body = compactText()
    copyText(body, byteCount(body) + '-byte brief')
  }
  $('openBrief').onclick = () => {
    $('briefModes').hidden = !snapshot.allowed.length
    preview.showModal()
    previewMode(false)
  }
  $('closeBrief').onclick = () => preview.close()
  $('compactMode').onclick = () => previewMode(false)
  $('fullMode').onclick = () => previewMode(true)
} else {
  for (const id of ['tour', 'command']) $(id).hidden = false
  $('mode').textContent = 'Guided demo'
  $('foot').textContent = 'Lobby example · Sample data only'
  $('prev').onclick = () => {
    step = Math.max(0, step - 1)
    render()
  }
  $('next').onclick = () => {
    step = (step + 1) % steps.length
    render()
  }
  steps.forEach((s, i) => {
    const btn = el('button')
    btn.title = s.title
    btn.setAttribute('aria-label', s.title)
    btn.onclick = () => {
      step = i
      render()
    }
    $('steps').append(btn)
  })
  $('copy').onclick = () => copyText($('cmd').textContent, 'Command')
}
if (!snapshot?.graph || snapshot.allowed.length) render()
