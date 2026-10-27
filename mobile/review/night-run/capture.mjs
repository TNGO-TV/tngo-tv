import { chromium } from '../../../.review-tools/node_modules/playwright/index.mjs';
const browser = await chromium.launch({ headless: true, executablePath: '/home/ammosync/.cache/ms-playwright/chromium_headless_shell-1243/chrome-headless-shell-linux64/chrome-headless-shell', args: ['--no-sandbox'] });
try {
  for (const width of [390, 1440]) {
    const page = await browser.newPage({ viewport: { width, height: 844 } });
    await page.route(/https:\/\/(?:tngotv\.com|tngo\.tv)\//, r => r.abort('blockedbyclient'));
    page.on('pageerror', e => console.log('pageerror', e.message));
    await page.goto('http://127.0.0.1:8088');
    await page.getByTestId('home-screen').waitFor();
    await page.screenshot({ path: `mobile/review/night-run/home-${width}.png` });
    for (const section of ['home-intro', 'home-channels', 'home-formats', 'home-app', 'home-calendar', 'home-opportunities', 'home-academy']) {
      await page.getByTestId(section).scrollIntoViewIfNeeded();
      await page.screenshot({ path: `mobile/review/night-run/${section}-${width}.png` });
    }
    for (const name of ['Brands', 'Watch', 'Academy', 'Account']) {
      await page.getByRole('tab', { name, exact: true }).last().click();
      await page.waitForTimeout(400);
      await page.screenshot({ path: `mobile/review/night-run/${name.toLowerCase()}-${width}.png` });
    }
    await page.close();
  }
} finally { await browser.close(); }
