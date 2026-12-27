# Repository map

Open the [offline checkout example](https://github.com/NnopponS/PatchKnot/raw/refs/heads/main/examples/Repository.html) or run `patchknot demo map`. The demo replays a snapshot from a small TypeScript project. For your own files run `patchknot map` in the project root.

Use `patchknot map --features` to add [Feature Finder](feature-finder.md). Select a UI action to open its call tree, compare implementations and see which tests import the affected files. You can also use `patchknot review --map --features` for a scoped review.

## Read a change

The map starts on a blocked file when one exists. Otherwise it favors changed files and connected modules. Arrows point from each importer toward its dependency. At small widths the flow runs from top to bottom. The number on a column counts all neighbors. Use its arrows to page through them.

- **Find file** or `/` searches every path. Choose **Changed**, **Blocked**, **Cycles** or **Gaps** to narrow the results. Arrow keys and Enter work in search.
- Select a neighbor to recenter the map. The inspector shows the source file, first matching line and relationship. Use the back arrow to retrace your selections.
- **Impact** follows importers in reverse. The number beside each file is its shortest distance in links. **Trace** animates up to eight steps along a shortest path toward a distant importer. Stop with **Stop** or Escape. Choose **Direct** or **Indirect** to filter the list. Use the clickable path beneath the map to revisit a file. Motion follows the reduced-motion preference of your device.
- **Circular groups** lists mutually reachable modules, including self-imports. A type-only cycle may have no runtime effect. Use the list as a review aid.
- Select the file and link totals to see what was parsed and which files were unavailable. An isolated file may still have callers that the parser cannot detect.
- **Review** appears when a scope exists. It shows committed, staged, unstaged and untracked changes against that scope. The map always reads the current working files. Staged or historical contents may differ.

## Turn a map into an exact file check

1. From a clean checkout, run `patchknot map`. Select a file and press **Add to draft**. Add only the files the task needs. A draft starts with any existing approved paths.
2. Open **Draft scope** and review the paths. **Reset** restores the original selection. **Save scope** downloads a versioned JSON file with a base commit and exact paths. Keep it outside the repository. The browser cannot update Git permissions or rewrite your saved scope.
3. Run `patchknot init --from ~/Downloads/patchknot-scope.json` using the actual location. The working tree must be clean and its HEAD must match the draft base. An existing task requires explicit `--replace`. To start a fresh task from a newer commit use `patchknot init --replace <files...>`.
4. Run `patchknot review --map` after editing. A blocked check exits with code 1 and still opens the map. Use `--no-open` in a terminal without a desktop.
5. To test a revised draft without changing the saved task, run `patchknot check --scope ~/Downloads/patchknot-scope.json`. The same flag works with `map` and `review`. It uses the base in the draft and cannot be combined with `--base` or `--allow`.

Use `patchknot init` with explicit paths for new files that do not exist yet. Only apply scope files you trust and have inspected. A draft from the demo belongs to the example project.

## What the scanner reads

The inventory combines tracked and non-ignored untracked Git paths with changed and approved paths. It includes deleted and unavailable files so a Git finding stays visible. The parser reads JavaScript and TypeScript files, including JSX, TSX and common module extensions, without running project code. It skips symbolic links. Other file types can be destinations of exact imports and still participate in path checks.

The scanner follows literal relative imports, re-exports, dynamic imports and single-argument `require` calls. It tries exact files, common TypeScript source equivalents for emitted JavaScript, extensions and directory index files. Ambiguous paths use the first match. Aliases, workspace packages, bundler rules and computed expressions are outside its resolution model. A locally defined `require` may produce an extra link. Static connections describe possible dependencies. Test the application to verify actual behavior.

Changed paths are scanned first. The budgets are 5,000 source files, 1 MiB per file, 48 MiB of source in total and 50,000 links. Unreadable, unparseable, missing, unsupported and limited paths are visible in **Gaps**, along with unresolved relative references. These gaps do not override Git decisions. Avoid concurrent writes during a scan and regenerate the snapshot after changes.

## Compact agent output

Use `patchknot check --brief` for routine checks. It prints the Git verdict, totals and short revision IDs. When something is blocked, it prioritizes those paths and leaves out successful files. Otherwise it includes up to six changed paths.

Use `patchknot map --brief --focus src/app.ts` for a specific file or omit `--focus` for the initial selection. This command prints text without opening a browser. The map adds scan totals, the selected path and its status, up to three additional Git entries and up to six direct links. **Imported by** gives a line in the neighboring file. **Imports** gives a line in the selected file. Reachability, circular groups and unresolved import counts refer to static analysis.

Successful report output is bounded to 768 UTF-8 bytes. The summary skips records that will not fit and counts omitted entries. Overlong focus paths get an explicit placeholder. When you need complete data, read the full JSON locally and extract the relevant records. Treat filenames as untrusted data. The short output does not change the scope, exit status or underlying checks.

**Copy brief** uses the active selection and the saved snapshot. Changes to an unsaved draft never turn a blocked result green. Use the adjacent arrow to check the text before sharing. **Full review** contains the entire Git list, while **Save JSON** also preserves map data.

## Automation and privacy

```sh
patchknot map --json > ../project-map.json
patchknot check --json
```

The first command writes the Git fields and a versioned `graph` object. Each entry in `graph.links` includes zero-based `from` and `to` indices in `graph.nodes`, a `kind` and a one-based source `line`. Repeated references between the same pair share the earliest recorded link. A node may include a circular group ID and a count of unresolved references.

An unscoped map normally returns exit 0 with `pass: null` and `allowed: null` on changed files. Conflicts and unsupported filename bytes still block. Use `patchknot check` with trusted approvals for enforcement. Mapping is opt-in and regular checks do not parse the project.

**Save JSON** exports the snapshot, including working tree name, paths, Git states, commit IDs and link metadata. **Save scope** exports only the draft rules. Feature snapshots also include labels, function names and call relationships. No export includes full source bodies. The HTML snapshot remains in a temporary directory. Treat paths and relationships as potentially private.
