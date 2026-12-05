import type { ReactNode } from "react";
import type {
  Device,
  DeviceBindings,
  LayoutNode,
  NodeBinding,
  RouteLayouts,
} from "../../../figma-layouts/figma-layout-view";
import { bindDevices, frameTree } from "../../../figma-layouts/bind";

function courseText(text: string) {
  return { text, cmsText: true };
}

/** The approved learner frames (docs/figma/page-map.json h5pStates). `video` is the route's own frame. */
export const LEARNER_STATES = [
  "video",
  "slides",
  "quiz",
  "quizPassed",
  "quizFailed",
  "resultSaveRetry",
  "slidesComplete",
] as const;
export type LearnerState = (typeof LEARNER_STATES)[number];

export type LearnerResult = {
  passed: boolean;
  score: number;
  passMark?: number;
  attemptsRemaining?: number;
  assessed: boolean;
};
export type SaveState = "idle" | "saving" | "saved" | "failed";

/** Which frame shows: the lesson's kind, then what the player reported (saving, result, final slide). */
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

/** The node each state's live lesson content (player, video, document) is drawn over. */
export function learnerSlot(layouts: RouteLayouts, device: Device): string | undefined {
  const tree = frameTree(layouts[device]);
  return (tree.section("Media slot") ?? tree.section("Slides") ?? tree.section("Quiz"))?.id;
}

export type LearnerView = {
  courseTitle: string;
  courseHref: string;
  certificateHref: string | null;
  progressPercent: number;
  lessonsDone: number;
  lessonsTotal: number;
  lessonTitle: string;
  lessonCompleted: boolean;
  canMarkComplete: boolean;
  time: string;
  hasPrevious: boolean;
  hasNext: boolean;
  working: boolean;
  sections: Array<{
    id: string;
    title: string;
    summary: string;
    lessons: Array<{
      id: string;
      title: string;
      length: string;
      kind: string;
      current: boolean;
      completed: boolean;
    }>;
  }>;
  notes: Array<{ id: string; time: string; label: string; body: string }>;
  tab: string;
  available: Record<string, boolean>;
  result: LearnerResult | null;
  saveMessage: string;
  video: boolean;
  looping: boolean;
  slow: boolean;
  forum: boolean;
};
export type LearnerActions = {
  select(id: string): void;
  previous(): void;
  next(): void;
  markComplete(): void;
  tab(name: string, device: Device): void;
  note(): void;
  bookmark(): void;
  ask(): void;
  loop(): void;
  slow(): void;
  report(): void;
  retrySave(): void;
  completeSlides(): void;
  retake(): void;
  saveNote(): void;
  jump(id: string): void;
  edit(id: string): void;
};

const kindOf = (text: string) =>
  /PDF/.test(text)
    ? "document"
    : /Slides/.test(text)
      ? "slides"
      : /Questions/.test(text)
        ? "quiz"
        : "video";

