import { reportPage, page } from './src/report.mjs'
import { writeFile, readFile } from 'node:fs/promises'
await writeFile(
  'examples/Export.html',
  await page('index.html', 'style.css', ['core.mjs', 'ui.js']),
)
await writeFile('PatchKnot.html', await reportPage())
const checkout = JSON.parse(await readFile('examples/checkout.json', 'utf8'))
await writeFile('examples/Repository.html', await reportPage(checkout))
