# 5. No network calls from the mod, no telemetry, no secrets

- Status: Accepted
- Date: 2026-11-09

## Context

A hooks module runs inside every session that installs the plugin; people need to be able to say exactly what it reaches.

## Decision

The mod makes no network calls of its own and collects nothing. It reads the page only through Claude Code's `ArtifactData` tool, and only when `tool.check` says the call needs no prompt. It runs two fixed git commands to show the branch. The repository holds no secrets; settings come from `userConfig`.

## Consequences

README's "What Kata runs, reads, writes and sends" and PRIVACY.md list every file, program and tool call, and change with the code. There is no remote log of runs: the journal stays in the project (ADR 0009).

## Amended 2026-12-18

For a Google Drive library (ADR 13), the mod reads the folder Google Drive for desktop keeps on this computer: local files, no network of its own. It reaches Drive through the connector only under the same rule as the page, when `tool.check` says the call needs no prompt.
