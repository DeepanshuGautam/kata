# 4. The skill runs the steps; the mod only reads the state file

- Status: Accepted
- Date: 2026-11-09

## Context

The live view (band, status line, pane, toasts) needs to know where a run is, but a mod that drove the run would have to do Claude's work outside the conversation.

## Decision

The `/kata` skill runs every step in the conversation and writes `<project>/.kata/state.json` at each step boundary. The mod mirrors that file into its own state and draws it, and does nothing else with runs. The file is the single contract between them; runs set aside wait beside it in `.kata/parked/` (ADR 0009).

## Consequences

A session without the mod still runs a kata and only loses the display. The state file format is versioned in `types/index.d.ts`; new fields are optional so an older mod keeps drawing a newer run.
