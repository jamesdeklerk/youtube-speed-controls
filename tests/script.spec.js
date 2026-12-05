// The real script and CSS on a page, driven with synthetic events whose every field is set
// exactly. Covers what trusted input can't control: exact timing, IME composition, AltGraph,
// and unusual page structures. Tests marked "quirk" lock in current behaviour that may be a
// bug: see tests/README.md before changing one.
const path = require("path");
const { pathToFileURL } = require("url");
const { scriptTest: test, expect, BACKTICK, ROOT } = require("./helpers");

const CTRL_BACKTICK = { ...BACKTICK, ctrlKey: true };
const video = (style, extra = "") => `<video ${extra} style="display:block;background:#000;width:320px;height:180px;${style}"></video>`;

// ---------------------------------------------------------------------------------------
// Event types and fields
// ---------------------------------------------------------------------------------------
test.describe("event types and fields", () => {
    for (const type of ["keydown", "keypress"])
        test(`${type} does nothing (only keyup is used)`, async ({ openScriptPage }) => {
            const p = await openScriptPage();
            await p.press({ ...BACKTICK, type });
            expect(await p.speeds()).toEqual([1]);
            expect(await p.indicator()).toBeNull();
        });

    test("event from a nested element bubbles up and works", async ({ openScriptPage }) => {
        const p = await openScriptPage();
        await p.press({ ...BACKTICK, target: "#player video" });
        expect(await p.speeds()).toEqual([2]);
    });

    for (const key of [BACKTICK, { key: "@", code: "BracketLeft", keyCode: 192 }])
        test(`IME composing (isComposing) is not checked: ${key.key} still toggles [quirk]`, async ({ openScriptPage }) => {
            const p = await openScriptPage();
            await p.press({ ...key, isComposing: true });
            expect(await p.speeds()).toEqual([2]);
        });

    test("AltGraph state is not checked: AltGr + Q (@) on German Windows changes nothing but shows the indicator [quirk]", async ({ openScriptPage }) => {
        const p = await openScriptPage();
        await p.press({ key: "@", code: "KeyQ", keyCode: 81, ctrlKey: true, altKey: true, altGraph: true });
        expect(await p.speeds()).toEqual([1]);
        expect((await p.indicator()).text).toBe("1x");
    });

    test("AltGraph alone (no Ctrl/Alt flags) counts as no modifier: toggles", async ({ openScriptPage }) => {
        const p = await openScriptPage();
        await p.press({ key: "@", code: "KeyQ", keyCode: 81, altGraph: true });
        expect(await p.speeds()).toEqual([2]);
    });

    test("repeat flag on keyup is ignored", async ({ openScriptPage }) => {
        const p = await openScriptPage();
        await p.press({ ...BACKTICK, repeat: true });
        expect(await p.speeds()).toEqual([2]);
    });
});

// ---------------------------------------------------------------------------------------
// Debounce: presses less than 100ms (by event.timeStamp) after the last accepted one are ignored
// ---------------------------------------------------------------------------------------
test.describe("debounce", () => {
    for (const [gap, accepted] of [[0, false], [1, false], [50, false], [99, false], [99.9, false], [100, true], [101, true], [500, true]])
        test(`second press ${gap}ms later is ${accepted ? "accepted" : "ignored"}`, async ({ openScriptPage }) => {
            const p = await openScriptPage();
            await p.press(BACKTICK);
            await p.press({ ...BACKTICK, advance: gap });
            expect(await p.speeds()).toEqual([accepted ? 1 : 2]);
        });

    test("press within 100ms of page load is ignored (the timer starts at 0) [quirk]", async ({ openScriptPage }) => {
        const p = await openScriptPage();
        await p.press({ ...BACKTICK, timeStamp: 50 });
        expect(await p.speeds()).toEqual([1]);
        await p.press({ ...BACKTICK, timeStamp: 100 });
        expect(await p.speeds()).toEqual([2]);
    });

    test("applies across different shortcuts", async ({ openScriptPage }) => {
        const p = await openScriptPage();
        await p.press(BACKTICK);
        await p.press({ ...CTRL_BACKTICK, advance: 50 });
        expect(await p.speeds()).toEqual([2]);
    });

    test("ignored presses don't extend the window", async ({ openScriptPage }) => {
        const p = await openScriptPage();
        await p.press(BACKTICK);                      // t      -> 2x
        await p.press({ ...BACKTICK, advance: 60 });  // t + 60  ignored
        await p.press({ ...BACKTICK, advance: 60 });  // t + 120 -> 1x
        expect(await p.speeds()).toEqual([1]);
    });

    test("unrelated keys don't affect it", async ({ openScriptPage }) => {
        const p = await openScriptPage();
        await p.press(BACKTICK);
        await p.press({ key: "a", code: "KeyA", keyCode: 65, advance: 200 });
        await p.press({ ...BACKTICK, advance: 10 });
        expect(await p.speeds()).toEqual([1]);
    });

    test("an unsupported combination (Ctrl + Alt + `) still starts the window [quirk]", async ({ openScriptPage }) => {
        const p = await openScriptPage();
        await p.press({ ...BACKTICK, ctrlKey: true, altKey: true });
        await p.press({ ...BACKTICK, advance: 50 });
        expect(await p.speeds()).toEqual([1]);
    });

    test("a press with no videos on the page still starts the window [quirk]", async ({ openScriptPage }) => {
        const p = await openScriptPage("");
        await p.press(BACKTICK);
        await p.page.evaluate(v => document.body.insertAdjacentHTML("afterbegin", v), video(""));
        await p.press({ ...BACKTICK, advance: 50 });
        expect(await p.speeds()).toEqual([1]);
    });

    test("a press while typing in a text field doesn't start the window", async ({ openScriptPage }) => {
        const p = await openScriptPage();
        await p.page.focus("#search");
        await p.press(BACKTICK);
        await p.page.evaluate(() => document.activeElement.blur());
        await p.press({ ...BACKTICK, advance: 10 });
        expect(await p.speeds()).toEqual([2]);
    });
});

