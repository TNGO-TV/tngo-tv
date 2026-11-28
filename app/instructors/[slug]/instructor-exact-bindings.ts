import type { PublishedAcademyCourse } from "../../../lib/server/academy-public";
import type { RouteLayouts } from "../../figma-layouts/figma-layout-view";
import { bindDevices } from "../../figma-layouts/bind";
import { bindCourseCard, bindFooter } from "../../academy/academy-exact-bindings";

/** /instructors/[slug]: name, headline, Book instructor and the instructor's published courses
 * (one frame card per course; the column grows with the list). */
export function instructorBindings(
  layouts: RouteLayouts,
  profile: {
    slug: string;
    displayName: string;
    headline: string;
    courses: PublishedAcademyCourse[];
  },
) {
  return bindDevices(layouts, (tree, set) => {
    bindFooter(tree, set);
    const content = tree.section("Content") ?? tree.root;
    set(
      tree
        .children(content)
        .find((node) => node.text !== null && tree.base(node) === "Instructor name"),
      { text: profile.displayName, heading: "h1", grow: true },
    );
    const card = tree.section("Instructor profile");
    if (card) {
      set(tree.textNamed(card, "Biography"), { text: profile.headline || "", grow: true });
      set(tree.find(card, "Button")[0], {
        href: `/instructors/book?instructor=${encodeURIComponent(profile.slug)}`,
        label: `Book ${profile.displayName}`,
      });
    }
    const section = tree.section("Courses");
    const template = section && tree.find(section, "Course card")[0];
    const holder = template && tree.byId.get(template.parent ?? "");
    if (!holder || !template || !profile.courses.length) return;
    // Each course reuses the frame's card; bindings are collected per copy.
    const list = profile.courses.map((course) => {
      const bindings: Record<string, object> = {};
      bindCourseCard(
        tree,
        (node, binding) => {
          if (node) bindings[node.id] = { ...bindings[node.id], ...binding };
        },
        template,
        course,
      );
      return { key: course.slug, template: template.id, bindings };
    });
    set(holder, { list, listLayout: { direction: "column", grow: true } });
  });
}
