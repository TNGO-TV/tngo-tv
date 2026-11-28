import { fixtureLoggerPlugin } from "../../tests/support/fixture-logger.mjs";
// Local browser acceptance of the actual learner component. Every API response is
// a synthetic fixture; no request reaches a hosted service or production data.
import assert from "node:assert/strict";
import { build } from "esbuild";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const repo = fileURLToPath(new URL("../../", import.meta.url));
const before = process.argv.includes("--before");
// Accept source identity from the runner; component acceptance also runs from
// exported source snapshots and does not need permission to launch Git.
const sourceCommit = process.env.TNGO_SOURCE_COMMIT || "working-source";
const baselineCommit =
  process.env.TNGO_BASELINE_COMMIT || "fe55836f296697db4a294d4d01ffc5bf769c1105";
const baselineSource = process.env.TNGO_BASELINE_SOURCE_DIR;
if (before && !baselineSource)
  throw new Error(
    "Baseline capture requires TNGO_BASELINE_SOURCE_DIR containing the unchanged baseline source.",
  );
const sourceSha256 = createHash("sha256")
  .update(readFileSync(resolve(repo, "app/academy/learn/[courseId]/learner-course-experience.tsx")))
  .digest("hex");
const output = process.env.TNGO_EVIDENCE_DIR || `/tmp/tngo-academy-${before ? "before" : "after"}`;
mkdirSync(output, { recursive: true });
const baselinePaths = new Set([
  "app/academy/learn/[courseId]/learner-course-experience.tsx",
  "app/academy/academy.css",
  "app/globals.css",
]);
await build({
  external: ["/studio/portal/Inter.ttf", "/studio/portal/BarlowCondensed-SemiBold.ttf"],
  stdin: {
    contents: `import React from 'react';import {createRoot} from 'react-dom/client';import {LearnerCourseExperience} from './app/academy/learn/[courseId]/learner-course-experience';import './app/globals.css';import './app/academy/academy.css';const q=new URLSearchParams(location.search);createRoot(document.getElementById('root')).render(<main className="academyPage academyLearnPage"><LearnerCourseExperience courseId="invitation-fixture" learnerName="Fixture learner" initialLessonId={q.get('lesson')||''}/></main>);`,
    resolveDir: repo,
    loader: "tsx",
  },
  bundle: true,
  conditions: ["style"],
  outfile: resolve(output, "fixture.js"),
  jsx: "automatic",
  define: { "process.env.NODE_ENV": '"development"' },
  plugins: [
    fixtureLoggerPlugin,
    {
      name: "isolated-framework",
      setup(builder) {
        builder.onResolve({ filter: /^next\/link$/ }, () => ({
          path: "link",
          namespace: "fixture",
        }));
        builder.onLoad({ filter: /.*/, namespace: "fixture" }, () => ({
          contents: `import React from 'react';export default function Link({children,...props}){return React.createElement('a',props,children)}`,
          loader: "js",
          resolveDir: repo,
        }));
        if (before)
          builder.onLoad({ filter: /\.(tsx|css)$/ }, ({ path }) => {
            const relative = path.slice(repo.length);
            if (!baselinePaths.has(relative)) return;
            return {
              contents: readFileSync(resolve(baselineSource, relative), "utf8"),
              loader: path.endsWith(".css") ? "css" : "tsx",
              resolveDir: resolve(path, ".."),
            };
          });
      },
    },
  ],
});

