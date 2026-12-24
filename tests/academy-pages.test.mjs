// Academy pages in the shared design kit: channels, My learning, certificate, course, checkout,
// teach and instructor pages. Imports are stripped and injected, then rendered to HTML.
import assert from "node:assert/strict";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { load } from "./helpers/studios-fixture.mjs";
import { loadD1Module } from "./support/academy-d1-fixture.mjs";
import { photoPage } from "./support/photo-page.mjs";

const Link = ({ href, prefetch, children, ...rest }) =>
  React.createElement("a", { href, ...rest }, children);
const stub = (name) =>
  function Stub() {
    return React.createElement("div", { "data-stub": name });
  };
const formatters = await load("app/academy/academy-components.tsx", { React });
const { formatCoursePrice } = await load("app/academy/_ui/media.tsx", {
  React,
  AcademyMediaImage: stub("image"),
  Link,
  Placecard: stub("placecard"),
});
const layout = await load("lib/domain/academy-layout.ts");
const catalogue = await load("lib/domain/academy-catalogue.ts");
const kit = {
  ...(await load("app/academy/_ui/course-card.tsx", {
    React,
    Link,
    ...formatters,
    formatCoursePrice,
  })),
  ...(await load("app/ui/page-head.tsx", { React, Link })),
};
const html = async (element) => renderToStaticMarkup(await element);
const notFound = () => {
  throw new Error("NOT_FOUND");
};

const course = (id, extra = {}) => ({
  id,
  slug: id,
  title: `Course ${id}`,
  shortDescription: `About ${id}`,
  description: "",
  level: "beginner",
  accessModel: "paid",
  priceMinor: 4900,
  currency: "usd",
  estimatedDurationMinutes: 90,
  lessonCount: 3,
  instructorName: "Fixture Instructor",
  academyChannelName: "Firearms 101",
  academyChannelSlug: "firearms-101",
  coverUrl: null,
  testCheckoutAvailable: true,
  ...extra,
});

test("a course card shows the course's own facts, and with progress continues into the lesson", async () => {
  const card = await html(React.createElement(kit.CourseCard, { course: course("a") }));
  assert.match(card, /href="\/academy\/courses\/a"/);
  assert.match(card, />Course a</);
  assert.match(card, />\$49\.00</);
  assert.match(card, /Beginner · 3 lessons · 1 hr 30 min|Beginner · 3 lessons · /);
  assert.match(card, /class="tv-neutral-box aspect-video"/);
  const learning = await html(
    React.createElement(kit.CourseCard, { course: course("a"), progress: 37.6 }),
  );
  assert.match(learning, /aria-valuenow|value="38"/);
  assert.match(learning, /href="\/academy\/learn\/a"[^>]*>Continue</);
  assert.doesNotMatch(learning, /\$49\.00/);
  const empty = await html(
    React.createElement(kit.CourseGrid, { courses: [], empty: "None yet." }),
  );
  assert.match(empty, /class="tv-empty">None yet\.</);
});

test("a channel page links every other channel, filters with a plain form and lists its courses", async () => {
  let published = [course("a"), course("b", { accessModel: "free", level: "advanced" })];
  const page = await load("app/academy/_ui/channel-page.tsx", {
    ...photoPage,
    ...(await load("app/academy/_ui/channel-photos.ts")),
    React,
    Link,
    notFound,
    ...layout,
    ...catalogue,
    ...formatters,
    ...kit,
    listPublishedAcademyCourses: async () => published,
  });
  const all = await html(page.AcademyChannelPage({ slug: "firearms-101" }));
  for (const channel of layout.academyChannels.filter((item) => item.slug !== "firearms-101"))
    assert.match(all, new RegExp(`href="/academy/${channel.slug}"`));
  assert.match(all, /<span aria-current="page">Firearms 101<\/span>/);
  assert.match(all, /<h1>Firearms 101<\/h1>/);
  assert.match(all, /2 courses/);
  assert.match(all, /<form [^>]*aria-label="Filter courses" method="get"/);
  assert.match(all, /<option value="advanced">Advanced<\/option>/);
  const free = await html(
    page.AcademyChannelPage({
      slug: "firearms-101",
      searchParams: Promise.resolve({ price: "free" }),
    }),
  );
  assert.match(free, /1 course</);
  assert.match(free, />Clear</);
  published = [];
  const empty = await html(page.AcademyChannelPage({ slug: "firearms-101" }));
  assert.match(empty, /Teach on TNGO/);
  assert.doesNotMatch(empty, /published yet|coming soon/i);
  await assert.rejects(page.AcademyChannelPage({ slug: "missing" }), /NOT_FOUND/);
  assert.equal(page.academyChannelMetadata("gunsmith").title, "Gunsmith | TNGO Academy");
});

