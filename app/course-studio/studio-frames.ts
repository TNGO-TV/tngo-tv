import type { CSSProperties, ReactNode } from "react";
import type {
  Device,
  DeviceBindings,
  FrameLayout,
  FrameStyle,
  LayoutNode,
  NodeBinding,
  RouteLayouts,
} from "../figma-layouts/figma-layout-view";
import { bindDevices, frameTree, linkLine } from "../figma-layouts/bind";
import { footerRoutes } from "../figma-layouts/footer";
import { LAYOUT_CHIPS, LAYOUTS, textSlots, type Layout } from "./slide-model";
import { QUESTION_TYPES, QUESTIONS, TYPE_CHIPS, type QuestionType } from "./quiz-model";

/** Course Studio's tabbed frames for an open course (docs/figma/page-map.json h5pStates). The
 * route's own frame is the set-up page: choose or create a course. */
export const STUDIO_STATES = [
  "outline",
  "pricing",
  "students",
  "analytics",
  "slides",
  "slidesTitle",
  "slidesImageText",
  "slidesSteps",
  "slidesCompare",
  "quiz",
  "quizMultiple",
  "quizTrueFalse",
  "interactiveVideo",
  "imageUpload",
  "saveConflict",
  "ownershipRevoked",
  "sessionClosed",
] as const;
export type StudioState = (typeof STUDIO_STATES)[number];
export type EditorSession = {
  state: "idle" | "saved" | "submitted" | "conflict" | "revoked" | "closed" | "error";
  upload: "none" | "started" | "done" | "failed";
  message: string;
};

/** The slide builder's frame for each layout; the Diagram layout is the builder's own frame. */
const SLIDE_STATES: Record<Layout, StudioState> = {
  title: "slidesTitle",
  imageText: "slidesImageText",
  steps: "slidesSteps",
  diagram: "slides",
  compare: "slidesCompare",
};
export function studioState(
  kind: string | undefined,
  session: EditorSession,
  tab = "Lesson editor",
  slide: { layout: Layout | null; imageOpen: boolean } | null = null,
  /** The selected question's type, for a quiz lesson. */
  question: QuestionType | null = null,
): StudioState {
  if (tab === "Outline") return "outline";
  if (tab === "Pricing") return "pricing";
  if (tab === "Students") return "students";
  if (tab === "Analytics") return "analytics";
  if (session.state === "closed") return "sessionClosed";
  if (session.state === "revoked") return "ownershipRevoked";
  if (session.state === "conflict") return "saveConflict";
  if (session.upload !== "none" || slide?.imageOpen) return "imageUpload";
  // The quiz builder's frame for each question type (single choice: its own frame).
  if (kind === "quiz")
    return question === "multiple"
      ? "quizMultiple"
      : question === "truefalse"
        ? "quizTrueFalse"
        : "quiz";
  if (kind === "video") return "interactiveVideo";
  return slide?.layout ? SLIDE_STATES[slide.layout] : "slides";
}

const editorRegion = (tree: ReturnType<typeof frameTree>) =>
  tree.section("Slides editor") ??
  tree.section("Quiz editor") ??
  tree.section("Interactive video editor");
/** The node the live editor (or a tab's panel) is drawn over in a lesson-editing frame. */
export function studioSlot(
  layouts: RouteLayouts,
  device: Device,
  mode: "editor" | "panel",
): string | undefined {
  const tree = frameTree(layouts[device]);
  const region = editorRegion(tree);
  if (!region || mode === "panel" || tree.base(region) !== "Slides editor") return region?.id;
  return tree.children(region).find((node) => tree.base(node) === "Row")?.id ?? region.id;
}

const kindOf = (text: string) =>
  /PDF/.test(text)
    ? "document"
    : /Slides/.test(text)
      ? "slides"
      : /Questions/.test(text)
        ? "quiz"
        : "video";
