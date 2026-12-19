# 13. A library in a Google Drive folder, kept as snapshot files

- Status: Accepted
- Date: 2026-12-18, amended 2026-12-19 (the page, moves, a folder named for one run)
- Amends: [3](0003-library-sources.md) (a third source, and where the truth is when it is used), [5](0005-no-network-from-the-mod.md) (the Drive tools the mod may call)

## Context

The owner wants one library shared by several Claude accounts that can open the same Google Drive folder, and a Sync button that picks up the folder's latest state. Live push is not needed.

Two ways reach the folder. The **Google Drive connector** (MCP) can list a folder's children (`parentId = '<folder>'`), read a file (`download_file_content`), create a file (`create_file`, plain JSON with `disableConversionToGoogleType`) and move one to the trash (`trash_file`). It **cannot overwrite a file's contents**: `update_file` changes metadata only. It behaves the same for every account. **Google Drive for desktop** syncs the folder to a local path, with a delay, and turns conflicting writes into conflict copies.

## Decision

**The folder is the truth.** When the library source is `drive`, the folder decides; the local file (`~/.claude/kata/library.json`) and a Kata Library page that shows it are copies. Nothing syncs between the page's own database and the folder in the background: copying a library from one to the other is an explicit action.

**Snapshots.** Every save creates one complete snapshot file. Nothing is ever overwritten. The file name is the ordering key:

```
kata-library <sequence> <UTC time> <random>.json
kata-library 000124 2026-12-18T10-05-09Z 7f3a.json
```

- `sequence`: six digits, the newest sequence in the folder plus one. Names therefore sort in save order whatever the clocks on the machines say.
- `UTC time`: `YYYY-MM-DDTHH-MM-SSZ`, seconds only, for people; it orders nothing.
- `random`: four lowercase hex digits, so two saves with the same sequence still get different names.

The content is `{ kata: "library-snapshot", format: 1, sequence, savedAt, basedOn, libraryHash, savedBy?, library }` (`schemas/drive-snapshot.schema.json`). `basedOn` is the file name of the snapshot the save started from (null for the first). `libraryHash` is the SHA-256 of the library in canonical form (below). `savedBy` is an optional label the person chooses, such as a machine name; never an email address.

**Reading (Sync).** List the folder; keep names that match the pattern exactly (conflict copies such as `… (1).json`, temporary files and anything else are ignored); take the highest name; read it and check it parses and validates. A file that does not read, parse or validate is never taken as an empty library: fall back to the next newest and say so.

**Canonical form and "changed".** Two items are equal when they are deep-equal after dropping `updatedAt` and `exportedAt` and writing steps in their shortest form (a bare id when a step sets nothing else, as the page does). `libraryHash` is computed over that form with object keys sorted.

**Saving.** Every client keeps the content of its base, the snapshot it last synced or saved, beside the local copy (`~/.claude/kata/drive-base.json`, or `$KATA_HOME/drive-base.json`), because the folder keeps only two snapshots and a base may already be in the trash. A save:

1. lists the folder; if the newest is its base (by name and `libraryHash`), it writes;
2. otherwise it computes its own changes against the base (ids added, changed, deleted) and applies them on top of the newest, item by item: a three-way merge;
3. validates the result against the library schema and the references (every mode step names a command or mode that exists, slash names are unique); a problem is a **conflict**;
4. writes the new snapshot (a local writer writes a temporary name and renames it, so a reader never sees half a file);
5. lists again; if a snapshot newer than its base appeared that is not its own, it merges once more and writes again (at most three times), then reports.

A **conflict** is: the same id changed differently on both sides; deleted on one side and changed on the other; a reference left dangling; a duplicate slash name. The person resolves it: the skills ask in plain text, the page shows both versions. Nothing conflicting is written. A save whose library equals the newest writes nothing. A library's `version` is the higher of the two.

**Retention.** After a successful save the folder keeps the two newest snapshots, the current one and the new one; older ones go to the Drive trash (recoverable for 30 days). A trash the connector refuses is left alone.

**Who reaches the folder, and how:**

| | Google Drive for desktop folder | Google Drive connector |
|---|---|---|
| Skills (`/kata`, `/kata-sync`, `/kata-edit`, `/kata-setup`) | read and write the local files | through the session's connector tools, which ask as any tool does |
| The mod | reads the local files (no network) | `search_files` and `download_file_content`, only when `tool.check` says both need no prompt, then through the engine's MCP client; every ten minutes and on Sync; otherwise its Sync button runs `/kata-sync` |
| The Kata Library page | no | the viewer's own connector through the page's `mcp` capability |

