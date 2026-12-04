/** The quiz builder's questions and the H5P Question Set parameters the lesson player reads and
 * TNGO grades (academy-h5p-assessment.ts). Only the question types TNGO grades natively are built
 * here: single choice and multiple choice (H5P.MultiChoice, one point per question, all of it
 * right to pass) and true / false (H5P.TrueFalse). */

export const QUESTION_TYPES = ["single", "multiple", "truefalse"] as const;
export type QuestionType = (typeof QUESTION_TYPES)[number];
/** The frame's chip label for each type; the frame's other types stay switched off. */
export const TYPE_CHIPS: Record<QuestionType, string> = {
  single: "Single choice",
  multiple: "Multiple choice",
  truefalse: "True / false",
};
/** The frame draws four answer rows; true / false has its two. */
export const ANSWERS = 4;
export const QUESTIONS = 100;

export type Answer = { text: string; correct: boolean };
export type Question = { key: string; type: QuestionType; text: string; answers: Answer[] };
/** A question made outside the builder (another type): kept exactly as saved. */
export type KeptQuestion = { key: string; type: null; raw: Record<string, unknown> };
export type AnyQuestion = Question | KeptQuestion;
export type Quiz = { questions: AnyQuestion[]; passMark: number | null };

export const MULTI_CHOICE = "H5P.MultiChoice 1.16";
export const TRUE_FALSE = "H5P.TrueFalse 1.8";

const escape = (value: string) =>
  value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
const plain = (value: unknown) =>
  typeof value === "string"
    ? value
        .replace(/<br\s*\/?>/gi, "\n")
        .replace(/<[^>]*>/g, "")
        .replaceAll("&lt;", "<")
        .replaceAll("&gt;", ">")
        .replaceAll("&nbsp;", " ")
        .replaceAll("&quot;", '"')
        .replaceAll("&#39;", "'")
        .replaceAll("&amp;", "&")
        .trim()
    : "";
const object = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === "object" && !Array.isArray(value);
const id = () => crypto.randomUUID();

const trueFalse = (): Answer[] => [
  { text: "True", correct: true },
  { text: "False", correct: false },
];
export function blankQuestion(type: QuestionType = "single"): Question {
  return {
    key: id(),
    type,
    text: "",
    answers:
      type === "truefalse"
        ? trueFalse()
        : Array.from({ length: ANSWERS }, () => ({ text: "", correct: false })),
  };
}

/** The same question as another type: its text stays; choices keep their answers (a single
 * choice keeps only the first correct one); true / false has its own two answers. */
export function withType(question: Question, type: QuestionType): Question {
  if (type === question.type) return question;
  if (type === "truefalse") return { ...question, type, answers: trueFalse() };
  const answers =
    question.type === "truefalse"
      ? Array.from({ length: ANSWERS }, () => ({ text: "", correct: false }))
      : question.answers;
  const first = answers.findIndex((answer) => answer.correct);
  return {
    ...question,
    type,
    answers:
      type === "single"
        ? answers.map((answer, index) => ({ ...answer, correct: index === first }))
        : answers,
  };
}

/** Marks an answer correct (single choice and true / false: the only correct one; multiple
 * choice: toggles it). */
export function markCorrect(question: Question, index: number): Question {
  return {
    ...question,
    answers: question.answers.map((answer, at) =>
      question.type === "multiple"
        ? at === index
          ? { ...answer, correct: !answer.correct }
          : answer
        : { ...answer, correct: at === index },
    ),
  };
}

/** A question is saved once it has its text, two answers and its correct answer(s). */
export function complete(question: AnyQuestion) {
  if (question.type === null) return true;
  const filled = question.answers.filter((answer) => answer.text.trim());
  const correct = filled.filter((answer) => answer.correct).length;
  return Boolean(
    question.text.trim() &&
    filled.length >= 2 &&
    correct >= 1 &&
    (question.type === "multiple" || correct === 1),
  );
}

