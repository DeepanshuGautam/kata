# 1. Commands are first-class; modes reference them by id

- Status: Accepted
- Date: 2026-11-09

## Context

A workflow repeats steps that also make sense alone: a review before a push, the checks before a commit. Copying a step's text into every workflow that uses it lets the copies drift apart.

## Decision

A command is one instruction with an id, a title and a gate. A mode is an ordered list of command ids. One command runs alone (`/kata run review`, or its slash name) or in any number of modes, and an edit to it reaches all of them.

## Consequences

Renaming a command must repoint the modes that list it; the Kata Library page and `/kata-edit` do that. Deleting a command a mode still uses is refused. A mode may also run another mode as a step (ADR 0010), still by id.