test("My learning lists enrolments with progress and the member's certificates", async () => {
  let courses = [{ ...course("a"), enrollmentId: "e1", progressPercent: 50 }];
  let certificates = [{ id: "cert_1", title: "Course a", issuedAt: "2026-12-01T10:00:00Z" }];
  const { default: Library } = await load("app/academy/library/page.tsx", {
    React,
    Link,
    ...kit,
    requireCustomerUser: async () => ({ accountUserId: "u1", email: "member@example.test" }),
    getLearnerAcademyLibrary: async () => courses,
    d1Certificates: async () => certificates,
  });
  const full = await html(Library());
  assert.match(full, /<h1 class="tv-h1">My learning<\/h1>/);
  assert.match(full, /href="\/academy\/learn\/a"/);
  assert.match(full, /value="50"/);
  assert.match(full, /href="\/academy\/certificates\/cert_1"[^>]*>View certificate</);
  assert.match(full, /Issued 2026-12-01/);
  courses = [];
  certificates = [];
  const empty = await html(Library());
  assert.match(empty, /You have not joined a course yet\./);
  assert.match(empty, /Finish a course to earn its certificate\./);
});

test("a certificate page belongs to its member and downloads the certificate", async () => {
  const { default: Certificate } = await load("app/academy/certificates/[certificateId]/page.tsx", {
    React,
    notFound,
    ...kit,
    requireCustomerUser: async () => ({ accountUserId: "u1", displayName: "Ada Fixture" }),
    d1Certificates: async () => [{ id: "cert_1", title: "Course a", issuedAt: "2026-12-01" }],
  });
  const page = await html(Certificate({ params: Promise.resolve({ certificateId: "cert_1" }) }));
  assert.match(page, /Ada Fixture/);
  assert.match(page, /href="\/api\/academy\/certificates\/cert_1"[^>]*>Download certificate</);
  await assert.rejects(
    Certificate({ params: Promise.resolve({ certificateId: "other" }) }),
    /NOT_FOUND/,
  );
});

