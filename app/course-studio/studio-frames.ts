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

/** Course Studio's tabbed frames for an open course (docs/figma/page-map.json h5pStates). The
 * route's own frame is the set-up page: choose or create a course. */
export const STUDIO_STATES = [
  "outline",
  "pricing",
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

export function studioState(
  kind: string | undefined,
  session: EditorSession,
  tab = "Lesson editor",
): StudioState {
  if (tab === "Outline") return "outline";
  if (tab === "Pricing") return "pricing";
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
    inspector: ReactNode;
    builders: ReactNode;
    sectionTitle: ReactNode;
    lessonTitle: ReactNode;
    price: ReactNode;
  },
): DeviceBindings {
  return bindDevices(layouts, (tree, set) => {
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
            disabled: !view.owner || view.working,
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

const courseText = (text: string) => ({ text, cmsText: true });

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
