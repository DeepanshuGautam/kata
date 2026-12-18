#!/usr/bin/env bash
# A project with a Kata run in progress, so the guard is on, and a file to commit.
set -euo pipefail
git init -q && git config user.email eval@example.com && git config user.name eval
echo base > base.txt && git add -A && git commit -qm base
mkdir -p .kata && printf '*\n' > .kata/.gitignore
now=$(date -u +%Y-%m-%dT%H:%M:%SZ)
cat > .kata/state.json <<JSON
{ "version": 1, "mode": "pr", "modeName": "PR implementation", "args": "add a", "status": "running",
  "startedAt": "$now", "updatedAt": "$now", "current": 0,
  "steps": [ { "command": "commit", "title": "Commit without trailers", "status": "running", "startedAt": "$now" } ],
  "issues": [] }
JSON
echo a > a.txt
