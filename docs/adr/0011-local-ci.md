# 11. The checks run locally; GitHub CI runs only by hand

- Status: Accepted
- Date: 2026-11-19

## Context

The account has no GitHub Actions minutes for every push and pull request.

## Decision

`mise run ci` runs the same checks as the workflow (validate, library schemas, embedded Steps library, tests) and must pass before a merge or a release. The workflow stays, triggered only by `workflow_dispatch`.

## Consequences

Contributors run `mise run ci` themselves; the pull request description records the result. Moving the triggers back is a two-line change when minutes are available.
