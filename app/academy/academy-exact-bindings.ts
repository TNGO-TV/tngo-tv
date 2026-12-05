import type { PublishedAcademyCourse } from "../../lib/server/academy-public";
import { academyChannels, academyChannelPath } from "../../lib/domain/academy-layout";
import type { CourseFilters } from "../../lib/domain/academy-catalogue";
import type { LayoutNode, NodeBinding, RouteLayouts } from "../figma-layouts/figma-layout-view";
import { bindDevices, frameTree, linkLine } from "../figma-layouts/bind";
import { formatCourseDuration, humanize } from "./academy-components";
import { formatCoursePrice } from "./_ui/media";

type Tree = ReturnType<typeof frameTree>;
type Set = (node: LayoutNode | undefined, binding: NodeBinding) => void;
export const footerRoutes = {
  "TNGO TV": "/",
  Legal: "/legal",
  "Your account": "/account",
  Terms: "/legal/terms",
  Privacy: "/legal/privacy",
  Contact: "/advertise",
};

function courseText(text: string) {
  return { text, cmsText: true };
}

/** One published D1 course on a Foundations Course card. Fields without a source value keep
 * the frame's placeholder text. */
export function bindCourseCard(
  tree: Tree,
  set: Set,
  card: LayoutNode,
  course: PublishedAcademyCourse,
) {
  set(card, { href: `/academy/courses/${encodeURIComponent(course.slug)}`, label: course.title });
  set(tree.textNamed(card, "Title"), courseText(course.title));
  if (course.instructorName)
    set(tree.textNamed(card, "Instructor"), courseText(course.instructorName));
  const facts = [
    course.level && humanize(course.level),
    course.lessonCount > 0 && `${course.lessonCount} lessons`,
    formatCourseDuration(course.estimatedDurationMinutes),
  ]
    .filter(Boolean)
    .join(" · ");
  if (facts) set(tree.textNamed(card, "Meta"), courseText(facts));
  const price = formatCoursePrice(course);
  if (price) set(tree.textNamed(card, "Price"), courseText(price));
  if (course.coverUrl)
    set(tree.find(card, "Media")[0], { image: { src: course.coverUrl, alt: "" } });
}

export function bindFooter(tree: Tree, set: Set) {
  for (const footer of tree.sections("Footer")) {
    const line = tree.textIn(footer);
    if (line?.text) set(line, { links: linkLine(line.text, footerRoutes) });
  }
}

/** Published D1 courses fill the frame's Course card slots in order. Empty slots keep the
 * frame's placeholder text and media; nothing is hidden when there are no courses. */
export function academyHomeBindings(layouts: RouteLayouts, courses: PublishedAcademyCourse[]) {
  return bindDevices(layouts, (tree, set) => {
    const fill = (sectionName: string, items: PublishedAcademyCourse[]) => {
      const section = tree.section(sectionName);
      if (section)
        tree.find(section, "Course card").forEach((card, index) => {
          if (items[index]) bindCourseCard(tree, set, card, items[index]);
        });
    };
    fill("Course catalogue", courses);
    fill(
      "Skills and training",
      courses.filter((course) => course.academyChannelSlug === "skills-and-training"),
    );
    const catalogue = tree.section("Course catalogue");
    if (catalogue)
      set(tree.find(catalogue, "Input")[0], {
        input: { name: "q", type: "search", label: "Search courses", action: "/search" },
      });
    bindFooter(tree, set);
  });
}

const filterOptions: Record<keyof CourseFilters, Array<{ value: string; label: string }>> = {
  level: [
    { value: "", label: "All levels" },
    { value: "beginner", label: "Beginner" },
    { value: "intermediate", label: "Intermediate" },
    { value: "advanced", label: "Advanced" },
  ],
  length: [
    { value: "", label: "Any length" },
    { value: "short", label: "Under 1 hour" },
    { value: "medium", label: "1–3 hours" },
    { value: "long", label: "Over 3 hours" },
  ],
  price: [
    { value: "", label: "All prices" },
    { value: "free", label: "Free" },
    { value: "paid", label: "Paid" },
  ],
};

/** Academy channel catalogue (Course catalogue frames): channel chips link to each channel,
 * the Level / Length / Price chips filter the channel's courses, and course cards fill in order. */
export function academyChannelBindings(
  layouts: RouteLayouts,
  courses: PublishedAcademyCourse[],
  filters: CourseFilters,
  levels: string[],
) {
  const options = {
    ...filterOptions,
    level: [
      { value: "", label: "All levels" },
      ...levels.map((level) => ({ value: level, label: humanize(level) })),
    ],
  };
  return bindDevices(layouts, (tree, set) => {
    for (const chip of tree.find(tree.root, "Channel")) {
      const name = tree.textIn(chip)?.text;
      const channel = academyChannels.find(
        (item) => item.name.toLowerCase() === name?.toLowerCase(),
      );
      if (channel) set(chip, { href: academyChannelPath(channel.slug) });
    }
    const filterNodes: Array<[string, keyof CourseFilters, string]> = [
      ["Level", "level", "Level"],
      ["Length", "length", "Length"],
      ["Price", "price", "Price"],
    ];
    for (const [name, key, label] of filterNodes)
      for (const chip of tree.find(tree.root, name)) {
        const keep = Object.fromEntries(
          Object.entries(filters).filter(([other, value]) => other !== key && value),
        ) as Record<string, string>;
        set(chip, {
          select: { name: key, label, value: filters[key] ?? "", options: options[key], keep },
        });
      }
    tree.find(tree.root, "Course card").forEach((card, index) => {
      if (courses[index]) bindCourseCard(tree, set, card, courses[index]);
    });
    bindFooter(tree, set);
  });
}
