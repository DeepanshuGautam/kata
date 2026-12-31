# 17. Update checks live in the skill, never in the mod

## Context

Installs stayed on old versions without anyone knowing: the owner's own Kata, synced through claude.ai, was still 0.1.1 after 0.2.0 was out, so its settings offered no Google Drive. Claude Code offers no way for a plugin to learn that a newer version exists, and the mod makes no network calls (ADR 5).

## Decision

`/kata doctor`, a skill the user runs, asks GitHub for the newest `kata--v*` tag with `git ls-remote` (no prompt, a time limit; offline is a warning) and compares it with the installed `plugin.json`, then names the way to update for the kind of install (`claude plugin list --json`: a marketplace install, the copy claude.ai keeps, or a working copy). The mod shows only what it knows without the network: the installed version in `/config`, beside the library source.

## Consequences

Nothing checks for updates on its own; a user learns of one when they run `/kata doctor`. The mod stays free of network calls. Installs from before 0.2.1 have neither the check nor the `/config` line, so they are updated by hand once.