/** Binds the signed-in learner's course, lesson, notes and player state onto the approved frame. */
export function learnerBindings(
  layouts: RouteLayouts,
  view: LearnerView,
  actions: LearnerActions,
  elements: { noteInput: ReactNode; panel: ReactNode | null; edit(id: string): ReactNode },
): DeviceBindings {
  return bindDevices(layouts, (tree, set, device) => {
    const texts = (node: LayoutNode) => tree.descendants(node).filter((item) => item.text !== null);
    const labelled = (scope: LayoutNode | undefined, name: string) =>
      scope
        ? tree
            .descendants(scope)
            .filter(
              (node) =>
                node.text === null &&
                texts(node).length === 1 &&
                texts(node)[0].text === name &&
                node.parent !== null &&
                texts(tree.byId.get(node.parent)!).length > 1,
            )
        : [];
    const top = tree.section("Top bar");
    if (top) {
      set(tree.find(top, "Icon/ChevronLeft")[0], {
        href: view.courseHref,
        label: `Back to ${view.courseTitle}`,
      });
      set(tree.textNamed(top, "Course title"), { ...courseText(view.courseTitle), heading: "h2" });
      const certificate = tree.find(top, "Icon/Certificate")[0];
      if (view.certificateHref)
        set(certificate, { href: view.certificateHref, label: "Your certificate" });
      for (const button of labelled(top, "Next lesson"))
        set(button, {
          onClick: actions.next,
          disabled: !view.hasNext || view.working,
          label: "Next lesson",
        });
    }
    for (const progress of tree.sections("Progress")) {
      set(tree.find(progress, "Track")[0], {
        meter: { value: view.progressPercent, label: "Course progress" },
      });
      set(tree.textNamed(progress, "Lessons complete"), {
        cmsText: true,
        text: `${view.lessonsDone} of ${view.lessonsTotal} lessons complete · ${Math.round(view.progressPercent)}%`,
      });
    }
    const slot = learnerSlot(layouts, device);
    if (slot) set(tree.byId.get(slot), { covered: true });

    // Player states drawn by the frame, acting through the player's own commands.
    const banner = tree.section("H5P state / learner.resultSaveRetry");
    if (banner) {
      set(texts(banner)[0], { text: view.saveMessage || "Result unavailable.", label: undefined });
      for (const button of tree
        .find(banner, "Retry saving result")
        .filter((node) => node.text === null))
        set(button, { onClick: actions.retrySave, label: "Retry saving result" });
    }
    const finish = tree.section("H5P state / learner.slidesComplete");
    if (finish)
      for (const button of tree
        .find(finish, "Complete lesson")
        .filter((node) => node.text === null))
        set(button, {
          onClick: actions.completeSlides,
          disabled: view.working,
          label: "Complete lesson",
        });
    for (const panel of [tree.section("Quiz result — Pass"), tree.section("Quiz result — Fail")]) {
      if (!panel || !view.result) continue;
      const pick = (name: string) =>
        tree
          .descendants(panel)
          .find((node) => node.text !== null && tree.base(node).startsWith(name));
      set(pick("Pass/fail"), { text: view.result.passed ? "Passed" : "Not passed", heading: "h2" });
      set(pick("Score"), courseText(`Score ${Math.round(view.result.score)}%`));
      set(pick("Pass mark"), {
        cmsText: view.result.passMark !== undefined,
        text: view.result.passMark === undefined ? "" : `Pass mark ${view.result.passMark}%`,
      });
      set(pick("Attempts"), {
        cmsText: view.result.attemptsRemaining !== undefined,
        text:
          view.result.attemptsRemaining === undefined
            ? ""
            : `${view.result.attemptsRemaining} ${view.result.attemptsRemaining === 1 ? "attempt" : "attempts"} remaining`,
      });
      for (const button of tree.descendants(panel).filter((node) => tree.base(node) === "Retry"))
        set(button, {
          onClick: actions.retake,
          disabled: view.result.attemptsRemaining === 0,
          label: "Retry",
        });
      for (const button of tree.descendants(panel).filter((node) => tree.base(node) === "Continue"))
        set(button, { onClick: actions.next, disabled: !view.hasNext, label: "Continue" });
    }

    const info = tree.section("Lesson info");
    if (info) {
      set(tree.textNamed(info, "Lesson title"), { ...courseText(view.lessonTitle), heading: "h1" });
      for (const button of labelled(info, "Previous"))
        set(button, {
          onClick: actions.previous,
          disabled: !view.hasPrevious,
          label: "Previous lesson",
        });
      for (const button of labelled(info, "Next"))
        set(button, { onClick: actions.next, disabled: !view.hasNext, label: "Next lesson" });
      for (const button of labelled(info, "Mark complete"))
        set(button, {
          onClick: actions.markComplete,
          disabled: !view.canMarkComplete || view.lessonCompleted || view.working,
          label: view.lessonCompleted ? "Lesson complete" : "Mark complete",
        });
      const tools: Record<string, NodeBinding> = {
        "+ Note at mm:ss": { onClick: actions.note, label: `Note at ${view.time}` },
        Bookmark: {
          onClick: actions.bookmark,
          disabled: view.working,
          label: `Bookmark at ${view.time}`,
        },
        "Ask instructor": { onClick: actions.ask, disabled: !view.forum, label: "Ask instructor" },
        "Loop this part": {
          onClick: actions.loop,
          disabled: !view.video,
          pressed: view.looping,
          label: "Loop this part",
        },
        "Slow motion": {
          onClick: actions.slow,
          disabled: !view.video,
          pressed: view.slow,
          label: "Slow motion",
        },
        "Save offline (app)": {
          disabled: true,
          onClick: () => undefined,
          label: "Save offline is available in the TNGO app",
        },
        "Report a problem": {
          onClick: actions.report,
          disabled: !view.forum,
          label: "Report a problem with this lesson",
        },
      };
      for (const [name, binding] of Object.entries(tools))
        for (const node of tree.find(info, name).filter((node) => node.text === null)) {
          set(node, binding);
          if (name === "+ Note at mm:ss") set(texts(node)[0], { text: `+ Note at ${view.time}` });
        }
      for (const tab of tree.find(info, "Tab")) {
        const name = texts(tab)[0]?.text ?? "";
        if (name === "Content") {
          set(tab, { href: "#course-content", label: "Course content" });
          continue;
        }
        set(tab, {
          onClick: () => actions.tab(name, device),
          disabled: view.available[name] === false,
          pressed: view.tab === name,
          label: name,
        });
      }
      const notes = tree.section("Notes panel");
      if (notes) {
        if (view.tab !== "Notes" && elements.panel) set(notes, { element: elements.panel });
        else {
          const [input, ...slots] = tree.children(notes);
          const items: NonNullable<NodeBinding["list"]> = [];
          if (input) {
            const [stamp, field] = texts(input);
            const save = tree.descendants(input).find((node) => tree.base(node) === "Button");
            items.push({
              key: "input",
              template: input.id,
              bindings: {
                ...(stamp ? { [stamp.id]: { text: view.time } } : {}),
                ...(field ? { [field.id]: { element: elements.noteInput } } : {}),
                ...(save
                  ? {
                      [save.id]: {
                        onClick: actions.saveNote,
                        disabled: view.working,
                        label: "Save note",
                      },
                    }
                  : {}),
              },
            });
          }
          const slot = slots[0];
          // No notes yet: the frame's own empty note rows stay as placeholders.
          if (!view.notes.length)
            for (const empty of slots)
              items.push({ key: `placeholder-${empty.id}`, template: empty.id });
          if (slot)
            for (const note of view.notes) {
              const [time, label, body, edit] = texts(slot);
              const jump = tree.descendants(slot).find((node) => tree.base(node) === "Jump to");
              items.push({
                key: note.id,
                template: slot.id,
                bindings: {
                  ...(jump
                    ? {
                        [jump.id]: {
                          onClick: () => actions.jump(note.id),
                          label: `Jump to ${note.time}`,
                        },
                      }
                    : {}),
                  ...(time ? { [time.id]: courseText(note.time) } : {}),
                  ...(label ? { [label.id]: courseText(note.label) } : {}),
                  ...(body ? { [body.id]: courseText(note.body) } : {}),
                  ...(edit ? { [edit.id]: { element: elements.edit(note.id) } } : {}),
                },
              });
            }
          set(notes, { list: items, label: "My notes" });
        }
      }
    }

    // Course content: every section and lesson, drawn with the frame's own section and row layers.
    const content = tree.section("Course content");
    if (content) {
      const children = tree.children(content);
      const sectionTemplate = children.find((node) => tree.base(node) === "Section");
      const rows = children.filter((node) => tree.base(node) === "Lesson row");
      const rowFor = (kind: string) =>
        rows.find((row) => kindOf(texts(row)[1]?.text ?? "") === kind) ?? rows[0];
      const items: NonNullable<NodeBinding["list"]> = [];
      for (const section of view.sections) {
        if (sectionTemplate) {
          const [title, summary] = texts(sectionTemplate);
          items.push({
            key: `section-${section.id}`,
            template: sectionTemplate.id,
            bindings: {
              ...(title ? { [title.id]: { ...courseText(section.title), heading: "h3" } } : {}),
              ...(summary ? { [summary.id]: { text: section.summary } } : {}),
            },
          });
        }
        for (const lesson of section.lessons) {
          const row = rowFor(lesson.kind);
          if (!row) continue;
          const [title, length] = texts(row);
          items.push({
            key: lesson.id,
            template: row.id,
            bindings: {
              [row.id]: {
                onClick: () => actions.select(lesson.id),
                pressed: lesson.current,
                label: `${lesson.title}${lesson.completed ? " · completed" : ""}`,
              },
              ...(title ? { [title.id]: courseText(lesson.title) } : {}),
              ...(length
                ? { [length.id]: { text: lesson.completed ? `✓ ${lesson.length}` : lesson.length } }
                : {}),
            },
          });
        }
      }
      set(content, { list: items, anchor: "course-content", label: "Course content" });
    }
  });
}
