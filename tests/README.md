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
| `layouts-linux.js` | The Linux entries, captured with real key presses (included by `layouts.js`). |
| `helpers.js` | Shared setup. |
| `fake-youtube.html` | The stand-in YouTube page. |
| `key-capture.html` | Manual tool for recording real key events (below). |
| `keyboard/` | Windows, macOS and Linux, run by hand: real key presses through the system on every layout (below). |

## What's covered

- **Where it runs:** youtube.com and its subdomains, not other sites, not iframes; the manifest.
- **Every keyboard layout in the README**, on Windows, macOS and Linux, with Ctrl / Win (Super,
  Cmd) / Alt (Option) / Shift / AltGr, dead keys, Caps Lock and IME keys. A test reads the
  README's layout list, so a layout or key added there fails until it has a fixture (or is
  listed as a key that doesn't toggle, with the reason). The Windows and Linux fixtures are real
  key presses on each layout (`npm run test:keyboard`), Japanese with its IME switched on too;
  the macOS ones cover US, UK, German, French and Spanish, captured on an ISO keyboard.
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
German or French Windows does nothing (on Linux it toggles), while AltGr + `` ` `` (¦) on UK
English Windows toggles. A fix updates that test in the same commit and says why.

## Real keyboards: `key-capture.html`

A test can only send the event we describe; it can't prove a real keyboard sends it. Each
entry in `layouts.js` has a `confidence` (`high`, `medium`, `unverified`, `captured`).

To check a layout, open `tests/key-capture.html` in Chrome on that machine, switch to the
layout, click the video area and press keys. It shows what Chrome reports (`key`, `code`,
`keyCode`, modifiers, AltGraph, IME composition) and what the real extension did. "Copy
results" gives JSON to add to `layouts.js` with confidence `"captured"`.

## Real key presses on Windows, macOS and Linux: `keyboard/run.js`

```sh
npm run test:keyboard                     # every layout in layouts.js for this system
npm run test:keyboard -- German           # only layouts whose name contains "German"
npm run test:keyboard -- --from windows   # press another system's entries here, record what happens
npm run test:keyboard -- --install-languages   # Windows: add missing languages without asking
```

Run by hand, not part of `npm test`. It presses each of this system's entries in `layouts.js`
through the system's own keyboard handling, so the layout turns it into a character and the
system can take shortcuts, as with a physical keyboard:

- **Windows:** `SendInput` by scan code (`keyboard/send-input.ps1`). Each layout is loaded for
  the session only, so Windows' language settings don't change (checked at the end). Japanese,
  Korean and Chinese keyboards are IMEs, which need their language installed: if one is missing,
  it asks to install it for the run and removes it again at the end (`--install-languages`
  answers yes in advance; without a yes it doesn't run). Skipped: Windows + number keys (Windows
  opens taskbar apps with them).
- **macOS:** Quartz key events by virtual key code (`keyboard/send-input-macos.js`, run with
  the system's `osascript -l JavaScript`, so nothing to install). The terminal must be allowed
  under System Settings > Privacy & Security > Accessibility, or it stops and says so. Layouts
  are chosen through macOS' input sources (ones that weren't enabled are enabled for the run
  and removed again; checked at the end). The key left of 1 on an ISO keyboard (§, or `@` on
  French) is pressed with its own key code; Chrome reports it as `IntlBackslash`, keyCode 192,
  as a real ISO keyboard does. Results may depend on the Mac's keyboard type (ISO, ANSI or
  JIS), which the run can't change: the entries so far were captured on an ISO Mac. Skipped: Command + `` ` `` (macOS takes it to
  switch windows, so no `` ` `` event reaches the page).
- **Linux (X11, including WSL):** XTest by keycode (`keyboard/send-input-linux.py`, needs only
  Python 3 and the standard X libraries), with the layout set by `setxkbmap` and put back
  afterwards. Under WSL the keys go only to Linux apps, not to Windows.

It opens a real Chromium window with the extension, so don't use the keyboard or mouse while it
runs (about a minute); keys are only sent while that window is focused and no modifier is held
on the keyboard, and every key it presses is released again. A press that another app or the
system takes (a global shortcut) is reported, and the window is brought back.

It reports where the event Chrome delivers differs from the fixture, and where the extension
doesn't do what the fixture expects, and saves every captured event to
`test-results/keyboard-<system>.json`. `--from windows` is how the Linux entries were made:
it presses the Windows entries' keys and records what Linux delivers, for
`tests/layouts-linux.js`.

## Checking by hand

Some things depend on the OS or YouTube itself. Load the extension unpacked
(`chrome://extensions` → Developer mode → Load unpacked → this folder) and check:

- **Everywhere:** toggle on a watch page; back to 1x after choosing 1.5x in YouTube's menu;
  typing in search, comments and live chat doesn't change the speed; next video (no reload);
  fullscreen, theatre mode, miniplayer, Shorts.
- **Windows:** Win + `` ` `` (Windows may take it); an AltGr layout (German, French); an IME
  (Japanese, Chinese, Korean) switched on.
- **macOS:** Command + `` ` `` (macOS takes it to switch windows, even with one window open, so
  it does nothing); Option + `'` (types æ, so nothing happens); non-US layouts with
  `key-capture.html`.
- **Linux:** Super + `` ` `` and Alt + `` ` `` (the desktop may take them); AltGr layouts.
