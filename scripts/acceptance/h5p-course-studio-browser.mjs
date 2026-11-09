/** Full compiled application, real pinned libraries, disposable native D1/R2.
 * Start h5p-course-studio-local.mjs after building, then run this script once.
 * This deliberately does not claim signed Mux or production acceptance.
 */
import assert from 'node:assert/strict';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { chromium } from 'playwright';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const info = JSON.parse(await readFile(resolve(root, '.sites-runtime/h5p-browser/latest.json'), 'utf8'));
assert.ok(info.state.startsWith(resolve(root, '.sites-runtime/h5p-browser/state-')));
assert.ok(info.databasePath.startsWith(info.state + '/v3/d1/'));
assert.equal(info.assets, 2613);
const output = resolve(root, process.argv[2] || '.sites-runtime/h5p-browser/report');
await mkdir(output, { recursive: true });
const origin = 'http://127.0.0.1:4177';
const report = { releaseId: info.releaseId, scope: 'Disposable compiled application; trusted-ingress fixture identities; native D1/R2; real H5P libraries', actions: [], errors: [], status: 'RUNNING', open: ['Live signed-Mux playback', 'Exact Figma comparison'] };
const browser = await chromium.launch({ executablePath: process.env.TNGO_CHROMIUM_EXECUTABLE || '/usr/bin/chromium', headless: true });
function withDb(action) {
  const db = new DatabaseSync(info.databasePath);
  db.exec('PRAGMA busy_timeout=10000;PRAGMA foreign_keys=ON');
  try { return action(db); } finally { db.close(); }
}
async function actor(name) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, serviceWorkers: 'block', extraHTTPHeaders: { 'oai-authenticated-user-email': name + '@tngo.test', 'oai-authenticated-user-id': name } });
  context.on('page', page => page.on('pageerror', error => report.errors.push(error.message)));
  return context;
}
async function studio(context, lesson = 'slides') {
  const page = await context.newPage();
  // ?lesson= opens the lesson in Course Studio's lesson editor frame.
  await page.goto(origin + '/course-studio?course=course&lesson=' + lesson, { waitUntil: 'domcontentloaded' });
  const host = page.frameLocator('iframe[title="TNGO lesson editor"]');
  const inner = host.frameLocator('iframe.h5p-editor-iframe');
  await inner.getByText('Slide 1 of 1', { exact: true }).waitFor();
  return { page, host, inner };
}
async function action(view, label, suffix, expected = 200) {
  const [response] = await Promise.all([
    view.page.waitForResponse(response => response.url().endsWith('/' + suffix) && response.request().method() === 'POST'),
    view.host.getByRole('button', { name: label, exact: true }).click(),
  ]);
  const body = await response.json();
  assert.equal(response.status(), expected, JSON.stringify(body));
  report.actions.push({ action: label, status: response.status(), body });
  return response;
}
async function learner(lesson) {
  const context = await actor('learner'), page = await context.newPage();
  await page.goto(origin + '/academy/learn/course?lesson=' + lesson, { waitUntil: 'domcontentloaded' });
  await page.getByRole('button', { name: /^I am 18 or older/ }).click();
  return { context, page, host: page.frameLocator('iframe[title="TNGO interactive lesson"]') };
}
try {
  assert.equal(withDb(db => db.prepare('SELECT count(*) AS n FROM academy_h5p_publications').get().n), 0, 'Use a fresh disposable fixture');
  const teacher = await actor('instructor'), first = await studio(teacher);
  await first.inner.getByRole('link', { name: 'Image', exact: true }).click();
  const [chooser] = await Promise.all([first.page.waitForEvent('filechooser'), first.inner.locator('a.add:visible').last().click()]);
  const uploaded = first.page.waitForResponse(response => response.url().includes('/ajax?action=files') && response.request().method() === 'POST');
  await chooser.setFiles(resolve(root, 'public/icons/install-192.png'));
  assert.equal((await uploaded).status(), 200);
  await first.inner.locator('input[id^=field-alt-]:visible').fill('TNGO');
  await first.inner.locator('button.form-manager-done:visible').last().click();
  await action(first, 'Save lesson', 'save');
  await first.page.reload({ waitUntil: 'domcontentloaded' });
  await first.inner.getByText('Slide 1 of 1', { exact: true }).waitFor();
  const image = first.inner.locator('img[src*="/content/"][src*="/images/"]').first();
  await image.waitFor();
  const retainedImage = await first.page.request.get(await image.getAttribute('src'));
  assert.equal(retainedImage.status(), 200);
  assert.deepEqual(await retainedImage.body(), await readFile(resolve(root, 'public/icons/install-192.png')));
  report.actions.push({ action: 'Upload, save and reload project image', status: 'PASS' });

  const stale = await studio(teacher);
  await first.inner.locator('input[id^=field-extratitle-]:visible').first().fill('Title');
  await action(first, 'Save lesson', 'save');
  await action(stale, 'Save lesson', 'save', 409);
  assert.equal(await stale.inner.locator('input[id^=field-extratitle-]:visible').first().inputValue(), 'Slides');
  await stale.page.reload({ waitUntil: 'domcontentloaded' });
  await stale.inner.getByText('Slide 1 of 1', { exact: true }).waitFor();
  assert.equal(await stale.inner.locator('input[id^=field-extratitle-]:visible').first().inputValue(), 'Title');
  await action(first, 'Submit for review', 'submit');

  await first.page.getByRole('button', { name: 'Quiz', exact: true }).click();
  await first.inner.getByLabel('Question type', { exact: true }).selectOption({ label: 'True/False Question' });
  await first.inner.locator('[contenteditable=true]:visible').first().fill('Question');
  await action(first, 'Save lesson', 'save');
  await action(first, 'Submit for review', 'submit');
  const owner = await actor('owner');
  for (const title of ['Slides', 'Quiz']) {
    // Each pending review is shown with its lesson in the lesson editor.
    const review = await studio(owner, title.toLowerCase());
    const panel = review.page.locator('section.osPanel').filter({ has: review.page.locator(`iframe[title="Review ${title}"]`) });
    const [response] = await Promise.all([review.page.waitForResponse(response => response.url().endsWith('/review') && response.request().method() === 'POST'), panel.getByRole('button', { name: 'Approve reviewed lesson', exact: true }).click()]);
    assert.equal(response.status(), 200, await response.text());
    report.actions.push({ action: 'Owner approves ' + title, status: 200 });
  }
  // Learner fixture setup only. Actual course publication correctly requires a
  // ready native Mux intro, which is outside this local fixture's capabilities.
  withDb(db => db.exec("UPDATE courses SET status='published' WHERE id='course';UPDATE lessons SET status='published' WHERE id IN('slides','quiz');INSERT INTO enrolments(id,course_id,account_user_id,source) VALUES('learner_enrolment','course','learner','free');"));
  report.actions.push({ action: 'Local published-course and enrollment fixture setup; not UI publication acceptance', status: 'SETUP' });

  const quiz = await learner('quiz'), questions = quiz.host.frameLocator('iframe.h5p-iframe');
  await questions.getByRole('radio', { name: /True$/ }).click();
  await questions.getByRole('button', { name: /^Check the answers/ }).click();
  const [grade] = await Promise.all([quiz.page.waitForResponse(response => response.url().endsWith('/results') && response.request().method() === 'POST'), questions.getByRole('button', { name: /Finish/i }).click()]);
  assert.equal(grade.status(), 200);assert.equal((await grade.json()).score, 100);
  await quiz.page.waitForFunction(() => document.querySelector('[role=progressbar][aria-label="Course progress"]')?.getAttribute('aria-valuenow') === '50');
  await quiz.page.screenshot({ path: resolve(output, 'quiz-passed.png'), fullPage: true });
  await quiz.context.close();
  const slides = await learner('slides');
  const [completion] = await Promise.all([slides.page.waitForResponse(response => response.url().endsWith('/results') && response.request().method() === 'POST'), slides.page.getByRole('button', { name: 'Complete lesson', exact: true }).click()]);
  assert.equal(completion.status(), 200);assert.equal((await completion.json()).score, 100);
  await slides.page.waitForFunction(() => document.querySelector('[role=progressbar][aria-label="Course progress"]')?.getAttribute('aria-valuenow') === '100');
  await slides.page.screenshot({ path: resolve(output, 'slides-completed.png'), fullPage: true });
  await slides.context.close();

  const retry = await learner('quiz'), native = retry.host.frameLocator('iframe.h5p-iframe'), submissions = [];
  let interrupted = false;
  await retry.page.route('**/h5p/results', route => {
    submissions.push(route.request().postDataJSON());
    if (!interrupted) { interrupted = true; return route.abort('failed'); }
    return route.continue();
  });
  await native.getByRole('radio', { name: /False$/ }).click();
  await native.getByRole('button', { name: /^Check the answers/ }).click();
  await native.getByRole('button', { name: /Finish/i }).click();
  // The host page draws the save-retry frame and sends the player its retry command.
  await retry.page.getByRole('button', { name: 'Retry saving result', exact: true }).waitFor();
  const [retried] = await Promise.all([retry.page.waitForResponse(response => response.url().endsWith('/results') && response.request().method() === 'POST'), retry.page.getByRole('button', { name: 'Retry saving result', exact: true }).click()]);
  assert.equal(retried.status(), 200);assert.equal((await retried.json()).score, 0);
  assert.equal(submissions.length, 2);assert.deepEqual(submissions[0], submissions[1]);
  const attempts = withDb(db => db.prepare('SELECT q.lesson_id,a.score,a.passed,a.h5p_submission_id FROM quiz_attempts a JOIN quizzes q ON q.id=a.quiz_id ORDER BY a.created_at,a.id').all());
  assert.equal(attempts.length, 3);
  report.attempts = attempts;report.progress = withDb(db => db.prepare('SELECT lesson_id,percent FROM lesson_progress ORDER BY lesson_id').all());
  assert.deepEqual(report.progress.map(row => ({ ...row })), [{ lesson_id: 'quiz', percent: 100 }, { lesson_id: 'slides', percent: 100 }]);
  report.actions.push({ action: 'Real xAPI pass, slide completion, failed attempt and network retry persisted in D1', status: 'PASS', submissions });
  await retry.context.close();
  await action(first, 'Close editing session', 'close');
  assert.ok(withDb(db => db.prepare("SELECT closed_at FROM academy_h5p_drafts WHERE lesson_id='quiz' AND created_by='instructor'").get().closed_at));
  // Mutate fixture ownership last: changing workerd's local SQLite file can
  // restart the development proxy. No later product write relies on that proxy.
  withDb(db => db.prepare("UPDATE courses SET instructor_user_id='replacement' WHERE id='course'").run());
  try { await action(stale, 'Save lesson', 'save', 403); }
  finally { withDb(db => db.prepare("UPDATE courses SET instructor_user_id='instructor' WHERE id='course'").run()); }
  assert.equal(report.errors.length, 0, JSON.stringify(report.errors));
  report.status = 'PASS FOR DECLARED LOCAL SCOPE';
} catch (error) {
  report.status = 'FAIL';report.failure = error.stack;process.exitCode = 1;
} finally {
  await browser.close();
  await writeFile(resolve(output, 'report.json'), JSON.stringify(report, null, 2) + '\n');
}
console.log(JSON.stringify({ status: report.status, actions: report.actions.length, errors: report.errors, failure: report.failure, open: report.open }));
