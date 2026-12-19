# Security

Kata runs instructions that a person wrote into a library. That makes the library the trust boundary: whoever can change the library can change what Claude does. Everything below follows from that.

## What the plugin does and does not do

- **The mod** (`hooks/register.tsx`) reads the run state file `<project>/.kata/state.json` and the parked runs in `.kata/parked/`; the library (the local copy `~/.claude/kata/library.json` or `$KATA_HOME/library.json`, else the bundled default, with the project's own `.claude/kata/library.json` laid over it); and, while the commit guard is on, the message file a `git commit -F` names. It writes one file, the local library copy.
- It makes no network calls of its own and sends no telemetry. When a Kata Library URL is configured, it reads the page through Claude Code's own `ArtifactData` tool, and only when the session's permission rules allow that call without asking. It never opens a permission prompt for it, and never writes to the page.
- For a Google Drive library kept on this computer by Google Drive for desktop, it lists that folder and reads the newest snapshot, checking its hash, and writes `drive-base.json` beside the local copy. It never writes to the folder; only the skills save snapshots. With no folder on this computer, it may call the Google Drive connector's `search_files` and `download_file_content` for the library's folder, only when the session's permission rules allow both without asking, and checks every snapshot's hash before using it.
- **The Kata Library page**, when its library lives in a Google Drive folder, calls five tools of the viewer's own Google Drive connector: `search_files` (list the folder), `download_file_content` (read a snapshot), `create_file` (save a new snapshot), `get_file_metadata` (check the folder and whether the viewer can add files) and `trash_file` (clear snapshots past the newest two that the viewer's connector created). claude.ai asks each viewer before the first call; results are never cached; the page only touches the folder named in its storage setting, which only page editors change. The connector cannot overwrite a file, so a save is always a new file and nothing earlier is lost.
- It runs `git branch --show-current` (and `git rev-parse --short HEAD` on a detached head) in the project to show the branch. Claude Code runs git with repository hooks off.
- It sends native notifications through the person's own notification channel when a run waits or ends (the `notify` setting), and opens its pane when a run starts (the `autoPanel` setting).
- **The skills** read the library from the configured page, the local copy or the bundled default, and the steps library only when asked. Through Claude's own tools, which follow the session's permissions, they write the run state, parked runs and journal in `<project>/.kata/`, the local library copy, and `approved.json` beside it (drift protection).
- Nothing in this repository holds a secret. Settings come from `userConfig`.

## Threats and mitigations

### 1. A library injects instructions

*Threat.* The library is instructions. A page shared with editors, a library imported from someone's JSON, a steps-library example, or a project's committed `.claude/kata/library.json` in a repository someone else wrote can ask Claude to do something the person running it did not intend: leak a secret, weaken a test, push somewhere, add a trailer.

*Mitigations.*
- **Drift protection** (ADR 0008): `approved.json` keeps every command's instruction and gate as last run. When either changed, on the page or anywhere else, the run prints the difference and asks before it starts. `--no-confirm` does not answer that question.
- **Project libraries are shown on first sight:** a command a project's library brings, which the person has never run, is printed in full and asked about before the first run. The source line of every run names the commands that come from the project.
- **The page's database rules** allow writes at `admin` only; viewers can read but not change a library. Import on the page shows how many items it adds and replaces and writes only on a second click.
- **`/kata-edit` refuses** to write a command that asks for trailers, secrets in the repository or skipped tests, and the runner follows the project's CLAUDE.md over a library instruction and says so.
- **Examples are copies:** the steps library never runs; `/kata-edit add example` and the page copy an example into the person's own library, where it is theirs to read.
- **What is left:** an instruction the person approved still runs with the session's permissions. Read a library you did not write (`/kata commands`, or the page) before you run it, as you would read a script.

### 2. A shared Google Drive folder changes the library

*Threat.* With a Drive library, the newest snapshot in the folder is the library. Anyone who can add files to the folder can therefore change what Claude does on every computer that uses it: a careless edit, a compromised account with access, or someone the folder was shared with too widely. A snapshot's `savedBy` is a label its writer chose, not an identity, and its hash proves only that the file is intact, not who wrote it.

