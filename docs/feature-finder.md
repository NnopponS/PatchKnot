# Feature Finder

Start with a label someone can see. Follow it to the handler, inspect the files it calls, and check whether the agent left a draft name or a second implementation.

```sh
patchknot demo features
```

The offline checkout example has two findings under **Issues**. Select **runStep** to see a function that used to return `null` and now saves a cart. Its name gives no clue that it started as a stub. Select **applyCouponV2** to compare two definitions and see which one the button calls.

![Comparing the two coupon functions and the caller of the newer version](name-review.png)

## In your own project

Use a Git working tree with at least one commit. Start at its root. A saved task is optional for search.

```sh
patchknot map --features
patchknot find "Save cart"
patchknot find --issues --changed
```

- Press `/` to search by label, function name or path. Case, spacing and separators are ignored. **Actions** and **Functions** narrow the results. On a phone, tap **Find a feature** first.
- Select a result, then **Follow** to step through its static call tree. Press Escape to stop. Select a step to inspect its definition, the call site, its scope and related tests. **Show on map** opens the file's import relationships.
- Use **Issues** to filter the search. Clear the search field to see all findings. Select a caller to go back to the action, or select another definition to inspect its callers.
- **Copy brief** summarizes the selected result. **Copy review task** includes the highlighted issue, supporting locations and instructions for an agent. A copied task grants no write permission.
- **Add file to draft** works on one file at a time. Review and save the draft separately. An edited draft does not change the current Git verdict.

## How to interpret a finding

| Signal | Evidence | Check before changing code |
| --- | --- | --- |
| Same name after stub | A unique function name in the same file went from an empty body, placeholder throw, bare return, `null` or `undefined` to another implementation. | Does the original name still describe the behavior? Existing public API names may be intentional. |
| Matching implementation | Two differently named functions have matching syntax after local parameter and variable names are normalized. | Check the imports, captured state and behavior before consolidating. |
| Similar function names | A versioned or suffixed function, such as `applyCouponV2`, has a matching base name in the same file. | Follow callers of both versions. An older version may be required. |
| Temporary name | A word in the function name suggests draft work. | Check the intent. Names can be legitimate even when they look temporary. |
| Empty function, missing handler or unimplemented error | An event points to an empty value, a body has no statements or a function throws a recognized placeholder error. | Exercise the action. A deliberate no-op can be valid. |

The base is the commit pinned by `patchknot init`, or HEAD without a saved task. Comparisons use the current files on disk. A stub created and filled between scans without a committed baseline has no Git evidence of that transition. PatchKnot cannot infer the intended name of every function. It never renames, deletes or executes project code.

## Agent and CI usage

```sh
patchknot find "apply coupon"
patchknot find --issues --changed --json
patchknot check --brief
```

`find` defaults to compact text. `--brief` makes that choice explicit. The first match gets a call tree with up to eight rows, caller locations and a test candidate when space permits. `?2` means two call sites could not be linked locally. A scope blocker count describes Git status. **Omitted** marks results outside the brief. Use `--json` for the matching definitions, direct callers, calls and related definitions. A record's `line` is its definition. The `at` field gives the call site in the calling file.

`--changed` restricts findings to definitions in changed files. It includes existing issues in those files, even on untouched lines. The index still spans the repository to find callers and duplicates. `--issues` filters to findings and makes them visible to scripts through the exit code.

| Command | Exit 0 | Exit 1 | Exit 2 |
| --- | --- | --- | --- |
| `find` | Search completed, including zero matches | — | Usage or runtime failure |
| `find --issues` | No findings in the requested scan | At least one matching finding | No matches and an incomplete file or baseline scan, or a usage or runtime failure |
| `check` | Git scope passed | Blocked paths or conflicts | Invalid input or unavailable scope |

Review the `gaps` and `incomplete` fields even when there are findings. Missing files and unresolved relative imports count toward gaps. These alone do not make an issue scan fail. Run the scope check independently. An agent can stay inside its approved files and still leave duplicate logic behind.

## Privacy and limits

Feature indexing is opt-in with `find`, `map --features` and `review --map --features`. Snapshots and exports can include static UI text, event names, selectors, function names, paths, line numbers and call relationships. Only share data you have inspected. Labels and paths are untrusted data. The scanner uses Babel locally and sends no model requests. Ordinary maps exclude this feature index.

The scanner recognizes named JavaScript and TypeScript functions, variable-bound arrows, common JSX event bindings and simple DOM listeners. It follows direct lexical calls, literal relative ES imports and explicit re-exports. It can miss class methods, delegated events, prop callbacks, runtime aliases, wrapper libraries and computed targets. The tree shows possible calls in source order. Actual execution depends on runtime values. No detected callers does not mean a function is unused.

The tree displays up to 40 steps and six levels below the root. Repeated functions appear once in full. Related tests come from importer paths with common `.test`, `.spec` or `__tests__` names. The links suggest tests to run and do not establish coverage.

The [repository scan limits](repository-map.md#what-the-scanner-reads) apply. The feature index also allows 25,000 entries and 75,000 call and export references. It skips a module if it cannot index it within the remaining budget. Base comparisons read up to 256 changed source files with a limit of 1 MiB each and 8 MiB total. Duplicate detection considers nontrivial bodies with simple parameters, up to 12,000 characters, without nested functions or JSX. Structurally similar code can behave differently.
