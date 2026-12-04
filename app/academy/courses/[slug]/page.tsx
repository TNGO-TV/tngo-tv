import type { Metadata } from "next";
import "../../_ui/tiles.css";
import Link from "next/link";
import { notFound } from "next/navigation";
import { academyChannelBySlug, academyChannelPath } from "../../../../lib/domain/academy-layout";
import { getPublishedAcademyCourse } from "../published-course";
import { listPublishedAcademyCourses } from "../../../../lib/server/academy-source";
import { getAcademyCourseAccess } from "../../../../lib/server/academy-course-access";
import { getCustomerUser } from "../../../customer-auth";
import { formatCourseDuration, formatLessonDuration, humanize } from "../../academy-components";
import { CourseVideo } from "../../course-video";
import { AcademyCoursePaywall } from "../../course-paywall";
import { bindCourseCard, bindFooter } from "../../academy-exact-bindings";
import { bindDevices } from "../../../figma-layouts/bind";
import {
  FigmaLayoutView,
  type LayoutNode,
  type NodeBinding,
  type RouteLayouts,
} from "../../../figma-layouts/figma-layout-view";
import { formatCoursePrice } from "../../_ui/media";
import data from "../../../figma-layouts/data/academy--courses--_slug.json";
import "./detail.css";
import { ExpandCourseSections } from "./expand-course-sections";

export const dynamic = "force-dynamic";

type CoursePageProps = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: CoursePageProps): Promise<Metadata> {
  const { slug } = await params;
  const course = await getPublishedAcademyCourse(slug);
  if (!course) return { title: "Academy | TNGO TV" };
  return {
    title: course.title + " | TNGO Academy",
    description: course.shortDescription || undefined,
  };
}

