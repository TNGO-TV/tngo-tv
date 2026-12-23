"use client";

import React from "react";
import Link from "../visitor-navigation";
import { academyChannels, academyChannelPath } from "../../lib/domain/academy-layout";
import type { PublishedAcademyCourse } from "../../lib/server/academy-public";
import type { PublicAcademyBanner } from "../../lib/server/academy-banners";
import { Photo, PhotoHero } from "../ui/photo-page";
import { academyChannelPhoto } from "./_ui/channel-photos";
import { CourseCard } from "./_ui/course-card";

/** One plain line when a course list is empty; never rows of placeholder cards. */
function EmptyCourseMessage({ text }: { text: string }) {
  return <p className="academyNoCourses">{text}</p>;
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
    <main id="main-content" className="tv-surface tv-surface-light">
      <PhotoHero
        title="TNGO Academy"
        lede="Courses in firearms, hunting, survival, fishing and the outdoors."
        media={
          featureBanner ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={featureBanner.imageUrl}
              alt={featureBanner.altText || featureBanner.headline}
              fetchPriority="high"
            />
          ) : undefined
        }
      >
        <Link prefetch={false} href="/academy/firearms-101" className="tv-btn-lime">
          Start Firearms 101
        </Link>
        <Link prefetch={false} href="/academy/library" className="tv-btn-ghost photoHeroSecond">
          My Learning
        </Link>
        {featureBanner?.destination ? (
          <Link
            prefetch={false}
            href={featureBanner.destination}
            section="academy"
            className="tv-btn-ghost photoHeroSecond"
          >
            {featureBanner.headline}
          </Link>
        ) : null}
      </PhotoHero>

      <section className="photoSection">
        <div className="tv-container">
          <h2>Channels</h2>
          <ul className="photoCards" data-columns="five">
            {academyChannels.map((channel) => {
              const count = courses.filter((c) => c.academyChannelSlug === channel.slug).length;
              const channelBanner = bannerBySlot.get(`${channel.slug}_feature`);
              return (
                <li key={channel.slug}>
                  <Link
                    prefetch={false}
                    href={academyChannelPath(channel.slug)}
                    className="photoCard"
                  >
                    <span className="photoCardMedia">
                      {channelBanner ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={channelBanner.imageUrl}
                          alt={channelBanner.altText || channel.name}
                          loading="lazy"
                        />
                      ) : (
                        <Photo
                          photo={academyChannelPhoto(channel.slug)}
                          sizes="(min-width: 1000px) 640px, (min-width: 640px) 50vw, 100vw"
                        />
                      )}
                    </span>
                    <h3>{channel.name}</h3>
                    <p>{channel.description}</p>
                    <span className="photoLink">
                      {count > 0
                        ? `${count} ${count === 1 ? "course" : "courses"}`
                        : "Open channel"}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      </section>

      {/* Published courses. The filters appear once there is something to filter. */}
      <section id="catalogue" className="photoSection photoSection--raised">
        <div className="tv-container">
          <div className="photoSectionHead">
            <h2>Courses</h2>
            {courses.length > 0 ? (
              <div className="flex flex-wrap items-center gap-3">
                <label className="sr-only" htmlFor="ac-level-filter">
                  Filter by level
                </label>
                <select
                  id="ac-level-filter"
                  value={selectedLevel}
                  onChange={(e) => setSelectedLevel(e.target.value)}
                  className="tv-select"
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
                  className="tv-select"
                >
                  <option value="all">All access</option>
                  <option value="free">Free</option>
                  <option value="paid">Paid</option>
                </select>
              </div>
            ) : null}
          </div>
          {courses.length > 0 ? (
            <div
              className="mt-5 flex flex-wrap items-center gap-2"
              role="group"
              aria-label="Filter courses by channel"
            >
              <button
                type="button"
                aria-pressed={selectedChannel === "all"}
                onClick={() => setSelectedChannel("all")}
                className="tv-chip"
              >
                All Channels
              </button>
              {academyChannels.map((channel) => (
                <button
                  key={channel.slug}
                  type="button"
                  aria-pressed={selectedChannel === channel.slug}
                  onClick={() => setSelectedChannel(channel.slug)}
                  className="tv-chip"
                >
                  {channel.name}
                </button>
              ))}
            </div>
          ) : null}
          <div className="academyCourseList">
            {filteredCourses.length > 0 ? (
              <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
                {filteredCourses.map((course) => (
                  <CourseCard key={course.id} course={course} />
                ))}
              </div>
            ) : (
              <EmptyCourseMessage
                text={
                  courses.length > 0
                    ? "No courses match this selection."
                    : "No Academy courses are published yet."
                }
              />
            )}
          </div>
        </div>
      </section>

      {/* 4. SKILLS AND TRAINING ROW (only when it has published courses) */}
      {skillsCourses.length > 0 ? (
        <section className="py-8 lg:py-10">
          <div className="tv-container">
            <div className="flex flex-wrap items-center justify-between gap-4 pb-5">
              <div>
                <h2 className="mt-1 text-2xl font-bold tracking-tight text-white sm:text-3xl">
                  Skills and Training
                </h2>
              </div>
              <Link
                prefetch={false}
                href="/academy/skills-and-training"
                className="tv-btn-ghost !min-h-[40px] !text-xs"
              >
                View Skills and Training
              </Link>
            </div>

            <div className="mt-7">
              <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
                {skillsCourses.slice(0, 3).map((course) => (
                  <CourseCard key={course.id} course={course} />
                ))}
              </div>
            </div>
          </div>
        </section>
      ) : null}

      {/* 5. OPTIONAL ACTIVE SPONSOR BANNER FROM /studio/academy CMS */}
      {sponsorBanner ? (
        <section className="py-10">
          <div className="tv-container">
            {sponsorBanner.destination ? (
              <Link
                prefetch={false}
                href={sponsorBanner.destination}
                section="academy"
                paidPlacement={sponsorBanner.slot === "academy_sponsor"}
                className="block overflow-hidden bg-tv-ink"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={sponsorBanner.imageUrl}
                  alt={sponsorBanner.altText || sponsorBanner.headline}
                  className="max-h-[260px] w-full object-cover object-center"
                />
              </Link>
            ) : (
              <div className="overflow-hidden bg-tv-ink">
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

      <section className="photoSection">
        <div className="tv-container">
          <h2>Teach on TNGO</h2>
          <p>
            If you teach firearms, hunting, survival or fishing, you can publish your course here.
          </p>
          <div className="photoActions">
            <Link prefetch={false} href="/academy/teach" className="tv-btn-lime">
              Apply to teach
            </Link>
            <Link prefetch={false} href="/enquire?intent=teaching" className="tv-btn-ghost">
              Contact Us
            </Link>
          </div>
        </div>
      </section>
    </main>
  );
}
