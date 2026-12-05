// Keyboard layout fixtures: the key event Chrome delivers for a key press on a given OS and
// keyboard layout, and what the extension does with it. Covers every layout in README.md.
//
// expect:
//   "toggle"          1x -> 2x, and anything other than 1x -> 1x
//   "3x" "4x" "5x"
//   "none"            speed unchanged, no indicator
//   "indicator-only"  speed unchanged, but the indicator is shown (current behaviour for
//                     unsupported modifier combinations, e.g. Ctrl + Alt, which is how
//                     Windows reports AltGr)
//
// confidence: how sure we are that real hardware produces this event.
//   "high"        standard values (US layout)
//   "medium"      worked out from the layout's key positions / Windows virtual key codes
//   "unverified"  best guess
//   "captured"    recorded on real hardware with tests/key-capture.html
//
// On Windows, keyCode is the layout's virtual key code, so 192 (VK_OEM_3) is whatever key
// the layout puts there: ` on US, ' on UK, ö on German, ù on French, ñ on Spanish...
// macOS and Linux derive keyCode differently, so their non-US layouts need capturing.

const fixtures = [];

const add = (os, layout, label, event, expect, confidence, note = "") =>
    fixtures.push({ os, layout, label, event, expect, confidence, note });

// Holding Ctrl / Win / Alt doesn't change the reported key on Windows and Linux, so every
// key that toggles there also gives 3x / 4x / 5x with those modifiers.
const MODIFIER_NAMES = {
    windows: { ctrlKey: "Ctrl", metaKey: "Windows", altKey: "Alt" },
    linux: { ctrlKey: "Ctrl", metaKey: "Super", altKey: "Alt" },
};
const MODIFIER_SPEEDS = { ctrlKey: "3x", metaKey: "4x", altKey: "5x" };

const addToggleKey = (os, layout, label, event, confidence, note = "") => {
    add(os, layout, label, event, "toggle", confidence, note);
    for (const [mod, name] of Object.entries(MODIFIER_NAMES[os]))
        add(os, layout, `${name} + ${label}`, { ...event, [mod]: true }, MODIFIER_SPEEDS[mod], confidence, note);
};

// AltGr is reported as Ctrl + Alt on Windows
const ALTGR = { ctrlKey: true, altKey: true, altGraph: true };
const ALTGR_NOTE = "AltGr is reported as Ctrl + Alt on Windows: the speed doesn't change but the indicator shows";

