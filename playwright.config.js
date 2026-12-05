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
        // Playwright's full Chromium build, which supports loading extensions in headless mode
        channel: "chromium",
        headless: true,
    },
});
