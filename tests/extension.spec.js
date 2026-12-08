// The packaged extension installed in Chromium, driven with trusted key input.
// These tests lock in the current behaviour: see tests/README.md before changing one.
const fs = require("fs");
const path = require("path");
const { extensionTest: test, expect, MANIFEST, SAFE_GAP_MS, BACKTICK, ROOT } = require("./helpers");
const LAYOUTS = require("./layouts");

// ---------------------------------------------------------------------------------------
// Where it runs
// ---------------------------------------------------------------------------------------
test.describe("where it runs", () => {
    for (const url of [
        "https://www.youtube.com/watch?v=test",
        "https://youtube.com/watch?v=test",
        "https://m.youtube.com/watch?v=test",
        "https://music.youtube.com/watch?v=test",
        "https://www.youtube.com/shorts/test",
        "https://www.youtube.com/",
    ]) {
        test(`runs on ${url}`, async ({ openPage }) => {
            const yt = await openPage(url);
            await yt.press(BACKTICK);
            expect(await yt.speeds()).toEqual([2]);
        });
    }

    for (const url of [
        "https://example.com/",
        "https://www.youtube-nocookie.com/embed/test",
        "https://notyoutube.com/watch?v=test",
    ]) {
        test(`does not run on ${url}`, async ({ openPage }) => {
            const yt = await openPage(url, { expectExtension: false });
            await yt.press(BACKTICK);
            expect(await yt.speeds()).toEqual([1]);
        });
    }

    test("does not run inside iframes: only the top page's videos change", async ({ openPage }) => {
        const yt = await openPage();
        await yt.page.evaluate(() => new Promise(resolve => {
            const frame = document.createElement("iframe");
            frame.src = "https://www.youtube.com/embed/test";
            frame.onload = resolve;
            document.body.appendChild(frame);
        }));
        await yt.press(BACKTICK);
        expect(await yt.speeds()).toEqual([2]);
        expect(await yt.page.frames()[1].evaluate(() => document.querySelector("video").playbackRate)).toBe(1);
    });

    test("manifest: same content script, no permissions", () => {
        expect(MANIFEST.manifest_version).toBe(3);
        expect(MANIFEST.content_scripts).toEqual([{
            matches: ["https://*.youtube.com/*"],
            js: ["src/javascript/script.js"],
            css: ["src/css/styles.css"],
        }]);
        expect(MANIFEST.permissions).toBeUndefined();
        expect(MANIFEST.host_permissions).toBeUndefined();
    });
});

// ---------------------------------------------------------------------------------------
// Keyboard layouts (tests/layouts.js)
// ---------------------------------------------------------------------------------------
test.describe("keyboard layouts", () => {
    // Keys the README lists that don't toggle on that layout (real key presses on Windows)
    const README_KEYS_THAT_DONT_TOGGLE = {
        "Arabic: >": "Shift + ] on Windows' Arabic layout, not a key the extension recognises",
        "Dutch: ù": "not one key on Windows' Dutch layout: typed with the ´ dead key (which toggles), then u",
    };

    test("every key in the README's layout list has a fixture that toggles, or is a known exception", () => {
        const readme = fs.readFileSync(path.join(ROOT, "README.md"), "utf8");
        // The first bullet list under "Non-US English Keyboard Usage"
        const sectionLines = readme.split("### Non-US English Keyboard Usage")[1].split("\n");
        const start = sectionLines.findIndex(l => l.startsWith("- "));
        const end = sectionLines.findIndex((l, i) => i > start && !l.startsWith("- "));
        const lines = sectionLines.slice(start, end);
        expect(lines.length, "layouts found in the README").toBeGreaterThanOrEqual(18);
        const missing = [];
        const exceptionsSeen = [];
        for (const line of lines) {
            const [name, keysText] = line.slice(2).split(/:\s(.+)/);
            const layout = name.split(" ")[0]; // "UK English" -> "UK", matched against "UK English"
            // Keys are the single characters, outside parentheses ("@ (i.e. Shift + 2)" -> "@")
            const keys = keysText.replace(/\([^)]*\)/g, "").split(/\s+/).filter(k => [...k].length === 1);
            for (const key of keys) {
                const id = `${name}: ${key}`;
                const toggles = LAYOUTS.some(f => f.layout.startsWith(layout) && f.event.key === key && f.expect === "toggle");
                if (id in README_KEYS_THAT_DONT_TOGGLE) {
                    exceptionsSeen.push(id);
                    expect(toggles, `${id} is listed as not toggling, but a fixture toggles`).toBe(false);
                } else if (!toggles) {
                    missing.push(id);
                }
            }
        }
        expect(missing).toEqual([]);
        expect(exceptionsSeen.sort(), "every exception is still in the README").toEqual(Object.keys(README_KEYS_THAT_DONT_TOGGLE).sort());
    });

    for (const f of LAYOUTS) {
        test(`${f.os} / ${f.layout}: ${f.label} -> ${f.expect}`, async ({ openPage }) => {
            const yt = await openPage();
            await yt.expectOutcome(f.event, f.expect);
        });
    }
});