export type StudioLesson = {
  id: string;
  title: string;
  kind: string;
  length: string;
  free: boolean;
  sectionId: string | null;
  selected: boolean;
};
export type StudioView = {
  courseTitle: string;
  published: boolean;
  working: boolean;
  tab: string;
  firstLessonFree: boolean;
  signInRequired: boolean;
  selectedFree: boolean | null;
  previewHref: string | null;
  sections: Array<{ id: string; title: string }>;
  lessons: StudioLesson[];
  session: EditorSession;
  /** Students tab: the course's learners (null while loading). */
  students?: StudioStudent[] | null;
  /** Analytics tab: the period's figures (null while loading). */
  analytics?: StudioAnalytics | null;
  /** The slide builder, for a slide lesson (null while its slides load). */
  slides?: SlideBuilderView | null;
  /** The quiz builder, for a quiz lesson (null while its questions load). */
  quiz?: QuizBuilderView | null;
  /** The interactive video builder, for a video lesson (null while it loads). */
  video?: VideoBuilderView | null;
};
export type QuizBuilderView = {
  canAdd?: boolean;
  /** Every question of the lesson, in order. */
  questions: Array<{ key: string; selected: boolean }>;
  /** The selected question (type null: a question made outside the builder, kept as saved). */
  current: { type: QuestionType | null; answers: Array<{ correct: boolean }> } | null;
  /** Null where the lesson has none (a video's questions): the pill is switched off. */
  passMark: number | null;
  attempts: number | null;
};
export type VideoBuilderView = {
  /** The lesson has its own course video uploaded and ready. */
  video: boolean;
  canAddQuestion?: boolean;
  hotspots?: Array<{ key: string; time: number; label: string }>;
  chapters?: Array<{ key: string; time: number; label: string }>;
  selectedItem?: string;
  selectionKind?: "Hotspot" | "Chapter";
  /** The video's length and the playhead (seconds). */
  duration: number;
  time: number;
  questions: Array<{ key: string; time: number; selected: boolean }>;
  /** The selected question, edited in the frame's Quiz builder panel. */
  quiz: QuizBuilderView;
};
export type SlideBuilderView = {
  /** Every slide of the lesson, in order. */
  slides: Array<{ key: string; selected: boolean }>;
  /** The selected slide's layout (null: no slide selected, or one made outside the builder). */
  layout: Layout | null;
  /** The selected slide's image, as served by its editing session. */
  image: { src: string; alt: string } | null;
  imageOpen: boolean;
};
export type StudioStudent = {
  id: string;
  name: string | null;
  completion: number;
  lessonsComplete: number;
  lessonsTotal: number;
};
export type StudioAnalytics = {
  revenue: number;
  refunds: number;
  enrolments: number;
  activeStudents: number;
  averageRating: number | null;
  introViews: number;
  freeLessonViews: number;
  purchases: number;
  lessons: Array<{
    id: string;
    title: string;
    viewed: number;
    completed: number;
    passRate: number | null;
  }>;
};
export type StudioActions = {
  home(): void;
  tab(name: string): void;
  select(id: string): void;
  publish(): void;
  add(kind: string): void;
  firstFree(): void;
  markFree(): void;
  signIn(): void;
  dismissUpload(): void;
  savePrice(): void;
  slide(key: string): void;
  addSlide(): void;
  layout(layout: Layout): void;
  openImage(): void;
  question(key: string): void;
  addQuestion(): void;
  /** Interactive video: a question at the playhead, and a question selected on the timeline. */
  addVideoQuestion(): void;
  addHotspot(): void;
  addChapter(): void;
  selectVideoItem(key: string, time: number): void;
  videoQuestion(key: string): void;
  questionType(type: QuestionType): void;
  markCorrect(index: number): void;
};
const ADD: Record<string, string> = {
  Section: "section",
  "Video lesson": "video",
  "Interactive video": "video",
  Slides: "slides",
  Quiz: "quiz",
  "Document / PDF": "document",
  "Downloadable file": "download",
};
const texts = (tree: ReturnType<typeof frameTree>, node: LayoutNode) =>
  tree.descendants(node).filter((item) => item.text !== null);

/** The lesson-editing frames: top bar, course outline (every section and lesson), the session
 * state banners, and the editor region (drawn over by the live H5P editor or a tab's panel). */
