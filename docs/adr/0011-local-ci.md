# 11. The checks run locally; GitHub CI runs only by hand

- Status: Accepted
- Date: 2026-11-19

## Context

The account has no GitHub Actions minutes for every push and pull request.

## Decision

`mise run ci` runs the same checks as the workflow (validate, library schemas, embedded Steps library, tests) and must pass before a merge or a release. The workflow stays, triggered only by `workflow_dispatch`.

## Consequences

Contributors run `mise run ci` themselves; the pull request description records the result. Moving the triggers back is a two-line change when minutes are available.

## Amended 2026-12-18

- **Type-check:** `mise run typecheck` (`scripts/typecheck.mjs`) checks the mod against the installed Claude Code's own declarations. Claude Code writes them only into a session (`.claude-plugin/types/` on an interactive hot-load, or the plugin-authoring skill's copy under `/tmp/claude-<uid>/`), so the check is local: the one matching `claude --version` is used, else the highest with a warning. `mise run ci` runs it when declarations are there and says loudly when it skipped; `mise run release` requires it; the workflow runs it in skip mode.
- **Evals:** the behaviour evals use the model. They run locally with `mise run eval:smoke` or `mise run eval`, and in the workflow only when it is started with `evals` ticked and an `ANTHROPIC_API_KEY` secret exists, capped at $2 a run.
- **Workflow:** still `workflow_dispatch` only. Its pins now match `mise.toml` (Node 24, ajv-cli 5.0.0, ajv-formats 3.0.1).
