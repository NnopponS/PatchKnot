# Feature map experiment

Open the sensor dashboard with `patchknot demo csv`. This example uses a hand-authored graph and two proposals. No Git access or model is required.

1. Select **Trace** for a guided tour of the five blocks. Use **Expand map** for a larger view. Zoom in, drag to pan and select the percentage to fit the map again.
2. Choose **UI copy** on the first draft. The inspector shows the editing instruction that the agent proposed as a hint. The preview keeps that text hidden.
3. Choose **Reuse** to see where the proposal duplicates the CSV encoder. Then choose **Action** to inspect the unfinished click handler.
4. Switch to **Corrected draft**. All six checks pass. Select a time below the chart to inspect the temperature and use the download icon to save all three readings.
5. Select **Download** and press **Lock**. The scope check now blocks the export. Unlock the block to restore the action. These locks apply only to the demo.

## Bring your own proposal

```sh
patchknot fixed > proposal.json
patchknot demo csv
```

Use **Load JSON** to inspect the report. The browser also accepts a raw [proposal object](../examples/proposal.json) up to 64 KiB. It reruns all checks against the current locks. Switch between **Loaded JSON** and the two example drafts to compare them. **Reset** clears the imported proposal and restores the original locks.

Run `patchknot file examples/proposal.json` from a source checkout to see a blocked example, or use `patchknot first` anywhere.

## Optional local model

With Ollama running and a model installed locally, replace MODEL_TAG with its name.

```sh
patchknot ollama MODEL_TAG > candidate.json
```

The command submits the fixed CSV task and a six-field schema to the loopback chat endpoint. It never sends your working tree. Review your Ollama configuration and use a local model if you need offline inference. The command evaluates predefined choices rather than executing model-generated code. The adapter has simulated HTTP tests. No live model quality result is claimed.

The six checks cover approved blocks, UI copy, layout, encoder reuse, the download action and exact output bytes for this dataset. They apply only to this experiment. General Git review checks paths and conflicts.
