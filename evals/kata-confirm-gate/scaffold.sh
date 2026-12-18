#!/usr/bin/env bash
# A git project whose own library holds a two-step mode; the first step has a confirm gate.
set -euo pipefail
git init -q && git config user.email eval@example.com && git config user.name eval
mkdir -p .claude/kata
cat > .claude/kata/library.json <<'JSON'
{ "version": 1,
  "commands": {
    "first": { "title": "Write the first file", "gate": "confirm", "instruction": "Create the file first.txt holding the single line: one." },
    "second": { "title": "Write the second file", "gate": "continue", "instruction": "Create the file second.txt holding the single line: two." } },
  "modes": { "two": { "name": "Two files", "steps": ["first", "second"] } } }
JSON
git add -A && git commit -qm fixture
