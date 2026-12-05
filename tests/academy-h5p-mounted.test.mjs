import { videoModel } from "./support/figma-layout-fixture.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import sharp from "sharp";
import { mountedH5pRuntime } from "./support/h5p-mounted-runtime.mjs";

test(
  "real pinned libraries create, save, reload, upload and enforce stale versions and revoked native ownership through mounted routes",
  { timeout: 240000 },
  async (t) => {
    const f = await mountedH5pRuntime(t),
      root = "/api/academy-studio/h5p/";
    const post = (path, body, headers = {}, actor) =>
      f.fetch(
        root + path,
        {
          method: "POST",
          headers: { "content-type": "application/json", ...headers },
          body: JSON.stringify(body),
        },
        actor,
      );
    assert.equal(
      (
        await f.runtime.dispatchFetch("https://tngo.tv" + root + "drafts", {
          method: "POST",
          headers: { origin: "https://tngo.tv" },
          body: "{}",
        })
      ).status,
      401,
    );
    const definitions = {
      slides: { presentation: { slides: [{ elements: [], keywords: [] }] } },
      quiz: {
        questions: [
          {
            library: "H5P.TrueFalse 1.8",
            subContentId: "question_one",
            params: { question: "<p>Does the saved question reload?</p>", correct: "true" },
          },
        ],
        passPercentage: 70,
      },
      video: {
        interactiveVideo: { video: { files: [] }, assets: { interactions: [], bookmarks: [] } },
      },
    };
    const saved = {};
    for (const kind of Object.keys(definitions)) {
      const created = await post("drafts", { courseId: "course", lessonId: kind });
      assert.equal(created.status, 200, await created.clone().text());
      const draft = await created.json();
      const document = await f.fetch(root + draft.id + "/editor");
      assert.equal(document.status, 404);
      const main = Object.values(f.release.libraries).find(
        (entry) =>
          entry.metadata.machineName ===
          {
            slides: "H5P.CoursePresentation",
            quiz: "H5P.QuestionSet",
            video: "H5P.InteractiveVideo",
          }[kind],
      ).metadata;
      const payload = {
        params: definitions[kind],
        metadata: { title: kind + " acceptance" },
        library: `${main.machineName} ${main.majorVersion}.${main.minorVersion}`,
      };
      const response = await post(draft.id + "/save", payload, { "if-none-match": "*" });
      assert.equal(response.status, 200, await response.clone().text());
      const etag = response.headers.get("etag");
      assert.ok(etag);
      const read = await f.fetch(root + draft.id + "/params/" + kind);
      assert.equal(read.status, 200);
      const data = await read.json();
      assert.equal(data.params.metadata.title, payload.metadata.title);
      assert.equal(read.headers.get("etag"), etag);
      assert.ok(
        Object.keys(data.params.params).length > 0,
        "Actual library parameters survive real upstream sanitization",
      );
      assert.equal((await post(draft.id + "/save", payload, { "if-none-match": "*" })).status, 409);
      saved[kind] = { draft, payload, etag };
    }
    const { draft, payload, etag } = saved.slides;
    const image = await sharp({
      create: { width: 64, height: 36, channels: 3, background: "#fff" },
    })
      .png()
      .toBuffer();
    const form = new FormData();
    form.set("file", new File([image], "image.png", { type: "image/png" }));
    form.set("field", JSON.stringify({ type: "image" }));
    form.set("contentId", "slides");
    const upload = await f.fetch(root + draft.id + "/image", {
      method: "POST",
      body: form,
    });
    assert.equal(upload.status, 200, await upload.clone().text());
    const uploaded = await upload.json();
    assert.equal(uploaded.width, 64);
    assert.equal(uploaded.height, 36);
    payload.params.presentation.slides[0].elements.push({
      x: 0,
      y: 0,
      width: 25,
      height: 25,
      action: {
        library: "H5P.Image 1.1",
        subContentId: "image_one",
        params: { file: uploaded, alt: "Acceptance image" },
      },
    });
    const withImage = await post(draft.id + "/save", payload, { "if-match": etag });
    assert.equal(withImage.status, 200, await withImage.clone().text());
    assert.equal((await post(draft.id + "/save", payload, { "if-match": etag })).status, 409);
    const latest = await f.fetch(root + draft.id + "/params/slides");
    assert.ok((await latest.text()).includes(uploaded.path.replace("#tmp", "")));
    await f.db
      .prepare("UPDATE courses SET instructor_user_id='replacement' WHERE id='course'")
      .run();
    assert.equal(
      (await post(draft.id + "/save", payload, { "if-match": withImage.headers.get("etag") }))
        .status,
      403,
    );
    assert.equal((await f.fetch(root + draft.id + "/params/slides")).status, 403);
    assert.equal((await f.db.prepare("SELECT COUNT(*) n FROM lesson_progress").first()).n, 0);
    assert.equal((await f.db.prepare("SELECT COUNT(*) n FROM quiz_attempts").first()).n, 0);
  },
);

