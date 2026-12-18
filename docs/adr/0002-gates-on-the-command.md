# 2. Gates live on the command, with a per-step override

- Status: Accepted
- Date: 2026-11-09

## Context

Some steps should pause for a person (fixing issues, posting a review), some should end the run when they fail (checks), most should just go on. Writing "ask the user before continuing" into every instruction is easy to forget and hard to change later.

## Decision

Each command carries a gate: `continue`, `confirm` or `stop-on-fail`. A mode's step may override it (`{ "command": "pr", "gate": "confirm" }`), so one mode can be made cautious without rewriting an instruction. `--no-confirm` passes `confirm` gates for one run; it never passes `stop-on-fail` or a question an instruction asks itself.

## Consequences

The runner applies gates, not the instruction text, so the behaviour is the same for every command. Drift protection (ADR 0008) treats a changed gate like a changed instruction.
