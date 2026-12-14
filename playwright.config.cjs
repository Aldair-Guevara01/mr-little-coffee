const { defineConfig, devices } = require('@playwright/test');
module.exports = defineConfig({
  testDir: './tests/e2e', timeout: 150000, expect: { timeout: 15000 }, workers: 1, fullyParallel: false,
  reporter: [['list'], ['json', { outputFile: process.env.PLAYWRIGHT_RESULTS_FILE || 'docs/evidence/e2e-results.json' }]],
  outputDir: 'test-results',
  use: { baseURL: 'http://localhost:3100', channel: 'chrome', headless: true, screenshot: 'only-on-failure', trace: 'retain-on-failure' },
  projects: [{ name: 'desktop', use: { viewport: { width: 1440, height: 1000 } } }, { name: 'mobile', use: { ...devices['Pixel 7'], defaultBrowserType: 'chromium' } }],
  webServer: { command: 'node scripts/e2e-server.cjs', url: 'http://localhost:3100', reuseExistingServer: false, timeout: 120000 },
  globalTeardown: './scripts/e2e-teardown.cjs',
});
