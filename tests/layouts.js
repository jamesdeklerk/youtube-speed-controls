// Keyboard layout fixtures: the key event Chrome delivers for a key press on a given OS and
// keyboard layout, and what the extension does with it. Covers every layout in README.md.
//
// expect:
//   "toggle"          1x -> 2x, and anything other than 1x -> 1x
//   "3x" "4x" "5x"
//   "none"            speed unchanged, no indicator
//   "indicator-only"  speed unchanged, but the indicator is shown (current behaviour for
//                     unsupported modifier combinations, e.g. Ctrl + Alt)
//
// confidence: how sure we are that real hardware produces this event.
//   "high"         standard values (US layout)
//   "medium"       worked out from the layout's key positions
//   "unverified"   best guess
//   "captured"     a real key press, recorded with tests/key-capture.html, or on Windows, macOS
//                  and Linux with `npm run test:keyboard` (presses go through the system and its
//                  keyboard layout; Windows + number keys can't be pressed on Windows, as it
//                  opens taskbar apps with them, nor Command + ` on macOS, which takes it)
//
// On Windows, keyCode is the layout's virtual key code, so 192 (VK_OEM_3) is whatever key
// the layout puts there: ` on US, ' on UK, ö on German, ù on French, ñ on Spanish...
// macOS and Linux derive keyCode differently, so their non-US layouts need capturing.
//
// The event is the keyup, the only one the extension reads. It can differ from the keydown:
// with AltGr on Windows, the keydown has the AltGr character but the keyup doesn't (below).
// noKeyup: true means no keyup reaches the page at all (some dead keys on Linux); the event is
// then the keydown, and the tests send only that.

const fixtures = [];

const add = (os, layout, label, event, expect, confidence, note = "") =>
    fixtures.push({ os, layout, label, event, expect, confidence, note });

// Holding Ctrl / Win / Alt doesn't change the reported key on Windows, so every key that
// toggles there also gives 3x / 4x / 5x with those modifiers.
const MODIFIER_NAMES = {
    windows: { ctrlKey: "Ctrl", metaKey: "Windows", altKey: "Alt" },
};
const MODIFIER_SPEEDS = { ctrlKey: "3x", metaKey: "4x", altKey: "5x" };

const addToggleKey = (os, layout, label, event, confidence, note = "") => {
    add(os, layout, label, event, "toggle", confidence, note);
    for (const [mod, name] of Object.entries(MODIFIER_NAMES[os]))
        add(os, layout, `${name} + ${label}`, { ...event, [mod]: true }, MODIFIER_SPEEDS[mod], confidence, note);
};

const CAPTURED = "captured";

// AltGr on Windows, as Chrome reports it in the keyup: AltGraph, without Ctrl or Alt, and the
// key's own character (q, à, 2...), not the AltGr one (the keydown has @). So the extension
// only reacts if that key is one it recognises anyway (keyCode 192, or `).
const ALTGR = { altGraph: true };
const ALTGR_NOTE = "Chrome's keyup for AltGr has the key's own character, not the AltGr one, and no Ctrl or Alt";

// ---------------------------------------------------------------------------------------
// US English: Windows
// ---------------------------------------------------------------------------------------
{
    const os = "windows";
    const c = CAPTURED;
    addToggleKey(os, "US English", "`", { key: "`", code: "Backquote", keyCode: 192 }, c);
    addToggleKey(os, "US English", "'", { key: "'", code: "Quote", keyCode: 222 }, c);
    addToggleKey(os, "US English", "Shift + ` (~)", { key: "~", code: "Backquote", keyCode: 192, shiftKey: true }, c);
    addToggleKey(os, "US English", "Shift + ' (\")", { key: '"', code: "Quote", keyCode: 222, shiftKey: true }, c);
    addToggleKey(os, "US English", "Shift + 2 (@)", { key: "@", code: "Digit2", keyCode: 50, shiftKey: true }, c);
    add(os, "US English", "Ctrl + Alt + `", { key: "`", code: "Backquote", keyCode: 192, ctrlKey: true, altKey: true }, "indicator-only", c);
    add(os, "US English", "2", { key: "2", code: "Digit2", keyCode: 50 }, "none", c);
    add(os, "US English", ";", { key: ";", code: "Semicolon", keyCode: 186 }, "none", c);
}

