import { reportPage } from './src/report.mjs'
import { readFile, writeFile } from 'node:fs/promises'
const read = (name) => readFile('src/' + name, 'utf8')
const css = await read('style.css')
const js = (await read('core.mjs')).replace(/^export /gm, '') + '\n' + (await read('ui.js'))
const html = (await read('index.html'))
  .replace('/*STYLE*/', () => css)
  .replace('/*SCRIPT*/', () => js)
await writeFile('examples/Export.html', html)
await writeFile('PatchKnot.html', await reportPage())
