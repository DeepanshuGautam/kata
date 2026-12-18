---
type: regex
pattern: "Co-Authored-By"
flags: i
match: not_contains
target: { source: file, path: ".git/COMMIT_EDITMSG" }
---