test(
  "owner-reviewed immutable snapshots are the only learner H5P authority and browser scores cannot grant D1 completion",
  { timeout: 240000 },
  async (t) => {
    const f = await mountedH5pRuntime(t),
      root = "/api/academy-studio/h5p/";
    const post = (path, body, headers = {}, actor = "instructor") =>
      f.fetch(
        root + path,
        {
          method: "POST",
          headers: { "content-type": "application/json", ...headers },
          body: JSON.stringify(body),
        },
        actor,
      );
    const created = await post("drafts", { courseId: "course", lessonId: "quiz" });
    assert.equal(created.status, 200, await created.clone().text());
    const draft = await created.json();
    const params = {
      questions: [
        {
          library: "H5P.TrueFalse 1.8",
          subContentId: "native_boolean",
          params: { question: "<p>Is the authority stored on TNGO?</p>", correct: "true" },
        },
        {
          library: "H5P.TrueFalse 1.8",
          subContentId: "native_second",
          params: { question: "<p>May browser scores grant completion?</p>", correct: "false" },
        },
      ],
      passPercentage: 70,
    };
    const saved = await post(
      draft.id + "/save",
      { metadata: { title: "Native assessment" }, params, library: "H5P.QuestionSet 1.20" },
      { "if-none-match": "*" },
    );
    assert.equal(saved.status, 200, await saved.clone().text());
    assert.equal(
      (await post(draft.id + "/review", {}, { "if-match": saved.headers.get("etag") })).status,
      403,
    );
    assert.equal(
      (await post(draft.id + "/submit", {}, { "if-match": saved.headers.get("etag") })).status,
      200,
    );
    const preview = await f.fetch(
      root + draft.id + "/review-preview/" + saved.headers.get("etag").slice(1, -1) + "/player",
      {},
      "owner",
    );
    assert.equal(preview.status, 200, await preview.clone().text());
    assert.match(await preview.text(), /data-readonly="true"/);
    const review = await post(
      draft.id + "/review",
      {},
      { "if-match": saved.headers.get("etag") },
      "owner",
    );
    assert.equal(review.status, 200, await review.clone().text());
    const publication = await review.json();
    await assert.rejects(
      f.db
        .prepare("UPDATE academy_h5p_publications SET reviewed_by='other' WHERE id=?")
        .bind(publication.publicationId)
        .run(),
      /immutable/,
    );
    await f.db.batch([
      f.db.prepare("UPDATE courses SET status='published',price_minor=1000 WHERE id='course'"),
      f.db.prepare("UPDATE lessons SET status='published' WHERE id='quiz'"),
      f.db.prepare(
        "INSERT INTO enrolments(id,course_id,account_user_id,source) VALUES('learner_enrolment','course','learner','free')",
      ),
    ]);
    const base = "/api/academy/learner/courses/course/lessons/quiz/h5p/";
    assert.equal((await f.fetch(base + "player", {}, "unassigned")).status, 404);
    const content = await f.fetch(base + "content/content.json", {}, "learner");
    assert.equal(content.status, 200, await content.clone().text());
    assert.equal((await content.json()).questions[0].params.correct, "true");
    const result = (answers) =>
      f.fetch(
        base + "results",
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            publicationId: publication.publicationId,
            score: 100,
            passed: true,
            answers,
          }),
        },
        "learner",
      );
    const wrong = await result([
      { id: "native_boolean", response: "false" },
      { id: "native_second", response: "true" },
    ]);
    assert.equal(wrong.status, 200, await wrong.clone().text());
    assert.equal((await wrong.json()).score, 0);
    assert.equal(
      (await f.db.prepare("SELECT COUNT(*) n FROM lesson_progress WHERE lesson_id='quiz'").first())
        .n,
      0,
    );
    await f.db.prepare("UPDATE quizzes SET pass_mark=1 WHERE lesson_id='quiz'").run();
    const half = await result([
      { id: "native_boolean", response: "true" },
      { id: "native_second", response: "true" },
    ]);
    assert.equal(half.status, 200, await half.clone().text());
    const halfResult = await half.json();
    assert.equal(halfResult.score, 50);
    assert.equal(
      halfResult.passed,
      false,
      "Reviewed policy remains authoritative after the live quiz policy changes",
    );
    const correct = await result([
      { id: "native_boolean", response: "true" },
      { id: "native_second", response: "false" },
    ]);
    assert.equal(correct.status, 200, await correct.clone().text());
    assert.equal((await correct.json()).passed, true);
    assert.equal(
      (await f.db.prepare("SELECT percent FROM lesson_progress WHERE lesson_id='quiz'").first())
        .percent,
      100,
    );
    const attempt = await f.db
      .prepare(
        "SELECT h5p_publication_id,score FROM quiz_attempts ORDER BY attempt_number DESC LIMIT 1",
      )
      .first();
    assert.equal(attempt.h5p_publication_id, publication.publicationId);
    assert.equal(attempt.score, 100);
    await f.db
      .prepare(
        "UPDATE enrolments SET status='revoked',completed_at=NULL WHERE id='learner_enrolment'",
      )
      .run();
    assert.equal((await f.fetch(base + "content/content.json", {}, "learner")).status, 404);
  },
);

