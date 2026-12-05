import { videoModel } from "./support/figma-layout-fixture.mjs";
import assert from "node:assert/strict";
import test from "node:test";
import { load, slideModel } from "./support/figma-layout-fixture.mjs";

const model = await slideModel();
const { LessonSaves } = await load("app/course-studio/lesson-saves.ts", model);
const { blankSlide, presentationParams, slidesFrom } = model;
const slides = { build: presentationParams, read: slidesFrom };

/** A fake editing-session API: one lesson, versions as numbers, If-Match enforced. */
function server() {
  const state = { version: 0, params: null, saves: [], submits: 0 };
  const send = async (url, init = {}) => {
    const path = new URL(url, "https://tngo.tv").pathname;
    const reply = (status, body, headers = {}) =>
      new Response(JSON.stringify(body), { status, headers });
    if (path.endsWith("/drafts")) return reply(200, { id: "d1", saved: state.version > 0 });
    if (path.includes("/params/"))
      return reply(200, { params: { params: state.params } }, { etag: `"v${state.version}"` });
    if (path.endsWith("/save")) {
      const headers = new Headers(init.headers);
      const match = headers.get("if-match"),
        none = headers.get("if-none-match");
      if (
        (state.version === 0 && none !== "*") ||
        (state.version > 0 && match !== `"v${state.version}"`)
      )
        return reply(409, { message: "Changed elsewhere." });
      state.version += 1;
      state.params = JSON.parse(init.body).params;
      state.saves.push({ keepalive: Boolean(init.keepalive) });
      return reply(200, {}, { etag: `"v${state.version}"` });
    }
    if (path.endsWith("/submit")) {
      assert.equal(new Headers(init.headers).get("if-match"), `"v${state.version}"`);
      state.submits += 1;
      return reply(200, {});
    }
    return reply(404, {});
  };
  return { state, send };
}
const titled = (text) => ({ ...blankSlide("title"), text: { "Slide title": text } });

test("an edit followed at once by leaving the lesson is saved", async () => {
  const { state, send } = server();
  const saves = new LessonSaves(send, slides, 60_000);
  const reports = [];
  saves.addEventListener("report", (event) => reports.push(event.result.state));
  await saves.open("c", "l");
  saves.change("c", "l", [titled("Zeroing")], "Lesson");
  assert.equal(state.saves.length, 0);
  await saves.flush("c/l"); // what the builder does when the lesson, the tab or the studio closes
  assert.equal(state.saves.length, 1);
  assert.equal(state.submits, 1);
  assert.equal(state.params.presentation.slides[0].keywords[0].main, "Zeroing");
  assert.deepEqual(reports, ["saved"]);
});

test("returning to a lesson continues from its own slides and version, never a reload", async () => {
  const { state, send } = server();
  const saves = new LessonSaves(send, slides, 60_000);
  const reports = [];
  saves.addEventListener("report", (event) => reports.push(event.result.state));
  await saves.open("c", "l");
  const first = [titled("One")];
  saves.change("c", "l", first, "Lesson");
  void saves.flush("c/l"); // leaving: the save is still in flight
  const back = await saves.open("c", "l"); // waits for it
  assert.equal(back.value, first);
  assert.equal(state.version, 1);
  saves.change("c", "l", [titled("Two")], "Lesson");
  await saves.flush("c/l");
  assert.equal(state.version, 2); // the next save used the version the first one returned
  assert.equal(state.params.presentation.slides[0].keywords[0].main, "Two");
  assert.deepEqual(reports, ["saved", "saved"]);
});

test("saves run one at a time and the last change is the one kept", async () => {
  const { state, send } = server();
  const saves = new LessonSaves(send, slides, 60_000);
  await saves.open("c", "l");
  saves.change("c", "l", [titled("A")], "Lesson");
  const one = saves.flush("c/l");
  saves.change("c", "l", [titled("B")], "Lesson");
  const two = saves.flush("c/l");
  await Promise.all([one, two]);
  // B replaced A before A was sent, so one save carries B.
  assert.equal(state.version, 1);
  assert.equal(state.params.presentation.slides[0].keywords[0].main, "B");
});

test("a failed save stays pending and is reported", async () => {
  const { state, send } = server();
  let fail = true;
  const flaky = (url, init) =>
    fail && String(url).endsWith("/save")
      ? Promise.resolve(new Response(JSON.stringify({ message: "Unavailable." }), { status: 503 }))
      : send(url, init);
  const saves = new LessonSaves(flaky, slides, 60_000);
  const reports = [];
  saves.addEventListener("report", (event) => reports.push(event.result));
  await saves.open("c", "l");
  saves.change("c", "l", [titled("Kept")], "Lesson");
  await saves.flush("c/l");
  assert.deepEqual(reports, [{ state: "error", message: "Unavailable." }]);
  fail = false;
  await saves.flush("c/l");
  assert.equal(state.params.presentation.slides[0].keywords[0].main, "Kept");
});