const now = "2026-10-07T12:00:00.000Z";
function fixturePayload() {
  const lesson = (id, title, position) => ({
    id,
    slug: id,
    title,
    description: "Synthetic lesson used only for isolated browser acceptance.",
    lessonType: "article",
    articleBody: `Private fixture article for ${title.toLowerCase()}. This text never comes from or writes to a published course.`,
    durationMs: 240000,
    position,
    progress: { status: "not_started", percent: 0, version: 0, startedAt: null, completedAt: null },
    playback: null,
  });
  return {
    course: {
      id: "invitation-fixture",
      slug: "invitation-fixture",
      title: "Fixture Academy course",
      shortDescription: "Synthetic course for local browser checks.",
      description: "Synthetic course detail for acceptance only.",
      prerequisites: "No prerequisites in this fixture.",
      essentials: "Fixture notebook",
      recommendedTools: "Fixture pencil",
      audience: "Isolated test learner",
      level: "beginner",
      estimatedDurationMinutes: 8,
      academyChannelName: "TNGo Academy",
      academyChannelSlug: "academy",
      instructorName: "Fixture instructor",
      modules: [
        {
          id: "module-1",
          title: "Fixture foundations",
          summary: "Synthetic module overview.",
          position: 0,
          lessons: [
            lesson("lesson-1", "Fixture first lesson", 0),
            lesson("lesson-2", "Fixture second lesson", 1),
          ],
        },
      ],
    },
    enrollment: {
      id: "fixture-enrollment",
      status: "active",
      progressPercent: 0,
      enrolledAt: now,
      completedAt: null,
      version: 1,
    },
    commerce: { configured: false, mode: "test", paidAccessAvailable: false },
  };
}
const { chromium } = await import(process.env.TNGO_PLAYWRIGHT_MODULE || "playwright");
const browser = await chromium.launch({
  headless: true,
  chromiumSandbox: true,
  ...(process.env.TNGO_CHROMIUM_EXECUTABLE
    ? { executablePath: process.env.TNGO_CHROMIUM_EXECUTABLE }
    : {}),
  args: ["--disable-dev-shm-usage"],
});
const results = [];
const unexpectedRequests = [];
async function scenario(width, name, run) {
  const context = await browser.newContext({ viewport: { width, height: 1000 } });
  const page = await context.newPage();
  page.setDefaultTimeout(6000);
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  let payload = fixturePayload();
  const notes = new Map([
    ["lesson-1", { text: "Previously saved fixture note.", version: 1, updatedAt: now }],
  ]);
  const writes = [];
  const reads = [];
  const controls = {
    courseStatus: 200,
    noteGetStatus: 200,
    notePutStatus: 200,
    progressStatus: 200,
  };
  await context.route("**/*", async (route) => {
    const request = route.request(),
      url = new URL(request.url());
    if (url.hostname !== "127.0.0.1") {
      unexpectedRequests.push({ scenario: name, url: url.origin + url.pathname });
      return route.abort();
    }
    if (url.pathname === "/academy/learn/invitation-fixture")
      return route.fulfill({
        contentType: "text/html",
        body: '<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width,initial-scale=1"><title>Local fixture — learner acceptance</title><link rel="stylesheet" href="/fixture.css"></head><body><div id="root"></div><script src="/fixture.js"></script></body></html>',
      });
    if (["/fixture.js", "/fixture.css"].includes(url.pathname))
      return route.fulfill({
        contentType: url.pathname.endsWith(".js") ? "text/javascript" : "text/css",
        body: readFileSync(resolve(output, url.pathname.slice(1))),
      });
    if (
      ["/studio/portal/Inter.ttf", "/studio/portal/BarlowCondensed-SemiBold.ttf"].includes(
        url.pathname,
      )
    )
      return route.fulfill({
        contentType: "font/ttf",
        body: readFileSync(resolve(repo, "public", url.pathname.slice(1))),
      });
    if (/^\/fonts\/[\w.-]+\.(ttf|woff2?)$/.test(url.pathname))
      return route.fulfill({
        contentType: "font/woff2",
        body: readFileSync(resolve(repo, "public", url.pathname.slice(1))),
      });
    if (/^\/academy\/lesson-ui\/(book-open|check|shield-check)\.svg$/.test(url.pathname))
      return route.fulfill({
        contentType: "image/svg+xml",
        body: readFileSync(resolve(repo, "public", url.pathname.slice(1))),
      });
    if (url.pathname === "/api/academy/learner/courses/invitation-fixture") {
      reads.push({ path: url.pathname, method: request.method() });
      return route.fulfill(
        controls.courseStatus === 200
          ? { json: payload }
          : {
              status: controls.courseStatus,
              json: { message: "Fixture course access unavailable." },
            },
      );
    }
    if (
      url.pathname === "/api/academy/learner/courses/invitation-fixture/progress" &&
      request.method() === "POST"
    ) {
      const body = request.postDataJSON();
      writes.push({ path: url.pathname, body });
      if (controls.progressStatus !== 200)
        return route.fulfill({
          status: controls.progressStatus,
          json: { message: "Fixture progress save unavailable." },
        });
      const lesson = payload.course.modules
        .flatMap((module) => module.lessons)
        .find((item) => item.id === body.lessonId);
      assert.ok(lesson, "progress write names a fixture lesson");
      if (body.expectedVersion !== lesson.progress.version)
        return route.fulfill({
          status: 409,
          json: { message: "Fixture progress version conflict." },
        });
      lesson.progress = {
        status: body.progressPercent === 100 ? "completed" : "in_progress",
        percent: body.progressPercent,
        version: lesson.progress.version + 1,
        startedAt: now,
        completedAt: body.progressPercent === 100 ? now : null,
      };
      const lessons = payload.course.modules.flatMap((module) => module.lessons);
      payload.enrollment.progressPercent = Math.round(
        lessons.reduce((total, item) => total + item.progress.percent, 0) / lessons.length,
      );
      payload.enrollment.status = lessons.every((item) => item.progress.status === "completed")
        ? "completed"
        : "active";
      return route.fulfill({
        json: {
          progress: { id: "fixture-progress", ...lesson.progress },
          enrollmentStatus: payload.enrollment.status,
          replayed: false,
          playback: { available: false, paidAccessAvailable: false },
        },
      });
    }
    const match = url.pathname.match(
      /^\/api\/academy\/learner\/courses\/invitation-fixture\/lessons\/(lesson-[12])\/notes$/,
    );
    if (match) {
      const id = match[1],
        note = notes.get(id) || { text: "", version: 0, updatedAt: null };
      if (request.method() === "GET") {
        reads.push({ path: url.pathname, method: request.method() });
        return route.fulfill(
          controls.noteGetStatus === 200
            ? { json: { note } }
            : {
                status: controls.noteGetStatus,
                json: { message: "Fixture notes load unavailable." },
              },
        );
      }
      assert.equal(request.method(), "PUT");
      const body = request.postDataJSON();
      writes.push({ path: url.pathname, body });
      if (controls.notePutStatus !== 200)
        return route.fulfill({
          status: controls.notePutStatus,
          json: {
            message:
              controls.notePutStatus === 409
                ? "Fixture note changed in another session."
                : "Fixture note save unavailable.",
          },
        });
      if (body.expectedVersion !== note.version)
        return route.fulfill({
          status: 409,
          json: { message: "Fixture note changed in another session." },
        });
      const saved = { text: body.text, version: note.version + 1, updatedAt: now };
      notes.set(id, saved);
      return route.fulfill({ json: { note: saved } });
    }
    unexpectedRequests.push({ scenario: name, path: url.pathname, method: request.method() });
    return route.abort();
  });
  const open = async (query = "") => {
    const response = await page.goto(
      `http://127.0.0.1:5193/academy/learn/invitation-fixture${query}`,
    );
    if (!before) await assertApprovedFixtureFonts(page);
    return response;
  };
  const checkGeometry = async () =>
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1),
      false,
      "no horizontal page overflow",
    );
  try {
    await run({
      page,
      open,
      notes,
      writes,
      reads,
      controls,
      payload,
      setPayload: (next) => {
        payload = next;
      },
      checkGeometry,
    });
    assert.deepEqual(errors, [], "no browser errors");
    await checkGeometry();
    results.push({
      width,
      check: name,
      passed: true,
      apiReads: reads.length,
      capturedWrites: writes.length,
    });
  } catch (error) {
    results.push({ width, check: name, passed: false, error: error.stack, pageErrors: errors });
    process.exitCode = 1;
    await page.screenshot({
      path: resolve(output, `failure-${results.length}-${width}.png`),
      fullPage: true,
    });
  } finally {
    await context.close();
  }
}

