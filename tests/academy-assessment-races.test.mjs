import assert from "node:assert/strict";
import test from "node:test";
import { load } from "./helpers/studios-fixture.mjs";

test("assessment definition boundary rejects malformed question entries without throwing", async () => {
  const { isQuizDefinition, quizAnswerComplete } = await load(
    "lib/domain/academy-assessment.ts",
    {},
  );
  const definition = {
    version: 1,
    revision: "a".repeat(64),
    policy: { passMark: 75, maxAttempts: 2 },
    questions: [null],
  };
  assert.equal(isQuizDefinition(definition), false);
  definition.questions = [
    { id: 1, title: "Native question", kind: "multiple", points: 2, answers: [null] },
  ];
  assert.equal(isQuizDefinition(definition), false);
  assert.equal(
    quizAnswerComplete(
      { id: 1, kind: "ordering", answers: [{ id: 2 }, { id: 3 }] },
      { questionId: 1, answerIds: [2, 2] },
    ),
    false,
  );
});
