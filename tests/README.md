# Tests

These tests record what the extension does today, so any change in behaviour fails a test
and has to be made on purpose. They run the real extension code: nothing is copied or mocked.

## Running

```sh
npm install                      # once
npx playwright install chromium  # once (on Linux: npx playwright install --with-deps chromium)
npm test                         # everything, headless
npx playwright test -g German    # only tests whose name contains "German"
```

Works the same on macOS, Linux and Windows. Everything runs headless and nothing goes to the
network: every page is a local stand-in (`fake-youtube.html`). The extension tests need the
full Chromium build (the only one that loads extensions), started once per test worker; on
macOS that can make the Dock flicker briefly when a run starts.

## Files

| File | What it does |
| --- | --- |
| `extension.spec.js` | Installs the packaged extension (`manifest.json` + `src/`, exactly what ships) in Chromium and presses keys through Chrome's real input pipeline. |
| `script.spec.js` | Loads the real script and CSS into a page and sends events with every field set exactly, for what real input can't control: precise timing, IME composition, AltGraph, unusual pages. |
| `layouts.js` | Keyboard layouts: the event each key produces on each OS/layout, and the expected result. |
| `helpers.js` | Shared setup. |
| `fake-youtube.html` | The stand-in YouTube page. |
| `key-capture.html` | Manual tool for recording real key events (below). |

## What's covered

- **Where it runs:** youtube.com and its subdomains, not other sites, not iframes; the manifest.
- **Every keyboard layout in the README**, on Windows, macOS and Linux, with Ctrl / Win (Super,
  Cmd) / Alt (Option) / Shift / AltGr, dead keys, Caps Lock and IME keys. A test reads the
  README's layout list, so a layout or key added there fails until it has a fixture.
- **Every modifier combination** (Ctrl, Alt, Meta, Shift: all 16) for every kind of key the code
  recognises, and look-alike keys that must do nothing (smart quotes, full-width ＠, ´, ...).
- **Browser languages** (20 locales, including right-to-left).
- **Speeds:** toggling from every speed, 3x / 4x / 5x from every speed, several videos (and
  ones it can't see: iframes, shadow DOM), videos added later, the 100ms debounce at exact
  boundaries.
- **Key timing:** holding a key down, releasing the modifier before the key.
- **Typing:** search box, comments, textarea, and which focused elements block the shortcut.
- **Not interfering:** key events reach YouTube uncancelled; the extension's code is hidden
  from the page; the indicator doesn't block clicks.
- **The speed indicator:** text, position, look, timing, following the video, fullscreen,
  edge cases.
- **No errors:** any uncaught error on the page, the extension's included, fails the test.

Tests marked **[quirk]** lock in behaviour that is probably a bug, for example AltGr + `@` on
German or French Windows shows the indicator but doesn't change the speed. A fix updates that
test in the same commit and says why.

## Real keyboards: `key-capture.html`

A test can only send the event we describe; it can't prove a real keyboard sends it. Each
entry in `layouts.js` has a `confidence` (`high`, `medium`, `unverified`, `captured`).

To check a layout, open `tests/key-capture.html` in Chrome on that machine, switch to the
layout, click the video area and press keys. It shows what Chrome reports (`key`, `code`,
`keyCode`, modifiers, AltGraph, IME composition) and what the real extension did. "Copy
results" gives JSON to add to `layouts.js` with confidence `"captured"`.

## Checking by hand

Some things depend on the OS or YouTube itself. Load the extension unpacked
(`chrome://extensions` → Developer mode → Load unpacked → this folder) and check:

- **Everywhere:** toggle on a watch page; back to 1x after choosing 1.5x in YouTube's menu;
  typing in search, comments and live chat doesn't change the speed; next video (no reload);
  fullscreen, theatre mode, miniplayer, Shorts.
- **Windows:** Win + `` ` `` (Windows may take it); an AltGr layout (German, French); an IME
  (Japanese, Chinese, Korean) switched on.
- **macOS:** Command + `` ` `` (macOS doesn't send keyup while Command is held, and uses it to
  switch windows); Option + `'` (types æ, so nothing happens); non-US layouts with
  `key-capture.html`.
- **Linux:** Super + `` ` `` and Alt + `` ` `` (the desktop may take them); AltGr layouts.
