# 9. One active run, parked runs beside it, and a local journal

- Status: Accepted
- Date: 2026-12-18

## Context

A pull request waiting for CI blocked the next run, because the state file holds one run. Finished runs left no record to look back on.

## Decision

`.kata/state.json` stays the run this session works on. A run can end a turn as `waiting`; starting another run parks it in `.kata/parked/<branch>.json`, and `/kata resume` brings it back. Finished runs are copied to `.kata/runs/<id>.json` with a markdown report in `.kata/reports/`.

## Consequences

The mod's contract and every existing reader stay as they are; the pane lists parked runs. The journal never leaves the project.
