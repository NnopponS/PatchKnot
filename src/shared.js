const $ = (id) => document.getElementById(id)
const reduced = matchMedia('(prefers-reduced-motion: reduce)')
const dark = matchMedia('(prefers-color-scheme: dark)')
const paths = {
  pass: 'M5 12.5 10 17.5 19 7',
  close: 'M6 6 18 18M6 18 18 6',
  warn: 'M12 8v5m0 3v.01M10.3 4a2 2 0 0 1 3.4 0l8 14a2 2 0 0 1-1.7 3H4a2 2 0 0 1-1.7-3Z',
  file: 'M5 4a2 2 0 0 1 2-2h7l5 5v13a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2zM14 2v6h5M9 13h6M9 17h4',
  files: 'M9 3h10a1 1 0 0 1 1 1v12H9zM5 7H4v14h11v-1',
  lock: 'M6 10h12a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2M8 10V7a4 4 0 0 1 8 0v3M12 15v2',
  open: 'M6 10h12a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2M8 10V6a4 4 0 0 1 7-2M12 15v2',
  branch: 'M6 3v12m0 0a3 3 0 1 0 .01 0M18 9a3 3 0 1 0-.01 0M18 9q0 7-9 8',
  arrow: 'M4 12h16m-6-6 6 6-6 6',
  back: 'M20 12H4m6-6-6 6 6 6',
  right: 'M9 5l7 7-7 7',
  replay: 'M3 11a9 9 0 1 1 2 7M3 4v7h7',
  search: 'M17 10.5a6.5 6.5 0 1 1-13 0 6.5 6.5 0 1 1 13 0ZM15.5 15.5l5 5',
  copy: 'M9 8h10a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2v-9a2 2 0 0 1 2-2 M3 16V5a2 2 0 0 1 2-2h10',
  down: 'M12 3v12m-5-5 5 5 5-5M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4',
  up: 'M12 15V3M7 8l5-5 5 5M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4',
  external: 'M6 18 18 6M7 6h11v11',
  sun: 'M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5',
  moon: 'M20 15A9 9 0 0 1 9 4a9 9 0 1 0 11 11Z',
  chart: 'M4 20V4m0 16h16M8 14l4-5 3 3 6-7',
  cursor: 'M4 3l7 18 2-8 8-2zM14 14l7 7',
  data: 'M3 6C3 1 21 1 21 6S3 11 3 6v12c0 5 18 5 18 0V6M3 12c0 5 18 5 18 0',
  code: 'M7 7l-5 5 5 5m10-10 5 5-5 5M14 4l-4 16',
  check: 'M22 11v1a10 10 0 1 1-6-9M8 11.5l4 4L22 5',
  map: 'M3 3h6v6H3zM15 15h6v6h-6zM9 6h6a3 3 0 0 1 3 3v6M4 18h6m-4-3v6',
  expand: 'M4 9V4h5M15 4h5v5M4 15v5h5m6 0h5v-5',
  shrink: 'M9 4v5H4m11-5v5h5M9 20v-5H4m11 5v-5h5',
  plus: 'M5 12h14M12 5v14',
  minus: 'M5 12h14',
  play: 'M6 4v16l14-8Z',
  stop: 'M6 6h12v12H6Z',
  terminal: 'M5 6l6 6-6 6M13 18h7',
  shield: 'M12 2 4 5v6q0 7 8 11 8-4 8-11V5zM8.5 12l2.5 2.5 5-5',
  bolt: 'M14 2 4 14h7l-1 8 10-13h-7z',
  inspect: 'M3 5h18v14H3zM14 5v14',
  dot: 'M12 3a9 9 0 1 0 .001 0',
}
function icon(name, size = 18) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  svg.setAttribute('viewBox', '0 0 24 24')
  svg.setAttribute('width', size)
  svg.setAttribute('height', size)
  svg.setAttribute('aria-hidden', 'true')
  svg.classList.add('glyph')
  const path = document.createElementNS(svg.namespaceURI, 'path')
  path.setAttribute('d', paths[name])
  svg.append(path)
  return svg
}
function el(tag, cls = '', text) {
  const item = document.createElement(tag)
  item.className = cls
  if (text !== undefined) item.textContent = text
  return item
}
for (const target of document.querySelectorAll('[data-icon]'))
  target.prepend(icon(target.dataset.icon))
