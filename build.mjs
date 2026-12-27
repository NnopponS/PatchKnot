import { createFeatureIndex } from './src/feature-index.mjs'
import { parseModule, localTarget } from './src/graph.mjs'
import { reportPage, page } from './src/report.mjs'
import { writeFile, readFile } from 'node:fs/promises'
await writeFile(
  'examples/Export.html',
  await page('index.html', 'style.css', ['core.mjs', 'ui.js']),
)
await writeFile('PatchKnot.html', await reportPage())
const checkout = JSON.parse(await readFile('examples/checkout.json', 'utf8'))
const { before, files } = JSON.parse(await readFile('examples/checkout-source.json', 'utf8'))
const index = createFeatureIndex(
  new Map(Object.entries(before).map(([path, code]) => [path, Buffer.from(code)])),
)
const ids = new Map(checkout.graph.nodes.map(({ path }, id) => [path, id]))
for (const [path, id] of ids)
  index.add(
    parseModule(path, files[path]),
    id,
    (specifier) => localTarget(path, specifier, ids),
    path,
  )
checkout.graph.features = index.finish()
await writeFile('examples/Repository.html', await reportPage(checkout))
