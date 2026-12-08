// Real keyboard input on Windows, macOS and Linux: checks this system's entries in tests/layouts.js
// against what the system and Chrome actually produce. Run by hand, not part of `npm test`:
//
//     npm run test:keyboard                       every layout for this system
//     npm run test:keyboard -- German             only layouts whose name contains "German"
//     npm run test:keyboard -- --from windows     press the keys of another system's entries
//                                                 here and record what happens (for adding
//                                                 this system's entries); nothing is compared
//     npm run test:keyboard -- --install-languages   on Windows, add any missing languages the
//                                                 layouts need without asking (removed again
//                                                 at the end); otherwise it asks
//
// The other tests hand Chrome a ready-made key event. This presses keys through the operating
// system's own keyboard handling, so the keyboard layout turns them into characters, as with a
// physical keyboard:
// - Windows: SendInput by scan code (send-input.ps1). Each layout is loaded for this session
//   only and unloaded afterwards; Windows' language settings aren't changed (checked at the
//   end). Japanese, Korean and Chinese keyboards are IMEs, which need their language installed:
//   missing ones are installed for the run if you agree, and removed at the end. Skipped:
//   Windows + number keys (Windows opens taskbar apps with them).
// - macOS: Quartz key events by key code (send-input-macos.js, run with osascript, so nothing to
//   install), with the layout chosen through the text input services; layouts that weren't
//   enabled are enabled for the run and removed again. The terminal needs Accessibility access
//   (System Settings > Privacy & Security).
// - Linux (X11, including WSL): XTest by keycode (send-input-linux.py), with the layout set by
//   setxkbmap and put back afterwards. Keys go only to X11 apps, not to Windows under WSL.
//
// It opens a real Chromium window with the packaged extension on the fake YouTube page, so
// don't use the keyboard or mouse while it runs (about a minute). Keys are only sent while the
// test window is focused and no modifier key is held down. If a press brings another window to
// the front (a global shortcut, e.g. a password manager's), its keys are released, it's
// reported, and the test window is brought back; if that fails, or a modifier stays held, it
// stops. Every captured event is saved to test-results/keyboard-<system>.json.
const { chromium } = require("@playwright/test");
const { spawn, execFileSync } = require("child_process");
const fs = require("fs");
const os = require("os");
const path = require("path");
const readline = require("readline");
const fixtures = require("../layouts");
const { FAKE_PAGE, packageExtension, ROOT, SAFE_GAP_MS } = require("../helpers");

