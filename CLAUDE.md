# handcheck

A local page where a person clicks through what a coding agent built and marks each step OK or Broken. The results go back to the agent, which fixes the failures and asks for a re-check.

## Rules
- The agent never marks a step for the person. Only a click in the page counts, so no command may set a verdict.
- Skipped and not checked are never shown or counted as OK.
- Local only: no cloud service, account, telemetry or paid API. The server listens on 127.0.0.1.
- No runtime dependencies. Plain JavaScript with JSDoc types, checked by `tsc`; there is no build step.
- Step text and notes are rendered as text, never as HTML.
- This repo is public. No personal data, company names or internal addresses; examples use made-up apps.

## Work
- `npm run check` runs the types, the tests and the guard. Run it before every commit.
- Every text in the page exists in English and Czech (`web/i18n.js`); a test compares the two.
- Changes go through a pull request. Pushing, merging and releasing wait for the maintainer.
- The design and the reasons behind it are in `docs/design.md`.
