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
    <section id={id} className="border-b border-tv-line py-12 lg:py-16">
      <div className="tv-container">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-tv-line pb-5">
          <div>
            <h2 className="mt-1 text-2xl font-bold tracking-tight text-white sm:text-3xl">
              {title}
            </h2>
          </div>
          <Link prefetch={false} href={moreHref} className="tv-btn-ghost !min-h-[40px] !text-xs">
            {moreLabel}
          </Link>
        </div>

        <div
          className={`mt-7 grid grid-cols-1 gap-6 ${
            kind === "film" ? "md:grid-cols-2 lg:grid-cols-3" : "sm:grid-cols-2 lg:grid-cols-4"
          }`}
        >
          {items.slice(0, kind === "film" ? 6 : 4).map((item) => (
            <Link
              key={item.id}
              prefetch={false}
              href={item.href}
              className="flex flex-col justify-between border border-tv-line bg-tv-panel transition-colors hover:border-tv-lime"
            >
              {item.image ? (
                <div className={`${aspectClass} overflow-hidden border-b border-tv-line bg-tv-ink`}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={item.image}
                    alt={item.alt || item.title}
                    loading="lazy"
                    className="h-full w-full object-cover object-center"
                  />
                </div>
              ) : (
                <div
                  className={`tv-neutral-box ${aspectClass}`}
                  data-placeholder-kind={kind}
                  aria-hidden="true"
                />
              )}
              <div className="p-4">
                <h3 className="line-clamp-2 text-base font-bold leading-snug text-white">
                  {item.title}
                </h3>
              </div>
            </Link>
          ))}
        </div>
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
        {/* 1. HERO */}
        <section className="border-b border-tv-line py-10 lg:py-14">
          <div className="tv-container">
            <div className="grid grid-cols-1 gap-8 border border-tv-line bg-tv-panel p-6 sm:p-10 lg:grid-cols-12 lg:items-center">
              <div className="lg:col-span-6">
                <h1 className="mt-3 text-4xl font-bold leading-[1.05] tracking-[-0.03em] text-white sm:text-5xl lg:text-6xl">
                  Make films for shooters
                </h1>
                <p className="mt-4 max-w-xl text-base leading-relaxed text-tv-muted">
                  Publish training, builds, match footage and hunting films on TNGO. You keep
                  ownership of everything you make.
                </p>
                <div className="mt-6 flex flex-wrap items-center gap-3">
                  <Link prefetch={false} href={CREATOR_SIGN_UP_PATH} className="tv-btn-lime">
                    Become a creator
                  </Link>
                  <Link prefetch={false} href="/watch" className="tv-btn-ghost">
                    Watch films
                  </Link>
                </div>
              </div>

              <div className="lg:col-span-6">
                <div
                  className="tv-neutral-box aspect-video border border-tv-line"
                  data-placecard="true"
                  data-placeholder-kind="banner"
                  aria-hidden="true"
                />
              </div>
            </div>
          </div>
        </section>

        {/* 2. THREE CREATOR PILLARS */}
        <section className="border-b border-tv-line bg-[#0E1013] py-12 lg:py-16">
          <div className="tv-container">
            <div className="border-b border-tv-line pb-5">
              <h2 className="mt-1 text-2xl font-bold tracking-tight text-white sm:text-3xl">
                What you get
              </h2>
            </div>
            <div className="mt-7 grid grid-cols-1 gap-6 lg:grid-cols-3">
              {CREATOR_PILLARS.map((pillar) => (
                <article key={pillar.title} className="border border-tv-line bg-tv-panel p-6">
                  <h3 className="mt-2 text-xl font-bold text-white">{pillar.title}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-tv-muted">{pillar.body}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* 3. PUBLISHED CREATOR FORMAT ROWS */}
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

        {/* 4. THREE-STEP CATALOG WORKFLOW */}
        <section className="border-b border-tv-line bg-[#0E1013] py-12 lg:py-16">
          <div className="tv-container">
            <div className="border-b border-tv-line pb-5">
              <h2 className="mt-1 text-2xl font-bold tracking-tight text-white sm:text-3xl">
                How it works
              </h2>
            </div>
            <div className="mt-7 grid grid-cols-1 gap-6 lg:grid-cols-3">
              {WORKFLOW_STEPS.map((step) => (
                <div key={step.title} className="border border-tv-line bg-tv-panel p-6">
                  <h3 className="mt-2 text-lg font-bold text-white">{step.title}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-tv-muted">{step.body}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* 5. BOTTOM CREATOR CTA */}
        <section className="py-12 lg:py-16">
          <div className="tv-container">
            <div className="grid grid-cols-1 gap-6 border border-tv-line bg-tv-panel p-7 lg:grid-cols-12 lg:items-center lg:p-10">
              <div className="lg:col-span-8">
                <h2 className="mt-2 text-2xl font-bold tracking-tight text-white sm:text-3xl">
                  Start your channel
                </h2>
                <p className="mt-2 text-sm leading-relaxed text-tv-muted">
                  Sign up as a creator and we will open your studio.
                </p>
              </div>
              <div className="flex flex-wrap gap-3 lg:col-span-4 lg:justify-end">
                <Link prefetch={false} href={CREATOR_SIGN_UP_PATH} className="tv-btn-lime">
                  Become a creator
                </Link>
              </div>
            </div>
          </div>
        </section>
      </main>
    </>
  );
}
