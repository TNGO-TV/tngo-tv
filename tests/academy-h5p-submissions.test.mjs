import test from "node:test";
import assert from "node:assert/strict";
import { mountedH5pRuntime } from "./support/h5p-mounted-runtime.mjs";

test(
  "H5P completion retries repair progress without consuming attempts or changing the saved answer set",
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
    const draft = await created.json();
    const params = {
      questions: [
        {
          library: "H5P.TrueFalse 1.8",
          subContentId: "native_boolean",
          params: { question: "<p>Question</p>", correct: "true" },
        },
      ],
      passPercentage: 70,
    };
    const saved = await post(
      draft.id + "/save",
      { metadata: { title: "Quiz" }, params, library: "H5P.QuestionSet 1.20" },
      { "if-none-match": "*" },
    );
    assert.equal(saved.status, 200, await saved.clone().text());
    assert.equal(
      (await post(draft.id + "/review", {}, { "if-match": saved.headers.get("etag") }, "owner"))
        .status,
      409,
    );
    assert.equal(
      (await post(draft.id + "/submit", {}, { "if-match": saved.headers.get("etag") })).status,
      200,
    );
    const reviewed = await post(
      draft.id + "/review",
      {},
      { "if-match": saved.headers.get("etag") },
      "owner",
    );
    assert.equal(reviewed.status, 200, await reviewed.clone().text());
    const publication = await reviewed.json();
    await f.db.batch([
      f.db.prepare("UPDATE courses SET status='published' WHERE id='course'"),
      f.db.prepare("UPDATE lessons SET status='published' WHERE id='quiz'"),
      f.db.prepare(
        "INSERT INTO enrolments(id,course_id,account_user_id,source) VALUES('learner_enrolment','course','learner','free')",
      ),
      f.db.prepare(
        "CREATE TRIGGER acceptance_progress_failure BEFORE INSERT ON lesson_progress BEGIN SELECT RAISE(ABORT,'injected progress write failure'); END",
      ),
    ]);
    const body = {
      publicationId: publication.publicationId,
      submissionId: crypto.randomUUID(),
      answers: [{ id: "native_boolean", response: "true" }],
    };
    const result = (value = body) =>
      f.fetch(
        "/api/academy/learner/courses/course/lessons/quiz/h5p/results",
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(value),
        },
        "learner",
      );
    assert.equal((await result()).status, 500);
    assert.equal((await f.db.prepare("SELECT COUNT(*) n FROM quiz_attempts").first()).n, 1);
    await f.db.prepare("DROP TRIGGER acceptance_progress_failure").run();
    const retry = await result();
    assert.equal(retry.status, 200, await retry.clone().text());
    assert.equal((await retry.json()).passed, true);
    const progress = await f.db
      .prepare("SELECT percent,version FROM lesson_progress WHERE lesson_id='quiz'")
      .first();
    assert.equal(progress.percent, 100);
    for (const response of await Promise.all([
      result(),
      result(),
      result({ ...body, score: 0, passed: false }),
    ]))
      assert.equal(response.status, 200, await response.clone().text());
    assert.equal((await f.db.prepare("SELECT COUNT(*) n FROM quiz_attempts").first()).n, 1);
    assert.equal(
      (await f.db.prepare("SELECT version FROM lesson_progress WHERE lesson_id='quiz'").first())
        .version,
      progress.version,
    );
    assert.equal(
      (await result({ ...body, answers: [{ id: "native_boolean", response: "false" }] })).status,
      409,
    );
    assert.equal((await f.db.prepare("SELECT score FROM quiz_attempts").first()).score, 100);
    await f.db
      .prepare(
        "UPDATE enrolments SET status='revoked',completed_at=NULL WHERE id='learner_enrolment'",
      )
      .run();
    assert.equal((await result()).status, 404);
  },
);
