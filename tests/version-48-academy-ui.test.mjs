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

test("Academy catalogues use published inventory and the five approved channels", async () => {
  const routes = ["firearms-101", "skills-and-training", "gunsmith", "sport-shooting", "advanced-skills"];
  const home = await read("../app/academy/page.tsx");
  const channel = await read("../app/academy/_ui/channel-page.tsx");
  const catalogue = await read("../app/academy/_ui/catalogue.tsx");
  const media = await read("../app/academy/_ui/media.tsx");
  for (const slug of routes) assert.match(await read(`../app/academy/${slug}/page.tsx`), new RegExp(`slug="${slug}"`));
  assert.match(home + channel, /listPublishedAcademyCourses/);
  assert.doesNotMatch(home + channel, /MediaRow/);
  assert.match(catalogue, /academyChannels\.filter/);
  assert.match(channel, /if \(!channel\) notFound\(\)/);
  assert.doesNotMatch(home, /CoursePlaceholder/);
  assert.doesNotMatch(channel, /CoursePlaceholder/);
  assert.doesNotMatch(catalogue, /CoursePlaceholder/);
  // Empty catalogue must stay walkable: channel tiles + placecard slots, never collapse to a blank stub.
  assert.match(catalogue, /ChannelTiles|academy-channels/);
  assert.match(catalogue, /EmptyTiles/);
  assert.doesNotMatch(catalogue, /if \(!items\.length\) return null/);
  assert.match(media, /acPlacecard/);
  assert.match(media, /className=\{\`taMedia\$\{ratio\}\`\}/);
  assert.match(media, /acPlacecard/);
  assert.match(await read("../lib/domain/academy-catalogue.ts"), /ACADEMY_HOME_PLACECARDS = 3/);
  assert.match(await read("../lib/domain/academy-catalogue.ts"), /ACADEMY_CHANNEL_PLACECARDS = 9/);
});

test("Academy media tiles use the TNGO sizes and fill their frame", async () => {
  const css = await read("../app/academy/_ui/academy-ui.css");
  assert.match(css, /\.taMedia\{aspect-ratio:16\/9;/);
  assert.match(css, /\.taMedia\.isStory\{aspect-ratio:9\/16\}/);
  assert.match(css, /\.taMedia\.isFlare\{aspect-ratio:4\/5\}/);
  assert.match(css, /\.taMedia img\{[^}]*object-fit:contain/);
  assert.match(css, /-webkit-line-clamp:2/);
});

test("Academy pages carry no old explanatory or empty-state copy", async () => {
  const source = (await Promise.all(academyPages.map(read))).join("\n").replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "");
  for (const banned of [
    /What do you want to learn/i, /learning library is empty/i, /No courses yet/i, /temporarily unavailable/i, /Return to my library/,
    /View course details/, /UP NEXT/, /COURSE SETUP/, /coming soon/i, /no commerce/i, /this page/i, /in preparation/i,
    /ABOUT THIS COURSE/, /COURSE ACCESS/, /LEARNER COURSE/, /COURSE INSTRUCTOR/, /TEACHING ON TNGO\?/,
  ]) assert.doesNotMatch(source, banned);
  for (const fabricated of ["The four universal safety rules", "Know your pistol", "Northline M2", "Jane Doe", "John Doe", "Lorem ipsum"]) {
    assert.doesNotMatch(source, new RegExp(fabricated, "i"));
  }
  assert.doesNotMatch(source, /const\s+(?:courses|instructors|ratings)\s*=\s*\[/);
  assert.match(await read("../app/academy/courses/[slug]/page.tsx"), /course\.reviews && course\.reviews\.length > 0/);
});

test("course detail is published-data-driven and exposes locked lesson state honestly", async () => {
  const detail = await read("../app/academy/courses/[slug]/page.tsx");
  assert.ok((detail.match(/getPublishedAcademyCourse\(slug\)/g) ?? []).length >= 2, "metadata and page rendering must resolve the published course");
  assert.match(detail, /if \(!course\) notFound\(\)/);
  assert.match(detail, /\[\.\.\.course\.modules\]\.sort/);
  assert.match(detail, /\[\.\.\.module\.lessons\]\.sort/);
  assert.match(detail, /access \? "Open" : course\.accessModel === "free" \? "Join" : "Unlock"/);
  assert.match(detail, /: "#course-access"/);
  assert.match(detail, /className="acBuyCard"/);
  assert.doesNotMatch(detail, /<video|<audio|autoPlay|autoplay|youtube|vimeo/i);
});

test("learner library requires identity and shows only account-backed enrollment progress", async () => {
  const library = await read("../app/academy/library/page.tsx");
  assert.match(library, /export const dynamic = "force-dynamic"/);
  assert.match(library, /requireCustomerUser\("\/academy\/library"\)/);
  assert.match(library, /getLearnerAcademyLibrary\(user\.accountUserId, user\.email\)/);
  assert.match(library, /course\.progressPercent/);
  assert.match(library, /progress=\{course\.progressPercent\}/);
  assert.doesNotMatch(library, /EmptyTiles/);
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