export default async function AcademyCoursePage({ params }: CoursePageProps) {
  const { slug } = await params;
  const [course, user] = await Promise.all([getPublishedAcademyCourse(slug), getCustomerUser()]);
  if (!course) notFound();
  const [access, channelCourses] = await Promise.all([
    user ? getAcademyCourseAccess(course.id, user.accountUserId, user.email) : null,
    listPublishedAcademyCourses(course.academyChannelSlug),
  ]);
  const duration = formatCourseDuration(course.estimatedDurationMinutes);
  const description = course.description.trim() || course.shortDescription.trim();
  const orderedModules = [...course.modules].sort((a, b) => a.position - b.position);
  const modules = orderedModules.map((module) => ({
    ...module,
    lessons: [...module.lessons].sort((a, b) => a.position - b.position),
  }));
  const channelPath = academyChannelBySlug(course.academyChannelSlug)
    ? academyChannelPath(course.academyChannelSlug)
    : "/academy";
  const facts = [
    course.level ? humanize(course.level) : null,
    course.lessonCount > 0
      ? `${course.lessonCount} lesson${course.lessonCount === 1 ? "" : "s"}`
      : null,
    duration,
  ].filter(Boolean);
  const allLessons = modules.flatMap((module) => module.lessons);
  const quizCount = allLessons.filter((lesson) => lesson.lessonType === "quiz").length;
  const videos = allLessons.filter((lesson) => lesson.lessonType === "video");
  const videoDuration =
    videos.length && videos.every((lesson) => (lesson.durationMs ?? 0) > 0)
      ? formatLessonDuration(videos.reduce((sum, lesson) => sum + (lesson.durationMs ?? 0), 0))
      : null;
  const intro = allLessons.find((lesson) => lesson.isIntro);
  const firstLesson = allLessons.find((lesson) => !lesson.isIntro);
  const previewHref = (lessonId: string) =>
    `/academy/courses/${encodeURIComponent(course.slug)}/preview/${encodeURIComponent(lessonId)}`;
  const lessonAction = access ? "Open" : course.accessModel === "free" ? "Join" : "Unlock";
  const lessonHref = (lesson: (typeof allLessons)[number]) =>
    access
      ? `/academy/learn/${encodeURIComponent(course.id)}?lesson=${encodeURIComponent(lesson.id)}`
      : lesson.previewAvailable
        ? previewHref(lesson.id)
        : "#course-access";
  const related = channelCourses.filter((item) => item.id !== course.id);

  const price = formatCoursePrice(course);
  const frames = data as unknown as RouteLayouts;
  const bindings = bindDevices(frames, (tree, set, device) => {
    const byText = (scope: LayoutNode, text: string) =>
      tree.descendants(scope).find((node) => node.text === text);
    const copy = (scope: LayoutNode, placeholder: string, value?: string | null) => {
      if (value) set(byText(scope, placeholder), { text: value, cmsText: true, grow: true });
    };
    const hero = tree.section("Hero")!;
    set(byText(hero, "Course title · 2 lines"), {
      text: course.title,
      heading: "h1",
      cmsText: true,
      grow: true,
    });
    copy(hero, "Course summary · 2 lines", course.shortDescription);
    copy(hero, "Instructor name", course.instructorName);
    copy(hero, "·  Level  ·  Updated", facts.join(" · "));
    set(byText(hero, "Academy  ›  Channel  ›  Course"), {
      links: [
        { text: "Academy", href: "/academy" },
        { text: "  ›  " },
        { text: course.academyChannelName || "Channel", href: channelPath },
        { text: "  ›  Course" },
      ],
    });
    const main = tree.section("Main column")!;
    const section = (name: string) => tree.children(main).find((n) => tree.base(n) === name)!;
    for (const block of tree.children(main)) {
      const heading = tree.children(block).find((node) => node.text !== null);
      if (heading) set(heading, { heading: "h2" });
    }
    set(byText(section("Reviews"), "0.0"), { heading: "h3", label: "Course rating" });
    const tabs = section("In-page tabs (sticky)");
    const anchors = {
      Overview: "Outcomes",
      "Course content": "Curriculum",
      Instructor: "Instructor",
      Reviews: "Reviews",
      FAQ: "FAQ",
    };
    for (const [label, name] of Object.entries(anchors)) {
      const anchor = "course-" + name.toLowerCase();
      set(section(name), { anchor });
      const tab = byText(tabs, label);
      if (tab?.parent) set(tree.byId.get(tab.parent), { href: "#" + anchor, label });
    }
    const outcomes = section("Outcomes");
    if (course.outcomes.length) {
      const grid = tree.find(outcomes, "Grid")[0];
      set(grid, {
        element: (
          <ul className="courseOutcomes">
            {course.outcomes.map((v, i) => (
              <li key={i}>{v}</li>
            ))}
          </ul>
        ),
        grow: true,
      });
    }
    const curriculum = section("Curriculum");
    copy(
      curriculum,
      "Sections · Lessons · Total length",
      [
        modules.length + (modules.length === 1 ? " section" : " sections"),
        course.lessonCount + (course.lessonCount === 1 ? " lesson" : " lessons"),
        duration,
      ]
        .filter(Boolean)
        .join(" · "),
    );
    if (modules.length) {
      const container = tree.children(curriculum).find((node) => node.name === "Sections");
      set(container, {
        grow: true,
        element: (
          <div className="courseModules">
            {modules.map((module, i) => (
              <details key={module.id} open={i === 0}>
                <summary>{module.title}</summary>
                <ul>
                  {module.lessons.map((lesson) => (
                    <li key={lesson.id}>
                      <span>{lesson.title}</span>
                      <small>{formatLessonDuration(lesson.durationMs)}</small>
                      <Link href={lessonHref(lesson)}>
                        {lesson.previewAvailable ? "Free" : lessonAction}
                      </Link>
                    </li>
                  ))}
                </ul>
              </details>
            ))}
          </div>
        ),
      });
      set(byText(curriculum, "Expand all"), { element: <ExpandCourseSections /> });
    }
    copy(section("Prerequisites"), "• Requirement · 1 line", course.prerequisites);
    copy(section("Description"), "Course description · up to 1 500 characters", description);
    const instructor = section("Instructor");
    copy(instructor, "Instructor name", course.instructorName);
    const instructorButton = tree.find(instructor, "Button")[0];
    set(
      instructorButton,
      course.instructorPath
        ? { href: course.instructorPath, label: "View instructor" }
        : { disabled: true },
    );
    if (course.reviews && course.reviews.length > 0) {
      const reviews = course.reviews;
      const area = section("Reviews");
      const average = reviews.reduce((sum, r) => sum + r.rating, 0) / reviews.length;
      copy(area, "0.0", average.toFixed(1));
      copy(hero, "Rating", average.toFixed(1));
      copy(hero, "(Reviews) · Students", String(reviews.length) + " reviews");
      const cards = tree.find(area, "Review cards")[0];
      set(cards, {
        grow: true,
        element: (
          <div className="courseReviewCards" id="course-review-list">
            {reviews.map((r) => (
              <article key={r.id}>
                <strong>{[r.author, r.rating + " / 5"].filter(Boolean).join(" · ")}</strong>
                <p>{r.feedback}</p>
              </article>
            ))}
          </div>
        ),
      });
      set(tree.find(area, "Button")[0], { href: "#course-review-list", label: "All reviews" });
    }
    if (course.faq?.length) {
      const area = section("FAQ");
      set(area, {
        grow: true,
        element: (
          <section className="courseFaq">
            <h2>FAQ</h2>
            {course.faq.map((f, i) => (
              <details key={i}>
                <summary>{f.question}</summary>
                <p>{f.answer}</p>
              </details>
            ))}
          </section>
        ),
      });
    }
    const buy = tree.section("Buy card")!;
    if (course.lessonCount > 0)
      copy(
        buy,
        "Lessons · total_slides",
        `${course.lessonCount} ${course.lessonCount === 1 ? "lesson" : "lessons"}`,
      );
    if (videoDuration) copy(buy, "Hours of video · total_time", `${videoDuration} of video`);
    if (quizCount)
      copy(buy, "Quizzes · nbr_quiz", `${quizCount} ${quizCount === 1 ? "quiz" : "quizzes"}`);
    if (course.downloadCount)
      copy(
        buy,
        "Downloads · resources",
        `${course.downloadCount} ${course.downloadCount === 1 ? "download" : "downloads"}`,
      );
    const media = tree.children(buy)[0];
    if (intro || course.hasTrailer) {
      const endpoint = intro
        ? `/api/academy/courses/${encodeURIComponent(course.id)}/preview/${encodeURIComponent(intro.id)}`
        : `/api/academy/trailers/${encodeURIComponent(course.slug)}`;
      set(media, {
        element: (
          <CourseVideo
            title={intro?.title || course.title}
            endpoint={endpoint}
            viewEndpoint={intro ? endpoint + "/view" : undefined}
          />
        ),
      });
    }
    const previewButton = byText(buy, "Watch lesson 1 free");
    if (previewButton?.parent)
      set(
        tree.byId.get(previewButton.parent),
        firstLesson?.previewAvailable
          ? { href: previewHref(firstLesson.id), label: "Watch lesson 1 free" }
          : { disabled: true },
      );
    const fixed = tree.section("Fixed Buy bar");
    if (fixed) set(fixed, { pin: "bottom" });
    const paywall = fixed || buy;
    const purchaseButton = byText(paywall, "Buy course");
    if (purchaseButton?.parent)
      set(tree.byId.get(purchaseButton.parent), {
        element: (
          <div className="acBuyCard">
            <AcademyCoursePaywall
              course={course}
              signedIn={Boolean(user)}
              hasAccess={Boolean(access)}
            />
          </div>
        ),
      });
    if (price) copy(paywall, "Price", price);
    const libraryButton = byText(buy, "Add to My learning");
    if (access) set(libraryButton, { text: "My learning" });
    if (libraryButton?.parent)
      set(tree.byId.get(libraryButton.parent), {
        href: access ? "/academy/library" : "#course-access",
        label: access ? "My learning" : "Course access",
      });
    const more = tree.section("More courses in this channel")!;
    set(byText(more, "More"), { href: channelPath, label: "More in this channel" });
    const fillCard = (card: LayoutNode, item: (typeof related)[number], bind: typeof set) => {
      bindCourseCard(tree, bind, card, item);
      const title = byText(card, "Course title · 2 lines");
      bind(title, { text: item.title, cmsText: true });
    };
    const cards = tree.find(more, "Course card");
    const row = tree.find(more, "Cards")[0];
    if (cards.length && related.length > cards.length) {
      const template = cards[0];
      set(row, {
        list: related.map((item) => {
          const bindings: Record<string, NodeBinding> = {};
          fillCard(template, item, (node, binding) => {
            if (node) bindings[node.id] = { ...bindings[node.id], ...binding };
          });
          return { key: item.id, template: template.id, bindings };
        }),
        listLayout: { direction: "row", columnGap: device === "phone" ? 16 : 24 },
        scroller: true,
      });
    } else {
      cards.forEach((card, i) => {
        if (related[i]) fillCard(card, related[i], set);
      });
      if (device === "phone") set(row, { scroller: true });
    }
    bindFooter(tree, set);
  });
  return (
    <div className="academyCourseDetail" data-academy="course">
      <FigmaLayoutView layouts={frames} bindings={bindings} />
    </div>
  );
}