// ---------------------------------------------------------------------------------------
// Every modifier combination, for every kind of key the code recognises and for look-alikes
// ---------------------------------------------------------------------------------------
test.describe("all modifier combinations", () => {
    // The rule the code implements. Shift is ignored.
    const expectedFor = ({ ctrlKey, altKey, metaKey }) => {
        const held = [ctrlKey, altKey, metaKey].filter(Boolean).length;
        if (held === 0) return "toggle";
        if (held > 1) return "indicator-only";
        return ctrlKey ? "3x" : metaKey ? "4x" : "5x";
    };

    const combos = [];
    for (const ctrlKey of [false, true])
        for (const altKey of [false, true])
            for (const metaKey of [false, true])
                for (const shiftKey of [false, true])
                    combos.push({ ctrlKey, altKey, metaKey, shiftKey });
    const comboName = c => ["ctrlKey", "altKey", "metaKey", "shiftKey"].filter(m => c[m]).map(m => m.replace("Key", "")).join("+") || "no modifiers";

    // Recognised: the key is ` ' " or @, or the keyCode is 192 whatever the key
    const recognised = [
        { key: "`", code: "Backquote", keyCode: 192 },
        { key: "'", code: "Quote", keyCode: 222 },
        { key: '"', code: "Quote", keyCode: 222 },
        { key: "@", code: "Digit2", keyCode: 50 },
        { key: "~", code: "Backquote", keyCode: 192 },
        { key: "Dead", code: "Backquote", keyCode: 192 },
        { key: "Unidentified", code: "", keyCode: 192 },
        { key: "ö", code: "Semicolon", keyCode: 192 },
    ];
    for (const key of recognised)
        for (const combo of combos) {
            const expected = expectedFor(combo);
            test(`${JSON.stringify(key.key)} (${key.keyCode}) + ${comboName(combo)} -> ${expected}`, async ({ openPage }) => {
                const yt = await openPage();
                await yt.expectOutcome({ ...key, ...combo }, expected);
            });
        }

    // Look-alikes and other keys: never do anything, with any modifiers
    const ignored = [
        { key: "a", code: "KeyA", keyCode: 65 },
        { key: "k", code: "KeyK", keyCode: 75 },
        { key: " ", code: "Space", keyCode: 32 },
        { key: "1", code: "Digit1", keyCode: 49 },
        { key: "2", code: "Digit2", keyCode: 50 },
        { key: ";", code: "Semicolon", keyCode: 186 },
        { key: ">", code: "Period", keyCode: 190 },
        { key: "<", code: "Comma", keyCode: 188 },
        { key: "’", code: "BracketRight", keyCode: 221 },
        { key: "‘", code: "BracketRight", keyCode: 221 },
        { key: "“", code: "BracketLeft", keyCode: 219 },
        { key: "”", code: "BracketLeft", keyCode: 219 },
        { key: "´", code: "Equal", keyCode: 187 },
        { key: "＠", code: "BracketLeft", keyCode: 0 },
        { key: "｀", code: "Backquote", keyCode: 0 },
        { key: "Dead", code: "Quote", keyCode: 222 },
        { key: "Process", code: "Backquote", keyCode: 229 },
    ];
    for (const key of ignored)
        for (const combo of combos.filter(c => !c.shiftKey))
            test(`${JSON.stringify(key.key)} (${key.keyCode}) + ${comboName(combo)} -> none`, async ({ openPage }) => {
                const yt = await openPage();
                await yt.expectOutcome({ ...key, ...combo }, "none");
            });
});

