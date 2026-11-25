// Real compiled routes and UI, with trusted-ingress fixture identities and local D1.
import assert from 'node:assert/strict';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { DatabaseSync } from 'node:sqlite';
import { chromium } from 'playwright';
import { resolve } from 'node:path';

const info = JSON.parse(await readFile('.sites-runtime/social-browser/latest.json', 'utf8'));
assert.ok(info.state.startsWith(resolve('.sites-runtime/social-browser/state-')));
assert.ok(info.databasePath.startsWith(info.state + '/'));
const output = resolve(process.argv[2] || '.sites-runtime/social-browser/report');
await mkdir(output, { recursive: true });
const origin = 'http://127.0.0.1:' + info.port;
const report = { scope: info.principalFixture ? 'Compiled routes/UI and native D1/R2; explicit local principal fixture in an ignored build copy; no Clerk, production, exact Figma or installed-device acceptance' : 'Compiled application, native D1/R2; no production or installed-device acceptance', originalBuildSha256: info.originalBuildSha256, checks: [], errors: [], status: 'RUNNING' };
const browser = await chromium.launch({ executablePath: process.env.TNGO_CHROMIUM_EXECUTABLE || '/usr/bin/chromium', headless: true });
async function actor(name) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, serviceWorkers: 'block', extraHTTPHeaders: { 'oai-authenticated-user-email': `social-${name}@tngo.test`, 'oai-authenticated-user-id': 'social-' + name } });
  context.on('page', page => page.on('pageerror', error => report.errors.push(error.message)));
  return context;
}
async function visit(context, path) {
  const page = await context.newPage();
  await page.goto(origin + path, { waitUntil: 'networkidle' });
  const gate = page.getByRole('button', { name: /^I am 18 or older/ });
  if (await gate.isVisible()) await gate.click();
  return page;
}
function withDb(action) {
  const db = new DatabaseSync(info.databasePath);db.exec('PRAGMA busy_timeout=10000;PRAGMA foreign_keys=ON;');
  try { return action(db); } finally { db.close(); }
}
try {
  assert.equal(withDb(db => db.prepare('SELECT count(*) n FROM social_messages').get().n), 0, 'Use a fresh fixture');
  const a = await actor('a'), b = await actor('b'), c = await actor('c');
  const inbox = await visit(a, '/social/messages');
  await inbox.getByRole('heading', { name: 'Messages', exact: true }).waitFor();
  await inbox.getByRole('button', { name: 'New message', exact: true }).click();
  await inbox.getByText('Account B', { exact: true }).waitFor();
  await inbox.getByRole('link', { name: 'Open', exact: true }).click();
  await inbox.getByLabel('Message', { exact: true }).fill('Private browser acceptance message');
  await inbox.getByRole('button', { name: 'Send', exact: true }).click();
  await inbox.locator('.socialMessageBubble').getByText('Private browser acceptance message', { exact: true }).waitFor();
  await inbox.reload({ waitUntil: 'networkidle' });
  await inbox.locator('.socialMessageBubble').getByText('Private browser acceptance message', { exact: true }).waitFor();
  assert.equal(withDb(db => db.prepare('SELECT count(*) n FROM social_messages').get().n), 1);
  report.checks.push('Mutual contact opens, sends and reloads persisted text');
  const received = await visit(b, '/social/messages');
  await received.getByLabel('Unread messages').first().waitFor();
  await received.getByRole('link', { name: 'Open', exact: true }).click();
  await received.locator('.socialMessageBubble').getByText('Private browser acceptance message', { exact: true }).waitFor();
  let unread = 1;
  for (let attempt = 0; attempt < 30 && unread; attempt++) { unread = (await (await b.request.get(origin + '/api/social/messages')).json()).unread;if (unread) await received.waitForTimeout(100); }
  assert.equal(unread, 0);
  report.checks.push('Recipient sees unread and opening acknowledges the read marker');
  await received.locator('.socialMessage').first().getByRole('button', { name: 'Report', exact: true }).click();
  await received.getByRole('button', { name: 'Submit', exact: true }).click();
  await received.getByRole('status').filter({ hasText: 'Reported' }).waitFor();
  assert.equal(withDb(db => db.prepare('SELECT count(*) n FROM social_message_reports').get().n), 1);
  await received.getByRole('button', { name: 'Cancel', exact: true }).click();
  await received.getByRole('button', { name: 'Mute', exact: true }).click();
  await received.getByRole('button', { name: 'Unmute', exact: true }).waitFor();
  report.checks.push('Message reports persist in moderation; mute persists');
  assert.equal((await c.request.get(origin + '/api/social/messages/a')).status(), 404);
  report.checks.push('Unrelated account cannot read the conversation');
  for (const width of [390, 1440, 1920]) {
    await received.setViewportSize({ width, height: 1200 });
    assert.equal(await received.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    await received.screenshot({ path: `${output}/conversation-${width}.png`, fullPage: true });
  }
  report.checks.push('Conversation has no horizontal overflow at 390/1440/1920 (not an exact Figma result)');
  await received.getByRole('button', { name: 'Block', exact: true }).click();
  await received.waitForURL(origin + '/social/messages');
  for (const [context, peer] of [[a, 'b'], [b, 'a']]) {
    assert.equal((await context.request.get(origin + '/api/social/messages/' + peer)).status(), 404);
    assert.equal((await context.request.post(origin + '/api/social/messages/' + peer, { headers: { origin }, data: { id: crypto.randomUUID(), body: 'Blocked' } })).status(), 404);
    assert.deepEqual((await (await context.request.get(origin + '/api/social/messages')).json()).conversations, []);
  }
  report.checks.push('Block removes both inboxes and denies subsequent reads and sends in both directions');
  assert.deepEqual(report.errors, []);
  report.status = 'PASS';
} catch (error) { report.status = 'FAIL';report.errors.push(error.stack);process.exitCode = 1; }
finally { await browser.close();await writeFile(output + '/report.json', JSON.stringify(report, null, 2) + '\n'); }
console.log(JSON.stringify(report));