export function studioEditorBindings(
  layouts: RouteLayouts,
  view: StudioView,
  actions: StudioActions,
  elements: {
    intro: ReactNode;
    addButton(label: string, kind: string | null): ReactNode;
    /** The live control over a lesson row: select, drag or Alt+Arrow to reorder. */
    row(lesson: StudioLesson): ReactNode;
    sectionTitle: ReactNode;
    lessonTitle: ReactNode;
    price: ReactNode;
    /** The period chooser over the Analytics "Period" button. */
    period: ReactNode;
    /** A text field over one of the slide's text slots, in the slot's own type. */
    slideText(label: string, type: CSSProperties): ReactNode;
    /** The slide image panel: its file picker and its alternative text field. */
    imagePicker: ReactNode;
    imageAlt(type: CSSProperties): ReactNode;
    /** Quiz builder: the question's text field, an answer's text field (in the frame's type),
     * and the pass mark and attempts choosers over their pills. */
    questionText(type: CSSProperties, placeholder: string): ReactNode;
    answerText(index: number, type: CSSProperties): ReactNode;
    passMark: ReactNode;
    attempts: ReactNode;
    /** Interactive video: the lesson's own video, in the main video slot. */
    inspectorField(label: string): ReactNode;
    videoUpload: ReactNode;
    video: ReactNode;
  },
): DeviceBindings {
  return bindDevices(layouts, (tree, set, device) => {
    const top = tree.section("Top bar");
    if (top) {
      set(tree.find(top, "Icon/ChevronLeft")[0], {
        onClick: actions.home,
        label: "All courses",
      });
      set(
        texts(tree, top).find((node) => node.text?.startsWith("·")),
        { text: `·  ${view.courseTitle}` },
      );
      const status = tree.find(top, "Draft").find((node) => node.text === null);
      if (status) set(texts(tree, status)[0], { text: view.published ? "Published" : "Draft" });
      for (const tab of tree.find(top, "Tab")) {
        const name = texts(tree, tab)[0]?.text ?? "";
        set(tab, { onClick: () => actions.tab(name), pressed: view.tab === name, label: name });
      }
      for (const button of tree.find(top, "Button")) {
        const [label] = texts(tree, button);
        if (label?.text === "Preview as learner")
          set(
            button,
            view.previewHref
              ? { href: view.previewHref, label: "Preview as learner" }
              : { onClick: () => undefined, disabled: true, label: "Preview as learner" },
          );
        if (label?.text === "Publish") {
          set(button, {
            onClick: actions.publish,
            disabled:
              view.working ||
              view.session.state === "revoked" ||
              (!view.published && ["conflict", "closed", "error"].includes(view.session.state)),
            label: view.published ? "Unpublish course" : "Publish course",
          });
          set(label, { text: view.published ? "Unpublish" : "Publish" });
        }
      }
    }

    // Course outline column: the frame's own title, free-access controls, then every section,
    // lesson and the add menu, as one scrolling list so every lesson of the course is reachable.
    const outline = tree.section("Outline editor");
    if (outline) {
      const children = tree.children(outline);
      const head: NonNullable<NodeBinding["list"]> = [];
      const title = children.find((node) => tree.base(node) === "Course outline");
      const free = children.find((node) => tree.base(node) === "Free access");
      if (title) head.push({ key: "title", template: title.id });
      if (free) {
        const controls: Record<string, NodeBinding> = {};
        const named = (name: string) =>
          tree.descendants(free).find((node) => node.text === null && tree.base(node) === name);
        const upload = named("Upload");
        if (upload) controls[upload.id] = { element: elements.intro, covered: false };
        const toggle = (name: string, on: boolean, binding: NodeBinding) => {
          const node = named(name);
          if (!node) return;
          controls[node.id] = { ...binding, pressed: on };
          const knob = tree.children(node).find((child) => tree.base(child) === "Toggle");
          if (knob) controls[knob.id] = { switch: on };
        };
        toggle("First lesson free", view.firstLessonFree, {
          onClick: actions.firstFree,
          disabled: view.working,
          label: "First lesson free",
        });
        toggle("Mark any lesson free", Boolean(view.selectedFree), {
          onClick: actions.markFree,
          disabled: view.working || view.selectedFree === null,
          label: "Selected lesson free",
        });
        toggle("Sign-in needed for free lessons", view.signInRequired, {
          onClick: actions.signIn,
          disabled: view.working,
          label: "Sign-in needed for free lessons",
        });
        head.push({ key: "free", template: free.id, bindings: controls });
      }
      set(outline, {
        list: [...head, ...outlineItems(tree, outline, "Lesson row", view, elements)],
        listLayout: { grow: true },
        label: "Course outline",
      });
    }

    // Outline tab: the course's sections and lessons, then the titles of the selected lesson
    // and its section.
    const outlineTab = tree.section("Outline");
    const tabList = outlineTab && tree.find(outlineTab, "Outline editor")[0];
    if (outlineTab && tabList) {
      set(tabList, {
        list: outlineItems(tree, tabList, "Lesson", view, elements),
        listLayout: { grow: true },
        label: "Course outline",
      });
      const field = (name: string, element: ReactNode) => {
        const node = tree.children(outlineTab).find((item) => tree.base(item) === name);
        const input = node && tree.find(node, "Input")[0];
        if (input) set(input, { element });
      };
      field("Section title", elements.sectionTitle);
      field("Lesson title", elements.lessonTitle);
    }

    // Pricing tab: the course price (USD) and the button that saves it.
    const pricing = tree.section("Pricing");
    if (pricing) {
      const price = tree.children(pricing).find((item) => tree.base(item) === "Price");
      const input = price && tree.find(price, "Input")[0];
      if (input) set(input, { element: elements.price });
      const save = tree.find(pricing, "Save price")[0];
      if (save)
        set(save, {
          onClick: actions.savePrice,
          disabled: view.working,
          label: "Save price",
        });
    }

    // Session states reported by the editor.
    for (const node of tree
      .descendants(tree.root)
      .filter((item) => item.text === null && /^H5P state \/ studio\./.test(item.name))) {
      const [message] = texts(tree, node);
      if (node.name.endsWith("imageUpload")) {
        const pick = (name: string) =>
          tree.descendants(node).find((item) => tree.base(item) === name);
        const add = pick("Add"),
          done = pick("Done");
        const status =
          view.session.upload === "started"
            ? "Uploading image"
            : view.session.upload === "failed"
              ? "Image upload failed"
              : null;
        if (view.slides?.imageOpen) {
          // The slide builder's image panel: the slide's image, its alternative text, Add
          // (choose the image) and Done.
          if (status) set(pick("Image"), { text: status });
          const media = pick("SlotMedia / Image 16:9");
          if (media && view.slides.image)
            set(media, { image: { ...view.slides.image, fit: "contain" } });
          const alt = pick("Alternative text");
          if (alt) set(alt, { element: elements.imageAlt(textType(layouts[device], alt)) });
          if (add) set(add, { element: elements.imagePicker, covered: false });
          if (done) set(done, { onClick: actions.dismissUpload, label: "Done" });
          continue;
        }
        set(pick("Image"), { text: status ?? "Image uploaded" });
        set(pick("Alternative text"), {
          text: "Add the image's alternative text in the slide's image field.",
        });
        set(pick("SlotMedia / Image 16:9"), { covered: true });
        if (add)
          set(add, {
            onClick: () => undefined,
            disabled: true,
            label: "Add another image from the slide editor",
          });
        if (done) set(done, { onClick: actions.dismissUpload, label: "Done" });
        continue;
      }
      if (message && view.session.message) set(message, { text: view.session.message });
    }
    const region = editorRegion(tree);
    if (region) {
      for (const name of ["Import PDF / PPTX", "Record voice-over"])
        for (const node of tree.find(region, name).filter((item) => item.text === null))
          set(node, {
            onClick: () => undefined,
            disabled: true,
            label: `${name} is not available yet`,
          });
      if (view.slides)
        slideBuilder(tree, region, view.slides, actions, elements, layouts[device], set);
      if (view.quiz) quizBuilder(tree, region, view.quiz, actions, elements, layouts[device], set);
      if (view.video) videoBuilder(tree, view.video, actions, elements, layouts[device], set);
    }
    // Students tab: one copy of the frame's row per learner. With no learners yet, the frame's
    // own placeholder rows stay.
    const studentsTab = tree.section("Students");
    const roster =
      studentsTab && tree.find(studentsTab, "Students").find((node) => node.text === null);
    const student = roster && tree.children(roster).find((node) => tree.base(node) === "Student");
    if (roster && student && view.students?.length) {
      const named = (name: string) => tree.find(student, name);
      const label = tree.textNamed(student, "Learner name");
      const done = tree.textNamed(student, "Completed");
      const bar = named("Progress bar")[0];
      const lessons = tree.textNamed(student, "Lessons");
      const button = named("Progress").find((node) =>
        texts(tree, node).some((item) => item.text === "View progress"),
      );
      set(roster, {
        list: view.students.map((learner) => {
          const name = learner.name ?? "Name not set";
          const percent = Math.max(0, Math.min(100, Math.round(learner.completion)));
          return {
            key: learner.id,
            template: student.id,
            bindings: {
              ...(label ? { [label.id]: courseText(name) } : {}),
              ...(done ? { [done.id]: { text: `Completed · ${percent}%` } } : {}),
              ...(bar
                ? { [bar.id]: { meter: { value: percent, label: `${name} progress` } } }
                : {}),
              ...(lessons
                ? {
                    [lessons.id]: {
                      text: `${learner.lessonsComplete} of ${learner.lessonsTotal} lessons complete`,
                    },
                  }
                : {}),
              // No per-learner progress view exists yet: the button is shown switched off.
              ...(button
                ? {
                    [button.id]: {
                      onClick: () => undefined,
                      disabled: true,
                      label: "View progress is not available yet",
                    },
                  }
                : {}),
            },
          };
        }),
        listLayout: { grow: true },
        label: "Students",
      });
    }

    // Analytics tab: each figure fills the frame's own "Label · value" text.
    const analyticsTab = tree.section("Analytics");
    if (analyticsTab) {
      const period = tree.find(analyticsTab, "Period")[0];
      if (period) set(period, { element: elements.period, covered: false });
      const figures = view.analytics;
      if (figures) {
        const usd = (minor: number) =>
          new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(
            minor / 100,
          );
        const share = (part: number, whole: number) =>
          whole > 0 ? `${((part / whole) * 100).toFixed(1)}%` : "–";
        const value = (name: string, text: string) =>
          set(tree.textNamed(analyticsTab, name), { text });
        value("Revenue", `Revenue · ${usd(figures.revenue)}`);
        value("Enrolments", `Enrolments · ${figures.enrolments}`);
        value("Active students", `Active students · ${figures.activeStudents}`);
        value("Refunds", `Refunds · ${usd(figures.refunds)}`);
        value(
          "Average rating",
          `Average rating · ${figures.averageRating === null ? "–" : figures.averageRating.toFixed(1)}`,
        );
        value("Intro views", `Intro views · ${figures.introViews}`);
        value("Free lesson views", `Free lesson views · ${figures.freeLessonViews}`);
        value("Purchases", `Purchases · ${figures.purchases}`);
        const conversions = tree.find(analyticsTab, "Conversion");
        if (conversions[0])
          set(conversions[0], {
            text: `Conversion · ${share(figures.freeLessonViews, figures.introViews)}`,
          });
        if (conversions[1])
          set(conversions[1], {
            text: `Conversion · ${share(figures.purchases, figures.freeLessonViews)}`,
          });
        const lessonList = (
          box: string,
          rows: StudioAnalytics["lessons"],
          rate: (row: StudioAnalytics["lessons"][number]) => string,
        ) => {
          const card = tree.find(analyticsTab, box).find((node) => node.text === null);
          const metric =
            card && tree.children(card).find((node) => tree.base(node) === "Lesson metric");
          if (!card || !metric || !rows.length) return;
          const title = tree.textNamed(metric, "Lesson");
          const figure = tree.textNamed(metric, box);
          set(card, {
            list: [
              ...tree
                .children(card)
                .filter((node) => node.text !== null)
                .map((node) => ({ key: `head-${node.id}`, template: node.id })),
              ...rows.map((row) => ({
                key: row.id,
                template: metric.id,
                bindings: {
                  ...(title ? { [title.id]: courseText(row.title) } : {}),
                  ...(figure ? { [figure.id]: { text: rate(row) } } : {}),
                },
              })),
            ],
            listLayout: { grow: true },
            label: box,
          });
        };
        lessonList(
          "Drop-off by lesson",
          figures.lessons,
          (row) => `Drop-off · ${share(Math.max(0, row.viewed - row.completed), row.viewed)}`,
        );
        lessonList(
          "Quiz pass rate",
          figures.lessons.filter((row) => row.passRate !== null),
          (row) => `Pass rate · ${Math.round(row.passRate ?? 0)}%`,
        );
      }
    }
  });
}

