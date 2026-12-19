import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { brandDisplayName } from "../../../manufacturers/brand-page";
import { getVerifiedBrandChannel } from "../../../../lib/server/founding-brand-channels";
import { getBrandLibraryMedia } from "../../../../lib/server/brand-presentation";
import { VideoBadge } from "../../../channels/video-badge";
import type { BrandMediaTile } from "../../../../lib/domain/brand-presentation";
import { PageHead } from "../../../ui/page-head";
import "../../../channels/channel-page.css";

export const dynamic = "force-dynamic";
type Props = {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ q?: string | string[] }>;
};
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const channel = slug === "proof-research" ? null : await getVerifiedBrandChannel(slug);
  if (!channel) return {};
  return {
    title: `${channel.name} Video Library | TNGO TV`,
    description: `Browse published videos from ${channel.name}, including instructional videos and earlier releases.`,
    alternates: { canonical: `${channel.channelPath}/library` },
  };
}

function Grid({
  items,
  kind,
  label,
  empty,
  eagerFirst = false,
}: {
  items: BrandMediaTile[];
  kind: "film" | "story";
  label: string;
  empty: string;
  eagerFirst?: boolean;
}) {
  if (!items.length) return <p className="tv-empty">{empty}</p>;
  return (
    <ul className={`channelGrid channelGrid--${kind}`}>
      {items.map((item, index) => (
        <li key={item.id}>
          <a
            className="channelTile"
            href={item.href}
            data-member-action={kind === "story" ? "story" : "film"}
            data-tv-focus=""
          >
            {item.image ? (
              <img
                src={item.image}
                srcSet={item.srcSet}
                width={item.width}
                height={item.height}
                alt=""
                loading={eagerFirst && index === 0 ? "eager" : "lazy"}
                decoding="async"
              />
            ) : (
              <span className="channelTileMedia tv-neutral-box" />
            )}
            <VideoBadge durationMs={item.durationMs} />
            <h3>{item.title}</h3>
            <p>{item.label ?? label}</p>
          </a>
        </li>
      ))}
    </ul>
  );
}

/** The brand's video library: a film search, all films and all Stories. */
export default async function BrandVideoLibraryPage({ params, searchParams }: Props) {
  const { slug } = await params;
  const channel = slug === "proof-research" ? null : await getVerifiedBrandChannel(slug);
  if (!channel) notFound();
  const raw = (await searchParams).q;
  const query = (Array.isArray(raw) ? raw[0] : raw)?.trim() ?? "";
  const name = brandDisplayName(channel);
  const { films, stories } = await getBrandLibraryMedia(channel);
  const matches = query
    ? films.filter((film) => film.title.toLowerCase().includes(query.toLowerCase()))
    : films;
  return (
    <div className="tv-surface channelView">
      <PageHead
        crumbs={[
          { label: "Brands", href: "/brands" },
          { label: name, href: channel.channelPath },
          { label: "Library" },
        ]}
        eyebrow="Video library"
        title={name}
      >
        <form
          className="channelSearch"
          action={`${channel.channelPath}/library`}
          method="get"
          role="search"
        >
          <label className="tv-field">
            <span>Search films</span>
            <input className="tv-input" type="search" name="q" defaultValue={query} />
          </label>
          <button type="submit" className="tv-btn-ghost">
            Search
          </button>
        </form>
      </PageHead>
      <main className="tv-container channelBody">
        <section className="channelRow" aria-label="Films">
          <header>
            <h2>{query ? `Films matching “${query}”` : "Films"}</h2>
          </header>
          <Grid
            items={matches}
            kind="film"
            label={name}
            eagerFirst
            empty={query ? `No films from ${name} match “${query}”.` : `${name} has no films yet.`}
          />
        </section>
        <section className="channelRow" aria-label="Stories">
          <header>
            <h2>Stories</h2>
          </header>
          <Grid items={stories} kind="story" label={name} empty={`${name} has no Stories yet.`} />
        </section>
      </main>
    </div>
  );
}