// ---------------------------------------------------------------------------------------
// US English: macOS (Option changes the character, so it's listed key by key)
// ---------------------------------------------------------------------------------------
const MAC_CMD_NOTE = "the keyup arrives while Command is held (checked with `npm run test:keyboard`)";
const MAC_CMD_BACKQUOTE_NOTE = "macOS takes Command + ` (Move focus to next window, on by default), even with one window " +
    "open: the page gets the Command key but no ` event, so this does nothing. The event and result are what the " +
    "extension would do if the event arrived (not checked with that macOS shortcut turned off)";
add("mac", "US English", "`", { key: "`", code: "Backquote", keyCode: 192 }, "toggle", "high");
add("mac", "US English", "Control + `", { key: "`", code: "Backquote", keyCode: 192, ctrlKey: true }, "3x", "high");
add("mac", "US English", "Command + `", { key: "`", code: "Backquote", keyCode: 192, metaKey: true }, "4x", "high", MAC_CMD_BACKQUOTE_NOTE);
add("mac", "US English", "Option + ` (dead key)", { key: "Dead", code: "Backquote", keyCode: 192, altKey: true }, "5x", "high", "matches through keyCode 192");
add("mac", "US English", "Shift + ` (~)", { key: "~", code: "Backquote", keyCode: 192, shiftKey: true }, "toggle", "high");
add("mac", "US English", "'", { key: "'", code: "Quote", keyCode: 222 }, "toggle", "high");
add("mac", "US English", "Control + '", { key: "'", code: "Quote", keyCode: 222, ctrlKey: true }, "3x", "high");
add("mac", "US English", "Command + '", { key: "'", code: "Quote", keyCode: 222, metaKey: true }, "4x", "high", MAC_CMD_NOTE);
add("mac", "US English", "Option + ' (æ)", { key: "æ", code: "Quote", keyCode: 222, altKey: true }, "none", "medium", "Option changes the character, so no 5x");
add("mac", "US English", "Shift + ' (\")", { key: '"', code: "Quote", keyCode: 222, shiftKey: true }, "toggle", "high");
add("mac", "US English", "Shift + 2 (@)", { key: "@", code: "Digit2", keyCode: 50, shiftKey: true }, "toggle", "high");
add("mac", "US English", "Control + Shift + 2 (@)", { key: "@", code: "Digit2", keyCode: 50, shiftKey: true, ctrlKey: true }, "3x", "high");
add("mac", "US English", "Option + Shift + 2 (€)", { key: "€", code: "Digit2", keyCode: 50, shiftKey: true, altKey: true }, "none", "medium", "Option changes the character, so no 5x");
add("mac", "US English", "Control + Option + `", { key: "Dead", code: "Backquote", keyCode: 192, ctrlKey: true, altKey: true }, "indicator-only", "medium");

// The § key, left of 1 on ISO keyboards (ANSI keyboards, as on most US Macs, don't have it).
// Captured on an ISO Mac with `npm run test:keyboard`; §, Control + §, Command + § and
// Option + § also with its real keyboard (tests/key-capture.html). Chrome reports the key as
// IntlBackslash, keyCode 192.
const SECTION = { code: "IntlBackslash", keyCode: 192 };
add("mac", "US English", "§ (ISO keyboard)", { key: "§", ...SECTION }, "toggle", CAPTURED, "matches through keyCode 192");
add("mac", "US English", "Shift + § (±)", { key: "±", ...SECTION, shiftKey: true }, "toggle", CAPTURED, "matches through keyCode 192");
add("mac", "US English", "Control + § (0)", { key: "0", code: "IntlBackslash", keyCode: 48, ctrlKey: true }, "none", CAPTURED,
    "macOS' US layout turns Control + § into 0, so no 3x: Control + ` or Control + ' work");
add("mac", "US English", "Command + §", { key: "§", ...SECTION, metaKey: true }, "4x", CAPTURED,
    "unlike Command + `, macOS doesn't take it");
add("mac", "US English", "Option + §", { key: "§", ...SECTION, altKey: true }, "5x", CAPTURED, "matches through keyCode 192");

