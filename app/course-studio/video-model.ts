/** The interactive video builder's lesson and the H5P Interactive Video parameters the lesson
 * player reads. The video is always the lesson's own course video (the native address that
 * publication requires). The builder edits questions, hotspots and chapters and preserves
 * the remaining interactions. */
import { decodeHTMLStrict } from "entities";
import { complete, quizFrom, questionAction, type Question } from "./quiz-model";

export const nativeVideo = (lessonId: string) =>
  `https://tngo.tv/api/academy/h5p-video/${lessonId}`;

export type VideoQuestion = {
  key: string;
  time: number;
  question: Question;
  saved?: { interaction: Record<string, unknown>; question: Question };
};
export type Hotspot = {
  key: string;
  label: string;
  detail: string;
  time: number;
  end: number;
  pause: boolean;
  x: number;
  y: number;
  width: number;
  height: number;
  source?: Record<string, unknown>;
};
export type Chapter = { key: string; time: number; label: string; serializedLabel?: string };
export type VideoLesson = {
  lessonId: string;
  /** Questions the builder edits, in time order. */
  questions: VideoQuestion[];
  /** Interactions made outside the builder (other kinds), kept as saved. */
  kept: Record<string, unknown>[];
  hotspots: Hotspot[];
  chapters: Chapter[];
  otherBookmarks: unknown[];
};

const object = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === "object" && !Array.isArray(value);
const QUESTION_LIBRARIES = new Set(["H5P.MultiChoice", "H5P.TrueFalse"]);

// Legacy actions can lack a usable subContentId. Keep their builder identity across saves
// without adding an ID to the teacher's stored interaction.
const legacyKeys = new WeakMap<Record<string, unknown>, string>();
function rememberKey(record: Record<string, unknown>, key: string) {
  if (!object(record.action) || record.action.subContentId !== key) legacyKeys.set(record, key);
}

