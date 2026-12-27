# Try a real change in a sandbox

This walkthrough creates an example repository in a fresh directory. Use Git Bash, macOS Terminal or a Linux shell with Git, Node.js 22+ and [PatchKnot installed](../README.md#install). No coding agent or API key is needed.

### 1. Save a baseline

```sh
mkdir patchknot-playground && cd patchknot-playground
git init
mkdir src tests
echo 'export const title = "Lobby"' > src/Lobby.tsx
echo 'export const capacity = 4' > src/roomStore.ts
git add src
git -c user.name=Demo -c user.email=demo@example.invalid commit -m "Starting lobby"
patchknot init src/Lobby.tsx tests/lobby.test.ts
```

PatchKnot records this commit and the two approved paths in Git's private working-tree metadata. The test file can be approved before it exists.

### 2. Reproduce an accidental edit

```sh
echo 'export const title = "Join room"' > src/Lobby.tsx
git add src/Lobby.tsx
echo 'export const capacity = 12' > src/roomStore.ts
echo 'import { title } from "../src/Lobby.tsx"' > tests/lobby.test.ts
echo 'if (title !== "Join room") throw Error("Wrong title")' >> tests/lobby.test.ts
patchknot check
```

Expect exit code **1**. Three files changed. The new test and staged lobby are approved. The unstaged capacity change is outside the task. Run `patchknot review` to inspect the same changes in a browser. The HTML report opens even when the check fails.

### 3. Verify a correction

This restores only the sample capacity value in the sandbox. In an actual project, inspect unrelated edits with their owner before changing them.

```sh
echo 'export const capacity = 4' > src/roomStore.ts
patchknot check --json
patchknot review
```

Expect exit code **0** and an empty `blocked` array. The report still shows both intended edits. PatchKnot checks file boundaries. Run the application's own tests separately for correctness.

### 4. Check a committed change

```sh
git add tests/lobby.test.ts
git -c user.name=Demo -c user.email=demo@example.invalid commit -m "Update lobby"
patchknot check
```

Both paths now appear as committed. For a new task with a clean working tree, use `patchknot init --replace src/roomStore.ts`. This replaces only the local approval list and base commit.
