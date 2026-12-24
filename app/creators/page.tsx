import React from "react";
import { logError } from "../../lib/server/log";
import type { Metadata } from "next";
import { CREATOR_SIGN_UP_PATH } from "../../lib/domain/creator-signup";
import {
  getCreatorHomeRows,
  type CreatorHomeMedia,
  type CreatorHomeRows,
} from "../../lib/server/creator-home";
import { AgeGateBoundary } from "../age-gate";
import Link from "../visitor-navigation";
import { Facts, Photo, PhotoHero, PhotoSplit } from "../ui/photo-page";

export const metadata: Metadata = {
  alternates: { canonical: "/creators" },
  title: "Creators | TNGO TV",
};

export const dynamic = "force-dynamic";

const WORKFLOW_STEPS = [
  {
    title: "Open your channel",
    body: "Join TNGO, choose your channel name and finish creator sign-up.",
  },
  {
    title: "Post your first film",
    body: "Upload Films in widescreen, Stories in vertical video and Flares as photos, all from one studio.",
  },
  {
    title: "Follow your views and income",
    body: "Open Creator Studio any time to see what people watched and what you earned.",
  },
] as const;

function CreatorMediaRow({
  id,
  title,
  kind,
  aspectClass,
  items,
  moreHref,
  moreLabel,
}: {
  id: string;
  title: string;
  kind: "film" | "story" | "flare";
  aspectClass: string;
  items: CreatorHomeMedia[];
  moreHref: string;
  moreLabel: string;
}) {
  // A row with nothing published is not drawn: never rows of empty placeholder cards.
  if (items.length === 0) return null;
  return (
    <section id={id} className="photoSection">
      <div className="tv-container">
        <div className="photoSectionHead">
          <h2>{title}</h2>
          <Link prefetch={false} href={moreHref} className="photoLink">
            {moreLabel}
          </Link>
        </div>
        <ul className="photoCards" data-columns={kind === "film" ? "3" : "4"}>
          {items.slice(0, kind === "film" ? 6 : 4).map((item) => (
            <li key={item.id}>
              <Link prefetch={false} href={item.href} className="photoCard">
                {item.image ? (
                  <span className={`photoCardMedia ${aspectClass}`}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={item.image} alt={item.alt || item.title} loading="lazy" />
                  </span>
                ) : (
                  <span
                    className={`tv-neutral-box photoCardMedia ${aspectClass}`}
                    data-placeholder-kind={kind}
                    aria-hidden="true"
                  />
                )}
                <h3>{item.title}</h3>
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

export default async function CreatorsPage() {
  let rows: CreatorHomeRows = { films: [], stories: [], flares: [] };
  try {
    rows = await getCreatorHomeRows();
  } catch (error) {
    const failure = error as { name?: string; status?: number } | null;
    if (
      failure?.name !== "AbortError" &&
      !(failure?.status !== undefined && failure.status >= 400 && failure.status < 500)
    ) {
      logError("public.creators.index", error);
    }
  }

  return (
    <>
      <AgeGateBoundary />
      <main id="main-content" className="tv-surface tv-surface-light">
        <PhotoHero
          title="Make films for shooters"
          lede="Post range days, builds, matches and hunts on your own TNGO channel, for people who shoot."
          media={
            <Photo
              photo={{
                name: "creators",
                alt: "A hunter with a rifle and pack climbs a rocky hillside above a dry valley",
                banner: true,
              }}
              sizes="100vw"
              eager
            />
          }
        >
          <Link prefetch={false} href={CREATOR_SIGN_UP_PATH} className="tv-btn-lime">
            Become a creator
          </Link>
          <Link prefetch={false} href="/watch" className="tv-btn-ghost photoHeroSecond">
            Watch films
          </Link>
        </PhotoHero>

        <section className="photoSection">
          <div className="tv-container">
            <PhotoSplit
              title="Your films stay yours"
              media={
                <Photo
                  photo={{
                    name: "creator-channel",
                    alt: "A bearded man in ear protection fires a pistol, brass in the air",
                  }}
                  sizes="(min-width: 900px) 55vw, 100vw"
                />
              }
            >
              <p>
                Publishing on TNGO does not transfer ownership. Every film, Story and Flare on your
                channel still belongs to you.
              </p>
              <p>
                Creator Studio shows your views, watch time and income, with a statement you can
                check.
              </p>
              <p>
                Live fire, gun builds and hunting are all welcome here. That is what our audience
                comes to watch.
              </p>
            </PhotoSplit>
          </div>
        </section>

        {/* Published rows; a row with nothing in it is not drawn. */}
        <CreatorMediaRow
          id="creator-films"
          title="Films"
          kind="film"
          aspectClass="aspect-video"
          items={rows.films}
          moreHref="/watch"
          moreLabel="All films"
        />

        <CreatorMediaRow
          id="creator-stories"
          title="Stories"
          kind="story"
          aspectClass="aspect-[9/16]"
          items={rows.stories}
          moreHref="/social/stories"
          moreLabel="All Stories"
        />

        <CreatorMediaRow
          id="creator-flares"
          title="Flares"
          kind="flare"
          aspectClass="aspect-[4/5]"
          items={rows.flares}
          moreHref="/social"
          moreLabel="All Flares"
        />

        <section className="photoSection photoSection--raised">
          <div className="tv-container">
            <h2>How it works</h2>
            <Facts items={WORKFLOW_STEPS} numbered />
            <div className="photoActions">
              <Link prefetch={false} href={CREATOR_SIGN_UP_PATH} className="tv-btn-lime">
                Start your channel
              </Link>
            </div>
          </div>
        </section>
      </main>
    </>
  );
}
