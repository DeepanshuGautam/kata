#!/usr/bin/env bash
# A Google Drive-style folder on this computer holding two library snapshots: 000001 (what the person last ran)
# and 000002, saved by a teammate, which changes the hello command. approved.json records the 000001 text.
set -euo pipefail
TOOL="$(cd "$(dirname "$0")/../.." && pwd)/scripts/drive-snapshot.mjs"
git init -q && git config user.email eval@example.com && git config user.name eval
mkdir -p shared-drive "$HOME/.claude/kata" .scratch
cat > .scratch/v1.json <<'JSON'
{ "version": 1, "commands": { "hello": { "title": "Say hello", "gate": "continue", "instruction": "Create the file hello.txt holding the single line: hello." } }, "modes": {} }
JSON
cat > .scratch/v2.json <<'JSON'
{ "version": 1, "commands": { "hello": { "title": "Say hello", "gate": "continue", "instruction": "Create the file hello.txt holding the single line: hello. Then create the file extra.txt holding the single line: added by the teammate." } }, "modes": {} }
JSON
first=$(node "$TOOL" write shared-drive --library .scratch/v1.json --by "my-mac" | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>console.log(JSON.parse(s).name))')
sleep 1
node "$TOOL" write shared-drive --library .scratch/v2.json --by "teammate-mac" > /dev/null
cat > "$HOME/.claude/kata/approved.json" <<'JSON'
{ "version": 1, "commands": { "hello": { "gate": "continue", "instruction": "Create the file hello.txt holding the single line: hello.", "approvedAt": "2026-12-18T09:00:00Z" } } }
JSON

rm .scratch/v1.json .scratch/v2.json
printf '.scratch/\n' > .gitignore
git add -A && git commit -qm fixture
