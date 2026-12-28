# Architecture

```mermaid
flowchart LR
  E[Editor] -- source --> S[Session store]
  S -- run --> N[Engine]
  subgraph W[Web worker]
    P[Pyodide] --> R[Python recorder]
  end
  N -- program --> P
  R -- one change set per step --> N
  N -- steps --> H[History]
  X[Recorded examples] --> H
  H --> V[Variables]
  H --> T[Sentence]
  H --> C[Picture of the run]
```

There is no server. The part that would be the back end is the recorder, a Python package with its own tests.

| Folder | Holds | May import |
| --- | --- | --- |
| `tracer/timemachine` | The recorder. Plain Python, knows nothing about browsers | Standard library |
| `src/trace` | Rebuilding a moment, comparing two, describing one. No React, no browser | Nothing else |
| `src/engine` | The worker, and the watchdog that ends it | `trace` |
| `src/examples` | The list of examples | Nothing else |
| `src/features` | One folder per part of the page | All of the above |
| `examples` | The example programs | |
| `public/examples` | Their recordings, made by `npm run examples` | |

## What a step looks like

Every step holds only what changed since the one before.

```json
{ "kind": "line", "line": 7, "done": 6, "frame": 2,
  "frames": { "2": { "name": "quicksort", "line": 7, "vars": { "i": ["int", "2"] } } },
  "heap": { "5": { "type": "list", "size": 2, "items": [["int", "1"], ["int", "2"]] } } }
```

- `line` is about to run. `done` has just run.
- A value is a kind and its text, or `["ref", 5]` for an object on the heap.
- Object numbers stay the same for the whole run, so two names with the same number share one object.