// ---------------------------------------------------------------------------------------
// UK English: macOS ("British"), captured on an ISO Mac with `npm run test:keyboard`
// ---------------------------------------------------------------------------------------
add("mac", "UK English", "§", { key: "§", ...SECTION }, "toggle", CAPTURED, "matches through keyCode 192");
add("mac", "UK English", "Shift + § (±)", { key: "±", ...SECTION, shiftKey: true }, "toggle", CAPTURED, "matches through keyCode 192");
add("mac", "UK English", "Control + § (`)", { key: "`", ...SECTION, ctrlKey: true }, "3x", CAPTURED, "on the UK layout Control + § gives ` (on the US layout, 0)");
add("mac", "UK English", "Command + §", { key: "§", ...SECTION, metaKey: true }, "4x", CAPTURED);
add("mac", "UK English", "Option + §", { key: "Unidentified", ...SECTION, altKey: true }, "5x", CAPTURED, "matches through keyCode 192");
add("mac", "UK English", "`", { key: "`", code: "Backquote", keyCode: 192 }, "toggle", CAPTURED);
add("mac", "UK English", "Control + `", { key: "`", code: "Backquote", keyCode: 192, ctrlKey: true }, "3x", CAPTURED);
add("mac", "UK English", "Option + ` (dead key)", { key: "Dead", code: "Backquote", keyCode: 192, altKey: true }, "5x", CAPTURED, "matches through keyCode 192");
add("mac", "UK English", "'", { key: "'", code: "Quote", keyCode: 222 }, "toggle", CAPTURED);
add("mac", "UK English", "Command + '", { key: "'", code: "Quote", keyCode: 222, metaKey: true }, "4x", CAPTURED, MAC_CMD_NOTE);
add("mac", "UK English", "Shift + 2 (@)", { key: "@", code: "Digit2", keyCode: 50, shiftKey: true }, "toggle", CAPTURED);

// ---------------------------------------------------------------------------------------
// Other layouts on Windows
// ---------------------------------------------------------------------------------------
const W = "windows";

// US-International: ` ' " are dead keys
addToggleKey(W, "US-International", "` (dead key)", { key: "Dead", code: "Backquote", keyCode: 192 }, CAPTURED, "matches through keyCode 192");
add(W, "US-International", "' (dead key)", { key: "Dead", code: "Quote", keyCode: 222 }, "none", CAPTURED, "README suggests @ instead");
add(W, "US-International", "Shift + ' (dead key)", { key: "Dead", code: "Quote", keyCode: 222, shiftKey: true }, "none", CAPTURED);
addToggleKey(W, "US-International", "Shift + 2 (@)", { key: "@", code: "Digit2", keyCode: 50, shiftKey: true }, CAPTURED);

addToggleKey(W, "UK English", "`", { key: "`", code: "Backquote", keyCode: 223 }, CAPTURED, "matches through key; keyCode is 223 on UK");
addToggleKey(W, "UK English", "' (next to Enter)", { key: "'", code: "Quote", keyCode: 192 }, CAPTURED);
addToggleKey(W, "UK English", "Shift + ' (@)", { key: "@", code: "Quote", keyCode: 192, shiftKey: true }, CAPTURED);
addToggleKey(W, "UK English", "Shift + 2 (\")", { key: '"', code: "Digit2", keyCode: 50, shiftKey: true }, CAPTURED);
add(W, "UK English", "AltGr + ` (¦)", { key: "`", code: "Backquote", keyCode: 223, ...ALTGR }, "toggle", CAPTURED, ALTGR_NOTE);

addToggleKey(W, "Japanese", "@", { key: "@", code: "BracketLeft", keyCode: 192 }, CAPTURED);
addToggleKey(W, "Japanese", "Shift + @ (`)", { key: "`", code: "BracketLeft", keyCode: 192, shiftKey: true }, CAPTURED);
addToggleKey(W, "Japanese", "Shift + 2 (\")", { key: '"', code: "Digit2", keyCode: 50, shiftKey: true }, CAPTURED);
addToggleKey(W, "Japanese", "Shift + 7 (')", { key: "'", code: "Digit7", keyCode: 55, shiftKey: true }, CAPTURED);

addToggleKey(W, "Turkish Q", "\" (left of 1)", { key: '"', code: "Backquote", keyCode: 192 }, CAPTURED);

