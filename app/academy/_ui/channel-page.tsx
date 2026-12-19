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
import { PageHead } from "../../ui/page-head";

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
  return (
    <main id="main-content" className="tv-surface tv-surface-light">
      <PageHead
        crumbs={[{ label: "Academy", href: "/academy" }, { label: channel.name }]}
        eyebrow="Academy channel"
        title={channel.name}
        lede={channel.description}
      >
        <nav aria-label="Academy channels" className="mt-8 flex flex-wrap gap-2">
          {academyChannels.map((item) => (
            <Link
              key={item.slug}
              prefetch={false}
              href={academyChannelPath(item.slug)}
              className="tv-chip"
              aria-current={item.slug === channel.slug ? "page" : undefined}
            >
              {item.name}
            </Link>
          ))}
        </nav>
      </PageHead>
      <section className="tv-section" aria-labelledby="channel-courses">
        <div className="tv-container">
          <div className="flex flex-wrap items-end justify-between gap-6">
            <div>
              <p className="tv-eyebrow">Courses</p>
              <h2 id="channel-courses" className="tv-h2">
                {courses.length} {courses.length === 1 ? "course" : "courses"}
              </h2>
            </div>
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
          </div>
          <div className="mt-8">
            <CourseGrid
              courses={courses}
              empty={
                filtered
                  ? "No courses in this channel match those filters."
                  : `No courses are published in ${channel.name} yet.`
              }
            />
          </div>
        </div>
      </section>
    </main>
  );
}
