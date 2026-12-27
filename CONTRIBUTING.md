# Contributing to PatchKnot

The easiest way to help is to show a small Git change that PatchKnot misclassifies. Describe which files were approved, which changed, and what you expected. Use invented paths if your project is private.

## Local development

Use Node.js 22+ and Git. Install the pinned dependencies for the import scanner. The three HTML demos run offline.

```sh
npm ci --ignore-scripts
node cli.mjs --help
node --test
node build.mjs
node cli.mjs demo
```

For the optional browser tests, run these commands in a Python virtual environment.

```sh
python -m pip install playwright
python -m playwright install chromium
python tests/browser.py
```

Set `CHROMIUM_PATH` to use a system Chromium executable. CI runs the tour and CSV walkthrough at seven viewport sizes, including a reduced-motion check. It also checks the repository map and Feature Finder at four sizes, a visual scope round trip in a real Git repository, a 1,201-file fixture and downloaded JSON and CSV data.

| Area | Source |
| --- | --- |
| Command parsing and sample model adapter | `src/cli.mjs` |
| Compact output shared by CLI and browser | `src/brief.mjs` |
| Git collection and scope storage | `src/scope.mjs` |
| Console output and file URLs | `src/display.mjs` |
| Git walkthrough and report | `src/report.mjs` and `src/review.*` |
| Shared icons, controls, themes and motion | `src/shared.js` and `src/shared.css` |
| Repository scanner and map | `src/graph.mjs`, `src/map.*` and the recorded example in `examples/checkout.json` |
| Feature extraction and naming checks | `src/feature-index.mjs`, `src/cleanup.mjs` and `src/scope.mjs` |
| Feature search, call trees and dashboard | `src/find.mjs`, `src/features.*` and `examples/checkout-source.json` |
| CSV experiment | `src/core.mjs`, `src/index.html`, `src/style.css`, `src/ui.js` |

## Before opening a pull request

- Add a regression test for observable changes. Run it against a temporary repository.
- Keep the exit code contract. Reproduce blocked, passing and invalid inputs.
- Run `node build.mjs` and include any regenerated HTML. Never edit the generated files directly.
- Use sample repositories or fictional paths in screenshots. Keep private content out of diagnostics.
- Describe the before/after behavior and tests in the pull request.
