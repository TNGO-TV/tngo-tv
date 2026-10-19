import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { academyChannelBySlug, academyChannelPath, academyChannels } from "../../../lib/domain/academy-layout";
import { Media } from "./media";
import { AcademyReviewHero, CoursePlaceholder } from "./review-layout";

export function academyChannelMetadata(slug: string): Metadata {
  const channel = academyChannelBySlug(slug);
  return channel ? { title: `${channel.name} | TNGO Academy`, alternates: { canonical: academyChannelPath(channel.slug) } } : {};
}

export function AcademyChannelPage({ slug }: { slug: string }) {
  const channel = academyChannelBySlug(slug);
  if (!channel) notFound();
  return (
    <main className="taPage taReviewPage" data-academy="channel" data-channel={channel.slug}>
      <AcademyReviewHero title={channel.name} />
      <section className="taSection" id="courses" aria-labelledby="channel-courses">
        <header className="taHead"><h2 id="channel-courses">Courses</h2></header>
        <CoursePlaceholder />
      </section>
      <section className="taSection" aria-labelledby="more-channels">
        <header className="taHead"><h2 id="more-channels">More channels</h2></header>
        <div className="taRow" tabIndex={0} aria-label="More Academy channels">
          {academyChannels.filter((other) => other.slug !== channel.slug).map((other) => (
            <Link key={other.slug} className="taTile" href={academyChannelPath(other.slug)}>
              <Media /><span className="taTitle">{other.name}</span>
            </Link>
          ))}
        </div>
      </section>
    </main>
  );
}
