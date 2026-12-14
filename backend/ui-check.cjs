const { chromium } = require('playwright-core'),
  assert = require('node:assert/strict'),
  fs = require('fs');
fs.mkdirSync('screenshots', { recursive: true });
(async () => {
  const b = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const p = await b.newPage();
    p.setDefaultTimeout(4000);
    const errors = [];
    p.on('pageerror', (e) => {
      console.log(e.message);
      errors.push(e);
    });
    const event = {
      _id: 'cup',
      name: 'Campus Cup',
      categories: ['Doubles'],
      categorySettings: [],
      status: 'Group Stage',
      location: 'Central',
      startDate: '2020-01-01',
      liveCount: 0,
    };
    const match = {
      _id: 'one',
      tournamentId: 'cup',
      category: 'Doubles',
      teamA: { name: 'A'.repeat(68), players: ['Asha', 'Bob'] },
      teamB: { name: 'Comets', players: ['Dev', 'Noor'] },
      stage: 'Group',
      games: [{ scoreA: 5, scoreB: 6 }],
      currentGameIndex: 0,
      status: 'In Progress',
    };
    let events = [],
      down = false;
    await p.route('**/*', (r) => {
      const u = new URL(r.request().url());
      if (u.hostname === 'localhost') {
        const data = u.pathname.endsWith('tournaments')
          ? events
          : u.pathname.includes('matches')
            ? match
            : {
                tournament: { ...event, liveCount: 1 },
                matches: [match],
                groups: [],
                standings: [],
                teams: [],
              };
        return r.fulfill({
          status: down ? 503 : 200,
          json: data,
          headers: { 'Access-Control-Allow-Origin': '*' },
        });
      }
      if (u.hostname !== 'local.test') return r.abort();
      return r.fulfill({
        path:
          '../frontend/dist' +
          (u.pathname.startsWith('/assets/') ? u.pathname : '/index.html'),
      });
    });
    const go = (path) => p.goto('http://local.test' + path);
    const see = (s) => p.getByText(s, { exact: false }).first().waitFor();
    const click = (s) => p.getByText(s, { exact: true }).first().click();
    const fit = async () => {
      const overflow = await p.evaluate(
        () => document.documentElement.scrollWidth - innerWidth,
      );
      assert.ok(overflow <= 0, p.url() + ' overflow ' + overflow);
    };
    await go('/');
    await see('No tournaments published');
    down = true;
    await go('/tournaments');
    await see('Retry');
    down = false;
    events = [event];
    await click('Retry');
    await see('Campus Cup');
    await click('Upcoming');
    await see('No matches found');
    await click('Clear filters');
    await click('View Bracket');
    await see('Bracket Unavailable');
    await p.reload();
    await see('Bracket Unavailable');
    await p.goBack();
    await see('Campus Cup');
    events = [{ ...event, liveCount: 1, startDate: null }];
    await go('/tournaments');
    await see('Date TBD');
    await see('1 live now');
    await click('View Fixtures');
    await see('Scoreboard & QR ↗');
    await click('Scoreboard & QR ↗');
    await see('Fullscreen');
    await p.locator('article svg').waitFor();
    console.log('directory and QR route passed');
    for (const width of [360, 390, 768, 1440]) {
      await p.setViewportSize({ width, height: 820 });
      await go('/');
      await see('Campus Cup');
      await fit();
      if (width === 390 || width === 1440)
        await p.screenshot({ path: 'screenshots/home' + width + '.png' });
      await go('/tournaments/cup');
      await see('Live now');
      await fit();
      await p.getByPlaceholder('Find player or team').fill('asha');
      await see('Comets');
      await go('/demo');
      await click('Score match');
      await fit();
      await p.locator('.points button').first().click();
      await click('Undo');
      await click('Manual score');
      await p.locator('dialog input[type=number]').last().focus();
      await p.keyboard.press('Tab');
      if (width === 390)
        await p.screenshot({ path: 'screenshots/score390.png' });
      await p.keyboard.press('Escape');
      await p.locator('dialog').waitFor({ state: 'hidden' });
      console.log('width', width);
    }
    for (let i = 0; i < 15; i++) await click('Simulate 11–8');
    await see('Champion ·');
    await click('Reset demo');
    await see('Match 1 of 15');
    assert.equal(errors.length, 0);
    console.log('demo passed');
  } finally {
    await b.close();
  }
})();
