import type { LearnerAcademyCourse } from "../../../lib/server/academy-public";
import { bindDevices } from "../../figma-layouts/bind";
import { FigmaLayoutView, type RouteLayouts } from "../../figma-layouts/figma-layout-view";
import data from "../../figma-layouts/data/academy--library.json";
import { formatCourseDuration, humanize } from "../academy-components";
import { bindFooter } from "../academy-exact-bindings";

const layouts = data as unknown as RouteLayouts;
type Certificate = { id: string; title: string; issuedAt: string };

export function LibraryFrame({
  courses,
  certificates,
}: {
  courses: LearnerAcademyCourse[];
  certificates: Certificate[];
}) {
  const bindings = bindDevices(layouts, (tree, set) => {
    tree.sections("Enrolled course").forEach((slot, index) => {
      const course = courses[index];
      if (!course) return;
      const card = tree.find(slot, "Course card")[0];
      const content = (text: string) => ({ text, cmsText: true });
      set(card, {
        href: `/academy/courses/${encodeURIComponent(course.slug)}`,
        label: course.title,
      });
      set(tree.textNamed(card, "Course title"), content(course.title));
      if (course.instructorName)
        set(tree.textNamed(card, "Instructor"), content(course.instructorName));
      if (course.coverUrl)
        set(tree.find(card, "Media")[0], { image: { src: course.coverUrl, alt: "" } });
      const facts = [
        course.level && humanize(course.level),
        course.lessonCount > 0 && `${course.lessonCount} lessons`,
        formatCourseDuration(course.estimatedDurationMinutes),
      ]
        .filter(Boolean)
        .join(" · ");
      if (facts) set(tree.textNamed(card, "Level / Lessons / Hours"), content(facts));
      const progress = Math.min(100, Math.max(0, Math.round(course.progressPercent)));
      set(tree.textNamed(slot, "Progress"), { text: `Progress · ${progress}%` });
      set(tree.find(slot, "Progress track")[0], {
        meter: { value: progress, label: `${course.title} progress` },
      });
      set(tree.find(slot, "Continue")[0], {
        href: `/academy/learn/${encodeURIComponent(course.id)}`,
        label: `Continue ${course.title}`,
      });
    });
    tree.sections("Certificate").forEach((slot, index) => {
      const certificate = certificates[index];
      if (!certificate) return;
      const title = { text: certificate.title, cmsText: true };
      set(tree.textNamed(slot, "Course"), title);
      set(tree.textNamed(slot, "Issued"), { text: certificate.issuedAt.slice(0, 10) });
      set(tree.find(slot, "Download")[0], {
        href: `/academy/certificates/${encodeURIComponent(certificate.id)}`,
        label: `Certificate for ${certificate.title}`,
      });
    });
    bindFooter(tree, set);
  });
  return <FigmaLayoutView layouts={layouts} bindings={bindings} />;
}
