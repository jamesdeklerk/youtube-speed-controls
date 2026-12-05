// Test helpers. Two ways to drive the REAL extension code:
//
// - extensionTest: the packaged extension (manifest.json + src/) installed in Chromium, on a
//   fake youtube.com page, with trusted key input from Chrome's input pipeline.
// - scriptTest: the real script and CSS files injected into a page, with synthetic events whose
//   every field (keyCode, timeStamp, isComposing, AltGraph...) is set exactly. Used for what
//   trusted input can't control: exact timing, IME composition, AltGraph state.
const { test: base, expect, chromium } = require("@playwright/test");
const fs = require("fs");
const os = require("os");
const path = require("path");

const ROOT = path.resolve(__dirname, "..");
const SCRIPT = path.join(ROOT, "src/javascript/script.js");
const STYLES = path.join(ROOT, "src/css/styles.css");
const MANIFEST = JSON.parse(fs.readFileSync(path.join(ROOT, "manifest.json"), "utf8"));
const FAKE_PAGE = fs.readFileSync(path.join(__dirname, "fake-youtube.html"), "utf8");

// Waiting this long between presses means the extension (100ms debounce) never ignores one
const SAFE_GAP_MS = 150;

const BACKTICK = { key: "`", code: "Backquote", keyCode: 192 };

// ---------------------------------------------------------------------------------------
// Reading the page
// ---------------------------------------------------------------------------------------
class Driver {
    constructor(page) {
        this.page = page;
    }

    speeds() {
        return this.page.evaluate(() => [...document.querySelectorAll("video")].map(v => v.playbackRate));
    }

    setSpeed(speed) {
        return this.page.evaluate(s => document.querySelectorAll("video").forEach(v => { v.playbackRate = s; }), speed);
    }

    // The speed indicator's state, or null if the extension hasn't created it
    indicator() {
        return this.page.evaluate(() => {
            const el = document.getElementById("youtube-extension-speed-indicator");
            if (!el) return null;
            const cs = getComputedStyle(el);
            return {
                text: el.textContent,
                display: el.style.display,
                left: el.style.left,
                top: el.style.top,
                animations: el.getAnimations().length,
                position: cs.position,
                zIndex: cs.zIndex,
                pointerEvents: cs.pointerEvents,
                ariaHidden: el.getAttribute("aria-hidden"),
                role: el.getAttribute("role"),
                parentIsBody: el.parentNode === document.body,
            };
        });
    }

    // Press `event` on a page at 1x and check the outcome (see tests/layouts.js for `expect`)
    async expectOutcome(event, expected) {
        const speeds = { "3x": 3, "4x": 4, "5x": 5 };
        await this.press(event);
        const indicator = await this.indicator();

        if (expected === "toggle") {
            expect(await this.speeds(), "1x -> 2x").toEqual([2]);
            expect(indicator && indicator.text).toBe("2x");
            await this.press(event);
            expect(await this.speeds(), "2x -> 1x").toEqual([1]);
            expect((await this.indicator()).text).toBe("1x");
        } else if (speeds[expected]) {
            expect(await this.speeds()).toEqual([speeds[expected]]);
            expect(indicator && indicator.text).toBe(expected);
            await this.press(event);
            expect(await this.speeds(), "pressing again keeps the speed").toEqual([speeds[expected]]);
        } else if (expected === "none") {
            expect(await this.speeds()).toEqual([1]);
            expect(indicator).toBeNull();
        } else if (expected === "indicator-only") {
            expect(await this.speeds()).toEqual([1]);
            expect(indicator && indicator.text).toBe("1x");
        } else {
            throw new Error(`Unknown expectation: ${expected}`);
        }
    }
}

// ---------------------------------------------------------------------------------------
// Trusted key input on the installed extension
// ---------------------------------------------------------------------------------------
const MODIFIER_KEYS = [
    { prop: "altKey", bit: 1, key: "Alt", code: "AltLeft", keyCode: 18 },
    { prop: "ctrlKey", bit: 2, key: "Control", code: "ControlLeft", keyCode: 17 },
    { prop: "metaKey", bit: 4, key: "Meta", code: "MetaLeft", keyCode: 91 },
    { prop: "shiftKey", bit: 8, key: "Shift", code: "ShiftLeft", keyCode: 16 },
];

