# 7. Run state lives in `.kata/`, outside `.claude/`

- Status: Accepted
- Date: 2026-11-15

## Context

Claude Code guards `.claude/` and `.git/` as sensitive: every write there asks for permission, which interrupted every step of a run.

## Decision

Run state, parked runs and the journal live in `<project>/.kata/`, which holds its own `.gitignore` (`*`), so git ignores it without touching the project's tracked `.gitignore`. Only the project's committed library stays at `.claude/kata/library.json`, which Kata reads but never writes during a run.

## Consequences

Repository-wide checks that ignore `.gitignore` must skip `.kata/`; the README says how and the runner points out such a check once.