// ---------------------------------------------------------------------------------------
// Playwright's own US keyboard: a second, independent source of real key events
// ---------------------------------------------------------------------------------------
test.describe("US keyboard", () => {
    for (const [keys, expected] of [
        [["Backquote", "Backquote", "Backquote"], [2, 1, 2]],
        [["Quote", "Quote"], [2, 1]],
        [["Shift+Quote", "Shift+Quote"], [2, 1]],
        [["Shift+Digit2", "Shift+Digit2"], [2, 1]],
        [["Shift+Backquote", "Shift+Backquote"], [2, 1]],
        [["Control+Backquote", "Backquote"], [3, 1]],
        [["Meta+Backquote", "Backquote"], [4, 1]],
        [["Alt+Backquote", "Backquote"], [5, 1]],
        [["Control+Quote", "Meta+Quote", "Alt+Quote"], [3, 4, 5]],
        [["Alt+Backquote", "Control+Backquote", "Meta+Backquote", "Backquote", "Backquote"], [5, 3, 4, 1, 2]],
        [["Control+Alt+Backquote", "Control+Meta+Backquote", "Alt+Meta+Backquote"], [1, 1, 1]],
        [["Digit1", "KeyK", "Shift+Period", "Semicolon"], [1, 1, 1, 1]],
    ]) {
        test(`${keys.join(", ")} -> ${expected.map(s => `${s}x`).join(", ")}`, async ({ openPage }) => {
            const yt = await openPage();
            const seen = [];
            for (const key of keys) {
                await yt.page.waitForTimeout(SAFE_GAP_MS);
                await yt.page.keyboard.press(key);
                seen.push((await yt.speeds())[0]);
            }
            expect(seen).toEqual(expected);
        });
    }
});

// ---------------------------------------------------------------------------------------
// Key timing and state: release order, Caps Lock, holding a key down
// ---------------------------------------------------------------------------------------
test.describe("key timing and state", () => {
    // The extension reads the modifiers when the key is released
    for (const [modifier, bit] of [
        [{ key: "Control", code: "ControlLeft", keyCode: 17 }, 2],
        [{ key: "Alt", code: "AltLeft", keyCode: 18 }, 1],
        [{ key: "Meta", code: "MetaLeft", keyCode: 91 }, 4],
    ]) {
        test(`releasing ${modifier.key} before \` toggles instead [quirk]`, async ({ openPage }) => {
            const yt = await openPage();
            await yt.send("rawKeyDown", modifier, bit);
            await yt.send("rawKeyDown", BACKTICK, bit);
            await yt.send("keyUp", modifier, 0);
            await yt.send("keyUp", BACKTICK, 0);
            expect(await yt.speeds()).toEqual([2]);
        });
    }

    test("Caps Lock on: German Ö still toggles (keyCode 192)", async ({ openPage }) => {
        const yt = await openPage();
        await yt.expectOutcome({ key: "Ö", code: "Semicolon", keyCode: 192 }, "toggle");
    });

    test("holding the key down (auto-repeat) toggles once, on release", async ({ openPage }) => {
        const yt = await openPage();
        await yt.send("rawKeyDown", BACKTICK, 0);
        for (let i = 0; i < 10; i++)
            await yt.send("rawKeyDown", BACKTICK, 0, true);
        expect(await yt.speeds(), "nothing while held").toEqual([1]);
        await yt.send("keyUp", BACKTICK, 0);
        expect(await yt.speeds()).toEqual([2]);
    });
});

// ---------------------------------------------------------------------------------------
// Typing in text fields
// ---------------------------------------------------------------------------------------
test.describe("typing in text fields", () => {
    for (const [selector, read] of [
        ["#search", el => el.value],
        ["#textarea", el => el.value],
        ["#comment", el => el.textContent],
    ]) {
        test(`typing in ${selector} works normally and never changes the speed`, async ({ openPage }) => {
            const yt = await openPage();
            await yt.page.click(selector);
            for (const key of ["Backquote", "Quote", "Shift+Quote", "Shift+Digit2", "Control+Backquote", "Alt+Backquote", "Meta+Backquote"]) {
                await yt.page.waitForTimeout(SAFE_GAP_MS);
                await yt.page.keyboard.press(key);
            }
            expect(await yt.page.$eval(selector, read)).toBe("`'\"@");
            expect(await yt.speeds()).toEqual([1]);
            expect(await yt.indicator()).toBeNull();
        });
    }

    test("after clicking out of the search box, the shortcut works again", async ({ openPage }) => {
        const yt = await openPage();
        await yt.page.click("#search");
        await yt.press(BACKTICK);
        expect(await yt.speeds()).toEqual([1]);
        await yt.page.click("#player");
        await yt.press(BACKTICK);
        expect(await yt.speeds()).toEqual([2]);
    });

    test("with a button focused, the shortcut works", async ({ openPage }) => {
        const yt = await openPage();
        await yt.page.focus("#button");
        await yt.press(BACKTICK);
        expect(await yt.speeds()).toEqual([2]);
    });
});

