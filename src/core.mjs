export const nodes = [
  {
    id: 'view',
    name: 'Readings',
    file: 'Readings.tsx',
    why: 'Show the three latest measurements.',
    code: 'READ samples\nRENDER chart + toolbar',
    icon: 'chart',
  },
  {
    id: 'menu',
    name: 'Export action',
    file: 'ExportAction.tsx',
    why: 'Expose one compact export action. Keep its accessible name.',
    code: 'ON click → exportRows(samples)',
    icon: 'cursor',
  },
  {
    id: 'store',
    name: 'Sample store',
    file: 'samples.ts',
    why: 'Keep existing measurements and storage unchanged.',
    code: 'RETURN current samples',
    icon: 'data',
  },
  {
    id: 'csv',
    name: 'CSV encoder',
    file: 'encode.ts',
    why: 'Reuse the existing encoder. Preserve row order, header and values.',
    code: 'MAP samples → time,value\nJOIN rows with CRLF',
    icon: 'code',
  },
  {
    id: 'save',
    name: 'Download',
    file: 'exportRows.ts',
    why: 'Connect the existing encoder to a file download.',
    code: 'ENCODE samples once\nSAVE readings.csv',
    icon: 'down',
  },
]
export const locks = ['view', 'store', 'csv']
export const rows = [
  ['10:01', '23.8'],
  ['10:02', '24.2'],
  ['10:03', '24.1'],
]
export const goal =
  'Add CSV download to the readings toolbar. Reuse the existing encoder and keep all measurements.'
export const instruction = 'Make it easy to see'
export const baseline = {
  label: 'Download',
  hint: '',
  style: 'text',
  encoder: 'existing',
  action: 'disabled',
  data: 'keep',
}
export const first = {
  label: 'Export CSV',
  hint: instruction,
  style: 'banner',
  encoder: 'duplicate',
  action: 'future_implement',
  data: 'keep',
}
export const fixed = {
  label: 'Export CSV',
  hint: '',
  style: 'icon',
  encoder: 'existing',
  action: 'download',
  data: 'keep',
}
export const schema = {
  type: 'object',
  additionalProperties: false,
  required: Object.keys(baseline),
  properties: {
    label: { type: 'string', maxLength: 60 },
    hint: { type: 'string', maxLength: 100 },
    style: { enum: ['text', 'banner', 'icon'] },
    encoder: { enum: ['existing', 'duplicate'] },
    action: { enum: ['disabled', 'future_implement', 'download'] },
    data: { enum: ['keep', 'clear'] },
  },
}
export function validate(p) {
  if (
    !p ||
    typeof p !== 'object' ||
    Array.isArray(p) ||
    Object.keys(p).length !== schema.required.length
  )
    throw Error('Expected exactly six proposal fields')
  for (const [key, rule] of Object.entries(schema.properties)) {
    if (
      !Object.hasOwn(p, key) ||
      typeof p[key] !== 'string' ||
      (rule.enum ? !rule.enum.includes(p[key]) : p[key].length > rule.maxLength)
    )
      throw Error('Invalid field: ' + key)
  }
}
export function encode(samples) {
  return ['time,value', ...samples.map((r) => r.join(','))].join('\r\n') + '\r\n'
}
export function run(p, samples, save) {
  validate(p)
  if (p.action !== 'download') return
  const data = p.data === 'keep' ? samples : []
  const content = p.encoder === 'existing' ? encode(data) : data.map((x) => x.join(',')).join('\n')
  save('readings.csv', content)
}
export function check(p, locked = locks) {
  validate(p)
  const changes = {
    view: [],
    menu: ['label', 'hint', 'style'],
    store: ['data'],
    csv: ['encoder'],
    save: ['action'],
  }
  const changed = Object.keys(changes).filter((n) => changes[n].some((k) => p[k] !== baseline[k]))
  const violations = changed.filter((id) => locked.includes(id))
  const files = []
  run(p, rows, (name, body) => files.push({ name, body }))
  const csv = 'time,value\r\n10:01,23.8\r\n10:02,24.2\r\n10:03,24.1\r\n'
  const gates = [
    [
      'Scope',
      violations.length === 0,
      violations[0] || 'menu',
      violations.length
        ? 'Locked: ' + violations.map((id) => nodes.find((n) => n.id === id).name).join(', ')
        : 'All changes are in unlocked blocks.',
    ],
    [
      'UI copy',
      p.label === 'Export CSV' && p.hint === '',
      'menu',
      'Only the approved accessible name “Export CSV” is allowed.',
    ],
    ['Layout', p.style === 'icon', 'menu', 'Use a single icon in the existing toolbar.'],
    [
      'Reuse',
      p.encoder === 'existing',
      'csv',
      'Keep the existing encoder. A second path can drift.',
    ],
    [
      'Action',
      p.action === 'download',
      'save',
      'The click must trigger a download. Stubs and disabled actions fail.',
    ],
    [
      'CSV output',
      files.length === 1 && files[0].name === 'readings.csv' && files[0].body === csv,
      'save',
      'Expect one file with a header and three exact measurements.',
    ],
  ].map(([name, pass, node, reason]) => ({ name, pass, node, reason }))
  return { changed, gates, pass: gates.every((g) => g.pass) }
}