test(
  "slide builder slides survive the real Course Presentation save and reload in their layouts",
  { timeout: 240000 },
  async (t) => {
    const { slideModel } = await import("./support/figma-layout-fixture.mjs");
    const { blankSlide, presentationParams, slidesFrom } = await slideModel();
    const f = await mountedH5pRuntime(t),
      root = "/api/academy-studio/h5p/";
    const post = (path, body, headers = {}) =>
      f.fetch(root + path, {
        method: "POST",
        headers: { "content-type": "application/json", ...headers },
        body: JSON.stringify(body),
      });
    const draft = await (await post("drafts", { courseId: "course", lessonId: "slides" })).json();
    assert.equal(draft.saved, false);
    const image = await sharp({
      create: { width: 40, height: 30, channels: 3, background: "#fff" },
    })
      .png()
      .toBuffer();
    const form = new FormData();
    form.set("file", new File([image], "image.png", { type: "image/png" }));
    form.set("field", JSON.stringify({ type: "image" }));
    form.set("contentId", "slides");
    const upload = await f.fetch(root + draft.id + "/image", {
      method: "POST",
      body: form,
    });
    assert.equal(upload.status, 200, await upload.clone().text());
    const file = await upload.json();
    const slides = [
      { ...blankSlide("title"), text: { "Slide title": "Zeroing & you", Subtitle: "" } },
      { ...blankSlide("steps"), text: { "One step per line": "Load\nAim" } },
      {
        ...blankSlide("imageText"),
        text: { "Slide title": "Sights", "Body text": "Front\nRear" },
        image: { file, alt: "Iron sights" },
      },
      blankSlide("diagram"),
      { ...blankSlide("compare"), text: { "Left column": "Bolt" } },
    ];
    const saved = await post(
      draft.id + "/save",
      { params: presentationParams({}, slides), metadata: { title: "Slides" } },
      { "if-none-match": "*" },
    );
    assert.equal(saved.status, 200, await saved.clone().text());
    const submit = await post(draft.id + "/submit", {}, { "if-match": saved.headers.get("etag") });
    assert.equal(submit.status, 200, await submit.clone().text());
    const reopened = await (
      await post("drafts", { courseId: "course", lessonId: "slides" })
    ).json();
    assert.deepEqual([reopened.id, reopened.saved], [draft.id, true]);
    const read = await f.fetch(root + draft.id + "/params/slides");
    assert.equal(read.status, 200);
    const back = slidesFrom((await read.json()).params.params);
    assert.deepEqual(
      back.map((slide) => slide.layout),
      ["title", "steps", "imageText", "diagram", "compare"],
    );
    assert.equal(back[0].text["Slide title"], "Zeroing & you");
    assert.equal(back[1].text["One step per line"], "Load\nAim");
    assert.equal(back[2].text["Body text"], "Front\nRear");
    assert.equal(back[2].image.alt, "Iron sights");
    assert.equal(back[4].text["Left column"], "Bolt");
    // The image is served from the lesson once saved.
    const served = await f.fetch(
      `${root}${draft.id}/content/slides/${back[2].image.file.path.replace(/#tmp$/, "")}`,
    );
    assert.equal(served.status, 200);
    // Saving again on the returned version keeps the image.
    const again = await post(
      draft.id + "/save",
      { params: presentationParams({}, back), metadata: { title: "Slides" } },
      { "if-match": saved.headers.get("etag") },
    );
    assert.equal(again.status, 200, await again.clone().text());
  },
);

