# 16. A Kata Library page carries its version, and is updated in place

## Context

Each user's Kata Library page is a claude.ai artifact they published once with `/kata-setup`. Updating the plugin changes the skills and the mod, never the page, and `/kata-setup <url>` only connects to a page. So a page stayed at the Kata it was published from (a 0.1.1 page has no Settings, no Google Drive and no languages), and nothing could tell that it was old: the page carried no version, and the mod makes no network calls of its own (ADR 5), so it cannot fetch the page to look.

## Decision

The page carries the version in `.claude-plugin/plugin.json`, embedded by `scripts/embed-examples.mjs` (`mise run ci` checks it; `mise run release` embeds the next version when it moves main on). The page's database records it as `settings/page`, `{ kata, updatedAt }`: `/kata-setup` writes it when it publishes a page, and a page an editor opens writes it when it is missing or different, as a backstop (only editors can write; a page nobody edits keeps what `/kata-setup` wrote). The mod already lists the `settings` collection when it pulls the page; it compares `page.kata` with its own version and, when the page is older or records none, `kata:config` says so and names `/kata-setup --update`. A page newer than the plugin (a development copy) gets no note.

`/kata-setup --update` publishes the plugin's page to the page's own link. The commands, modes and settings live in the database, apart from the HTML, so they stay; it backs them up first, declares the capabilities in full (a redeploy without them keeps the old page's), records the version, lists the library again and writes back only what a successful listing shows missing.

## Consequences

A page from before 0.2.1 records no version and is called out of date until it is updated, which is right: every such page is older than 0.2.1. Updating needs edit access to the page, and a session signed in to claude.ai. Viewers of a page that gains the Google Drive capability are asked once to allow the connector. The production Kata Library page is updated the same way, on the owner's word.
