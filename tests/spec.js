/*
 * Characterization tests: these describe what the extension does TODAY.
 *
 * Tests tagged { quirk: true } lock in current behaviour that may be a bug. If a fix
 * changes one of them, update the test in the same commit and explain why, so every
 * behaviour change is deliberate and reviewed.
 */
(function () {
    "use strict";

    const { test, assert, wait, skip } = window.TestHarness;

    const BACKTICK = { key: "`", code: "Backquote", keyCode: 192 };
    const CTRL_BACKTICK = { ...BACKTICK, ctrlKey: true };
    const META_BACKTICK = { ...BACKTICK, metaKey: true };
    const ALT_BACKTICK = { ...BACKTICK, altKey: true };

    const EXPECTED_SPEED = { "3x": 3, "4x": 4, "5x": 5 };

    // ====================================================================================
    // Keyboard layouts (see tests/fixtures/layouts.js)
    // ====================================================================================
    window.LAYOUT_FIXTURES.forEach(f => {
        const name = `[layout] ${f.os} / ${f.layout}: ${f.label} -> ${f.expect}`;

        test(name, async ({ page }) => {
            const p = await page();
            p.press(f.event);

            if (f.expect === "toggle") {
                assert.deepEqual(p.speeds(), [2], "1x -> 2x:");
                assert.equal(p.indicator() && p.indicator().textContent, "2x", "indicator:");
                p.press(f.event);
                assert.deepEqual(p.speeds(), [1], "2x -> 1x:");
                assert.equal(p.indicator().textContent, "1x", "indicator:");
            } else if (EXPECTED_SPEED[f.expect]) {
                assert.deepEqual(p.speeds(), [EXPECTED_SPEED[f.expect]], "speed:");
                assert.equal(p.indicator() && p.indicator().textContent, f.expect, "indicator:");
                p.press(f.event);
                assert.deepEqual(p.speeds(), [EXPECTED_SPEED[f.expect]], "pressing again keeps speed:");
            } else if (f.expect === "none") {
                assert.deepEqual(p.speeds(), [1], "speed unchanged:");
                assert.equal(p.indicator(), null, "no indicator:");
            } else if (f.expect === "indicator-only") {
                assert.deepEqual(p.speeds(), [1], "speed unchanged:");
                assert.equal(p.indicator() && p.indicator().textContent, "1x", "indicator still shown:");
            } else {
                throw new Error(`Unknown expectation ${f.expect}`);
            }
        }, { group: "layout", fixture: f, quirk: f.expect === "indicator-only" });
    });

    // ====================================================================================
    // Event types
    // ====================================================================================
    test("only keyup triggers: keydown does nothing", async ({ page }) => {
        const p = await page();
        p.press({ ...BACKTICK, type: "keydown" });
        assert.deepEqual(p.speeds(), [1]);
        assert.equal(p.indicator(), null);
    }, { group: "events" });

    test("only keyup triggers: keypress does nothing", async ({ page }) => {
        const p = await page();
        p.press({ ...BACKTICK, type: "keypress" });
        assert.deepEqual(p.speeds(), [1]);
    }, { group: "events" });

    test("keyup with repeat flag still triggers (keyup is never a repeat in practice)", async ({ page }) => {
        const p = await page();
        p.press({ ...BACKTICK, repeat: true });
        assert.deepEqual(p.speeds(), [2]);
    }, { group: "events" });

    test("event dispatched on a nested element bubbles to document and triggers", async ({ page }) => {
        const p = await page({ after: `<div id="d"><span id="s">x</span></div>` });
        p.press({ ...BACKTICK, target: p.doc.getElementById("s") });
        assert.deepEqual(p.speeds(), [2]);
    }, { group: "events" });

    // ====================================================================================
    // Toggle / speed logic
    // ====================================================================================
    test("toggle sequence 1 -> 2 -> 1 -> 2", async ({ page }) => {
        const p = await page();
        const seen = [];
        for (let i = 0; i < 3; i++) { p.press(BACKTICK); seen.push(p.speeds()[0]); }
        assert.deepEqual(seen, [2, 1, 2]);
    }, { group: "speed" });

    [0.25, 0.5, 1.25, 1.5, 1.75, 2, 3, 4, 5].forEach(start => {
        test(`toggle from ${start}x goes to 1x`, async ({ page }) => {
            const p = await page({ videos: [{ width: 640, height: 360, speed: start }] });
            p.press(BACKTICK);
            assert.deepEqual(p.speeds(), [1]);
            assert.equal(p.indicator().textContent, "1x");
        }, { group: "speed" });
    });

    [[CTRL_BACKTICK, 3], [META_BACKTICK, 4], [ALT_BACKTICK, 5]].forEach(([evt, speed]) => {
        [1, 2, 3, 4, 5, 1.5].forEach(start => {
            test(`${speed}x shortcut from ${start}x sets ${speed}x`, async ({ page }) => {
                const p = await page({ videos: [{ width: 640, height: 360, speed: start }] });
                p.press(evt);
                assert.deepEqual(p.speeds(), [speed]);
                assert.equal(p.indicator().textContent, `${speed}x`);
            }, { group: "speed" });
        });
    });

    test("3x -> toggle -> 1x -> toggle -> 2x -> 5x -> toggle -> 1x", async ({ page }) => {
        const p = await page();
        const seen = [];
        [CTRL_BACKTICK, BACKTICK, BACKTICK, ALT_BACKTICK, BACKTICK].forEach(e => { p.press(e); seen.push(p.speeds()[0]); });
        assert.deepEqual(seen, [3, 1, 2, 5, 1]);
    }, { group: "speed" });

    test("Shift does not affect which shortcut fires (Shift + Ctrl + ` = 3x)", async ({ page }) => {
        const p = await page();
        p.press({ ...CTRL_BACKTICK, shiftKey: true, key: "~" });
        assert.deepEqual(p.speeds(), [3]);
    }, { group: "speed" });

    test("AltGraph modifier state is ignored by the current code (Ctrl + Alt + AltGraph = no change)", async ({ page }) => {
        const p = await page();
        p.press({ key: "@", code: "KeyQ", keyCode: 81, ctrlKey: true, altKey: true, altGraph: true });
        assert.deepEqual(p.speeds(), [1]);
        assert.equal(p.indicator().textContent, "1x");
    }, { group: "speed", quirk: true });

    // ====================================================================================
    // Multiple videos
    // ====================================================================================
    test("all videos on the page are changed", async ({ page }) => {
        const p = await page({ videos: [{ width: 320, height: 180 }, { width: 320, height: 180 }, { width: 320, height: 180 }] });
        p.press(BACKTICK);
        assert.deepEqual(p.speeds(), [2, 2, 2]);
        p.press(CTRL_BACKTICK);
        assert.deepEqual(p.speeds(), [3, 3, 3]);
    }, { group: "videos" });

    test("videos off-screen are changed too", async ({ page }) => {
        const p = await page({ videos: [{ width: 320, height: 180 }, { width: 320, height: 180, style: "margin-top:3000px" }] });
        p.press(BACKTICK);
        assert.deepEqual(p.speeds(), [2, 2]);
    }, { group: "videos" });

    test("videos at different speeds each toggle independently", async ({ page }) => {
        const p = await page({ videos: [{ width: 320, height: 180, speed: 1 }, { width: 320, height: 180, speed: 2 }, { width: 320, height: 180, speed: 1.5 }] });
        p.press(BACKTICK);
        assert.deepEqual(p.speeds(), [2, 1, 1]);
    }, { group: "videos", quirk: true });

    test("videos added after load are picked up", async ({ page }) => {
        const p = await page({ videos: [] });
        const v = p.doc.createElement("video");
        v.width = 640; v.height = 360; v.style.display = "block";
        p.doc.body.prepend(v);
        p.press(BACKTICK);
        assert.deepEqual(p.speeds(), [2]);
        assert.equal(p.indicator().textContent, "2x");
    }, { group: "videos" });

    test("no videos: nothing happens and no indicator is created", async ({ page }) => {
        const p = await page({ videos: [] });
        p.press(BACKTICK);
        assert.equal(p.indicator(), null);
    }, { group: "videos" });

    // ====================================================================================
    // Debounce (100ms, based on event.timeStamp)
    // ====================================================================================
    [[0, false], [50, false], [99, false], [100, true], [101, true], [500, true]].forEach(([gap, accepted]) => {
        test(`debounce: second press ${gap}ms later is ${accepted ? "accepted" : "ignored"}`, async ({ page }) => {
            const p = await page();
            p.press(BACKTICK);
            p.press({ ...BACKTICK, advance: gap });
            assert.deepEqual(p.speeds(), [accepted ? 1 : 2]);
        }, { group: "debounce" });
    });

    test("debounce applies across different shortcuts (` then Ctrl + ` 50ms later)", async ({ page }) => {
        const p = await page();
        p.press(BACKTICK);
        p.press({ ...CTRL_BACKTICK, advance: 50 });
        assert.deepEqual(p.speeds(), [2]);
    }, { group: "debounce" });

    test("debounce: ignored presses don't extend the window (t, t+60 ignored, t+120 accepted)", async ({ page }) => {
        const p = await page();
        p.press(BACKTICK);                    // t     -> 2x
        p.press({ ...BACKTICK, advance: 60 }); // t+60  ignored
        p.press({ ...BACKTICK, advance: 60 }); // t+120 -> 1x
        assert.deepEqual(p.speeds(), [1]);
    }, { group: "debounce" });

    test("debounce: unrelated keys don't affect it", async ({ page }) => {
        const p = await page();
        p.press(BACKTICK);
        p.press({ key: "a", code: "KeyA", keyCode: 65, advance: 200 });
        p.press({ ...BACKTICK, advance: 10 }); // 210ms after the last shortcut
        assert.deepEqual(p.speeds(), [1]);
    }, { group: "debounce" });

    test("debounce: unsupported modifier combination still counts as a press", async ({ page }) => {
        const p = await page();
        p.press({ ...BACKTICK, ctrlKey: true, altKey: true }); // indicator-only
        p.press({ ...BACKTICK, advance: 50 });
        assert.deepEqual(p.speeds(), [1]);
    }, { group: "debounce", quirk: true });

    test("debounce: press with no videos on the page still starts the debounce window", async ({ page }) => {
        const p = await page({ videos: [] });
        p.press(BACKTICK);
        const v = p.doc.createElement("video");
        v.width = 640; v.height = 360; v.style.display = "block";
        p.doc.body.prepend(v);
        p.press({ ...BACKTICK, advance: 50 });
        assert.deepEqual(p.speeds(), [1]);
    }, { group: "debounce", quirk: true });

    test("debounce: press while typing in an input does not start the debounce window", async ({ page }) => {
        const p = await page({ after: `<input id="i">` });
        p.doc.getElementById("i").focus();
        p.press(BACKTICK);
        p.doc.getElementById("i").blur();
        p.press({ ...BACKTICK, advance: 10 });
        assert.deepEqual(p.speeds(), [2]);
    }, { group: "debounce" });

    // ====================================================================================
    // Focus: typing in text fields must not change the speed
    // ====================================================================================
    const focusCases = [
        ["text input", `<input id="f" type="text">`, false],
        ["search input", `<input id="f" type="search">`, false],
        ["checkbox input", `<input id="f" type="checkbox">`, false],
        ["textarea", `<textarea id="f"></textarea>`, false],
        ["contenteditable div (YouTube comment box)", `<div id="f" contenteditable="true">x</div>`, false],
        ["contenteditable=plaintext-only", `<div id="f" contenteditable="plaintext-only">x</div>`, false],
        ["button", `<button id="f">b</button>`, true],
        ["link", `<a id="f" href="#">a</a>`, true],
        ["div with tabindex", `<div id="f" tabindex="0">x</div>`, true],
        ["select", `<select id="f"><option>a</option></select>`, true],
    ];
    focusCases.forEach(([label, html, triggers]) => {
        test(`focus on ${label}: ${triggers ? "shortcut works" : "shortcut ignored"}`, async ({ page }) => {
            const p = await page({ after: html });
            const el = p.doc.getElementById("f");
            el.focus();
            assert.equal(p.doc.activeElement, el, "element focused:");
            p.press(BACKTICK);
            assert.deepEqual(p.speeds(), [triggers ? 2 : 1]);
        }, { group: "focus", quirk: label === "select" });
    });

    test("focus on the video element itself: shortcut works", async ({ page }) => {
        const p = await page();
        p.videos[0].tabIndex = 0;
        p.videos[0].focus();
        p.press(BACKTICK);
        assert.deepEqual(p.speeds(), [2]);
    }, { group: "focus" });

    test("focus inside a nested child of a contenteditable: ignored", async ({ page }) => {
        const p = await page({ after: `<div contenteditable="true"><span id="f" tabindex="0">x</span></div>` });
        p.doc.getElementById("f").focus();
        p.press(BACKTICK);
        assert.deepEqual(p.speeds(), [1]);
    }, { group: "focus" });

    test("input inside an open shadow root: activeElement is the host, so the shortcut still fires", async ({ page }) => {
        const p = await page({ after: `<div id="host"></div>` });
        const host = p.doc.getElementById("host");
        const root = host.attachShadow({ mode: "open" });
        root.innerHTML = `<input id="f">`;
        root.getElementById("f").focus();
        assert.equal(p.doc.activeElement, host, "activeElement is shadow host:");
        p.press({ ...BACKTICK, target: root.getElementById("f") });
        assert.deepEqual(p.speeds(), [2]);
    }, { group: "focus", quirk: true });

    test("uses document.activeElement, not the event target: event on body while input focused is ignored", async ({ page }) => {
        const p = await page({ after: `<input id="f">` });
        p.doc.getElementById("f").focus();
        p.press({ ...BACKTICK, target: p.doc.body });
        assert.deepEqual(p.speeds(), [1]);
    }, { group: "focus" });

    test("after leaving an input (blur), the shortcut works again", async ({ page }) => {
        const p = await page({ after: `<input id="f">` });
        const el = p.doc.getElementById("f");
        el.focus();
        p.press(BACKTICK);
        el.blur();
        p.press(BACKTICK);
        assert.deepEqual(p.speeds(), [2]);
    }, { group: "focus" });

    // ====================================================================================
    // Speed indicator
    // ====================================================================================
    test("indicator: created once, with id, aria-hidden and role", async ({ page }) => {
        const p = await page();
        p.press(BACKTICK);
        p.press(BACKTICK);
        p.press(CTRL_BACKTICK);
        const els = p.doc.querySelectorAll("#youtube-extension-speed-indicator");
        assert.equal(els.length, 1, "single element:");
        assert.equal(els[0].getAttribute("aria-hidden"), "true");
        assert.equal(els[0].getAttribute("role"), "presentation");
        assert.equal(els[0].parentNode, p.doc.body, "appended to body:");
        assert.equal(els[0].textContent, "3x");
    }, { group: "indicator" });

    test("indicator: shown as inline-flex, centred on the video", async ({ page }) => {
        const p = await page({ videos: [{ width: 640, height: 360, style: "margin-left:100px;margin-top:50px" }] });
        p.press(BACKTICK);
        const ind = p.indicator();
        assert.equal(ind.style.display, "inline-flex");
        assert.equal(ind.style.left, `${100 + 320}px`);
        assert.equal(ind.style.top, `${50 + 180}px`);
        const cs = p.win.getComputedStyle(ind);
        assert.equal(cs.position, "fixed");
        assert.equal(cs.pointerEvents, "none");
    }, { group: "indicator" });

    test("indicator: hidden again after the animation (~900ms)", async ({ page }) => {
        const p = await page();
        p.press(BACKTICK);
        assert.equal(p.indicator().style.display, "inline-flex");
        await wait(400);
        assert.equal(p.indicator().style.display, "inline-flex", "still visible at 400ms:");
        await wait(800);
        assert.equal(p.indicator().style.display, "none", "hidden after 1200ms:");
    }, { group: "indicator" });

    test("indicator: a new press restarts the animation (only one running)", async ({ page }) => {
        const p = await page();
        p.press(BACKTICK);
        await wait(600);
        p.press(BACKTICK);
        await wait(600); // 1200ms after the first press, 600ms after the second
        assert.equal(p.indicator().style.display, "inline-flex", "still visible:");
        assert.equal(p.indicator().getAnimations().length, 1, "one animation:");
        await wait(600);
        assert.equal(p.indicator().style.display, "none", "hidden:");
    }, { group: "indicator" });

    test("indicator: placed on the first video in the viewport, skipping off-screen ones", async ({ page }) => {
        const p = await page({
            videos: [
                { width: 320, height: 180, style: "position:absolute;top:-1000px;left:0" },
                { width: 400, height: 200, style: "position:absolute;top:300px;left:200px" },
            ],
        });
        p.press(BACKTICK);
        assert.equal(p.indicator().style.left, `${200 + 200}px`);
        assert.equal(p.indicator().style.top, `${300 + 100}px`);
    }, { group: "indicator" });

    test("indicator: shows the speed of the first video in the viewport", async ({ page }) => {
        const p = await page({ videos: [{ width: 320, height: 180, speed: 1 }, { width: 320, height: 180, speed: 2 }] });
        p.press(BACKTICK);
        assert.equal(p.indicator().textContent, "2x");
    }, { group: "indicator" });

    test("indicator: non-integer speeds are shown as-is (from 1.5x, Ctrl + Alt + ` shows 1.5x)", async ({ page }) => {
        const p = await page({ videos: [{ width: 320, height: 180, speed: 1.5 }] });
        p.press({ ...BACKTICK, ctrlKey: true, altKey: true });
        assert.equal(p.indicator().textContent, "1.5x");
    }, { group: "indicator", quirk: true });

    test("indicator: not shown when no video is in the viewport (speed still changes)", async ({ page }) => {
        const p = await page({ videos: [{ width: 320, height: 180, style: "margin-top:3000px" }] });
        p.press(BACKTICK);
        assert.deepEqual(p.speeds(), [2]);
        assert.equal(p.indicator(), null);
    }, { group: "indicator" });

    test("indicator: partially visible video counts as in the viewport", async ({ page }) => {
        const p = await page({ videos: [{ width: 320, height: 180, style: "position:absolute;top:-170px;left:0" }] });
        p.press(BACKTICK);
        assert.equal(p.indicator().style.display, "inline-flex");
    }, { group: "indicator" });

    test("indicator: zero-size first video in viewport -> empty indicator element created but not shown/animated", async ({ page }) => {
        const p = await page({
            videos: [
                { width: 0, height: 0, style: "position:absolute;top:100px;left:10px" },
                { width: 320, height: 180, style: "position:absolute;top:300px;left:0" },
            ],
        });
        p.press(BACKTICK);
        assert.deepEqual(p.speeds(), [2, 2]);
        const ind = p.indicator();
        assert.ok(ind, "element exists");
        assert.equal(ind.textContent, "", "empty text:");
        assert.equal(ind.style.display, "", "no inline display set:");
        assert.equal(ind.getAnimations().length, 0, "not animated:");
    }, { group: "indicator", quirk: true });

    test("indicator: display:none video (zero rect at 0,0) is skipped", async ({ page }) => {
        const p = await page({
            videos: [
                { width: 320, height: 180, style: "display:none" },
                { width: 320, height: 180, style: "position:absolute;top:300px;left:50px" },
            ],
        });
        p.press(BACKTICK);
        assert.equal(p.indicator().style.left, `${50 + 160}px`);
    }, { group: "indicator" });

    test("indicator: follows the video when the DOM changes while visible", async ({ page }) => {
        const p = await page({ videos: [{ width: 320, height: 180, style: "position:absolute;top:0;left:0" }] });
        p.press(BACKTICK);
        assert.equal(p.indicator().style.left, "160px");
        p.videos[0].style.left = "200px";
        await p.frame(); await p.frame();
        assert.equal(p.indicator().style.left, "360px");
    }, { group: "indicator" });

    test("indicator: hidden when the video leaves the viewport while visible", async ({ page }) => {
        const p = await page({ videos: [{ width: 320, height: 180, style: "position:absolute;top:0;left:0" }] });
        p.press(BACKTICK);
        p.videos[0].style.top = "5000px";
        await p.frame(); await p.frame();
        assert.equal(p.indicator().style.display, "none");
    }, { group: "indicator" });

    test("indicator: DOM changes while hidden don't show it", async ({ page }) => {
        const p = await page({ videos: [{ width: 320, height: 180, style: "position:absolute;top:0;left:0" }] });
        p.press(BACKTICK);
        await wait(1100);
        p.videos[0].style.left = "50px";
        await p.frame(); await p.frame();
        assert.equal(p.indicator().style.display, "none");
    }, { group: "indicator" });

    test("indicator: styles from the extension stylesheet are applied", async ({ page }) => {
        const p = await page();
        p.press(BACKTICK);
        const cs = p.win.getComputedStyle(p.indicator());
        assert.equal(cs.zIndex, "9999");
        assert.equal(cs.width, "50px");
        assert.equal(cs.paddingTop, "25px");
        assert.equal(cs.fontSize, "45px");
    }, { group: "indicator" });

    // ====================================================================================
    // Key capture tool (tests/key-capture.html) still works
    // ====================================================================================
    test("key-capture page records events and the extension's result", async () => {
        const iframe = document.createElement("iframe");
        iframe.width = 1200; iframe.height = 800;
        iframe.src = "key-capture.html";
        const loaded = new Promise(r => iframe.addEventListener("load", r, { once: true }));
        document.getElementById("frames").appendChild(iframe);
        await loaded;
        try {
            let d;
            try { d = iframe.contentDocument; } catch (e) { d = null; }
            if (!d)
                skip("file:// pages can't access each other; runs via tests/run_headless.py");
            const w = iframe.contentWindow;
            const e = new w.KeyboardEvent("keyup", { key: "`", code: "Backquote", bubbles: true });
            Object.defineProperty(e, "keyCode", { get: () => 192 });
            Object.defineProperty(e, "timeStamp", { get: () => 10000 });
            d.body.dispatchEvent(e);
            const rows = JSON.parse(d.getElementById("output").value);
            assert.equal(rows.length, 1);
            assert.equal(rows[0].event.key, "`");
            assert.equal(rows[0].result.outcome, "1x -> 2x");
        } finally {
            iframe.remove();
        }
    }, { group: "tools" });

    // ====================================================================================
    // Script isolation / globals
    // ====================================================================================
    test("script defines no globals on window", async ({ page }) => {
        const p = await page();
        ["keyupHandler", "lastKeyupTime", "inputActive", "keyCheck_IsToggleSpeedShortcut", "DEBOUNCE_DELAY"]
            .forEach(name => assert.ok(!(name in p.win), `global ${name} leaked`));
    }, { group: "misc" });
}());
