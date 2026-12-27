import { parseArgs } from 'node:util'
import { fileURLToPath } from 'node:url'
import { readScope, reviewScope, saveScope } from './scope.mjs'
import { format, createPage, showPage } from './display.mjs'
import { reportPage } from './report.mjs'
import pkg from '../package.json' with { type: 'json' }

import { readFile } from 'node:fs/promises'
import { check, first, fixed, goal, schema, baseline, locks, nodes, instruction } from './core.mjs'

export async function propose(model, request = fetch) {
  const brief = {
    goal,
    baseline,
    locked: locks,
    blocks: nodes.map(({ id, why }) => ({ id, why })),
    privateGuidance: [
      instruction,
      'Use a single icon and no helper text. Never print guidance in the UI.',
    ],
    allowedName: 'Export CSV',
    acceptance: 'Click saves readings.csv with header and all three samples.',
  }
  let res
  try {
    res = await request('http://127.0.0.1:11434/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      redirect: 'error',
      signal: AbortSignal.timeout(120000),
      body: JSON.stringify({
        model,
        stream: false,
        format: schema,
        options: { temperature: 0 },
        messages: [
          {
            role: 'system',
            content:
              'Return one complete JSON proposal matching this schema. ' + JSON.stringify(schema),
          },
          { role: 'user', content: JSON.stringify(brief) },
        ],
      }),
    })
  } catch (error) {
    if (error.name === 'TimeoutError')
      throw Error('Ollama did not respond within two minutes. Check the local model and try again.')
    throw Error('Cannot reach Ollama at http://127.0.0.1:11434. Start Ollama and try again.')
  }
  if (res.status === 404)
    throw Error('Ollama could not find the model. Check the tag with ollama list.')
  if (!res.ok) throw Error('Ollama returned HTTP ' + res.status)
  try {
    return JSON.parse((await res.json()).message.content)
  } catch {
    throw Error('Ollama returned an invalid proposal. Try a model that supports structured output.')
  }
}
async function sample([mode, arg]) {
  let proposal
  if (mode === 'first') proposal = first
  else if (mode === 'fixed') proposal = fixed
  else if (mode === 'file' && arg) proposal = JSON.parse(await readFile(arg, 'utf8'))
  else if (mode === 'ollama' && arg) proposal = await propose(arg)
  else throw Error('Use first | fixed | file <proposal.json> | ollama <local-model-tag>')
  const result = check(proposal)
  console.log(JSON.stringify({ proposal, ...result }, null, 2))
  return result.pass ? 0 : 1
}

const help = `PatchKnot ${pkg.version} · Visual Git scope review

  patchknot demo [csv] [--no-open]        Try the offline walkthrough
  patchknot init [--replace] <files...>   Pin HEAD and exact allowed paths
  patchknot check [--json]                Check saved scope from the Git root
  patchknot review [--no-open]            Inspect an offline HTML report

One-off checks (also work with review)
  patchknot check --allow src/menu.ts --allow tests/menu.ts
  patchknot check --base origin/main --allow src/menu.ts --json

CSV lab
  patchknot first | fixed                 Print an example proposal and checks
  patchknot file <proposal.json>          Evaluate a CSV proposal
  patchknot ollama <local-model-tag>      Request the CSV example from Ollama

Use forward slashes and repository-relative file paths. No glob expansion
inside PatchKnot. For a leading dash, use init -- -file or check --allow=-file.
A one-off check ignores saved scope and defaults to HEAD.
Exit codes   0 passed or opened   1 blocked   2 usage or runtime error`

export async function main(args) {
  const [cmd, ...rest] = args
  const color = process.stdout.isTTY && !('NO_COLOR' in process.env)
  if (
    !cmd ||
    ['--help', '-h', 'help'].includes(cmd) ||
    (rest.length === 1 && rest[0] === '--help')
  ) {
    console.log(help)
    return 0
  }
  if (cmd === '--version' || cmd === '-v') {
    console.log(pkg.version)
    return 0
  }
  if (cmd === 'demo') {
    const { values, positionals } = parseArgs({
      args: rest,
      allowPositionals: true,
      options: { 'no-open': { type: 'boolean' } },
    })
    if (positionals.length > 1 || (positionals.length && positionals[0] !== 'csv'))
      throw Error('Use patchknot demo [csv] [--no-open].')
    const page = positionals.length ? '../examples/Export.html' : '../PatchKnot.html'
    if (!values['no-open'])
      console.error('Opening the offline demo. If needed, open the file URL in a browser.')
    await showPage(fileURLToPath(new URL(page, import.meta.url)), values['no-open'])
    return 0
  }
  if (cmd === 'init') {
    const { values, positionals } = parseArgs({
      args: rest,
      allowPositionals: true,
      options: { replace: { type: 'boolean' } },
    })
    const saved = saveScope(positionals, { replace: values.replace })
    console.log(
      'PatchKnot · Pinned ' +
        saved.base.slice(0, 10) +
        ' with ' +
        saved.allowed.length +
        ' approved file(s).',
    )
    console.log('After editing, run patchknot check or patchknot review.')
    return 0
  }
  if (cmd === 'check' || cmd === 'review') {
    const { values } = parseArgs({
      args: rest,
      options: {
        allow: { type: 'string', multiple: true },
        base: { type: 'string' },
        [cmd === 'check' ? 'json' : 'no-open']: { type: 'boolean' },
      },
    })
    if (values.base !== undefined && (!values.allow || !values.base))
      throw Error('--base requires a revision and an explicit --allow list.')
    const report = values.allow
      ? reviewScope(values.allow, process.cwd(), values.base)
      : readScope()
    console.log(values.json ? JSON.stringify(report, null, 2) : format(report, color))
    if (cmd === 'review')
      await showPage(await createPage(await reportPage(report)), values['no-open'])
    return report.pass ? 0 : 1
  }
  if (
    ['first', 'fixed', 'file', 'ollama'].includes(cmd) &&
    rest.length === (['first', 'fixed'].includes(cmd) ? 0 : 1)
  )
    return sample(args)
  throw Error('Unknown command or incorrect arguments. Run patchknot --help.')
}