class TrustedDriver extends Driver {
    constructor(page, cdp, errors) {
        super(page);
        this.cdp = cdp;
        this.errors = errors;
        this.lastPress = 0;
    }

    /**
     * Press a key through Chrome's input pipeline (DevTools protocol) with the exact key, code,
     * keyCode and modifiers given. Modifiers go down first and up last, like a person types.
     * With { noKeyup: true } the key's keyup isn't sent (some dead keys on Linux send none).
     * Waits between presses so none is debounced, unless { immediate: true }.
     * AltGraph state and IME composition can't be sent this way (an event's altGraph is
     * dropped); script.spec.js replays those events exactly.
     */
    async press(event, { immediate = false } = {}) {
        if (!immediate) {
            const wait = this.lastPress + SAFE_GAP_MS - Date.now();
            if (wait > 0) await this.page.waitForTimeout(wait);
        }
        let modifiers = 0;
        const held = MODIFIER_KEYS.filter(m => event[m.prop]);
        for (const m of held) {
            modifiers |= m.bit;
            await this.send("rawKeyDown", m, modifiers);
        }
        await this.send("rawKeyDown", event, modifiers);
        if (!event.noKeyup) await this.send("keyUp", event, modifiers);
        for (const m of held.reverse()) {
            modifiers &= ~m.bit;
            await this.send("keyUp", m, modifiers);
        }
        this.lastPress = Date.now();
    }

    send(type, { key, code, keyCode }, modifiers, autoRepeat = false) {
        return this.cdp.send("Input.dispatchKeyEvent", {
            type, key, code, modifiers, autoRepeat,
            windowsVirtualKeyCode: keyCode,
            nativeVirtualKeyCode: keyCode,
        });
    }
}

// Copy exactly what ships to the Chrome Web Store (manifest.json + src/) into a temp folder
function packageExtension() {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ysc-extension-"));
    fs.copyFileSync(path.join(ROOT, "manifest.json"), path.join(dir, "manifest.json"));
    fs.cpSync(path.join(ROOT, "src"), path.join(dir, "src"), { recursive: true });
    return dir;
}

// Chromium with the packaged extension. Every request is answered with the fake page; nothing
// goes to the network. Launched once per test worker: on macOS each launch briefly registers
// an app with the Dock, so launches are kept to a minimum.
async function launchWithExtension() {
    const extensionDir = packageExtension();
    const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), "ysc-profile-"));
    const context = await chromium.launchPersistentContext(profileDir, {
        channel: "chromium",
        headless: true,
        viewport: { width: 1280, height: 800 },
        args: [
            `--disable-extensions-except=${extensionDir}`,
            `--load-extension=${extensionDir}`,
        ],
    });
    await context.route("**/*", route => {
        const url = new URL(route.request().url());
        if (url.protocol !== "https:" || url.pathname.endsWith(".ico"))
            return route.fulfill({ status: 404, body: "" });
        return route.fulfill({ contentType: "text/html", body: FAKE_PAGE });
    });
    context.cleanup = async () => {
        await context.close();
        fs.rmSync(extensionDir, { recursive: true, force: true });
        fs.rmSync(profileDir, { recursive: true, force: true });
    };
    return context;
}

// Open a page and wait until the extension's content script has run (or check it never does).
// `locale` sets the browser language the page sees (navigator.language, Accept-Language).
async function openPage(context, url = "https://www.youtube.com/watch?v=test", { expectExtension = true, locale } = {}) {
    const page = await context.newPage();
    const cdp = await context.newCDPSession(page);
    if (locale)
        await cdp.send("Emulation.setUserAgentOverride", { userAgent: await page.evaluate(() => navigator.userAgent), acceptLanguage: locale });

    // Content scripts run in an "isolated world" named after the extension
    const worlds = [];
    cdp.on("Runtime.executionContextCreated", e => worlds.push(e.context));
    // Uncaught errors from any script on the page, the extension's included
    const errors = [];
    cdp.on("Runtime.exceptionThrown", e => errors.push(e.exceptionDetails.exception
        ? e.exceptionDetails.exception.description : e.exceptionDetails.text));
    await cdp.send("Runtime.enable");
    await page.goto(url);
    const injected = () => worlds.some(c => c.auxData && c.auxData.type === "isolated" && c.name === MANIFEST.name);

    if (expectExtension) {
        await expect.poll(injected, { message: "extension content script injected" }).toBe(true);
    } else {
        await page.waitForTimeout(500);
        expect(injected(), "extension content script should not be injected").toBe(false);
    }

    // The extension ignores presses in the first 100ms after page load (see the debounce quirk
    // test in script.spec.js), so don't press before then.
    await page.waitForFunction(ms => performance.now() > ms, SAFE_GAP_MS);
    return new TrustedDriver(page, cdp, errors);
}

