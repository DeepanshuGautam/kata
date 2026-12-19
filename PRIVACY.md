# Privacy

Kata is a Claude Code plugin. It has no server and no account, collects nothing, and sends no telemetry.

## What stays on your machine

- **Your library:** the commands and modes you write, in `~/.claude/kata/library.json` (or `$KATA_HOME/library.json`).
- **A shared Google Drive library**, when you choose one: snapshot files in that folder, each a full copy of the library with the time it was saved and the label you set (never an email address), and on your computer `drive-base.json`, the snapshot you last synced. Everyone who can open the folder can read the library and see, through Drive, who saved each snapshot and when. A Kata Library page that keeps its library in Drive reads and writes that folder with your own Google Drive connector, only after you allow it, and labels your saves with the name you set on that page (kept in your browser), else "Kata Library page".
- **What you last ran:** each command's instruction and gate as of your last run, in `approved.json` beside the library, so Kata can show you what changed since (drift protection).
- **Run state:** the current run's steps, notes and issues, in `<project>/.kata/state.json`, and runs set aside for later in `<project>/.kata/parked/`, and finished runs with their reports in `<project>/.kata/runs/` and `<project>/.kata/reports/`; git ignores all of them.

They stay until you delete them.

## What Kata reads from elsewhere

If you connect a Kata Library page, Kata reads that page, your own private claude.ai artifact, through Claude Code's own artifact tool, signed in as you. Nothing is sent to the page by the plugin's mod. The `/kata-edit` and `/kata-setup` skills write to it only when you ask them to.

If your library lives in a Google Drive folder, Kata reads that folder through Google Drive for desktop on your computer, or through your own Google Drive connector, signed in as you. Google Drive itself shows everyone who can open the folder each file's owner and last modifier (their Google accounts), as it does for any shared file; Kata adds only the label you choose. Moving a library between a page and a folder copies it; the backup the page offers goes to your clipboard and nowhere else.

## What Claude sees

Kata adds a short section to Claude's context with your Kata settings and the ids of your commands and modes, and the `/kata` skill gives Claude your commands as instructions. That is part of your own Claude Code session, handled under your account's terms.

## Contact

Open an issue at https://github.com/DeepanshuGautam/kata/issues.
