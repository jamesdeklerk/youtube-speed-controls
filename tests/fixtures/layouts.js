/*
 * Keyboard layout fixtures.
 *
 * Each entry describes the keyboard event Chrome delivers for a physical key press on a
 * given OS + keyboard layout, and what the extension does with it (`expect`).
 *
 * expect:
 *   "toggle"         - 1x -> 2x, and anything other than 1x -> 1x
 *   "3x" / "4x" / "5x"
 *   "none"           - speed unchanged and no indicator shown
 *   "indicator-only" - speed unchanged, but the speed indicator is still shown
 *                      (current behaviour for unsupported modifier combinations such as
 *                      Ctrl + Alt, which is how Windows reports AltGr)
 *
 * confidence: how sure we are that this is the event real hardware produces.
 *   "high"       - standard, well-known values (e.g. US layout)
 *   "medium"     - derived from the layout's documented key positions / Windows virtual
 *                  key codes, but not yet captured on real hardware
 *   "unverified" - best guess; please capture with tests/key-capture.html and update
 *   "captured"   - recorded on real hardware with tests/key-capture.html
 *
 * The `expect` values are what the ORIGINAL code does for that event. They lock the
 * current behaviour in place: a change that alters any of them must be deliberate.
 *
 * Notes on keyCode (Chrome):
 * - Windows: keyCode is the layout's virtual key code, so 192 (VK_OEM_3) is whatever key
 *   the layout puts on VK_OEM_3 (` on US, ' on UK, ö on German, ù on French, ...).
 * - macOS / Linux: keyCode for punctuation keys is mostly derived differently, so non-US
 *   layouts on those platforms are marked "unverified" until captured.
 */