const courseText = (text: string) => ({ text, cmsText: true });

const clock = (seconds: number) => {
  const whole = Math.max(0, Math.round(seconds));
  return `${String(Math.floor(whole / 60)).padStart(2, "0")}:${String(whole % 60).padStart(2, "0")}`;
};
/** Insert tools and builder panels with nothing behind them yet: shown switched off. */
const OFF = new Set([
  "+ Picture-in-picture",
  "+ Slide",
  "+ Pause point",
  "+ Product link",
  "Trim",
  "Upload captions",
]);

/** The interactive video builder: the lesson's own video in the main video slot, the ruler and
 * playhead on its length, the video's questions on the Questions lane (copies of the frame's
 * marker, at their moments) and + Question at the playhead; the selected question is edited in
 * the frame's Quiz builder panel. The other insert tools, the inspector and the Slide builder
 * panel have nothing behind them yet and are switched off; the other lanes show the frame. */
function videoBuilder(
  tree: ReturnType<typeof frameTree>,
  view: VideoBuilderView,
  actions: StudioActions,
  elements: Parameters<typeof quizBuilder>[4] & {
    video: ReactNode;
    videoUpload: ReactNode;
    inspectorField(label: string): ReactNode;
  },
  layout: FrameLayout,
  set: (node: LayoutNode | undefined, binding: NodeBinding) => void,
) {
  const off = (node: LayoutNode | undefined, name: string) =>
    set(node, { onClick: () => undefined, disabled: true, label: `${name} is not available yet` });
  const region = tree.section("Interactive video editor");
  if (region) {
    const tools = tree.find(region, "Insert tools")[0];
    for (const tool of tools ? tree.children(tools) : []) {
      if (tool.name === "+ Question")
        set(tool, {
          onClick: () => actions.addVideoQuestion(),
          disabled: !(view.canAddQuestion ?? view.video),
          label: "Add a question at the playhead",
        });
      else if (tool.name === "+ Hotspot (click in video)" || tool.name === "+ Chapter") {
        const hotspot = tool.name.startsWith("+ Hotspot");
        set(tool, {
          onClick: hotspot ? actions.addHotspot : actions.addChapter,
          disabled: !(view.canAddQuestion ?? view.video),
          label: hotspot ? "Add hotspot at the playhead" : "Add chapter at the playhead",
        });
      } else if (OFF.has(tool.name)) off(tool, tool.name);
    }
    const slot = tree.children(region).find((node) => node.name.startsWith("16:9"));
    if (slot)
      set(slot, {
        element: view.video ? [elements.video, elements.videoUpload] : elements.videoUpload,
        covered: view.video,
      });
    const timeline = tree.children(region).find((node) => node.name === "Timeline · layers");
    if (timeline && view.duration > 0) {
      const ruler = tree.find(timeline, "Ruler")[0];
      const marks = ruler ? tree.children(ruler).filter((node) => node.text !== null) : [];
      marks.forEach((mark, index) =>
        set(mark, { text: clock((view.duration * index) / Math.max(1, marks.length - 1)) }),
      );
      const lane = tree.children(timeline).find((node) => node.name === "Track · Questions");
      const laneBox = lane && tree.find(lane, "Lane")[0];
      const marker = laneBox && tree.children(laneBox)[0];
      if (laneBox && marker && view.questions.length)
        set(laneBox, {
          list: view.questions.map((question) => ({
            key: question.key,
            template: marker.id,
            bindings: {
              [marker.id]: {
                along: question.time / view.duration,
                onClick: () => actions.videoQuestion(question.key),
                pressed: question.selected,
                label: `Question at ${clock(question.time)}`,
              },
            },
          })),
          listLayout: { direction: "place" },
          label: "Questions",
        });
      for (const [kind, items] of [
        ["Hotspots", view.hotspots],
        ["Chapters", view.chapters],
      ] as const) {
        const track = tree.children(timeline).find((node) => node.name === "Track · " + kind);
        const lane = track && tree.find(track, "Lane")[0],
          marker = lane && tree.children(lane)[0];
        if (!lane || !marker || !items?.length) continue;
        set(lane, {
          list: items.map((item) => ({
            key: item.key,
            template: marker.id,
            bindings: {
              [marker.id]: {
                along: item.time / view.duration,
                onClick: () => actions.selectVideoItem(item.key, item.time),
                pressed: view.selectedItem === item.key,
                label: item.label + " at " + clock(item.time),
              },
            },
          })),
          listLayout: { direction: "place" },
          label: kind,
        });
      }
      // The playhead sits over the lanes at the video's current moment.
      const playhead = tree.children(timeline).find((node) => node.name === "Playhead");
      if (playhead?.box && timeline.box && laneBox?.box) {
        const span = timeline.box[2] - playhead.box[2];
        const x = laneBox.box[0] - timeline.box[0] + (laneBox.box[2] * view.time) / view.duration;
        set(playhead, { along: span > 0 ? x / span : 0 });
      }
    }
  }
  const inspector = tree.section("Inspector");
  for (const field of inspector ? tree.children(inspector) : [])
    if (field.name.startsWith("Field · ")) {
      const input = tree.find(field, "Input")[0];
      if (input) {
        const label = field.name.slice("Field · ".length);
        const control = view.selectionKind && elements.inspectorField(label);
        if (control) set(input, { element: control });
        else {
          off(input, label);
          if (label === "Pause video on click") set(tree.textIn(input), { text: "Off" });
        }
      }
    }
  if (inspector && view.selectionKind)
    set(tree.textNamed(inspector, "Hotspot"), { text: view.selectionKind });
  const builders = tree.section("Builders");
  const slides =
    builders && tree.children(builders).find((node) => tree.base(node) === "Slide builder");
  for (const node of slides ? tree.descendants(slides) : [])
    if (
      node.text === null &&
      /^(\d+|\+ Slide|Import PDF \/ PPTX|Record voice-over|Title|Image \+ text|Steps|Diagram|Video|Compare)$/.test(
        node.name,
      )
    )
      off(node, /^\d+$/.test(node.name) ? `Slide ${node.name}` : node.name);
  const quiz =
    builders && tree.children(builders).find((node) => tree.base(node) === "Quiz builder");
  if (quiz) quizBuilder(tree, quiz, view.quiz, actions, elements, layout, set);
}