// ---------------------------------------------------------------------------------------
// Doesn't interfere with YouTube
// ---------------------------------------------------------------------------------------
test("key events still reach the page, uncancelled", async ({ openPage }) => {
    const yt = await openPage();
    await yt.page.evaluate(() => {
        window.seen = [];
        for (const type of ["keydown", "keyup"])
            document.addEventListener(type, e => {
                if (e.key === "`") window.seen.push([e.type, e.defaultPrevented]);
            });
    });
    for (const modifiers of [{}, { ctrlKey: true }, { altKey: true }, { metaKey: true }]) {
        await yt.page.evaluate(() => { window.seen = []; });
        await yt.press({ ...BACKTICK, ...modifiers });
        expect(await yt.page.evaluate(() => window.seen), JSON.stringify(modifiers)).toEqual([["keydown", false], ["keyup", false]]);
    }
    expect(await yt.speeds(), "last press was Meta + `").toEqual([4]);
});

test("the extension's code is invisible to the page (isolated world)", async ({ openPage }) => {
    const yt = await openPage();
    const visible = await yt.page.evaluate(() =>
        ["keyupHandler", "inputActive", "keyCheck_IsToggleSpeedShortcut", "DEBOUNCE_DELAY"].filter(name => name in window));
    expect(visible).toEqual([]);
});

// ---------------------------------------------------------------------------------------
// Speeds
// ---------------------------------------------------------------------------------------
test.describe("speeds", () => {
    const SHORTCUTS = [
        ["`", BACKTICK, start => (start === 1 ? 2 : 1)],
        ["Ctrl + `", { ...BACKTICK, ctrlKey: true }, () => 3],
        ["Meta + `", { ...BACKTICK, metaKey: true }, () => 4],
        ["Alt + `", { ...BACKTICK, altKey: true }, () => 5],
    ];
    for (const start of [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 3, 4, 5])
        for (const [name, event, result] of SHORTCUTS)
            test(`${name} from ${start}x -> ${result(start)}x`, async ({ openPage }) => {
                const yt = await openPage();
                await yt.setSpeed(start);
                await yt.press(event);
                expect(await yt.speeds()).toEqual([result(start)]);
                expect((await yt.indicator()).text).toBe(`${result(start)}x`);
            });

    test("real presses follow the 100ms debounce (exact boundaries: script.spec.js)", async ({ openPage }) => {
        const yt = await openPage();
        await yt.page.evaluate(() => {
            window.keyups = [];
            document.addEventListener("keyup", e => window.keyups.push(e.timeStamp));
        });
        await yt.press(BACKTICK);
        await yt.press(BACKTICK, { immediate: true });
        // Real input timing varies with machine load, so check against the actual gap
        const [first, second] = await yt.page.evaluate(() => window.keyups);
        expect(await yt.speeds(), `gap ${second - first}ms`).toEqual([second - first < 100 ? 2 : 1]);
    });

    test("every video changes, including ones added later and ones off-screen", async ({ openPage }) => {
        const yt = await openPage();
        await yt.page.evaluate(() => {
            document.querySelector("#player video").remove();
            const replacement = document.createElement("video");
            replacement.style.cssText = "display:block;width:640px;height:360px";
            document.getElementById("player").appendChild(replacement);
            const offscreen = document.createElement("video");
            offscreen.style.cssText = "display:block;width:100px;height:60px;margin-top:3000px";
            document.body.appendChild(offscreen);
        });
        await yt.press(BACKTICK);
        expect(await yt.speeds()).toEqual([2, 2]);
    });
});

// ---------------------------------------------------------------------------------------
// Browser languages (the keyboard layout is covered above; this is the browser's language)
// ---------------------------------------------------------------------------------------
test.describe("browser languages", () => {
    for (const locale of ["en-US", "en-GB", "de-DE", "fr-FR", "es-ES", "pt-PT", "it-IT", "nl-NL", "pl-PL", "ru-RU",
        "tr-TR", "ar-SA", "he-IL", "hi-IN", "bn-IN", "ne-NP", "ja-JP", "zh-CN", "ko-KR", "vi-VN"]) {
        test(`${locale}: works the same`, async ({ openPage }) => {
            const yt = await openPage(undefined, { locale });
            expect(await yt.page.evaluate(() => navigator.language)).toBe(locale);
            await yt.press(BACKTICK);
            expect(await yt.speeds()).toEqual([2]);
            await yt.press({ ...BACKTICK, ctrlKey: true });
            expect(await yt.speeds()).toEqual([3]);
        });
    }
});