// ---------------------------------------------------------------------------------------
// Focus: which focused elements block the shortcut
// ---------------------------------------------------------------------------------------
test.describe("focus", () => {
    for (const [label, html, works] of [
        ["text input", `<input id="f" type="text">`, false],
        ["search input", `<input id="f" type="search">`, false],
        ["checkbox", `<input id="f" type="checkbox">`, false],
        ["range slider", `<input id="f" type="range">`, false],
        ["textarea", `<textarea id="f"></textarea>`, false],
        ["contenteditable (YouTube comment box)", `<div id="f" contenteditable="true">x</div>`, false],
        ["contenteditable=plaintext-only", `<div id="f" contenteditable="plaintext-only">x</div>`, false],
        ["child of a contenteditable", `<div contenteditable="true"><span id="f" tabindex="0">x</span></div>`, false],
        ["button", `<button id="f">b</button>`, true],
        ["link", `<a id="f" href="#">a</a>`, true],
        ["focusable div", `<div id="f" tabindex="0">x</div>`, true],
        ["focusable video", `<video id="f" tabindex="0" style="width:320px;height:180px"></video>`, true],
        ["select [quirk]", `<select id="f"><option>a</option></select>`, true],
    ])
        test(`${label}: shortcut ${works ? "works" : "is ignored"}`, async ({ openScriptPage }) => {
            const p = await openScriptPage(video("") + html);
            await p.page.focus("#f");
            expect(await p.page.evaluate(() => document.activeElement.id)).toBe("f");
            await p.press(BACKTICK);
            expect((await p.speeds())[0]).toBe(works ? 2 : 1);
        });

    test("input inside a shadow root: the page sees the host as focused, so the shortcut works [quirk]", async ({ openScriptPage }) => {
        const p = await openScriptPage(video("") + `<div id="host"></div>`);
        await p.page.evaluate(() => {
            const root = document.getElementById("host").attachShadow({ mode: "open" });
            root.innerHTML = `<input id="f">`;
            root.getElementById("f").focus();
        });
        expect(await p.page.evaluate(() => document.activeElement.id)).toBe("host");
        await p.press(BACKTICK);
        expect(await p.speeds()).toEqual([2]);
    });

    test("the focused element decides, not the event target", async ({ openScriptPage }) => {
        const p = await openScriptPage();
        await p.page.focus("#search");
        await p.press({ ...BACKTICK, target: "body" });
        expect(await p.speeds()).toEqual([1]);
    });
});

// ---------------------------------------------------------------------------------------
// Several videos
// ---------------------------------------------------------------------------------------
test("videos at different speeds each toggle on their own [quirk]", async ({ openScriptPage }) => {
    const p = await openScriptPage(video("") + video("") + video(""));
    await p.page.evaluate(() => {
        const v = document.querySelectorAll("video");
        v[1].playbackRate = 2;
        v[2].playbackRate = 1.5;
    });
    await p.press(BACKTICK);
    expect(await p.speeds()).toEqual([2, 1, 1]);
});

test("a video inside a shadow root isn't found, so it isn't changed [quirk]", async ({ openScriptPage }) => {
    const p = await openScriptPage(video("") + `<div id="host"></div>`);
    const shadowSpeed = () => p.page.evaluate(() => document.getElementById("host").shadowRoot.querySelector("video").playbackRate);
    await p.page.evaluate(v => { document.getElementById("host").attachShadow({ mode: "open" }).innerHTML = v; }, video(""));
    await p.press(BACKTICK);
    expect(await p.speeds()).toEqual([2]);
    expect(await shadowSpeed()).toBe(1);
});