// ---------------------------------------------------------------------------------------
// US English: Windows and Linux
// ---------------------------------------------------------------------------------------
for (const os of ["windows", "linux"]) {
    const c = os === "windows" ? "high" : "medium";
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
const MAC_CMD_NOTE = "macOS may not deliver keyup while Command is held, and uses Cmd + ` to switch windows: check by hand";
add("mac", "US English", "`", { key: "`", code: "Backquote", keyCode: 192 }, "toggle", "high");
add("mac", "US English", "Control + `", { key: "`", code: "Backquote", keyCode: 192, ctrlKey: true }, "3x", "high");
add("mac", "US English", "Command + `", { key: "`", code: "Backquote", keyCode: 192, metaKey: true }, "4x", "high", MAC_CMD_NOTE);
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

// ---------------------------------------------------------------------------------------
// Other layouts on Windows
// ---------------------------------------------------------------------------------------
const W = "windows";

// US-International: ` ' " are dead keys
addToggleKey(W, "US-International", "` (dead key)", { key: "Dead", code: "Backquote", keyCode: 192 }, "medium", "matches through keyCode 192");
add(W, "US-International", "' (dead key)", { key: "Dead", code: "Quote", keyCode: 222 }, "none", "medium", "README suggests @ instead");
add(W, "US-International", "Shift + ' (dead key)", { key: "Dead", code: "Quote", keyCode: 222, shiftKey: true }, "none", "medium");
addToggleKey(W, "US-International", "Shift + 2 (@)", { key: "@", code: "Digit2", keyCode: 50, shiftKey: true }, "medium");

addToggleKey(W, "UK English", "`", { key: "`", code: "Backquote", keyCode: 223 }, "medium", "matches through key; keyCode is 223 on UK");
addToggleKey(W, "UK English", "' (next to Enter)", { key: "'", code: "Quote", keyCode: 192 }, "medium");
addToggleKey(W, "UK English", "Shift + ' (@)", { key: "@", code: "Quote", keyCode: 192, shiftKey: true }, "medium");
addToggleKey(W, "UK English", "Shift + 2 (\")", { key: '"', code: "Digit2", keyCode: 50, shiftKey: true }, "medium");
add(W, "UK English", "AltGr + ` (¦)", { key: "¦", code: "Backquote", keyCode: 223, ...ALTGR }, "none", "medium");

addToggleKey(W, "Japanese", "@", { key: "@", code: "BracketLeft", keyCode: 192 }, "medium");
addToggleKey(W, "Japanese", "Shift + @ (`)", { key: "`", code: "BracketLeft", keyCode: 192, shiftKey: true }, "medium");
addToggleKey(W, "Japanese", "Shift + 2 (\")", { key: '"', code: "Digit2", keyCode: 50, shiftKey: true }, "medium");
addToggleKey(W, "Japanese", "Shift + 7 (')", { key: "'", code: "Digit7", keyCode: 55, shiftKey: true }, "medium");

addToggleKey(W, "Turkish Q", "\" (left of 1)", { key: '"', code: "Backquote", keyCode: 192 }, "medium");

addToggleKey(W, "German", "ö", { key: "ö", code: "Semicolon", keyCode: 192 }, "medium");
addToggleKey(W, "German", "Shift + ö (Ö)", { key: "Ö", code: "Semicolon", keyCode: 192, shiftKey: true }, "medium");
addToggleKey(W, "German", "Shift + 2 (\")", { key: '"', code: "Digit2", keyCode: 50, shiftKey: true }, "medium");
addToggleKey(W, "German", "Shift + # (')", { key: "'", code: "Backslash", keyCode: 191, shiftKey: true }, "medium");
add(W, "German", "AltGr + Q (@)", { key: "@", code: "KeyQ", keyCode: 81, ...ALTGR }, "indicator-only", "medium", ALTGR_NOTE);
add(W, "German", "^ (dead key, left of 1)", { key: "Dead", code: "Backquote", keyCode: 220 }, "none", "medium");
add(W, "German", "ä", { key: "ä", code: "Quote", keyCode: 222 }, "none", "medium");

addToggleKey(W, "French", "ù", { key: "ù", code: "Quote", keyCode: 192 }, "medium");
addToggleKey(W, "French", "' (4 key)", { key: "'", code: "Digit4", keyCode: 52 }, "medium");
addToggleKey(W, "French", "\" (3 key)", { key: '"', code: "Digit3", keyCode: 51 }, "medium");
add(W, "French", "AltGr + à (@)", { key: "@", code: "Digit0", keyCode: 48, ...ALTGR }, "indicator-only", "medium", ALTGR_NOTE);
add(W, "French", "² (left of 1)", { key: "²", code: "Backquote", keyCode: 222 }, "none", "medium");

addToggleKey(W, "Spanish", "ñ", { key: "ñ", code: "Semicolon", keyCode: 192 }, "medium");
addToggleKey(W, "Spanish", "' (right of 0)", { key: "'", code: "Minus", keyCode: 219 }, "medium");
addToggleKey(W, "Spanish", "Shift + 2 (\")", { key: '"', code: "Digit2", keyCode: 50, shiftKey: true }, "medium");
add(W, "Spanish", "AltGr + 2 (@)", { key: "@", code: "Digit2", keyCode: 50, ...ALTGR }, "indicator-only", "medium", ALTGR_NOTE);
add(W, "Spanish", "º (left of 1)", { key: "º", code: "Backquote", keyCode: 220 }, "none", "medium");

addToggleKey(W, "Portuguese", "' (right of 0)", { key: "'", code: "Minus", keyCode: 219 }, "medium");
addToggleKey(W, "Portuguese", "Shift + 2 (\")", { key: '"', code: "Digit2", keyCode: 50, shiftKey: true }, "medium");
add(W, "Portuguese", "AltGr + 2 (@)", { key: "@", code: "Digit2", keyCode: 50, ...ALTGR }, "indicator-only", "medium", ALTGR_NOTE);

addToggleKey(W, "Italian", "ò", { key: "ò", code: "Semicolon", keyCode: 192 }, "medium");
addToggleKey(W, "Italian", "' (right of 0)", { key: "'", code: "Minus", keyCode: 219 }, "medium");
add(W, "Italian", "AltGr + ò (@)", { key: "@", code: "Semicolon", keyCode: 192, ...ALTGR }, "indicator-only", "medium", ALTGR_NOTE);

addToggleKey(W, "Polish (programmer)", "`", { key: "`", code: "Backquote", keyCode: 192 }, "medium");

addToggleKey(W, "Russian", "ё", { key: "ё", code: "Backquote", keyCode: 192 }, "medium");
addToggleKey(W, "Russian", "Shift + 2 (\")", { key: '"', code: "Digit2", keyCode: 50, shiftKey: true }, "medium");
add(W, "Russian", "э", { key: "э", code: "Quote", keyCode: 222 }, "none", "medium");

addToggleKey(W, "Arabic", "ذ", { key: "ذ", code: "Backquote", keyCode: 192 }, "medium");
addToggleKey(W, "Arabic", ">", { key: ">", code: "Backquote", keyCode: 192 }, "unverified", "README lists >; assumed to be on the VK_OEM_3 key");

addToggleKey(W, "Hebrew", "; (left of 1)", { key: ";", code: "Backquote", keyCode: 192 }, "medium");

addToggleKey(W, "Korean", "`", { key: "`", code: "Backquote", keyCode: 192 }, "medium");
addToggleKey(W, "Chinese (Pinyin)", "`", { key: "`", code: "Backquote", keyCode: 192 }, "medium");
addToggleKey(W, "Vietnamese", "`", { key: "`", code: "Backquote", keyCode: 192 }, "unverified");

addToggleKey(W, "India (General)", "`", { key: "`", code: "Backquote", keyCode: 192 }, "medium");
addToggleKey(W, "India (Devanagari)", "ॊ", { key: "ॊ", code: "Backquote", keyCode: 192 }, "unverified");
addToggleKey(W, "India (Bengali)", "॥", { key: "॥", code: "Backquote", keyCode: 192 }, "unverified");
addToggleKey(W, "India (Nepali)", "ञ", { key: "ञ", code: "Backquote", keyCode: 192 }, "unverified");

addToggleKey(W, "Dutch", "@ (left of 1)", { key: "@", code: "Backquote", keyCode: 222 }, "unverified", "matches through key");
addToggleKey(W, "Dutch", "Shift + 2 (\")", { key: '"', code: "Digit2", keyCode: 50, shiftKey: true }, "unverified");
addToggleKey(W, "Dutch", "ù", { key: "ù", code: "Quote", keyCode: 192 }, "unverified", "README lists ù; assumed to be on the VK_OEM_3 key");

// ---------------------------------------------------------------------------------------
// @ on layouts that need AltGr (Windows, above) or Option (macOS) for it
// ---------------------------------------------------------------------------------------
// Linux reports AltGr as its own modifier, without Ctrl or Alt, so @ toggles there
for (const [layout, label, code, keyCode] of [
    ["German", "AltGr + Q (@)", "KeyQ", 81],
    ["French", "AltGr + à (@)", "Digit0", 48],
    ["Spanish", "AltGr + 2 (@)", "Digit2", 50],
    ["Italian", "AltGr + ò (@)", "Semicolon", 186],
    ["Portuguese", "AltGr + 2 (@)", "Digit2", 50],
])
    add("linux", layout, label, { key: "@", code, keyCode, altGraph: true }, "toggle", "unverified",
        "assumes Linux reports AltGr without Ctrl/Alt");

// macOS: @ is typed with Option (which the extension reads as Alt), except on French
add("mac", "German", "Option + L (@)", { key: "@", code: "KeyL", keyCode: 76, altKey: true }, "5x", "unverified",
    "Option counts as Alt, so @ gives 5x rather than a toggle");
add("mac", "Spanish", "Option + 2 (@)", { key: "@", code: "Digit2", keyCode: 50, altKey: true }, "5x", "unverified",
    "Option counts as Alt, so @ gives 5x rather than a toggle");
add("mac", "French", "@ (key left of 1)", { key: "@", code: "Backquote", keyCode: 192 }, "toggle", "unverified");

// IME switched on (Japanese / Chinese / Korean): keys the IME takes over report "Process" / 229
add(W, "IME on", "key taken by the IME (Process, 229)", { key: "Process", code: "Backquote", keyCode: 229 }, "none", "unverified");

module.exports = fixtures;
