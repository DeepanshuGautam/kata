<div align="center">
<a href="#installation"><img src=".claude-plugin/icon.png" width="180" height="180" alt="Kata"/></a>

<h2>Kata</h2>
<p>Practised sequences for Claude Code. Write each step once as a command, chain commands into modes, run a whole mode or a single step with its own slash command, and watch every run live.</p>

<a href="#installation"><img src="https://img.shields.io/badge/Install-Claude%20Code%20plugin-D97757?style=for-the-badge" alt="Install the Claude Code plugin"/></a><br/>

<sub>
<b>Claude Code:</b> <code>/plugin install kata --marketplace DeepanshuGautam/kata</code><br/>
<b>claude.ai and the desktop app:</b> Customize → Plugins → Add marketplace → <code>DeepanshuGautam/kata</code><br/>
Latest: <a href="https://github.com/DeepanshuGautam/kata/releases/tag/kata--v0.1.1">Kata 0.1.1</a> (0.2.0 in progress) |
<a href="CHANGELOG.md">Changelog</a> |
<a href="https://github.com/DeepanshuGautam/kata/releases">All releases</a>
</sub>

<br/><br/>

<a href="https://github.com/DeepanshuGautam/kata/releases"><img src="https://img.shields.io/github/v/release/DeepanshuGautam/kata?display_name=release&label=release&style=flat&color=blue" alt="Version"/></a> <a href="https://docs.claude.com/en/docs/claude-code/plugins"><img src="https://img.shields.io/badge/platform-Claude%20Code-blue.svg?style=flat" alt="Platform: Claude Code"/></a> <a href="LICENSE"><img src="https://img.shields.io/github/license/DeepanshuGautam/kata?style=flat&color=blue" alt="License: MIT"/></a> <a href="PRIVACY.md"><img src="https://img.shields.io/badge/telemetry-none-blue.svg?style=flat" alt="No telemetry"/></a>

</div>

<hr/>

