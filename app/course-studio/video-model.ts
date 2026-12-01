/** The interactive video builder's lesson and the H5P Interactive Video parameters the lesson
 * player reads. The video is always the lesson's own course video (the native address that
 * publication requires). In this version the builder adds questions at moments of the video;
 * every other interaction and the chapters are kept as saved. */
import { complete, quizFrom, questionSetParams, type Question } from "./quiz-model";

export const nativeVideo = (lessonId: string) =>
  `https://tngo.tv/api/academy/h5p-video/${lessonId}`;

export type VideoQuestion = { key: string; time: number; question: Question };
export type VideoLesson = {
  lessonId: string;
  /** Questions the builder edits, in time order. */
  questions: VideoQuestion[];
  /** Interactions made outside the builder (other kinds), kept as saved. */
  kept: Record<string, unknown>[];
};

const object = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === "object" && !Array.isArray(value);
const QUESTION_LIBRARIES = new Set(["H5P.MultiChoice", "H5P.TrueFalse"]);

/** A question shown at its moment: the video pauses on it, centred over the picture. */
function interaction({ time, question }: VideoQuestion) {
  const [action] = questionSetParams({}, { questions: [question], passMark: null }).questions;
  return {
    x: 25,
    y: 15,
    width: 50,
    height: 70,
    duration: { from: time, to: time },
    pause: true,
    displayType: "poster",
    buttonOnMobile: false,
    libraryTitle: question.type === "truefalse" ? "True/False Question" : "Multiple Choice",
    action,
  };
}

export function videoParams(saved: Record<string, unknown>, lesson: VideoLesson) {
  const iv = object(saved.interactiveVideo) ? saved.interactiveVideo : {};
  const video = object(iv.video) ? iv.video : {};
  const assets = object(iv.assets) ? iv.assets : {};
  return {
    ...saved,
    interactiveVideo: {
      ...iv,
      video: {
        ...video,
        files: [{ path: nativeVideo(lesson.lessonId), mime: "application/x-mpegURL" }],
      },
      assets: {
        ...assets,
        interactions: [
          ...lesson.kept,
          ...lesson.questions
            .filter((item) => complete(item.question))
            .sort((a, b) => a.time - b.time)
            .map(interaction),
        ],
      },
    },
  };
}

/** The builder's lesson from saved parameters: questions it can edit, and everything else kept. */
export function videoFrom(params: unknown, lessonId: string): VideoLesson {
  const iv = object(params) && object(params.interactiveVideo) ? params.interactiveVideo : {};
  const assets = object(iv.assets) ? iv.assets : {};
  const interactions = Array.isArray(assets.interactions) ? assets.interactions.filter(object) : [];
  const questions: VideoQuestion[] = [];
  const kept: Record<string, unknown>[] = [];
  for (const item of interactions) {
    const action = object(item.action) ? item.action : {};
    const library = typeof action.library === "string" ? action.library.split(" ")[0] : "";
    const from =
      object(item.duration) && typeof item.duration.from === "number" ? item.duration.from : null;
    const [question] = QUESTION_LIBRARIES.has(library)
      ? quizFrom({ questions: [action] }).questions
      : [];
    if (question?.type && from !== null)
      questions.push({ key: question.key, time: from, question });
    else kept.push(item);
  }
  questions.sort((a, b) => a.time - b.time);
  return { lessonId, questions, kept };
}
