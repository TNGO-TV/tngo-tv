// Isolated component check: intercepted API and local MP4; no provider or account access.
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';

const root = fileURLToPath(new URL('../../', import.meta.url));
const scratch = resolve(root, '.sites-runtime/course-video-recovery');
await mkdir(scratch, { recursive: true });
process.env.TMPDIR = scratch;
const output = resolve(process.argv[2] || 'docs/testing/evidence/AA-VIDEO-20260926/browser.json');
const reproduce = process.argv.includes('--reproduce');
await build({
  stdin: {
    contents: `import React from 'react';import{createRoot}from'react-dom/client';import{CourseVideo}from'./app/academy/course-video';createRoot(document.getElementById('root')).render(<CourseVideo title="Fixture lesson" endpoint="/playback" onReady={()=>window.ready=true}/>);`,
    resolveDir: root, loader: 'tsx',
  }, bundle: true, jsx: 'automatic', outfile: resolve(scratch, 'fixture.js'),
});
const { chromium } = await import(process.env.TNGO_PLAYWRIGHT_MODULE || 'playwright');
const browser = await chromium.launch({ headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
const results = [];
try {
  for (const width of [390, 1440]) {
    for (const [name, body, status] of (reproduce ? [['missing manifest', {}, 200]] : [
      ['missing manifest', {}, 200], ['empty manifest', { manifestUrl: '' }, 200],
      ['blank manifest', { manifestUrl: '   ' }, 200], ['numeric manifest', { manifestUrl: 42 }, 200],
      ['null response', null, 200], ['denied request', { message: 'Denied' }, 403],
    ])) {
      const context = await browser.newContext({ viewport: { width, height: 900 } });
      const page = await context.newPage();
      const errors = [];
      let requests = 0;
      page.on('pageerror', e => errors.push(e.message));
      page.setDefaultTimeout(5000);
      // Select the native-source branch using a real local MP4, not an HLS provider.
      await page.addInitScript(() => { HTMLMediaElement.prototype.canPlayType = () => 'probably'; });
      await context.route('**/*', async route => {
        const path = new URL(route.request().url()).pathname;
        if (path === '/fixture') return route.fulfill({ contentType: 'text/html', body: '<meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script src="/fixture.js"></script>' });
        if (path === '/fixture.js') return route.fulfill({ contentType: 'text/javascript', body: await readFile(resolve(scratch, 'fixture.js')) });
        if (path === '/playback') {
          requests += 1;
          return route.fulfill({ status: requests === 1 ? status : 200, contentType: 'application/json', body: JSON.stringify(requests === 1 ? body : { manifestUrl: '/fixture.mp4' }) });
        }
        if (path === '/fixture.mp4') return route.fulfill({ contentType: 'video/mp4', body: await readFile(resolve(root, 'public/tngo-system-test.mp4')) });
        return route.abort();
      });
      try {
        await page.goto('http://127.0.0.1:5196/fixture');
        if (reproduce) {
          await page.waitForFunction(() => performance.getEntriesByType('resource').some(e => e.name.endsWith('/playback')));
          await page.waitForTimeout(200);
          assert.equal(await page.getByRole('status').isVisible(), true);
          assert.equal(await page.getByRole('button', { name: 'Reload video' }).count(), 0);
          results.push({ width, name, reproduced: 'Preparing video persists with no retry after completed empty response' });
        } else {
          await page.getByRole('alert').waitFor();
          assert.equal(await page.getByRole('status').count(), 0);
          assert.equal(await page.locator('video').getAttribute('src'), null);
          await page.getByRole('button', { name: 'Reload video' }).click();
          await page.waitForFunction(() => window.ready === true);
          assert.equal(requests, 2);
          assert.equal(await page.getByRole('alert').count(), 0);
          assert.equal(await page.getByRole('status').count(), 0);
          assert.ok(await page.locator('video').evaluate(v => v.readyState >= 2));
          results.push({ width, name, passed: true, retriedAndDecodedLocalMp4: true });
        }
        assert.deepEqual(errors, []);
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
      } catch (error) {
        results.push({ width, name, passed: false, error: error.message, pageErrors: errors });
        process.exitCode = 1;
      } finally { await context.close(); }
    }
  }
} finally {
  await browser.close();
  await mkdir(resolve(output, '..'), { recursive: true });
  await writeFile(output, JSON.stringify({ mode: reproduce ? 'baseline reproduction' : 'regression', boundaries: 'Intercepted playback API, native media branch selected, real local system-test MP4. No hosted auth, HLS transport, provider, payment or publication acceptance.', results }, null, 2) + '\n');
  console.log(JSON.stringify({ output, cases: results.length, failures: results.filter(r => r.passed === false).length }));
}
