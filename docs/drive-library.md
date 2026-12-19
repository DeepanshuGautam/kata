# A Kata library in a Google Drive folder

How Kata keeps a library in a Google Drive folder that several Claude accounts can open. Why it works this way is in [ADR 13](adr/0013-drive-library.md). The skills (`/kata`, `/kata-sync`, `/kata-edit`, `/kata-setup --drive`), the terminal pane and the Kata Library page all read and write the folder. A page is pointed at a folder in its Settings, by someone with edit access to the page; terminals connected to that page are then told the library moved. Switching in Settings can copy the library the page shows into the destination first (on by default): a dry run lists, for commands and modes, what is new there, what it replaces, what is already the same and what only the destination holds (kept), with a JSON backup button; nothing is deleted on either side, and the source is never written. There are no live notices between viewers: Sync, on the page's toolbar and in the terminal pane, reads the folder's newest snapshot whenever you want it, and both show which snapshot they hold, who saved it ("(you)" for your own label) and when they synced. Saving always merges onto the newest snapshot first, and a sync that changed the item you are editing says so before you save.

## The folder

The folder holds snapshot files and nothing else Kata reads:

```
Kata Library/
  kata-library 000123 2026-12-18T09-58-41Z 1b07.json   the previous snapshot
  kata-library 000124 2026-12-18T10-05-09Z 7f3a.json   the current one: the highest name
```

Each file is a complete library (`schemas/drive-snapshot.schema.json`):

```json
{ "kata": "library-snapshot", "format": 1, "sequence": 124,
  "savedAt": "2026-12-18T10:05:09Z",
  "basedOn": "kata-library 000123 2026-12-18T09-58-41Z 1b07.json",
  "libraryHash": "<sha-256 of the library in canonical form>",
  "savedBy": "studio-mac",
  "library": { "version": 2, "commands": { … }, "modes": { … } } }
```

- **The name orders the snapshots.** Six digits of sequence (the newest plus one), the UTC time for people, and four random hex digits. The highest name is the current library, whatever the clocks on the saving machines said.
- **Two snapshots stay:** the current one and the one before it. A save moves older ones to the Drive trash.
- **Anything else is ignored:** conflict copies from Google Drive for desktop (`… (1).json`), temporary files, notes.
- **`savedBy`** is a label you choose, such as a machine name. Kata never writes an email address into a snapshot. Everyone who can open the folder sees who changed a file through Drive itself.

## Sync

Sync lists the folder, takes the highest name, reads it and checks it. A file that does not read, parse or match the schema is never treated as an empty library: Sync falls back to the previous snapshot and says so. After a Sync, your terminal keeps a copy of that snapshot as its base.

## Saving

A save never changes a file: it writes a new snapshot.

1. If the newest snapshot is still the one you started from, your library is written as the next snapshot.
2. If someone saved in between, your changes (what you added, changed or deleted since your base) are applied on top of theirs, one command or mode at a time.
3. When both of you changed the same command differently, one deleted what the other changed, a mode would point at a deleted command, or two items would share a slash name, that is a conflict: you choose, and nothing is written until you do.
4. After writing, the folder is listed again; if another save landed at the same moment, the merge runs once more.

## Who reaches the folder

| | Google Drive for desktop folder | Google Drive connector |
|---|---|---|
| `/kata`, `/kata-sync`, `/kata-edit`, `/kata-setup` | the local files | the session's Drive connector |
| The terminal pane | the local files | only when that needs no permission prompt; otherwise its Sync button runs `/kata-sync` |
| The Kata Library page | | your own Drive connector |

A command someone else changed in the folder is shown to you before it next runs (drift protection, ADR 8), like any other change to a shared library.
