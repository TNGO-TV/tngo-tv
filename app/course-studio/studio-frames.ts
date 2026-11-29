import type { ReactNode } from "react";
import type {
  Device,
  DeviceBindings,
  LayoutNode,
  NodeBinding,
  RouteLayouts,
} from "../figma-layouts/figma-layout-view";
import { bindDevices, frameTree, linkLine } from "../figma-layouts/bind";
import { footerRoutes } from "../figma-layouts/footer";

/** Course Studio's approved lesson-editing frames (docs/figma/page-map.json h5pStates). The
 * route's own frame is the course set-up page (courses, outline, lesson, pricing). */
export const STUDIO_STATES = [
  "slides",
  "quiz",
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

export function studioState(kind: string | undefined, session: EditorSession): StudioState {
  if (session.state === "closed") return "sessionClosed";
  if (session.state === "revoked") return "ownershipRevoked";
  if (session.state === "conflict") return "saveConflict";
  if (session.upload !== "none") return "imageUpload";
  return kind === "quiz" ? "quiz" : kind === "video" ? "interactiveVideo" : "slides";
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

const courseText = (text: string) => ({ text, cmsText: true });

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
  owner: boolean;
  working: boolean;
  tab: string;
  firstLessonFree: boolean;
  signInRequired: boolean;
  selectedFree: boolean | null;
  previewHref: string | null;
  sections: Array<{ id: string; title: string }>;
  lessons: StudioLesson[];
  session: EditorSession;
};
export type StudioActions = {
  tab(name: string): void;
  select(id: string): void;
  publish(): void;
  add(kind: string): void;
  firstFree(): void;
  markFree(): void;
  signIn(): void;
  dismissUpload(): void;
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
    inspector: ReactNode;
    builders: ReactNode;
  },
): DeviceBindings {
  return bindDevices(layouts, (tree, set) => {
    const top = tree.section("Top bar");
    if (top) {
      set(tree.find(top, "Icon/ChevronLeft")[0], {
        onClick: () => actions.tab("Outline"),
        label: "Course set-up",
      });
      set(
        texts(tree, top).find((node) => node.text?.startsWith("·")),
        courseText(`·  ${view.courseTitle}`),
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
            disabled: !view.owner || view.working,
            label: view.published ? "Unpublish course" : "Publish course",
          });
          set(label, { text: view.published ? "Unpublish" : "Publish" });
        }
      }
    }

    // Course outline: the frame's own title, free-access controls, section and lesson rows, and
    // add menu, as one scrolling list so every lesson of the course is reachable.
    const outline = tree.section("Outline editor");
    if (outline) {
      const children = tree.children(outline);
      const title = children.find((node) => tree.base(node) === "Course outline");
      const free = children.find((node) => tree.base(node) === "Free access");
      const section = children.find((node) => tree.base(node) === "Section");
      const rows = children.filter((node) => tree.base(node) === "Lesson row");
      const menu = children.find((node) => tree.base(node) === "+ Add lesson menu");
      const items: NonNullable<NodeBinding["list"]> = [];
      if (title) items.push({ key: "title", template: title.id });
      if (free) {
        const controls: Record<string, NodeBinding> = {};
        const named = (name: string) =>
          tree.descendants(free).find((node) => node.text === null && tree.base(node) === name);
        const upload = named("Upload");
        if (upload) controls[upload.id] = { element: elements.intro };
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
        items.push({ key: "free", template: free.id, bindings: controls });
      }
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
            [row.id]: {
              onClick: () => actions.select(lesson.id),
              pressed: lesson.selected,
              label: lesson.title,
            },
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
            bindings: label ? { [label.id]: { ...courseText(group.title), heading: "h3" } } : {},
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
      set(outline, { list: items, label: "Course outline" });
    }

    // Session states reported by the editor.
    for (const node of tree
      .descendants(tree.root)
      .filter((item) => item.text === null && /^H5P state \/ studio\./.test(item.name))) {
      const [message] = texts(tree, node);
      if (node.name.endsWith("imageUpload")) {
        const pick = (name: string) =>
          tree.descendants(node).find((item) => tree.base(item) === name);
        set(pick("Image"), {
          text:
            view.session.upload === "started"
              ? "Uploading image"
              : view.session.upload === "failed"
                ? "Image upload failed"
                : "Image uploaded",
        });
        set(pick("Alternative text"), {
          text: "Add the image's alternative text in the slide's image field.",
        });
        set(pick("SlotMedia / Image 16:9"), { covered: true });
        const add = pick("Add"),
          done = pick("Done");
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
    }
    const inspector = tree.section("Inspector");
    if (inspector) set(inspector, { element: elements.inspector });
    const builders = tree.section("Builders");
    if (builders) set(builders, { element: elements.builders });
  });
}

