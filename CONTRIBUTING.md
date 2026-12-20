# Contributing to Kata

Thanks for helping. Kata is a Claude Code plugin: a runner skill, three helper skills, a hooks module (the mod) and the Kata Library page. Changes of any size are welcome, from a typo to a new example mode.

## Before you start

- Open an issue first for anything bigger than a fix, so we can agree on the shape before you write it.
- Read [docs/adr](docs/adr/README.md): the design decisions, and why. A change that reverses one adds a record.
- Read the threat notes in [SECURITY.md](SECURITY.md). Kata runs instructions people write, so changes to the runner and the mod are read with that in mind.

## Set up

```
git clone https://github.com/DeepanshuGautam/kata.git
cd kata
claude --plugin-dir .        # a session with your checkout loaded, in any sandbox repository
```

[mise](https://mise.jdx.dev) runs the tasks; Node 24 is pinned in `mise.toml`.

## Check your change

```
mise run ci          # validate --strict, library schemas, the embedded steps library, the tests
```

For a change to how runs behave (the runner, gates, the guard), also run `mise run eval:smoke` (or `mise run eval` for the full suite): `claude plugin eval` cases in `evals/` that set up a scratch project, run Kata in a real session and check the files it leaves. They use the model and cost a little.

GitHub Actions minutes are not available for every push, so the workflow runs only when started by hand. Run `mise run ci` before you open a pull request and paste its result under Testing.

- **The mod** (`hooks/register.tsx`, `types/`): add or change a test in `hooks/*.test.tsx` (`claude plugin test .`). Type-check it with `mise run typecheck`, which uses the installed Claude Code's declarations and says how to get them when your machine has none.
- **The skills** (`skills/*/SKILL.md`): they are instructions for Claude, written in the second person, one procedure per section, with plain-text questions. Try the change in a session with `--plugin-dir`, or headless with `claude -p`, and say what you ran.
- **The library format** (`schemas/library.schema.json`): keep version 1 valid; `schemas/samples/library-v2.json` should use every field.
- **The Kata Library page** (`artifact/kata-library.html`): run `mise run test:page`, browser tests of the page with its own database and with a Google Drive folder (stand-in stores; it installs Playwright the first time).
- **The page's languages** (English, Hindi, Spanish, French, German, Portuguese, Japanese, Korean, Chinese and Arabic): every string the page shows goes through `t('…')`, or `tn(n, 'one', 'other')` for a count, keyed by its English text. A new or changed string needs its nine translations in `library/i18n/<lang>.json` (`ui`), and a change to the Steps library (`library/examples.json`) needs its text there too (`examples`). `node scripts/i18n.mjs source` prints everything a translator needs; `node scripts/i18n.mjs check --strict`, part of `mise run ci`, fails on a missing string, a changed `{placeholder}`, `{{param}}` or `` `code` `` span, or different HTML. Then `node scripts/embed-examples.mjs` embeds the languages into the page. People's own commands and modes are never translated.
- **The steps library** (`library/examples.json`): run `node scripts/embed-examples.mjs` so the Kata Library page carries the change.
- **Anything you can see** (band, pane, page): run `mise run media` and commit `docs/media/`; never edit those files by hand.

## Conventions

- Commits: [Conventional Commits](https://www.conventionalcommits.org), and no trailers of any kind (no Co-Authored-By, Generated-with or Signed-off-by). Kata's own commit guard refuses them during a run.
- Pull requests: the template's sections, Summary, Description, Testing and Checklist.
- Docs: plain, short sentences. Update the README, CHANGELOG (under Unreleased) and SECURITY.md or PRIVACY.md when what Kata reads, writes or runs changes.
- No secrets in the repository; settings go through `userConfig`.

## Reporting a security problem

See [SECURITY.md](SECURITY.md#reporting).

By contributing you agree that your contribution is licensed under the [MIT license](LICENSE), and to follow the [code of conduct](CODE_OF_CONDUCT.md).
