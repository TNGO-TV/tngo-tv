import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = (relative) => readFile(new URL(relative, import.meta.url), "utf8");

test("Academy navigation uses durable absolute routes", async () => {
  const [siteHeader, homepage, nav, account] = await Promise.all([
    read("../app/site-header.tsx"), Promise.all([read("../app/page.tsx"), read("../app/homepage-view.tsx"), read("../lib/domain/homepage.ts")]).then(parts => parts.join("\n")),
    read("../app/academy/_ui/academy-nav.tsx"), read("../app/account/account-panel.tsx"),
  ]);
  assert.match(siteHeader, /href="\/academy"[^>]*>Academy<\/a>/);
  assert.doesNotMatch(siteHeader, /My library|<summary>Academy/);
  assert.match(nav, /academyChannels\.map\(\(channel\) => \{/);
  assert.match(nav, /academyChannelPath\(channel\.slug\)/);
  assert.match(nav, /href="\/academy\/teach"/);
  assert.match(nav, /aria-current=\{path === "\/academy" \? "page" : undefined\}/);
  assert.doesNotMatch(nav, /\/academy\/upcoming\/firearms-101/);
  assert.match(account, /href="\/academy\/library"/);
  // Home v3.1: the Academy feature block links to the durable /academy route.
  assert.match(homepage, /section\('academy',\{title:'Academy'\}\)/);

});

const academyPages = [
  "../app/academy/page.tsx", "../app/academy/_ui/channel-page.tsx", "../app/academy/_ui/media.tsx", "../app/academy/_ui/academy-nav.tsx",
  "../app/academy/teach/page.tsx", "../app/academy/teach/teach-sign-up-form.tsx", "../app/academy/teach/onboarding/teach-onboarding.tsx",
  "../app/academy/teach/onboarding/[step]/page.tsx", "../app/academy/library/page.tsx", "../app/academy/courses/[slug]/page.tsx",
  "../app/academy/upcoming/[slug]/page.tsx", "../app/academy/learn/[courseId]/page.tsx", "../app/academy/learn/[courseId]/learner-course-experience.tsx",
  "../app/academy/course-paywall.tsx", "../app/academy/checkout/[orderId]/status.tsx", "../app/academy/course-preview/structure-preview.tsx",
];

test("public Academy pages are built from media tiles with no default channel", async () => {
  const [layout, academy, channel, media, domain, ...channelRoutes] = await Promise.all([
    read("../app/academy/layout.tsx"),
    read("../app/academy/page.tsx"),
    read("../app/academy/_ui/channel-page.tsx"),
    read("../app/academy/_ui/media.tsx"),
    read("../lib/domain/academy-layout.ts"),
    ...["firearms-101", "range-day", "competition-shooting", "gunsmith", "skills"].map((slug) => read(`../app/academy/${slug}/page.tsx`)),
  ]);
  assert.match(layout, /<AgeGateBoundary \/>/);
  assert.match(layout, /<SiteHeader \/>/);
  assert.match(layout, /<AcademyNav \/>/);
  assert.match(academy, /listPublishedAcademyCourses\(\)\.catch/);
  assert.match(academy, /academyChannels\.map/);
  assert.match(academy, /href="\/academy\/teach">Teach on TNGO</);
  assert.match(academy, /<MediaRow kind="story" count=\{6\} \/>/);
  assert.match(academy, /<MediaRow kind="flare" count=\{5\} \/>/);
  assert.doesNotMatch(academy, /courses\.length > 0 &&/, "rows stay visible when there are no courses");
  assert.match(channel, /academyChannelBySlug\(/);
  assert.match(channel, /if \(!channel\) notFound\(\)/);
  assert.match(channel, /listPublishedAcademyCourses\(channel\.slug\)/);
  assert.match(channel, /<CourseFilmRow courses=\{courses\} min=\{8\} grid \/>/);
  assert.match(media, /<EmptyTiles count=\{min - courses\.length\} \/>/);
  assert.match(media, /src=\{course\.coverUrl\}/);
  channelRoutes.forEach((route, index) => assert.match(route, new RegExp(`slug="${["firearms-101", "range-day", "competition-shooting", "gunsmith", "skills"][index]}"`)));
  assert.match(domain, /"Firearms 101"[\s\S]*"Range Day"[\s\S]*"Competition Shooting"[\s\S]*"Gunsmith"[\s\S]*"Skills"/);
  assert.doesNotMatch([academy, channel, media].join("\n"), /subject=|isSelected|defaultChannel|firearms-101/);
});

test("Academy media tiles use the TNGO sizes and fill their frame", async () => {
  const css = await read("../app/academy/_ui/academy-ui.css");
  assert.match(css, /\.taMedia\{aspect-ratio:16\/9;/);
  assert.match(css, /\.taMedia\.isStory\{aspect-ratio:9\/16\}/);
  assert.match(css, /\.taMedia\.isFlare\{aspect-ratio:4\/5\}/);
  assert.match(css, /\.taMedia img\{[^}]*object-fit:cover/);
  assert.match(css, /-webkit-line-clamp:2/);
});

test("Academy pages carry no old explanatory or empty-state copy", async () => {
  const source = (await Promise.all(academyPages.map(read))).join("\n").replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "");
  for (const banned of [
    /What do you want to learn/i, /learning library is empty/i, /No courses yet/i, /temporarily unavailable/i, /Return to my library/,
    /View course details/, /UP NEXT/, /COURSE SETUP/, /coming soon/i, /no commerce/i, /placeholder/i, /this page/i, /in preparation/i,
    /<h2[^>]*>Channels</, /<h2[^>]*>Courses</, /ABOUT THIS COURSE/, /COURSE ACCESS/, /LEARNER COURSE/, /COURSE INSTRUCTOR/, /TEACHING ON TNGO\?/,
  ]) assert.doesNotMatch(source, banned);
  for (const fabricated of ["The four universal safety rules", "Know your pistol", "Northline M2", "Jane Doe", "John Doe", "Lorem ipsum"]) {
    assert.doesNotMatch(source, new RegExp(fabricated, "i"));
  }
  assert.doesNotMatch(source, /const\s+(?:courses|instructors|ratings)\s*=\s*\[/);
  assert.doesNotMatch(source, /\bratings?\b|\bstars?\b/i);
});

test("course detail is published-data-driven and exposes locked lesson state honestly", async () => {
  const detail = await read("../app/academy/courses/[slug]/page.tsx");
  assert.ok((detail.match(/getPublishedAcademyCourse\(slug\)/g) ?? []).length >= 2, "metadata and page rendering must resolve the published course");
  assert.match(detail, /if \(!course\) notFound\(\)/);
  assert.match(detail, /\[\.\.\.course\.modules\]\.sort/);
  assert.match(detail, /\[\.\.\.module\.lessons\]\.sort/);
  assert.match(detail, /access \? "Open" : course\.accessModel === "free" \? "Join" : "Unlock"/);
  assert.match(detail, /: "#course-access"/);
  assert.match(detail, /<Media src=\{course\.coverUrl\} \/>/);
  assert.doesNotMatch(detail, /<video|<audio|autoPlay|autoplay|youtube|vimeo/i);
});

test("learner library requires identity and shows only account-backed enrollment progress", async () => {
  const library = await read("../app/academy/library/page.tsx");
  assert.match(library, /export const dynamic = "force-dynamic"/);
  assert.match(library, /requireCustomerUser\("\/academy\/library"\)/);
  assert.match(library, /getLearnerAcademyLibrary\(user\.accountUserId, user\.email\)/);
  assert.match(library, /course\.progressPercent/);
  assert.match(library, /role="progressbar"/);
  assert.match(library, /<EmptyTiles count=\{4 - courses\.length\} \/>/);
});

test("Academy keeps marketing disclosures and imagery provenance explicit", async () => {
  const [publicData, courseStudio, partnerPlacement, css, ui] = await Promise.all([
    read("../lib/server/academy-public.ts"),
    read("../app/course-studio/course-studio.tsx"),
    read("../app/homepage-partner-slot.tsx"),
    read("../app/academy/academy.css"),
    read("../app/academy/_ui/academy-ui.css"),
  ]);
  const academySource = [(await Promise.all(academyPages.map(read))).join("\n"), css, ui].join("\n");
  assert.doesNotMatch(academySource, /href="\/channel-studio"/);
  assert.match(publicData, /opportunity\.status = 'open'/);
  assert.match(courseStudio, /Sponsorship never purchases curriculum approval, a rating or editorial featuring\./);
  assert.match(partnerPlacement, /return "TNGO house message"/);
  assert.match(partnerPlacement, /return `Presented by \$\{message\.partnerName\}`/);
  assert.match(partnerPlacement, /return `Partner message · \$\{message\.partnerName\}`/);
  assert.doesNotMatch(academySource, /googleusercontent|drive\.google|\/brands\/|\/hardy\/|carbon-hunter|tngo-system-test|\/studio\/artwork-templates|\.sites-runtime/i);
  const literalSources = [...academySource.matchAll(/\bsrc=["']([^"']+)["']/g)].map((match) => match[1]);
  assert.deepEqual([...new Set(literalSources)], []);
});

test("Course Studio exposes controls only at the role enforced for that course", async () => {
  const [session, studio] = await Promise.all([
    read("../app/api/academy-studio/session/route.ts"),
    read("../app/course-studio/course-studio.tsx"),
  ]);

  assert.match(session, /role: courseRole\(/);
  assert.match(
    session,
    /channels\.find\(\(channel\) => channel\.id === instructorChannelId\)\?\.role/,
  );
  assert.match(studio, /role: ChannelRole/);
  assert.match(studio, /const canEdit = selected \? roleCanEdit\(selected\.role\) : false/);
  assert.match(studio, /const canSubmit = roleCanSubmit\(selected\.role\)/);
  assert.match(studio, /selected\.status === "draft" && canEdit/);
  assert.match(studio, /data\.isOwner && <form className="csPanel csForm" onSubmit=\{create\}>/);
  assert.match(studio, /data\.isOwner && item\.status === "draft"/);
});
