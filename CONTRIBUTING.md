# Contributing

Bug reports and small fixes are welcome. For anything bigger, open an issue first, so we can agree on the idea before you spend time on it.

1. You need Node 22 or newer. Run `npm install`, then `npm run hooks`. The hook runs a guard before each commit that stops private data such as e-mail addresses, home folders and keys.
2. Read [docs/design.md](docs/design.md). If your change makes it untrue, change it in the same pull request.
3. Run `npm run check` before every commit. It runs the types, the tests and the guard.
4. Keep commits small, one idea each, and send a pull request.

What will not be merged: runtime dependencies, anything that sends data off the computer, and any way to mark a step without a person clicking it.

Examples and tests use made-up apps and test data only. Every text in the page exists in English and Czech. If you speak only one of them, say so in the pull request and someone will help with the other.

To add your own words to the guard, write them to `.guard-words`, one per line. That file stays on your machine.
