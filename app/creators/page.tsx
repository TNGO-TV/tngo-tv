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
import { Photo, PhotoHero, PointList } from "../ui/photo-page";

export const metadata: Metadata = {
  alternates: { canonical: "/creators" },
  title: "Creators | TNGO TV",
};

export const dynamic = "force-dynamic";

const CREATOR_PILLARS = [
  {
    title: "You keep your work",
    body: "Publishing on TNGO does not transfer ownership of your films, Stories or Flares.",
  },
  {
    title: "You can see what you earned",
    body: "Views and income are listed in your studio, with statements you can check.",
  },
  {
    title: "Firearms are the point",
    body: "TNGO is for match shooters, builders, instructors and hunters. Gun content belongs here.",
  },
] as const;

const WORKFLOW_STEPS = [
  {
    title: "Set up your channel",
    body: "Join TNGO, choose your channel name and finish creator sign-up.",
  },
  {
    title: "Publish",
    body: "Post Films in widescreen, Stories in vertical video and Flares as photos, all from one studio.",
  },
  {
    title: "Check the numbers",
    body: "Your studio shows views, watch time and income statements.",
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
      <main id="main-content" className="tv-surface">
        <PhotoHero
          title="Make films for shooters"
          lede="Publish training, builds, match footage and hunting films on TNGO. You keep ownership of everything you make."
          media={
            <Photo
              photo={{ name: "creators", alt: "Two shooters behind cover on an outdoor range" }}
              sizes="(min-width: 900px) 68vw, 100vw"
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
            <h2>What you get</h2>
            <PointList points={CREATOR_PILLARS} />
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
            <PointList points={WORKFLOW_STEPS} numbered />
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
