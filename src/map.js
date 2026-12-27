function mountMap(report) {
  const { nodes, links, cycles, name } = report.graph
  const scoped = report.allowed.length > 0
  const sample = !!report.graph.example
  const lookup = new Map(report.files.map((file) => [file.path, file]))
  const approved = new Set(report.allowed)
  const draft = new Set(approved)
  const blockedPaths = new Set(report.blocked)
  const index = graphIndex(report)
  const { into, out, all } = index
  const title = (i) => display(nodes[i].path)
  const fileName = (i) => title(i).split('/').at(-1)
  const folder = (i) => title(i).split('/').slice(0, -1).join('/') || '.'
  const touched = (i) => lookup.has(nodes[i].path)
  const blocked = (i) => blockedPaths.has(nodes[i].path)
  const skippedFeatures = new Set(report.graph.features?.skipped)
  const baseGaps = new Set(report.graph.features?.historyGaps)
  const issue = (i) => scanGap(nodes[i]) || skippedFeatures.has(i) || baseGaps.has(i)
  const state = (i) =>
    blocked(i)
      ? 'Blocked'
      : touched(i)
        ? scoped
          ? 'Allowed'
          : 'Changed'
        : approved.has(nodes[i].path)
          ? 'Listed'
          : ''
  let depthFilter = 0
  let active = all[0],
    mode = 0,
    limits = 60,
    trail = [],
    trace = null,
    timer = null,
    impact = [],
    arrival
  const pages = [0, 0]
  const narrow = matchMedia('(max-width:600px)')
  const incoming = $('incoming'),
    outgoing = $('outgoing'),
    center = $('center')
  const pane = $('mapPane')
  document.title = display(name) + ' · PatchKnot'
  $('mode').textContent = sample ? 'Offline demo' : 'Repository'
  $('repoName').textContent = display(name)
  $('repoHead').append(sample ? 'Sample repository' : 'Working tree · ' + report.head.slice(0, 8))
  const features = report.graph.features
    ? mountFeatures(report, {
        index,
        draft,
        state,
        openFile(id) {
          switchPane('map')
          jump(id)
          $('filePicker').focus({ preventScroll: true })
        },
        toggle: toggleDraft,
        coverage: () => $('coverage').showModal(),
      })
    : null
  $('featureTip').hidden = !!features
  $('mapTabs').hidden = !scoped && !features
  $('showFeatures').hidden = !features
  $('showReview').hidden = !scoped
  const tabs = [...$('mapTabs').children].filter((button) => !button.hidden)
  $('mapTabs').style.setProperty('--count', tabs.length)
  $('mapTabs').classList.toggle('three', tabs.length === 3)
  $('showReview').append(' (' + report.changed.length + ')')
  $('changeInfo').classList.add(
    report.blocked.length ? 'negative' : scoped ? 'positive' : 'neutral',
  )
  $('changeInfo').append(
    icon(report.blocked.length ? 'warn' : scoped ? 'check' : 'branch', 16),
    report.changed.length +
      ' changed' +
      (report.blocked.length
        ? ' · ' + report.blocked.length + ' blocked'
        : scoped
          ? ' · Passed'
          : ' · No scope'),
  )
  const gaps = all.filter(issue)
  const unresolved = nodes.reduce((n, v) => n + (v.unresolved || 0), 0)
  $('scan').append(
    nodes.length +
      ' files · ' +
      links.length +
      ' links' +
      (gaps.length ? ' · ' + gaps.length + (gaps.length === 1 ? ' gap' : ' gaps') : ''),
  )
  $('scan').title = 'Map details'
  $('scan').classList.toggle('warn', !!gaps.length)
  $('cycles').append(cycles + ' circular ' + (cycles === 1 ? 'group' : 'groups'))
  $('cycles').classList.toggle('warn', !!cycles)
  for (const [label, count] of [
    ['Files and scope paths', nodes.length],
    ['JS / TS files parsed', nodes.filter((n) => n.status === 'parsed').length],
    ['Other file types', nodes.filter((n) => n.status === 'asset').length],
    ['Unavailable or skipped', nodes.filter((n) => !['asset', 'parsed'].includes(n.status)).length],
    ['Unresolved relative references', unresolved],
    ['Local links', links.length],
    ['Circular groups', cycles],
  ]) {
    const row = el('div', 'row')
    row.append(label, el('b', '', count))
    $('totals').append(row)
  }
  if (skippedFeatures.size) {
    const row = el('div', 'row')
    row.append('Feature scan skipped', el('b', '', skippedFeatures.size))
    $('totals').append(row)
  }
  if (baseGaps.size) {
    const row = el('div', 'row')
    row.append('Base comparison skipped', el('b', '', baseGaps.size))
    $('totals').append(row)
  }
  const details = {
    asset: 'Only JavaScript and TypeScript files are parsed for imports.',
    missing: 'Missing from the working tree inventory. Previous contents are not scanned.',
    unparsed: 'The parser could not read this file. Its outgoing links may be missing.',
    symlink: 'Symbolic links are skipped.',
    oversize: 'Over the 1 MiB scan limit.',
    unsupported: 'Unsupported path. No source was read.',
    skipped: 'Not a regular file.',
    unreadable: 'File unavailable. Run the map again after checking access.',
    limit: 'Repository scan limit reached. Some links may be missing.',
    parsed: '',
  }
  const status = (i) =>
    details[nodes[i].status] +
    (skippedFeatures.has(i) ? ' Feature scan incomplete.' : '') +
    (baseGaps.has(i) ? ' Base comparison unavailable.' : '') +
    (nodes[i].unresolved ? ' ' + nodes[i].unresolved + ' unresolved relative reference(s).' : '')
  for (const dialog of document.querySelectorAll('.mapDialog')) {
    dialog.querySelector('.sectionhead button').onclick = () => dialog.close()
    dialog.addEventListener('click', (e) => {
      if (e.target !== dialog) return
      const r = dialog.getBoundingClientRect()
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)
        dialog.close()
    })
  }
  function stopTrace() {
    clearTimeout(timer)
    trace = null
    $('network').classList.remove('tracing')
  }
  $('openBrief').addEventListener('click', () => {
    if (trace) {
      stopTrace()
      drawImpact()
    }
  })
  function paintTrail() {
    const bar = $('trailBar')
    bar.hidden = !trail.length
    const journey = $('journey')
    journey.replaceChildren()
    if (bar.hidden) return
    const count = narrow.matches ? 2 : 4
    const offset = Math.max(0, trail.length - count + 1)
    for (let i = offset; i <= trail.length; i++) {
      if (i !== offset) journey.append(icon('right', 14))
      const current = i === trail.length
      const id = current ? active : trail[i]
      const b = el(current ? 'span' : 'button', 'cut', fileName(id))
      b.title = title(id)
      if (!current) b.onclick = () => rewind(i)
      journey.append(b)
    }
    enter(journey, 3)
  }
  function rewind(index) {
    stopTrace()
    active = trail[index]
    trail.length = index
    arrival = null
    pages.fill(0)
    paint()
  }
  $('origin').onclick = () => rewind(0)

  function switchPane(view) {
    stopTrace()
    const map = view === 'map'
    $('reviewPane').hidden = view !== 'review'
    pane.hidden = !map
    features?.show(view === 'features')
    tabs.forEach((tab, i) => {
      const on = tab.id.toLowerCase() === 'show' + view
      if (on) $('mapTabs').style.setProperty('--at', i)
      tab.setAttribute('aria-pressed', on)
    })
    $('foot').textContent = sample
      ? 'Sample data · Run patchknot map' +
        (features ? ' --features' : '') +
        ' in your own project.'
      : 'Local snapshot · Run patchknot map' + (features ? ' --features' : '') + ' to refresh.'
    if (map) paint()
    else if (view === 'review') enter($('reviewPane'))
  }
  $('showFeatures').onclick = () => switchPane('features')
  $('showMap').onclick = () => {
    if (!pane.hidden) return
    const where =
      !$('reviewPane').hidden && selected && nodes.findIndex((n) => n.path === selected.path)
    if (Number.isInteger(where) && where >= 0 && where !== active) {
      trail.push(active)
      active = where
      arrival = null
      pages.fill(0)
    }
    switchPane('map')
  }
  $('showReview').onclick = () => {
    if (!$('reviewPane').hidden) return
    const target = features?.file() ?? active
    const file = files.find((f) => f.path === nodes[target]?.path)
    if (file) {
      $('query').value = ''
      setFilter('All')
      selected = file
      if (files.indexOf(file) >= 60) $('query').value = display(file.path)
      renderFiles()
    }
    switchPane('review')
  }
  function jump(id, via = null, playing = false) {
    if (!playing) stopTrace()
    if (active !== id && active !== undefined) trail.push(active)
    active = id
    arrival = via
    pages.fill(0)
    paint()
    if (narrow.matches && !playing)
      $('network').scrollIntoView({
        block: 'center',
        behavior: reduced.matches ? 'instant' : 'smooth',
      })
  }
  $('prevFile').onclick = () => rewind(trail.length - 1)
  function emphasize(card, on) {
    if (!card) return
    const key = card.dataset.edge
    const wire = $('lines').querySelector('[data-edge="' + key + '"]')
    card.classList.toggle('lit', on)
    wire?.classList.toggle('lit', on)
    $('lines').classList.toggle('emphasis', !!$('lines').querySelector('.lit'))
  }
  function linkEvents(button, getCard) {
    for (const type of ['pointerenter', 'focus', 'pointerleave', 'blur']) {
      button.addEventListener(type, () =>
        emphasize(getCard(), type === 'pointerenter' || type === 'focus'),
      )
    }
  }
  function tile(i, link) {
    const path = nodes[i].path
    const b = el(
      'button',
      'tile ' + (blocked(i) ? 'stop' : touched(i) ? (scoped ? 'ok' : 'git') : ''),
    )
    const row = el('div', 'row')
    const ext = path.includes('.') ? path.split('.').at(-1).toLowerCase() : ''
    const type = el('span', 'type')
    if (/^[a-z0-9]{1,4}$/.test(ext)) {
      type.textContent = ext.toUpperCase()
      type.dataset.kind = ext
    } else type.append(icon('file', 16))
    row.append(type)
    if (state(i)) row.append(el('span', 'flag', state(i)))
    else if (nodes[i].cycle) row.append(icon('replay', 15))
    b.dataset.node = i
    if (link) {
      b.dataset.edge = link.from + '-' + link.to
      linkEvents(b, () => b)
    }
    b.title =
      title(i) + (link ? ' · ' + link.kind + ' at ' + title(link.from) + ':' + link.line : '')
    b.setAttribute('aria-label', b.title + (state(i) ? ' · ' + state(i) : ''))
    b.append(row, el('b', '', fileName(i)), el('small', '', folder(i)))
    b.onclick = () => {
      if (link) jump(i, link)
      else {
        $('current').scrollIntoView({
          block: 'center',
          behavior: reduced.matches ? 'instant' : 'smooth',
        })
        $('pathCopy').focus({ preventScroll: true })
      }
    }
    return b
  }
  function lane(target, items, side) {
    const size = narrow.matches ? 2 : 3
    const count = Math.ceil(items.length / size)
    const page = (pages[side] = Math.max(0, Math.min(pages[side], count - 1)))
    const head = el('h3', '', side ? 'Imports' : 'Imported by')
    head.append(el('span', '', items.length))
    target.replaceChildren(head)
    if (!items.length)
      target.append(el('span', 'none', side ? 'No local imports' : 'No local importers'))
    for (const link of items.slice(page * size, page * size + size))
      target.append(tile(side ? link.to : link.from, link))
    if (count > 1) {
      const controls = el('div', 'page')
      for (const dir of [-1, 1]) {
        const btn = el('button', 'icon')
        btn.append(icon(dir === 1 ? 'arrow' : 'back', 16))
        btn.disabled = page + dir < 0 || page + dir >= count
        btn.setAttribute(
          'aria-label',
          (dir === 1 ? 'Next ' : 'Previous ') + (side ? 'imports' : 'importers'),
        )
        btn.onclick = () => {
          stopTrace()
          pages[side] += dir
          paint()
        }
        controls.append(btn)
        if (dir < 0) controls.append(el('small', '', page + 1 + ' / ' + count))
      }
      target.append(controls)
    }
  }
  function draw() {
    if (pane.hidden || center.hidden || !center.querySelector('.tile')) return
    const svg = $('lines')
    const vertical = narrow.matches
    const point = (node, end) => {
      const r = {
        x: node.offsetLeft + node.parentElement.offsetLeft,
        y: node.offsetTop + node.parentElement.offsetTop,
        width: node.offsetWidth,
        height: node.offsetHeight,
      }
      return [
        r.x + r.width * (vertical ? 0.5 : end ? 1 : 0),
        r.y + r.height * (vertical ? (end ? 1 : 0) : 0.5),
      ]
    }
    let html = ''
    const pivot = center.querySelector('.tile')
    for (const side of [incoming, outgoing])
      for (const card of side.querySelectorAll('.tile')) {
        const [x, y] = point(side === incoming ? card : pivot, true)
        const [u, v] = point(side === incoming ? pivot : card, false)
        const midX = (x + u) / 2,
          midY = (y + v) / 2
        const d =
          'M' +
          x +
          ' ' +
          y +
          ' C' +
          (vertical ? [x, midY, u, midY] : [midX, y, midX, v]).join(' ') +
          ' ' +
          u +
          ' ' +
          v
        const direction = side === incoming ? 'in' : 'out'
        const offset = side === incoming ? 0 : 0.22
        html += `<g class="${direction}" data-edge="${card.dataset.edge}" style="--lag:${offset}s">
          <path class="cord" d="${d}"/>
          <path class="pulse" pathLength="100" d="${d}"/>
          <circle cx="${x}" cy="${y}" r="3"/>
          <path transform="translate(${u} ${v}) rotate(${vertical ? 90 : 0})" d="M-10 -4L-1 0L-10 4Z"/>
        </g>`
      }
    svg.innerHTML = html
    svg.classList.remove('emphasis')
    for (const card of $('network').querySelectorAll('.tile.lit')) emphasize(card, true)
  }
  function tilePositions() {
    const positions = new Map()
    if (!reduced.matches)
      for (const card of $('network').querySelectorAll('.tile')) {
        if (card.getClientRects().length)
          positions.set(card.dataset.node, card.getBoundingClientRect())
      }
    return positions
  }
  function animateTiles(previous) {
    if (reduced.matches) return
    const cards = Array.from($('network').querySelectorAll('.tile')).filter(
      (b) => b.getClientRects().length,
    )
    const boxes = cards.map((b) => b.getBoundingClientRect())
    cards.forEach((b, index) => {
      const old = previous.get(b.dataset.node),
        now = boxes[index]
      const pivot = b.parentElement === center
      const dx = old ? old.left - now.left : 0,
        dy = old ? old.top - now.top : 10
      if (old && Math.abs(dx) + Math.abs(dy) < 1) return
      const start =
        'translate(' + dx + 'px,' + dy + 'px) scale(' + (old?.width / now.width || 0.965) + ')'
      motion(
        b,
        [
          { opacity: old ? 1 : 0, transform: start, zIndex: pivot ? '3' : '2' },
          { opacity: 1, transform: 'none', zIndex: pivot ? '3' : '2' },
        ],
        { duration: old ? 435 : 350, delay: old ? 0 : 20 * index, fill: 'backwards' },
      )
    })
  }
  function network() {
    const isolated = active === undefined || (!into[active].length && !out[active].length)
    center.hidden = incoming.hidden = outgoing.hidden = isolated
    $('emptyMap').hidden = !isolated
    $('lines').replaceChildren()
    if (isolated) {
      const empty = $('emptyMap')
      empty.replaceChildren()
      if (active === undefined) {
        empty.append(icon('files', 32), el('b', '', 'No files in this snapshot'))
        return
      }
      const item = tile(active)
      item.style.maxWidth = '225px'
      empty.append(item, el('p', '', 'No local links found for this file.'))
      const nearby = all.filter((i) => i !== active && folder(i) === folder(active)).slice(0, 4)
      if (nearby.length) {
        const list = el('div')
        list.id = 'siblings'
        for (const i of nearby) {
          const b = el('button', '', fileName(i))
          b.onclick = () => jump(i)
          list.append(b)
        }
        empty.append(el('small', '', 'In the same folder'), list)
      }
      return
    }
    lane(incoming, into[active], 0)
    lane(outgoing, out[active], 1)
    center.replaceChildren(el('h3', '', 'Selected file'), tile(active))
    draw()
  }
  function importers(start) {
    const queue = [{ id: start, depth: 0 }]
    const seen = new Set([start])
    for (let x = 0; x < queue.length; x++) {
      const parent = queue[x]
      for (const link of into[parent.id]) {
        if (seen.has(link.from)) continue
        seen.add(link.from)
        queue.push({ id: link.from, parent, depth: parent.depth + 1, link })
      }
    }
    return queue.slice(1)
  }
  function tracePath(end) {
    const steps = []
    for (let s = end; s.parent; s = s.parent) steps.push(s)
    return steps.reverse().slice(0, 8)
  }
  function drawImpact() {
    impact = importers(active)
    const list = $('impactList')
    list.replaceChildren()
    $('impactTitle').textContent = 'Impact · ' + impact.length
    $('playTrace').disabled = !impact.length && !trace
    const label = trace ? 'Stop' : 'Trace'
    $('playTrace').setAttribute('aria-label', label)
    $('playTrace').replaceChildren(icon(trace ? 'stop' : 'play', 15), el('span', '', label))
    $('playTrace').classList.toggle('playing', !!trace)
    $('network').classList.toggle('tracing', !!trace)
    const direct = impact.filter((item) => item.depth === 1).length
    $('depth').hidden = $('impactAll').hidden = !impact.length
    $('impactAll').setAttribute('aria-pressed', depthFilter === 0)
    for (const [id, count, k] of [
      ['direct', direct, 1],
      ['indirect', impact.length - direct, 2],
    ]) {
      const button = $(id)
      button.disabled = count === 0
      button.setAttribute('aria-pressed', depthFilter === k)
      const meter = el('span', 'meter')
      const bar = el('i')
      bar.style.width = (100 * count) / (impact.length || 1) + '%'
      meter.append(bar)
      button.replaceChildren(
        el('span', '', k === 1 ? 'Direct' : 'Indirect'),
        el('b', '', count),
        meter,
      )
    }
    const visible = impact.filter(
      (s) => !depthFilter || (depthFilter === 1 ? s.depth === 1 : s.depth > 1),
    )

    $('traceState').textContent = trace
      ? 'Step ' + trace.at + ' of ' + trace.steps.length + ' · following importers'
      : impact.length
        ? ''
        : 'No other importers found in this scan.'
    function more(from) {
      for (const s of visible.slice(from, from + 24)) {
        const b = el('button')
        const row = el('span')
        row.append(
          el('b', 'cut', fileName(s.id)),
          el(
            'small',
            'cut',
            s.depth === 1 ? 'Direct · line ' + s.link.line : 'via ' + fileName(s.parent.id),
          ),
        )
        b.append(el('i', '', s.depth), row, icon('right', 15))
        b.title = title(s.id) + ' · ' + s.depth + ' hop(s)'
        linkEvents(b, () => incoming.querySelector('[data-node="' + s.id + '"]'))
        b.onclick = () => jump(s.id, s.link)
        list.append(b)
      }
      if (visible.length > from + 24) {
        const next = el('button', 'soft', 'Show more')
        next.onclick = () => {
          next.remove()
          more(from + 24)
        }
        list.append(next)
      }
    }
    more(0)
    list.scrollTop = 0
  }
  for (const [id, k] of [
    ['impactAll', 0],
    ['direct', 1],
    ['indirect', 2],
  ]) {
    $(id).onclick = () => {
      stopTrace()
      depthFilter = depthFilter === k ? 0 : k
      drawImpact()
      enter($('impactList'), 5)
    }
  }
  $('playTrace').onclick = () => {
    if (trace) {
      stopTrace()
      drawImpact()
      return
    }
    trace = { steps: tracePath(impact.at(-1)), at: 0 }
    function step() {
      if (trace.at === trace.steps.length) {
        stopTrace()
        drawImpact()
        return
      }
      const s = trace.steps[trace.at++]
      jump(s.id, s.link, true)
      timer = setTimeout(step, 1450)
    }
    step()
  }
  function updateDraft() {
    features?.refreshDraft()
    $('scopeEdit').title = 'Draft scope · ' + draft.size
    $('scopeEdit').setAttribute('aria-label', $('scopeEdit').title)
    $('scopeEdit').replaceChildren(
      icon('shield'),
      'Draft scope' + (draft.size ? ' · ' + draft.size : ''),
    )
    if (active === undefined) return
    const path = nodes[active].path,
      has = draft.has(path)
    $('include').setAttribute('aria-pressed', has)
    $('include').disabled = nodes[active].status === 'unsupported'
    $('include').replaceChildren(
      icon(has ? 'minus' : 'plus'),
      has ? 'Remove from draft' : 'Add to draft',
    )
  }
  function paint() {
    const previous = tilePositions()
    depthFilter = 0
    mapSelection = nodes[active]?.path
    $('prevFile').disabled = !trail.length
    network()
    animateTiles(previous)
    paintTrail()
    updateDraft()
    $('impact').hidden = $('current').hidden = $('pathCopy').hidden = active === undefined
    if (active === undefined) return
    const n = nodes[active],
      file = lookup.get(n.path)
    $('pathCopy').hidden = n.path.startsWith('/')
    $('focusPath').replaceChildren(el('small', '', folder(active) + '/'), fileName(active))
    const tags = $('tags')
    tags.replaceChildren()
    if (file) tags.append(el('span', 'tag neutral', file.layers.join(' · ')))
    tags.append(
      el(
        'span',
        'tag ' + (blocked(active) ? 'negative' : approved.has(n.path) ? 'positive' : 'neutral'),
        file?.conflict
          ? 'Conflict'
          : blocked(active)
            ? 'Blocked'
            : approved.has(n.path)
              ? 'In scope'
              : scoped
                ? 'Unlisted'
                : 'No scope',
      ),
    )
    if (n.cycle) tags.append(el('span', 'tag negative', 'Cycle ' + n.cycle))
    const note = arrival
      ? fileName(arrival.from) +
        ':' +
        arrival.line +
        ' → ' +
        fileName(arrival.to) +
        ' (' +
        arrival.kind +
        ')'
      : blocked(active)
        ? file?.conflict
          ? 'Resolve the merge conflict before continuing.'
          : file?.pathBytes
            ? 'Rename this file using valid UTF-8.'
            : 'Changed outside the approved list.'
        : ''
    $('scanNote').textContent = [note, status(active)].filter(Boolean).join(' ')
    drawImpact()
    enter($('current'), 4)
    enter($('impactList'), 4)
  }
  $('pathCopy').onclick = () => copyText(nodes[active].path, 'File path')
  $('include').onclick = () => toggleDraft(active)
  function toggleDraft(file) {
    stopTrace()
    const path = nodes[file].path
    if (draft.has(path)) draft.delete(path)
    else draft.add(path)
    updateDraft()
    if (!pane.hidden) drawImpact()
    notify(draft.has(path) ? 'Added to draft' : 'Removed from draft')
  }
  function scopeList() {
    const box = $('draftPaths')
    box.replaceChildren()
    $('downloadScope').disabled = !draft.size
    $('draftNote').textContent =
      'Only listed paths will be allowed. This download leaves the current review unchanged. ' +
      (report.changed.length || report.base !== report.head
        ? 'Use patchknot check --scope with this file to test the draft.'
        : 'Use patchknot init --from with this file on the same clean commit.')
    if (sample)
      $('draftNote').textContent =
        'Practice selecting exact files for this sample. Run patchknot map in your own project to draft a scope for it.'
    if (!draft.size) box.append(el('p', '', 'Select files on the map and choose Add to draft.'))
    for (const path of draft) {
      const b = el('button')
      b.append(el('span', '', display(path)), icon('minus'))
      b.setAttribute('aria-label', 'Remove ' + display(path))
      b.onclick = () => {
        draft.delete(path)
        updateDraft()
        scopeList()
      }
      box.append(b)
    }
  }
  $('scopeEdit').onclick = () => {
    stopTrace()
    features?.stop()
    if (!pane.hidden && active !== undefined) drawImpact()
    scopeList()
    $('draftScope').showModal()
  }
  $('downloadScope').onclick = () => {
    downloadFile(
      'patchknot-scope.json',
      JSON.stringify({ version: 1, base: report.base, allowed: [...draft].sort() }, null, 2) + '\n',
      'application/json',
    )
    $('draftScope').close()
  }
  $('resetScope').onclick = () => {
    draft.clear()
    for (const path of approved) draft.add(path)
    scopeList()
    updateDraft()
  }
  const options = [
    ['All', () => true],
    ['Changed', touched],
    ['Blocked', blocked],
    ['Cycles', (i) => nodes[i].cycle],
    ['Gaps', issue],
  ]
  function results() {
    const q = $('find').value.toLowerCase()
    const ids = all.filter((i) => options[mode][1](i) && (!q || title(i).toLowerCase().includes(q)))
    const box = $('hits')
    box.replaceChildren()
    for (const i of ids.slice(0, limits)) {
      const b = el('button')
      b.append(
        el('span', '', title(i)),
        el(
          'small',
          '',
          mode === 4 ? nodes[i].status : mode === 3 ? 'Group ' + nodes[i].cycle : state(i),
        ),
      )
      b.onclick = () => {
        $('finder').close()
        jump(i)
      }
      box.append(b)
    }
    if (!ids.length) box.append(el('p', '', 'No matching files.'))
    if (ids.length > limits) {
      const more = el('button', 'soft', 'Show more')
      more.onclick = () => {
        limits += 60
        results()
        box.children[limits - 60]?.focus()
      }
      box.append(more)
    }
    $('matchCount').textContent = ids.length + ' matching ' + (ids.length === 1 ? 'path' : 'paths')
  }
  function filterMode(i) {
    mode = i
    limits = 60
    Array.from($('modes').children).forEach((b, j) => b.setAttribute('aria-pressed', i === j))
    results()
    $('hits').scrollTop = 0
  }
  options.forEach(([name], i) => {
    const b = el('button', '', name)
    b.onclick = () => filterMode(i)
    $('modes').append(b)
  })
  function openFiles(mode) {
    stopTrace()
    if (active !== undefined) drawImpact()
    $('find').value = ''
    filterMode(mode)
    $('finder').showModal()
    $('find').focus()
  }
  $('find').oninput = () => filterMode(mode)
  $('finder').onkeydown = (e) => {
    const row = e.target.closest('#hits button')
    if (e.target === $('find') && e.key === 'Enter') {
      e.preventDefault()
      $('hits').querySelector('button')?.click()
    }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      if (e.key === 'ArrowDown')
        (row ? row.nextElementSibling : $('hits').querySelector('button'))?.focus()
      else (row?.previousElementSibling || $('find')).focus()
    }
  }
  document.addEventListener('keydown', (e) => {
    if (pane.hidden || document.querySelector('dialog[open]') || e.metaKey || e.ctrlKey || e.altKey)
      return
    if (e.key === '/') {
      e.preventDefault()
      openFiles(0)
    }
    if (e.key === 'Escape' && trace) {
      stopTrace()
      drawImpact()
    }
  })
  $('scan').onclick = () => {
    stopTrace()
    if (active !== undefined) drawImpact()
    $('coverage').showModal()
  }
  $('showSkipped').onclick = () => {
    $('coverage').close()
    if (pane.hidden) switchPane('map')
    openFiles(4)
  }
  $('cycles').onclick = () => openFiles(3)
  $('filePicker').onclick = () => openFiles(0)
  $('changeInfo').onclick = () => openFiles(1)
  new ResizeObserver(draw).observe($('network'))
  narrow.addEventListener('change', () => {
    network()
    paintTrail()
  })
  document.fonts.ready.then(draw)
  updateDraft()
  switchPane(features && location.hash === '#features' ? 'features' : 'map')
}
mountMap(snapshot)