/** The quiz builder: the pass mark and attempts, the question types, the questions as copies of
 * the frame's question chips (the selected one drawn as the selected chip), the question and its
 * answers (a correct answer drawn as the frame's correct row) and + Question. The frame draws
 * four answer rows; + Answer and Explanation have nothing behind them yet and are switched off.
 * With no question yet, the frame's own placeholders stay. */
function quizBuilder(
  tree: ReturnType<typeof frameTree>,
  region: LayoutNode,
  view: QuizBuilderView,
  actions: StudioActions,
  elements: {
    questionText(type: CSSProperties, placeholder: string): ReactNode;
    answerText(index: number, type: CSSProperties): ReactNode;
    passMark: ReactNode;
    attempts: ReactNode;
  },
  layout: FrameLayout,
  set: (node: LayoutNode | undefined, binding: NodeBinding) => void,
) {
  const parts = tree.children(region);
  const part = (name: string) => parts.find((node) => node.name === name);
  const rows = parts.filter((node) => node.name === "Answer");
  const [correctRow, plainRow] = rows;
  // Bindings of the parts every state shares, kept by node so they can go on the frame itself
  // or into the copies of a list.
  const bound = new Map<LayoutNode, NodeBinding>();
  const bind = (node: LayoutNode | undefined, binding: NodeBinding) => {
    if (node) bound.set(node, binding);
  };
  const head = part("Head");
  for (const [name, element, text] of [
    [
      "Pass mark %",
      elements.passMark,
      view.passMark === null ? null : `Pass mark · ${view.passMark}%`,
    ],
    ["Attempts", elements.attempts, view.attempts === null ? null : `Attempts · ${view.attempts}`],
  ] as const) {
    const pill = head && tree.find(head, name).find((node) => node.text === null);
    if (!pill) continue;
    if (text === null) {
      bind(pill, {
        onClick: () => undefined,
        disabled: true,
        label: `${name} is not available yet`,
      });
      continue;
    }
    bind(pill, { element, covered: false });
    bind(tree.textIn(pill), { text });
  }
  const types = part("Question types");
  for (const chip of types ? tree.children(types) : []) {
    const name = tree.base(chip);
    const type = QUESTION_TYPES.find((item) => TYPE_CHIPS[item] === name);
    bind(
      chip,
      type
        ? {
            onClick: () => actions.questionType(type),
            disabled: !view.current?.type,
            pressed: view.current?.type === type,
            label: name,
          }
        : { onClick: () => undefined, disabled: true, label: `${name} is not available yet` },
    );
  }
  const list = part("Questions");
  const [plainChip, chosenChip] = list ? tree.children(list) : [];
  if (list && view.questions.length && plainChip && chosenChip)
    bind(list, {
      list: view.questions.map((question, index) => {
        const chip = question.selected ? chosenChip : plainChip;
        const number = tree.textIn(chip);
        return {
          key: question.key,
          template: chip.id,
          bindings: {
            [chip.id]: {
              onClick: () => actions.question(question.key),
              pressed: question.selected,
              label: `Question ${index + 1}`,
            },
            ...(number ? { [number.id]: { text: String(index + 1) } } : {}),
          },
        };
      }),
      listLayout: { direction: "row" },
      label: "Questions",
    });
  const field = part("Field · Question");
  const input = field && tree.find(field, "Input")[0];
  const inputText = input && tree.textIn(input);
  if (view.current?.type && input && inputText) {
    const type = textType(layout, inputText, input);
    const phone = layout.nodes[0].box?.[2] === 390;
    if (phone)
      Object.assign(type, {
        fontFamily: '"Plus Jakarta Sans", sans-serif',
        padding: "10px 12px",
        lineHeight: "20px",
      });
    bind(input, {
      element: elements.questionText(type, phone ? "Question · 2 lines" : "Question"),
    });
  }
  const buttons = part("Actions");
  for (const button of buttons ? tree.children(buttons) : []) {
    const label = tree.textIn(button)?.text ?? "";
    if (label === "+ Question")
      bind(button, {
        onClick: actions.addQuestion,
        disabled: view.canAdd === false || view.questions.length >= QUESTIONS,
        label: "Add question",
      });
    else
      bind(button, {
        onClick: () => undefined,
        disabled: true,
        label: `${label} is not available yet`,
      });
  }
  const answerBindings = (row: LayoutNode, index: number, correct: boolean) => {
    const [mark, text, note] = tree.children(row);
    const bindings: Record<string, NodeBinding> = {};
    if (mark)
      bindings[mark.id] = {
        onClick: () => actions.markCorrect(index),
        pressed: correct,
        label: `Answer ${index + 1} is correct`,
      };
    if (text) bindings[text.id] = { element: elements.answerText(index, textType(layout, text)) };
    if (note && !correct)
      bindings[note.id] = {
        onClick: () => undefined,
        disabled: true,
        label: "Explanation is not available yet",
      };
    return bindings;
  };
  const current = view.current;
  if (!current?.type || !correctRow || !plainRow) {
    for (const [node, binding] of bound) set(node, binding);
    return;
  }
  // The selected question: the region's parts as copies, its answers as the frame's rows.
  const shared = Object.fromEntries([...bound].map(([node, binding]) => [node.id, binding]));
  const items: NonNullable<NodeBinding["list"]> = [];
  for (const node of parts) {
    if (node.name !== "Answer") {
      items.push({ key: node.id, template: node.id, bindings: shared });
      if (node === field)
        current.answers.forEach((answer, index) => {
          const row = answer.correct ? correctRow : plainRow;
          items.push({
            key: `answer-${index}`,
            template: row.id,
            bindings: answerBindings(row, index, answer.correct),
          });
        });
    }
  }
  set(region, { list: items, listLayout: { grow: true }, label: "Quiz builder" });
}

