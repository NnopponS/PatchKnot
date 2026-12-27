import { reportPage, page } from './src/report.mjs'
import { writeFile } from 'node:fs/promises'
await writeFile(
  'examples/Export.html',
  await page('index.html', 'style.css', ['core.mjs', 'ui.js']),
)
await writeFile('PatchKnot.html', await reportPage())
