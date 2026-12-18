# 6. Questions to the user are plain text, never a form

- Status: Accepted
- Date: 2026-11-09

## Context

Steps sometimes need a decision from the person. Form or multiple-choice widgets break the flow of a terminal session and cannot be answered from every surface.

## Decision

Skills ask in plain text and wait for the answer, including resume, restart or park, drift approval, and decisions inside a fix step. Destructive actions on the page confirm with a second click, since the page shows no dialogs.

## Consequences

Every question can be answered by typing, in any surface. Library instructions are asked to follow the same rule.
