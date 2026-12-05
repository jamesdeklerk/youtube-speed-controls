# Tests

These are **characterization tests**: they record what the extension does today, so any
change in behaviour shows up as a failing test and has to be made on purpose.

The tests load the **real, unmodified** `src/javascript/script.js` and `src/css/styles.css`
into a fresh iframe for every test, so no state carries over between tests. There are no
dependencies: just Chrome (and Python 3 for the headless runner).

## Running

**Any OS, in the browser:** open `tests/index.html` in Chrome (double-click it). Results
appear on the page. Use the filter box to run a subset (e.g. `German`, `debounce`). One
test (the key-capture smoke test) is skipped in this mode, because Chrome doesn't let
`file://` pages access each other.

**Headless (macOS / Linux / Windows):**

```sh
python3 tests/run_headless.py            # everything
python3 tests/run_headless.py German     # only tests whose name contains "German"
```

On Windows use `py tests\run_headless.py`. Set `CHROME=/path/to/chrome` if Chrome isn't
found. The exit code is 0 if everything passes.

## What's covered

| Area | File | Notes |
| --- | --- | --- |
| Keyboard layouts × OS × modifiers | `fixtures/layouts.js` | Every layout in the main README, plus modifier variants (3x/4x/5x), Shift, AltGr, dead keys, IME, unrelated keys |
| Toggle and speed logic | `spec.js` | 1x↔2x, toggling back from any speed, 3x/4x/5x from every starting speed |
| Multiple videos | `spec.js` | All videos change, including off-screen ones and ones added after load |
| Debounce (100ms) | `spec.js` | Exact boundaries (99 / 100ms), across shortcuts, unrelated keys |
| Text fields | `spec.js` | input, textarea, contenteditable (YouTube comments), select, button, shadow DOM |
| Speed indicator | `spec.js` | Text, position, which video, animation timing, following the video, CSS |

Tests tagged **quirk** lock in current behaviour that is probably a bug (for example,
Ctrl + Alt + ` shows the indicator without changing the speed). If a fix changes one,
update that test in the same commit and explain why.

### How sure are the layout fixtures?

A test can only fire the event we *describe*; it can't prove that a real keyboard produces
that event. Each fixture therefore has a `confidence`:

- `high`: standard values (US layout).
- `medium`: worked out from the layout's documented key positions / Windows virtual key codes.
- `unverified`: a best guess.
- `captured`: recorded on real hardware with `key-capture.html`.

Raise the confidence by capturing real events (next section).

## Capturing real key events: `tests/key-capture.html`

Open it in Chrome on the machine and keyboard layout you want to check, click the video
area, and press keys. For every key press it shows exactly what Chrome reports (`key`,
`code`, `keyCode`, modifiers, AltGraph, IME composition) and what the real extension script
did (e.g. `1x -> 2x`, `indicator only`, `nothing`). "Copy results" gives JSON you can turn
into fixtures with confidence `"captured"`.

## Manual checklist (things automated tests can't cover)

These depend on the OS, the real keyboard, or YouTube itself. Run them with the extension
loaded unpacked (`chrome://extensions` → Developer mode → Load unpacked → repo folder), and
record the results for each OS before and after any fix.

### All platforms, on youtube.com

- [ ] Watch page: `` ` `` toggles 1x ↔ 2x and the indicator appears centred on the video.
- [ ] After changing speed with YouTube's own menu (e.g. 1.5x), `` ` `` goes back to 1x.
- [ ] Typing `` ` ``, `'`, `"` or `@` in the search box, a comment, or the live chat does not change the speed.
- [ ] Navigating to another video (no page reload) still works.
- [ ] Fullscreen (`f`): the speed changes; note whether the indicator is visible.
- [ ] Theatre mode, miniplayer, Shorts, and the home page with hover previews: note the behaviour.
- [ ] Scrolling while the indicator is visible: note whether it follows the video.

### Windows

- [ ] `` ` `` / `Ctrl` + `` ` `` / `Win` + `` ` `` / `Alt` + `` ` `` give 2x / 3x / 4x / 5x.
- [ ] `Win` + `` ` ``: check whether Windows intercepts it.
- [ ] A layout that needs AltGr for `@` (German `AltGr+Q`, French `AltGr+à`): note what happens (the tests expect: speed unchanged, indicator shown).
- [ ] Japanese / Chinese / Korean IME switched on: `` ` `` / `@` still toggle.
- [ ] Each layout in the README via `key-capture.html`.

### macOS

- [ ] `` ` `` / `Control` + `` ` `` / `Option` + `` ` ``: 2x / 3x / 5x.
- [ ] `Command` + `` ` ``: macOS doesn't fire `keyup` for keys pressed while Command is held, and uses Cmd+` to cycle windows. Note whether 4x works at all.
- [ ] `Option` + `'` and `Option` + `@` (expected: nothing, because Option changes the character).
- [ ] Non-US layouts (German, French, ...) via `key-capture.html`: macOS reports `keyCode` differently from Windows, so the `ö`/`ù`/`ñ` style keys may behave differently.

### Linux

- [ ] `` ` `` / `Ctrl` / `Super` / `Alt` + `` ` ``: 2x / 3x / 4x / 5x (the desktop may intercept `Super` or `Alt` + `` ` ``).
- [ ] AltGr layouts and the README layouts via `key-capture.html`.

## Packaging note

`tests/` (and `index.html` at the repo root) aren't used by the extension. Leave them out
of the zip you upload to the Chrome Web Store; include only `manifest.json` and `src/`.