/** Keep saved H5P fields outside the builder’s edits. Only new questions get presentation defaults. */
function interaction({ time, question, saved }: VideoQuestion) {
  if (saved && question === saved.question) return saved.interaction;
  const action = questionAction(question);
  if (saved) {
    const source = saved.interaction;
    const prior = saved.question;
    const original = object(source.action) ? source.action : {};
    const params = object(original.params) ? { ...original.params } : {};
    if ((prior.type === "truefalse") !== (question.type === "truefalse")) {
      // The answer schema belongs to the new library. The interaction and its identity stay.
      return {
        ...source,
        libraryTitle: action.metadata.contentType,
        action: {
          ...original,
          library: action.library,
          params: action.params,
          metadata: {
            ...(object(original.metadata) ? original.metadata : {}),
            contentType: action.metadata.contentType,
          },
        },
      };
    }
    if (question.text !== prior.text) params.question = action.params.question;
    if (question.type === "truefalse") {
      if (question.answers[0].correct !== prior.answers[0].correct)
        params.correct = action.params.correct;
    } else {
      if (question.type !== prior.type)
        params.behaviour = {
          ...(object(params.behaviour) ? params.behaviour : {}),
          type: question.type === "single" ? "single" : "multi",
        };
      const answers = Array.isArray(params.answers) ? params.answers.filter(object) : [];
      const encoded = action.params.answers ?? [];
      let filled = 0;
      params.answers = question.answers.flatMap((answer, index) => {
        if (!answer.text.trim())
          return answers[index] && answer.text === prior.answers[index]?.text
            ? [answers[index]]
            : [];
        const replacement = encoded[filled++];
        const old = answers[index];
        if (!old) return [replacement];
        return [
          {
            ...old,
            ...(prior.answers[index]?.text !== answer.text ? { text: replacement.text } : {}),
            ...(prior.answers[index]?.correct !== answer.correct
              ? { correct: answer.correct }
              : {}),
          },
        ];
      });
    }
    return { ...source, action: { ...original, params } };
  }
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

const encode = (text: string) =>
  text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
// The editor works in plain text. Keep the author's original entity spelling for unchanged fields.
function serializedText(value: string, original: unknown) {
  return typeof original === "string" && decodeHTMLStrict(original) === value
    ? original
    : encode(value);
}
function hotspotInteraction(h: Hotspot) {
  const action = object(h.source?.action) ? h.source.action : {};
  const params = object(action.params) ? action.params : {};
  const originalDetail = typeof params.text === "string" ? params.text.slice(3, -4) : undefined;
  return {
    ...h.source,
    x: h.x,
    y: h.y,
    width: h.width,
    height: h.height,
    duration: { ...(object(h.source?.duration) ? h.source.duration : {}), from: h.time, to: h.end },
    pause: h.pause,
    displayType: "button",
    ...(h.source ? {} : { buttonOnMobile: true, libraryTitle: "Text" }),
    label: serializedText(h.label, h.source?.label),
    action: {
      ...action,
      library: action.library ?? "H5P.Text 1.1",
      subContentId: h.key,
      params: {
        ...params,
        text: "<p>" + serializedText(h.detail, originalDetail) + "</p>",
      },
    },
  };
}
// Existing items keep their source object as their identity, including legacy items without IDs.
// A new item's builder key follows it across autosaves until the next reopen.
const sourceSlots = new WeakMap<Record<string, unknown>, object | string>();

export function videoParams(saved: Record<string, unknown>, lesson: VideoLesson) {
  const iv = object(saved.interactiveVideo) ? saved.interactiveVideo : {};
  const video = object(iv.video) ? iv.video : {};
  const assets = object(iv.assets) ? iv.assets : {};
  // LessonSaves advances these parameters only when the save succeeds. A question can
  // have been saved several times since opening, or first created during this session.
  const persisted = new Map<string, Record<string, unknown>>();
  if (Array.isArray(assets.interactions)) {
    for (const entry of assets.interactions) {
      if (!object(entry) || !object(entry.action)) continue;
      const key = legacyKeys.get(entry) ?? entry.action.subContentId;
      if (typeof key === "string") persisted.set(key, entry);
    }
  }
  const slots = new Map<object | string, Record<string, unknown> | undefined>();
  for (const entry of Array.isArray(assets.interactions) ? assets.interactions : []) {
    if (object(entry)) slots.set(sourceSlots.get(entry) ?? entry, undefined);
  }
  function place(
    record: Record<string, unknown>,
    source: Record<string, unknown> | undefined,
    key: string,
  ) {
    const slot = source ? (sourceSlots.get(source) ?? source) : key;
    slots.set(slot, record);
    sourceSlots.set(record, slot);
  }
  for (const entry of lesson.kept) slots.set(sourceSlots.get(entry) ?? entry, entry);
  for (const hotspot of lesson.hotspots ?? [])
    place(hotspotInteraction(hotspot), hotspot.source, hotspot.key);
  for (const item of [...lesson.questions].sort((a, b) => a.time - b.time)) {
    const record = complete(item.question) ? interaction(item) : persisted.get(item.key);
    if (!record) continue;
    rememberKey(record, item.key);
    place(record, item.saved?.interaction, item.key);
  }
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
        ...(lesson.chapters
          ? {
              bookmarks: [
                ...lesson.otherBookmarks,
                ...lesson.chapters.map(({ time, label, serializedLabel }) => ({
                  time,
                  label: serializedText(label, serializedLabel),
                })),
              ],
            }
          : {}),
        interactions: [...slots.values()].filter((entry) => entry !== undefined),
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
  const hotspots: Hotspot[] = [];
  const chapters: Chapter[] = [];
  const otherBookmarks: unknown[] = [];
  for (const mark of Array.isArray(assets.bookmarks) ? assets.bookmarks : []) {
    if (
      object(mark) &&
      typeof mark.time === "number" &&
      typeof mark.label === "string" &&
      Object.keys(mark).every((k) => k === "time" || k === "label")
    )
      chapters.push({
        key: crypto.randomUUID(),
        time: mark.time,
        serializedLabel: mark.label,
        label: decodeHTMLStrict(mark.label),
      });
    else otherBookmarks.push(mark);
  }
  for (const item of interactions) {
    const action = object(item.action) ? item.action : {};
    const library = typeof action.library === "string" ? action.library.split(" ")[0] : "";
    const from =
      object(item.duration) && typeof item.duration.from === "number" ? item.duration.from : null;
    const [question] = QUESTION_LIBRARIES.has(library)
      ? quizFrom({ questions: [action] }).questions
      : [];
    if (question?.type && from !== null) {
      rememberKey(item, question.key);
      questions.push({
        key: question.key,
        time: from,
        question,
        saved: { interaction: item, question },
      });
    } else if (
      library === "H5P.Text" &&
      item.displayType === "button" &&
      typeof action.subContentId === "string" &&
      object(action.params) &&
      typeof action.params.text === "string" &&
      /^<p>[^<>]*<\/p>$/.test(action.params.text) &&
      from !== null &&
      object(item.duration) &&
      typeof item.duration.to === "number" &&
      typeof item.label === "string" &&
      typeof item.x === "number" &&
      typeof item.y === "number" &&
      typeof item.width === "number" &&
      typeof item.height === "number"
    )
      hotspots.push({
        key: action.subContentId,
        label: decodeHTMLStrict(item.label),
        detail: decodeHTMLStrict(action.params.text.slice(3, -4)),
        time: from,
        end: item.duration.to,
        pause: item.pause === true,
        x: item.x,
        y: item.y,
        width: item.width,
        height: item.height,
        source: item,
      });
    else kept.push(item);
  }
  questions.sort((a, b) => a.time - b.time);
  return { lessonId, questions, kept, hotspots, chapters, otherBookmarks };
}
