import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { listPublishedAcademyCourses } from "../../lib/server/academy-public";
import { academyChannelBySlug } from "../../lib/domain/academy-layout";
import { AcademyCourseTile, AcademyFooter } from "./academy-components";
import "./academy-v2.css";

export function academyChannelMetadata(slug: string): Metadata {
  const channel = academyChannelBySlug(slug);
  return channel ? { title: `${channel.name} | TNGO Academy` } : {};
}

/** One template for all five Academy channel pages: channel name and its 16:9 course grid. */
export async function AcademyChannelView({ slug }: { slug: string }) {
  const channel = academyChannelBySlug(slug);
  if (!channel) notFound();
  const courses = await listPublishedAcademyCourses(channel.slug).catch(() => []);
  return (
    <main className="academyPage acChannel">
      <div className="acWrap">
        <h1 className="acHeading">{channel.name}</h1>
        <div className="acGrid">
          {courses.length > 0
            ? courses.map((course) => <AcademyCourseTile key={course.id} course={course} />)
            : [0, 1, 2, 3].map((i) => <span key={i} className="acTile" aria-hidden="true"><span className="acMedia" /><span className="acBar" /></span>)}
        </div>
      </div>
      <AcademyFooter />
    </main>
  );
}
