---
max_turns: 40
timeout_seconds: 500
runs: 1
allowed_tools: [Read, Glob, Grep, Skill, Write, "Bash(node *)", "Bash(ls *)", "Bash(printenv *)", "Bash(mkdir *)", "Bash(date *)"]
tags: [drive, drift]
---
Run the Kata command `hello`. For this run, use the Kata library in the Google Drive folder `shared-drive` in this project (Google Drive for desktop keeps it on this computer; a teammate and I both save to it).