test("leaving the page sends pending changes with keepalive", async () => {
  const { state, send } = server();
  const saves = new LessonSaves(send, slides, 60_000);
  await saves.open("c", "l");
  saves.change("c", "l", [titled("Last words")], "Lesson");
  saves.leavePage();
  await new Promise((resolve) => setTimeout(resolve, 10));
  assert.deepEqual(state.saves, [{ keepalive: true }]);
  // A page restored from the cache opens the lesson again from what was saved.
  const again = await saves.open("c", "l");
  assert.equal(again.value[0].text["Slide title"], "Last words");
});

test("a change is saved shortly after the last edit", async () => {
  const { state, send } = server();
  const saves = new LessonSaves(send, slides, 20);
  await saves.open("c", "l");
  saves.change("c", "l", [titled("A")], "Lesson");
  saves.change("c", "l", [titled("AB")], "Lesson");
  await new Promise((resolve) => setTimeout(resolve, 80));
  assert.equal(state.saves.length, 1);
  assert.equal(state.params.presentation.slides[0].keywords[0].main, "AB");
});

test("an interrupted submission is reconciled on open without another edit", async () => {
  const { state, send } = server();
  state.version = 1;
  state.params = presentationParams({}, [titled("Existing")]);
  const saves = new LessonSaves(send, slides);
  await saves.open("c", "l");
  assert.equal(state.submits, 1);
  assert.equal(state.saves.length, 0);
});
test("leaving during a running save serializes the newer edit and retains the leave guard until submission", async () => {
  const { state, send } = server();
  let started, release;
  const busy = new Promise((ok) => (started = ok)),
    wait = new Promise((ok) => (release = ok));
  const saves = new LessonSaves(
    async (url, init) => {
      if (String(url).endsWith("/save") && !state.saves.length) {
        started();
        await wait;
      }
      return send(url, init);
    },
    slides,
    60000,
  );
  await saves.open("c", "l");
  saves.change("c", "l", [titled("First")], "Lesson");
  const first = saves.flush("c/l");
  await busy;
  assert.equal(saves.hasUnsavedChanges, true);
  saves.change("c", "l", [titled("Second")], "Lesson");
  saves.leavePage();
  release();
  await first;
  await saves.flushAll();
  assert.equal(saves.hasUnsavedChanges, false);
  assert.equal(state.submits, 2);
  assert.equal(state.params.presentation.slides[0].keywords[0].main, "Second");
});
test("an unsuccessful submission retries the saved version without rewriting the lesson", async () => {
  const { state, send } = server();
  let refuse = true;
  const saves = new LessonSaves(
    (url, init) =>
      refuse && String(url).endsWith("/submit")
        ? Promise.resolve(new Response("{}", { status: 503 }))
        : send(url, init),
    slides,
    60000,
  );
  await saves.open("c", "l");
  saves.change("c", "l", [titled("Retry")], "Lesson");
  await saves.flushAll();
  assert.equal(saves.hasUnsavedChanges, true);
  refuse = false;
  await saves.flushAll();
  assert.equal(state.saves.length, 1);
  assert.equal(state.submits, 1);
  assert.equal(saves.hasUnsavedChanges, false);
});

test("restoring a cached page rechecks access before returning the saved lesson", async () => {
  const { send } = server();
  let revoked = false;
  const saves = new LessonSaves(
    (url, init) =>
      revoked
        ? Promise.resolve(Response.json({ message: "Access revoked." }, { status: 403 }))
        : send(url, init),
    slides,
  );
  await saves.open("c", "l");
  saves.leavePage();
  revoked = true;
  await assert.rejects(saves.open("c", "l"), { message: "Access revoked." });
});

test("the closed-session and revoked-access frames receive distinct save outcomes", async () => {
  for (const [code, state] of [
    ["ACADEMY_H5P_SESSION_CLOSED", "closed"],
    ["ACADEMY_H5P_UNAVAILABLE", "revoked"],
  ]) {
    const { send } = server();
    const saves = new LessonSaves(
      (url, init) =>
        String(url).endsWith("/save")
          ? Promise.resolve(Response.json({ error: code }, { status: 404 }))
          : send(url, init),
      slides,
      60_000,
    );
    let outcome;
    saves.addEventListener("report", (event) => {
      outcome = event.result.state;
    });
    await saves.open("c", "l");
    saves.change("c", "l", [titled("Pending")], "Lesson");
    await saves.flush("c/l");
    assert.equal(outcome, state);
  }
});