const brand = document.querySelector('.logo')
brand.insertAdjacentHTML(
  'afterbegin',
  `<svg viewBox="0 0 40 40" width="36" height="36" aria-hidden="true">
<defs><linearGradient id="blue" x2=".65" y2="1"><stop stop-color="#68c2ff"/><stop offset=".55" stop-color="#326efa"/><stop offset="1" stop-color="#4c42e5"/></linearGradient></defs>
<rect width="40" height="40" rx="12" fill="url(#blue)"/>
<path d="M10 11h3c10 0 4 18 17 18M10 29h3c10 0 4-18 17-18" stroke="white" fill="none" stroke-width="3.3"/>
<g fill="white"><circle cx="10" cy="11" r="3.3"/><circle cx="10" cy="29" r="3.3"/><circle cx="30" cy="11" r="3.3"/><circle cx="30" cy="29" r="3.3"/></g></svg>`,
)
function theme(night) {
  document.documentElement.dataset.theme = night ? 'dark' : 'light'
  $('theme').replaceChildren(icon(night ? 'sun' : 'moon', 20))
  $('theme').title = 'Switch to ' + (night ? 'light' : 'dark') + ' mode'
  $('theme').setAttribute('aria-label', $('theme').title)
}
theme(dark.matches)
dark.addEventListener('change', () => theme(dark.matches))
$('theme').onclick = () => theme(document.documentElement.dataset.theme !== 'dark')
const toast = el('div', 'toast')
toast.setAttribute('role', 'status')
document.body.append(toast)
let timeout
function notify(text) {
  toast.textContent = text
  toast.classList.add('visible')
  clearTimeout(timeout)
  timeout = setTimeout(() => toast.classList.remove('visible'), 2100)
}
async function copyText(text, what) {
  try {
    await navigator.clipboard.writeText(text)
  } catch {
    const field = el('textarea', 'clipboard')
    const previous = document.activeElement
    field.value = text
    document.body.append(field)
    field.select()
    let copied = false
    try {
      copied = document.execCommand('copy')
    } catch {}
    field.remove()
    previous?.focus({ preventScroll: true })
    if (!copied) {
      window.prompt('Copy ' + what.toLowerCase(), text)
      return
    }
  }
  notify(what + ' copied')
}
function enter(item, offset = 6) {
  if (reduced.matches || !item.animate) return
  item.getAnimations().forEach((animation) => animation.cancel())
  item.animate(
    [
      { opacity: 0.45, transform: 'translateY(' + offset + 'px)' },
      { opacity: 1, transform: 'none' },
    ],
    { duration: 300, easing: 'cubic-bezier(.16,.8,.25,1)' },
  )
}
function downloadFile(name, body, type) {
  const a = el('a')
  a.download = name
  a.href = URL.createObjectURL(new Blob([body], { type }))
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 3000)
}
function motion(target, frames, settings = {}) {
  if (reduced.matches || !target.animate) return
  return target.animate(frames, {
    duration: 360,
    easing: 'cubic-bezier(.2,.78,.24,1)',
    ...settings,
  })
}
function pop(target, delay = 0) {
  motion(
    target,
    [
      { opacity: 0.3, transform: 'scale(.72)' },
      { opacity: 1, transform: 'scale(1.08)', offset: 0.65 },
      { transform: 'scale(1)' },
    ],
    { duration: 340, delay, fill: 'backwards' },
  )
}
reduced.addEventListener('change', () => {
  if (reduced.matches) for (const a of document.getAnimations()) a.cancel()
})