(function () {
    "use strict";

    const fixtures = [];

    // Add one fixture
    const add = (os, layout, label, event, expect, confidence, note = "") =>
        fixtures.push({ os, layout, label, event, expect, confidence, note });

    // Add the plain key plus Ctrl / Meta / Alt variants, for platforms where holding those
    // modifiers does not change the `key` value reported (Windows, Linux; and Ctrl/Cmd on Mac).
    const addWithModifiers = (os, layout, label, event, plainExpect, confidence, modifiers, note = "") => {
        add(os, layout, label, event, plainExpect, confidence, note);
        if (plainExpect === "none")
            return; // A key that doesn't match never matches with modifiers either (covered separately)
        const names = {
            ctrlKey: os === "mac" ? "Control" : "Ctrl",
            metaKey: os === "mac" ? "Command" : (os === "windows" ? "Windows" : "Super"),
            altKey: os === "mac" ? "Option" : "Alt",
        };
        const expectFor = { ctrlKey: "3x", metaKey: "4x", altKey: "5x" };
        modifiers.forEach(mod =>
            add(os, layout, `${names[mod]} + ${label}`, { ...event, [mod]: true }, expectFor[mod], confidence, note));
    };

    const ALL_MODS = ["ctrlKey", "metaKey", "altKey"];

    // ------------------------------------------------------------------------------------
    // US English - Windows & Linux
    // ------------------------------------------------------------------------------------
    ["windows", "linux"].forEach(os => {
        const c = os === "windows" ? "high" : "medium";
        addWithModifiers(os, "US English", "`", { key: "`", code: "Backquote", keyCode: 192 }, "toggle", c, ALL_MODS,
            os === "linux" ? "Super key reporting as metaKey depends on the desktop environment" : "Windows + ` may be intercepted by Windows");
        add(os, "US English", "Shift + ` (~)", { key: "~", code: "Backquote", keyCode: 192, shiftKey: true }, "toggle", c);
        addWithModifiers(os, "US English", "'", { key: "'", code: "Quote", keyCode: 222 }, "toggle", c, ALL_MODS);
        add(os, "US English", "Shift + ' (\")", { key: '"', code: "Quote", keyCode: 222, shiftKey: true }, "toggle", c);
        add(os, "US English", "Ctrl + Shift + ' (\")", { key: '"', code: "Quote", keyCode: 222, shiftKey: true, ctrlKey: true }, "3x", c);
        add(os, "US English", "Shift + 2 (@)", { key: "@", code: "Digit2", keyCode: 50, shiftKey: true }, "toggle", c);
        add(os, "US English", "Ctrl + Shift + 2 (@)", { key: "@", code: "Digit2", keyCode: 50, shiftKey: true, ctrlKey: true }, "3x", c);
        add(os, "US English", "Ctrl + Shift + ` (~)", { key: "~", code: "Backquote", keyCode: 192, shiftKey: true, ctrlKey: true }, "3x", c);
        add(os, "US English", "Ctrl + Alt + `", { key: "`", code: "Backquote", keyCode: 192, ctrlKey: true, altKey: true }, "indicator-only", c);
        add(os, "US English", "1", { key: "1", code: "Digit1", keyCode: 49 }, "none", "high");
        add(os, "US English", "Ctrl + 1", { key: "1", code: "Digit1", keyCode: 49, ctrlKey: true }, "none", "high");
        add(os, "US English", "; (semicolon)", { key: ";", code: "Semicolon", keyCode: 186 }, "none", "high");
        add(os, "US English", "2", { key: "2", code: "Digit2", keyCode: 50 }, "none", "high");
    });

    // ------------------------------------------------------------------------------------
    // US English - macOS
    // ------------------------------------------------------------------------------------
    addWithModifiers("mac", "US English", "`", { key: "`", code: "Backquote", keyCode: 192 }, "toggle", "high", ["ctrlKey", "metaKey"],
        "Command + `: macOS may not deliver keyup while Command is held, and uses Cmd+` to cycle windows - verify manually");
    add("mac", "US English", "Option + ` (dead key)", { key: "Dead", code: "Backquote", keyCode: 192, altKey: true }, "5x", "high",
        "Option + ` is a dead key on Mac; matches via keyCode 192");
    add("mac", "US English", "Shift + ` (~)", { key: "~", code: "Backquote", keyCode: 192, shiftKey: true }, "toggle", "high");
    addWithModifiers("mac", "US English", "'", { key: "'", code: "Quote", keyCode: 222 }, "toggle", "high", ["ctrlKey", "metaKey"]);
    add("mac", "US English", "Option + ' (æ)", { key: "æ", code: "Quote", keyCode: 222, altKey: true }, "none", "medium",
        "Option changes the character on Mac, so Option + ' does NOT give 5x");
    add("mac", "US English", "Shift + ' (\")", { key: '"', code: "Quote", keyCode: 222, shiftKey: true }, "toggle", "high");
    add("mac", "US English", "Shift + 2 (@)", { key: "@", code: "Digit2", keyCode: 50, shiftKey: true }, "toggle", "high");
    add("mac", "US English", "Option + Shift + 2 (€)", { key: "€", code: "Digit2", keyCode: 50, shiftKey: true, altKey: true }, "none", "medium",
        "Option changes the character on Mac, so Option + @ does NOT give 5x");
    add("mac", "US English", "Control + Option + `", { key: "Dead", code: "Backquote", keyCode: 192, ctrlKey: true, altKey: true }, "indicator-only", "medium");
    add("mac", "US English", "1", { key: "1", code: "Digit1", keyCode: 49 }, "none", "high");

    // ------------------------------------------------------------------------------------
    // Other layouts - Windows (keyCode = layout's virtual key code)
    // ------------------------------------------------------------------------------------
    const W = "windows";

    // US-International: ` ' " are dead keys
    add(W, "US-International", "` (dead key)", { key: "Dead", code: "Backquote", keyCode: 192 }, "toggle", "medium", "matches via keyCode 192");
    add(W, "US-International", "' (dead key)", { key: "Dead", code: "Quote", keyCode: 222 }, "none", "medium", "README recommends @ for US-International");
    add(W, "US-International", "Shift + ' (dead key)", { key: "Dead", code: "Quote", keyCode: 222, shiftKey: true }, "none", "medium");
    addWithModifiers(W, "US-International", "Shift + 2 (@)", { key: "@", code: "Digit2", keyCode: 50, shiftKey: true }, "toggle", "medium", ["ctrlKey", "altKey"]);

    // UK English
    addWithModifiers(W, "UK English", "`", { key: "`", code: "Backquote", keyCode: 223 }, "toggle", "medium", ALL_MODS, "matches via key (keyCode is 223 on UK)");
    addWithModifiers(W, "UK English", "' (key next to Enter)", { key: "'", code: "Backslash", keyCode: 192 }, "toggle", "medium", ALL_MODS);
    add(W, "UK English", "Shift + ' (@)", { key: "@", code: "Backslash", keyCode: 192, shiftKey: true }, "toggle", "medium");
    add(W, "UK English", "Shift + 2 (\")", { key: '"', code: "Digit2", keyCode: 50, shiftKey: true }, "toggle", "medium");
    add(W, "UK English", "AltGr + ` (¦)", { key: "¦", code: "Backquote", keyCode: 223, ctrlKey: true, altKey: true, altGraph: true }, "none", "medium");

    // Japanese (JIS)
    addWithModifiers(W, "Japanese", "@", { key: "@", code: "BracketLeft", keyCode: 192 }, "toggle", "medium", ALL_MODS);
    add(W, "Japanese", "Shift + @ (`)", { key: "`", code: "BracketLeft", keyCode: 192, shiftKey: true }, "toggle", "medium");
    add(W, "Japanese", "Shift + 2 (\")", { key: '"', code: "Digit2", keyCode: 50, shiftKey: true }, "toggle", "medium");
    add(W, "Japanese", "Shift + 7 (')", { key: "'", code: "Digit7", keyCode: 55, shiftKey: true }, "toggle", "medium");
    add(W, "Japanese", "@ with IME composing", { key: "@", code: "BracketLeft", keyCode: 192, isComposing: true }, "toggle", "unverified",
        "keyup during IME composition is not ignored by the current code");

    // Turkish Q
    addWithModifiers(W, "Turkish Q", "\" (key left of 1)", { key: '"', code: "Backquote", keyCode: 192 }, "toggle", "medium", ALL_MODS);

    // German
    addWithModifiers(W, "German", "ö", { key: "ö", code: "Semicolon", keyCode: 192 }, "toggle", "medium", ALL_MODS);
    add(W, "German", "Shift + ö (Ö)", { key: "Ö", code: "Semicolon", keyCode: 192, shiftKey: true }, "toggle", "medium");
    add(W, "German", "Shift + 2 (\")", { key: '"', code: "Digit2", keyCode: 50, shiftKey: true }, "toggle", "medium");
    add(W, "German", "Shift + # (')", { key: "'", code: "Backslash", keyCode: 191, shiftKey: true }, "toggle", "medium");
    add(W, "German", "AltGr + Q (@)", { key: "@", code: "KeyQ", keyCode: 81, ctrlKey: true, altKey: true, altGraph: true }, "indicator-only", "medium",
        "AltGr is reported as Ctrl + Alt on Windows: speed doesn't change but the indicator shows");
    add(W, "German", "^ (dead key left of 1)", { key: "Dead", code: "Backquote", keyCode: 220 }, "none", "medium");
    add(W, "German", "ä", { key: "ä", code: "Quote", keyCode: 222 }, "none", "medium");

    // French (AZERTY)
    addWithModifiers(W, "French", "ù", { key: "ù", code: "Quote", keyCode: 192 }, "toggle", "medium", ALL_MODS);
    add(W, "French", "' (4 key, unshifted)", { key: "'", code: "Digit4", keyCode: 52 }, "toggle", "medium");
    add(W, "French", "\" (3 key, unshifted)", { key: '"', code: "Digit3", keyCode: 51 }, "toggle", "medium");
    add(W, "French", "AltGr + à (@)", { key: "@", code: "Digit0", keyCode: 48, ctrlKey: true, altKey: true, altGraph: true }, "indicator-only", "medium",
        "AltGr is reported as Ctrl + Alt on Windows: speed doesn't change but the indicator shows");
    add(W, "French", "² (key left of 1)", { key: "²", code: "Backquote", keyCode: 222 }, "none", "medium");

    // Spanish
    addWithModifiers(W, "Spanish", "ñ", { key: "ñ", code: "Semicolon", keyCode: 192 }, "toggle", "medium", ALL_MODS);
    add(W, "Spanish", "' (key right of 0)", { key: "'", code: "Minus", keyCode: 219 }, "toggle", "medium");
    add(W, "Spanish", "Shift + 2 (\")", { key: '"', code: "Digit2", keyCode: 50, shiftKey: true }, "toggle", "medium");
    add(W, "Spanish", "AltGr + 2 (@)", { key: "@", code: "Digit2", keyCode: 50, ctrlKey: true, altKey: true, altGraph: true }, "indicator-only", "medium");
    add(W, "Spanish", "º (key left of 1)", { key: "º", code: "Backquote", keyCode: 220 }, "none", "medium");

    // Portuguese (Portugal)
    addWithModifiers(W, "Portuguese", "' (key right of 0)", { key: "'", code: "Minus", keyCode: 219 }, "toggle", "medium", ALL_MODS);
    add(W, "Portuguese", "Shift + 2 (\")", { key: '"', code: "Digit2", keyCode: 50, shiftKey: true }, "toggle", "medium");
    add(W, "Portuguese", "AltGr + 2 (@)", { key: "@", code: "Digit2", keyCode: 50, ctrlKey: true, altKey: true, altGraph: true }, "indicator-only", "medium");

    // Italian
    addWithModifiers(W, "Italian", "ò", { key: "ò", code: "Semicolon", keyCode: 192 }, "toggle", "medium", ALL_MODS);
    add(W, "Italian", "' (key right of 0)", { key: "'", code: "Minus", keyCode: 219 }, "toggle", "medium");
    add(W, "Italian", "AltGr + ò (@)", { key: "@", code: "Semicolon", keyCode: 192, ctrlKey: true, altKey: true, altGraph: true }, "indicator-only", "medium");

    // Polish (programmer) - same as US for this key
    addWithModifiers(W, "Polish (programmer)", "`", { key: "`", code: "Backquote", keyCode: 192 }, "toggle", "medium", ALL_MODS);

    // Russian
    addWithModifiers(W, "Russian", "ё", { key: "ё", code: "Backquote", keyCode: 192 }, "toggle", "medium", ALL_MODS);
    add(W, "Russian", "Shift + 2 (\")", { key: '"', code: "Digit2", keyCode: 50, shiftKey: true }, "toggle", "medium");
    add(W, "Russian", "э", { key: "э", code: "Quote", keyCode: 222 }, "none", "medium");

    // Arabic
    addWithModifiers(W, "Arabic (101)", "ذ", { key: "ذ", code: "Backquote", keyCode: 192 }, "toggle", "medium", ALL_MODS);
    add(W, "Arabic", ">", { key: ">", code: "Backquote", keyCode: 192 }, "toggle", "unverified",
        "README lists > for Arabic; assumed to be on the VK_OEM_3 key");

    // Hebrew
    addWithModifiers(W, "Hebrew", "; (key left of 1)", { key: ";", code: "Backquote", keyCode: 192 }, "toggle", "medium", ALL_MODS);

    // Korean
    addWithModifiers(W, "Korean", "`", { key: "`", code: "Backquote", keyCode: 192 }, "toggle", "medium", ALL_MODS);

    // Chinese (Pinyin)
    addWithModifiers(W, "Chinese (Pinyin)", "`", { key: "`", code: "Backquote", keyCode: 192 }, "toggle", "medium", ALL_MODS);
    add(W, "Chinese (Pinyin)", "` with IME composing", { key: "`", code: "Backquote", keyCode: 192, isComposing: true }, "toggle", "unverified",
        "keyup during IME composition is not ignored by the current code");

    // Vietnamese
    addWithModifiers(W, "Vietnamese", "`", { key: "`", code: "Backquote", keyCode: 192 }, "toggle", "unverified", ALL_MODS);

    // India
    addWithModifiers(W, "India (General)", "`", { key: "`", code: "Backquote", keyCode: 192 }, "toggle", "medium", ALL_MODS);
    add(W, "India (Devanagari INSCRIPT)", "ॊ", { key: "ॊ", code: "Backquote", keyCode: 192 }, "toggle", "unverified");
    add(W, "India (Bengali INSCRIPT)", "॥", { key: "॥", code: "Backquote", keyCode: 192 }, "toggle", "unverified");
    add(W, "India (Nepali)", "ञ", { key: "ञ", code: "Backquote", keyCode: 192 }, "toggle", "unverified");

    // Dutch
    addWithModifiers(W, "Dutch", "@ (key left of 1)", { key: "@", code: "Backquote", keyCode: 222 }, "toggle", "unverified", ALL_MODS,
        "matches via key regardless of keyCode");
    add(W, "Dutch", "Shift + 2 (\")", { key: '"', code: "Digit2", keyCode: 50, shiftKey: true }, "toggle", "unverified");
    add(W, "Dutch", "ù", { key: "ù", code: "Quote", keyCode: 192 }, "toggle", "unverified",
        "README lists ù for Dutch; assumed to be on the VK_OEM_3 key");

    // ------------------------------------------------------------------------------------
    // Generic event-shape cases (any OS)
    // ------------------------------------------------------------------------------------
    add("any", "Any", "keyCode 192 with unknown key", { key: "Unidentified", code: "", keyCode: 192 }, "toggle", "high", "keyCode 192 alone is enough");
    add("any", "Any", "@ with keyCode 0", { key: "@", code: "", keyCode: 0 }, "toggle", "high", "key alone is enough");
    add("any", "Any", "Ctrl + Meta + `", { key: "`", code: "Backquote", keyCode: 192, ctrlKey: true, metaKey: true }, "indicator-only", "high");
    add("any", "Any", "Alt + Meta + `", { key: "`", code: "Backquote", keyCode: 192, altKey: true, metaKey: true }, "indicator-only", "high");
    add("any", "Any", "Ctrl + Alt + Meta + `", { key: "`", code: "Backquote", keyCode: 192, ctrlKey: true, altKey: true, metaKey: true }, "indicator-only", "high");
    add("any", "Any", "Modifier released first: ` keyup with no modifier flags", { key: "`", code: "Backquote", keyCode: 192 }, "toggle", "high",
        "keyup reports modifier state at release time: releasing Ctrl before ` gives a toggle, not 3x");
    add("any", "Any", "Unrelated key: Space", { key: " ", code: "Space", keyCode: 32 }, "none", "high");
    add("any", "Any", "Unrelated key: k (YouTube play/pause)", { key: "k", code: "KeyK", keyCode: 75 }, "none", "high");
    add("any", "Any", "Unrelated key: > (YouTube speed up, Shift + .)", { key: ">", code: "Period", keyCode: 190, shiftKey: true }, "none", "high");

    window.LAYOUT_FIXTURES = fixtures;
}());
