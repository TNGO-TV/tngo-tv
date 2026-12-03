import test from "node:test";
import assert from "node:assert/strict";
import { loadD1Module } from "./support/academy-d1-fixture.mjs";
const { BrandStudioInputError: AcademyStudioInputError } = await loadD1Module(
  "lib/server/brand-studio.ts",
);
const { h5pQuestions, gradeH5p, withVideoSubmitScreen } = await loadD1Module(
  "lib/server/academy-h5p-assessment.ts",
  {
    AcademyStudioInputError,
  },
);
test("native H5P grading ignores browser scores, requires unique complete raw answers and rejects unsupported automatic assessments", () => {
  const parameters = {
    questions: [
      {
        library: "H5P.MultiChoice 1.16",
        subContentId: "choice",
        params: { answers: [{ correct: true }, { correct: false }, { correct: true }] },
      },
      { library: "H5P.TrueFalse 1.8", subContentId: "boolean", params: { correct: "false" } },
    ],
  };
  const definition = h5pQuestions(parameters);
  assert.deepEqual(
    gradeH5p(definition, {
      score: 100,
      passed: true,
      answers: [
        { id: "choice", response: "0" },
        { id: "boolean", response: "true" },
      ],
    }),
    { points: 0, total: 2, score: 0 },
  );
  assert.deepEqual(
    gradeH5p(definition, {
      score: 0,
      answers: [
        { id: "choice", response: "2[,]0" },
        { id: "boolean", response: "false" },
      ],
    }),
    { points: 2, total: 2, score: 100 },
  );
  assert.throws(
    () =>
      gradeH5p(definition, {
        answers: [
          { id: "choice", response: "0[,]0" },
          { id: "boolean", response: "false" },
        ],
      }),
    /Invalid choice/,
  );
  assert.throws(() => gradeH5p(definition, { answers: [] }), /each/);
  assert.throws(
    () => h5pQuestions({ library: "H5P.Essay 1.5", subContentId: "essay", params: {} }),
    /native grading rule/,
  );
});

test("interactive video delivery supplies the missing final submit screen and preserves authored screens", () => {
  const caption = {
    action: { library: "H5P.AdvancedText 1.1", params: { text: "<p>Caption</p>" } },
  };
  const displayOnly = { interactiveVideo: { assets: { interactions: [caption] } } };
  assert.deepEqual(h5pQuestions(displayOnly), []);
  assert.equal(withVideoSubmitScreen(displayOnly, 8), displayOnly);
  const question = {
    action: { library: "H5P.TrueFalse 1.8", subContentId: "q", params: { correct: "true" } },
  };
  const assets = { interactions: [caption, question] };
  const parameters = { interactiveVideo: { assets } };
  const delivered = withVideoSubmitScreen(parameters, 8);
  assert.deepEqual(delivered.interactiveVideo.assets, { ...assets, endscreens: [{ time: 8 }] });
  assert.equal(assets.endscreens, undefined);
  const authored = {
    interactiveVideo: { assets: { ...assets, endscreens: [{ time: 4, label: "Review" }] } },
  };
  assert.equal(withVideoSubmitScreen(authored, 8), authored);
});
