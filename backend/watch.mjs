import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
// Use built assets and the temporary test server. No production or external requests.
export async function watch({ server, event, match, token, user }) {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const base = 'http://127.0.0.1:' + server.address().port;
    const open = async (path, admin) => {
      const page = await browser.newPage({
        viewport: { width: 390, height: 820 },
      });
      page.setDefaultTimeout(5000);
      page.on('pageerror', (error) => console.error(error.message));
      await page.route('**/*', async (route) => {
        const request = route.request(),
          url = new URL(request.url());
        if (url.hostname === 'localhost') {
          const headers = {
            'Access-Control-Allow-Origin': '*',
            'Access-Control-Allow-Headers': 'authorization,content-type',
            'Access-Control-Allow-Methods': 'GET,POST,PUT,OPTIONS',
          };
          if (request.method() === 'OPTIONS')
            return route.fulfill({ headers, status: 204 });
          if (url.pathname.endsWith('auth/me'))
            return route.fulfill({ headers, json: user });
          const api = url.pathname
            .replace('/api/matches', '/m')
            .replace('/api/tournaments', '/t');
          const response = await route.fetch({ url: base + api });
          return route.fulfill({ response, headers });
        }
        if (url.hostname !== 'local.test') return route.abort();
        const file = url.pathname.startsWith('/assets/')
          ? url.pathname
          : '/index.html';
        return route.fulfill({
          path: fileURLToPath(
            new URL('../frontend/dist' + file, import.meta.url),
          ),
        });
      });
      if (admin)
        await page.addInitScript(
          (value) => localStorage.setItem('token', value),
          token,
        );
      await page.goto('http://local.test' + path);
      return page;
    };
    const viewer = await open('/matches/' + match._id);
    await viewer.getByText('Fullscreen').waitFor();
    const scorer = await open(
      '/tournaments/' + event.id + '?tab=Fixtures&category=Doubles',
      true,
    );
    const link = scorer.locator('a[href="/matches/' + match._id + '"]');
    await link.locator('..').getByText('Enter Score').click();
    const before = Number(await viewer.locator('strong').first().innerText());
    const start = Date.now();
    await scorer.locator('.points button').first().click();
    await scorer.getByText('Saved', { exact: true }).waitFor();

    const check = (n) =>
      viewer.waitForFunction(
        (value) =>
          Number(document.querySelector('article strong').textContent) ===
          value,
        n,
        { timeout: 5000 },
      );
    await check(before + 1);
    const elapsed = Date.now() - start;
    console.log('Second browser received point in', elapsed, 'ms');
    assert.ok(elapsed < 5000);
    await scorer.getByText('Undo', { exact: true }).click();
    await check(before);
  } finally {
    await browser.close();
  }
}