const rgb = (style: FrameStyle | undefined) => {
  const paint = style?.fills.find((fill) => fill.type === "SOLID");
  const color = paint?.color;
  return color
    ? `rgb(${Math.round(color.r * 255)} ${Math.round(color.g * 255)} ${Math.round(color.b * 255)})`
    : undefined;
};
/** A text field's type from the frame's text layer: size, weight, line height, its colour for the
 * placeholder, and its inset in the slot it fills. */
function textType(layout: FrameLayout, text: LayoutNode, slot?: LayoutNode): CSSProperties {
  const style = layout.styles[text.style];
  const height = style?.lineHeight;
  return {
    fontSize: style?.fontSize,
    fontWeight: style?.fontWeight,
    lineHeight: height?.unit === "PERCENT" && height.value ? height.value / 100 : undefined,
    ["--placeholder" as string]: rgb(style),
    padding:
      slot?.box && text.box
        ? `${text.box[1] - slot.box[1]}px ${text.box[0] - slot.box[0]}px`
        : undefined,
  };
}

/** The slide builder: the lesson's slides as copies of the frame's slide tiles, + Slide, the
 * layout chips, and the selected slide's slots (text fields and its image). With no slides yet,
 * the frame's own placeholder tiles and canvas stay. */
function slideBuilder(
  tree: ReturnType<typeof frameTree>,
  region: LayoutNode,
  view: SlideBuilderView,
  actions: StudioActions,
  elements: {
    slideText(label: string, type: CSSProperties): ReactNode;
  },
  layout: FrameLayout,
  set: (node: LayoutNode | undefined, binding: NodeBinding) => void,
) {
  const list = tree.find(region, "Slide list")[0];
  if (list) {
    const items = tree.children(list);
    const plus = items.find((node) => tree.base(node) === "+ Slide");
    const tiles = items.filter((node) => node.text === null && /^\d+$/.test(tree.base(node)));
    // The frame draws the selected slide as its second tile.
    const [plain, chosen] = tiles;
    const add = { onClick: actions.addSlide, label: "Add slide" };
    if (!view.slides.length || !plain || !chosen) set(plus, add);
    else
      set(list, {
        list: [
          ...view.slides.map((slide, index) => {
            const tile = slide.selected ? chosen : plain;
            const number = tree.textIn(tile);
            return {
              key: slide.key,
              template: tile.id,
              bindings: {
                [tile.id]: {
                  onClick: () => actions.slide(slide.key),
                  pressed: slide.selected,
                  label: `Slide ${index + 1}`,
                },
                ...(number ? { [number.id]: { text: String(index + 1) } } : {}),
              },
            };
          }),
          ...(plus ? [{ key: "add", template: plus.id, bindings: { [plus.id]: add } }] : []),
        ],
        label: "Slides",
      });
  }
  const chips = tree.find(region, "Layouts")[0];
  for (const chip of chips ? tree.children(chips) : []) {
    const name = tree.base(chip);
    const option = LAYOUTS.find((item) => LAYOUT_CHIPS[item] === name);
    set(
      chip,
      option
        ? {
            onClick: () => actions.layout(option),
            disabled: !view.layout,
            pressed: view.layout === option,
            label: `${name} layout`,
          }
        : {
            onClick: () => undefined,
            disabled: true,
            label: `${name} slides are not available yet`,
          },
    );
  }
  if (!view.layout) return;
  const canvas = tree.find(region, "16:9 slide canvas")[0];
  if (!canvas) return;
  const image = (node: LayoutNode | undefined) =>
    set(node, {
      onClick: actions.openImage,
      label: "Slide image",
      ...(view.image ? { image: { ...view.image, fit: "contain" } } : {}),
    });
  if (view.layout === "diagram") image(canvas);
  for (const slot of tree.children(canvas)) {
    const name = tree.base(slot);
    if (name === "Image slot") image(slot);
    const label = name.replace(/ slot$/, "");
    const text = tree.textIn(slot);
    if (textSlots(view.layout).includes(label) && text)
      set(slot, {
        element: elements.slideText(label, textType(layout, text, slot)),
        covered: true,
      });
  }
}

