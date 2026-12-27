import { readFile } from 'node:fs/promises'

export async function reportPage(report = null) {
  const load = (name) => readFile(new URL(name, import.meta.url), 'utf8')
  const [layout, css, client] = await Promise.all(
    ['review.html', 'review.css', 'review.js'].map(load),
  )
  const payload = JSON.stringify(report).replaceAll('<', '\\u003c')
  return layout
    .replace('/*STYLE*/', () => css)
    .replace('/*SCRIPT*/', () => client)
    .replace('<!--DATA-->', () => payload)
}
