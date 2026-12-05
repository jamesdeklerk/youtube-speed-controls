/*
 * Minimal, dependency-free test harness that runs in a real browser (Chrome).
 *
 * Every test gets a brand new iframe containing a fresh copy of the REAL extension
 * script (src/javascript/script.js) and stylesheet, so no state (debounce timer,
 * indicator element, observers) leaks between tests. The extension code is loaded
 * unmodified.
 */
(function () {
    "use strict";

    const SCRIPT_URL = new URL("../src/javascript/script.js", document.baseURI).href;
    const CSS_URL = new URL("../src/css/styles.css", document.baseURI).href;

    const tests = [];

    const test = (name, fn, meta = {}) => tests.push({ name, fn, meta });

    class AssertionError extends Error { }
    class SkipError extends Error { }
    const skip = (reason) => { throw new SkipError(reason); };

    const fmt = (v) => {
        try { return JSON.stringify(v); } catch (e) { return String(v); }
    };

    const assert = {
        equal(actual, expected, message = "") {
            if (actual !== expected)
                throw new AssertionError(`${message} expected ${fmt(expected)}, got ${fmt(actual)}`.trim());
        },
        deepEqual(actual, expected, message = "") {
            if (fmt(actual) !== fmt(expected))
                throw new AssertionError(`${message} expected ${fmt(expected)}, got ${fmt(actual)}`.trim());
        },
        ok(value, message = "assertion failed") {
            if (!value)
                throw new AssertionError(message);
        },
        near(actual, expected, tolerance, message = "") {
            if (Math.abs(actual - expected) > tolerance)
                throw new AssertionError(`${message} expected ~${expected}, got ${actual}`.trim());
        },
    };

    const wait = (ms) => new Promise(resolve => setTimeout(resolve, ms));

    /**
     * Create an isolated page with the extension loaded.
     *
     * @param {object}   options
     * @param {object[]} [options.videos]   Videos to add, in DOM order: { width, height, style, speed }
     * @param {string}   [options.before]   Extra HTML placed before the videos
     * @param {string}   [options.after]    Extra HTML placed after the videos
     */
    async function createPage({ videos = [{ width: 640, height: 360 }], before = "", after = "" } = {}) {
        const iframe = document.createElement("iframe");
        iframe.className = "test-frame";
        iframe.setAttribute("width", "1200");
        iframe.setAttribute("height", "800");

        const videoHtml = videos.map((v, i) =>
            `<video data-index="${i}" width="${v.width}" height="${v.height}" ` +
            `style="display:block;background:#000;${v.style || ""}"></video>`
        ).join("\n");

        iframe.srcdoc = `<!DOCTYPE html><html><head>
            <link rel="stylesheet" href="${CSS_URL}">
            <style>html,body{margin:0;padding:0}</style>
            </head><body>
            ${before}
            ${videoHtml}
            ${after}
            <script src="${SCRIPT_URL}"><\/script>
            </body></html>`;

        const loaded = new Promise(resolve => iframe.addEventListener("load", resolve, { once: true }));
        document.getElementById("frames").appendChild(iframe);
        await loaded;

        const win = iframe.contentWindow;
        const doc = iframe.contentDocument;
        const videoEls = [...doc.querySelectorAll("video")];

        videos.forEach((v, i) => {
            if (v.speed !== undefined)
                videoEls[i].playbackRate = v.speed;
        });

        // Synthetic event timestamps are controlled explicitly so the 100ms debounce is
        // deterministic. Start well past 0 (the script's initial "last key time").
        let clock = 10000;

        return {
            iframe, win, doc,
            videos: videoEls,
            speeds: () => [...doc.querySelectorAll("video")].map(v => v.playbackRate),
            indicator: () => doc.getElementById("youtube-extension-speed-indicator"),
            frame: () => new Promise(resolve => win.requestAnimationFrame(() => resolve())),

            /**
             * Dispatch a keyboard event, the same way the browser would deliver it.
             * Defaults to "keyup" (the event the extension currently listens to).
             *
             * Supported options: type, key, code, keyCode, shiftKey, ctrlKey, altKey,
             * metaKey, altGraph, isComposing, repeat, location, timeStamp, target, advance
             */
            press(opts) {
                const type = opts.type || "keyup";

                if (opts.timeStamp !== undefined)
                    clock = opts.timeStamp;
                else
                    clock += opts.advance !== undefined ? opts.advance : 1000;

                const event = new win.KeyboardEvent(type, {
                    key: opts.key !== undefined ? opts.key : "",
                    code: opts.code || "",
                    location: opts.location || 0,
                    shiftKey: !!opts.shiftKey,
                    ctrlKey: !!opts.ctrlKey,
                    altKey: !!opts.altKey,
                    metaKey: !!opts.metaKey,
                    modifierAltGraph: !!opts.altGraph,
                    isComposing: !!opts.isComposing,
                    repeat: !!opts.repeat,
                    bubbles: true,
                    cancelable: true,
                    composed: true,
                });

                // keyCode/which/timeStamp can't be reliably set through the constructor,
                // so define them on the instance (the extension only reads these props).
                const keyCode = opts.keyCode || 0;
                Object.defineProperty(event, "keyCode", { get: () => keyCode });
                Object.defineProperty(event, "which", { get: () => keyCode });
                const ts = clock;
                Object.defineProperty(event, "timeStamp", { get: () => ts });

                const target = opts.target || doc.activeElement || doc.body;
                target.dispatchEvent(event);
                return event;
            },

            destroy() {
                iframe.remove();
            },
        };
    }

    async function run({ filter } = {}) {
        const results = [];
        const list = filter ? tests.filter(t => t.name.toLowerCase().includes(filter.toLowerCase())) : tests;

        for (const t of list) {
            const started = performance.now();
            const pages = [];
            const ctx = {
                page: async (opts) => {
                    const p = await createPage(opts);
                    pages.push(p);
                    return p;
                },
            };
            let error = null;
            try {
                await t.fn(ctx);
            } catch (e) {
                error = e;
            }
            pages.forEach(p => p.destroy());
            const skipped = error instanceof SkipError;
            results.push({
                name: t.name,
                meta: t.meta,
                skipped,
                skipReason: skipped ? error.message : null,
                passed: !error || skipped,
                error: error && !skipped ? (error.stack && !(error instanceof AssertionError) ? error.stack : error.message) : null,
                ms: Math.round(performance.now() - started),
            });
        }
        return results;
    }

    window.TestHarness = { test, assert, wait, skip, run, createPage, tests };
}());
