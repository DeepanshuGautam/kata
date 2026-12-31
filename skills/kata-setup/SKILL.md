---
name: kata-setup
description: Set up Kata for this user. Publishes their own private Kata Library page on claude.ai and points the plugin at it, so commands and modes edited on the page reach every terminal session. Use for /kata-setup, or when the user asks to create or connect a Kata Library page. Also updates an existing Kata Library page to the plugin's version without losing its commands and modes: /kata-setup --update.
argument-hint: "[existing artifact URL] [--local] [--drive FOLDER [--path LOCAL_FOLDER] [--label NAME]] | --update [artifact URL]"
---

# Kata setup

Arguments: `$ARGUMENTS`

You give the user a library of their own. Report each step in one line as you finish it. Ask questions in plain text, never with a form or multiple-choice widget.

## 1. Decide where the library lives

- With `--update`: the user has a Kata Library page and wants it brought up to the plugin's version. Go to section 6 and do nothing else here.
- With `--drive FOLDER`: the library lives in a Google Drive folder that every Claude account with access to it can use (`docs/drive-library.md`). FOLDER is the folder's link or id; get the id with `node ${CLAUDE_PLUGIN_ROOT}/scripts/drive-snapshot.mjs folder-id "<FOLDER>"`. `--path` is where Google Drive for desktop keeps that folder on this computer (optional, faster); `--label` names your saves, such as a machine name (never an email address). Then:
  1. List the folder as the `/kata` skill's section 1a says, by the path you will use. When it cannot be reached, say why and stop.
  2. When the folder has no snapshot: ask in plain text whether to start the library empty or copy the current one (the local file, or the page you are connected to, read with `ArtifactData`) into the folder. Save that library as the first snapshot (section 1a's Save; with no base, step 1 writes it as is).
  3. When it has snapshots and the local library is not empty and differs from the newest: say how they differ in a few lines, and ask whether to use the folder's library (the local one is replaced; offer to export it first) or to add the local commands and modes on top: write an empty library `{ "version": 1, "commands": {}, "modes": {} }` to a scratch file as the base and merge with the local library as `mine` and the folder's newest as `theirs`, so every item both hold differently is a conflict to settle; then Save.
  4. Save the settings as in section 4 with `{"source":"drive","driveFolder":"<FOLDER as given>","drivePath":"<path or empty>","driveLabel":"<label or empty>"}`. With `--plugin-dir`, tell the user to set the three Google Drive fields and the source in `/config`, or `KATA_DRIVE_FOLDER` and `KATA_DRIVE_PATH` in the environment.
  5. Sync (section 1a), so this computer's base is the folder's newest snapshot, and go to section 5. Tell the user that others who can open the folder run `/kata-setup --drive` with the same link, and that Sync (`/kata-sync`, or the Sync button) picks up the newest library. When they also have a Kata Library page, tell them to open its Settings and choose the same folder under "Where the library lives": until they do, terminals connected to the page keep running the page's own copy.
- With `--local`: the library stays in the local data file only. Create `~/.claude/kata/library.json` (or `$KATA_HOME/library.json` when `KATA_HOME` is set) as `{ "version": 1, "commands": {}, "modes": {} }` unless that file exists, set the plugin's `source` to `local` (section 4), and go to section 5.
- With an artifact URL in the arguments: the user already has a Kata Library page. Skip section 2 and use that URL.
- Otherwise, when the `kata:config` section of your context already gives an artifact URL, tell the user Kata is already connected to that page and ask in plain text whether to keep it or create a new one. Wait for the answer.
- When the `Artifact` and `ArtifactData` tools are not available in this session (load them with ToolSearch `select:Artifact,ArtifactData` when they are deferred), say that a Kata Library page needs a session signed in to claude.ai, and offer `--local` instead. Stop.

## 2. Publish the page

Read `${CLAUDE_PLUGIN_ROOT}/artifact/kata-library.html` in full. Copy it and `${CLAUDE_PLUGIN_ROOT}/artifact/thumb.png` (the page's picture: the Kata torii on the gallery card and in link previews) into your scratchpad directory, or the working directory when there is none, since the `Artifact` tool publishes supporting files only from there. Then publish with the `Artifact` tool: `file_path` the copied page, `files` `{ "thumb.png": "<the copied thumb.png>" }`, `icon` `list`, a one-line `description` (`Commands and modes for the Kata Claude Code plugin`), and these capabilities, exactly:

```json
{ "db": { "rules": [ { "path": "", "read": "view", "write": "admin" } ] }, "user": {},
  "mcp": { "servers": [ { "server": "claude_ai_Google_Drive", "tools": ["search_files", "download_file_content", "create_file", "get_file_metadata", "trash_file"] } ] } }
```

Everyone who can open the page reads the library; only people with edit access change it. The page is private until the user shares it. The `mcp` entry lets the page read and write a library kept in a Google Drive folder, with each viewer's own Google Drive connector; a viewer is asked the first time, and nothing touches Drive while the library lives in the page itself. To give an existing page these capabilities, or the picture, publish it again the same way with this declaration and `files`.

## 3. Start the library

A new page starts empty: the user's library holds only what they write or copy. List both collections once to confirm what the page holds. Then record the Kata version the page comes from: `ArtifactData` `set` in collection `settings`, doc `page`, `{ "kata": "<version>", "updatedAt": "<now>" }`, the version being `version` in `${CLAUDE_PLUGIN_ROOT}/.claude-plugin/plugin.json` (ADR 16). Skip it for an existing page you only connect to.

Then tell the user about the steps library, `${CLAUDE_PLUGIN_ROOT}/library/examples.json`: example commands and a pull-request mode they can copy and adapt. Ask in plain text whether to copy any of it now. When they name examples, write each into the page's store with one `ArtifactData` `batch` call: a `set` in collection `commands` or `modes`, the example's id as `doc_id`, its fields as `data` plus `updatedAt` now, and no `if_version` for a new document. A mode brings every command it lists. Never overwrite a document that exists.

## 4. Point the plugin at it

Find this plugin's id with `claude plugin list --json`: the entry whose id starts with `kata@` (for example `kata@kata-dojo` or `kata@synced`). Save the settings with:

```bash
printf '%s' '{"source":"artifact","artifactUrl":"<URL>"}' | claude plugin configure <id> --values-stdin
```

(`{"source":"local"}` for `--local`.) When the plugin was loaded with `--plugin-dir` and has no installed id, tell the user to open `/config`, find the Kata plugin and paste the URL into "Kata Library artifact URL".

## 5. Finish

Write the library in the local format (see the `/kata` skill) to the local data file, so the Kata mod registers its slash commands at once. Then print, in this order:

- the page's URL, and that it is private to them until they share it;
- the modes and commands now available, each with the slash command that runs it, or that the library is empty and how to add to it (the page's **+ New** and **Steps library**, `/kata-edit new command`, `/kata examples`);
- that edits on the page reach terminal sessions when a session starts, every ten minutes, on `/kata-refresh`, and at every `/kata` call;
- that `/kata-panel` opens the live pane.

## 6. Update an existing page

A page is the HTML the user published once; updating the plugin never touches it. Its commands, modes and settings live in the page's database, apart from the HTML, so publishing the plugin's page to the same link keeps them. Do these steps in order and report each in one line. Never pass `force` to the `Artifact` tool, and stop at the first step that fails.

1. **The page.** The URL in the arguments, else the artifact URL in `kata:config`. None: say so and point to `/kata-setup` with no arguments. Load `Artifact` and `ArtifactData` (ToolSearch `select:Artifact,ArtifactData` when deferred). The version is `version` in `${CLAUDE_PLUGIN_ROOT}/.claude-plugin/plugin.json`.
2. **Back up the library.** `ArtifactData` `list` each collection, `commands`, `modes` and `settings`, with `query.limit` 1000 and `out_dir` a new folder in your scratchpad directory (the tool does not save under `~/.claude`), following `next_cursor` until there is none. Write the library in the local format, the way `/kata-sync` step 2 does, to `library.json` in that folder; `/kata-sync --from <that file>` imports it later. Then copy the folder to `~/.claude/kata/backups/<UTC time as YYYYMMDD-HHMMSS>/` (under `$KATA_HOME` when it is set) and tell the user where it is. Note every document's id and `version`. When a list fails, stop: nothing has changed yet.
3. **Publish.** Copy the plugin's page and `thumb.png` into your scratchpad directory as section 2 does, and publish with `url` the page's URL, `file_path` the copied page, `files` `{ "thumb.png": "<the copied thumb.png>" }`, `label` `Kata <version>`, no `icon` (the page keeps its own), and section 2's capabilities written out in full: a publish that leaves `capabilities` out keeps the old page's, and a page from before 0.2.0 lacks the Google Drive entry. A first publish to a page this session has not viewed is refused, and the refusal saves the live page to a file and counts as viewing it. Then:
   - Read the first lines of that saved file. When it is not a Kata Library page (no `/*EXAMPLES:BEGIN*/` in it), stop and say so: this link is not a page to update. When its `<title>` differs from your copy's, put its title into your copy, so the page keeps its name.
   - Publish again, the same way. The plugin's page replaces the old HTML on purpose; nothing in the old HTML is the user's, as their library is in the database.
   - A refusal saying the user cannot edit the page: say only its owner or an editor can update it, and stop. Any other second refusal: stop and say why.
4. **Record the version.** `ArtifactData` `get` collection `settings`, doc `page`. When it already holds this version (an editor's visit to the new page records it), leave it. Otherwise `set` it to `{ "kata": "<version>", "updatedAt": "<now>" }`, with `if_version` the version you read when the document exists. The mod reads it to tell an out-of-date page (ADR 16).
5. **Check nothing was lost.** List `commands`, `modes` and `settings` again as in step 2, into another scratchpad folder. Every id from the backup is there: say so, with the counts. When this listing fails, restore nothing: say the check could not run and that the backup holds everything. When it succeeded and an id from the backup is missing, write back only the missing documents from the backup's files with one `batch` of `set` (no `if_version`, as they no longer exist), and list them. A document whose `version` moved on was edited during the update: leave it as it is.
6. **Tell the user**: the page is updated to Kata <version> at the same link, with every command and mode kept; reload it to see the new version (its Settings show the version); where the backup is; that people who use the page with Google Drive may be asked once to allow the Google Drive connector, since the page now declares it. Do not change the plugin's settings: when the page's URL differs from the one in `kata:config`, ask in plain text whether to connect this terminal to it (section 4) and wait.
