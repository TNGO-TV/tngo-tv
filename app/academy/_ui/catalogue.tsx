"use client";
import Link from "next/link";
import { useState } from "react";
import type { PublishedAcademyCourse } from "../../../lib/server/academy-public";
import { academyChannels, academyChannelPath } from "../../../lib/domain/academy-layout";
import { ACADEMY_CHANNEL_PLACECARDS, ACADEMY_HOME_PLACECARDS, filterAcademyCourses, type CourseFilters } from "../../../lib/domain/academy-catalogue";
import { CourseCard } from "./course-card";
import { EmptyTiles } from "./media";
import { humanize } from "../academy-components";

/** Channel overview tiles (Figma Academy home Channels row). Names are the five approved channels. */
function ChannelTiles() {
  return <section className="taSection" aria-labelledby="academy-channels">
    <header className="taHead"><h2 id="academy-channels">Channels</h2></header>
    <div className="taRow isChannels" aria-label="Academy channels">
      {academyChannels.map((channel) => (
        <Link key={channel.slug} className="taTile" href={academyChannelPath(channel.slug)}>
          <span className="taMedia" aria-hidden="true" />
          <span className="taTitle">{channel.name}</span>
        </Link>
      ))}
    </div>
  </section>;
}

export function AcademyCatalogue({ courses, channelSlug }: { courses: PublishedAcademyCourse[]; channelSlug?: string }) {
  const [filters, setFilters] = useState<CourseFilters>({});
  const levels = [...new Set(courses.map((course) => course.level).filter(Boolean))].sort();
  const filtered = filterAcademyCourses(courses, filters);
  const channels = academyChannels.filter((channel) => !channelSlug || channel.slug === channelSlug);
  const placecardCount = channelSlug ? ACADEMY_CHANNEL_PLACECARDS : ACADEMY_HOME_PLACECARDS;
  return <>
    {!channelSlug && <ChannelTiles />}
    {courses.length > 0 && <div className="acFilters" role="group" aria-label="Course filters">
      <label>Level<select value={filters.level ?? ""} onChange={(event) => setFilters({ ...filters, level: event.target.value })}><option value="">All levels</option>{levels.map((level) => <option key={level} value={level}>{humanize(level)}</option>)}</select></label>
      <label>Length<select value={filters.length ?? ""} onChange={(event) => setFilters({ ...filters, length: event.target.value })}><option value="">Any length</option><option value="short">Under 1 hour</option><option value="medium">1–3 hours</option><option value="long">Over 3 hours</option></select></label>
      <label>Price<select value={filters.price ?? ""} onChange={(event) => setFilters({ ...filters, price: event.target.value })}><option value="">All prices</option><option value="free">Free</option><option value="paid">Paid</option></select></label>
    </div>}
    {channels.map((channel) => {
      const items = filtered.filter((course) => course.academyChannelSlug === channel.slug);
      return <section className="taSection" key={channel.slug} aria-labelledby={`courses-${channel.slug}`}>
        <header className="taHead"><h2 id={`courses-${channel.slug}`}>{channel.name}</h2>{!channelSlug && <Link className="taMore" href={academyChannelPath(channel.slug)}>More</Link>}</header>
        <div className={channelSlug ? "acCourseGrid" : "acCourseRow"} tabIndex={0} style={{ "--ac-cards": Math.max(items.length, items.length ? items.length : placecardCount) } as React.CSSProperties} aria-label={`${channel.name} courses`}>
          {items.length > 0
            ? items.map((course) => <CourseCard course={course} key={course.id} />)
            : <EmptyTiles count={placecardCount} />}
        </div>
      </section>;
    })}
  </>;
}
