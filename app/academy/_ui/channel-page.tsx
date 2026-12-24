import { notFound } from "next/navigation";
import type { Metadata } from "next";
import {
  academyChannelBySlug,
  academyChannelPath,
  academyChannels,
} from "../../../lib/domain/academy-layout";
import { filterAcademyCourses, type CourseFilters } from "../../../lib/domain/academy-catalogue";
import { listPublishedAcademyCourses } from "../../../lib/server/academy-source";
import Link from "../../visitor-navigation";
import { humanize } from "../academy-components";
import { CourseGrid } from "./course-card";
import { Photo, PhotoHero } from "../../ui/photo-page";
import { academyChannelPhoto } from "./channel-photos";
import { AcademyChannelRow } from "./channel-row";

type Search = Promise<Record<string, string | string[] | undefined>>;

const lengthOptions = [
  { value: "", label: "Any length" },
  { value: "short", label: "Under 1 hour" },
  { value: "medium", label: "1–3 hours" },
  { value: "long", label: "Over 3 hours" },
];
const priceOptions = [
  { value: "", label: "All prices" },
  { value: "free", label: "Free" },
  { value: "paid", label: "Paid" },
];

export function academyChannelMetadata(slug: string): Metadata {
  const channel = academyChannelBySlug(slug);
  return channel
    ? {
        title: `${channel.name} | TNGO Academy`,
        description: channel.description,
        alternates: { canonical: academyChannelPath(channel.slug) },
      }
    : {};
}

/** One Academy channel: the other channels, Level / Length / Price filters (a plain GET form)
 * and the channel's published courses. */
export async function AcademyChannelPage({
  slug,
  searchParams,
}: {
  slug: string;
  searchParams?: Search;
}) {
  const channel = academyChannelBySlug(slug);
  if (!channel) notFound();
  const query = (await searchParams) ?? {};
  const pick = (key: keyof CourseFilters) => {
    const value = query[key];
    return typeof value === "string" && value ? value : undefined;
  };
  const filters: CourseFilters = {
    level: pick("level"),
    length: pick("length"),
    price: pick("price"),
  };
  const all = await listPublishedAcademyCourses(channel.slug);
  const levels = [...new Set(all.map((course) => course.level).filter(Boolean))].sort();
  const courses = filterAcademyCourses(all, filters);
  const filtered = Boolean(filters.level || filters.length || filters.price);
  const select = (
    name: keyof CourseFilters,
    label: string,
    options: Array<{ value: string; label: string }>,
  ) => (
    <label className="tv-field">
      {label}
      <select className="tv-select" name={name} defaultValue={filters[name] ?? ""}>
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </label>
  );
  const photo = academyChannelPhoto(channel.slug);
  return (
    <main id="main-content" className="tv-surface tv-surface-light">
      <PhotoHero
        title={channel.name}
        lede={channel.description}
        before={
          <nav aria-label="Breadcrumb">
            <ol className="tv-crumbs photoHeroCrumbs">
              <li>
                <Link prefetch={false} href="/academy">
                  Academy
                </Link>
              </li>
              <li>
                <span aria-current="page">{channel.name}</span>
              </li>
            </ol>
          </nav>
        }
        media={<Photo photo={photo} sizes="100vw" eager />}
        copyRight={photo.copyRight}
      />
      <section className="photoSection" aria-labelledby="channel-courses">
        <div className="tv-container">
          <div className="flex flex-wrap items-end justify-between gap-6">
            <div>
              <h2 id="channel-courses" className="tv-h2">
                {all.length
                  ? `${courses.length} ${courses.length === 1 ? "course" : "courses"}`
                  : "Teach on TNGO"}
              </h2>
            </div>
            {all.length ? (
              <form
                method="get"
                className="flex flex-wrap items-end gap-3"
                aria-label="Filter courses"
              >
                {select("level", "Level", [
                  { value: "", label: "All levels" },
                  ...levels.map((level) => ({ value: level, label: humanize(level) })),
                ])}
                {select("length", "Length", lengthOptions)}
                {select("price", "Price", priceOptions)}
                <button type="submit" className="tv-btn-ghost">
                  Apply
                </button>
                {filtered ? (
                  <Link
                    prefetch={false}
                    href={academyChannelPath(channel.slug)}
                    className="tv-btn-ghost"
                  >
                    Clear
                  </Link>
                ) : null}
              </form>
            ) : null}
          </div>
          {all.length ? (
            <div className="academyCourseList">
              <CourseGrid
                courses={courses}
                empty="No courses in this channel match those filters."
              />
            </div>
          ) : (
            <div className="academyNoCourses">
              <p>
                Build your course once and teach it to shooters everywhere, under your own name.
              </p>
              <Link prefetch={false} href="/enquire?intent=teaching" className="tv-btn-lime">
                Teach a course
              </Link>
            </div>
          )}
        </div>
      </section>
      <section className="photoSection photoSection--raised" aria-labelledby="other-channels">
        <div className="tv-container">
          <h2 id="other-channels">Other subjects</h2>
          <AcademyChannelRow
            label="Other subjects"
            channels={academyChannels.filter((item) => item.slug !== channel.slug)}
          />
        </div>
      </section>
    </main>
  );
}
