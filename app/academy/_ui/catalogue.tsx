"use client";
import Link from "next/link";
import { useState } from "react";
import type { PublishedAcademyCourse } from "../../../lib/server/academy-public";
import { academyChannels, academyChannelPath } from "../../../lib/domain/academy-layout";
import { filterAcademyCourses, type CourseFilters } from "../../../lib/domain/academy-catalogue";
import { CourseCard } from "./course-card";
import { humanize } from "../academy-components";

export function AcademyCatalogue({ courses, channelSlug }: { courses: PublishedAcademyCourse[]; channelSlug?: string }) {
  const [filters, setFilters] = useState<CourseFilters>({});
  const levels = [...new Set(courses.map((course) => course.level).filter(Boolean))].sort();
  const filtered = filterAcademyCourses(courses, filters);
  const channels = academyChannels.filter((channel) => !channelSlug || channel.slug === channelSlug);
  return <>
    {courses.length > 0 && <div className="acFilters" role="group" aria-label="Course filters">
      <label>Level<select value={filters.level ?? ""} onChange={(event) => setFilters({ ...filters, level: event.target.value })}><option value="">All levels</option>{levels.map((level) => <option key={level} value={level}>{humanize(level)}</option>)}</select></label>
      <label>Length<select value={filters.length ?? ""} onChange={(event) => setFilters({ ...filters, length: event.target.value })}><option value="">Any length</option><option value="short">Under 1 hour</option><option value="medium">1–3 hours</option><option value="long">Over 3 hours</option></select></label>
      <label>Price<select value={filters.price ?? ""} onChange={(event) => setFilters({ ...filters, price: event.target.value })}><option value="">All prices</option><option value="free">Free</option><option value="paid">Paid</option></select></label>
    </div>}
    {channels.map((channel) => {
      const items = filtered.filter((course) => course.academyChannelSlug === channel.slug);
      if (!items.length) return null;
      return <section className="taSection" key={channel.slug} aria-labelledby={`courses-${channel.slug}`}>
        <header className="taHead"><h2 id={`courses-${channel.slug}`}>{channel.name}</h2>{!channelSlug && <Link className="taMore" href={academyChannelPath(channel.slug)}>More</Link>}</header>
        <div className={channelSlug ? "acCourseGrid" : "acCourseRow"} tabIndex={0} style={{ "--ac-cards": items.length } as React.CSSProperties} aria-label={`${channel.name} courses`}>{items.map((course) => <CourseCard course={course} key={course.id} />)}</div>
      </section>;
    })}
  </>;
}