test("no videos: nothing happens and no indicator is created", async ({ openScriptPage }) => {
    const p = await openScriptPage("");
    await p.press(BACKTICK);
    expect(await p.indicator()).toBeNull();
});

// ---------------------------------------------------------------------------------------
// Speed indicator: which video, edge cases
// ---------------------------------------------------------------------------------------
test.describe("speed indicator", () => {
    test("goes on the first video in view, skipping ones above or below", async ({ openScriptPage }) => {
        const p = await openScriptPage(
            video("position:absolute;top:-1000px;left:0") +
            video("position:absolute;top:300px;left:200px;width:400px;height:200px") +
            video("position:absolute;top:2000px;left:0"));
        await p.press(BACKTICK);
        expect(await p.indicator()).toMatchObject({ left: "400px", top: "400px" });
    });

    test("shows the speed of that video", async ({ openScriptPage }) => {
        const p = await openScriptPage(video("") + video(""));
        await p.page.evaluate(() => { document.querySelectorAll("video")[1].playbackRate = 2; });
        await p.press(BACKTICK);
        expect((await p.indicator()).text).toBe("2x");
    });

    test("a partly visible video counts as in view", async ({ openScriptPage }) => {
        const p = await openScriptPage(video("position:absolute;top:-170px;left:0"));
        await p.press(BACKTICK);
        expect((await p.indicator()).display).toBe("inline-flex");
    });

    test("display:none videos are skipped", async ({ openScriptPage }) => {
        const p = await openScriptPage(video("display:none") + video("position:absolute;top:300px;left:50px"));
        await p.press(BACKTICK);
        expect((await p.indicator()).left).toBe(`${50 + 160}px`);
    });

    test("zero-size first video in view: an empty, unanimated indicator element is added [quirk]", async ({ openScriptPage }) => {
        const p = await openScriptPage(video("position:absolute;top:100px;left:10px;width:0;height:0") + video("position:absolute;top:300px;left:0"));
        await p.press(BACKTICK);
        expect(await p.speeds()).toEqual([2, 2]);
        expect(await p.indicator()).toMatchObject({ text: "", display: "", animations: 0 });
    });

    test("other speeds are shown as they are, e.g. 1.5x [quirk]", async ({ openScriptPage }) => {
        const p = await openScriptPage();
        await p.setSpeed(1.5);
        await p.press({ ...BACKTICK, ctrlKey: true, altKey: true });
        expect((await p.indicator()).text).toBe("1.5x");
    });

    test("a new press restarts the animation", async ({ openScriptPage }) => {
        const p = await openScriptPage();
        await p.press(BACKTICK);
        await p.page.waitForTimeout(600);
        await p.press(BACKTICK);
        await p.page.waitForTimeout(600);
        expect(await p.indicator()).toMatchObject({ display: "inline-flex", animations: 1 });
        await p.page.waitForTimeout(600);
        expect((await p.indicator()).display).toBe("none");
    });

    test("hidden if the video leaves the view while showing", async ({ openScriptPage }) => {
        const p = await openScriptPage();
        await p.press(BACKTICK);
        await p.page.evaluate(() => { document.getElementById("player").style.top = "5000px"; });
        await expect.poll(async () => (await p.indicator()).display).toBe("none");
    });

    test("page changes after it has gone don't bring it back", async ({ openScriptPage }) => {
        const p = await openScriptPage();
        await p.press(BACKTICK);
        await p.page.waitForTimeout(1100);
        await p.page.evaluate(() => { document.getElementById("player").style.left = "50px"; });
        await p.page.waitForTimeout(100);
        expect((await p.indicator()).display).toBe("none");
    });
});

// ---------------------------------------------------------------------------------------
// The key capture tool (tests/key-capture.html) works
// ---------------------------------------------------------------------------------------
test("key-capture page records the event and what the extension did", async ({ page }) => {
    await page.goto(pathToFileURL(path.join(ROOT, "tests/key-capture.html")).href);
    await page.click("video");
    await page.waitForFunction(() => performance.now() > 150); // see the page-load debounce quirk
    for (const key of ["Backquote", "Control+Backquote", "Control+Backquote", "Digit1"]) {
        await page.keyboard.press(key);
        await page.waitForTimeout(150);
    }
    const keyups = JSON.parse(await page.inputValue("#output")).filter(r => r.event.type === "keyup");
    expect(keyups[0].event).toMatchObject({ key: "`", code: "Backquote", keyCode: 192 });
    expect(keyups.map(r => r.result.outcome)).toEqual(["1x -> 2x", "2x -> 3x", "indicator only (3x)", "nothing"]);
});
