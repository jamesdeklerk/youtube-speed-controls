// Dev-only test configuration. The extension itself is plain HTML/JS/CSS with no dependencies.
// Run with: npm test
const { defineConfig } = require("@playwright/test");

module.exports = defineConfig({
    testDir: "tests",
    fullyParallel: true,
    forbidOnly: true,
    retries: 0,
    reporter: [["list"]],
    timeout: 60000,
    use: {
        // Chromium's headless shell: never shows up in the macOS Dock. The extension tests
        // launch the full Chromium build themselves, as only it can load extensions.
        headless: true,
    },
});
