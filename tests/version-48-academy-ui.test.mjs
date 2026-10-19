import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = (relative) => readFile(new URL(relative, import.meta.url), "utf8");

test("Academy navigation uses durable absolute routes", async () => {
  const [siteHeader, homepage, components, account] = await Promise.all([
    read("../app/site-header.tsx"), Promise.all([read("../app/page.tsx"), read("../app/homepage-view.tsx"), read("../lib/domain/homepage.ts")]).then(parts => parts.join("\n")),
    read("../app/academy/academy-components.tsx"), read("../app/account/account-panel.tsx"),
  ]);
  assert.match(siteHeader, /href="\/academy"[^>]*>Learn<\/a>/);
  assert.doesNotMatch(siteHeader, /My library|<summary>Academy/);
  assert.match(components, /academyChannels\.map\(channel=><Link key=\{channel\.slug\} href=\{academyChannelPath\(channel\.slug\)\}>/);
  assert.match(components, /href="\/academy\/teach"/);
  assert.doesNotMatch(components, /\/academy\/upcoming\/firearms-101/);
  assert.match(account, /href="\/academy\/library"/);
  assert.match(homepage, /href:'\/academy\/upcoming\/firearms-101'/);
  assert.match(homepage, /href=\{i.href\}/);

});

test("public Academy pages render only live catalogue records with no default channel", async () => {
  const [layout, academy, channel, detail, components, domain] = await Promise.all([
    read("../app/academy/layout.tsx"),
    read("../app/academy/page.tsx"),
    read("../app/academy/academy-channel-view.tsx"),
    read("../app/academy/courses/[slug]/page.tsx"),
    read("../app/academy/academy-components.tsx"),
    read("../lib/domain/academy-layout.ts"),
  ]);
  const publicAcademy = [academy, channel, detail, components].join("\n");

  assert.match(layout, /<AgeGateBoundary \/>/);
  assert.match(layout, /<SiteHeader \/>/);
  assert.match(academy, /listPublishedAcademyCourses\(\)\.catch/);
  assert.match(academy, /courses\.length > 0 &&/);
  assert.match(academy, /academyChannels\.map/);
  assert.match(academy, /href="\/academy\/teach">Teach on TNGO</);
  assert.match(channel, /academyChannelBySlug\(/);
  assert.match(channel, /if \(!channel\) notFound\(\)/);
  assert.match(channel, /listPublishedAcademyCourses\(channel\.slug\)/);
  assert.match(domain, /"Firearms 101"[\s\S]*"Range Day"[\s\S]*"Competition Shooting"[\s\S]*"Gunsmith"[\s\S]*"Skills"/);
  assert.doesNotMatch(publicAcademy, /subject=|aria-current="page"[^>]*firearms|isSelected|defaultChannel/);
  assert.match(components, /course\.coverUrl &&/);
  assert.doesNotMatch(publicAcademy, /const\s+(?:courses|instructors|ratings)\s*=\s*\[/);
  assert.doesNotMatch(publicAcademy, /const\s+lessons\s*=\s*\[\s*(?:["'{]|\[)/);
  for (const banned of [/coming soon/i, /no commerce/i, /placeholder/i, /authori[sz]ed instructors/i, /this page/i, /in preparation/i]) {
    assert.doesNotMatch([academy, channel, components].join("\n").replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, ""), banned);
  }

  for (const fabricated of [
    "The four universal safety rules",
    "Know your pistol",
    "Northline M2",
    "Jane Doe",
    "John Doe",
    "Lorem ipsum",
    "06:14",
  ]) {
    assert.doesNotMatch(publicAcademy, new RegExp(fabricated, "i"));
  }
  assert.doesNotMatch(publicAcademy, /\bratings?\b|\bstars?\b/i);
});

test("course detail is published-data-driven and exposes locked lesson state honestly", async () => {
  const detail = await read("../app/academy/courses/[slug]/page.tsx");

  assert.ok(
    (detail.match(/getPublishedAcademyCourse\(slug\)/g) ?? []).length >= 2,
    "metadata and page rendering must resolve the published course",
  );
  assert.match(detail, /if \(!course\) notFound\(\)/);
  assert.match(detail, /\[\.\.\.course\.modules\]\.sort/);
  assert.match(detail, /\[\.\.\.module\.lessons\]\.sort/);
  assert.match(detail, /access \? "isPreview" : "isLocked"/);
  assert.match(detail, /Open lesson →/);
  assert.match(detail, /Unlock class/);
  assert.doesNotMatch(detail, /The lesson outline is not published yet\.|Published lessons\./);
  assert.doesNotMatch(detail, /<video|<audio|autoPlay|autoplay|youtube|vimeo/i);
});

test("learner library requires identity and shows only account-backed enrollment progress", async () => {
  const [library, components] = await Promise.all([
    read("../app/academy/library/page.tsx"),
    read("../app/academy/academy-components.tsx"),
  ]);

  assert.match(library, /export const dynamic = "force-dynamic"/);
  assert.match(library, /requireCustomerUser\("\/academy\/library"\)/);
  assert.match(library, /getLearnerAcademyLibrary\(user\.accountUserId, user\.email\)/);
  assert.match(library, /Your learning library is empty\./);
  assert.doesNotMatch(library, /Course access and progress are not shown unless the current account records can be verified\./);
  assert.match(library, /<LearnerCourseGrid courses=\{courses\} \/>/);
  assert.match(components, /course\.enrollmentStatus/);
  assert.match(components, /course\.progressPercent/);
  assert.match(components, /aria-label=\{progress \+ "% complete"\}/);
});

test("Academy keeps marketing disclosures and imagery provenance explicit", async () => {
  const [academy, channel, library, components, publicData, courseStudio, partnerPlacement, css] = await Promise.all([
    read("../app/academy/page.tsx"),
    read("../app/academy/academy-channel-view.tsx"),
    read("../app/academy/library/page.tsx"),
    read("../app/academy/academy-components.tsx"),
    read("../lib/server/academy-public.ts"),
    read("../app/course-studio/course-studio.tsx"),
    read("../app/homepage-partner-slot.tsx"),
    read("../app/academy/academy.css"),
  ]);
  const academySource = [academy, channel, library, components, css, await read("../app/academy/academy-v2.css")].join("\n");

  assert.doesNotMatch(academySource, /href="\/channel-studio"/);
  assert.doesNotMatch(components, /Only currently open opportunities are shown here\.|FOR AUTHORISED INSTRUCTORS|No commerce|OPEN ACADEMY OPPORTUNITIES/);
  assert.match(publicData, /opportunity\.status = 'open'/);
  assert.match(courseStudio, /Sponsorship never purchases curriculum approval, a rating or editorial featuring\./);
  assert.match(partnerPlacement, /return "TNGO house message"/);
  assert.match(partnerPlacement, /return `Presented by \$\{message\.partnerName\}`/);
  assert.match(partnerPlacement, /return `Partner message · \$\{message\.partnerName\}`/);

  assert.doesNotMatch(
    academySource,
    /googleusercontent|drive\.google|\/brands\/|\/hardy\/|carbon-hunter|tngo-system-test|\/studio\/artwork-templates|\.sites-runtime/i,
  );
  const literalSources = [...academySource.matchAll(/\bsrc=["']([^"']+)["']/g)].map((match) => match[1]);
  assert.deepEqual([...new Set(literalSources)], ["/branding/tngo-white.png"]);
  assert.match(components, /src=\{course\.coverUrl\}/);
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
