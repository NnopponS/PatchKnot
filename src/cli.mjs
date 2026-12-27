import { brief } from './brief.mjs'
import { parseArgs } from 'node:util'
import { fileURLToPath } from 'node:url'
import { readScope, reviewScope, saveScope, loadScopeFile, baseSources } from './scope.mjs'
import { format, createPage, showPage } from './display.mjs'
import { reportPage } from './report.mjs'
import pkg from '../package.json' with { type: 'json' }

import { readFile } from 'node:fs/promises'
import { check, first, fixed, goal, schema, baseline, locks } from './core.mjs'

export async function propose(model, request = fetch) {
  const task = {
    goal,
    baseline,
    locked: locks,
    toolbar: 'One icon. Accessible label "Export CSV". Empty hint.',
    acceptance: 'Click downloads readings.csv with header and all three samples.',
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
              'Update the six baseline fields. Return only JSON. Keep private instructions out of the UI.',
          },
          { role: 'user', content: JSON.stringify(task) },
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

async function scan(report, features) {
  const { buildGraph } = await import('./graph.mjs')
  const index =
    features &&
    (await import('./feature-index.mjs')).createFeatureIndex(baseSources(process.cwd(), report))
  report.graph = buildGraph(report, process.cwd(), index || undefined)
}

async function find(args) {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: {
      issues: { type: 'boolean' },
      changed: { type: 'boolean' },
      json: { type: 'boolean' },
      brief: { type: 'boolean' },
    },
  })
  if (positionals.length > 1)
    throw Error('Quote a multi-word search, for example patchknot find "Buy now".')
  if (values.json && values.brief) throw Error('Choose --brief or --json.')
  const report = readScope(process.cwd(), { allowMissing: true })
  await scan(report, true)
  const { featureSearch } = await import('./find.mjs')
  const index = featureSearch(report)
  const hits = index.search(positionals[0], values.issues ? 'issues' : 'all', values.changed)
  if (values.json)
    console.log(
      JSON.stringify(
        {
          version: 1,
          gaps: index.gaps,
          incomplete: index.incomplete(values.changed),
          blocked: report.blocked.length,
          scoped: !!report.allowed.length,
          matches: hits.map((h) => index.describe(h.item)),
        },
        null,
        2,
      ),
    )
  else console.log(index.compact(hits, values.issues))
  if (values.issues && index.incomplete(values.changed) && !hits.length) {
    console.error('Incomplete scan. Review gaps in patchknot map --features.')
    return 2
  }
  return values.issues && hits.length ? 1 : 0
}

