/** What the learner page shows around the lesson: the lesson's kind, then what the player reported. */
export type LearnerState =
  "video" | "slides" | "quiz" | "quizPassed" | "quizFailed" | "resultSaveRetry" | "slidesComplete";

export type LearnerResult = {
  passed: boolean;
  score: number;
  passMark?: number;
  attemptsRemaining?: number;
  assessed: boolean;
};
export type SaveState = "idle" | "saving" | "saved" | "failed";

export function learnerState(
  lesson: { lessonType: string; h5p?: boolean; completed: boolean },
  player: { save: SaveState; result: LearnerResult | null; lastSlide: boolean },
): LearnerState {
  if (player.save === "failed") return "resultSaveRetry";
  if (player.result?.assessed) return player.result.passed ? "quizPassed" : "quizFailed";
  if (lesson.lessonType === "quiz") return "quiz";
  if (lesson.lessonType === "video") return "video";
  if (lesson.h5p && player.lastSlide && !lesson.completed) return "slidesComplete";
  return "slides";
}