addToggleKey(W, "German", "ö", { key: "ö", code: "Semicolon", keyCode: 192 }, CAPTURED);
addToggleKey(W, "German", "Shift + ö (Ö)", { key: "Ö", code: "Semicolon", keyCode: 192, shiftKey: true }, CAPTURED);
addToggleKey(W, "German", "Shift + 2 (\")", { key: '"', code: "Digit2", keyCode: 50, shiftKey: true }, CAPTURED);
addToggleKey(W, "German", "Shift + # (')", { key: "'", code: "Backslash", keyCode: 191, shiftKey: true }, CAPTURED);
add(W, "German", "AltGr + Q (@)", { key: "q", code: "KeyQ", keyCode: 81, ...ALTGR }, "none", CAPTURED, ALTGR_NOTE);
add(W, "German", "^ (dead key, left of 1)", { key: "Dead", code: "Backquote", keyCode: 220 }, "none", CAPTURED);
add(W, "German", "ä", { key: "ä", code: "Quote", keyCode: 222 }, "none", CAPTURED);

addToggleKey(W, "French", "ù", { key: "ù", code: "Quote", keyCode: 192 }, CAPTURED);
addToggleKey(W, "French", "' (4 key)", { key: "'", code: "Digit4", keyCode: 52 }, CAPTURED);
addToggleKey(W, "French", "\" (3 key)", { key: '"', code: "Digit3", keyCode: 51 }, CAPTURED);
add(W, "French", "AltGr + à (@)", { key: "à", code: "Digit0", keyCode: 48, ...ALTGR }, "none", CAPTURED, ALTGR_NOTE);
add(W, "French", "² (left of 1)", { key: "²", code: "Backquote", keyCode: 222 }, "none", CAPTURED);

addToggleKey(W, "Spanish", "ñ", { key: "ñ", code: "Semicolon", keyCode: 192 }, CAPTURED);
addToggleKey(W, "Spanish", "' (right of 0)", { key: "'", code: "Minus", keyCode: 219 }, CAPTURED);
addToggleKey(W, "Spanish", "Shift + 2 (\")", { key: '"', code: "Digit2", keyCode: 50, shiftKey: true }, CAPTURED);
add(W, "Spanish", "AltGr + 2 (@)", { key: "2", code: "Digit2", keyCode: 50, ...ALTGR }, "none", CAPTURED, ALTGR_NOTE);
add(W, "Spanish", "º (left of 1)", { key: "º", code: "Backquote", keyCode: 220 }, "none", CAPTURED);

addToggleKey(W, "Portuguese", "' (right of 0)", { key: "'", code: "Minus", keyCode: 219 }, CAPTURED);
addToggleKey(W, "Portuguese", "Shift + 2 (\")", { key: '"', code: "Digit2", keyCode: 50, shiftKey: true }, CAPTURED);
add(W, "Portuguese", "AltGr + 2 (@)", { key: "2", code: "Digit2", keyCode: 50, ...ALTGR }, "none", CAPTURED, ALTGR_NOTE);

addToggleKey(W, "Italian", "ò", { key: "ò", code: "Semicolon", keyCode: 192 }, CAPTURED);
addToggleKey(W, "Italian", "' (right of 0)", { key: "'", code: "Minus", keyCode: 219 }, CAPTURED);
add(W, "Italian", "AltGr + ò (@)", { key: "ò", code: "Semicolon", keyCode: 192, ...ALTGR }, "toggle", CAPTURED, ALTGR_NOTE + "; toggles through keyCode 192");

addToggleKey(W, "Polish (programmer)", "`", { key: "`", code: "Backquote", keyCode: 192 }, CAPTURED);

addToggleKey(W, "Russian", "ё", { key: "ё", code: "Backquote", keyCode: 192 }, CAPTURED);
addToggleKey(W, "Russian", "Shift + 2 (\")", { key: '"', code: "Digit2", keyCode: 50, shiftKey: true }, CAPTURED);
add(W, "Russian", "э", { key: "э", code: "Quote", keyCode: 222 }, "none", CAPTURED);

addToggleKey(W, "Arabic", "ذ", { key: "ذ", code: "Backquote", keyCode: 192 }, CAPTURED);
add(W, "Arabic", "Shift + ] (>)", { key: ">", code: "BracketRight", keyCode: 221, shiftKey: true }, "none", CAPTURED, "README lists >, but it isn't a key the extension recognises");

