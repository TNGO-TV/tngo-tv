import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { listPublishedAcademyCourses, type PublishedAcademyCourse } from "../../../lib/server/academy-public";
import { academyChannelBySlug, academyChannelPath, academyChannels } from "../../../lib/domain/academy-layout";
import { CourseFilmRow, Media, MediaRow, TeachBand } from "./media";

export function academyChannelMetadata(slug: string): Metadata {
  const channel = academyChannelBySlug(slug);
  return channel ? { title: `${channel.name} | TNGO Academy`, alternates: { canonical: academyChannelPath(channel.slug) } } : {};
}

/** One template for the five Academy channels: hero, course films, Stories, Flares, other channels. */
export async function AcademyChannelPage({ slug }: { slug: string }) {
  const channel = academyChannelBySlug(slug);
  if (!channel) notFound();
  const courses: PublishedAcademyCourse[] = await listPublishedAcademyCourses(channel.slug).catch(() => []);
  const others = academyChannels.filter((other) => other.slug !== channel.slug);
  return (
    <main className="taPage" data-academy="channel" data-channel={channel.slug}>
      <section className="taHero" aria-labelledby="channel-title">
        <Media />
        <div className="taHeroBar"><h1 id="channel-title">{channel.name}</h1></div>
      </section>
      <section className="taSection" aria-labelledby="channel-courses">
        <header className="taHead"><h2 id="channel-courses">{channel.name} courses</h2></header>
        <CourseFilmRow courses={courses} min={8} grid />
      </section>
      <section className="taSection" aria-labelledby="channel-stories">
        <header className="taHead"><h2 id="channel-stories">{channel.name} Stories</h2></header>
        <MediaRow kind="story" count={6} />
      </section>
      <section className="taSection" aria-labelledby="channel-flares">
        <header className="taHead"><h2 id="channel-flares">{channel.name} Flares</h2></header>
        <MediaRow kind="flare" count={5} />
      </section>
      <section className="taSection" aria-labelledby="more-channels">
        <header className="taHead"><h2 id="more-channels">More channels</h2></header>
        <div className="taRow">
          {others.map((other) => (
            <Link key={other.slug} className="taTile" href={academyChannelPath(other.slug)}>
              <Media />
              <span className="taTitle">{other.name}</span>
            </Link>
          ))}
        </div>
      </section>
      <TeachBand />
    </main>
  );
}