const extensionTest = base.extend({
    extensionContext: [async ({}, use) => {
        const context = await launchWithExtension();
        await use(context);
        await context.cleanup();
    }, { scope: "worker" }],

    openPage: async ({ extensionContext }, use) => {
        const drivers = [];
        await use(async (...args) => {
            const driver = await openPage(extensionContext, ...args);
            drivers.push(driver);
            return driver;
        });
        for (const driver of drivers) {
            await driver.page.close();
            expect(driver.errors, "uncaught errors on the page").toEqual([]);
        }
    },
});

// ---------------------------------------------------------------------------------------
// Synthetic events on the real script, with every field controlled
// ---------------------------------------------------------------------------------------
class ScriptDriver extends Driver {
    constructor(page) {
        super(page);
        // Event timestamps are set explicitly so debounce tests are exact. Start well past the
        // script's initial "last press" time of 0.
        this.clock = 10000;
    }

    /**
     * Dispatch a key event (keyup unless `type` is given) with exactly these properties.
     * Each press is 1000ms after the last unless `advance` (ms) or `timeStamp` is given.
     * `target` is a CSS selector; the default is the focused element, as in a browser.
     */
    press(event) {
        this.clock = event.timeStamp !== undefined ? event.timeStamp
            : this.clock + (event.advance !== undefined ? event.advance : 1000);
        return this.page.evaluate(({ e, timeStamp }) => {
            const ev = new KeyboardEvent(e.type || (e.noKeyup ? "keydown" : "keyup"), {
                key: e.key || "", code: e.code || "",
                shiftKey: !!e.shiftKey, ctrlKey: !!e.ctrlKey, altKey: !!e.altKey, metaKey: !!e.metaKey,
                modifierAltGraph: !!e.altGraph, isComposing: !!e.isComposing, repeat: !!e.repeat,
                bubbles: true, cancelable: true, composed: true,
            });
            Object.defineProperty(ev, "keyCode", { get: () => e.keyCode || 0 });
            Object.defineProperty(ev, "which", { get: () => e.keyCode || 0 });
            Object.defineProperty(ev, "timeStamp", { get: () => timeStamp });
            const target = e.target ? document.querySelector(e.target) : (document.activeElement || document.body);
            target.dispatchEvent(ev);
        }, { e: event, timeStamp: this.clock });
    }
}

const scriptTest = base.extend({
    // Open the fake page (optionally with different <body> content) and load the real script
    // and CSS into it, the way the browser loads a content script once the page is ready.
    openScriptPage: async ({ page }, use) => {
        const errors = [];
        page.on("pageerror", error => errors.push(error.message));
        await use(async (bodyHtml) => {
            const html = bodyHtml === undefined ? FAKE_PAGE
                : `<!DOCTYPE html><html><head><style>html,body{margin:0}</style></head><body>${bodyHtml}</body></html>`;
            await page.route("**/*", route => route.request().url() === "https://page.test/"
                ? route.fulfill({ contentType: "text/html", body: html })
                : route.fulfill({ status: 404, body: "" }));
            await page.setViewportSize({ width: 1280, height: 800 });
            await page.goto("https://page.test/");
            await page.addStyleTag({ path: STYLES });
            await page.addScriptTag({ path: SCRIPT });
            return new ScriptDriver(page);
        });
        expect(errors, "uncaught errors on the page").toEqual([]);
    },
});

module.exports = { extensionTest, scriptTest, expect, MANIFEST, SAFE_GAP_MS, BACKTICK, ROOT, FAKE_PAGE, packageExtension };
