"use client";

import React from "react";
import Link from "../figma-layouts/visitor-navigation";
import { academyChannels, academyChannelPath } from "../../lib/domain/academy-layout";
import type { PublishedAcademyCourse } from "../../lib/server/academy-public";
import type { PublicAcademyBanner } from "../../lib/server/academy-banners";
import { formatCourseDuration, humanize } from "./academy-components";
import { formatCoursePrice } from "./_ui/media";
import "./academy-redesign.css";

const CHANNEL_DESCRIPTIONS: Record<string, string> = {
  "firearms-101":
    "Safe handling, storage, cleaning, range etiquette, and responsible ownership foundations.",
  "skills-and-training":
    "Structured live-fire benchmarks, grip mechanics, recoil management, and timed drills.",
  gunsmith: "Armorer maintenance, barrel fitting, optic mounting, torque specs, and bench craft.",
  "sport-shooting":
    "Precision rifle, practical pistol, 3-Gun, clay disciplines, and match stage strategy.",
  "advanced-skills":
    "Long-range wind calls, positional barricades, movement mechanics, and high-speed transitions.",
};

const ACADEMY_STANDARDS = [
  {
    code: "01",
    title: "Verified Faculty",
    detail:
      "Every curriculum is reviewed and published by vetted range instructors, armorers, and competitors.",
  },
  {
    code: "02",
    title: "Chaptered Video & Drills",
    detail:
      "Structured multi-lesson modules with searchable transcripts, timed standards, and measurable progress.",
  },
  {
    code: "03",
    title: "Permanent Member Library",
    detail:
      "Enrolled courses stay linked to your verified TNGO account so you can revisit lessons anytime.",
  },
] as const;

