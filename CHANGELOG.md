# Changelog

## 0.1.0 (unreleased)

The first version.

- `handcheck open` shows a plan as a page, waits for the person and prints the results as JSON.
- Rounds: the next one holds what was broken, unchecked or changed, plus the steps added with `--also`. Skipped steps come back only when added.
- `handcheck record` prints what passed, in which round and on which commit, step by step. `--json` prints the results of the last sent round again.
- `handcheck demo` opens Droop, a small made-up app with one planted bug.
- `handcheck install-skill` copies the skill for Claude Code and keeps a copy you have changed.
- The page and the demo are in English and Czech.
