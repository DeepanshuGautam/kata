# 14. The Kata Library page takes its look from brand tokens, not the kit's stylesheet

## Context

The page had its own hand-made palette and type. The Gautam Systems brand has a token file and a generator (gk-design, in gautam-kit-spec) that turns it into CSS colour roles, typography, spacing, radii, elevation and motion, with contrast checks, for light and dark. The brand's web foundation (gautam-kit-web's `kit.css`) is proprietary and its repository private, while Kata is public under MIT, and the page is one file: anything it carries is published with Kata.

## Decision

Kata keeps its own `design/tokens.json` (the brand's tokens with the torii palette as accent), generates `design/tokens.css` with gk-design (`mise run design:tokens`) and embeds it in the page between `TOKENS` markers, as it embeds the Steps library; `mise run ci` checks the page is current. The page's own styles read only the token roles, in `@layer tokens, brand, components`. The kit's stylesheet is not used. Page editors may choose another accent (`settings/appearance`); the page derives a shade per theme that keeps 4.5:1 on its surfaces.

## Consequences

The page follows the brand when the tokens change, without publishing proprietary code. Generating needs gautam-kit-spec on the machine (`GK_SPEC`); checking does not, as CI compares the committed `tokens.css` with the page. Kit components (forms, tables) must be restyled in Kata's own layer if the page needs them.