for (const source of ["opened from storage", "created this session", "legacy without an ID"]) {
  test(`an incomplete rewrite retains the last saved video question (${source})`, async () => {
    const existing = source !== "created this session";
    const quiz = await load("app/course-studio/quiz-model.ts");
    const { videoFrom, videoParams } = await videoModel(quiz);
    const format = { build: videoParams, read: videoFrom };
    const { state, send } = server();
    const question = { ...quiz.blankQuestion("truefalse"), text: "Opening text" };
    if (existing) {
      const action = quiz.questionAction(question);
      if (source === "legacy without an ID") delete action.subContentId;
      state.version = 1;
      state.params = {
        interactiveVideo: {
          assets: {
            interactions: [
              {
                duration: { from: 12, to: 20 },
                displayType: "button",
                pause: false,
                x: 4,
                y: 8,
                width: 42,
                height: 17,
                action,
              },
            ],
          },
        },
      };
    }
    const saves = new LessonSaves(send, format, 60_000);
    const { value } = await saves.open("c", "l");
    const item = existing ? value.questions[0] : { key: question.key, time: 45, question };
    async function write(queue, lesson, item, text) {
      queue.change(
        "c",
        "l",
        { ...lesson, questions: [{ ...item, question: { ...item.question, text } }] },
        "Lesson",
      );
      await queue.flush("c/l");
    }
    await write(saves, value, item, "First complete rewrite");
    const last = structuredClone(state.params.interactiveVideo.assets.interactions);
    assert.equal(last.length, 1);
    assert.equal(last[0].action.params.question, "<p>First complete rewrite</p>");
    if (source === "legacy without an ID") assert.equal("subContentId" in last[0].action, false);
    await write(saves, value, item, "");
    assert.deepEqual(state.params.interactiveVideo.assets.interactions, last);
    const fresh = new LessonSaves(send, format, 60_000);
    const { value: reopened } = await fresh.open("c", "l");
    assert.equal(reopened.questions[0].question.text, "First complete rewrite");
    await write(fresh, reopened, reopened.questions[0], "Finished rewrite");
    assert.equal(
      state.params.interactiveVideo.assets.interactions[0].action.params.question,
      "<p>Finished rewrite</p>",
    );
  });
}

test("adding a chapter preserves serialized hotspot and bookmark text through save and reopen", async () => {
  const quiz = await load("app/course-studio/quiz-model.ts");
  const { videoFrom, videoParams } = await videoModel(quiz);
  const format = { build: videoParams, read: videoFrom };
  const { state, send } = server();
  const hotspot = {
    x: 7,
    y: 11,
    width: 30,
    height: 20,
    duration: { from: 4, to: 12 },
    pause: false,
    label: "Teacher&#x27;s &amp; learner&#39;s",
    displayType: "button",
    action: {
      library: "H5P.Text 1.1",
      subContentId: "saved",
      params: { text: "<p>Teacher&#39;s note &copy; &amp;#39;</p>" },
    },
  };
  const bookmark = { time: 2, label: "Teacher&#39;s introduction" };
  state.version = 1;
  state.params = {
    interactiveVideo: { assets: { interactions: [hotspot], bookmarks: [bookmark] } },
  };
  const saves = new LessonSaves(send, format, 60000);
  const { value } = await saves.open("c", "l");
  value.chapters.push({ key: "new", time: 35, label: "Next & last" });
  saves.change("c", "l", value, "Video");
  await saves.flush("c/l");
  const assets = state.params.interactiveVideo.assets;
  assert.deepEqual(assets.interactions, [hotspot]);
  assert.deepEqual(assets.bookmarks, [bookmark, { time: 35, label: "Next &amp; last" }]);
  const next = new LessonSaves(send, format, 60000);
  const { value: reopened } = await next.open("c", "l");
  assert.equal(reopened.hotspots[0].detail, "Teacher's note © &#39;");
  assert.equal(reopened.hotspots[0].label, "Teacher's & learner's");
  assert.equal(reopened.chapters[0].label, "Teacher's introduction");
  reopened.hotspots[0].detail += " <edited>";
  reopened.chapters[0].label += " & discussion";
  next.change("c", "l", reopened, "Video");
  await next.flush("c/l");
  const edited = state.params.interactiveVideo.assets;
  assert.equal(edited.interactions[0].label, hotspot.label);
  assert.equal(
    edited.interactions[0].action.params.text,
    "<p>Teacher's note © &amp;#39; &lt;edited&gt;</p>",
  );
  assert.equal(edited.bookmarks[0].label, "Teacher's introduction &amp; discussion");
  const fresh = await new LessonSaves(send, format, 60000).open("c", "l");
  assert.equal(fresh.value.hotspots[0].detail, reopened.hotspots[0].detail);
  assert.equal(fresh.value.chapters[0].label, reopened.chapters[0].label);
});