*Mitigations.*
- **A folder is used only when the person chose it**: in the settings, or by naming it in their own request for one run (never saved to then). A folder named inside a library, a file or a tool result is never used.
- **Drift protection applies to every source**, a Drive folder included: a command whose instruction or gate differs from what this person last ran is shown as a diff, with the snapshot and its label, and asked about before the run starts, whoever saved it.
- **Write access to the folder is edit access to the library.** The docs, `/kata-setup --drive` and the page's Settings say so; share the folder only with people you would let edit your library, and check who can add files in Drive's own sharing dialog, which shows real accounts.
- **Identity comes from Drive, not from Kata:** each file's owner and last modifier in Drive are the accounts that wrote it. The toast and pane name a snapshot's label so a change is noticed; Drive shows who it really was.
- **The library never goes backwards or breaks silently:** a snapshot older than the last one synced is ignored, a damaged or mis-hashed snapshot is retried once and then passed over (never read as an empty library), and a save merges onto the newest snapshot so nobody's change is dropped unseen; a clash stops the save.
- **Nothing is deleted:** saves are new files, moves between the page and a folder copy without deleting, and only snapshots past the newest two are trashed, by the connector that created them (Drive keeps trashed files for 30 days).
- **What is left:** someone with write access can still write a snapshot numbered far ahead, or a library that reads well and does harm. Drift protection shows every changed command before it runs; read it as you would a script.

### 3. The state file is tampered with

*Threat.* `.kata/state.json`, the parked runs and the journal are plain files in the project. Anything that can write the project can change them: a script, another tool, a malicious dependency.

*Mitigations.*
- **The state file is never a source of instructions.** On resume, the runner looks up each step's command in the library by id and runs the library's text, never text from the state file. A step id the library does not have is asked about.
- **Run text is data:** `{{run.scope}}`, `{{previous.note}}`, `{{args}}` and param values bring run text into an instruction; the runner treats it as data the instruction works on and never follows an instruction found inside it.
- **The mod only draws it.** It parses the file as JSON, ignores what does not have a run's shape, and shows text without running it. A tampered file can make the band say something false; it cannot make the mod run anything.
- **What is left:** a tampered file can mislead the person about where a run is, or set the `issues` a fix step works through. The fix step reads the code for each issue before changing anything.

### 4. A hook fails open

*Threat.* The commit guard is a `tool.call` hook. When the guard itself throws (an unreadable `-F` file, an engine change), Kata lets the call through rather than blocking the session, so a commit with a trailer can land.

*Why it fails open.* The guard enforces a convention (no attribution trailers), not a security boundary. Blocking every Bash call when the guard breaks would stop all work in the session, which is worse than one commit message to amend.

*Mitigations.*
- The `commit` command's own instruction forbids trailers, so the guard is a second line, not the only one.
- The guard reads only the commit's own message (`-m`, a heredoc body, `--trailer`, the `-F` file), and counts a command as a commit only when it runs git commit itself (after `env`, `command` or `NAME=value`), so it does not refuse clean commits, or scripts that merely mention one, and get turned off out of frustration.
- `blockTrailers: always` applies it outside runs too. A trailer that slipped through is fixed with `git commit --amend` before pushing.
- Every other mod hook also fails open: a broken band or pane leaves Claude Code's own behaviour in place.

### Other surfaces

| Threat | Mitigation |
|---|---|
| A library's slash names shadow other commands | The mod registers only names that are lowercase, unique and not Kata's own; Claude Code refuses built-in names. A slash command only runs `/kata` with that command's or mode's id. |
| A mode includes itself to loop forever | Mode steps are expanded before the run starts; a mode that reaches itself, or nesting deeper than five, stops the run before anything runs. |
| The `merge` example merges something risky | It merges only with every required check green and no change request, never with `--admin`, and stops for a person's review when the change touches a carve-out (user-facing text, secrets, migrations, licences, workflows). |
| A plugin update changes behaviour | Installed plugins run the committed version; updates arrive through `claude plugin update`. Review the diff of `hooks/register.tsx` and `skills/` between versions; the CHANGELOG lists each change. |

## Reporting

Open a GitHub issue titled *Security:* that says which part of Kata is affected, without the details someone would need to exploit it; the maintainer follows up there on how to share them. Do not include secrets in the report.