addToggleKey(W, "Hebrew", "; (left of 1)", { key: ";", code: "Backquote", keyCode: 192 }, CAPTURED);

addToggleKey(W, "Korean", "`", { key: "`", code: "Backquote", keyCode: 192 }, CAPTURED);
addToggleKey(W, "Chinese (Pinyin)", "`", { key: "`", code: "Backquote", keyCode: 192 }, CAPTURED);
addToggleKey(W, "Vietnamese", "`", { key: "`", code: "Backquote", keyCode: 192 }, CAPTURED);

addToggleKey(W, "India (General)", "`", { key: "`", code: "Backquote", keyCode: 192 }, CAPTURED);
addToggleKey(W, "India (Devanagari)", "ॊ", { key: "ॊ", code: "Backquote", keyCode: 192 }, CAPTURED);
addToggleKey(W, "India (Bengali)", "॥", { key: "॥", code: "Backquote", keyCode: 192 }, CAPTURED, "Bengali - INSCRIPT layout");
addToggleKey(W, "India (Bengali, older layout)", "key left of 1 (no character)", { key: "Unidentified", code: "Backquote", keyCode: 192 }, CAPTURED, "matches through keyCode 192");
addToggleKey(W, "India (Nepali)", "ञ", { key: "ञ", code: "Backquote", keyCode: 192 }, CAPTURED);

addToggleKey(W, "Dutch", "@ (left of 1)", { key: "@", code: "Backquote", keyCode: 222 }, CAPTURED, "matches through key");
addToggleKey(W, "Dutch", "Shift + 2 (\")", { key: '"', code: "Digit2", keyCode: 50, shiftKey: true }, CAPTURED);
addToggleKey(W, "Dutch", "´ (dead key, next to Enter)", { key: "Dead", code: "Quote", keyCode: 192 }, CAPTURED, "matches through keyCode 192");
addToggleKey(W, "Dutch", "Shift + ´ (` dead key)", { key: "Dead", code: "Quote", keyCode: 192, shiftKey: true }, CAPTURED, "matches through keyCode 192. README lists ù, which is typed with this dead key and then u");

// ---------------------------------------------------------------------------------------
// Linux: every layout, captured (tests/layouts-linux.js). Unlike Windows, AltGr + @ toggles,
// and some dead keys send no keyup at all.
// ---------------------------------------------------------------------------------------
for (const [layout, label, event, expect, note] of require("./layouts-linux"))
    add("linux", layout, label, event, expect, CAPTURED, note);

// ---------------------------------------------------------------------------------------
// macOS: @ is typed with Option (which the extension reads as Alt), except on French
add("mac", "German", "Option + L (@)", { key: "@", code: "KeyL", keyCode: 76, altKey: true }, "5x", CAPTURED,
    "Option counts as Alt, so @ gives 5x rather than a toggle");
add("mac", "Spanish", "Option + 2 (@)", { key: "@", code: "Digit2", keyCode: 50, altKey: true }, "5x", CAPTURED,
    "Option counts as Alt, so @ gives 5x rather than a toggle. macOS' \"Spanish\" layout (com.apple.keylayout.Spanish-ISO); " +
    "\"Spanish – Legacy\" (com.apple.keylayout.Spanish) gives “ here instead");
add("mac", "French", "@ (key left of 1)", { key: "@", code: "IntlBackslash", keyCode: 192 }, "toggle", CAPTURED,
    "captured on an ISO Mac with `npm run test:keyboard`; Chrome reports this key as IntlBackslash (the same key as § " +
    "on US and UK keyboards, checked with a real ISO keyboard)");

// IME switched on (here Japanese, in the search box): while typing in the box the IME takes the
// keys (Process / 229, and the extension ignores text fields anyway). Back on the page, Chrome
// bypasses the IME and the key arrives as usual.
add(W, "Japanese", "@ with the IME switched on (after typing in the search box)", { key: "@", code: "BracketLeft", keyCode: 192 }, "toggle", CAPTURED,
    "captured by switching the IME on and typing in the search box, then pressing @ on the page");

module.exports = fixtures;
