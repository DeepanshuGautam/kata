# 15. main carries the next release's version

## Context

`mise run release X.Y.Z` raised `plugin.json` at release time, so between releases main carried the last released version. When 0.2.0 was bumped early and its release deleted, the script could no longer release 0.2.0: it refuses a version that is not newer than the one in `plugin.json`. The owner set one rule for all their repositories: one version source, and main always carries the next release's version.

## Decision

`.claude-plugin/plugin.json` is Kata's one version source. Right after a release tag `kata--vX.Y.Z`, main moves to `X.(Y+1).0` in one commit. Pull requests never change the version; their CHANGELOG entries go under Unreleased. `mise run release` takes no version: it releases the one main carries, compares it with the previous release tag, and then commits and pushes the next minor version. A patch release happens only when the owner asks for one. Releases still happen only on the owner's go.

## Consequences

The version on main is the one being built, not the one people last installed, so the README badge shows the latest GitHub release instead of reading `plugin.json`. A patch release means setting `plugin.json` to `X.Y.(Z+1)` by hand on the owner's ask, then running the release.
