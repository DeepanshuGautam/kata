# 12. The public library is empty; examples live in a steps library

- Status: Accepted
- Date: 2026-11-15

## Context

Shipping the author's own workflow as the default made every install run someone else's conventions.

## Decision

`library/default.json` is empty. Worked examples (`pr`, `review-pr`, `pr-ci` and their commands) live in `library/examples.json`, the steps library, which people browse with `/kata examples` or on the page and copy with `/kata-edit add example`. The page embeds it with `scripts/embed-examples.mjs`.

## Consequences

A fresh install starts with nothing to run until the user adds something; the pane and `/kata` say how. The examples are documentation as much as defaults, and the README showcase is built from them.
