// Dev-only helper for tests/keyboard/run.js on macOS, run with `osascript -l JavaScript`
// (JavaScript for Automation, part of macOS: nothing to install). Presses keys through Quartz
// (CGEventPost at the HID level, by virtual key code), so the active keyboard layout turns them
// into characters exactly as it does for a physical keyboard. Same commands as send-input.ps1
// and send-input-linux.py, but one command per run: the command and its arguments are the
// arguments, and the reply is one line of JSON.
//
// macOS asks you to allow the terminal under System Settings > Privacy & Security >
// Accessibility the first time keys are posted. Without it the helper says so and sends nothing.
//
// Safety: keys are only sent while the frontmost app is the test Chromium (found by its
// profile folder, which the caller passes as the "token"), and every key pressed is released
// again, even if it stops early. Keyboard layouts the run adds are removed by the caller
// ("unload"), and the original one put back ("activate").
ObjC.import("ApplicationServices");
ObjC.import("Carbon");
ObjC.import("AppKit");

const app = Application.currentApplication();
app.includeStandardAdditions = true;
const shell = command => { try { return app.doShellScript(command); } catch (e) { return ""; } };
const sleep = seconds => delay(seconds);

const HID_STATE = 1; // kCGEventSourceStateHIDSystemState
const HID_TAP = 0;   // kCGHIDEventTap
const SHIFT = 0x20000, CONTROL = 0x40000, ALT = 0x80000, COMMAND = 0x100000;
// Modifier key codes (left and right) and the flag each one sets
const MODIFIER_FLAGS = { 0x38: SHIFT, 0x3C: SHIFT, 0x3B: CONTROL, 0x3E: CONTROL, 0x3A: ALT, 0x3D: ALT, 0x37: COMMAND, 0x36: COMMAND };
const ALL_MODIFIERS = SHIFT | CONTROL | ALT | COMMAND;

// --- The test browser: found by its profile folder ------------------------------------------
function findPid(profile) {
    for (const pid of shell(`pgrep -f '[u]ser-data-dir=${profile}'`).split(/[\r\n]+/).filter(Boolean))
        if (!shell(`ps -o command= -p ${pid}`).includes("--type=")) return Number(pid);
    return 0;
}

const frontmostPid = () => $.NSWorkspace.sharedWorkspace.frontmostApplication.processIdentifier;
const isForeground = profile => { const pid = findPid(profile); return pid > 0 && frontmostPid() === pid; };

function foreground(profile) {
    const pid = frontmostPid();
    const name = shell(`ps -o comm= -p ${pid}`).split("/").pop();
    return pid === findPid(profile) ? `${name} ${profile}` : name;
}

function focus(profile) {
    for (let i = 0; i < 15; i++) {
        const pid = findPid(profile);
        // NSApplicationActivateIgnoringOtherApps
        if (pid) $.NSRunningApplication.runningApplicationWithProcessIdentifier(pid).activateWithOptions(2);
        sleep(0.2);
        if (isForeground(profile)) return true;
    }
    return false;
}

// --- Key presses ----------------------------------------------------------------------------
const source = $.CGEventSourceCreate(HID_STATE);
const modifierHeld = () => (Number($.CGEventSourceFlagsState(HID_STATE)) & ALL_MODIFIERS) !== 0;

function send(keycode, up, flags) {
    const event = $.CGEventCreateKeyboardEvent(source, keycode, !up);
    $.CGEventSetFlags(event, flags);
    $.CGEventPost(HID_TAP, event);
}

// steps: "keycode:extended:up" separated by commas, keycodes in hex (extended is unused)
function press(profile, steps) {
    if (!$.AXIsProcessTrusted())
        return "error: allow this terminal under System Settings > Privacy & Security > Accessibility, then run again";
    let waited = 0;
    while (modifierHeld()) {
        if (++waited > 100) return "modifier-held";
        sleep(0.05);
    }
    const down = [];
    let flags = 0;
    let result = "ok";
    try {
        for (const step of steps.split(",")) {
            if (!isForeground(profile)) { result = down.length ? "taken" : "not-foreground"; break; }
            const [code, , up] = step.split(":");
            const keycode = parseInt(code, 16);
            if (up === "1") { flags &= ~(MODIFIER_FLAGS[keycode] || 0); if (down.includes(keycode)) down.splice(down.indexOf(keycode), 1); }
            else { flags |= MODIFIER_FLAGS[keycode] || 0; down.push(keycode); }
            send(keycode, up === "1", flags);
            sleep(0.015);
        }
    } finally {
        for (const keycode of down.reverse()) {
            flags &= ~(MODIFIER_FLAGS[keycode] || 0);
            send(keycode, true, flags);
        }
    }
    return result;
}

// --- Keyboard layouts -----------------------------------------------------------------------
const text = ref => ObjC.unwrap(ObjC.castRefToObject(ref));
const layoutId = source => text($.TISGetInputSourceProperty(source, $.kTISPropertyInputSourceID));
const isEnabled = source => ObjC.castRefToObject($.TISGetInputSourceProperty(source, $.kTISPropertyInputSourceIsEnabled)).boolValue;

function sources(includeDisabled) {
    const list = ObjC.castRefToObject($.TISCreateInputSourceList($(), includeDisabled));
    return Array.from({ length: list.count }, (_, i) => list.objectAtIndex(i));
}

const findSource = name => sources(true).find(s => layoutId(s) === name);
const currentLayout = () => layoutId($.TISCopyCurrentKeyboardLayoutInputSource());

// Makes the layout selectable for this run (the caller removes it again with "unload")
function load(name) {
    const found = findSource(name);
    if (!found) return `error: no keyboard layout ${name}`;
    if (!isEnabled(found)) $.TISEnableInputSource(found);
    return name;
}

function activate(name) {
    const loaded = load(name);
    if (loaded !== name) return loaded;
    $.TISSelectInputSource(findSource(name));
    sleep(0.4);
    return currentLayout();
}

function unload(name) {
    const found = findSource(name);
    if (found && isEnabled(found)) $.TISDisableInputSource(found);
    return true;
}

function run([command, a, b]) {
    try {
        switch (command) {
            case "layouts": return JSON.stringify({ result: sources(false).map(layoutId) });
            case "load": return JSON.stringify({ result: load(a) });
            case "unload": return JSON.stringify({ result: unload(a) });
            case "focus": return JSON.stringify({ result: focus(a) });
            case "foreground": return JSON.stringify({ result: foreground(a) });
            case "window-layout": return JSON.stringify({ result: currentLayout() });
            case "activate": return JSON.stringify({ result: activate(b) });
            case "press": return JSON.stringify({ result: press(a, b) });
            default: return JSON.stringify({ result: "unknown-command" });
        }
    } catch (error) {
        return JSON.stringify({ result: `error: ${error}` });
    }
}
