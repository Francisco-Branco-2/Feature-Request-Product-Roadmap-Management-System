const { defineConfig } = require('playwright/test');

module.exports = defineConfig({
  testDir: './tests/e2e',
  workers: 1,
  forbidOnly: Boolean(process.env.CI),
  reporter: [['list'], ['./tests/e2e/resultado.cjs'], ['html', { open: 'never' }]],
  use: { baseURL: 'http://127.0.0.1:4173', trace: 'retain-on-failure' },
  webServer: {
    command: 'node --import ./tests/e2e/github-fixture.mjs server/src/index.js',
    env: { PORT: '4173' },
    url: 'http://127.0.0.1:4173/login',
    reuseExistingServer: false
  }
});
