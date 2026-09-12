import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = (relative) => readFile(new URL(relative, import.meta.url), "utf8");

test("Academy navigation uses durable absolute routes", async () => {
  const [siteHeader, homepage, styles] = await Promise.all([
    read("../app/site-header.tsx"),
    read("../app/page.tsx"),
    read("../app/v11.css"),
  ]);

  assert.match(siteHeader, /<summary>Academy<\/summary>/);
  assert.match(siteHeader, /href="\/academy"[^>]*>Academy home<\/a>/);
  assert.match(siteHeader, /href="\/academy\?subject=firearms-101">Firearms 101<\/a>/);
  assert.match(siteHeader, /href="\/academy\/library">My library<\/a>/);
  assert.doesNotMatch(siteHeader, /destination\("firearms-101"\)/);
  assert.match(homepage, /className="darkButton" href="\/academy\/firearms-101"/);
  assert.doesNotMatch(homepage, /className="darkButton" href="#firearms-101"/);
  assert.match(styles, /\.academyNav > div \{[\s\S]*?display:\s*grid/);
  assert.match(styles, /@media \(max-width: 900px\)[\s\S]*?\.academyNav > div \{[\s\S]*?display:\s*flex/);
});

test("public Academy pages render only live catalogue records and honest empty states", async () => {
  const [layout, academy, firearms, detail, components] = await Promise.all([
    read("../app/academy/layout.tsx"),
    read("../app/academy/page.tsx"),
    read("../app/academy/firearms-101/page.tsx"),
    read("../app/academy/courses/[slug]/page.tsx"),
    read("../app/academy/academy-components.tsx"),
  ]);
  const publicAcademy = [academy, firearms, detail, components].join("\n");

  assert.match(layout, /<AgeGateBoundary \/>/);
  assert.match(layout, /<SiteHeader \/>/);
  assert.match(academy, /listPublishedAcademyCourses\(\)/);
  assert.match(academy, /Promise\.allSettled/);
  assert.match(academy, /<AcademyDiscovery key=\{subject\} courses=\{courses\} unavailable=\{catalogueUnavailable\}/);
  const discovery=await read("../app/academy/academy-discovery.tsx");
  assert.match(discovery, /Upcoming course/);
  assert.match(discovery, /Available courses could not be loaded/);
  assert.match(discovery, /published\.map\(c=><CourseCard/);
  assert.match(firearms, /listPublishedAcademyCourses\(FIREARMS_101_SLUG\)/);
  assert.match(firearms, /emptyTitle="No Firearms 101 courses are published yet\."/);
  assert.match(firearms, /No placeholder curriculum is being presented as released learning\./);
  assert.match(components, /courses\.map[\s\S]*content: <CourseCard course=\{course\}/);
  assert.match(components, /course\.instructorName &&/);
  assert.match(components, /course\.coverUrl \?/);
  assert.doesNotMatch(publicAcademy, /const\s+(?:courses|instructors|ratings)\s*=\s*\[/);
  assert.doesNotMatch(publicAcademy, /const\s+lessons\s*=\s*\[\s*(?:["'{]|\[)/);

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
  assert.match(detail, /lesson\.previewAvailable \? "isPreview" : "isLocked"/);
  assert.match(detail, /lesson\.previewAvailable \? "Preview available"/);
  assert.match(detail, /Course access/);
  assert.match(detail, /The lesson outline is not published yet\./);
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
  assert.match(library, /Course access and progress are not shown unless the current account records can be verified\./);
  assert.match(library, /<LearnerCourseGrid courses=\{courses\} \/>/);
  assert.match(components, /course\.enrollmentStatus/);
  assert.match(components, /course\.progressPercent/);
  assert.match(components, /aria-label=\{progress \+ "% complete"\}/);
});

test("Academy keeps Course Studio, marketing disclosures and imagery provenance explicit", async () => {
  const [academy, firearms, library, components, publicData, courseStudio, partnerPlacement, css] = await Promise.all([
    read("../app/academy/page.tsx"),
    read("../app/academy/firearms-101/page.tsx"),
    read("../app/academy/library/page.tsx"),
    read("../app/academy/academy-components.tsx"),
    read("../lib/server/academy-public.ts"),
    read("../app/course-studio/course-studio.tsx"),
    read("../app/homepage-partner-slot.tsx"),
    read("../app/academy/academy.css"),
  ]);
  const academySource = [academy, firearms, library, components, css, await read("../app/academy/academy-discovery.tsx")].join("\n");

  assert.ok(
    (academySource.match(/href="\/course-studio"/g) ?? []).length >= 4,
    "public Academy surfaces must lead authorised instructors to Course Studio",
  );
  assert.doesNotMatch(academySource, /href="\/channel-studio"/);
  assert.match(academy, /listOpenAcademyOpportunities\(\)/);
  assert.match(firearms, /listOpenAcademyOpportunities\(FIREARMS_101_SLUG\)/);
  assert.match(components, /OPEN ACADEMY OPPORTUNITIES/);
  assert.match(components, /Only currently open opportunities are shown here\./);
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
  assert.deepEqual([...new Set(literalSources)], ["/tngo-logo.png"]);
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
