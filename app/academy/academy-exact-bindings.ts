import type { PublishedAcademyCourse } from "../../lib/server/academy-public";
import type { RouteLayouts } from "../figma-layouts/figma-layout-view";
import { bindDevices, linkLine } from "../figma-layouts/bind";
import { formatCourseDuration, humanize } from "./academy-components";
import { formatCoursePrice } from "./_ui/media";

const footerRoutes = { "TNGO TV": "/", Legal: "/legal", "Your account": "/account" };

/** Published D1 courses fill the frame's Course card slots in order. Empty slots keep the
 * frame's placeholder text and media; nothing is hidden when there are no courses. */
export function academyHomeBindings(layouts: RouteLayouts, courses: PublishedAcademyCourse[]) {
  return bindDevices(layouts, (tree, set) => {
    const fill = (sectionName: string, items: PublishedAcademyCourse[]) => {
      const section = tree.section(sectionName);
      if (!section) return;
      tree.find(section, "Course card").forEach((card, index) => {
        const course = items[index];
        if (!course) return;
        set(card, { href: `/academy/courses/${encodeURIComponent(course.slug)}`, label: course.title });
        set(tree.textNamed(card, "Title"), { text: course.title });
        if (course.instructorName) set(tree.textNamed(card, "Instructor"), { text: course.instructorName });
        const facts = [course.level && humanize(course.level), course.lessonCount > 0 && `${course.lessonCount} lessons`, formatCourseDuration(course.estimatedDurationMinutes)].filter(Boolean).join(" · ");
        if (facts) set(tree.textNamed(card, "Meta"), { text: facts });
        const price = formatCoursePrice(course);
        if (price) set(tree.textNamed(card, "Price"), { text: price });
        if (course.coverUrl) set(tree.find(card, "Media")[0], { image: { src: course.coverUrl, alt: "" } });
      });
    };
    fill("Course catalogue", courses);
    fill("Skills and training", courses.filter(course => course.academyChannelSlug === "skills-and-training"));
    const catalogue = tree.section("Course catalogue");
    if (catalogue) set(tree.find(catalogue, "Input")[0], { input: { name: "q", type: "search", label: "Search courses", action: "/search" } });
    const footer = tree.section("Footer");
    const line = footer && tree.descendants(footer).find(node => node.text !== null);
    if (line?.text) set(line, { links: linkLine(line.text, footerRoutes) });
  });
}
