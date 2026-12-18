# 8. Drift protection keeps its own record of what the user last ran

- Status: Accepted
- Date: 2026-12-18

## Context

A shared or edited library can change what Claude does between two runs. The plan suggested a hash in the local cache, but the mod rewrites that cache from the page every ten minutes, so a change would be copied in before any run could notice it.

## Decision

The runner keeps `approved.json` beside the local copy: each command's instruction and gate as last run, in plain text. A command whose text or gate differs is shown as a diff and the run asks before it starts; a command seen for the first time is recorded silently; `/kata-edit` records the user's own edits.

## Consequences

Edits made on the page by the user themselves are asked about once. Plain text instead of a hash costs a little space and lets the runner show the actual change.