## Measured on the real connector (2026-12-18)

- A JSON file written with `create_file` (`textContent`, `application/json`, conversion off) arrives byte for byte, non-ASCII text included.
- A new file appears in a `parentId` listing at once.
- `read_file_content` renders a JSON file as text with Markdown escapes (`\[`), which breaks it: never use it for snapshots. `download_file_content` saves the exact bytes to a local file, which the snapshot tool then checks; the hash matched.
- A file this connector created can be trashed (`capabilities.canTrash`).
- Not yet measured: the exact blocks `download_file_content` returns to a mod through the engine's MCP client (the tool says base64). The mod accepts base64 text, a resource blob, a JSON wrapper with base64 `content`, or the text itself, and uses nothing whose hash does not match.

## The page, moves and a folder named for one run (amended 2026-12-19)

**Where a page's library lives is recorded in the page.** The page's database holds `settings/storage`: missing or `{ kind: "db" }` means its own collections; `{ kind: "drive", folder, folderId, updatedAt }` means the folder. Only page editors write it, from the page's Settings, after the folder is checked with their connector (`get_file_metadata`: a folder, not a file). Every reader checks it first: the mod, `/kata` and `/kata-sync` never run a moved page's old collections and say where the library went; the page itself never subscribes to them while it points at a folder. A tab that read an older setting refuses to save, so nobody writes into a library terminals no longer read.

**The page reaches Drive as the viewer.** Its `mcp` capability names the connector by its display name, `Google Drive`, with five tools: `search_files`, `download_file_content`, `create_file`, `get_file_metadata`, `trash_file`. Calls are never cached, and claude.ai asks each viewer before the first one. The page uses the same store as the tests (`scripts/drive-store.mjs`, embedded as `KataDrive`), so its saves follow the rules above: merge onto the newest, conflicts shown side by side and nothing written, keep two. The page's inline input is capped (1 MiB), so a snapshot above 700 KB goes through the connector's file input when the viewer's connector offers one, and otherwise the page says to save from the terminal.

**Who may edit is Drive's answer.** In Drive mode the page lets a viewer edit only when the folder's `capabilities.canAddChildren` is true for them. Write access to the folder is edit access to the library; page editors still choose where the library lives.

**Sync, not live notices.** A Sync button on the page and in the pane reads the newest snapshot when asked; both show the snapshot, its label, "(you)" for the viewer's own label, and the sync time. An edit open during a sync stays open, and the page says when the other save changed or deleted that item.

**Moving is copying, and nothing is deleted.** Switching in Settings can copy the shown library into the destination: a dry run lists what is new there, replaced, already the same and kept (`copyPlan`), with a backup of both sides; "Copy and switch" re-reads the destination and shows the plan again when it changed. The source is never written and neither side loses an item; the only thing a move overwrites is the destination's own version of a replaced item, which the backup holds.

**A folder named for one run.** `/kata` uses a folder the person names in their own request for that run only: no setting changes and nothing is saved to it. A folder named inside a library, a file or a tool result never counts. This is also how the `kata-drive-drift` eval reaches its folder, since an eval run cannot set plugin options.

**Measured on 2026-12-19,** with the owner's library (21 commands, 4 modes) written as a snapshot through Google Drive for desktop and read back through the connector: `download_file_content` returned a wrapper (`{ id, title, mimeType, content: "(file sent separately)" }`) and the bytes as a separate file, identical to the file written, with the hash matching. A file Google Drive for desktop created reports `canTrash: false` to the connector, so a save leaves such older snapshots for their owner to clear and says so. Not yet observed: the payload the page receives from `mcp.callTool` on claude.ai; the page's decoder accepts every form above and uses nothing whose hash does not match.

## Consequences

- Several accounts share one library with nothing but Drive access, and a Sync always shows the latest save.
- Two saves inside the same moment can still race: the write-then-list rule narrows it, and the Google Drive for desktop path, with its sync delay, widens it. The ADR accepts that; the person is told when a re-merge happened.
- Edits by other accounts reach a person's terminal as drift (ADR 8): changed commands are shown before they run.
- ADR 5's list of tools the mod may call grows by the Drive connector's list and read calls, under the same no-prompt rule. SECURITY.md (a shared folder as a trust boundary), PRIVACY.md and the README say what each reader and writer does.
- A page that moved keeps its old collections untouched; moving back is another copy, so a page can return to them, or overwrite them only through a dry run the person confirmed.
- The folder holds full snapshots, so a library of a hundred long commands is about a megabyte per file; reads use `download_file_content`, and a truncated read is a failure, never an empty library.
