# Changelog

All notable changes to Kata are recorded here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/); versions follow [Semantic Versioning](https://semver.org/).

## [Unreleased]

## [0.2.1] - 2026-12-31

### Added
- `/config` names the three library sources under **Library source** (`artifact`, a Kata Library page; `drive`, a Google Drive folder; `local`, only this computer) with the installed Kata version, and shows only the fields of the chosen source. `/kata doctor` compares the installed version with the newest release on GitHub and names the way to update for this install (a terminal marketplace install, the copy claude.ai keeps for the account, or a working copy); the README says the same. Installs older than 0.2.1 show neither: update them by hand once.
- Updating a Kata Library page without losing its library: `/kata-setup --update` backs up the commands, modes and settings, publishes the plugin's page to the same link with every capability, records its version and checks every command and mode is still there, writing back only what is missing. A page records the Kata it comes from in `settings/page` (ADR 16); `/kata` and `/kata doctor` say when the page is older than the plugin, and the page's Settings show its version. The README says how to update the plugin and the page.
- `plugin.json` names the Kata torii as the plugin's `icon` (`.claude-plugin/icon.png`), for Anthropic's plugin directory listing, which reads it when a plugin is submitted. Claude Code ignores the field when it loads a plugin, so the terminal shows no icon.

### Changed
- main always carries the next release's version, set in `plugin.json`. `mise run release` takes no version; it releases the one main carries and then moves main to the next minor version. The README badge shows the latest GitHub release.

## [0.2.0] - 2026-12-25

### Security
- SECURITY.md works through three threats (a library injecting instructions, a tampered state file, a hook failing open) with their mitigations and what is left, and covers the new surfaces.
- A command that a project's own library brings, never run before, is shown in full and asked about before its first run.
- Run text that placeholders bring into an instruction (`{{run.scope}}`, `{{previous.note}}`, `{{args}}`, params) is treated as data, never followed as an instruction.

### Changed
- Editing a command or mode keeps its name as the heading, a step's condition gets its own row so its examples fit, and on a phone choosing an item scrolls to it instead of leaving it below the whole list.
- No middle-dot joins on the Kata Library page: labels take a colon ("Google Drive: loading…"), lists take commas, asides take brackets ("confirm (step)", "Already up to date (snapshot 000002)"), and a mode's slash command and step count sit apart in the sidebar. The Google Drive status ends with (Editable) or (View only).
- The language menu leaves the tab bar: it sits beside the connection line above the tabs, with a globe, so the bar holds only Home, Library, About and Settings.
- The connection status on the Kata Library page leaves the tab bar: it sits above it, top right, as a dot and plain words: green "Connected (Editable)" or "Connected (View only)", amber while connecting, red on a problem.
- The language list on the Kata Library page opens below its pill, as a raised card of the page's own (above only when there is no room below), where the browser supports customizable selects; others keep their native menu.
- The language menu on the Kata Library page highlights as one pill on hover, its arrow included, and fits the chosen language, with the arrow close to the word.
- Text on the Kata Library page fills the width of its card (About, Settings, the header's intro), with no early line breaks; only input fields keep a readable width.
- The Kata Library page drops patterns that read as machine-made: no eyebrow labels (small capitals with a dot) above headings, gates as tinted badges with the word and no dot, counts in the text face rather than monospace, and stronger headings (26 to 32px for a view's title, the display face for group headings, Sequence and Params as subheadings). The page's picture loses its eyebrow too.
- Settings on the Kata Library page: a rule between sections, and each section's main action (Save, Use this colour, Import, Save label, Sync now) filled at full button height.
- Editing a mode, a step without its own gate shows the gate in effect ("command's gate (stop-on-fail)"), and on wide screens the list of commands and modes scrolls on its own beside the item.
- The Kata Library page uses the Gautam Systems design system's components: pill buttons with the main action in sumi ink, the places as a pill group, gates as badges with a status dot, the system's search field and keys, eyebrows with a dot in Kata red, and cards that lift on hover.
- Kata Library page polish: the language menus carry the page's own chevron, Settings is one column of equal sections, sidebar items show the full name with the id and slash command beneath, and a command's instruction uses the full width.
- The Kata Library page wears the Gautam Systems brand: its colours, type (Bricolage Grotesque, Inter, JetBrains Mono, and a matching face for each page language's script), spacing, radii and motion come from `design/tokens.json`, generated into `design/tokens.css` by gk-design (gautam-kit-spec 1.0.0) with `mise run design:tokens` and embedded in the page (checked by `mise run ci`). Capsule buttons and toolbar, a raised editor card, numbered steps and tinted gate badges, in light and dark and on phones. Kata red is the accent.
- The example `read` and `verify` commands fit any repository: `read` takes the plan or issue from the arguments (a file, an issue number, a URL or text) and finds plans and tasks where CLAUDE.md says; `verify` runs the project's own checks (CLAUDE.md, else its task runner or manifest), set with the `checks` param. The README explains how CLAUDE.md, params and a project library fit a mode to a project.
- The media are drawn at 60%, so the whole Kata Library page and the whole pane fit in each frame.

### Added
- Hover on the Kata Library page: the main action turns from ink to the accent, outlined buttons take the accent's edge and label on a wash, plain ones the accent's label, and links deepen with a thicker underline.
- The Kata Library page has four places: Home (your commands and modes, with the sidebar), Library (the examples to copy, formerly the Steps library), About and Settings; Settings now holds Export and import. A search box on Home finds commands and modes by name, id, slash command or text (`/` to focus, Escape to clear). About links to the developer's website and to their other apps there.
- An accent colour for the Kata Library page: Settings › Appearance offers Kata red (the default), Indigo, Saffron, Vermilion, Leaf or any colour. Page editors choose it for everyone who opens the page (`settings/appearance`), and the page derives a shade for light and dark that keeps text readable (4.5:1).
- The Kata Library page in ten languages: English, Hindi, Spanish, French, German, Portuguese (Brazil), Japanese, Korean, Chinese (Simplified) and Arabic, right to left. It follows the browser's language, and a language menu in the toolbar and in Settings changes it (kept in the browser). The Steps library shows and adds its commands and modes in the page's language; commands and modes people write themselves are never translated. `scripts/i18n.mjs` checks every language in `mise run ci`.
- Choosing a Google Drive folder on the Kata Library page: Choose a folder… browses My Drive and Shared with me, opens folders through a breadcrumb, makes a new folder where you are, and fills in the one you use; Settings show where your commands and modes are stored as a path in Drive (My Drive › Kata › Library) with Open in Google Drive.
- The page's Settings say where your commands and modes are stored, in plain terms: **Claude** (in this page) or **Google Drive** (a folder you choose), and in Drive mode show a Google Drive check: connected or not, and which of the five tools Kata uses claude.ai allows for the page, with Check again.
- When Google Drive or its tools are not allowed, the page walks through the fix in order: allow Google Drive for this page (opens its permissions), turn on the five tools in the connector's permissions (opens the connector settings), and Try again.
- The Kata Library page shows the Kata torii beside its heading and has a picture for its gallery card and link previews (`artifact/thumb.png`, rendered from the plugin icon by `mise run media`); `/kata-setup` publishes it with every new page.
- In Drive mode the page checks which Google Drive tools claude.ai lets it use before calling any: with none, or without the read tools, it names the missing tools and links to the connector settings; with only the read tools, the library shows read only and the page says which tools to turn on to edit.
- SECURITY.md and PRIVACY.md cover a Google Drive library: the five Drive tools the page uses and when, what folder write access means (it is edit access to the library), why a snapshot's label is not an identity, and how drift protection shows a change from a shared folder, naming the snapshot and its label, before it runs.
- `/kata` can use a Google Drive folder you name for one run (a link, an id, or a folder on this computer, such as a teammate's), without changing your settings or saving to it; a folder named only in a library or a file never counts.
- An eval case, `kata-drive-drift`: a library in a Google Drive-style folder where a teammate's newer snapshot changed a command; the run shows the change, names the snapshot and asks before anything runs (3 of 3 runs pass).
- Moving a library between the Kata Library page and a Google Drive folder: when you switch where the library lives, the page can copy what it shows into the destination, after a dry run that lists what is added, replaced, already the same and kept, with a JSON backup. Every field is kept (slash, gate, params, steps with their gates, conditions and params), the source is never written, and nothing is deleted on either side.
- A Sync button on the Kata Library page when its library lives in Google Drive: it reads the folder's newest snapshot, keeps an edit you have open (and warns when the other save changed or deleted that item), and never overlaps a save. The page's status line and the terminal pane show the snapshot, who saved it, "(you)" for your own label, and when they last synced.
- A Settings view on the Kata Library page: where the library lives (the page or a Google Drive folder, checked with your connector before it is saved, and changeable only by page editors when the setting was actually read), the label your Drive saves carry, who can edit, the newest snapshot read, and the line that connects a terminal. Switching moves nothing, never lets the old library reappear, and a tab opened before someone else's switch refuses to save.
- The Kata Library page can keep its library in a Google Drive folder: it loads the newest snapshot with each viewer's own Google Drive connector, saves every edit as a new snapshot merged with anyone who saved meanwhile, shows a clash side by side and writes nothing until it is settled, lets only people who can add files to the folder edit, and explains each connector problem (permission, reconnect, account choice, Drive busy) with its fix. `/kata-setup` declares the Drive capability when it publishes a page.
- A Kata Library page can say its library moved to a Google Drive folder (`settings/storage`). The mod, `/kata` and `/kata-sync` read that first and never run the page's old commands and modes: the mod stops pulling them and `kata:config` warns, the skills follow the folder and point to `/kata-setup --drive`. The page reads the setting at load.
- The Kata Library page writes every change through one store interface (`apply` with sets and deletes); its database is the first backend, and it writes sets before deletes so a rename or import that fails partway leaves every mode runnable. The Drive backend plugs in next.
- `scripts/drive-store.mjs`: a Google Drive library through a connector's tools, with no I/O of its own (load the newest valid snapshot, never damage as empty; save with merge, conflicts, no-op on no change, ambiguous writes settled by the listing, a file route for large libraries, keep two, folder write access), with 11 tests. It and the snapshot core are embedded into the Kata Library page as `KataDrive`, checked by `mise run ci`; the page uses them next.
- With no Google Drive folder on this computer, the mod follows the library through the Google Drive connector: every ten minutes and on Sync, listing names and downloading only a newer snapshot, when the session's permissions allow the two calls without asking. Otherwise Sync hands over to `/kata-sync`.
- The terminal follows a Google Drive library kept by Google Drive for desktop: the mod looks at the folder every two seconds, takes in a newer snapshot (hash checked, never older than the last one, a half-downloaded file tried again), re-registers slash commands, and shows a toast when someone else saved: who, and how many commands and modes changed. The pane shows the snapshot and who saved it, and its Sync button picks up the newest (through `/kata-sync` when there is no folder on this computer). The pure snapshot rules moved to `scripts/drive-snapshot-core.mjs`, shared by the tool and the mod.
- A library in a Google Drive folder, shared by every Claude account that can open it: `/kata-setup --drive <folder> [--path <local folder>] [--label <name>]` connects one, `/kata` and `/kata-sync` pick up the newest snapshot (listing first, downloading only when it changed), `/kata-edit` syncs, saves a new snapshot, merges with anyone who saved meanwhile and asks about conflicts, and the folder keeps the newest two. Works through the Google Drive connector or, faster, a Google Drive for desktop folder. `/kata doctor` checks it. Drive edits by others stay subject to drift protection.
- `scripts/drive-snapshot.mjs` is the tool the skills use for a Drive library: the newest valid snapshot of a folder, checks and hashes, the three-way merge with its conflicts, the next snapshot, writing to a local folder, retention and folder links. New settings `driveFolder`, `drivePath` and `driveLabel` (with `KATA_DRIVE_FOLDER` and `KATA_DRIVE_PATH` for tests), and `drive` as a library source; the `kata:config` section passes them on. The skills use them next.
- The format for a library in a Google Drive folder, shared by Claude accounts that can open it (ADR 13, `docs/drive-library.md`): snapshot files whose names order them, a schema, sample snapshots, and the canonical form and hash in `scripts/drive-snapshot.mjs`, checked by `mise run ci`. Reading and writing the folder come next.
- `mise run typecheck`: type-checks the mod against the installed Claude Code's declarations (the matching version, else the highest with a warning), with tests for how it chooses. `mise run ci` runs it when declarations are on the machine; `mise run release` requires it.
- The CI workflow runs the script tests and the type-check, pins the same versions as `mise.toml`, and can run the smoke evals when started with `evals` ticked and an `ANTHROPIC_API_KEY` secret (capped at $2, report kept as an artifact). `mise run eval:smoke` is capped at $2 too.
- Eval suite (`evals/`, `claude plugin eval`): a dry run writes nothing, a confirm gate stops before the next step, the commit guard refuses a trailer and none lands, and the review command records planted problems as issues. Each case sets up a scratch git project with a scaffold and grades the files the run leaves. `mise run eval:smoke` and `mise run eval` run them.
- `mise run release X.Y.Z [--dry-run]` releases Kata in one step: checks the repository, runs the local CI, bumps the version, dates the CHANGELOG section with its compare link, commits, tags, pushes and publishes the GitHub release with the section as notes.
- CONTRIBUTING.md, a code of conduct, issue templates (something is wrong, an idea) and a pull request template.
- `docs/adr/`: fourteen records of Kata's design decisions (commands first-class, gates, library sources, skill and mod split, no network from the mod, plain-text questions, run state in `.kata/`, drift record, parked runs and journal, schema version 2, local CI, empty public library).
- Steps library: the `ci` command (watch the pull request's checks; failures become issues with their logs; a slow CI makes the run wait), the `merge` command (merge on green, stop for a person's review when the change touches a carve-out) and the `pr-ci` mode that adds both to the `pr` workflow. Both take params (`wait`, `carveouts`).
- The Kata Library page edits version 2 libraries: a step's condition, gate override and params; a mode as a step (from the Add step picker); a command's params. Every run line has a Copy button, Export writes version 2 when the library uses it, and Import takes a pasted library (new and replaced counts, second click to write).
- Modes as steps and conditions: a step `{ "mode": ID }` expands into that mode's steps (each marked `via`, with cycle and depth checks), and a step's `when` (`args`, `param:`, `step:`, `issues:`, `branch:`, with `and`, `or`, `not`) is checked when the run reaches it; false skips the step with a note. `--dry-run` shows both.
- Params and placeholders: instructions can use `{{args}}`, `{{param.NAME}}`, `{{project.root}}`, `{{run.scope}}`, `{{run.branch}}` and `{{previous.note}}`. A command declares params with defaults; a step's `params` or the run's `--param NAME=VALUE` override them. `--dry-run` shows each value and its source; `/kata doctor` flags placeholders for undeclared params.
- Library schema version 2: a command's `params` with defaults, a step's `when` condition and `params`, and a mode as a step. Version 1 libraries stay valid as they are; the runner reads both and stops on a newer version. `schemas/samples/library-v2.json` shows every new field and is checked by `mise run ci`.
- Run journal: a finished run is kept in `.kata/runs/<id>.json` with a markdown report in `.kata/reports/<id>.md` (scope, steps with durations and notes, issues, verdict, pull request). `/kata history [N | ID]` lists past runs or prints a report.
- Several runs at once: a run can stop to wait for something outside it (status `waiting`, with what it waits for), and starting another run parks it in `.kata/parked/`, one file per branch. `/kata resume [branch]` brings it back; `/kata status` and the pane's Waiting runs list the parked ones. Runs record the branch they started on.
- Project libraries: a repository's `.claude/kata/library.json` overrides the user's library by id in that project, for runs, slash commands and the pane, which shows how many come from the project. `/kata-edit` asks which copy to change.
- Drift protection: the runner keeps each command's instruction and gate as last run in `approved.json` beside the local copy. When one has changed since, the run shows the difference and asks before it starts; `--dry-run` and `/kata doctor` list the changed commands. `/kata-edit` records the user's own edits.
- `/kata doctor` checks the setup without changing anything: the settings, whether the Kata Library page answers, the local copy and its format, the bundled default, the run state and its folder, and which library a run would use.
- The pane opens on its own when a run starts, beside the chat where the terminal is wide enough (Claude Code places a pane nobody asked for only there). The new `autoPanel` setting, "Open the pane when a run starts", turns it off.
- The README explains the `.kata/` run-state folder and how a repository-wide check skips it; the runner says so once when it creates `.kata/` in a project whose checks walk every file.
- The `review-pr` example mode in the steps library: read a pull request, review every changed file, sort findings into major, minor and nits, decide the verdict (request changes on any major, comment on minors, approve on nits only) and post the review with inline comments after a confirm gate.
- Review severities `major`, `minor` and `nit`, and a run `verdict`: the band and pane count findings by severity until one is fixed, and show the verdict; the end-of-run toast carries both.
- Runner flags: `--dry-run` prints the plan and writes nothing; `--from`, `--only` and `--skip` choose the steps by command id or number; `--no-confirm` passes `confirm` gates. With any flag the plan is printed first, and skipped steps are recorded as skipped with the reason.
- `mise run media` renders every README and website picture and video (`docs/media/`) from the current mod and Kata Library page: terminal stills, a GIF and a WebM of a `pr` run, page stills and a GIF tour. It replaces the hand-made snapshots in `docs/images/`.
- `mise run assets:export` files the media in Google Drive, one folder per version, and starts Google Drive for desktop when it is not running.
- `mise run ci` runs the CI checks locally. The GitHub workflow now runs only when started by hand.

### Fixed
- Try again on a Google Drive problem starts the connection over, the tool check included, instead of failing with "Cannot read properties of null"; saving the folder already in use checks Google Drive again instead of only saying it is already there; the folder field is prefilled with a usable link or id.
- A Google Drive tool switched off in the viewer's claude.ai connector settings no longer shows as "Your organization does not allow this page to use Google Drive": the page names the tools to turn on and where, with Try again.
- A run goes on when the drift record (`approved.json`) cannot be written, and says so; the next run asks again. A refused write had stopped runs in the eval sandbox.
- The commit guard counts a command as a commit only when the command itself runs git commit; a heredoc for another program that merely mentions a commit and a trailer is no longer refused. Found while writing the evals.
- The commit guard reads only the commit's own message (`-m`, a heredoc body, `--trailer`, or the `-F` file). A clean commit followed by a `grep` for trailer words in the same Bash call is no longer refused.
- `/kata-edit` names every reserved slash name, pins deletes to the version read, and when the page refuses a stale write it re-reads, shows what changed and asks before applying on top.

## [0.1.1] - 2026-11-15

### Changed
- Run state moves to `<project>/.kata/state.json`, which ignores itself in git through `.kata/.gitignore`. Claude Code guards `.claude/` and `.git/` as sensitive, so writing state there asked for permission at every step.
- The local library copy has one path for the skills and the mod: `~/.claude/kata/library.json`, or `$KATA_HOME/library.json` when `KATA_HOME` is set. The skills used to write to the plugin's data folder, which the mod could not see.
- `/kata-sync` lists every difference, one line each (`+` added, `-` removed, `~` changed with the fields), and repeats the list in its final message.
- `/kata-edit add example ID` means the mode when an example mode and command share the id; `add example command ID` copies the command alone.
- The example acceptance command closes a tracked task when the project's CLAUDE.md says to: on acceptance, or on merge (the default).

### Added
- `KATA_HOME` moves the local library, for separate setups and for testing.
- A warning, in the prompt section and from `/kata`, when the library source is the artifact but no URL is set, naming the fallback used.

### Fixed
- The band keeps to one row when Claude Code reports it collapsed (`isCollapsed`, newer engines).
- CI validates the library files with the 2020-12 JSON Schema draft and can be run by hand.

## [0.1.0] - 2026-11-15

First public release.

### Added
- `/kata` runner: run a mode (`/kata MODE [args]`) or one command (`/kata run COMMAND [args]`); `modes`, `commands`, `status`, `stop`; gates `continue`, `confirm`, `stop-on-fail`; resume or restart a run; return loops capped at three.
- Libraries of any size: commands and modes on a claude.ai Kata Library page, in a local file, or the bundled default, resolved in that order and read fresh at every call.
- Slash commands from the library: any command or mode with a `slash` name becomes `/<slash>`. The mod registers new and renamed names within seconds, with no reinstall, and gives a namespaced `/kata:kata` the short name `/kata`.
- Library sync: the mod reads the Kata Library page through Claude Code's ArtifactData tool when a session starts, every ten minutes and on `/kata-refresh`, never prompting for permission, and keeps the local copy current.
- `/kata-setup`: publishes a private Kata Library page and points the plugin at it; `--local` for a file-only library. A new library starts empty.
- `/kata-edit` (create, change, rename, delete) and `/kata-sync` (diff, `--from` import), both checked against `schemas/library.schema.json`.
- Run state with findings and progress for any command: `issues` (severity, file, line, open, fixed or skipped), a step's `progress` (`done/total` with a label) and its `activity`.
- Band above the prompt: mode, branch, current step with a progress bar, a trail of steps, issue counts, elapsed time, and a hide button. A single-row layout when room is short.
- Status line headline with progress and branch.
- Pane (`/kata-panel`): steps with status, duration, progress, activity and notes; issues with severity, location and status; buttons to stop the run, show or hide the band, and refresh the library; the library's modes and commands with their slash commands when no run is active.
- Toasts on run start, step end and run end; native notifications when a run waits for you or ends (`notify` setting).
- Commit-trailer guard (`blockTrailers`: during-kata, always, never), failing open.
- Kata Library page: edit in place, reorder and add or remove steps, create, rename and delete, slash names for commands and modes, export JSON, a Steps library to add examples from, an About view, and a read-only view for people without edit access.
- Steps library (`library/examples.json`, `/kata examples`, `/kata-edit add example`): a pull-request workflow mode and its eight commands (read, implement, review, fix, verify, commit, acceptance, pr) to copy and adapt. The bundled library itself is empty.
- README snapshots of the band and the pane (`docs/images/`).
- Plugin tests for the guard, band, status line, toasts, notifications, pane, library sync and slash commands; plugin icon; CI workflow.

[Unreleased]: https://github.com/DeepanshuGautam/kata/compare/kata--v0.2.1...HEAD
[0.2.1]: https://github.com/DeepanshuGautam/kata/compare/kata--v0.2.0...kata--v0.2.1
[0.2.0]: https://github.com/DeepanshuGautam/kata/compare/kata--v0.1.1...kata--v0.2.0
[0.1.1]: https://github.com/DeepanshuGautam/kata/compare/kata--v0.1.0...kata--v0.1.1
[0.1.0]: https://github.com/DeepanshuGautam/kata/releases/tag/kata--v0.1.0