> [!IMPORTANT]
> **Kata gives Claude the instructions in your library.** A library someone shares with you is like code someone else wrote: read its commands before you run them. Kata has no server and sends nothing anywhere; see [What Kata runs, reads, writes and sends](#what-kata-runs-reads-writes-and-sends).

## About Kata

In martial arts a *kata* is a sequence of moves you drill until it runs on its own. **Kata** does the same for the work you repeat with Claude. You write each step once as a **command**, chain commands into **modes**, and run them from any terminal session: a **whole mode** or a **single step**, each with **its own slash command**.

While a run goes, Kata shows where it is: the **current step**, the **issues** a review found and how many are fixed, the **branch**, and every step's outcome, in a **band above the prompt**, the **status line** and a **pane** beside the chat. Your commands and modes live on a private **Kata Library page** on claude.ai that every session reads, so an edit there reaches every terminal.

<div align="center">
<img src="docs/media/terminal-run.gif" width="900" alt="A /kata pr run in Claude Code: the band above the prompt and the pane beside it follow the run from reading the plan, through a review that finds 4 issues and fixes them, to the pull request"/>
</div>

## Key Features

- :new: **[PR review mode](#a-second-example-reviewing-a-pull-request):** Review someone else's pull request, sort every finding into major, minor or nit, and end with the right verdict: request changes on any major, comment on minors, approve on nits only. The band counts findings by severity. _(0.2.0)_
- :new: **[Runner flags](#flags-for-a-mode):** `--dry-run` prints the plan and runs nothing; `--from`, `--only` and `--skip` choose the steps; `--no-confirm` passes confirm gates. _(0.2.0)_
- **[Your own commands and modes](#commands-modes-and-slash-commands):** Write any number of steps as plain instructions and chain them into modes for releases, docs passes, migrations, triage or anything you repeat.
- **[A slash command for every step](#commands-modes-and-slash-commands):** Give a command or mode a slash name and it becomes `/your-name`, registered within seconds, with nothing to reinstall.
- **[Gates](#commands-modes-and-slash-commands):** Decide what happens after each step: go on, pause and ask you, or end the run when the step fails.
- **[Live view of every run](#watching-a-run):** A band above the prompt with the step, its progress bar and a trail of steps; a status line; a pane with every step, issue and note; toasts and a native notification when a run waits for you.
- **[Issues found and fixed](#watching-a-run):** Review steps record each issue with severity, file and line; fix steps count fixed out of found, in the band and the pane.
- **[The Kata Library page](#the-kata-library-page):** Edit commands and modes on a private claude.ai page: reorder steps, rename, set slash names, export JSON, share with your team.
- **[Steps library](#showcase-a-pull-request-workflow):** Start from worked examples, such as the eight-step pull-request workflow, and copy them into your library with one click.
- **[Commit guard](#what-kata-runs-reads-writes-and-sends):** During a run, a commit whose message carries `Co-Authored-By`, `Generated with` or `Signed-off-by` is refused. Set it to always or never.
- **[Offline library](#where-your-library-lives):** Your library is also kept as a local file, used when the page can't be reached, or as your only library.
- **[Nothing sent anywhere](#what-kata-runs-reads-writes-and-sends):** No server, no telemetry, no compiled code. The mod is readable TypeScript.

## Installation

### Claude Code

In a Claude Code session:

```
/plugin install kata --marketplace DeepanshuGautam/kata
```

Answer `y` to add the marketplace, then pick a scope. From a shell:

```bash
claude plugin install kata --marketplace DeepanshuGautam/kata
```

### claude.ai and the Claude desktop app

Customize → Plugins → Add → **Add marketplace** → `DeepanshuGautam/kata`, then add **Kata**. It syncs into every Claude Code session signed in with the same account.

### Updating Kata

How Kata updates depends on how you installed it; `/kata doctor` says which version you have, whether a newer one is out, and which of these applies:

- **From the marketplace in a terminal** (`kata@kata-dojo`): `claude plugin update kata@kata-dojo` in a shell, then restart Claude Code.
- **Through claude.ai** (Customize → Plugins, shown as `kata@synced`): claude.ai keeps the copy for your account and every Claude Code session takes it at start. Update Kata there, or remove it and add it again from the `DeepanshuGautam/kata` marketplace; the next session picks it up.
- **From source** (`claude --plugin-dir`): `git pull` in your checkout.

`/config` shows the installed version under **Library source**, beside its three choices: `artifact` (a Kata Library page on claude.ai), `drive` (a Google Drive folder) and `local` (only this computer). It shows the fields of the source you choose.

Your Kata Library page is a page you published once, so updating the plugin leaves it as it was. When the page is older than the plugin, `/kata` and `/kata doctor` say so; bring it up to date with:

```
/kata-setup --update
```

It backs up your commands and modes to `~/.claude/kata/backups/`, publishes the new page to the same link, and checks every command and mode is still there. Your library lives in the page's database, apart from the page itself, so it stays; the page's Settings then show its version. You need edit access to the page.

### From source

```bash
git clone https://github.com/DeepanshuGautam/kata.git
claude --plugin-dir kata
```

## Using Kata

A new install starts with an empty library: yours to fill.

```
/kata-setup                      your own private Kata Library page on claude.ai, connected
/kata examples                   the steps library: example commands and modes to copy
/kata-edit add example pr        copy the pull-request workflow below into your library
/kata modes                      the modes you can run
/kata pr "add a logging package" run a mode
/kata-review                     run one step on its own, by its slash command
/kata-panel                      open the live pane
```

Plugin skills are namespaced, so `/kata` is also `/kata:kata`. The Kata mod registers the short name for you.

For help or to report a problem, open an [issue](https://github.com/DeepanshuGautam/kata/issues).

### Commands, modes and slash commands

A **command** is one instruction Claude carries out, written as an order: "Review the whole change yourself…". It has a title, a gate and an optional slash name.

A **mode** is an ordered list of commands, such as `pr`: read → implement → review → fix → verify → commit → acceptance → pr. One command can sit in many modes, and an edit to it reaches all of them.

**Gates** decide what happens after a step: `continue` goes on, `confirm` pauses and asks you first, and `stop-on-fail` ends the run when the step fails.

**Slash commands**: give any command or mode a `slash` name and the mod registers it. `/kata-review the logging package` runs `/kata run review the logging package`, and a mode's slash name runs the whole mode. A library can hold any number of commands and modes.

### Showcase: a pull-request workflow

This is the workflow Kata was built for, and it ships in the **steps library** (`library/examples.json`) for you to copy and adapt. It is not in your library until you add it.

| Step | Command | Slash | Gate | What Claude does |
|---|---|---|---|---|
| 1 | `read` | `/kata-read` | continue | Reads CLAUDE.md, the plan or issue you name (a file, an issue number, a URL or plain text) and any tasks CLAUDE.md points to, then writes a scope statement with acceptance criteria |
| 2 | `implement` | `/kata-implement` | continue | Implements only the scope, with tests, and asks before touching anything outside it |
| 3 | `review` | `/kata-review` | continue | Reviews the whole diff itself and records every issue with severity, file and line |
| 4 | `fix` | `/kata-fix` | confirm | Fixes each open issue, counting fixed out of found, and asks you in plain text when a decision is needed |
| 5 | `verify` | `/kata-verify` | stop-on-fail | Runs the project's own checks (from CLAUDE.md, else its task runner or manifest) until they pass, or stops the run. Set them with `--param checks="npm test"` |
| 6 | `commit` | `/kata-commit` | continue | Commits only the scoped files, Conventional Commits, no trailers |
| 7 | `acceptance` | `/kata-acceptance` | continue | Checks every criterion with evidence and loops back to implement for anything unmet |
| 8 | `pr` | `/kata-pr` | continue | Opens the pull request with Summary, Description, Testing and Checklist |

Run it as `/kata pr "1.0 PR 3 logging package"`, or any single step by its slash command. While it runs, the band and the pane show where it is: see [Watching a run](#watching-a-run).

#### A second example: reviewing a pull request

`review-pr` reviews someone else's pull request and ends with the right verdict. Copy it with `/kata-edit add example review-pr`, then run `/kata review-pr 42`.

| Step | Command | Slash | Gate | What Claude does |
|---|---|---|---|---|
| 1 | `pr-read` | `/kata-pr-read` | stop-on-fail | Reads the pull request, its diff, CI status, linked issue and your CLAUDE.md, and any earlier review of it |
| 2 | `pr-review` | `/kata-pr-review` | continue | Reads every changed file in full and records each finding as **major** (blocks the merge), **minor** or **nit**, with file and line |
| 3 | `pr-verdict` | `/kata-pr-verdict` | confirm | Any major: request changes. Minors only: comment. Only nits or nothing: approve. Drafts the review with inline comments and waits for your yes |
| 4 | `pr-post` | `/kata-pr-post` | continue | Posts the review with its inline comments in one call; on your own PR, as a comment |

While it runs, the band counts the findings (`◆ 2 major · 1 minor · 3 nits`) and shows the verdict. `/kata review-pr 42 --skip pr-post` drafts the review without posting it. Run it again after new commits and it marks earlier findings fixed and looks only at the new code.

#### A third example: from pull request to merge

`pr-ci` runs the eight `pr` steps, then waits for CI and merges. Copy it with `/kata-edit add example pr-ci`, then run `/kata pr-ci "1.0 PR 3 logging package"`.

| Step | Command | Slash | Gate | What Claude does |
|---|---|---|---|---|
| 1–8 | `read` … `pr` | | | The `pr` workflow above |
| 9 | `ci` | `/kata-ci` | stop-on-fail | Watches the pull request's checks for up to `{{param.wait}}` minutes (20). A failure becomes an issue with its log lines. Still running: the run *waits* instead of blocking the session, and `/kata resume` picks it up |
| 10 | `merge` | `/kata-merge` | confirm | Merges on green with a clean merge state, then pulls the base branch. When the change touches a carve-out (`{{param.carveouts}}`: user-facing text, secrets, migrations, licences, workflows) it stops for a person's review instead |

Both commands take params, so a project can set its own wait or carve-outs: `--param wait=45`, or a step's `params` in its own copy of the mode.

#### Fitting a mode to your project

The examples are written to work in any repository. Three ways to tune one, from lightest to heaviest:

1. **CLAUDE.md wins.** The runner follows your project's CLAUDE.md over a library instruction and says so. Write "Checks: `mise run ci`", "Plans live in `docs/plans/`" or "Close the tracked task on merge" there, and every command picks it up.
2. **Params.** `verify` takes `checks`, `ci` takes `wait`, `merge` takes `carveouts`: set them for one run (`--param checks="pnpm test"`) or on a step of your copy of the mode.
3. **A project library.** Commit `.claude/kata/library.json` with your own `verify` (or any command or mode), and it replaces yours by id in that repository only.

Build your own the same way: a docs pass, a release, a migration, a bug triage. Each command is one instruction written as an order, and each mode is the order you run them in.

### Where your library lives

| Source | When it is used |
|---|---|
| **Kata Library page** (claude.ai artifact) | When the library source is `artifact` and a page URL is set. `/kata-setup` makes one for you. Edit commands and modes there: reorder steps, add a mode as a step, give a step a condition, gate or params, declare a command's params, rename, set slash names, copy a run line, export and import JSON. |
| **Google Drive folder** | When the library source is `drive`. Everyone whose Claude account can open the folder shares one library: `/kata-setup --drive <folder link>` connects it, `/kata-sync` picks up the newest, `/kata-edit` saves a new snapshot and merges with anyone who saved meanwhile. See [docs/drive-library.md](docs/drive-library.md). |
| **Local file** `~/.claude/kata/library.json` (or `$KATA_HOME/library.json`) | The offline copy of the page, or your only library when the source is `local`. Edit it with `/kata-edit` or by hand. |
| **Bundled** `library/default.json` | Empty: a fresh install, until either of the above exists. |

The page also has a **Steps library**, where you add example commands and modes with one click, and an **About** view.

Edits on the page reach your terminal sessions when a session starts, every ten minutes, on `/kata-refresh`, and at every `/kata` call. A new or renamed slash command is registered within seconds of that, with nothing to reinstall. `/kata-sync` pulls the page with a diff, and `/kata-sync --from file.json` imports an export.

**A project's own library.** A repository can commit `.claude/kata/library.json` (the same format as the local file). In that project, its commands and modes replace yours with the same id and add new ones, so a project can tune `verify` to its own checks, or bring a mode only it needs, without touching your library. The pane shows how many come from the project.

Share the page with your team, and everyone with the plugin runs the same steps. Only people with edit access can change it.

**Drift protection.** Kata keeps what each command said when you last ran it in `approved.json`, beside the local copy. When a command's instruction or gate has changed since, on the page or anywhere else, the next run shows you the difference and asks before it starts, so a shared library can't quietly change what Claude does. Commands you change with `/kata-edit` are recorded as you write them. `/kata doctor` lists any that changed.

### Settings (`/config` → Kata)

| Setting | Default | Meaning |
|---|---|---|
| Library source | artifact | `artifact`, `drive` or `local` |
| Kata Library artifact URL | empty | the page holding your commands and modes (`/kata-setup` fills it in) |
| Google Drive folder | empty | the folder holding a shared library, its link or id (`/kata-setup --drive` fills it in) |
| Google Drive folder on this computer | empty | where Google Drive for desktop keeps that folder; Kata then reads and writes the files directly, faster than the connector |
| Label on your saves | empty | a name such as a machine name on the snapshots you save; never an email address |
| Block commit trailers | during-kata | `during-kata`, `always`, `never` |
| Show the run band | on | the band above the prompt during a run |
| Notify when a run waits or ends | on | native notifications through your terminal |
| Open the pane when a run starts | on | opens the pane beside the chat when a run starts, where the terminal is wide enough for a side pane; elsewhere use `/kata-panel` |

### Commands

| Command | What it does |
|---|---|
| `/kata MODE [args]` | Run a mode |
| `/kata run COMMAND [args]` | Run one command |
| `/kata modes`, `/kata commands` | List the library |
| `/kata examples` | Browse the steps library |
| `/kata status`, `/kata stop` | Show or end the current run, and list the runs waiting in `.kata/parked/` |
| `/kata resume [branch]` | Bring back a parked run, such as one that waited for CI, and continue it |
| `/kata history [N \| ID]` | List past runs (mode, args, branch, status, duration, issues fixed), or print one run's report |
| `/kata doctor` | Check the setup: settings, the Kata Library page, the local copy and its format, the run state, and which library a run would use |
| `/kata-setup [URL] [--local] [--drive FOLDER]` | Create or connect your Kata Library page, or a Google Drive folder shared by several accounts |
| `/kata-edit …` | Create, change, rename or delete commands and modes, or `add example ID` from the steps library |
| `/kata-sync [--from file]` | Pull the page into the local file, showing what changed |
| `/kata-refresh` | Pull the page now and re-register slash commands |
| `/kata-panel` | Open the pane |
| `/<slash>` | Any command or mode's own slash command |

#### Flags for a mode

Add them anywhere after the mode, also after its slash command (`/kata-pr --dry-run`). A step is its command id or its number in the mode.

| Flag | What it does |
|---|---|
| `--dry-run` | Print the plan (each step, its gate, run or skipped) and stop. Nothing runs, nothing is written. |
| `--from STEP` | Start at that step; the ones before are marked skipped |
| `--only STEP,STEP` | Run only those steps |
| `--skip STEP,STEP` | Run all but those steps |
| `--param NAME=VALUE` | Give a param a value for this run (repeat for more) |
| `--no-confirm` | Don't pause at `confirm` gates; `stop-on-fail` still stops |

With any flag, Kata prints the plan before the first step. Skipped steps show as skipped in the band and the pane, with the reason. For example, `/kata pr "logging" --from review --skip pr` reviews, fixes, verifies and commits a change already written, without opening the pull request.

## The Kata Library page

Your commands and modes live on a private claude.ai page that every Claude Code session with the plugin reads. The page speaks ten languages (English, Hindi, Spanish, French, German, Portuguese, Japanese, Korean, Chinese and Arabic), and its Steps library offers its examples in each; what you write stays as you write it. The page can also keep the library in a Google Drive folder: it then reads and writes it with each viewer's own Google Drive connector (claude.ai asks once), saves every edit as a new snapshot merged with anyone who saved meanwhile, shows a clash side by side, and lets only people who can add files to the folder edit.

**The `pr` mode and its eight steps, each with its gate**

![The Kata Library page showing the PR implementation mode with its eight steps](docs/media/library-01-mode.png)

**A command, with the slash command that runs it on its own**

![The Full self-review command with its /kata-review slash command, its gate and its instruction](docs/media/library-02-command.png)

**Editing a command in place: your terminals pick the change up**

![Editing the Full self-review command: identifier, title, gate, slash command and instruction](docs/media/library-03-edit.png)

**The Steps library, to copy examples from**

![The Steps library listing the PR implementation mode and its commands, marked In your library](docs/media/library-04-steps.png)

**About: why Kata exists and what it does**

![The About view of the Kata Library page: what Kata is, why it exists and what you can do with it](docs/media/library-05-about.png)

## Watching a run

A `/kata pr` run in a terminal, from the plan to the pull request. The band sits above the prompt, the status line below it, and the pane on the right.

**1. Reading the plan**

![Step 1 of 8: the band shows kata pr on branch feat/farewell reading the plan; the pane lists the eight steps](docs/media/terminal-01-plan.png)

**2. The self-review is reading every touched file**

![Step 3 of 8, Full self-review: steps 1 and 2 done with their notes in the pane](docs/media/terminal-02-review.png)

**3. Fixing what the review found: 2 of 4 fixed**

![Step 4 of 8, Fix every issue, at 2 of 4 fixed: progress bars in the band and the pane, and the issues list with severity, file and line](docs/media/terminal-03-fix.png)

**4. The checks: lint passed, tests running**

![Step 5 of 8, Lint, tests, architecture check, at 1 of 2 checks; all 4 issues fixed](docs/media/terminal-04-checks.png)

**5. Done: the pull request is open**

![The run done: all eight steps ticked with their notes, 4 of 4 issues fixed, PR #12 opened](docs/media/terminal-05-done.png)

The `/kata` skill runs the steps and writes `.kata/state.json` in the project, which ignores itself in git. The mod draws it:

- **Band above the prompt:** the mode, the branch, the current step with its progress bar, a trail of every step, and the issue counts. Press *hide* to hide it.
- **Status line:** the same headline in one line.
- **Pane** (`/kata-panel`, or on its own when a run starts in a wide terminal): every step with its status, duration, activity and note; every issue with severity, file and line, fixed or open; the last command; buttons to stop the run, show or hide the band, and refresh the library (Sync, for a Google Drive library, with the snapshot and who saved it). With no run, it lists your modes and commands with their slash commands.
- **Toasts** when a run starts, a step ends and a run ends, plus a **native notification** when a run waits for you or finishes.
- **Commit guard:** during a run, a `git commit` whose message carries `Co-Authored-By`, `Generated with` or `Signed-off-by` is refused. You can set this to always or never.

**The `.kata/` folder.** Run state lives in `<project>/.kata/`, which holds its own `.gitignore` (`*`), so git, and tools that follow `.gitignore`, never see it. A check that walks every file of the repository without reading `.gitignore`, such as a JSON or YAML validator, a formatter or a licence scanner, should skip `.kata/` the way it skips `.claude/`: for example `.kata/` in `.prettierignore`, `--exclude .kata` on the command line, or the folder in the script's own ignore list. When the runner creates `.kata/` in a project with such a check, it says so once.

**Params and placeholders.** An instruction can use `{{args}}`, `{{param.NAME}}`, `{{project.root}}`, `{{run.scope}}`, `{{run.branch}}` and `{{previous.note}}`, filled in as each step starts. A command declares its params with defaults (library version 2):

```json
"verify": { "title": "Run the checks", "gate": "stop-on-fail",
            "instruction": "Run `{{param.check}}` and fix what fails.",
            "params": { "check": { "default": "mise run ci" } } }
```

A mode's step can set a param for that step (`{ "command": "verify", "params": { "check": "mise run test" } }`), and a run can set one for all its steps: `/kata pr "logging" --param check="npm test"`. `--dry-run` shows each value and where it came from.

**Modes inside modes, and conditions.** A step can be another mode, `{ "mode": "check" }`, which runs that mode's steps in its place, so a shared sequence lives in one mode and many modes reuse it. A step can carry a `when` condition, checked when the run reaches it; when it is false, the step is skipped with a note:

```json
"steps": [ { "mode": "check" },
           { "command": "docs", "when": "param:docs=yes" },
           { "command": "fix", "when": "issues:open" },
           { "command": "pr", "when": "step:verify=done and not branch:release/*" } ]
```

Conditions read `args`, `param:NAME[=VALUE]`, `step:ID=done|failed|skipped`, `issues:open|none` and `branch:NAME` (with `*` for a prefix), joined with `and`, `or` and `not`.

**Journal and reports.** Every finished run is kept in `.kata/runs/` and summed up in a markdown report in `.kata/reports/`: the scope, each step with its duration and note, the issues and how they ended, and the pull request. `/kata history` lists them; `/kata history 2026-12-18T10` prints one.

**Several runs at once.** A run can wait for something outside it, such as CI on the pull request it opened; it then leaves the band and shows under *Waiting runs* in the pane. Start the next run meanwhile, and Kata parks the waiting one in `.kata/parked/`, one file per branch. `/kata resume feat/ci` brings it back and goes on where it stopped.

Commands report progress in a generic way, so your own commands light up the same mods. A step that finds things records them as issues, a step that works through a list reports `done/total`, and a running step names its current activity. The review, fix, verify and acceptance commands in the steps library show the pattern.

## Compatibility

- **Claude Code** with plugins. The `/kata`, `/kata-setup`, `/kata-edit` and `/kata-sync` skills run the steps and keep the library.
- **The live view** (band, status line, pane, toasts, notifications, slash commands from your library and the commit guard) comes from the Kata mod, a plugin hooks module that Claude Code loads with the plugin.
- **The Kata Library page** is a private claude.ai artifact. Without one, Kata keeps your library in a local file: set the library source to `local`.

## What Kata runs, reads, writes and sends

Kata has no server, collects nothing and sends no telemetry. The hooks module (`hooks/register.tsx`) is plain TypeScript, and so is everything else; nothing is compiled or minified.

- **Reads:** the run state file `<project>/.kata/state.json` and the parked runs in `<project>/.kata/parked/`, which the `/kata` skill writes; the project's own `.claude/kata/library.json` when it has one; the local library copy `~/.claude/kata/library.json` (or `$KATA_HOME/library.json`); the bundled `library/default.json`, which is empty; and, while the commit guard is on, the message file a `git commit -F` names.
- **Writes:** only the local library copy, when it pulls your Kata Library page. The `/kata` skill writes the run state file and `approved.json` (each command as last run, for drift protection) through Claude's own tools.
- **Reads and writes a Google Drive folder** you choose, when the library source is `drive`: the skills, through your own Google Drive connector or Google Drive for desktop. Each save is a new snapshot file carrying your library and, if you set one, your label; never an email address. Only the two newest stay; older ones go to the Drive trash. A Kata Library page whose library lives in a folder reads and writes it too, as each viewer, through that viewer's own Google Drive connector (claude.ai asks first), and only people who can add files to the folder can edit.
- **Reads your Kata Library page** on claude.ai through Claude Code's own `ArtifactData` tool, when you set its address in `/config`: at session start, every ten minutes and on `/kata-refresh`. It never asks for permission to do this. If the tool isn't available, or using it would ask, it uses the local copy instead.
- **Runs** `git branch --show-current` (and `git rev-parse --short HEAD` on a detached head) in your project, to show the branch. Nothing else.
- **Adds to Claude's context** one short section with your Kata settings and the ids of your commands and modes, so Claude doesn't have to ask for them.
- **Registers slash commands:** `/kata-panel`, `/kata-refresh`, `/kata` when plugin skills are namespaced, and one for each command or mode in your library that has a `slash` name. Each one only runs `/kata` with that id.
- **Blocks** a `git commit` whose message carries `Co-Authored-By`, `Generated with` or `Signed-off-by`, or that adds a `--trailer`, during a run (or always, or never, per the setting). It reads only the commit's own message (`-m`, a heredoc, or the `-F` file), so a `grep` for those words chained after the commit doesn't trip it. If the check itself fails, the commit goes ahead.
- **Shows** a band above the prompt, a status line, a pane (opened when a run starts, unless you turn that off), toasts, and a native notification through your terminal when a run waits for you or ends (turn it off with the notify setting).

### The mod in detail, for reviewers

Everything below is in `hooks/register.tsx`, readable TypeScript.

- **Programs it runs:** only `git branch --show-current` and, on a detached head, `git rev-parse --short HEAD`, written as fixed text, in the project folder, with a 5-second timeout. They read the branch name for the band, status line and pane. No other program, shell or package launcher.
- **Tools it calls itself:** for a Google Drive library with no folder on this computer, the Google Drive connector's `search_files` (the snapshot names in your library's folder) and `download_file_content` (the newest snapshot, only when its name changed), at session start and every ten minutes, and only when your permission rules let both run without asking; otherwise the pane's Sync runs `/kata-sync`. Besides that, only `ArtifactData` with `action: "list"` on the `settings` collection (to learn whether the library moved to Google Drive) and the `commands` and `modes` collections of the Kata Library page whose address you set in `/config`. It calls it at session start, every ten minutes and on `/kata-refresh`, and only after `tool.check` says the call is allowed without asking. It reads; it never writes to the page.
- **Slash commands it runs itself:** `/kata` (or `/kata:kata`) with the arguments for the step or mode you just typed as one of your library's slash commands, for example `/kata-review x` runs `/kata run review x`; `/kata stop` when you press Stop run in the pane; `/kata-refresh` when you press Refresh library. Nothing else, and never on its own.
- **Files it writes:** only `~/.claude/kata/library.json` (or `$KATA_HOME/library.json`), the local copy of your own Kata Library page or Google Drive library, and, for a Google Drive library, `drive-base.json` beside it (the snapshot it last synced). That file holds the commands and modes you wrote, which the `/kata` skill gives Claude as instructions; it is meant to be that, and it holds nothing else.
- **Files it reads:** the run state file and the parked runs beside it, the snapshot files in your Google Drive library's folder on this computer when the source is `drive` (it lists the folder every two seconds and reads a snapshot only when a newer one appears), the local library copy, the project's own `.claude/kata/library.json` when there is one, and the message file of a `git commit -F <file>` while the commit guard is on, to look for trailers. Nothing else.
- **Environment it reads:** `HOME` and `KATA_HOME`, only to build that file's path. It reads no credential, token or key.
- **What it sends, and where:** nothing leaves your machine through the mod. The page read goes through Claude Code's own `ArtifactData` tool to your own claude.ai page. Notifications go to your terminal through Claude Code's notification channel.
- **What its hooks change:** `prompt.compose` appends one section, `kata:config`, with your Kata settings and the ids of your commands and modes; the system prompt is otherwise untouched. `command.run` answers `/kata-panel`, `/kata-refresh`, `/kata` (when the skill is namespaced) and your library's slash commands, and passes every other command on unchanged. `tool.call` on Bash refuses a `git commit` whose message carries a trailer during a run (per the setting) and passes every other call on unchanged; other `tool.call` events are only observed to refresh the display. `ui.render` draws only the band above the prompt (`AbovePrompt`) and its own pane (`Pane`, id `kata`). It never changes a permission mode, a setting or another tool's input.

It never changes Claude's permission settings. The instructions Claude follows come from your own library; treat a shared library like code someone else wrote. See [SECURITY.md](SECURITY.md) for the threat notes and [PRIVACY.md](PRIVACY.md) for what stays on your machine.

## Develop

```
claude --plugin-dir .            load this checkout in a session
mise run ci                      the CI checks: validate, library schemas, embedded steps library, tests, and the type-check when it can
mise run eval:smoke              the behaviour evals, once each: dry run, confirm gate, commit guard (uses the model)
mise run eval                    every eval case, three runs each, review included
claude plugin test .             the mod's tests (hooks/*.test.tsx)
mise run typecheck               type-check the mod against the installed Claude Code's declarations
```

The GitHub workflow runs only when started by hand; run `mise run ci` before a merge or a release. main always carries the next release's version in `plugin.json`. `mise run release --dry-run` shows what a release would do; without `--dry-run` it dates the CHANGELOG section, tags that version, pushes, publishes the GitHub release and then moves main to the next minor version. The design decisions behind Kata, and why, are in [docs/adr](docs/adr/README.md).

### Updating the pictures

Every image and video in this README and on the website comes from `mise run media`. It draws the band and pane through the mod itself (`hooks/media.test.tsx`), and the Kata Library page from `artifact/kata-library.html` with the steps library. It then writes `docs/media/`, replacing what was there. Run it after any change you can see in the band, the pane or the page, and commit `docs/media/` with that change. `mise run assets:export` then files a copy in the maintainer's Google Drive, one folder per version (`gautam-systems/kata/<version>/`, or `KATA_DRIVE_DIR`).

## Contact and Community

- **Website:** [deepanshugautam.com/apps/kata](https://www.deepanshugautam.com/apps/kata)
- **Questions, bugs and ideas:** [GitHub Issues](https://github.com/DeepanshuGautam/kata/issues)
- **Contributing:** [CONTRIBUTING.md](CONTRIBUTING.md) and the [code of conduct](CODE_OF_CONDUCT.md)
- **Security reports:** [SECURITY.md](SECURITY.md)
- **What stays on your machine:** [PRIVACY.md](PRIVACY.md)
- **Release notes:** [CHANGELOG.md](CHANGELOG.md)

Kata is made by [Deepanshu Gautam](https://github.com/DeepanshuGautam) and released under the [MIT license](LICENSE).
