import test from "node:test";
import assert from "node:assert/strict";
import { mountedH5pRuntime } from "./support/h5p-mounted-runtime.mjs";

test(
  "mounted real editor selectors offer only natively reviewable interactions and keep compatible scoring defaults",
  { timeout: 240000 },
  async (t) => {
    const f = await mountedH5pRuntime(t),
      root = "/api/academy-studio/h5p/";
    function fields(value, rows = []) {
      if (Array.isArray(value)) value.forEach((item) => fields(item, rows));
      else if (value && typeof value === "object") {
        if (value.type) rows.push(value);
        Object.values(value).forEach((item) => fields(item, rows));
      }
      return rows;
    }
    for (const lessonId of ["slides", "quiz", "video"]) {
      const created = await f.fetch(root + "drafts", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ courseId: "course", lessonId }),
      });
      assert.equal(created.status, 200);
      const draft = await created.json();
      const machineName = {
        slides: "H5P.CoursePresentation",
        quiz: "H5P.QuestionSet",
        video: "H5P.InteractiveVideo",
      }[lessonId];
      const library = Object.values(f.release.libraries).find(
        (entry) => entry.metadata.machineName === machineName,
      ).metadata;
      const response = await f.fetch(
        root +
          draft.id +
          "/ajax?" +
          new URLSearchParams({
            action: "libraries",
            machineName,
            majorVersion: String(library.majorVersion),
            minorVersion: String(library.minorVersion),
          }),
      );
      assert.equal(response.status, 200);
      const semantics = fields((await response.json()).semantics);
      const offered = semantics
        .filter((field) => field.type === "library")
        .flatMap((field) => field.options);
      assert.ok(offered.includes("H5P.TrueFalse 1.8"));
      assert.ok(offered.includes("H5P.MultiChoice 1.16"));
      assert.ok(
        offered.every((option) =>
          /^H5P\.(?:TrueFalse|MultiChoice|AdvancedText|Text|Image|Shape|Table|Nil) /.test(option),
        ),
        JSON.stringify(offered),
      );
      if (lessonId === "quiz") {
        assert.equal(semantics.find((field) => field.name === "poolSize").widget, "none");
        assert.equal(semantics.find((field) => field.name === "poolSize").default, 0);
        assert.equal(semantics.find((field) => field.name === "passPercentage").min, 1);
        const choices = await f.fetch(
          root +
            draft.id +
            "/ajax?" +
            new URLSearchParams({
              action: "libraries",
              machineName: "H5P.MultiChoice",
              majorVersion: "1",
              minorVersion: "16",
            }),
        );
        const scoring = fields((await choices.json()).semantics);
        assert.equal(scoring.find((field) => field.name === "singlePoint").default, true);
        assert.equal(scoring.find((field) => field.name === "singlePoint").widget, "none");
        assert.equal(scoring.find((field) => field.name === "passPercentage").min, 100);
        for (const question of [
          { library: "H5P.DragQuestion 1.14", subContentId: "unsupported", params: {} },
          {
            library: "H5P.MultiChoice 1.16",
            subContentId: "partial_credit",
            params: {
              question: "<p>Question</p>",
              answers: [{ text: "Answer", correct: true }],
              behaviour: { singlePoint: false },
            },
          },
        ]) {
          const saved = await f.fetch(root + draft.id + "/save", {
            method: "POST",
            headers: { "content-type": "application/json", "if-none-match": "*" },
            body: JSON.stringify({
              metadata: { title: "Quiz" },
              library: "H5P.QuestionSet 1.20",
              params: { questions: [question] },
            }),
          });
          assert.equal(saved.status, 422, await saved.clone().text());
        }
        assert.equal(
          (await f.bucket.list({ prefix: `academy/h5p/org_tngo/course/quiz/${draft.id}/` })).objects
            .length,
          0,
        );
      }
    }
  },
);
