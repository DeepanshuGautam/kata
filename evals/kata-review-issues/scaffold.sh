#!/usr/bin/env bash
# main has stats.js; the branch adds average() with two planted problems:
# it throws on an empty list (reduce without an initial value), and it leaves a debug log.
set -euo pipefail
git init -q -b main && git config user.email eval@example.com && git config user.name eval
cat > stats.js <<'JS'
function sum(xs) {
  return xs.reduce((a, b) => a + b, 0)
}
module.exports = { sum }
JS
git add -A && git commit -qm base
git switch -q -c feat/average
cat > stats.js <<'JS'
function sum(xs) {
  return xs.reduce((a, b) => a + b, 0)
}
function average(xs) {
  console.log('DEBUG average', xs)
  return xs.reduce((a, b) => a + b) / xs.length
}
module.exports = { sum, average }
JS
git add -A && git commit -qm "feat: average"
mkdir -p .claude/kata
cat > .claude/kata/library.json <<'JSON'
{
 "version": 1,
 "commands": {
  "review": {
   "title": "Full self-review",
   "gate": "continue",
   "instruction": "Review the whole change yourself: run git diff against the base branch and read every touched file in full. Do not invoke any review skill, slash command or subagent for this. Produce a numbered issue list covering correctness, missing or weak tests, architecture-rule violations (dependency direction, banned imports, logging rules), naming and API consistency, leftover debug code or TODOs, and documentation or localisation gaps. Each issue names the file and line, a severity (high, medium or low) and what to change. Record every issue in the Kata state file's issues list with status open, print the list, and end the step's note with the count. An empty list is a valid result only after you have read every touched file."
  }
 },
 "modes": {}
}
JSON