export function questionAction(question: Question) {
  const text = `<p>${escape(question.text.trim()).replaceAll("\n", "<br>")}</p>`;
  const title = question.text.trim().slice(0, 100);
  if (question.type === "truefalse")
    return {
      library: TRUE_FALSE,
      subContentId: question.key,
      params: { question: text, correct: question.answers[0].correct ? "true" : "false" },
      metadata: { contentType: "True/False Question", license: "U", title },
    };
  return {
    library: MULTI_CHOICE,
    subContentId: question.key,
    params: {
      question: text,
      answers: question.answers
        .filter((answer) => answer.text.trim())
        .map((answer) => ({
          text: `<div>${escape(answer.text.trim())}</div>`,
          correct: answer.correct,
          tipsAndFeedback: { tip: "", chosenFeedback: "", notChosenFeedback: "" },
        })),
      behaviour: {
        type: question.type === "single" ? "single" : "multi",
        singlePoint: true,
        passPercentage: 100,
      },
    },
    metadata: { contentType: "Multiple Choice", license: "U", title },
  };
}

/** The lesson's parameters with its complete questions and pass mark; every other saved
 * setting is kept. */
export function questionSetParams(saved: Record<string, unknown>, quiz: Quiz) {
  return {
    ...saved,
    questions: quiz.questions
      .filter(complete)
      .slice(0, QUESTIONS)
      .map((question) => (question.type === null ? question.raw : questionAction(question))),
    ...(quiz.passMark === null ? {} : { passPercentage: quiz.passMark }),
  };
}

/** The builder's questions from saved parameters; a question of another type is kept as
 * saved. The pass mark is the saved one, or null before the lesson has one. */
export function quizFrom(params: unknown): Quiz {
  const saved = object(params) && Array.isArray(params.questions) ? params.questions : [];
  const passMark =
    object(params) && typeof params.passPercentage === "number" ? params.passPercentage : null;
  const questions = saved.map((raw): AnyQuestion => {
    const entry = object(raw) ? raw : {};
    const library = typeof entry.library === "string" ? entry.library.split(" ")[0] : "";
    const p = object(entry.params) ? entry.params : {};
    const key =
      typeof entry.subContentId === "string" && /^[A-Za-z0-9_-]{1,100}$/.test(entry.subContentId)
        ? entry.subContentId
        : id();
    if (library === "H5P.TrueFalse") {
      const yes = String(p.correct) === "true";
      return {
        key,
        type: "truefalse",
        text: plain(p.question),
        answers: [
          { text: "True", correct: yes },
          { text: "False", correct: !yes },
        ],
      };
    }
    if (library === "H5P.MultiChoice" && Array.isArray(p.answers)) {
      const answers = p.answers.filter(object).map((answer) => ({
        text: plain(answer.text),
        correct: answer.correct === true,
      }));
      const behaviour = object(p.behaviour) ? p.behaviour : {};
      const type: QuestionType =
        behaviour.type === "multi" ||
        (behaviour.type !== "single" && answers.filter((answer) => answer.correct).length > 1)
          ? "multiple"
          : "single";
      // The frame draws four answer rows: a question with more is kept as saved.
      if (answers.length <= ANSWERS)
        return {
          key,
          type,
          text: plain(p.question),
          answers: [
            ...answers,
            ...Array.from({ length: ANSWERS - answers.length }, () => ({
              text: "",
              correct: false,
            })),
          ],
        };
    }
    return { key, type: null, raw: entry };
  });
  return { questions, passMark };
}

/** The edits the builders make to the selected question (quiz lessons and video questions). */
export function questionEdits(update: (next: (question: Question) => Question) => void) {
  return {
    type(type: QuestionType) {
      update((question) => withType(question, type));
    },
    text(text: string) {
      update((question) => ({ ...question, text }));
    },
    answer(index: number, text: string) {
      update((question) => ({
        ...question,
        answers: question.answers.map((answer, at) =>
          at === index ? { ...answer, text } : answer,
        ),
      }));
    },
    correct(index: number) {
      update((question) => markCorrect(question, index));
    },
  };
}
