# 10. Library version 2 extends version 1 without migrating it

- Status: Accepted
- Date: 2026-12-18

## Context

Params, conditions and modes as steps need new fields, but existing libraries, pages and caches must keep working.

## Decision

`schemas/library.schema.json` accepts version 1 and 2. Version 2 adds a command's `params`, a step's `when` and `params`, and a mode as a step. A version 1 library is a version 2 library without them: nothing is rewritten, and writers raise the number only when they use a new field. A newer version stops the runner with a pointer to `/plugin update kata`. Modes as steps are expanded at the start of a run; conditions are decided when the step is reached.

## Consequences

`schemas/samples/library-v2.json` uses every new field and is checked by CI. The page writes steps back in their shortest form, so an untouched library stays version 1.
