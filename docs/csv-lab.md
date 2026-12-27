# Feature map experiment

Open the sensor dashboard with `patchknot demo csv`. This example uses a hand-authored graph and two proposals. No Git access or model is required.

1. Click **UI copy**. An editing instruction has leaked into the product.
2. Inspect **CSV encoder**. A duplicate route bypasses the existing encoder.
3. Choose **Corrected draft** and use the download icon to save the three measurements.
4. Select **Download** and press **Lock**. The same proposed edit is now blocked. Unlock to restore the action.

## Bring your own proposal

```sh
patchknot fixed > proposal.json
patchknot demo csv
```

Use **Load JSON** to inspect the report. The browser also accepts a raw [proposal object](../examples/proposal.json) up to 64 KiB. It reruns all checks against the current locks. Run `patchknot file examples/proposal.json` from a source checkout to see a blocked example, or use `patchknot first` anywhere.

## Optional local model

With Ollama running and a model installed locally, replace MODEL_TAG with its name.

```sh
patchknot ollama MODEL_TAG > candidate.json
```

The command submits the fixed CSV task and a six-field schema to the loopback chat endpoint. It never sends your working tree. Review your Ollama configuration and use a local model if you need offline inference. The command evaluates predefined choices rather than executing model-generated code. The adapter has simulated HTTP tests. No live model quality result is claimed.

The six checks cover approved blocks, UI copy, layout, encoder reuse, the download action and exact output bytes for this dataset. They apply only to this experiment. General Git review checks paths and conflicts.
