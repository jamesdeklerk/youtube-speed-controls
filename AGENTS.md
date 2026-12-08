# AGENTS.md

## Project

**YouTube Speed Controls**: a Chrome extension (Manifest V3) that toggles YouTube videos
between 1x and 2x with the `` ` `` key, and sets 3x / 4x / 5x with Ctrl / Meta / Alt + `` ` ``.
About 50,000 people use it, on many operating systems, keyboard layouts and languages.

- `manifest.json`: the extension manifest.
- `src/javascript/script.js`: all of the behaviour (one content script).
- `src/css/styles.css`: the speed indicator's style.
- `tests/`: dev-only tests (see `tests/README.md`). Never shipped.

## Rules

- **Never make it worse for anyone.** Every change must be strictly better. Existing behaviour
  on every OS, keyboard layout and language is locked in by the tests; a change that alters any
  of it must be deliberate and explained.
- **Vanilla HTML, JS and CSS only.** No libraries, frameworks, build steps or other languages
  in the extension. Playwright (dev-only, `package.json`) is the only tool, for tests.
- **Simple and refined over feature-bloated.** Small, clear code. Stay lightweight: no
  polling, no work while idle, no extra permissions.
- **Don't change shortcuts or keys** without a compatibility plan: users on non-US layouts rely
  on the `keyCode === 192` match and on `'` `"` `@`.

## Tests

```sh
npm install
npx playwright install chromium   # Linux: --with-deps chromium
npm test
```

Headless; runs on macOS, Linux and Windows. Run them before every commit.

- `tests/extension.spec.js`: the packaged extension in Chromium on a fake youtube.com page,
  with trusted key input. Every layout in `tests/layouts.js`, every modifier combination, text
  fields, speeds, the indicator, browser languages.
- `tests/script.spec.js`: the real script with exact synthetic events (timing, IME, AltGraph,
  edge cases).
- Tests marked **quirk** lock in current behaviour that is probably a bug. A fix updates that
  test in the same commit and says why.
- When fixing a bug: add or change a test that fails before the fix and passes after, and
  check no other test changed.
- On Windows and Linux, `npm run test:keyboard` presses every layout's keys through the system
  itself and compares the events with `tests/layouts.js`. It takes over the keyboard for about a
  minute, so it's run by hand, not by `npm test`.
- Real keyboards: `tests/key-capture.html` records the events a real keyboard produces. Add
  results to `tests/layouts.js` with confidence `"captured"`.

## Releasing

- Bump `version` in `manifest.json` for any user-facing change (patch for fixes, minor for
  features).
- The Chrome Web Store zip contains only `manifest.json` and `src/`.

## Repo hygiene

- **Never commit personal information**: no personal paths (`/Users/...`, home folders,
  usernames), machine details, emails, tokens or secrets in any file, test, comment or commit
  message.
- Keep tracked files minimal. Commit in clean, logical chunks, on a branch.
