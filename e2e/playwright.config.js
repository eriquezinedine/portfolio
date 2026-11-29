// @ts-check
const { defineConfig } = require("@playwright/test");

const VIEWPORTS = {
  "phone-320": { width: 320, height: 640 },
  "phone-375": { width: 375, height: 812 },
  "tablet-768": { width: 768, height: 1024 },
  "laptop-1024": { width: 1024, height: 768 },
  "desktop-1440": { width: 1440, height: 900 },
  "desktop-1920": { width: 1920, height: 1080 },
};

module.exports = defineConfig({
  testDir: "./tests",
  timeout: 60_000,
  retries: 0,
  workers: 4,
  reporter: [["list"]],
  use: {
    baseURL: process.env.BASE_URL || "https://zinedinetorres.dev",
    browserName: "chromium",
    trace: "off",
  },
  projects: Object.entries(VIEWPORTS).map(([name, viewport]) => ({
    name,
    use: { viewport, isMobile: viewport.width < 768, hasTouch: viewport.width < 768 },
  })),
});