// ---------------------------------------------------------------------------------------
// The systems
// ---------------------------------------------------------------------------------------
const SYSTEMS = {
    win32: {
        os: "windows",
        helper: ["powershell.exe", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", path.join(__dirname, "send-input.ps1")]],
        chromiumArgs: [],
        // Windows keyboard layout IDs
        layouts: {
            "US English": "00000409", "US-International": "00020409", "UK English": "00000809",
            "Turkish Q": "0000041F", "German": "00000407", "French": "0000040C", "Spanish": "0000040A",
            "Portuguese": "00000816", "Italian": "00000410", "Polish (programmer)": "00000415",
            "Russian": "00000419", "Arabic": "00000401", "Hebrew": "0000040D", "Vietnamese": "0000042A",
            "India (General)": "00004009", "India (Devanagari)": "00000439", "India (Bengali)": "00020445",
            "India (Bengali, older layout)": "00000445", "India (Nepali)": "00000461", "Dutch": "00000413",
            "Japanese": "00000411", "Korean": "00000412", "Chinese (Pinyin)": "00000804",
        },
        // IME keyboards: Windows only switches to these with their language installed. The run
        // offers to add the missing ones and removes them again at the end.
        languages: { "Japanese": "ja-JP", "Korean": "ko-KR", "Chinese (Pinyin)": "zh-CN" },
        // Scan codes: [code, extended]. AltGr is the right Alt key, as a physical keyboard sends it
        // (on AltGr layouts Windows adds the left Ctrl itself).
        keys: {
            Backquote: [0x29, 0], Quote: [0x28, 0], Semicolon: [0x27, 0], Minus: [0x0C, 0],
            BracketLeft: [0x1A, 0], BracketRight: [0x1B, 0], Backslash: [0x2B, 0], KeyQ: [0x10, 0],
            Escape: [0x01, 0], Digit1: [0x02, 0], Digit2: [0x03, 0], Digit3: [0x04, 0], Digit4: [0x05, 0],
            Digit5: [0x06, 0], Digit6: [0x07, 0], Digit7: [0x08, 0], Digit8: [0x09, 0], Digit9: [0x0A, 0],
            Digit0: [0x0B, 0], ControlLeft: [0x1D, 0], AltLeft: [0x38, 0], AltRight: [0x38, 1],
            MetaLeft: [0x5B, 1], ShiftLeft: [0x2A, 0],
        },
        skip: event => event.metaKey && event.code.startsWith("Digit") ? "Windows + number opens a taskbar app" : null,
        settings: () => execFileSync("reg", ["query", "HKCU\\Keyboard Layout\\Preload"], { encoding: "utf8" }),
        settingsName: "Windows' saved keyboard layouts",
    },
    darwin: {
        os: "mac",
        helper: ["osascript", ["-l", "JavaScript", path.join(__dirname, "send-input-macos.js")]],
        oneCommandPerRun: true,
        chromiumArgs: [],
        // The helper finds the browser by its profile folder, not by a window title
        targetIsProfile: true,
        // macOS keyboard layout IDs. Spanish-ISO is the one macOS calls "Spanish" (Spanish is "Spanish – Legacy").
        layouts: {
            "US English": "com.apple.keylayout.US", "German": "com.apple.keylayout.German",
            "French": "com.apple.keylayout.French", "Spanish": "com.apple.keylayout.Spanish-ISO",
            "UK English": "com.apple.keylayout.British",
        },
        // Virtual key codes (kVK_*): [code, unused]. Option is Alt, Command is Meta. IntlBackslash is
        // the key left of 1 on an ISO keyboard (§, kVK_ISO_Section): Chrome reports it as IntlBackslash.
        keys: {
            Backquote: [0x32, 0], Quote: [0x27, 0], Semicolon: [0x29, 0], Minus: [0x1B, 0],
            BracketLeft: [0x21, 0], BracketRight: [0x1E, 0], Backslash: [0x2A, 0], KeyQ: [0x0C, 0],
            KeyL: [0x25, 0], Escape: [0x35, 0], Digit1: [0x12, 0], Digit2: [0x13, 0], Digit3: [0x14, 0],
            Digit4: [0x15, 0], Digit5: [0x17, 0], Digit6: [0x16, 0], Digit7: [0x1A, 0], Digit8: [0x1C, 0],
            Digit9: [0x19, 0], Digit0: [0x1D, 0], ControlLeft: [0x3B, 0], AltLeft: [0x3A, 0],
            AltRight: [0x3D, 0], MetaLeft: [0x37, 0], ShiftLeft: [0x38, 0], IntlBackslash: [0x0A, 0],
        },
        skip: event => event.metaKey && event.code === "Backquote"
            ? "macOS takes Command + ` and Command + Shift + ` (switching windows), so the ` never reaches the page" : null,
        settings: () => execFileSync("defaults", ["read", "com.apple.HIToolbox", "AppleEnabledInputSources"], { encoding: "utf8" }),
        settingsName: "macOS' enabled keyboard layouts",
    },
    linux: {
        os: "linux",
        helper: ["python3", [path.join(__dirname, "send-input-linux.py")]],
        chromiumArgs: ["--ozone-platform=x11"],
        // XKB layouts: "layout" or "layout(variant)"
        layouts: {
            "US English": "us", "US-International": "us(intl)", "UK English": "gb", "Turkish Q": "tr",
            "German": "de", "French": "fr", "Spanish": "es", "Portuguese": "pt", "Italian": "it",
            "Polish (programmer)": "pl", "Russian": "ru", "Arabic": "ara", "Hebrew": "il",
            "Vietnamese": "vn", "India (General)": "in(eng)", "India (Devanagari)": "in(deva)",
            "India (Bengali)": "in(ben_inscript)", "India (Bengali, older layout)": "in(ben)",
            "India (Nepali)": "np", "Dutch": "nl", "Japanese": "jp", "Korean": "kr", "Chinese (Pinyin)": "cn",
        },
        // X keycodes (evdev + 8): [code, unused]. AltGr is the right Alt key.
        keys: {
            Backquote: [49, 0], Quote: [48, 0], Semicolon: [47, 0], Minus: [20, 0], BracketLeft: [34, 0],
            BracketRight: [35, 0], Backslash: [51, 0], KeyQ: [24, 0], Escape: [9, 0], Digit1: [10, 0],
            Digit2: [11, 0], Digit3: [12, 0], Digit4: [13, 0], Digit5: [14, 0], Digit6: [15, 0],
            Digit7: [16, 0], Digit8: [17, 0], Digit9: [18, 0], Digit0: [19, 0], ControlLeft: [37, 0],
            AltLeft: [64, 0], AltRight: [108, 0], MetaLeft: [133, 0], ShiftLeft: [50, 0],
        },
        skip: () => null,
        settings: () => execFileSync("setxkbmap", ["-query"], { encoding: "utf8" }),
        settingsName: "the X keyboard layout",
    },
};

const SYSTEM = SYSTEMS[process.platform];
if (!SYSTEM) {
    console.log("This check runs on Windows, macOS and Linux. Elsewhere, use tests/key-capture.html (see tests/README.md).");
    process.exit(0);
}

const TOKEN = `YSC-keyboard-check-${process.pid}`;
// What the helper looks for to find the test window: its title, or on macOS its profile folder
let target = TOKEN;
const OUTPUT = path.join(ROOT, "test-results", `keyboard-${SYSTEM.os}.json`);

// ---------------------------------------------------------------------------------------
// The helper: one command per line, one JSON reply per line
// ---------------------------------------------------------------------------------------
class Input {
    constructor() {
        const [command, args] = SYSTEM.helper;
        this.replies = [];
        this.waiting = [];
        if (SYSTEM.oneCommandPerRun) { this.replies.push("ready"); return; }
        this.process = spawn(command, args, { stdio: ["pipe", "pipe", "inherit"] });
        readline.createInterface({ input: this.process.stdout }).on("line", line => {
            const reply = JSON.parse(line).result;
            const resolve = this.waiting.shift();
            if (resolve) resolve(reply); else this.replies.push(reply);
        });
    }

    next() {
        return this.replies.length ? Promise.resolve(this.replies.shift()) : new Promise(r => this.waiting.push(r));
    }

    async send(...command) {
        let reply;
        if (SYSTEM.oneCommandPerRun) {
            const [program, args] = SYSTEM.helper;
            const out = execFileSync(program, [...args, ...command], { encoding: "utf8" });
            reply = JSON.parse(out).result;
        } else {
            this.process.stdin.write(command.join(" ") + "\n");
            reply = await this.next();
        }
        if (typeof reply === "string" && reply.startsWith("error:")) throw new Error(`${command[0]}: ${reply}`);
        return reply;
    }

    close() {
        if (!this.process) return;
        this.process.stdin.end("exit\n");
    }
}

// ---------------------------------------------------------------------------------------
// Windows' language list (Settings > Time & language > Language & region)
// ---------------------------------------------------------------------------------------
const powershell = script => execFileSync("powershell.exe", ["-NoProfile", "-Command", script], { encoding: "utf8" });
const quote = text => `'${String(text).replace(/'/g, "''")}'`;

function languageList() {
    return JSON.parse(powershell("ConvertTo-Json -Compress -Depth 3 -InputObject @(Get-WinUserLanguageList | " +
        "ForEach-Object { @{ tag = $_.LanguageTag; tips = @($_.InputMethodTips) } })"));
}

function addLanguages(tags) {
    powershell(`$l = Get-WinUserLanguageList; ${tags.map(t => `$l.Add(${quote(t)}); `).join("")}` +
        "Set-WinUserLanguageList $l -Force -WarningAction SilentlyContinue");
}

// Put back exactly the list languageList() returned
function setLanguageList(list) {
    const lines = list.map((language, i) => [
        i === 0 ? `$l = New-WinUserLanguageList ${quote(language.tag)}` : `$l.Add(${quote(language.tag)})`,
        `$l[${i}].InputMethodTips.Clear()`,
        ...language.tips.map(tip => `$l[${i}].InputMethodTips.Add(${quote(tip)})`),
    ].join("; "));
    powershell(`${lines.join("; ")}; Set-WinUserLanguageList $l -Force -WarningAction SilentlyContinue`);
}

// Languages this run added: removed again whatever happens (end, error, Ctrl+C)
let languagesToRestore = null;
function restoreLanguages() {
    if (!languagesToRestore) return;
    setLanguageList(languagesToRestore);
    languagesToRestore = null;
}

const sameLanguage = (a, b) => a.split("-")[0].toLowerCase() === b.split("-")[0].toLowerCase();

function ask(question) {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    return new Promise(resolve => rl.question(question, answer => { rl.close(); resolve(/^y(es)?$/i.test(answer.trim())); }));
}

// The steps for a key press: modifiers down, key down and up, modifiers up
function stepsFor(event) {
    const mods = [];
    if (event.altGraph) mods.push("AltRight");
    else {
        if (event.ctrlKey) mods.push("ControlLeft");
        if (event.altKey) mods.push("AltLeft");
        if (event.metaKey) mods.push("MetaLeft");
    }
    if (event.shiftKey) mods.push("ShiftLeft");
    const step = (code, up) => `${SYSTEM.keys[code][0].toString(16)}:${SYSTEM.keys[code][1]}:${up ? 1 : 0}`;
    return [...mods.map(m => step(m, false)), step(event.code, false), step(event.code, true),
        ...mods.reverse().map(m => step(m, true))].join(",");
}

// What the extension did, in the words tests/layouts.js uses
function outcomeOf(speed, indicator) {
    if (indicator === null) return speed === 1 ? "none" : `speed ${speed} without indicator`;
    if (speed === 2 && indicator === "2x") return "toggle";
    if ([3, 4, 5].includes(speed) && indicator === `${speed}x`) return `${speed}x`;
    if (speed === 1 && indicator === "1x") return "indicator-only";
    return `speed ${speed}, indicator ${indicator}`;
}

const FIELDS = ["key", "code", "keyCode", "shiftKey", "ctrlKey", "altKey", "metaKey", "altGraph"];
const DEFAULTS = { key: "", code: "", keyCode: 0 };

function eventDifferences(expected, actual) {
    return FIELDS.filter(f => (expected[f] ?? DEFAULTS[f] ?? false) !== actual[f])
        .map(f => `${f}: expected ${JSON.stringify(expected[f] ?? DEFAULTS[f] ?? false)}, got ${JSON.stringify(actual[f])}`);
}

async function main() {
    const args = process.argv.slice(2);
    const fromIndex = args.indexOf("--from");
    const from = fromIndex >= 0 ? args.splice(fromIndex, 2)[1] : null;
    const installIndex = args.indexOf("--install-languages");
    const installLanguages = installIndex >= 0 && args.splice(installIndex, 1).length > 0;
    const filter = args.join(" ").toLowerCase();
    const selected = fixtures.filter(f => f.os === (from || SYSTEM.os) && f.layout.toLowerCase().includes(filter));
    if (!selected.length) throw new Error(`No ${from || SYSTEM.os} fixtures match "${filter}"`);
    const settingsBefore = SYSTEM.settings();

    // Layouts whose language must be installed (Windows IMEs): ask to add the missing ones for
    // this run, rather than leaving those layouts untested
    const needed = [...new Set(selected.map(f => f.layout))].filter(l => SYSTEM.languages?.[l]);
    if (needed.length) {
        const installed = languageList();
        const missing = needed.filter(l => !installed.some(i => sameLanguage(i.tag, SYSTEM.languages[l])));
        if (missing.length) {
            const names = missing.map(l => `${l} (${SYSTEM.languages[l]})`).join(", ");
            console.log(`These layouts need their language installed in Windows: ${names}.`);
            const yes = installLanguages || process.stdin.isTTY && await ask("Install them for this run? They're removed again at the end, " +
                "leaving your language settings as they are. [y/N] ");
            if (!yes) {
                console.log("\nNot run. Answer y when asked (run it from a terminal), pass --install-languages, or " +
                    "install them yourself:\n" +
                    "Settings > Time & language > Language & region > Add a language.");
                process.exitCode = 2;
                return;
            }
            languagesToRestore = installed;
            addLanguages(missing.map(l => SYSTEM.languages[l]));
            console.log("Installed for this run.\n");
        }
    }

    console.log(`Opening a Chromium window and pressing keys through ${{ windows: "Windows", mac: "macOS", linux: "X11" }[SYSTEM.os]}.`);
    console.log("Don't use the keyboard or mouse until it finishes (about a minute).\n");

    const input = new Input();
    if (await input.next() !== "ready") throw new Error("The key press helper didn't start");
    const sessionLayouts = await input.send("layouts");

    const extensionDir = packageExtension();
    const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), "ysc-profile-"));
    if (SYSTEM.targetIsProfile) target = profileDir;
    const context = await chromium.launchPersistentContext(profileDir, {
        channel: "chromium",
        headless: false,
        viewport: { width: 1280, height: 800 },
        args: [`--disable-extensions-except=${extensionDir}`, `--load-extension=${extensionDir}`, ...SYSTEM.chromiumArgs],
    });

    const loaded = [];
    let originalLayout = null;
    const results = [];
    let stopped = null;

    const cleanup = async () => {
        if (originalLayout) await input.send("activate", target, originalLayout).catch(() => {});
        for (const layout of loaded) await input.send("unload", layout).catch(() => {});
        input.close();
        await context.close().catch(() => {});
        fs.rmSync(extensionDir, { recursive: true, force: true });
        fs.rmSync(profileDir, { recursive: true, force: true });
        restoreLanguages();
    };
    process.once("SIGINT", async () => { await cleanup(); process.exit(130); });

    try {
        await context.route("**/*", route => {
            const url = new URL(route.request().url());
            if (url.protocol !== "https:" || url.pathname.endsWith(".ico"))
                return route.fulfill({ status: 404, body: "" });
            return route.fulfill({ contentType: "text/html", body: FAKE_PAGE });
        });
        // Record every key event the page sees (the extension sees the same events)
        await context.addInitScript(() => {
            window.__keyups = [];
            window.__keydowns = [];
            const fields = e => ({
                key: e.key, code: e.code, keyCode: e.keyCode, shiftKey: e.shiftKey, ctrlKey: e.ctrlKey,
                altKey: e.altKey, metaKey: e.metaKey, altGraph: e.getModifierState("AltGraph"),
            });
            addEventListener("keydown", e => window.__keydowns.push(fields(e)), true);
            addEventListener("keyup", e => window.__keyups.push(fields(e)), true);
        });

        const page = context.pages()[0] || await context.newPage();
        for (const other of context.pages()) if (other !== page) await other.close();
        await page.goto("https://www.youtube.com/watch?v=keyboard-check");
        await page.evaluate(token => { document.title = token; }, TOKEN);
        await page.bringToFront();
        await page.waitForTimeout(500);

        if (!await input.send("focus", target))
            throw new Error(`Couldn't bring the test window to the front (in front: "${await input.send("foreground", target)}")`);
        originalLayout = await input.send("window-layout", target);

        let lastPress = 0;
        const refocus = async () => {
            if (!await input.send("focus", target))
                throw new Error(`The test window isn't in front any more ("${await input.send("foreground", target)}" is), so no more keys were sent`);
        };
        // Press a key. Returns the title of the window that took it, if the system or another app
        // (a global shortcut) took it, after bringing the test window back to the front.
        const press = async (event) => {
            const wait = lastPress + SAFE_GAP_MS - Date.now();
            if (wait > 0) await page.waitForTimeout(wait);
            let reply = await input.send("press", target, stepsFor(event));
            if (reply === "not-foreground") {
                await refocus();
                reply = await input.send("press", target, stepsFor(event));
            }
            lastPress = Date.now();
            if (reply === "modifier-held")
                throw new Error("Shift, Ctrl, Alt or Windows/Super/Command was held down on the keyboard for 5 seconds, so no more keys were sent");
            if (reply !== "ok" && reply !== "taken")
                throw new Error(`Pressing a key failed: ${reply}`);
            await page.waitForTimeout(100);
            const front = await input.send("foreground", target);
            if (reply === "taken" || !front.includes(target)) {
                await refocus();
                return front || "(no window)";
            }
            return null;
        };

        // A first press can arrive before the newly focused page is ready for keys: warm up with
        // Escape until the page sees one
        for (let i = 0; ; i++) {
            await press({ code: "Escape" });
            await page.waitForTimeout(100);
            if (await page.evaluate(() => window.__keyups.length)) break;
            if (i === 20) throw new Error("Key presses don't reach the test page");
        }

        for (const layout of [...new Set(selected.map(f => f.layout))]) {
            const layoutFixtures = selected.filter(f => f.layout === layout);
            if (!SYSTEM.layouts[layout]) throw new Error(`No ${SYSTEM.os} layout ID for "${layout}" in run.js`);

            const id = await input.send("load", SYSTEM.layouts[layout]);
            if (!sessionLayouts.includes(id) && !loaded.includes(id)) loaded.push(id);
            if (await input.send("activate", target, id).catch(() => null) !== id)
                throw new Error(`Couldn't switch to the ${layout} layout (${SYSTEM.layouts[layout]})`);

            for (const fixture of layoutFixtures) {
                const event = fixture.event;
                const skipReason = SYSTEM.skip(event);
                if (skipReason) { results.push({ fixture, skipped: skipReason }); continue; }
                if (await input.send("window-layout", target) !== id) await input.send("activate", target, id);

                await page.evaluate(() => {
                    document.querySelectorAll("video").forEach(v => { v.playbackRate = 1; });
                    document.getElementById("youtube-extension-speed-indicator")?.remove();
                    window.__keyups = [];
                    window.__keydowns = [];
                });
                const takenBy = await press(event);
                if (takenBy) { results.push({ fixture, takenBy }); continue; }
                await page.waitForTimeout(150);

                const state = await page.evaluate(code => ({
                    keyup: window.__keyups.filter(k => k.code === code).pop() || null,
                    keydown: window.__keydowns.filter(k => k.code === code).pop() || null,
                    speed: document.querySelector("video").playbackRate,
                    indicator: document.getElementById("youtube-extension-speed-indicator")?.textContent ?? null,
                }), event.code);
                const outcome = outcomeOf(state.speed, state.indicator);
                results.push({
                    fixture,
                    captured: state.keyup,
                    keydown: state.keydown,
                    outcome,
                    eventDifferences: event.noKeyup
                        ? (state.keyup ? ["expected no keyup, but one reached the page"] : state.keydown ? eventDifferences(event, state.keydown) : ["no keydown either"])
                        : state.keyup ? eventDifferences(event, state.keyup) : ["no keyup reached the page"],
                    outcomeMatches: outcome === fixture.expect,
                    layoutSwitched: await input.send("window-layout", target) !== id,
                });

                // Clear a pending dead key so it doesn't combine with the next press
                if (!state.keyup || state.keyup.key === "Dead" || state.keydown?.key === "Dead") await press({ code: "Escape" });
            }
        }
    } catch (error) {
        stopped = error.message;
    } finally {
        await cleanup();
    }

    // -----------------------------------------------------------------------------------
    // Report
    // -----------------------------------------------------------------------------------
    const label = r => `${r.fixture.layout}: ${r.fixture.label}`;
    const tested = results.filter(r => !r.skipped && !r.takenBy);
    const taken = results.filter(r => r.takenBy);
    const skipped = results.filter(r => r.skipped);
    const eventMismatches = from ? [] : tested.filter(r => r.eventDifferences.length);
    const outcomeMismatches = from ? [] : tested.filter(r => !r.outcomeMatches);

    console.log(`Pressed ${tested.length} keys on ${new Set(tested.map(r => r.fixture.layout)).size} layouts; skipped ${skipped.length}.\n`);
    if (from) {
        console.log(`Keys from the ${from} entries, as this system delivers them (nothing compared):`);
        for (const r of tested)
            console.log(`  ${label(r)}: ${r.captured ? JSON.stringify(r.captured) : "no keyup"} -> ${r.outcome}`);
    } else {
        console.log(`Extension did what the fixture expects: ${tested.length - outcomeMismatches.length}/${tested.length}`);
        for (const r of outcomeMismatches)
            console.log(`  ✗ ${label(r)}: expected ${r.fixture.expect}, got ${r.outcome}`);
        console.log(`\nEvent from the system + Chrome matches the fixture: ${tested.length - eventMismatches.length}/${tested.length}`);
        for (const r of eventMismatches)
            console.log(`  ✗ ${label(r)}: ${r.eventDifferences.join("; ")}`);
    }
    for (const r of tested.filter(r => r.layoutSwitched))
        console.log(`  ! ${label(r)}: the system switched keyboard layout`);
    if (taken.length) {
        console.log("\nTaken by the system or another app before Chrome got it (a physical keyboard does the same):");
        for (const r of taken)
            console.log(`  ${label(r)}: "${r.takenBy}" came to the front`);
    }
    if (skipped.length) {
        console.log("\nSkipped:");
        for (const reason of [...new Set(skipped.map(r => r.skipped))])
            console.log(`  ${reason}: ${skipped.filter(r => r.skipped === reason).map(label).join(", ")}`);
    }

    fs.mkdirSync(path.dirname(OUTPUT), { recursive: true });
    fs.writeFileSync(OUTPUT, JSON.stringify(results.map(r => ({
        layout: r.fixture.layout, label: r.fixture.label, expected: r.fixture.expect, fixtureEvent: r.fixture.event,
        captured: r.captured, keydown: r.keydown, outcome: r.outcome, takenBy: r.takenBy, skipped: r.skipped,
    })), null, 2));
    console.log(`\nCaptured events: ${path.relative(ROOT, OUTPUT)}`);

    const settingsUnchanged = SYSTEM.settings() === settingsBefore;
    console.log(settingsUnchanged ? `${SYSTEM.settingsName}: unchanged.` : `WARNING: ${SYSTEM.settingsName} changed during the run.`);

    if (stopped) {
        console.log(`\nStopped early: ${stopped}`);
        process.exitCode = 2;
    } else if (outcomeMismatches.length || eventMismatches.length || !settingsUnchanged) {
        process.exitCode = 1;
    }
}

main().catch(error => {
    try { restoreLanguages(); } catch (e) { console.error("Couldn't restore Windows' language list:", e.message); }
    console.error(error);
    process.exitCode = 2;
});