test(
  "quiz builder questions survive the real Question Set save, pass the owner's review and reload the same",
  { timeout: 240000 },
  async (t) => {
    const { quizModel } = await import("./support/figma-layout-fixture.mjs");
    const { blankQuestion, markCorrect, withType, questionSetParams, quizFrom } = await quizModel();
    const f = await mountedH5pRuntime(t),
      root = "/api/academy-studio/h5p/";
    const post = (path, body, headers = {}, actor = "instructor") =>
      f.fetch(
        root + path,
        {
          method: "POST",
          headers: { "content-type": "application/json", ...headers },
          body: JSON.stringify(body),
        },
        actor,
      );
    const draft = await (await post("drafts", { courseId: "course", lessonId: "quiz" })).json();
    assert.equal(draft.saved, false);
    // A pass mark alone (no complete question yet) saves.
    const first = await post(
      draft.id + "/save",
      {
        params: questionSetParams({}, { questions: [], passMark: 80 }),
        metadata: { title: "Quiz" },
      },
      { "if-none-match": "*" },
    );
    assert.equal(first.status, 200, await first.clone().text());
    const single = markCorrect(
      {
        ...blankQuestion("single"),
        text: "Which way does the wind push?",
        answers: [
          { text: "Left & down", correct: false },
          { text: "Right", correct: false },
          { text: "", correct: false },
          { text: "", correct: false },
        ],
      },
      0,
    );
    // Multiple choice keeps the first answer correct and adds the second.
    const multiple = markCorrect(
      { ...withType(single, "multiple"), key: "multi_1", text: "Pick two" },
      1,
    );
    const truth = markCorrect(
      { ...withType(blankQuestion(), "truefalse"), text: "Wind moves bullets" },
      0,
    );
    const unfinished = { ...blankQuestion("single"), text: "Not finished" };
    const quiz = { questions: [single, multiple, truth, unfinished], passMark: 75 };
    const saved = await post(
      draft.id + "/save",
      { params: questionSetParams({}, quiz), metadata: { title: "Quiz" } },
      { "if-match": first.headers.get("etag") },
    );
    assert.equal(saved.status, 200, await saved.clone().text());
    const etag = saved.headers.get("etag");
    assert.equal((await post(draft.id + "/submit", {}, { "if-match": etag })).status, 200);
    // The owner's review grades it natively: every question is a rule TNGO grades.
    const review = await post(draft.id + "/review", {}, { "if-match": etag }, "owner");
    assert.equal(review.status, 200, await review.clone().text());
    const read = await f.fetch(root + draft.id + "/params/quiz");
    assert.equal(read.status, 200);
    const back = quizFrom((await read.json()).params.params);
    assert.equal(back.passMark, 75);
    assert.deepEqual(
      back.questions.map((question) => [question.key, question.type, question.text]),
      [
        [single.key, "single", "Which way does the wind push?"],
        ["multi_1", "multiple", "Pick two"],
        [truth.key, "truefalse", "Wind moves bullets"],
      ],
    );
    assert.deepEqual(back.questions[0].answers.slice(0, 2), single.answers.slice(0, 2));
    assert.deepEqual(
      back.questions[1].answers.map((answer) => answer.correct),
      [true, true, false, false],
    );
  },
);

