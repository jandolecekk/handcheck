# Design

This is the contract between the parts of handcheck. If code and this page disagree, one of them is a bug.

## The loop

1. The agent writes a plan (a JSON file with steps) and runs `handcheck open plan.json` in the background.
2. A page opens in the browser. For each step the person sees where to go, what to do, what happened before and what should happen now.
3. The person marks each step **OK**, **Broken** or **Skipped**, adds a note or pastes a screenshot, and sends the results.
4. The command prints the results and exits, which wakes the agent. It fixes what is broken and updates the plan.
5. The agent runs the same command again. The new round holds the steps that did not pass and those the fix may have touched.
6. After each round there is a record in Markdown: what passed, in which round and on which commit.

## Why not only a list in the chat

A skill such as [qa-hitl](https://github.com/solo-ist/prose/blob/HEAD/.claude/skills/qa-hitl/SKILL.md) already runs this loop inside the chat, [human-in-the-loop](https://github.com/tzafrir/human-in-the-loop) gives a person tasks from Claude Code, and [Agentation](https://github.com/benjitaylor/agentation) sends notes on page elements to an agent. handcheck is worth having only if it is more comfortable than the chat: one step at a time, before and now next to each other, one key per verdict, screenshots by paste, and a record that stays.

## The plan

```json
{
  "title": "Language menu",
  "summary": "The menu now switches the whole app at once.",
  "language": "en",
  "steps": [
    {
      "id": "switch-language",
      "title": "Switch the language",
      "where": "Settings, General",
      "url": "http://localhost:3000/settings",
      "beforeUrl": "https://example.com/settings",
      "do": ["Open the language menu", "Pick German"],
      "before": "The menu closed and nothing changed",
      "expect": "The whole page is in German right away",
      "cleanup": "Switch back to English",
      "fix": "The menu now saves the choice before it closes"
    }
  ]
}
```

| Field | Needed | Meaning |
|---|---|---|
| `title` | yes | What is being checked |
| `summary` | no | One or two sentences on what changed |
| `language` | no | `en` or `cs`, the language the page starts in. The `--lang` option wins; the default is `en` |
| `steps` | yes | 1 to 100 steps |
| `id` | yes | Lowercase letters, digits and dashes (not at the start or end), at most 64 characters, unique. Stays the same between rounds |
| `title` (step) | yes | The step in a few words |
| `where` | no | The screen or place in the app |
| `url`, `beforeUrl` | no | The new version and the old one. `http` or `https` only |
| `do` | yes | A string or a list of at most 50 strings: the actions, in order |
| `before` | no | What happened before the change |
| `expect` | yes | What the person should see now |
| `cleanup` | no | How to put things back |
| `fix` | no | From round 2 on: what the agent changed since the last round |

Validation reports every problem at once (the first 50 are printed), each with its path (`steps[2].expect: missing`). An unknown field is an error, so a typo does not pass silently. Text fields are at most 2000 characters.

## Commands

| Command | What it does |
|---|---|
| `handcheck open <plan.json>` | Opens the page and waits until the results are sent |
| `handcheck check <plan.json>` | Validates the plan and asks every `url` and `beforeUrl` on this computer once. It writes nothing |
| `handcheck record <plan.json>` | Prints the record in Markdown. With `--json` it prints the results of the last sent round, the way `open` does. It only reads |
| `handcheck demo` | Opens a made-up plan, together with a small made-up app to click through, and plays the agent between rounds |
| `handcheck install-skill` | Copies the Claude Code skill to `~/.claude/skills/handcheck`. Refuses to overwrite a changed copy without `--force` |
| `handcheck --help`, `--version` | |

Options of `open`: `--also <id,id>` adds steps to a new round, `--all` puts every step in it, `--lang en|cs`, `--port <n>` (default: any free port), `--no-browser`.

No command sets a verdict. That is on purpose.

`check` asks only `localhost`, names under `.localhost`, `127.0.0.0/8` and `::1`, each address once and for at most 15 seconds, and it accepts any certificate there. Other addresses are listed and never asked, so a plan cannot make handcheck call out. No connection, 404, 410 and 5xx are problems (exit code 1). Anything else is an answer, also a redirect, which it does not follow, and a sign-in.

As long as a round of the demo ends with something broken, the demo waits a moment and opens the next one, with `fix` in the steps that came back. Marking the planted bug makes the app serve a repaired copy. Each round prints its results to stdout.

Exit codes: `0` results were sent, there is nothing left to check or `check` found no problem, `1` something failed or an address does not answer, `2` wrong usage or an invalid plan, `130` stopped by Ctrl+C or SIGTERM (answers are kept). Results sent at the moment of a stop are still printed with `0`. If the last answers could not be saved, or the results could not be printed, it is `1` and stderr says so. SIGHUP ends the process as usual; the answers are on the disk by then.

`open` writes only the results to stdout, as JSON. Everything else, including the address of the page, goes to stderr. Control and invisible characters from a plan or a note never reach the terminal: stderr leaves them out, the JSON has them as `\u001b`.

```json
{
  "title": "Language menu",
  "round": 1,
  "done": false,
  "counts": { "ok": 3, "broken": 1, "skipped": 1, "unchecked": 0 },
  "broken": [
    { "id": "switch-language", "title": "Switch the language", "expect": "…", "note": "The footer stayed in English", "shots": ["/absolute/path/shot.png"] }
  ],
  "skipped": [{ "id": "…", "title": "…", "note": "", "shots": [] }],
  "unchecked": [],
  "ok": ["…"],
  "record": "/absolute/path/record.md"
}
```

`counts`, `broken`, `skipped`, `unchecked` and `ok` describe the latest verdict of **every** step of the plan, not only of this round. `done` is true when every step is OK. An OK note is kept in the record; `ok` in the output is a list of ids, plus `okNotes: [{ id, note, shots }]` for those with a note or a screenshot. The items of `unchecked` look like those of `skipped`. `comment` is there only when the person wrote something outside the steps in the last sent round. It does not change `done`.

## Rounds

The state lives in `.handcheck/<name>/`, where `<name>` comes from the plan's file name. `.handcheck` is in the root of the git repository that holds the plan. Outside git it is the `.handcheck` folder the plan is in, or a new one next to the plan. The folder the command runs in does not matter. handcheck writes a `.gitignore` with `*` into both folders, so nothing gets committed by accident.

Two plans with the same file name would share a folder. If the state belongs to another plan file that still exists, the command refuses and suggests another name (exit code 2). If that file is gone, the plan was renamed or moved and its rounds go on.

Verdicts must be the person's own. If git tracks anything in `.handcheck/<name>/`, both `open` and `record` refuse to run, because the answers there came with the repository. This does not cover a project that was unpacked from an archive with a `.handcheck` folder in it.

A repository can carry links. The folders above must be real folders, and the plan, the state, the lock and the screenshots must be plain files of a sane size (4 MB, 64 MB, 64 KB, 10 MB); otherwise nothing is opened and the command ends with an error.

- `state.json`: `{ "version": 1, "plan": "<path from the root>", "rounds": [Round] }`, written to a temporary file and renamed.
- `shots/`: screenshots, with names handcheck makes up.
- `record.md`: rewritten after each round. It is meant for a pull request, so it has no folders and no addresses of steps, and every text from the plan or the person is a code span on one line. On GitHub a mention, `#1`, an address or `$x$` works even when escaped, but not inside code.
- `lock.json`: the process that has the plan open and its address. A second `open` prints that address and exits with 1; the first one may belong to an agent that is gone, so it also says that `record --json` shows the results once they are sent. Only a page that answers with a session to the key in the lock counts as open. A lock whose process is gone, whose address belongs to something else, or that says it started in the future is ignored; one whose process is there but does not answer is left alone. The file holds the key, so only its owner can read it.

A round is `{ "number", "startedAt", "sentAt": string | null, "commit": string | null, "dirty": boolean, "steps": [Step], "answers": { [id]: Answer }, "comment"?: string }`. `comment` is the note outside the steps. An answer is `{ "verdict": "ok" | "broken" | "skipped" | null, "note": string, "shots": [name], "at": ISO time, "commit": string | null, "dirty": boolean }`. The `commit` and `dirty` of an answer are taken when the verdict is given, and the record shows them for each step; editing the note does not move them, and without a verdict they are `null` and `false`. Those of the round are only for the head of the page and are read again each time the round is opened. `dirty` means there are changes on top of the commit, untracked files included and the plan itself left out; it is also true when git cannot tell. The steps are a copy, so the record shows what the person really saw.

What `open` does:

- **The last round was not sent:** it continues. If any text of a step changed meanwhile, its answer and screenshots are dropped, because they belong to a different text; its note is printed on stderr. New steps of the plan join the round and removed ones leave it. `--also` and `--all` add steps here too, and those that already had an unsent verdict need a new one; their notes and screenshots stay. The unsent `comment` stays too; if the round has no steps left, it is printed on stderr.
- **The last round was sent:** stderr says when and how to print its results again, and a new round starts with the steps whose latest verdict is broken or missing, steps that are new, steps whose `where`, `url`, `do` or `expect` changed since they were marked, and those from `--also`. Skipped steps come back only with `--also` or `--all`, even when their text changed. A step that left the plan and came back with the same text keeps its OK.
  The latest verdict comes from the last sent round that held the step. A step left unchecked there counts as unchecked, even after an older OK.
- **Nothing to check:** it says so on stderr, prints the results and exits with 0.

## Server

Node's own `http`, on 127.0.0.1 only.

- A random key goes into the address after `#`, so it never reaches a log or another site. While the browser is being opened, other programs of the same user can see the address in the list of processes; they could read the files too. Every `/api` request must carry it in the `x-handcheck-key` header; it is compared in constant time.
- Requests with a `Host` other than `127.0.0.1:<port>` or `localhost:<port>` are refused, and so is a foreign `Origin`.
- Static files come from a fixed list, not from a path in the request.
- Every response has `Content-Security-Policy: default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; img-src 'self' blob:; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`, `Cross-Origin-Resource-Policy: same-origin`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer` and `Cache-Control: no-store`.
- Screenshots: PNG, JPEG, WebP or GIF, recognised by their first bytes, at most 10 MB each and 10 per step. JSON bodies at most 64 KB. Notes at most 5000 characters.

| Request | Body | Answer |
|---|---|---|
| `GET /api/session` | | `Session` |
| `PUT /api/answers/:id` | `{ "verdict", "note" }` | `{ "answer": Answer }` |
| `PUT /api/comment` | `{ "note" }` | `{ "comment": "…" }` |
| `POST /api/answers/:id/shots` | the image itself | `{ "answer": Answer, "name": "…" }` |
| `GET /api/shots/:name` | | the image |
| `DELETE /api/answers/:id/shots/:name` | | `{ "answer": Answer }` |
| `POST /api/send` | | `{ "results": Results }`, then the server closes |

`Session` is `{ "title", "summary", "language", "round", "commit", "dirty", "steps": [Step], "answers": { [id]: Answer }, "previous": { [id]: { "round", "verdict", "note", "shots" } }, "passed": [{ "id", "title", "round" }], "comment"?: string }`. `previous` holds the last sent answer to each step of this round; its `verdict` is `null` when the person left only a note or a screenshot. `passed` lists the steps that are OK from earlier rounds and are not in this one. In a `Session`, `do` is always a list and missing optional fields are left out.

`Results` is what `open` prints, without `record` and with `shots` as names, because the page needs no paths.

An error is `{ "error": "<sentence>" }` with a fitting status: 400, 403, 404, 409 (already sent), 413, 415. Sending with no verdict at all is a 400, also with a `comment`. Sending with some steps unchecked is allowed; they come back in the next round.

## The page

Plain HTML, CSS and JavaScript modules in `web/`, with fonts in the repo, so it works offline. The files are `index.html`, `style.css`, `app.js`, `answers.js`, `client.js`, `dom.js`, `finish.js`, `i18n.js`, `note.js`, `paper.js`, `shots.js`, `step.js`, `ticket.js`, `favicon.svg` and `fonts/*.woff2`; the server serves the fonts folder by listing it at start.

**The idea is a paper ticket and a hand punch.** Each step is a stub on a perforated ticket. A verdict punches a hole through it, and you see the desk underneath. The three verdicts have three hole shapes, the way conductors each had their own punch, so colour is never the only difference: a circle for OK, a cross for Broken, a slot for Skipped. The ticket is the one bold thing; everything around it is quiet.

| Name | Light | Dark | Use |
|---|---|---|---|
| desk | `#C6D6E6` | `#101D33` | page background, visible through the holes |
| sheet | `#FFFFFF` | `#1B2D4B` | the current step |
| ticket | `#FFD65C` | `#E8BC3F` | the ticket |
| ink | `#14233B` | `#E9F0F8` | text |
| ok | `#0A7347` | `#5FD39B` | OK |
| broken | `#BF2F1D` | `#FF9280` | Broken |

Type: Barlow Condensed for the ticket and headings, Barlow for text. One family in two widths, drawn from signs and plates.

Layout: the ticket stands on the left with step titles, the current step is on the right, left-aligned. On a narrow screen the ticket lies on top as a strip of numbers.

Keys: `1` OK, `2` Broken, `3` Skip, arrows or `J`/`K` to move, `O` to open the new version, `N` for the note, `?` for help. Keys do nothing while typing in a field, except `Esc`, which leaves it, and Cmd or Ctrl with `Enter`, which goes on: to the next unchecked step, or to the next one if this step has no verdict. In the note before sending it only moves to the button, so no shortcut sends the results by itself. Pasting an image anywhere adds it to the current step.

## Later, maybe

An MCP server, other agents' skills, sharing a check with a colleague, video.