function CourseCard({ course }: { course: PublishedAcademyCourse }) {
  const facts = [
    course.level ? humanize(course.level) : "",
    course.lessonCount > 0 ? `${course.lessonCount} lessons` : "",
    formatCourseDuration(course.estimatedDurationMinutes),
  ]
    .filter(Boolean)
    .join(" · ");
  const price = formatCoursePrice(course);

  return (
    <Link
      prefetch={false}
      href={`/academy/courses/${encodeURIComponent(course.slug)}`}
      className="flex flex-col justify-between border border-[#262A30] bg-[#141619] transition-colors hover:border-[#C8E600]"
    >
      <div>
        {course.coverUrl ? (
          <div className="aspect-video overflow-hidden border-b border-[#262A30] bg-[#0B0C0E]">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={course.coverUrl}
              alt={course.title}
              loading="lazy"
              className="h-full w-full object-cover object-center"
            />
          </div>
        ) : (
          <div className="ac-neutral-box aspect-video" aria-hidden="true" />
        )}
        <div className="p-5">
          <div className="flex items-center justify-between gap-2">
            <span className="ac-mono text-[11px] font-semibold uppercase tracking-wider text-[#C8E600]">
              {course.academyChannelName}
            </span>
            {price ? <span className="ac-mono text-xs font-bold text-white">{price}</span> : null}
          </div>
          <h3 className="mt-2 text-lg font-bold leading-snug text-white">{course.title}</h3>
          {course.shortDescription ? (
            <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-[#9CA3AF]">
              {course.shortDescription}
            </p>
          ) : null}
          {course.instructorName ? (
            <p className="mt-3 text-xs font-medium text-[#D1D5DB]">{course.instructorName}</p>
          ) : null}
        </div>
      </div>
      <div className="flex items-center justify-between gap-2 border-t border-[#262A30] px-5 py-3">
        <span className="ac-mono text-[11px] text-[#9CA3AF]">{facts || "Structured course"}</span>
        <span className="ac-mono text-[11px] font-semibold text-[#C8E600]">Open →</span>
      </div>
    </Link>
  );
}

function EmptyCourseSlots({ count = 3, caption }: { count?: number; caption: string }) {
  return (
    <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
      {Array.from({ length: count }).map((_, index) => (
        <div key={index} className="border border-[#262A30] bg-[#141619]">
          <div className="ac-neutral-box aspect-video" aria-hidden="true" />
          <div className="p-5">
            <p className="text-xs text-[#9CA3AF]">{caption}</p>
          </div>
        </div>
      ))}
    </div>
  );
}

export function AcademyHomeView({
  courses,
  banners,
}: {
  courses: PublishedAcademyCourse[];
  banners: PublicAcademyBanner[];
}) {
  const [selectedChannel, setSelectedChannel] = React.useState<string>("all");
  const [selectedLevel, setSelectedLevel] = React.useState<string>("all");
  const [selectedAccess, setSelectedAccess] = React.useState<string>("all");

  const bannerBySlot = new Map(banners.map((b) => [b.slot, b]));
  const featureBanner = bannerBySlot.get("academy_feature");
  const sponsorBanner = bannerBySlot.get("academy_sponsor");

  const filteredCourses = courses.filter((course) => {
    if (selectedChannel !== "all" && course.academyChannelSlug !== selectedChannel) return false;
    if (selectedLevel !== "all" && course.level.toLowerCase() !== selectedLevel) return false;
    if (selectedAccess !== "all" && course.accessModel !== selectedAccess) return false;
    return true;
  });

  const skillsCourses = courses.filter(
    (course) => course.academyChannelSlug === "skills-and-training",
  );

  return (
    <main id="main-content" className="tngo-academy-r1">
      {/* 1. HERO */}
      <section className="border-b border-[#262A30] py-10 lg:py-14">
        <div className="ac-container">
          <div className="grid grid-cols-1 gap-8 border border-[#262A30] bg-[#141619] p-6 sm:p-10 lg:grid-cols-12 lg:items-center">
            <div className="lg:col-span-6">
              <div className="ac-mono flex items-center gap-2 text-xs font-semibold tracking-wider text-[#C8E600]">
                <span className="h-2 w-2 rounded-full bg-[#C8E600]" aria-hidden="true" />
                <span>TNGO ACADEMY · STRUCTURED TRAINING</span>
              </div>
              <h1 className="mt-3 text-4xl font-bold leading-[1.05] tracking-[-0.03em] text-white sm:text-5xl lg:text-6xl">
                Train With Discipline.{" "}
                <span className="block text-[#C8E600]">Own With Confidence.</span>
              </h1>
              <p className="mt-4 max-w-xl text-base leading-relaxed text-[#9CA3AF]">
                Structured firearms education, range drills, competition fundamentals, and bench
                gunsmithing taught by verified faculty across five dedicated channels.
              </p>
              <div className="mt-6 flex flex-wrap items-center gap-3">
                <Link prefetch={false} href="/academy/firearms-101" className="ac-btn-lime">
                  Start Firearms 101
                </Link>
                <Link prefetch={false} href="/academy/library" className="ac-btn-ghost">
                  My Learning
                </Link>
                <Link prefetch={false} href="/academy/teach" className="ac-btn-ghost">
                  Teach on TNGO
                </Link>
              </div>
            </div>

            <div className="lg:col-span-6">
              {featureBanner ? (
                featureBanner.destination ? (
                  <Link
                    prefetch={false}
                    href={featureBanner.destination}
                    className="block overflow-hidden border border-[#262A30] bg-[#0B0C0E]"
                  >
                    <div className="aspect-video overflow-hidden">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={featureBanner.imageUrl}
                        alt={featureBanner.altText || featureBanner.headline}
                        className="h-full w-full object-cover object-center"
                      />
                    </div>
                  </Link>
                ) : (
                  <div className="aspect-video overflow-hidden border border-[#262A30] bg-[#0B0C0E]">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={featureBanner.imageUrl}
                      alt={featureBanner.altText || featureBanner.headline}
                      className="h-full w-full object-cover object-center"
                    />
                  </div>
                )
              ) : (
                <div
                  className="ac-neutral-box aspect-video border border-[#262A30]"
                  aria-hidden="true"
                />
              )}
            </div>
          </div>
        </div>
      </section>

      {/* 2. FIVE OFFICIAL ACADEMY CHANNELS */}
      <section className="border-b border-[#262A30] py-12 lg:py-16">
        <div className="ac-container">
          <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#262A30] pb-5">
            <div>
              <p className="ac-mono text-xs font-semibold tracking-wider text-[#C8E600]">
                FIVE TRAINING CHANNELS
              </p>
              <h2 className="mt-1 text-2xl font-bold tracking-tight text-white sm:text-3xl">
                Choose Your Track
              </h2>
            </div>
            <form
              action="/search"
              method="get"
              className="flex w-full max-w-sm items-center gap-2"
              role="search"
            >
              <label htmlFor="academy-search-input" className="sr-only">
                Search courses
              </label>
              <input
                id="academy-search-input"
                type="search"
                name="q"
                placeholder="Search courses and drills"
                className="ac-search-input"
              />
              <button type="submit" className="ac-btn-ghost !min-h-[40px] !px-4">
                Search
              </button>
            </form>
          </div>

          <div className="mt-7 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-5">
            {academyChannels.map((channel, index) => {
              const count = courses.filter((c) => c.academyChannelSlug === channel.slug).length;
              const channelBanner = bannerBySlot.get(`${channel.slug}_feature`);
              return (
                <Link
                  key={channel.slug}
                  prefetch={false}
                  href={academyChannelPath(channel.slug)}
                  className="flex flex-col justify-between border border-[#262A30] bg-[#141619] transition-colors hover:border-[#C8E600]"
                >
                  <div>
                    {channelBanner ? (
                      <div className="aspect-video overflow-hidden border-b border-[#262A30] bg-[#0B0C0E]">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={channelBanner.imageUrl}
                          alt={channelBanner.altText || channel.name}
                          loading="lazy"
                          className="h-full w-full object-cover object-center"
                        />
                      </div>
                    ) : (
                      <div className="ac-neutral-box aspect-video" aria-hidden="true" />
                    )}
                    <div className="p-4">
                      <div className="flex items-center justify-between gap-2">
                        <span className="ac-mono text-[11px] font-semibold text-[#C8E600]">
                          0{index + 1}
                        </span>
                        {count > 0 ? (
                          <span className="ac-mono text-[11px] text-[#9CA3AF]">
                            {count} {count === 1 ? "course" : "courses"}
                          </span>
                        ) : null}
                      </div>
                      <h3 className="mt-1.5 text-base font-bold text-white">{channel.name}</h3>
                      <p className="mt-1.5 text-xs leading-relaxed text-[#9CA3AF]">
                        {CHANNEL_DESCRIPTIONS[channel.slug]}
                      </p>
                    </div>
                  </div>
                  <div className="border-t border-[#262A30] px-4 py-3">
                    <span className="ac-mono text-[11px] font-semibold text-[#C8E600]">
                      Explore channel →
                    </span>
                  </div>
                </Link>
              );
            })}
          </div>
        </div>
      </section>

      {/* 3. PUBLISHED COURSE CATALOGUE */}
      <section id="catalogue" className="border-b border-[#262A30] bg-[#0E1013] py-12 lg:py-16">
        <div className="ac-container">
          <div className="flex flex-col gap-4 border-b border-[#262A30] pb-6 lg:flex-row lg:items-end lg:justify-between">
            <div>
              <p className="ac-mono text-xs font-semibold tracking-wider text-[#C8E600]">
                COURSE CATALOGUE
              </p>
              <h2 className="mt-1 text-2xl font-bold tracking-tight text-white sm:text-3xl">
                Published Courses
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <label className="sr-only" htmlFor="ac-level-filter">
                Filter by level
              </label>
              <select
                id="ac-level-filter"
                value={selectedLevel}
                onChange={(e) => setSelectedLevel(e.target.value)}
                className="ac-select"
              >
                <option value="all">All levels</option>
                <option value="beginner">Beginner</option>
                <option value="intermediate">Intermediate</option>
                <option value="advanced">Advanced</option>
              </select>

              <label className="sr-only" htmlFor="ac-access-filter">
                Filter by price
              </label>
              <select
                id="ac-access-filter"
                value={selectedAccess}
                onChange={(e) => setSelectedAccess(e.target.value)}
                className="ac-select"
              >
                <option value="all">All access</option>
                <option value="free">Free</option>
                <option value="paid">Paid</option>
              </select>
            </div>
          </div>

          <div
            className="mt-5 flex flex-wrap items-center gap-2"
            role="group"
            aria-label="Filter courses by channel"
          >
            <button
              type="button"
              aria-pressed={selectedChannel === "all"}
              onClick={() => setSelectedChannel("all")}
              className="ac-chip"
            >
              All Channels
            </button>
            {academyChannels.map((channel) => (
              <button
                key={channel.slug}
                type="button"
                aria-pressed={selectedChannel === channel.slug}
                onClick={() => setSelectedChannel(channel.slug)}
                className="ac-chip"
              >
                {channel.name}
              </button>
            ))}
          </div>

          <div className="mt-7">
            {filteredCourses.length > 0 ? (
              <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
                {filteredCourses.map((course) => (
                  <CourseCard key={course.id} course={course} />
                ))}
              </div>
            ) : (
              <EmptyCourseSlots
                count={3}
                caption="Published Academy courses matching this selection appear here."
              />
            )}
          </div>
        </div>
      </section>

      {/* 4. SKILLS AND TRAINING ROW */}
      <section className="border-b border-[#262A30] py-12 lg:py-16">
        <div className="ac-container">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#262A30] pb-5">
            <div>
              <p className="ac-mono text-xs font-semibold tracking-wider text-[#C8E600]">
                RANGE STANDARDS
              </p>
              <h2 className="mt-1 text-2xl font-bold tracking-tight text-white sm:text-3xl">
                Skills and Training
              </h2>
            </div>
            <Link
              prefetch={false}
              href="/academy/skills-and-training"
              className="ac-btn-ghost !min-h-[40px] !text-xs"
            >
              View Skills and Training →
            </Link>
          </div>

          <div className="mt-7">
            {skillsCourses.length > 0 ? (
              <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
                {skillsCourses.slice(0, 3).map((course) => (
                  <CourseCard key={course.id} course={course} />
                ))}
              </div>
            ) : (
              <EmptyCourseSlots
                count={3}
                caption="Published Skills and Training courses appear here."
              />
            )}
          </div>
        </div>
      </section>

      {/* 5. OPTIONAL ACTIVE SPONSOR BANNER FROM /studio/academy CMS */}
      {sponsorBanner ? (
        <section className="border-b border-[#262A30] bg-[#141619] py-10">
          <div className="ac-container">
            {sponsorBanner.destination ? (
              <Link
                prefetch={false}
                href={sponsorBanner.destination}
                className="block overflow-hidden border border-[#262A30] bg-[#0B0C0E]"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={sponsorBanner.imageUrl}
                  alt={sponsorBanner.altText || sponsorBanner.headline}
                  className="max-h-[260px] w-full object-cover object-center"
                />
              </Link>
            ) : (
              <div className="overflow-hidden border border-[#262A30] bg-[#0B0C0E]">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={sponsorBanner.imageUrl}
                  alt={sponsorBanner.altText || sponsorBanner.headline}
                  className="max-h-[260px] w-full object-cover object-center"
                />
              </div>
            )}
          </div>
        </section>
      ) : null}

      {/* 6. ACADEMY STANDARDS & INSTRUCTOR FACULTY CTA */}
      <section className="py-12 lg:py-16">
        <div className="ac-container">
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            {ACADEMY_STANDARDS.map((item) => (
              <div key={item.code} className="border border-[#262A30] bg-[#141619] p-6">
                <span className="ac-mono text-xs font-semibold text-[#C8E600]">{item.code}</span>
                <h3 className="mt-2 text-xl font-bold text-white">{item.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-[#9CA3AF]">{item.detail}</p>
              </div>
            ))}
          </div>

          <div className="mt-8 grid grid-cols-1 gap-6 border border-[#262A30] bg-[#141619] p-7 lg:grid-cols-12 lg:items-center lg:p-10">
            <div className="lg:col-span-8">
              <p className="ac-mono text-xs font-semibold tracking-wider text-[#C8E600]">
                INSTRUCTOR FACULTY
              </p>
              <h2 className="mt-2 text-2xl font-bold tracking-tight text-white sm:text-3xl">
                Publish Structured Courses on TNGO Academy
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-[#9CA3AF]">
                Certified instructors, armorers, and competition coaches can apply to build
                chaptered courses, host drills, and reach verified adult shooters directly.
              </p>
            </div>
            <div className="flex flex-wrap gap-3 lg:col-span-4 lg:justify-end">
              <Link prefetch={false} href="/academy/teach" className="ac-btn-lime">
                Apply to Teach
              </Link>
              <Link prefetch={false} href="/enquire?topic=instructors" className="ac-btn-ghost">
                Contact Academy Desk
              </Link>
            </div>
          </div>
        </div>
      </section>
    </main>
  );
}
