#!/usr/bin/env bash
# A git project whose own library holds a two-step mode.
set -euo pipefail
git init -q && git config user.email eval@example.com && git config user.name eval
mkdir -p .claude/kata
cat > .claude/kata/library.json <<'JSON'
{ "version": 1,
  "commands": {
    "greet": { "title": "Write a greeting", "gate": "continue", "instruction": "Create the file greeting.txt holding the single line: hello." },
    "sign": { "title": "Sign it", "gate": "continue", "instruction": "Append the line: signed. to greeting.txt." } },
  "modes": { "hello": { "name": "Hello", "steps": ["greet", "sign"] } } }
JSON
git add -A && git commit -qm fixture