// ---------------------------------------------------------------------------------------
// Speed indicator
// ---------------------------------------------------------------------------------------
test.describe("speed indicator", () => {
    test("appears centred on the video, styled by the extension's CSS", async ({ openPage }) => {
        const yt = await openPage();
        await yt.press(BACKTICK);
        expect(await yt.indicator()).toEqual({
            text: "2x",
            display: "inline-flex",
            left: `${100 + 320}px`,
            top: `${80 + 180}px`,
            animations: 1,
            position: "fixed",
            zIndex: "9999",
            pointerEvents: "none",
            ariaHidden: "true",
            role: "presentation",
            parentIsBody: true,
        });
    });

    test("looks the same as before (size, font, colours)", async ({ openPage }) => {
        const yt = await openPage();
        await yt.press(BACKTICK);
        const style = await yt.page.$eval("#youtube-extension-speed-indicator", el => {
            const cs = getComputedStyle(el);
            return [cs.width, cs.height, cs.paddingTop, cs.borderTopLeftRadius, cs.fontSize, cs.fontWeight,
                cs.backgroundColor, cs.color, cs.alignItems, cs.justifyContent, cs.translate];
        });
        expect(style).toEqual(["50px", "50px", "25px", "50px", "45px", "700",
            "rgba(0, 0, 0, 0.5)", "rgb(243, 243, 243)", "center", "center", "-50% -50%"]);
    });

    test("disappears after about 900ms", async ({ openPage }) => {
        const yt = await openPage();
        await yt.press(BACKTICK);
        await yt.page.waitForTimeout(400);
        expect((await yt.indicator()).display).toBe("inline-flex");
        await yt.page.waitForTimeout(900);
        expect((await yt.indicator()).display).toBe("none");
    });

    test("one element, however many presses", async ({ openPage }) => {
        const yt = await openPage();
        for (const event of [BACKTICK, BACKTICK, { ...BACKTICK, ctrlKey: true }])
            await yt.press(event);
        expect(await yt.page.locator("#youtube-extension-speed-indicator").count()).toBe(1);
        expect((await yt.indicator()).text).toBe("3x");
    });

    test("follows the video if it moves while showing", async ({ openPage }) => {
        const yt = await openPage();
        await yt.press(BACKTICK);
        await yt.page.evaluate(() => { document.getElementById("player").style.left = "300px"; });
        await expect.poll(async () => (await yt.indicator()).left).toBe(`${300 + 320}px`);
    });

    test("not shown when the video is scrolled out of view (speed still changes)", async ({ openPage }) => {
        const yt = await openPage();
        await yt.page.evaluate(() => { document.body.style.height = "5000px"; window.scrollTo(0, 3000); });
        await yt.press(BACKTICK);
        expect(await yt.speeds()).toEqual([2]);
        expect(await yt.indicator()).toBeNull();
    });

    test("right-to-left page: still centred on the video", async ({ openPage }) => {
        const yt = await openPage();
        await yt.page.evaluate(() => { document.documentElement.dir = "rtl"; });
        await yt.press(BACKTICK);
        const box = await yt.page.locator("#player video").boundingBox();
        const indicator = await yt.indicator();
        expect(indicator.left).toBe(`${box.x + box.width / 2}px`);
        expect(indicator.top).toBe(`${box.y + box.height / 2}px`);
    });

    test("fullscreen: the speed changes, but the indicator stays outside the fullscreen player, so it can't be seen [quirk]", async ({ openPage }) => {
        const yt = await openPage();
        const fullscreen = await yt.cdp.send("Runtime.evaluate", {
            expression: "document.getElementById('player').requestFullscreen().then(() => document.fullscreenElement.id)",
            userGesture: true, awaitPromise: true,
        });
        expect(fullscreen.result.value).toBe("player");
        await yt.press(BACKTICK);
        expect(await yt.speeds()).toEqual([2]);
        expect(await yt.indicator()).toMatchObject({ text: "2x", display: "inline-flex", parentIsBody: true });
        expect(await yt.page.evaluate(() =>
            document.fullscreenElement.contains(document.getElementById("youtube-extension-speed-indicator")))).toBe(false);
    });

    test("doesn't block clicks on the video", async ({ openPage }) => {
        const yt = await openPage();
        await yt.press(BACKTICK);
        await yt.page.evaluate(() => {
            window.clicked = false;
            document.getElementById("player").addEventListener("click", () => { window.clicked = true; });
        });
        await yt.page.mouse.click(100 + 320, 80 + 180);
        expect(await yt.page.evaluate(() => window.clicked)).toBe(true);
    });
});