try {
  for (const width of [390, 1440]) {
    await scenario(width, "rendered learner comparison", async ({ page, open }) => {
      await open();
      await page.getByRole("heading", { name: "Fixture first lesson", exact: true }).waitFor();
      await page.screenshot({ path: resolve(output, `lesson-${width}.png`), fullPage: true });
    });
    if (before) continue;
    await scenario(
      width,
      "responsive course structure, keyboard tabs and real route destinations",
      async ({ page, open }) => {
        await open();
        const tabs = page.getByRole("tablist", { name: "Lesson details" });
        await tabs.waitFor();
        assert.equal(await tabs.getByRole("tab").count(), 3);
        const overview = page.getByRole("tab", { name: "Overview", exact: true });
        const myNotes = page.getByRole("tab", { name: "My notes", exact: true });
        const transcript = page.getByRole("tab", { name: "Transcript", exact: true });
        await overview.focus();
        await page.keyboard.press("ArrowRight");
        assert.equal(await myNotes.getAttribute("aria-selected"), "true");
        assert.equal(await myNotes.evaluate((element) => element === document.activeElement), true);
        await page.keyboard.press("End");
        assert.equal(await transcript.getAttribute("aria-selected"), "true");
        await page
          .getByText("This is a reading lesson. The full article appears above.", { exact: true })
          .waitFor();
        await page.keyboard.press("Home");
        assert.equal(await overview.getAttribute("aria-selected"), "true");
        assert.equal(
          await page.getByRole("link", { name: "View course details" }).getAttribute("href"),
          "/academy/courses/invitation-fixture",
        );
        assert.equal(
          await page.getByRole("link", { name: "My account" }).getAttribute("href"),
          "/account",
        );
        for (const link of await page.getByRole("link", { name: "My learning", exact: true }).all())
          assert.equal(await link.getAttribute("href"), "/academy/library");
        const content = await page.locator(".invitationLessonContent").boundingBox();
        const sidebar = await page
          .getByRole("complementary", { name: "Your course" })
          .boundingBox();
        assert.ok(content && sidebar);
        if (width > 850)
          assert.ok(sidebar.x >= content.x + content.width, "desktop curriculum beside the lesson");
        else
          assert.ok(
            sidebar.y >= content.y + content.height,
            "mobile curriculum follows the lesson",
          );
      },
    );
    await scenario(
      width,
      "manual progress, completion and resume survive fixture reload",
      async ({ page, open, payload, writes }) => {
        await open();
        await page.getByText("Update lesson progress", { exact: true }).click();
        const slider = page.getByRole("slider", { name: /Lesson progress/ });
        await slider.focus();
        await page.keyboard.press("Home");
        for (let increment = 0; increment < 4; increment++) await page.keyboard.press("ArrowRight");
        await page.getByRole("button", { name: "Save progress", exact: true }).click();
        await page.waitForFunction(() =>
          document
            .querySelector('.invitationModule button[aria-current="step"] small')
            ?.textContent?.includes("40%"),
        );
        assert.equal(payload.course.modules[0].lessons[0].progress.percent, 40);
        assert.equal(writes.at(-1).body.expectedVersion, 0);
        await page.reload();
        await page.getByRole("heading", { name: "Fixture first lesson", exact: true }).waitFor();
        assert.match(
          await page.locator('.invitationModule button[aria-current="step"]').innerText(),
          /40%/,
        );
        await page.getByRole("button", { name: "Mark lesson complete", exact: true }).click();
        await page.getByRole("status").filter({ hasText: "Lesson complete" }).waitFor();
        assert.equal(writes.at(-1).body.expectedVersion, 1);
        assert.equal(payload.enrollment.progressPercent, 50);
        await page.reload();
        await page.getByRole("heading", { name: "Fixture second lesson", exact: true }).waitFor();
        await page.getByText("1 of 2 lessons complete", { exact: true }).waitFor();
        await page
          .getByRole("navigation", { name: "Course lessons" })
          .getByRole("button", { name: /Fixture first lesson/ })
          .click();
        assert.equal(new URL(page.url()).searchParams.get("lesson"), "lesson-1");
        await page.reload();
        await page.getByRole("heading", { name: "Fixture first lesson", exact: true }).waitFor();
        await page.getByRole("status").filter({ hasText: "Lesson complete" }).waitFor();
        await page.screenshot({ path: resolve(output, `progress-${width}.png`), fullPage: true });
      },
    );
    await scenario(
      width,
      "progress failure retains retry event and saves only after success",
      async ({ page, open, controls, writes, payload }) => {
        controls.progressStatus = 503;
        await open();
        const complete = page.getByRole("button", { name: "Mark lesson complete", exact: true });
        await complete.click();
        await page
          .getByRole("alert")
          .filter({ hasText: "Fixture progress save unavailable." })
          .waitFor();
        assert.equal(payload.enrollment.progressPercent, 0);
        assert.equal(await complete.isEnabled(), true);
        const first = structuredClone(writes.at(-1));
        controls.progressStatus = 200;
        await complete.click();
        await page.getByRole("status").filter({ hasText: "Lesson complete" }).waitFor();
        assert.deepEqual(
          writes.at(-1),
          first,
          "retry preserves event identity and original optimistic version",
        );
        assert.equal(writes.length, 2);
      },
    );
    await scenario(
      width,
      "private notes save, reload and remain isolated per lesson",
      async ({ page, open, notes, writes }) => {
        await open();
        await page.getByRole("tab", { name: "My notes", exact: true }).click();
        const input = page.getByRole("textbox", { name: "My private notes", exact: true });
        await input.waitFor();
        assert.equal(await input.inputValue(), "Previously saved fixture note.");
        assert.equal(await input.getAttribute("maxlength"), "10000");
        assert.equal(
          await page.getByRole("button", { name: "Save notes", exact: true }).isDisabled(),
          true,
        );
        await input.fill("My revised fixture note.");
        await page.getByRole("button", { name: "Save notes", exact: true }).click();
        await page.getByRole("status").filter({ hasText: "Notes saved" }).waitFor();
        assert.deepEqual(writes.at(-1).body, {
          text: "My revised fixture note.",
          expectedVersion: 1,
        });
        assert.equal(notes.get("lesson-1").version, 2);
        await page.reload();
        await page.getByRole("tab", { name: "My notes", exact: true }).click();
        await input.waitFor();
        assert.equal(await input.inputValue(), "My revised fixture note.");
        await page.getByRole("button", { name: "Continue to next lesson →", exact: true }).click();
        await page.getByRole("heading", { name: "Fixture second lesson", exact: true }).waitFor();
        assert.equal(new URL(page.url()).searchParams.get("lesson"), "lesson-2");
        await page.getByRole("tab", { name: "My notes", exact: true }).click();
        await input.waitFor();
        assert.equal(await input.inputValue(), "");
        await input.fill("A separate second-lesson note.");
        await page.getByRole("button", { name: "Save notes", exact: true }).click();
        await page.getByRole("status").filter({ hasText: "Notes saved" }).waitFor();
        assert.deepEqual(writes.at(-1).body, {
          text: "A separate second-lesson note.",
          expectedVersion: 0,
        });
        assert.equal(notes.get("lesson-1").text, "My revised fixture note.");
        assert.equal(notes.get("lesson-2").text, "A separate second-lesson note.");
        await page.screenshot({ path: resolve(output, `notes-${width}.png`), fullPage: true });
      },
    );
    await scenario(
      width,
      "notes load failure recovers through visible retry",
      async ({ page, open, controls, writes }) => {
        controls.noteGetStatus = 503;
        await open();
        await page.getByRole("tab", { name: "My notes", exact: true }).click();
        await page
          .getByRole("alert")
          .filter({ hasText: "Your notes could not be loaded." })
          .waitFor();
        assert.equal(
          await page.getByRole("textbox", { name: "My private notes", exact: true }).count(),
          0,
        );
        assert.equal(writes.length, 0);
        controls.noteGetStatus = 200;
        await page.getByRole("button", { name: "Retry notes", exact: true }).click();
        const input = page.getByRole("textbox", { name: "My private notes", exact: true });
        await input.waitFor();
        assert.equal(await input.inputValue(), "Previously saved fixture note.");
        assert.equal(await page.getByRole("alert").count(), 0);
      },
    );
    await scenario(
      width,
      "notes save failure preserves draft and optimistic retry",
      async ({ page, open, controls, writes, notes }) => {
        controls.notePutStatus = 503;
        await open();
        await page.getByRole("tab", { name: "My notes", exact: true }).click();
        const input = page.getByRole("textbox", { name: "My private notes", exact: true });
        await input.fill("Draft survives a transient failure.");
        await page.getByRole("button", { name: "Save notes", exact: true }).click();
        await page
          .getByRole("alert")
          .filter({ hasText: "Your notes could not be saved." })
          .waitFor();
        assert.equal(await input.inputValue(), "Draft survives a transient failure.");
        assert.equal(notes.get("lesson-1").text, "Previously saved fixture note.");
        const first = structuredClone(writes.at(-1));
        controls.notePutStatus = 200;
        await page.getByRole("button", { name: "Save notes", exact: true }).click();
        await page.getByRole("status").filter({ hasText: "Notes saved" }).waitFor();
        assert.deepEqual(writes.at(-1), first);
        assert.equal(notes.get("lesson-1").text, "Draft survives a transient failure.");
      },
    );
    await scenario(
      width,
      "note conflict requires latest version and preserves both texts for comparison",
      async ({ page, open, notes, writes }) => {
        await open();
        await page.getByRole("tab", { name: "My notes", exact: true }).click();
        const input = page.getByRole("textbox", { name: "My private notes", exact: true });
        await input.fill("Unsaved local draft to keep.");
        notes.set("lesson-1", {
          text: "Newer saved note from another fixture session.",
          version: 2,
          updatedAt: now,
        });
        await page.getByRole("button", { name: "Save notes", exact: true }).click();
        await page
          .getByRole("alert")
          .filter({ hasText: "These notes changed in another session." })
          .waitFor();
        assert.equal(await input.inputValue(), "Unsaved local draft to keep.");
        assert.equal(
          await page.getByRole("button", { name: "Save notes", exact: true }).isDisabled(),
          true,
        );
        assert.equal(writes.length, 1);
        await page.getByRole("button", { name: "Load latest saved note", exact: true }).click();
        await page.getByText("Compare with saved note", { exact: true }).waitFor();
        assert.equal(await input.inputValue(), "Unsaved local draft to keep.");
        await page.getByText("Compare with saved note", { exact: true }).click();
        await page
          .getByText("Newer saved note from another fixture session.", { exact: true })
          .waitFor();
        await page.screenshot({ path: resolve(output, `conflict-${width}.png`), fullPage: true });
        await page.getByRole("button", { name: "Save notes", exact: true }).click();
        await page.getByRole("status").filter({ hasText: "Notes saved" }).waitFor();
        assert.deepEqual(writes.at(-1).body, {
          text: "Unsaved local draft to keep.",
          expectedVersion: 2,
        });
        assert.equal(notes.get("lesson-1").version, 3);
      },
    );
    await scenario(
      width,
      "unsaved notes guard curriculum, outer shell links and page unload",
      async ({ page, open, writes }) => {
        await open();
        await page.getByRole("tab", { name: "My notes", exact: true }).click();
        const input = page.getByRole("textbox", { name: "My private notes", exact: true });
        await input.fill("Keep this unsaved fixture draft.");
        await page.getByRole("status").filter({ hasText: "Unsaved notes" }).waitFor();
        page.once("dialog", (dialog) => dialog.dismiss());
        await page.getByRole("button", { name: "Continue to next lesson →", exact: true }).click();
        await page.getByRole("heading", { name: "Fixture first lesson", exact: true }).waitFor();
        assert.equal(await input.inputValue(), "Keep this unsaved fixture draft.");
        page.once("dialog", (dialog) => dialog.dismiss());
        const shellBlocked = await page.evaluate(() => {
          const anchor = document.createElement("a");
          anchor.href = "/academy/library";
          anchor.textContent = "Synthetic outer shell link";
          document.body.append(anchor);
          const click = new MouseEvent("click", { bubbles: true, cancelable: true, button: 0 });
          anchor.dispatchEvent(click);
          anchor.remove();
          return click.defaultPrevented;
        });
        assert.equal(
          shellBlocked,
          true,
          "document guard includes shell links outside the learner root",
        );
        assert.equal(await input.inputValue(), "Keep this unsaved fixture draft.");
        const unloadBlocked = await page.evaluate(() => {
          const event = new Event("beforeunload", { cancelable: true });
          window.dispatchEvent(event);
          return event.defaultPrevented;
        });
        assert.equal(unloadBlocked, true, "dirty notes register page-unload protection");
        assert.equal(writes.length, 0, "discard confirmations do not silently save notes");
        page.once("dialog", (dialog) => dialog.accept());
        await page.getByRole("button", { name: "Continue to next lesson →", exact: true }).click();
        await page.getByRole("heading", { name: "Fixture second lesson", exact: true }).waitFor();
        await page.getByRole("tab", { name: "My notes", exact: true }).click();
        await input.waitFor();
        assert.equal(await input.inputValue(), "");
      },
    );
    await scenario(
      width,
      "course access error recovers and empty curriculum stays explicit",
      async ({ page, open, controls, payload }) => {
        controls.courseStatus = 403;
        await open();
        await page
          .getByRole("heading", { name: "This course could not be opened.", exact: true })
          .waitFor();
        assert.equal(
          await page
            .getByRole("link", { name: "Return to my library", exact: true })
            .getAttribute("href"),
          "/academy/library",
        );
        assert.equal(
          await page.getByRole("button", { name: "Mark lesson complete", exact: true }).count(),
          0,
        );
        controls.courseStatus = 200;
        await page.getByRole("button", { name: "Try again", exact: true }).click();
        await page.getByRole("heading", { name: "Fixture first lesson", exact: true }).waitFor();
        payload.course.modules = [];
        await page.reload();
        await page
          .getByRole("heading", { name: "No published lessons are available.", exact: true })
          .waitFor();
        assert.equal(
          await page.getByRole("button", { name: "Mark lesson complete", exact: true }).count(),
          0,
        );
      },
    );
  }
} finally {
  await browser.close();
  const report = {
    observedAt: new Date().toISOString(),
    sourceCommit,
    sourceSha256,
    baseline: before,
    baselineCommit,
    renderedSource: before ? "supplied baseline snapshot" : "current working tree",
    provenance:
      "Actual LearnerCourseExperience and repository CSS bundled by esbuild. The Next Link adapter uses anchor tags. Synthetic in-memory learner course, progress and notes APIs; every network request intercepted and unhandled requests aborted. No actual authentication, provider, media, database, hosted release, physical device or user acceptance is claimed.",
    results,
    unexpectedRequests,
  };
  writeFileSync(resolve(output, "components.json"), JSON.stringify(report, null, 2) + "\n");
  console.log(
    JSON.stringify({
      output,
      passed: results.filter((result) => result.passed).length,
      failed: results.filter((result) => !result.passed),
      unexpectedRequests,
    }),
  );
  if (unexpectedRequests.length) process.exitCode = 1;
}

async function assertApprovedFixtureFonts(page) {
  const loaded = await page.evaluate(async () => {
    const requests = [
      { family: "Inter", font: "400 16px Inter" },
      { family: "Barlow Condensed", font: '600 32px "Barlow Condensed"' },
    ];
    const groups = await Promise.all(
      requests.map(async ({ family, font }) => ({
        family,
        faces: [...(await document.fonts.load(font))].map((face) => ({
          family: face.family.replace(/^['"]|['"]$/g, ""),
          status: face.status,
        })),
      })),
    );
    await document.fonts.ready;
    return groups.every(
      (group) =>
        group.faces.length > 0 &&
        group.faces.every((face) => face.family === group.family && face.status === "loaded"),
    );
  });
  assert.ok(loaded, "Both approved font faces must load before fixture geometry or screenshots.");
}
