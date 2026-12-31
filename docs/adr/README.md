# Architecture decision records

Each file records one design decision: its context, the decision and what follows from it. Status is Accepted unless a later record replaces it.

| # | Decision | Date |
|---|---|---|
| 1 | [Commands are first-class; modes reference them by id](0001-commands-are-first-class.md) | 2026-11-09 |
| 2 | [Gates live on the command, with a per-step override](0002-gates-on-the-command.md) | 2026-11-09 |
| 3 | [The page is the source of truth; the local file is the cache and the offline path](0003-library-sources.md) | 2026-11-09 |
| 4 | [The skill runs the steps; the mod only reads the state file](0004-skill-runs-mod-reads.md) | 2026-11-09 |
| 5 | [No network calls from the mod, no telemetry, no secrets](0005-no-network-from-the-mod.md) | 2026-11-09 |
| 6 | [Questions to the user are plain text, never a form](0006-plain-text-questions.md) | 2026-11-09 |
| 7 | [Run state lives in `.kata/`, outside `.claude/`](0007-run-state-outside-claude.md) | 2026-11-15 |
| 8 | [Drift protection keeps its own record of what the user last ran](0008-drift-record-apart-from-the-cache.md) | 2026-12-18 |
| 9 | [One active run, parked runs beside it, and a local journal](0009-parked-runs-and-journal.md) | 2026-12-18 |
| 10 | [Library version 2 extends version 1 without migrating it](0010-schema-version-2.md) | 2026-12-18 |
| 11 | [The checks run locally; GitHub CI runs only by hand](0011-local-ci.md) | 2026-11-19 |
| 12 | [The public library is empty; examples live in a steps library](0012-empty-public-library.md) | 2026-11-15 |
| 13 | [A library in a Google Drive folder, kept as snapshot files](0013-drive-library.md) | 2026-12-18 |
| 14 | [The Kata Library page takes its look from brand tokens, not the kit's stylesheet](0014-page-brand-tokens.md) | 2026-12-20 |
| 15 | [main carries the next release's version](0015-main-carries-the-next-version.md) | 2026-12-25 |
| 16 | [A Kata Library page carries its version, and is updated in place](0016-page-carries-its-version.md) | 2026-12-31 |
| 17 | [Update checks live in the skill, never in the mod](0017-update-checks-in-the-skill.md) | 2026-12-31 |
