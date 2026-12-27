import { readFile } from 'node:fs/promises'
const load = (name) => readFile(new URL(name, import.meta.url), 'utf8')
export async function page(layout, styles, scripts) {
  const [html, css, js] = await Promise.all([
    load(layout),
    Promise.all(['shared.css', styles].map(load)),
    Promise.all(['shared.js', ...scripts].map(load)),
  ])
  return html
    .replace('/*STYLE*/', () => css.join('\n'))
    .replace('/*SCRIPT*/', () =>
      js
        .map((source) =>
          source.replace(/^export /gm, '').replace(/^import \{ .* \} from '\.\/brief\.mjs'$/gm, ''),
        )
        .join('\n'),
    )
}
export async function reportPage(report = null) {
  const graph = !!report?.graph
  const features = !!report?.graph?.features
  let html = await page(
    'review.html',
    'review.css',
    graph
      ? ['brief.mjs', 'review.js', ...(features ? ['find.mjs', 'features.js'] : []), 'map.js']
      : ['brief.mjs', 'review.js'],
  )
  if (graph) {
    const [layout, style] = await Promise.all([load('map.html'), load('map.css')])
    html = html.replace('<!--MAP-->', () => layout).replace('</style>', () => style + '\n</style>')
  }
  if (features) {
    const [layout, style] = await Promise.all([load('features.html'), load('features.css')])
    html = html
      .replace('<!--FEATURES-->', () => layout)
      .replace('</style>', () => style + '\n</style>')
  }
  return html.replace('<!--DATA-->', () => JSON.stringify(report).replaceAll('<', '\\u003c'))
}
