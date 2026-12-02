import CourseWorkspace from "./course-workspace";
import type { RouteLayouts } from "../figma-layouts/figma-layout-view";
import homeFrames from "../figma-layouts/data/course-studio.json";
export default async function CourseStudioPage({
  searchParams,
}: {
  searchParams: Promise<{ course?: string; lesson?: string; tab?: string }>;
}) {
  const params = await searchParams;
  // Only stable course IDs are accepted; anything else opens the studio without a selection.
  const initialCourseId =
    typeof params.course === "string" &&
    params.course.length <= 200 &&
    /^[A-Za-z0-9][A-Za-z0-9_.:-]*$/.test(params.course)
      ? params.course
      : "";
  // ?lesson= opens that lesson in the lesson editor.
  const initialLessonId =
    typeof params.lesson === "string" && /^[A-Za-z0-9_-]{1,100}$/.test(params.lesson)
      ? params.lesson
      : "";
  // ?tab= opens a tab of the course: outline, editor, pricing, students or analytics.
  const initialTab =
    {
      outline: "Outline",
      editor: "Lesson editor",
      pricing: "Pricing",
      students: "Students",
      analytics: "Analytics",
    }[String(params.tab)] ?? "";
  return (
    <CourseWorkspace
      initialCourseId={initialCourseId}
      initialLessonId={initialLessonId}
      initialTab={initialTab}
      homeFrames={homeFrames as unknown as RouteLayouts}
    />
  );
}
