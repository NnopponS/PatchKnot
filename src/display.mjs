import { spawn } from 'node:child_process'
import { mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

const escapeControls = (value) =>
  JSON.stringify(value).replace(
    /[\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g,
    (c) => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'),
  )
export function printable(value) {
  return escapeControls(String(value)).slice(1, -1)
}
export function format(report, color) {
  const paint = (code, s) => (color ? '\x1b[' + code + 'm' + s + '\x1b[0m' : s)
  const label = report.pass ? paint(32, 'PASS') : paint(31, 'BLOCKED')
  const lines = [
    'PatchKnot   ' +
      label +
      '   ' +
      report.changed.length +
      ' changed · ' +
      report.blocked.length +
      ' blocked',
    'Base ' + report.base.slice(0, 10) + '   HEAD ' + report.head.slice(0, 10),
    '',
  ]
  for (const { path, layers, allowed, conflict, pathBytes } of report.files) {
    const tag = pathBytes
      ? paint(31, 'NON-UTF8')
      : conflict
        ? paint(31, 'CONFLICT')
        : allowed
          ? paint(32, 'ALLOWED ')
          : paint(31, 'OUTSIDE ')
    lines.push('  ' + tag + '  ' + escapeControls(path) + '  ' + paint(90, layers.join(', ')))
  }
  if (!report.files.length) lines.push('  No changes detected.')
  if (!report.pass)
    lines.push('', 'Resolve conflicts and review out-of-scope edits before proceeding.')
  return lines.join('\n')
}
export async function createPage(html) {
  const path = join(await mkdtemp(join(tmpdir(), 'patchknot-')), 'index.html')
  await writeFile(path, html, { flag: 'wx', mode: 0o600 })
  return path
}
export async function showPage(path, noOpen, fragment = '') {
  const url = pathToFileURL(path).href + (fragment ? '#' + fragment : '')
  console.log(url)
  if (
    noOpen ||
    process.env.CI ||
    (process.platform === 'linux' && !process.env.DISPLAY && !process.env.WAYLAND_DISPLAY)
  )
    return
  const [app, ...args] =
    process.platform === 'darwin'
      ? ['open', url]
      : process.platform === 'win32'
        ? ['rundll32.exe', 'url.dll,FileProtocolHandler', url]
        : ['xdg-open', url]
  const child = spawn(app, args, { detached: true, stdio: 'ignore' })
  child.on('error', () => console.error('Open the file URL above in your browser.'))
  child.unref()
}
