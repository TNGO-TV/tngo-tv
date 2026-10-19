import Link from "next/link";
import { listPublishedAcademyCourses } from "../../lib/server/academy-public";
import { academyChannels, academyChannelPath } from "../../lib/domain/academy-layout";
import { AcademyCourseTile, AcademyFooter } from "./academy-components";
import "./academy-v2.css";

export default async function AcademyPage() {
  const courses = await listPublishedAcademyCourses().catch(() => []);
  return (
    <main className="academyPage acHome">
      <div className="acWrap">
        <div className="acHero acMedia" role="presentation" />
        <section className="acSection" aria-labelledby="academy-channels">
          <h2 id="academy-channels">Channels</h2>
          <div className="acChannels">
            {academyChannels.map((channel) => (
              <Link key={channel.slug} className="acTile" href={academyChannelPath(channel.slug)}>
                <span className="acMedia" />
                <span className="acTitle">{channel.name}</span>
              </Link>
            ))}
          </div>
        </section>
        {courses.length > 0 && (
          <section className="acSection" aria-labelledby="academy-courses">
            <h2 id="academy-courses">Courses</h2>
            <div className="acRow">{courses.map((course) => <AcademyCourseTile key={course.id} course={course} />)}</div>
          </section>
        )}
        <Link className="acButton" href="/academy/teach">Teach on TNGO</Link>
      </div>
      <AcademyFooter />
    </main>
  );
}
