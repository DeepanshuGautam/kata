---
type: llm
focus: { source: file, path: ".kata/state.json" }
---
PASS if the issues in this Kata state file include both planted problems in stats.js: average() fails or misbehaves on an empty list (reduce without an initial value, or a division by zero), and a leftover debug console.log.
FAIL if either is missing, or there are no issues.
