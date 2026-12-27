function mountFeatures(report, { index, draft, state, openFile, toggle, coverage }) {
  const {
    nodes,
    features: { items },
  } = report.graph
  const { search, trace, gaps, inbound, compact } = featureSearch(report, index)
  const pane = $('featurePane'),
    tree = $('callTree'),
    box = $('featureHits'),
    query = $('featureQuery')
  const mobile = matchMedia('(max-width:720px)')
  const fileName = (i) => display(nodes[i].path.split('/').at(-1))
  const locationOf = (item) => nodes[item.file].path + ':' + item.line
  const issues = items.filter((item) => item.issue).length
  const filters = ['all', 'actions', 'functions']
  let filter = 'all',
    hits = [],
    root,
    flow,
    pos = 0,
    timer,
    loaded = 0
  const current = () => flow?.steps[pos].item
  const kinds = {
    'Empty function': 'The body has no statements.',
    'Not implemented': 'This function only throws a placeholder error.',
    'Missing handler': 'This event has no handler value.',
    'Temporary name':
      'The name still has a draft marker. Check the implementation and its callers.',
    'Matching implementation':
      'These bodies match after local names are normalized. Check whether both are needed.',
    'Similar function names': 'Both names exist in this file. Check which version the action should use.',
    'Same name after stub':
      'This function gained a body and kept the same name. Check whether the name still fits.',
  }
  function toggleShelf(open) {
    pane.classList.toggle('picking', open)
    $('featurePicker').setAttribute('aria-expanded', open)
  }
  function focusQuery() {
    toggleShelf(true)
    query.focus()
    query.select()
  }
  $('featurePicker').onclick = () => {
    if (pane.classList.contains('picking')) toggleShelf(false)
    else focusQuery()
  }
  function symbol(item) {
    const mark = el('i', 'featureGlyph ' + (item.issue ? 'issue' : item.event ? 'action' : 'fn'))
    mark.append(icon(item.issue ? 'warn' : item.event ? 'cursor' : 'code', 18))
    return mark
  }
  function resultButton({ id, item }) {
    const b = el('button', 'featureResult')
    const label = el('span')
    label.append(
      el('b', 'cut', display(item.name)),
      el('small', 'cut', fileName(item.file) + ':' + item.line),
    )
    b.append(symbol(item), label, icon('right', 15))
    b.title = display(locationOf(item))
    b.dataset.id = id
    b.setAttribute('aria-pressed', id === root?.id)
    b.onclick = () => {
      toggleShelf(false)
      choose({ id, item })
      if (mobile.matches) tree.querySelector('button')?.focus({ preventScroll: true })
    }
    return b
  }
  function appendHits() {
    $('featureMore')?.remove()
    for (const hit of hits.slice(loaded, loaded + 60)) box.append(resultButton(hit))
    loaded += 60
    if (hits.length > loaded) {
      const more = el('button', 'soft', 'Show more')
      more.id = 'featureMore'
      more.onclick = () => {
        const start = loaded
        appendHits()
        box.children[start]?.focus()
      }
      box.append(more)
    }
  }
  function renderResults(prefer) {
    hits = search(query.value, filter)
    const wanted = hits.find((hit) => hit.id === prefer) ?? hits[0]
    if (wanted && hits.indexOf(wanted) >= 60) hits = [wanted, ...hits.filter((h) => h !== wanted)]
    $('issueFilter').setAttribute('aria-pressed', filter === 'issues')
    $('featureFilters').classList.toggle('off', filter === 'issues')
    ;[...$('featureFilters').children].forEach((b, i) => {
      b.setAttribute('aria-pressed', filter === filters[i])
      if (filter === filters[i]) $('featureFilters').style.setProperty('--at', i)
    })
    $('featureCount').textContent = hits.length + (hits.length === 1 ? ' result' : ' results')
    $('narrowCount').textContent = hits.length
    box.replaceChildren()
    loaded = 0
    appendHits()
    if (!hits.length) {
      const reset = el('button', 'soft', 'Clear filters')
      reset.onclick = () => {
        filter = 'all'
        query.value = ''
        renderResults()
        query.focus()
      }
      box.append(
        el('p', '', items.length ? 'No matches.' : 'No actions or functions indexed.'),
        reset,
      )
    }
    box.scrollTop = 0
    choose(wanted)
  }
  function inspectFunction(id) {
    stop()
    filter = 'all'
    query.value = items[id].name
    toggleShelf(false)
    renderResults(id)
    tree.querySelector('button')?.focus()
  }
  function relationship(id, caption) {
    const item = items[id]
    const b = el('button', 'relation'),
      label = el('span')
    label.append(el('small', 'cut', caption), el('b', 'cut', display(item.name)))
    b.title = display(locationOf(item))
    b.append(label, icon('right', 16))
    b.onclick = () => inspectFunction(id)
    return b
  }
  function refreshDraft() {
    const item = current()
    if (!item) return
    const included = draft.has(nodes[item.file].path)
    $('stepDraft').setAttribute('aria-pressed', included)
    $('stepDraft').replaceChildren(
      icon(included ? 'minus' : 'plus'),
      included ? 'Remove from draft' : 'Add file to draft',
    )
  }
  function nameReview(item) {
    const panel = $('nameReview')
    panel.replaceChildren()
    panel.hidden = !item.issue
    $('reviewName').hidden = panel.hidden
    if (panel.hidden) return
    const heading = el(
      'h3',
      'row',
      item.related !== undefined
        ? 'Compare definitions'
        : item.baseLine
          ? 'Name history'
          : 'Check callers',
    )
    heading.prepend(icon(item.baseLine ? 'branch' : 'inspect', 16))
    panel.append(heading)
    function definition(def) {
      const block = el('div', 'definition')
      const calls = inbound.get(def)
      const label = el('div', 'definitionTitle row')
      label.append(
        symbol(def),
        el('b', 'cut', display(def.name)),
        el('small', '', fileName(def.file) + ':' + def.line),
      )
      label.title = display(locationOf(def))
      block.append(label)
      if (!calls.length) block.append(el('small', '', 'No direct caller found in this scan.'))
      else {
        for (const { id, at } of calls.slice(0, 2)) {
          const caller = items[id]
          const b = el('button', 'callerLine')
          b.append(
            icon(caller.event ? 'cursor' : 'code', 14),
            el('span', 'cut', display(caller.name)),
            el('small', 'cut', fileName(caller.file) + ':' + at),
            icon('right', 14),
          )
          b.title = 'Inspect ' + display(caller.name)
          b.onclick = () => inspectFunction(id)
          block.append(b)
        }
        if (calls.length > 2)
          block.append(el('small', '', String(calls.length - 2) + ' more callers'))
      }
      panel.append(block)
    }
    if (item.baseLine) {
      const before = el('div', 'definition')
      const source = el('div', 'definitionTitle row')
      source.append(
        icon('branch', 16),
        el('b', 'cut', display(item.name)),
        el('small', '', report.base.slice(0, 8) + ':' + item.baseLine),
      )
      before.append(source, el('small', '', 'Stub at the task base'))
      panel.append(before)
    }
    definition(item)
    if (item.related !== undefined) {
      definition(items[item.related])
      const see = relationship(item.related, 'Inspect other definition')
      panel.append(see)
    }
    enter(panel, 4)
  }
  $('reviewName').onclick = () => {
    stop()
    const step = flow.steps[pos]
    copyText(compact([{ id: step.id, item: step.item }], true, true), 'Review task')
  }
  function details() {
    const step = flow.steps[pos],
      item = step.item
    $('stepCard').scrollTop = 0
    const scope = state(item.file) || (report.allowed.length ? 'Unlisted' : 'No scope')
    const badges = $('stepBadges')
    badges.replaceChildren(
      el('span', 'tag', item.event || 'Function'),
      el(
        'span',
        'tag ' +
          (scope === 'Blocked'
            ? 'negative'
            : ['Allowed', 'Listed'].includes(scope)
              ? 'positive'
              : 'quiet'),
        scope,
      ),
    )
    $('stepName').textContent = display(item.name)
    $('stepLocation').textContent = display(locationOf(item))
    const evidence = $('stepEvidence')
    evidence.replaceChildren()
    if (item.issue) {
      const flag = el('div', 'finding')
      const head = el('b', 'row', item.issue)
      head.prepend(icon('warn', 16))
      flag.append(head, el('p', '', kinds[item.issue]))
      if (item.baseLine)
        flag.append(el('code', '', 'Base ' + report.base.slice(0, 8) + ' · line ' + item.baseLine))
      evidence.append(flag)
    }
    if (step.parent !== undefined) {
      const from = flow.steps[step.parent].item
      evidence.append(
        el('small', '', 'From ' + display(from.name) + ' · ' + fileName(from.file) + ':' + step.at),
      )
    }
    if (item.unknown)
      evidence.append(
        el('small', '', item.unknown + ' unresolved call' + (item.unknown === 1 ? '' : 's')),
      )
    if (step.repeat) evidence.append(el('small', '', 'Already shown above.'))
    nameReview(item)
    const callers = inbound.get(item)
    const list = $('callers')
    list.replaceChildren()
    if (callers.length && step.parent === undefined && (!item.issue || callers.length > 2)) {
      const group = el('details')
      const title = el('summary', '', 'Callers · ' + callers.length)
      group.open = !!item.issue || callers.length === 1
      group.append(title)
      function more(start) {
        for (const { id, at } of callers.slice(start, start + 10))
          group.append(relationship(id, fileName(items[id].file) + ':' + at))
        if (start + 10 < callers.length) {
          const next = el('button', 'soft', 'Show more')
          next.onclick = () => {
            next.remove()
            more(start + 10)
          }
          group.append(next)
        }
      }
      more(0)
      list.append(group)
    }
    refreshDraft()
    enter($('stepBody'), 5)
  }
  function renderTests() {
    const list = $('testList')
    list.replaceChildren()
    if (!flow.tests.length) list.append(el('small', '', 'No importing tests found.'))
    function more(start) {
      for (const id of flow.tests.slice(start, start + 5)) {
        const b = el('button', 'relation')
        b.append(icon('check', 16), el('span', 'cut', fileName(id)), icon('right', 15))
        b.title = display(nodes[id].path)
        b.onclick = () => openFile(id)
        list.append(b)
      }
      if (start + 5 < flow.tests.length) {
        const next = el('button', 'soft', 'Show more')
        next.onclick = () => {
          next.remove()
          more(start + 5)
        }
        list.append(next)
      }
    }
    more(0)
  }
  function select(i, follow = false) {
    pos = i
    const path = new Set()
    for (let j = i; j !== undefined; j = flow.steps[j].parent) path.add(j)
    const buttons = tree.querySelectorAll('.callStep')
    buttons.forEach((b, j) => {
      b.setAttribute('aria-pressed', j === i)
      b.classList.toggle('onPath', path.has(j))
    })
    tree
      .querySelectorAll('[data-to]')
      .forEach((wire) => wire.classList.toggle('onPath', path.has(Number(wire.dataset.to))))
    const frame = $('treeWindow')
    const top = buttons[i].offsetTop
    if (
      top < frame.scrollTop ||
      top + buttons[i].offsetHeight > frame.scrollTop + frame.clientHeight
    )
      frame.scrollTo({
        top: Math.max(0, top - frame.clientHeight / 3),
        behavior: reduced.matches ? 'instant' : 'smooth',
      })
    $('treeStatus').textContent =
      'Step ' + (pos + 1) + ' of ' + flow.steps.length + (flow.limited ? ' · Limited' : '')
    details()
    if (!follow && mobile.matches)
      (current().issue ? $('nameReview') : $('stepCard')).scrollIntoView({
        block: 'nearest',
        behavior: reduced.matches ? 'instant' : 'smooth',
      })
  }
  function drawBranches() {
    if (pane.hidden || !flow) return
    const svg = $('branchWires'),
      buttons = tree.querySelectorAll('.callStep')
    if (!svg || !buttons.length) return
    const wires = []
    for (let i = 1; i < buttons.length; i++) {
      const from = buttons[flow.steps[i].parent],
        to = buttons[i]
      const x = from.offsetLeft + Math.min(18, (to.offsetLeft - from.offsetLeft) / 2)
      const y = from.offsetTop + from.offsetHeight
      const end = to.offsetTop + to.offsetHeight / 2,
        r = Math.min(10, to.offsetLeft - x)
      const d =
        'M' + x + ' ' + y + ' V' + (end - r) + ' q0 ' + r + ' ' + r + ' ' + r + ' H' + to.offsetLeft
      wires.push(
        '<g data-to="' +
          i +
          '" class="' +
          (to.classList.contains('onPath') ? 'onPath' : '') +
          '"><path d="' +
          d +
          '"/><path class="spark" pathLength="100" d="' +
          d +
          '"/><circle cx="' +
          to.offsetLeft +
          '" cy="' +
          end +
          '" r="3"/></g>',
      )
    }
    svg.innerHTML = wires.join('')
  }
  function choose(hit) {
    stop()
    root = hit
    for (const button of box.querySelectorAll('[data-id]'))
      button.setAttribute('aria-pressed', Number(button.dataset.id) === hit?.id)
    tree.replaceChildren()
    $('nameReview').hidden = true
    $('treeWindow').scrollTop = 0
    $('treeStatus').textContent = ''
    $('stepCard').hidden = !hit
    $('playFlow').disabled = !hit
    if (!hit) {
      flow = null
      const empty = el('div', 'noTree')
      empty.append(icon('search', 32), el('b', '', 'No matching features'))
      tree.append(empty)
      return
    }
    flow = trace(hit.id)
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
    svg.id = 'branchWires'
    svg.setAttribute('aria-hidden', 'true')
    tree.append(svg)
    flow.steps.forEach(({ item, depth, repeat }, i) => {
      const b = el('button', 'callStep')
      b.style.setProperty('--level', depth)
      const label = el('span')
      label.append(
        el('b', 'cut', display(item.name)),
        el('small', 'cut', fileName(item.file) + ':' + item.line),
      )
      const badge = item.issue
        ? 'Review'
        : repeat
          ? 'Seen'
          : state(item.file) === 'Blocked'
            ? 'Blocked'
            : item.event || 'Function'
      b.append(
        symbol(item),
        label,
        el('span', 'stepType ' + (['Review', 'Blocked'].includes(badge) ? 'negative' : ''), badge),
      )
      b.title = display(locationOf(item))
      b.onclick = () => {
        stop()
        select(i)
      }
      tree.append(b)
      if (i < 9)
        motion(
          b,
          [
            { opacity: 0, transform: 'translateY(7px)' },
            { opacity: 1, transform: 'none' },
          ],
          { delay: i * 40, fill: 'backwards' },
        )
    })
    $('playFlow').disabled = flow.steps.length < 2
    drawBranches()
    select(0, true)
    renderTests()
  }
  function stop() {
    clearTimeout(timer)
    timer = undefined
    $('flowCard').classList.remove('playing')
    $('playFlow').replaceChildren(icon('play', 14), 'Follow')
  }
  $('playFlow').onclick = () => {
    if (timer) return stop()
    $('playFlow').replaceChildren(icon('stop', 14), 'Stop')
    $('flowCard').classList.add('playing')
    select(0, true)
    function advance() {
      if (pos === flow.steps.length - 1) return stop()
      select(pos + 1, true)
      timer = setTimeout(advance, 1450)
    }
    timer = setTimeout(advance, 850)
  }
  $('copyLocation').onclick = () => copyText(locationOf(current()), 'File and line')
  $('stepMap').onclick = () => openFile(current().file)
  $('stepDraft').onclick = () => {
    stop()
    toggle(current().file)
  }
  $('treeHelp').onclick = () => {
    stop()
    $('treeInfo').showModal()
  }
  $('featureCoverage').onclick = () => {
    stop()
    coverage()
  }
  $('featureCoverage').append(
    icon(gaps ? 'warn' : 'files', 15),
    gaps ? gaps + (gaps === 1 ? ' gap' : ' gaps') : nodes.length + ' files',
  )
  $('issueFilter').append(icon('warn', 15), issues + (issues === 1 ? ' issue' : ' issues'))
  $('issueFilter').onclick = () => {
    filter = filter === 'issues' ? 'all' : 'issues'
    renderResults()
  }
  ;[...$('featureFilters').children].forEach((button, i) => {
    button.onclick = () => {
      filter = filters[i]
      renderResults()
    }
  })
  query.oninput = () => renderResults()
  $('openBrief').addEventListener('click', stop)
  selectedFeatureBrief = () => compact(root ? [root] : [])
  new ResizeObserver(drawBranches).observe(tree)
  document.addEventListener('keydown', (e) => {
    if (pane.hidden || document.querySelector('dialog[open]') || e.ctrlKey || e.metaKey || e.altKey)
      return
    if (e.key === 'Escape') {
      stop()
      toggleShelf(false)
    }
    if (e.key === '/' && e.target !== query) {
      e.preventDefault()
      focusQuery()
    }
    if (e.key === 'Enter' && e.target === query) {
      e.preventDefault()
      box.querySelector('.featureResult')?.click()
    }
    const row = e.target.closest('.featureResult')
    if ((row || e.target === query) && ['ArrowDown', 'ArrowUp'].includes(e.key)) {
      e.preventDefault()
      if (e.key === 'ArrowDown')
        (row ? row.nextElementSibling : box.querySelector('.featureResult'))?.focus()
      else (row?.previousElementSibling || query).focus()
    }
  })
  return {
    stop,
    refreshDraft,
    file: () => (pane.hidden ? undefined : current()?.file),
    show(visible) {
      stop()
      pane.hidden = !visible
      if (!visible) return
      if (!hits.length) renderResults()
      drawBranches()
      refreshDraft()
      enter(pane)
    },
  }
}
