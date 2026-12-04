import { notFound } from "next/navigation";
import { bindDevices } from "../../../../../figma-layouts/bind";
import { bindFooter } from "../../../../../figma-layouts/footer";
import {
  FigmaLayoutView,
  type Device,
  type RouteLayouts,
} from "../../../../../figma-layouts/figma-layout-view";
import data from "../../../../../figma-layouts/data/academy--courses--_slug--preview--_lessonId.json";
import { formatLessonDuration, humanize } from "../../../../academy-components";
import "./preview.css";
import { getPublishedAcademyCourse } from "../../../../../../lib/server/academy-source";
import { requireCustomerUser } from "../../../../../customer-auth";
import { PreviewContent } from "./preview-content";
import { CourseVideo } from "../../../../course-video";

export default async function PreviewLesson({
  params,
}: {
  params: Promise<{ slug: string; lessonId: string }>;
}) {
  const { slug, lessonId } = await params;
  const course = await getPublishedAcademyCourse(slug);
  const lesson = course?.modules
    .flatMap((module) => module.lessons)
    .find((item) => item.id === lessonId && item.previewAvailable);
  if (!course || !lesson) notFound();
  if (!lesson.isIntro && lesson.requiresSignIn)
    await requireCustomerUser(
      `/academy/courses/${encodeURIComponent(slug)}/preview/${encodeURIComponent(lessonId)}`,
    );
  const frame = data as unknown as RouteLayouts;
  const coursePath = `/academy/courses/${encodeURIComponent(course.slug)}`;
  const endpoint = `/api/academy/courses/${encodeURIComponent(course.id)}/preview/${encodeURIComponent(lesson.id)}`;
  const outline = [...course.modules]
    .sort((a, b) => a.position - b.position)
    .flatMap((module) => [...module.lessons].sort((a, b) => a.position - b.position));
  const players: Partial<Record<Device, string>> = {};
  const bindings = bindDevices(frame, (tree, set, device) => {
    const content = tree.section("Content")!;
    set(tree.textNamed(content, "Course title"), {
      text: course.title,
      heading: "h1",
      cmsText: true,
      grow: true,
    });
    const preview = tree.section("Free lesson preview")!;
    const media = tree.children(preview).find((node) => node.text === null)!;
    players[device] = media.id;
    set(media, { covered: true });
    const table = tree.section("Data table")!;
    const rows = tree.children(table).filter((node) => node.text === null);
    const rowText = (item: (typeof outline)[number]) =>
      [item.title, humanize(item.lessonType), formatLessonDuration(item.durationMs)]
        .filter(Boolean)
        .join("  /  ");
    const rowBindings = (row: (typeof rows)[number], item: (typeof outline)[number]) => {
      const label = tree.textIn(row)!;
      return {
        [label.id]: { text: rowText(item), cmsText: true },
        [row.id]: item.previewAvailable
          ? { href: coursePath + "/preview/" + encodeURIComponent(item.id), label: item.title }
          : {},
      };
    };
    if (outline.length <= rows.length) {
      for (const emptyRow of rows.slice(outline.length)) set(tree.textIn(emptyRow), { text: "" });
      outline.forEach((item, index) => {
        for (const [id, binding] of Object.entries(rowBindings(rows[index], item)))
          set(tree.byId.get(id), binding);
      });
    } else {
      const template = rows[0],
        header = tree.children(table)[0];
      set(table, {
        listLayout: { grow: true },
        list: [
          { key: "header", template: header.id },
          ...outline.map((item) => ({
            key: item.id,
            template: template.id,
            bindings: rowBindings(template, item),
          })),
        ],
      });
    }
    const actions = tree.section("Course")!;
    for (const node of tree.descendants(actions)) {
      if (!node.parent) continue;
      if (node.text === "View course")
        set(tree.byId.get(node.parent), { href: coursePath, label: "View course" });
      if (node.text === "Start free lesson")
        set(tree.byId.get(node.parent), { href: "#lesson-preview", label: "Start free lesson" });
    }
    bindFooter(tree, set);
  });
  const player =
    lesson.lessonType === "video" ? (
      <CourseVideo title={lesson.title} viewEndpoint={endpoint + "/view"} endpoint={endpoint} />
    ) : (
      <PreviewContent
        key={endpoint}
        courseId={course.id}
        lessonId={lesson.id}
        lessonType={lesson.lessonType}
        title={lesson.title}
      />
    );
  return (
    <FigmaLayoutView
      layouts={frame}
      bindings={bindings}
      overlay={{
        nodes: players,
        place: "rendered-slot",
        element: (
          <div
            id="lesson-preview"
            tabIndex={-1}
            className="courseLessonPreview"
            aria-label={lesson.title}
          >
            {player}
          </div>
        ),
        label: lesson.title,
      }}
    />
  );
}