export type StudioHomeView = {
  hasCourse: boolean;
  working: boolean;
  lessonSelected: boolean;
  rows: Array<{ id: string; text: string }>;
};
export type StudioHomeActions = {
  create(): void;
  saveDraft(): void;
  addSection(): void;
  addLesson(): void;
  savePrice(): void;
};

/** The route frame: choose or create a course, its outline, the selected lesson and pricing. */
export function studioHomeBindings(
  layouts: RouteLayouts,
  view: StudioHomeView,
  actions: StudioHomeActions,
  elements: {
    course: ReactNode;
    title: ReactNode;
    type: ReactNode;
    intro: ReactNode;
    media: ReactNode;
    price: ReactNode;
    paywall: ReactNode;
    row(id: string, text: string): ReactNode;
  },
): DeviceBindings {
  return bindDevices(layouts, (tree, set) => {
    const field = (sectionName: string, label: string, element: ReactNode) => {
      const section = tree.section(sectionName);
      if (!section) return;
      const children = tree.children(section);
      const at = children.findIndex((node) => node.text === label);
      const input = children.slice(at + 1).find((node) => tree.base(node) === "Input");
      if (at >= 0 && input) set(input, { element });
    };
    const button = (sectionName: string, label: string, binding: NodeBinding) => {
      const section = tree.section(sectionName);
      const node =
        section &&
        tree.find(section, "Button").find((item) => texts(tree, item)[0]?.text === label);
      if (node) set(node, { label, ...binding });
    };
    field("Courses & lessons", "Course", elements.course);
    button("Courses & lessons", "Create course", {
      onClick: actions.create,
      disabled: view.working,
    });
    button("Courses & lessons", "Save draft", {
      onClick: actions.saveDraft,
      disabled: view.working || !view.lessonSelected,
      label: "Save lesson title",
    });
    const outline = tree.section("Outline builder");
    const table = outline && tree.find(outline, "Data table")[0];
    if (table) {
      const template = tree.children(table).find((node) => /^Record placeholder/.test(node.name));
      if (template) {
        const line = texts(tree, template)[0];
        const list: NonNullable<NodeBinding["list"]> = tree
          .children(table)
          .filter((node) => node.text !== null)
          .map((node) => ({ key: "head", template: node.id }));
        for (const row of view.rows)
          list.push({
            key: row.id,
            template: template.id,
            bindings: line ? { [line.id]: { element: elements.row(row.id, row.text) } } : {},
          });
        set(table, { list, label: "Course outline" });
      }
    }
    button("Outline builder", "Add section", {
      onClick: actions.addSection,
      disabled: view.working || !view.hasCourse,
    });
    button("Outline builder", "Add lesson", {
      onClick: actions.addLesson,
      disabled: view.working || !view.hasCourse,
    });
    field("Lesson editor", "Lesson title", elements.title);
    field("Lesson editor", "Lesson type", elements.type);
    field("Lesson editor", "Intro · maximum 2 minutes", elements.intro);
    const editor = tree.section("Lesson editor");
    const film = editor && tree.children(editor).find((node) => /^Film/.test(node.name));
    if (film) set(film, { anchor: "lesson-media-tools", element: elements.media });
    field("Pricing & sales", "Price", elements.price);
    field("Pricing & sales", "Paywall", elements.paywall);
    const pricing = tree.section("Pricing & sales");
    const submit = pricing && tree.find(pricing, "Button")[0];
    if (submit) {
      set(submit, {
        onClick: actions.savePrice,
        disabled: view.working || !view.hasCourse,
        label: "Save price",
      });
      set(texts(tree, submit)[0], { text: "Save price" });
    }
    const footer = tree.section("Footer");
    const line = footer && texts(tree, footer)[0];
    if (line?.text) set(line, { links: linkLine(line.text, footerRoutes) });
  });
}