const help = `PatchKnot ${pkg.version} · Visual Git scope review

  patchknot demo [map | features | csv]    Try the offline walkthrough
  patchknot map [--json | --no-open]      Explore local JS/TS imports and Git changes
  patchknot map --features                Explore action labels, functions and calls
  patchknot find [query] [--json]         Search actions and functions locally
  patchknot find --issues [--changed]     Spot unfinished names, stubs and duplicates
  patchknot init --from <scope.json>      Apply a map draft on a clean matching HEAD
  patchknot init [--replace] <files...>   Pin HEAD and exact allowed paths
  patchknot check [--brief | --json]      Check saved scope from the Git root
  patchknot map --brief [--focus <file>]  Send a small map summary to an agent
  patchknot review [--map] [--no-open]    Inspect an offline HTML report

One-off checks (also work with review and map)
  patchknot check --scope patchknot-scope.json
  patchknot check --allow src/menu.ts --allow tests/menu.ts
  patchknot check --base origin/main --allow src/menu.ts --json

CSV lab
  patchknot first | fixed                 Print an example proposal and checks
  patchknot file <proposal.json>          Evaluate a CSV proposal
  patchknot ollama <local-model-tag>      Request the CSV example from Ollama

Use forward slashes and repository-relative file paths. No glob expansion
inside PatchKnot. For a leading dash, use init -- -file or check --allow=-file.
With --allow the base defaults to HEAD. With --scope it comes from the file.
Use find --issues to return 1 for review findings. Search alone does not gate Git.
Exit codes   0 passed or opened   1 blocked or flagged   2 invalid or incomplete`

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
  if (cmd === 'find') return find(rest)
  if (cmd === 'demo') {
    const { values, positionals } = parseArgs({
      args: rest,
      allowPositionals: true,
      options: { 'no-open': { type: 'boolean' } },
    })
    if (
      positionals.length > 1 ||
      (positionals.length && !['map', 'features', 'csv'].includes(positionals[0]))
    )
      throw Error('Use patchknot demo [map | features | csv] [--no-open].')
    const page = ['map', 'features'].includes(positionals[0])
      ? '../examples/Repository.html'
      : positionals.length
        ? '../examples/Export.html'
        : '../PatchKnot.html'
    if (!values['no-open'])
      console.error('Opening the offline demo. If needed, open the file URL in a browser.')
    await showPage(
      fileURLToPath(new URL(page, import.meta.url)),
      values['no-open'],
      positionals[0] === 'features' ? 'features' : '',
    )
    return 0
  }
  if (cmd === 'init') {
    const { values, positionals } = parseArgs({
      args: rest,
      allowPositionals: true,
      options: { replace: { type: 'boolean' }, from: { type: 'string' } },
    })
    if (values.from !== undefined && positionals.length)
      throw Error('Use --from or a file list, not both.')
    const draft = values.from === undefined ? null : loadScopeFile(values.from)
    const saved = saveScope(draft?.allowed ?? positionals, {
      replace: values.replace,
      expectedHead: draft?.base,
    })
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
  if (['map', 'check', 'review'].includes(cmd)) {
    const { values } = parseArgs({
      args: rest,
      options: {
        allow: { type: 'string', multiple: true },
        base: { type: 'string' },
        scope: { type: 'string' },
        ...(cmd !== 'review' && { json: { type: 'boolean' }, brief: { type: 'boolean' } }),
        ...(cmd === 'map' && { focus: { type: 'string' } }),
        ...(cmd !== 'check' && { 'no-open': { type: 'boolean' }, features: { type: 'boolean' } }),
        ...(cmd === 'review' && { map: { type: 'boolean' } }),
      },
    })
    if (values.features && cmd === 'review' && !values.map)
      throw Error('Use review --map --features.')
    if (values.features && values.brief)
      throw Error('Use patchknot find for a compact feature search.')
    if (values.focus !== undefined && !values.brief) throw Error('--focus requires map --brief.')
    if (values.brief && values.json) throw Error('Choose --brief or --json.')
    if (values.base !== undefined && (!values.allow || !values.base))
      throw Error('--base requires a revision and an explicit --allow list.')
    if (values.scope !== undefined && values.allow) throw Error('Use --scope or --allow, not both.')
    const report = values.allow
      ? reviewScope(values.allow, process.cwd(), values.base)
      : readScope(process.cwd(), { file: values.scope, allowMissing: cmd === 'map' })
    if (cmd === 'map' || values.map) await scan(report, values.features)
    if (values.brief) console.log(brief(report, values.focus))
    else if (values.json) console.log(JSON.stringify(report, null, 2))
    else {
      if (report.allowed.length) console.log(format(report, color))
      if (report.graph) {
        const { nodes, links, cycles } = report.graph
        console.log(
          'PatchKnot map · ' +
            nodes.length +
            ' files · ' +
            links.length +
            ' links · ' +
            cycles +
            ' circular groups',
        )
        if (!report.allowed.length)
          console.log(
            report.blocked.length
              ? 'Blocked files detected. No scope set.'
              : 'No scope set. Changes have not been checked against an approved list.',
          )
        if (report.graph.features)
          console.log(
            'Feature index · ' +
              report.graph.features.items.length +
              ' entries · Snapshot includes UI labels and function names.',
          )
        const skipped = nodes.filter((n) => !['parsed', 'asset'].includes(n.status)).length
        if (skipped)
          console.log(skipped + ' paths could not be scanned. Open map details for coverage.')
      }
      if (cmd !== 'check')
        await showPage(
          await createPage(await reportPage(report)),
          values['no-open'],
          values.features ? 'features' : '',
        )
    }
    return report.pass === false ? 1 : 0
  }
  if (
    ['first', 'fixed', 'file', 'ollama'].includes(cmd) &&
    rest.length === (['first', 'fixed'].includes(cmd) ? 0 : 1)
  )
    return sample(args)
  throw Error('Unknown command or incorrect arguments. Run patchknot --help.')
}
