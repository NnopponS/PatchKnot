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
    .replace('/*SCRIPT*/', () => js.map((source) => source.replace(/^export /gm, '')).join('\n'))
}
export async function reportPage(report = null) {
  const html = await page('review.html', 'review.css', ['review.js'])
  return html.replace('<!--DATA-->', () => JSON.stringify(report).replaceAll('<', '\\u003c'))
}
