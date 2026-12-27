# PatchKnot

**Trace a button to its code, spot duplicate work, and check what an agent changed.**

[![CI](https://github.com/NnopponS/PatchKnot/actions/workflows/ci.yml/badge.svg)](https://github.com/NnopponS/PatchKnot/actions/workflows/ci.yml)
![Node.js 22+](https://img.shields.io/badge/Node.js-22%2B-23573d)
![Offline reports](https://img.shields.io/badge/reports-offline-23573d)

An agent added `applyCouponV2`. Which version does the button call? PatchKnot follows the action to its handler and shows both definitions and their callers. It also checks Git against the files you approved. Everything runs locally with Node.js and Git. No model or API key required.

[Feature Finder](docs/feature-finder.md) · [Repository map](docs/repository-map.md) · [Try the sandbox](docs/quickstart.md) · [CLI guide](#use-on-a-project) · [Agent workflow](docs/agent-workflow.md) · [Feature map lab](docs/csv-lab.md)

```sh
npx --package=github:NnopponS/PatchKnot patchknot demo features
```

![Feature Finder showing the six steps behind Buy now, a blocked checkout file and a related test](docs/features.png)

[Download the interactive example](https://github.com/NnopponS/PatchKnot/raw/refs/heads/main/examples/Repository.html) and open it in a browser. Select **Features**, then **Follow** to trace “Buy now”. Select **Issues** to compare two coupon functions or see how `runStep` kept its temporary name after gaining a working implementation. This demo uses a local example.

## Install

Use Node.js 22 or newer and Git. Install from GitHub to get the `patchknot` command.

```sh
npm install --global https://github.com/NnopponS/PatchKnot/archive/refs/heads/main.tar.gz
patchknot --help
```

From a source checkout, run `npm ci --ignore-scripts` once and use `node cli.mjs` in place of `patchknot`. The repository map uses Babel's parser. The HTML demos already include their browser assets.

## Find a feature

Run these commands in the root of a Git checkout with at least one commit. Replace the example label with one from your app.

```sh
patchknot find "Buy now"
patchknot map --features
patchknot find --issues --changed
```

The first command prints a compact call tree and a related test when available. The dashboard lets you search labels, functions and paths. The last command flags possible stubs, stale names and matching implementations in changed files. It returns 1 for findings. Review the callers before renaming or removing anything.

Feature scans are opt-in because they can expose UI labels and function names. They follow static JavaScript and TypeScript links and may miss dynamic behavior. [See examples, limits and exit codes](docs/feature-finder.md).

## Map a real repository

Run this from the root of a Git working tree with at least one commit.

```sh
patchknot map
```

![Checkout repository map with three importers, a blocked file, three dependencies and an impact list](docs/repository-map.png)

1. Press `/` to find a file. Select a neighbor to inspect an import and its source line. **Impact** lists direct and indirect importers. **Trace** follows one chain.
2. Select **Add to draft** for each file you intend to edit. Open **Draft scope**, review the list and **Save scope** outside your project.
3. On a clean tree, use the downloaded file to start a task. Replace the example location with your own.

```sh
patchknot init --from ~/Downloads/patchknot-scope.json
```

After your agent edits the project, run `patchknot review --map`. To try a draft against existing edits without changing the saved task, run `patchknot check --scope ~/Downloads/patchknot-scope.json`.

**Coverage.** The map scans literal relative imports in JavaScript and TypeScript on disk. It can miss aliases and computed imports. Other files still appear in Git review. Without an approved list, `map` opens in exploration mode. Use `check` for a CI gate. [Read about limits, privacy and JSON output](docs/repository-map.md).

## Use fewer tokens with an agent

Run these in the project root. The first command needs a saved scope or an explicit list of approved files. Replace the example file in the second command with your own.

```sh
patchknot check --brief
patchknot map --brief --focus src/checkout/checkout.ts
```

Each successful report fits in **768 UTF-8 bytes**, including a trailing newline. The exit code still reflects the full check. The compact map includes the selected file, direct neighbors and line numbers. **Omitted** counts flag additional results. Use the full JSON locally for an exhaustive list.

In the browser, **Copy brief** copies this compact output. The arrow beside it opens a preview with a byte count and, for scoped tasks, a full review option. All animation and formatting run locally.

| Output on the checkout example | Full JSON | Brief |
| --- | ---: | ---: |
| Git check | 228 tokens | 32 tokens |
| Repository map | 758 tokens | 135 tokens |

On the feature demo, a search for “Buy now” used **124 tokens**. The review task for `runStep` used **99 tokens**.

Measured with `o200k_base` on the nine-file [checkout snapshot](examples/checkout.json), excluding the demo flag. The check excludes the graph. The feature demo also uses the [example source](examples/checkout-source.json). Counts cover output text only, including the final newline for terminal output. Results vary with filenames, graph structure and tokenizer.

## Use on a project

**Before editing**, run this from a clean Git working tree with at least one commit. Replace both example paths with your own.

```sh
patchknot init src/Lobby.tsx tests/lobby.test.ts
```

Give your coding agent the same list. **After editing**, run either command.

```sh
patchknot check
patchknot review
```

`check` prints a terminal summary. `review` also opens a local, filterable report with the Git state and the reason each file passed or failed. Both return **1** if there are unapproved paths or unresolved conflicts.

Blocked files appear first. Press `/` to search across all files. With a file row focused, press `↑` or `↓` to inspect adjacent rows. Under **Copy brief**, choose **Full review** to copy every changed path, Git state and commit ID regardless of active filters. **Save JSON** exports the snapshot. Check the paths before sharing either with an agent.

Each report is a self-contained HTML file. Rerun `patchknot review` after editing code or updating the CLI to generate a fresh report.

```text
PatchKnot   BLOCKED   3 changed · 1 blocked
Base 8910fce412   HEAD 8910fce412

  ALLOWED   "src/Lobby.tsx"        staged
  OUTSIDE   "src/roomStore.ts"    unstaged
  ALLOWED   "tests/lobby.test.ts" untracked
```

Each task has a fixed base commit and an exact path list stored under the working tree’s Git directory in `patchknot/scope.json`. Start a new task with `patchknot init --replace <files...>` on a clean tree. Use forward slashes, quote paths with spaces and include both old and new names for intended renames. There are no wildcard or directory rules.

### Already have edits?

Run a one-off check. Each `--allow` adds one path. One-off checks ignore the saved task and compare against HEAD unless you provide a base.

```sh
patchknot check --allow src/Lobby.tsx --allow tests/lobby.test.ts
```

### Automate a check

Pass a trusted base revision and exact paths. The example uses a local Git ref that must exist in the checkout. For a pull request, use its merge base to isolate the branch's changes.

```sh
patchknot check --base origin/main --allow src/Lobby.tsx --allow tests/lobby.test.ts --json
```

| Exit | Meaning |
| --- | --- |
| `0` | All changed paths are approved, including when nothing changed |
| `1` | At least one path is outside scope or conflicted |
| `2` | Invalid arguments, missing scope, Git error or unavailable revision |

Keep the approved list and the checker in a trusted location when using a check to gate merges. A process with access to local Git metadata can change local configuration.

### What the report covers

- The net committed difference between the chosen base and HEAD, staged edits, unstaged edits and non-ignored untracked files. Each layer is checked separately.
- Both sides of a rename. An approved file still fails if Git reports an unresolved merge conflict.
- If a filename contains invalid UTF-8, PatchKnot blocks that entry and still reviews the rest. It displays the path as `/!bytes/<hex>` and records the original bytes in the JSON field `pathBytes` as hexadecimal.
- Paths, commit IDs and Git states. Default reports exclude source text. Opt-in feature snapshots add names and labels. It stays in the system temporary directory. Use `--no-open` to print the file URL without opening a browser.

PatchKnot detects changes after they happen. It cannot prevent writes, detect every intermediate edit, inspect ignored untracked files or prove that an approved change works. Run your own tests and review the diff.

## Try the Git review tour

```sh
patchknot demo
```

![A three-step walkthrough showing an approved lobby change, an unexpected storage edit, and the corrected patch](docs/walkthrough.gif)

[Download the offline tour](https://github.com/NnopponS/PatchKnot/raw/refs/heads/main/PatchKnot.html) to try it without installing the CLI.

## Explore the CSV feature lab

```sh
patchknot demo csv
```

Select **Trace** to follow the measurements from storage to download. Compare the two drafts, inspect a failed check and lock a block to see how it affects the export. The graph is hand-authored for the sensor demo. The optional Ollama command is limited to this example.

![Dark feature map showing five connected blocks, six passing checks and a chart of three temperature readings](docs/feature-map.png)

[Download the offline feature map](https://github.com/NnopponS/PatchKnot/raw/refs/heads/main/examples/Export.html) · [Try the walkthrough and load a proposal](docs/csv-lab.md)

## Development

```sh
npm ci --ignore-scripts
node --test
node build.mjs
```

See [CONTRIBUTING.md](CONTRIBUTING.md) for the source layout, browser suite and how to report a missed edit.