/** Sections and lessons of the course as list items over a frame's outline: a copy of the
 * frame's section header per section, then a copy of the frame's row for each lesson's kind,
 * then the frame's add menu. */
function outlineItems(
  tree: ReturnType<typeof frameTree>,
  container: LayoutNode,
  rowBase: string,
  view: StudioView,
  elements: {
    addButton(label: string, kind: string | null): ReactNode;
    row(lesson: StudioLesson): ReactNode;
  },
): NonNullable<NodeBinding["list"]> {
  const children = tree.children(container);
  const section = children.find((node) => tree.base(node) === "Section");
  const rows = children.filter((node) => tree.base(node) === rowBase);
  const menu = children.find((node) => tree.base(node) === "+ Add lesson menu");
  const items: NonNullable<NodeBinding["list"]> = [];
  const rowFor = (kind: string) =>
    rows.find(
      (row) =>
        kindOf(texts(tree, row)[1]?.text ?? "") === (kind === "download" ? "document" : kind),
    ) ?? rows[0];
  const lessonItem = (lesson: StudioLesson) => {
    const row = rowFor(lesson.kind);
    if (!row) return;
    const [name, length] = texts(tree, row);
    items.push({
      key: lesson.id,
      template: row.id,
      bindings: {
        [row.id]: { element: elements.row(lesson), covered: false, pressed: lesson.selected },
        ...(name ? { [name.id]: courseText(lesson.title) } : {}),
        ...(length ? { [length.id]: { text: lesson.length } } : {}),
      },
    });
  };
  for (const lesson of view.lessons.filter(
    (item) => !item.sectionId || !view.sections.some((s) => s.id === item.sectionId),
  ))
    lessonItem(lesson);
  for (const group of view.sections) {
    if (section) {
      const label = texts(tree, section).find((node) => tree.base(node) === "Section title");
      items.push({
        key: `section-${group.id}`,
        template: section.id,
        // A long section name may use the width of its row before it ends in an ellipsis.
        bindings: label
          ? {
              [label.id]: {
                ...courseText(group.title),
                heading: "h3",
                widen:
                  (container.box?.[2] ?? 0) - ((label.box?.[0] ?? 0) - (container.box?.[0] ?? 0)),
              },
            }
          : {},
      });
    }
    for (const lesson of view.lessons.filter((item) => item.sectionId === group.id))
      lessonItem(lesson);
  }
  if (menu) {
    const controls: Record<string, NodeBinding> = {};
    for (const option of texts(tree, menu)) {
      if (option.text === "+ Add") continue;
      controls[option.id] = {
        element: elements.addButton(option.text ?? "", ADD[option.text ?? ""] ?? null),
      };
    }
    items.push({ key: "add", template: menu.id, bindings: controls });
  }
  return items;
}
export type StudioHomeView = { working: boolean };
export type StudioHomeActions = { create(): void };

/** The route frame: choose a course to open it in the tabbed editor, or create one. */
export function studioHomeBindings(
  layouts: RouteLayouts,
  view: StudioHomeView,
  actions: StudioHomeActions,
  elements: { course: ReactNode },
): DeviceBindings {
  return bindDevices(layouts, (tree, set) => {
    const section = tree.section("Courses & lessons");
    if (section) {
      const children = tree.children(section);
      const at = children.findIndex((node) => node.text === "Course");
      const input = children.slice(at + 1).find((node) => tree.base(node) === "Input");
      if (at >= 0 && input) set(input, { element: elements.course });
      const create = tree
        .find(section, "Button")
        .find((item) => texts(tree, item)[0]?.text === "Create course");
      if (create)
        set(create, { onClick: actions.create, disabled: view.working, label: "Create course" });
    }
    const footer = tree.section("Footer");
    const line = footer && texts(tree, footer)[0];
    if (line?.text) set(line, { links: linkLine(line.text, footerRoutes) });
  });
}
