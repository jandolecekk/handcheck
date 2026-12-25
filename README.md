# handcheck

**Click through what your coding agent built. Mark each step OK or Broken, and the agent gets back exactly what to fix.**

![A handcheck page with the ticket on the left and the current step on the right](docs/screenshot.png)

## Why

An agent can run the tests. It cannot tell whether the menu feels right, whether the notification really arrived, or whether the text makes sense to you. Somebody has to click, and then describe in the chat what happened, step by step.

handcheck turns that into a page. You see one step at a time: where to go, what to press, what it did before and what it should do now. One key marks it OK or Broken. You can add a note or paste a screenshot, and at the end write down anything that belongs to no step. When you send the results, the agent gets them as JSON, fixes what is broken and asks you to check only what needs another look.

**When a list in the chat is enough:** for two or three quick steps, use the list. handcheck pays off when there are more steps, more rounds, screenshots to pass along, or when you want a record of what was checked, each step with its commit.

## Try it

```
git clone https://github.com/jandolecekk/handcheck.git
node handcheck/bin/handcheck.js demo
```

This opens a check of Droop, a small made-up app about thirsty plants. Add `--lang cs` for Czech. One of its steps is really broken. See if you can find it: mark it Broken, and a made-up agent fixes it and opens the next round.

<details>
<summary>Spoiler: what is broken</summary>

The step "Look a week ahead". The cactus needs water every 30 days, so it should stand upright all week, but it falls over with the others. When the app looks ahead, it treats every interval longer than a week as a week. The bug is planted in [`src/demo/app/sill.js`](src/demo/app/sill.js), and a test makes sure nobody fixes it by accident. For the second round the demo only serves a repaired copy.

</details>

## Install

You need Node 22 or newer. handcheck is not on npm, so it installs from the folder you cloned:

```
npm install -g ./handcheck
handcheck install-skill
```

The command runs from that folder, so keep it. To update, run `git pull` there and `handcheck install-skill` again.

`install-skill` copies a skill for [Claude Code](https://claude.com/claude-code) to `~/.claude/skills/handcheck`. It teaches the agent when to offer a check and how to write a good one. Then ask for it in your own words: "let me click through it".

Other agents have no ready-made skill. Any agent that can write a file, run a command and read its output can use handcheck, and [the skill](skills/handcheck/SKILL.md) is a good text to start from.

## How the loop goes

1. The agent writes a plan, a JSON file with steps, and runs `handcheck open plan.json`.
2. The page opens in your browser. You go through the steps and mark each one **OK**, **Broken** or **Skipped**.
3. You send the results. The command prints them and exits, and that wakes the agent.
4. The agent fixes the broken steps and runs the same command again. The new round holds the steps that were broken, left unchecked or changed, and the ones the agent adds because the fix may have touched them. Skipped steps come back only if the agent adds them.
5. It ends when every step is OK. A record in Markdown says for each step whether it passed, in which round and on which commit.

Only your click in the page counts. No command can mark a step, and a skipped step is never counted as OK.

## Commands

| Command | What it does |
|---|---|
| `handcheck open <plan.json>` | Opens the page and waits until you send the results |
| `handcheck check <plan.json>` | Checks the plan and whether its addresses on this computer answer. Opens nothing, changes nothing and never calls other computers |
| `handcheck record <plan.json>` | Prints the record in Markdown. With `--json`, prints the results of the last round you sent. Changes nothing |
| `handcheck demo` | Opens the demo |
| `handcheck install-skill` | Copies the skill for Claude Code. Keeps a copy you have changed, unless you add `--force` |
| `handcheck --help`, `--version` | |

Options of `open`:

| Option | What it does |
|---|---|
| `--also <id,id>` | Adds steps to the new round, for example ones that passed but that a fix may have touched |
| `--all` | Puts every step in the new round |
| `--lang en\|cs` | Language of the page |
| `--port <n>` | Port of the page. The default is any free one |
| `--no-browser` | Prints the address and opens nothing |

If the last round was not sent yet, `open` continues it. `--also` and `--all` then clear the answers of the steps they add.

Exit codes: `0` results were sent, nothing is left to check or the plan is fine, `1` something failed or an address does not answer, `2` wrong usage or an invalid plan, `130` stopped by Ctrl+C, with your answers kept.

## Writing a plan

```json
{
  "title": "Language menu",
  "summary": "The menu now switches the whole app at once.",
  "steps": [
    {
      "id": "switch-language",
      "title": "Switch the language",
      "where": "Settings, General",
      "url": "http://localhost:3000/settings",
      "do": ["Open the language menu", "Pick German"],
      "before": "The menu closed and nothing changed",
      "expect": "The whole page is in German right away",
      "cleanup": "Switch back to English"
    }
  ]
}
```

A step needs `id`, `title`, `do` and `expect`. The rest is optional. `beforeUrl` links to the old version if it still runs somewhere, and `fix` says what changed since the last round. An `id` has lowercase letters, digits and dashes, with no dash at either end, and a step has at most 50 actions. Each plan needs its own file name, because the answers are kept under it. All fields are described in [the design](docs/design.md#the-plan), and [examples/language-menu.json](examples/language-menu.json) is a whole file.

A good step has exact button names and one result you can see. "Check that the cart works" is not a step. "Press Remove next to the blue mug, and the mug disappears" is.

## Privacy

- Everything stays on your computer. There is no cloud service, no account and no telemetry.
- The page is served on `127.0.0.1` only and needs a random key that is in its address.
- Answers, screenshots and the record are in `.handcheck/<name>/` in the root of the git repository the plan is in, wherever you run the command. handcheck keeps that folder out of git and refuses to use answers that git tracks. To forget a check, delete its folder.
- The results go to whoever ran the command. If that is an agent using a cloud model, your notes and the screenshots it opens go to that model like the rest of your conversation.

## Limits

- It does not click for you and it does not replace tests. What a test can settle belongs in a test.
- One person, one computer. A check cannot be shared with a colleague.
- The page speaks English and Czech.
- The agent needs to run a command in the background and wait for it to finish.
- A plan is only as good as its steps. If the agent leaves something out, the page will not notice.

## Related projects

- [qa-hitl](https://github.com/solo-ist/prose/blob/HEAD/.claude/skills/qa-hitl/SKILL.md) is a skill that runs a loop like this inside the chat. If you want nothing to install, start there.
- [human-in-the-loop](https://github.com/tzafrir/human-in-the-loop) gives a person tasks from Claude Code.
- [Agentation](https://github.com/benjitaylor/agentation) lets you put notes on elements of a page and sends them to an agent. It fits better when you want to point at things than when you want to go through steps.

## Development

```
git clone https://github.com/jandolecekk/handcheck.git
cd handcheck
npm install
npm run check
```

Plain JavaScript with JSDoc types, no build step and no runtime dependencies. [docs/design.md](docs/design.md) is the contract between the parts, and [CONTRIBUTING.md](CONTRIBUTING.md) says how to send a change.

## License

[MIT](LICENSE)