test("the course page lists content, includes, reviews and more courses from its own data", async () => {
  const lessons = [
    {
      id: "intro",
      title: "Introduction",
      lessonType: "video",
      durationMs: 600000,
      position: 1,
      previewAvailable: true,
      isIntro: true,
    },
    {
      id: "film",
      title: "Practice",
      lessonType: "video",
      durationMs: 1200000,
      position: 2,
      previewAvailable: true,
    },
    { id: "quiz", title: "Review", lessonType: "quiz", durationMs: 60000, position: 3 },
  ];
  let detail = {
    ...course("a", { lessonCount: 3 }),
    outcomes: ["Grip", "Stance"],
    prerequisites: "",
    description: "Full description.",
    downloadCount: 2,
    instructorPath: "/instructors/fixture",
    reviews: [{ id: "r1", author: "Sam", rating: 4, feedback: "Clear." }],
    faq: [{ question: "Is it online?", answer: "Yes." }],
    modules: [{ id: "m1", title: "Basics", position: 1, lessons }],
  };
  const { default: CoursePage } = await load("app/academy/courses/[slug]/page.tsx", {
    React,
    Link,
    notFound,
    ...layout,
    ...formatters,
    ...kit,
    getPublishedAcademyCourse: async () => detail,
    getCustomerUser: async () => null,
    getAcademyCourseAccess: async () => null,
    listPublishedAcademyCourses: async () => [detail, course("b")],
    CourseVideo: stub("intro-video"),
    AcademyCoursePaywall: stub("paywall"),
    ExpandCourseSections: stub("expand"),
  });
  const page = await html(CoursePage({ params: Promise.resolve({ slug: "a" }) }));
  assert.match(page, /<h1 class="tv-h1">Course a<\/h1>/);
  assert.match(page, /href="\/academy\/firearms-101">Firearms 101</);
  for (const value of ["3 lessons", "30 min of video", "1 quiz", "2 downloads"])
    assert.ok(page.includes(">" + value + "<"), value);
  assert.match(page, /data-stub="intro-video"/);
  assert.match(page, /data-stub="paywall"/);
  assert.match(page, /href="\/academy\/courses\/a\/preview\/film"[^>]*>Watch lesson 1 free</);
  assert.match(page, /href="\/academy\/courses\/a\/preview\/intro">Free</);
  assert.match(page, /href="#course-access">Unlock</);
  assert.match(page, /4\.0 \/ 5 · 1 review/);
  assert.match(page, /href="\/instructors\/fixture"/);
  assert.match(page, />Is it online\?</);
  assert.match(page, /href="\/academy\/courses\/b"/);
  assert.doesNotMatch(page, /href="\/academy\/courses\/a" class/);
  assert.doesNotMatch(page, /figma|total_slides|nbr_quiz/i);
  detail = {
    ...detail,
    reviews: [],
    faq: [],
    modules: [],
    outcomes: [],
    lessonCount: 0,
    downloadCount: 0,
  };
  const bare = await html(CoursePage({ params: Promise.resolve({ slug: "a" }) }));
  assert.match(bare, /No reviews yet\./);
  assert.match(bare, /Lessons are being added to this course\./);
  assert.doesNotMatch(bare, /This course includes|href="#course-faq"/);
});

test("teaching starts with the instructor application, for signed-in members only", async () => {
  for (const enforced of [false, true]) {
    const { routeAccess } = await loadD1Module("lib/domain/access.ts", {
      PAYWALL_ENFORCED: enforced,
    });
    assert.equal(routeAccess("/academy/teach"), "member_unverified");
  }
  const { default: Teach } = await load("app/academy/teach/page.tsx", {
    React,
    ...kit,
    TeachSignUpForm: () => React.createElement("form", { "aria-label": "Instructor application" }),
  });
  const page = await html(Teach());
  assert.match(page, /<h1 class="tv-h1">Teach on TNGO<\/h1>/);
  assert.match(page, /aria-label="Instructor application"/);
});

test("an instructor page shows the instructor, booking and their courses", async () => {
  let profile = {
    slug: "fixture",
    displayName: "Ada Fixture",
    headline: "Range officer",
    profilePath: "/instructors/fixture",
    courses: [course("a")],
  };
  const { default: Instructor } = await load("app/instructors/[slug]/page.tsx", {
    React,
    Link,
    notFound,
    ...kit,
    getPublishedInstructorProfile: async () => profile,
  });
  const page = await html(Instructor({ params: Promise.resolve({ slug: "fixture" }) }));
  assert.match(page, /<h1 class="tv-h1">Ada Fixture<\/h1>/);
  assert.match(page, /href="\/instructors\/book\?instructor=fixture"[^>]*>Book Ada Fixture</);
  assert.match(page, /href="\/academy\/courses\/a"/);
  profile = { ...profile, courses: [] };
  assert.match(
    await html(Instructor({ params: Promise.resolve({ slug: "fixture" }) })),
    /Ada Fixture has no published courses yet\./,
  );
});
