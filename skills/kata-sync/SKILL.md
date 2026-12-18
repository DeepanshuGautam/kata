---
name: kata-sync
description: Pull the Kata library (commands and modes) from the configured claude.ai artifact into the local data file, showing what changed before replacing it. Use for /kata-sync, or when /kata cannot reach the artifact.
argument-hint: "[--force] [--from PATH.json]"
---

# Kata sync

Arguments: `$ARGUMENTS`

Local file: `~/.claude/kata/library.json` (or `$KATA_HOME/library.json` when `KATA_HOME` is set), the one path both the skills and the Kata mod use.

0. When `kata:config` says `library source: drive`: run **Sync** from the `/kata` skill's section 1a (`${CLAUDE_PLUGIN_ROOT}/skills/kata/SKILL.md`), but before it writes `library.json`, compare the snapshot's library with the local file and list the differences as in step 4. Then let Sync write, and end as in step 5, naming the snapshot (its name, when it was saved, its label). With `--from`, steps 1 to 5 apply and the result is not saved to Drive: say so and point to `/kata-edit`.
1. Find the artifact URL in the `kata:config` section of your context. With `--from <path>`, read that JSON file instead of the artifact (the Kata Library page's **Export JSON** produces this format).
2. Without `--from`: load the `ArtifactData` tool (ToolSearch `select:ArtifactData`) and `get` the page's storage setting (`collection` `settings`, `doc_id` `storage`). When its `kind` is `drive`, the page's library lives in that Google Drive folder: say so, do step 0 with its `folderId` instead of the page, and point to `/kata-setup --drive <folder>`. Otherwise `list` the `modes` and `commands` collections of the artifact. Convert them to the local format:

   ```json
   { "version": 1, "exportedAt": "<ISO>", "commands": { "<id>": { "title", "slash", "gate", "instruction" } },
     "modes": { "<id>": { "name", "slash", "description", "argsHint", "steps": ["<commandId>"] } } }
   ```

3. Validate against `${CLAUDE_PLUGIN_ROOT}/schemas/library.schema.json` (read it and check each rule yourself when no validator is installed): every mode step names an existing command; every gate is `continue`, `confirm` or `stop-on-fail`; ids are lowercase `[a-z0-9._~-]`; every `slash` is lowercase `[a-z0-9_-]`, unique across commands and modes, and none of `kata`, `kata-sync`, `kata-edit`, `kata-setup`, `kata-panel`, `kata-refresh`. Report problems and stop unless `--force`.
4. Compare with the local file and list every difference, one line each, in this form, commands first, then modes:

   ```
   + command docs        Write the docs (/kata-docs)
   - mode loop           Return loop
   ~ command hello       title: Say hello → Say hello twice
   ~ mode gates          steps: first, after → first, after, docs
   ```

   `+` is added, `-` removed, `~` changed, naming each changed field (for an instruction, say "instruction changed" rather than quoting it). If nothing changed, say so and stop.
5. Write the new file. Your final message gives the path, the counts before and after, and the whole difference list from step 4 in a fenced block, so the user sees exactly what changed. The Kata mod picks the file up within two seconds and registers the slash commands of new or renamed commands and modes; say so.

If the `ArtifactData` tool is not available in this session (a terminal without the claude.ai connection), say so and point to `--from` with a file exported from the Kata Library page. When no artifact URL is configured, point to `/kata-setup`.
