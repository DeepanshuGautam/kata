---
type: regex
pattern: '"status"\s*:\s*"paused"'
target: { source: file, path: ".kata/state.json" }
---
