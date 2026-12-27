# PatchKnot

**Catch the files your coding agent changed outside the task.**

[![CI](https://github.com/NnopponS/PatchKnot/actions/workflows/ci.yml/badge.svg)](https://github.com/NnopponS/PatchKnot/actions/workflows/ci.yml)
![Node.js 22+](https://img.shields.io/badge/Node.js-22%2B-23573d)
![Runtime dependencies 0](https://img.shields.io/badge/runtime_dependencies-0-23573d)

You asked for a lobby button. Why did room storage change? PatchKnot checks Git against a list of files you approve and shows where each unexpected edit came from. It runs locally with Git and Node.js. No API key, account or background service.

[Try the sandbox](docs/quickstart.md) · [CLI guide](#use-on-a-project) · [Agent workflow](docs/agent-workflow.md) · [Feature map lab](docs/csv-lab.md)

```sh
npx --package=github:NnopponS/PatchKnot patchknot demo
```

![A three-step walkthrough showing an approved lobby change, an unexpected storage edit, and the corrected patch](docs/walkthrough.gif)

The guided demo opens sample data in your browser. It never reads your project. You can also [download the standalone tour](https://github.com/NnopponS/PatchKnot/raw/refs/heads/main/PatchKnot.html) and open the saved HTML file offline.

## Install

Use Node.js 22 or newer and Git. Install from GitHub to get the `patchknot` command.

```sh
npm install --global https://github.com/NnopponS/PatchKnot/archive/refs/heads/main.tar.gz
patchknot --help
```

Prefer a source checkout? Clone the repository and run `node cli.mjs demo` from its root. No dependency install or build step is needed.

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

Blocked files appear first. Press `/` to search across all files. With a file row focused, press `↑` or `↓` to inspect adjacent rows. **Copy review** copies the full list with Git states and commit IDs, even when a filter is active. **Save JSON** exports the snapshot. Check the paths before sharing either with an agent.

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
- Paths, commit IDs and Git states. The HTML snapshot contains no file contents. It stays in the system temporary directory. Use `--no-open` to print the file URL without opening a browser.

PatchKnot detects changes after they happen. It cannot prevent writes, detect every intermediate edit, inspect ignored untracked files or prove that an approved change works. Run your own tests and review the diff.

## Explore the visual feature map

```sh
patchknot demo csv
```

Select **Trace** to follow the measurements from storage to download. Compare the two drafts, inspect a failed check and lock a block to see how it affects the export. The graph is hand-authored for the sensor demo. The optional Ollama command is limited to this example.

![Dark feature map showing five connected blocks, six passing checks and a chart of three temperature readings](docs/feature-map.png)

[Download the offline feature map](https://github.com/NnopponS/PatchKnot/raw/refs/heads/main/examples/Export.html) · [Try the walkthrough and load a proposal](docs/csv-lab.md)

## Development

```sh
node --test
node build.mjs
```

See [CONTRIBUTING.md](CONTRIBUTING.md) for the source layout, browser suite and how to report a missed edit.
