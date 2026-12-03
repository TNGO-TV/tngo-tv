import { AcademyStudioInputError } from "./academy-studio";
export type H5pQuestion = {
  id: string;
  kind: "choice" | "boolean" | "fill-in";
  correct: string[][];
  choices: number;
  caseSensitive: boolean;
};
function fail(message: string): never {
  throw new AcademyStudioInputError("ACADEMY_H5P_ASSESSMENT_UNSUPPORTED", message, 422);
}
const object = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === "object" && !Array.isArray(value);
/** Supply the native H5P submit screen for assessed videos published without one. */
export function withVideoSubmitScreen(parameters: unknown, duration: number): unknown {
  if (!object(parameters) || !object(parameters.interactiveVideo) || !(duration > 0))
    return parameters;
  const video = parameters.interactiveVideo;
  const assets = video.assets;
  if (
    !object(assets) ||
    !Array.isArray(assets.interactions) ||
    !assets.interactions.length ||
    (Array.isArray(assets.endscreens) && assets.endscreens.length) ||
    !h5pQuestions(assets.interactions).length
  )
    return parameters;
  return {
    ...parameters,
    interactiveVideo: { ...video, assets: { ...assets, endscreens: [{ time: duration }] } },
  };
}

/** Compile authority from the reviewed parameters. Browser scores, pass flags,
 * correct-response patterns and xAPI identities never enter this definition. */
export function h5pQuestions(parameters: unknown): H5pQuestion[] {
  const result: H5pQuestion[] = [];
  const containers = new Set(["H5P.CoursePresentation", "H5P.QuestionSet", "H5P.InteractiveVideo"]);
  const display = new Set([
    "H5P.AdvancedText",
    "H5P.Text",
    "H5P.Image",
    "H5P.Video",
    "H5P.Audio",
    "H5P.Link",
    "H5P.Shape",
    "H5P.Table",
    "H5P.Nil",
  ]);
  function visit(value: unknown, depth = 0) {
    if (depth > 64) fail("Lesson content is too deeply nested.");
    if (!value || typeof value !== "object") return;
    if (Array.isArray(value)) {
      value.forEach((item) => visit(item, depth + 1));
      return;
    }
    const entry = value as Record<string, unknown>;
    if (typeof entry.library === "string") {
      const name = entry.library.split(" ")[0];
      if (!containers.has(name) && !display.has(name)) {
        if (
          typeof entry.subContentId !== "string" ||
          !/^[A-Za-z0-9_-]{1,100}$/.test(entry.subContentId) ||
          !object(entry.params)
        )
          fail("Each assessed interaction needs a stable identity.");
        const p = entry.params,
          id = entry.subContentId;
        if (name === "H5P.MultiChoice") {
          if (
            !Array.isArray(p.answers) ||
            !p.answers.length ||
            p.answers.some((answer) => !object(answer))
          )
            fail("Complete the choice question.");
          const correct = p.answers.flatMap((answer, index) =>
            object(answer) && answer.correct === true ? [String(index)] : [],
          );
          if (!correct.length) fail("Select the correct answer.");
          const behaviour = object(p.behaviour) ? p.behaviour : {};
          if (
            behaviour.singlePoint === false ||
            (behaviour.passPercentage !== undefined && behaviour.passPercentage !== 100) ||
            (p.weight !== undefined && p.weight !== 1) ||
            p.answers.some(
              (answer) => object(answer) && answer.weight !== undefined && answer.weight !== 1,
            ) ||
            (behaviour.type === "single" && correct.length !== 1)
          )
            fail("This scoring configuration needs a native grading rule before publication.");
          result.push({
            id,
            kind: "choice",
            correct: [correct],
            choices: p.answers.length,
            caseSensitive: true,
          });
        } else if (name === "H5P.TrueFalse") {
          if (!["true", "false"].includes(String(p.correct))) fail("Select the correct answer.");
          result.push({
            id,
            kind: "boolean",
            correct: [[String(p.correct)]],
            choices: 2,
            caseSensitive: true,
          });
        } else if (name === "H5P.Blanks") {
          if (!Array.isArray(p.questions) || p.questions.some((q) => typeof q !== "string"))
            fail("Complete the fill-in question.");
          const correct = p.questions.flatMap((q) =>
            [...String(q).matchAll(/\*([^*]+)\*/g)].map((match) =>
              match[1].split(":")[0].split("/"),
            ),
          );
          if (!correct.length) fail("Add the missing words.");
          if (correct.length !== 1)
            fail("Multiple blanks need native partial-credit grading before publication.");
          result.push({
            id,
            kind: "fill-in",
            correct,
            choices: correct.length,
            caseSensitive: object(p.behaviour) && p.behaviour.caseSensitive === true,
          });
        } else
          fail(
            `The ${name.replace("H5P.", "")} assessment needs a native grading rule before publication.`,
          );
      }
    }
    Object.values(entry).forEach((item) => visit(item, depth + 1));
  }
  if (
    object(parameters) &&
    Array.isArray(parameters.questions) &&
    typeof parameters.poolSize === "number" &&
    parameters.poolSize > 0 &&
    parameters.poolSize < parameters.questions.length
  )
    fail("Question pools need a native attempt allocation before publication.");
  visit(parameters);
  if (result.length > 100 || new Set(result.map((q) => q.id)).size !== result.length)
    fail("Use unique identities for up to 100 assessed interactions.");
  return result;
}
export function gradeH5p(questions: H5pQuestion[], input: unknown) {
  if (!object(input) || !Array.isArray(input.answers) || input.answers.length !== questions.length)
    fail("Answer each assessed interaction.");
  const answers = input.answers;
  if (new Set(answers.map((answer) => (object(answer) ? answer.id : null))).size !== answers.length)
    fail("Submit each answer once.");
  let points = 0;
  for (const q of questions) {
    const answer = answers.find((answer) => object(answer) && answer.id === q.id);
    if (!object(answer) || typeof answer.response !== "string" || answer.response.length > 10000)
      fail("Answer each assessed interaction.");
    const response = answer.response;
    if (q.kind === "choice") {
      const chosen = response === "" ? [] : response.split("[,]");
      if (
        new Set(chosen).size !== chosen.length ||
        chosen.some((id) => !/^(0|[1-9][0-9]*)$/.test(id) || Number(id) >= q.choices)
      )
        fail("Invalid choice answer.");
      if (chosen.length === q.correct[0].length && chosen.every((id) => q.correct[0].includes(id)))
        points++;
    } else if (q.kind === "boolean") {
      if (!["true", "false"].includes(response)) fail("Invalid true or false answer.");
      if (response === q.correct[0][0]) points++;
    } else {
      const values = response
        .split("[,]")
        .map((item) => (item.includes("[.]") ? item.slice(item.indexOf("[.]") + 3) : item));
      const normalize = (value: string) =>
        q.caseSensitive ? value.trim() : value.trim().toLocaleLowerCase("en");
      if (
        values.length === q.correct.length &&
        values.every((value, i) =>
          q.correct[i].some((expected) => normalize(expected) === normalize(value)),
        )
      )
        points++;
    }
  }
  return {
    points,
    total: questions.length,
    score: questions.length ? Math.floor((points * 100) / questions.length) : 100,
  };
}