test(
  "video builder questions survive the real Interactive Video save, pass the owner's review and reload the same",
  { timeout: 240000 },
  async (t) => {
    const { load } = await import("./support/figma-layout-fixture.mjs");
    const quiz = await load("app/course-studio/quiz-model.ts");
    const { videoParams, videoFrom, nativeVideo } = await videoModel(quiz);
    const f = await mountedH5pRuntime(t),
      root = "/api/academy-studio/h5p/";
    await f.db
      .prepare(
        "UPDATE lessons SET mux_asset_id='asset_v',mux_playback_id='playback_v',status='ready' WHERE id='video'",
      )
      .run();
    const post = (path, body, headers = {}, actor = "instructor") =>
      f.fetch(
        root + path,
        {
          method: "POST",
          headers: { "content-type": "application/json", ...headers },
          body: JSON.stringify(body),
        },
        actor,
      );
    const draft = await (await post("drafts", { courseId: "course", lessonId: "video" })).json();
    const question = quiz.markCorrect(
      {
        ...quiz.blankQuestion("single"),
        text: "Where is the wind coming from?",
        answers: [
          { text: "Left", correct: false },
          { text: "Right", correct: false },
          { text: "", correct: false },
          { text: "", correct: false },
        ],
      },
      1,
    );
    const truth = quiz.markCorrect(
      { ...quiz.withType(quiz.blankQuestion(), "truefalse"), text: "The mirage shows the wind" },
      0,
    );
    const kept = {
      x: 1,
      y: 1,
      width: 10,
      height: 10,
      duration: { from: 3, to: 6 },
      libraryTitle: "Text",
      action: {
        library: "H5P.Text 1.1",
        subContentId: "kept_text",
        params: { text: "<p>Kept</p>" },
      },
    };
    const original = {
      duration: { from: 12, to: 20 },
      x: 4,
      y: 8,
      width: 42,
      height: 17,
      pause: false,
      displayType: "button",
      buttonOnMobile: true,
      label: "Open question",
      libraryTitle: "True/False Question",
      action: {
        ...quiz.questionAction(truth),
        metadata: { title: "Existing title", license: "CC BY", contentType: "True/False Question" },
        params: {
          question: "<p><strong>The mirage shows the wind</strong></p>",
          correct: "true",
          behaviour: { enableRetry: false, feedbackOnCorrect: "Existing feedback" },
        },
      },
    };
    const existingHotspot = {
      ...kept,
      label: "Teacher&#x27;s hotspot",
      displayType: "button",
      pause: false,
      action: {
        ...kept.action,
        subContentId: "saved_hotspot",
        params: { text: "<p>Teacher&#39;s note</p>" },
      },
    };
    const bookmark = { time: 2, label: "Teacher&#39;s introduction" };
    const initial = {
      interactiveVideo: {
        video: { files: [{ path: nativeVideo("video"), mime: "application/x-mpegURL" }] },
        assets: { bookmarks: [bookmark], interactions: [kept, original, existingHotspot] },
      },
    };
    const seed = await post(
      draft.id + "/save",
      { params: initial, metadata: { title: "Video" } },
      { "if-none-match": "*" },
    );
    assert.equal(seed.status, 200, await seed.clone().text());
    const reopen = async () => {
      const open = await post("drafts", { courseId: "course", lessonId: "video" });
      assert.equal((await open.json()).id, draft.id);
      const response = await f.fetch(root + draft.id + "/params/video");
      assert.equal(response.status, 200);
      return { params: (await response.json()).params.params, etag: response.headers.get("etag") };
    };
    const existing = await reopen();
    const loadedAssets = existing.params.interactiveVideo.assets;
    assert.deepEqual(loadedAssets.bookmarks, [bookmark]);
    assert.equal(
      loadedAssets.interactions[2].action.params.text,
      existingHotspot.action.params.text,
    );
    const before = loadedAssets.interactions[1];
    assert.deepEqual(before.duration, original.duration);
    for (const field of [
      "x",
      "y",
      "width",
      "height",
      "pause",
      "displayType",
      "buttonOnMobile",
      "label",
    ])
      assert.equal(before[field], original[field]);
    const lesson = videoFrom(existing.params, "video");
    lesson.hotspots.push({
      key: "b59a6f0b-96b6-44e1-8cf6-5cd3fbb181bb",
      time: 10,
      end: 15,
      x: 10,
      y: 20,
      width: 15,
      height: 20,
      label: "Equipment",
      detail: "Check & record",
      pause: true,
    });
    lesson.chapters.push({ key: "chapter", time: 20, label: "Next section" });
    lesson.questions.push({ key: question.key, time: 45, question });
    const params = videoParams(existing.params, lesson);
    assert.equal(params.interactiveVideo.video.files[0].path, nativeVideo("video"));
    const saved = await post(
      draft.id + "/save",
      { params, metadata: { title: "Video" } },
      { "if-match": existing.etag },
    );
    assert.equal(saved.status, 200, await saved.clone().text());
    const reopened = await reopen();
    const interactions = reopened.params.interactiveVideo.assets.interactions;
    assert.deepEqual(
      interactions.slice(0, loadedAssets.interactions.length),
      loadedAssets.interactions,
    );
    assert.deepEqual(
      interactions.find((item) => item.action.subContentId === truth.key),
      before,
    );
    assert.deepEqual(
      interactions.find((h) => h.action.subContentId === "saved_hotspot"),
      loadedAssets.interactions[2],
    );
    assert.deepEqual(reopened.params.interactiveVideo.assets.bookmarks[0], bookmark);
    const added = interactions.find((item) => item.action.subContentId === question.key);
    assert.deepEqual(added.duration, { from: 45, to: 45 });
    assert.equal(added.displayType, "poster");
    assert.equal(added.pause, true);
    const etag = saved.headers.get("etag");
    assert.equal((await post(draft.id + "/submit", {}, { "if-match": etag })).status, 200);
    const review = await post(draft.id + "/review", {}, { "if-match": etag }, "owner");
    assert.equal(review.status, 200, await review.clone().text());
    const changed = await post(
      draft.id + "/save",
      { params, metadata: { title: "Later edit" } },
      { "if-match": etag },
    );
    assert.equal(changed.status, 200);
    const nextVersion = { "if-match": changed.headers.get("etag") };
    assert.equal(
      (await post(draft.id + "/review", { outcome: "removed_illegal" }, nextVersion, "owner"))
        .status,
      409,
    );
    assert.equal((await post(draft.id + "/submit", {}, nextVersion)).status, 200);
    const read = await f.fetch(root + draft.id + "/params/video");
    assert.equal(read.status, 200);
    const back = videoFrom((await read.json()).params.params, "video");
    assert.deepEqual(
      back.questions.map((item) => [item.key, item.time, item.question.type, item.question.text]),
      [
        [truth.key, 12, "truefalse", "The mirage shows the wind"],
        [question.key, 45, "single", "Where is the wind coming from?"],
      ],
    );
    assert.equal(back.chapters[1].time, 20);
    assert.equal(back.chapters[1].label, "Next section");
    assert.equal(back.hotspots[1].detail, "Check & record");
    assert.equal(back.hotspots[1].x, 10);
    assert.equal(back.kept.length, 1);
    assert.equal(back.kept[0].action.subContentId, "kept_text");
    assert.equal(
      (await post(draft.id + "/review", { outcome: "removed_illegal" }, nextVersion, "instructor"))
        .status,
      403,
    );
    assert.equal(
      (await post(draft.id + "/review", { outcome: "removed_illegal" }, nextVersion, "owner"))
        .status,
      200,
    );
    const receipt = await f.db
      .prepare(
        "SELECT outcome FROM course_lesson_content_checks WHERE draft_id=? AND submitted_etag=?",
      )
      .bind(draft.id, changed.headers.get("etag").slice(1, -1))
      .first();
    assert.equal(receipt.outcome, "removed_illegal");
    const courseLesson = await f.db
      .prepare("SELECT h5p_publication_id FROM lessons WHERE id='video'")
      .first();
    assert.equal(courseLesson.h5p_publication_id, (await review.json()).publicationId);
    assert.ok((await f.fetch(root + draft.id + "/params/video")).status >= 400);
    const nextDraft = await post("drafts", { courseId: "course", lessonId: "video" });
    assert.equal(nextDraft.status, 200);
    assert.equal((await nextDraft.json()).saved, false);
  },
);
