# 3. The page is the source of truth; the local file is the cache and the offline path

- Status: Accepted
- Date: 2026-11-09

## Context

People want to edit their commands somewhere comfortable and share them, and still run Kata in a terminal that cannot reach claude.ai.

## Decision

The user's library lives on their own Kata Library page (a claude.ai artifact with a database), read through Claude Code's `ArtifactData` tool. Every successful read refreshes `~/.claude/kata/library.json` (or `$KATA_HOME/library.json`), which is the offline copy and the only library when the source is `local`. The bundled `library/default.json` is empty. A project may commit `.claude/kata/library.json`, laid over the user library by id.

## Consequences

The runner names the source it used at every call. The mod reads the page only when doing so needs no permission prompt (ADR 0005), and otherwise uses the local copy. A project file overrides by id and adds; it never removes the user's own commands.
