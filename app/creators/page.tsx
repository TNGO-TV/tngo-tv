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
import { SiteHeader } from "../site-header";
import Link from "../figma-layouts/visitor-navigation";
import "./creators-redesign.css";

export const metadata: Metadata = {
  alternates: { canonical: "/creators" },
  title: "Creators | TNGO TV",
};

export const dynamic = "force-dynamic";

const CREATOR_PILLARS = [
  {
    code: "01",
    title: "100% IP Ownership",
    body: "Your films, stories, flares, and audience stay permanently yours. Publish on TNGO without signing away your catalog.",
  },
  {
    code: "02",
    title: "Clear Creator Income",
    body: "Transparent performance and settlement reporting backed by real verified human views—no opaque black-box deductions.",
  },
  {
    code: "03",
    title: "Zero Strikes or Shadowbans",
    body: "Built around shooting sports, builders, instructors, and outdoor filmmakers without sudden algorithmic takedowns.",
  },
] as const;

const WORKFLOW_STEPS = [
  {
    code: "01",
    title: "Create Your Channel",
    body: "Sign up with your verified TNGO account, reserve your channel handle, and complete creator onboarding.",
  },
  {
    code: "02",
    title: "Publish Across Three Formats",
    body: "Release widescreen Films, vertical Video Stories, and static photo Flares from one Creator Studio.",
  },
  {
    code: "03",
    title: "Track Verified Views & Income",
    body: "Review real human watch-time analytics and clear creator income statements inside your studio dashboard.",
  },
] as const;

function CreatorMediaRow({
  id,
  kicker,
  title,
  emptyCaption,
  kind,
  aspectClass,
  items,
  moreHref,
  moreLabel,
}: {
  id: string;
  kicker: string;
  title: string;
  emptyCaption: string;
  kind: "film" | "story" | "flare";
  aspectClass: string;
  items: CreatorHomeMedia[];
  moreHref: string;
  moreLabel: string;
}) {
  return (
    <section id={id} className="border-b border-[#262A30] py-12 lg:py-16">
      <div className="cr-container">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#262A30] pb-5">
          <div>
            <p className="cr-mono text-xs font-semibold tracking-wider text-[#C8E600]">{kicker}</p>
            <h2 className="mt-1 text-2xl font-bold tracking-tight text-white sm:text-3xl">
              {title}
            </h2>
          </div>
          <Link prefetch={false} href={moreHref} className="cr-btn-ghost !min-h-[40px] !text-xs">
            {moreLabel}
          </Link>
        </div>

        {items.length > 0 ? (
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
                className="flex flex-col justify-between border border-[#262A30] bg-[#141619] transition-colors hover:border-[#C8E600]"
              >
                {item.image ? (
                  <div
                    className={`${aspectClass} overflow-hidden border-b border-[#262A30] bg-[#0B0C0E]`}
                  >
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
                    className={`cr-neutral-box ${aspectClass}`}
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
        ) : (
          <div className="mt-7 grid grid-cols-1 gap-6 md:grid-cols-3">
            {[0, 1, 2].map((index) => (
              <div key={`${kind}-${index}`} className="border border-[#262A30] bg-[#141619]">
                <div
                  className={`cr-neutral-box ${aspectClass}`}
                  data-placeholder-kind={kind}
                  aria-hidden="true"
                />
                <div className="p-4">
                  <p className="text-xs text-[#9CA3AF]">{emptyCaption}</p>
                </div>
              </div>
            ))}
          </div>
        )}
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
      <SiteHeader foundations />
      <main id="main-content" className="tngo-creators-r1">
        {/* 1. HERO */}
        <section className="border-b border-[#262A30] py-10 lg:py-14">
          <div className="cr-container">
            <div className="grid grid-cols-1 gap-8 border border-[#262A30] bg-[#141619] p-6 sm:p-10 lg:grid-cols-12 lg:items-center">
              <div className="lg:col-span-6">
                <div className="cr-mono flex items-center gap-2 text-xs font-semibold tracking-wider text-[#C8E600]">
                  <span className="h-2 w-2 rounded-full bg-[#C8E600]" aria-hidden="true" />
                  <span>TNGO CREATORS · INDEPENDENT CHANNELS</span>
                </div>
                <h1 className="mt-3 text-4xl font-bold leading-[1.05] tracking-[-0.03em] text-white sm:text-5xl lg:text-6xl">
                  Own Your Catalog.{" "}
                  <span className="block text-[#C8E600]">Earn From Real Verified Views.</span>
                </h1>
                <p className="mt-4 max-w-xl text-base leading-relaxed text-[#9CA3AF]">
                  Publish firearms education, range breakdowns, builds, and field films directly to
                  verified adult shooters—with 100% IP ownership and clear income reporting.
                </p>
                <div className="mt-6 flex flex-wrap items-center gap-3">
                  <Link prefetch={false} href={CREATOR_SIGN_UP_PATH} className="cr-btn-lime">
                    Become a creator
                  </Link>
                  <Link prefetch={false} href="/watch" className="cr-btn-ghost">
                    Watch Creator Films
                  </Link>
                </div>
              </div>

              <div className="lg:col-span-6">
                <div
                  className="cr-neutral-box aspect-video border border-[#262A30]"
                  data-placecard="true"
                  data-placeholder-kind="banner"
                  aria-hidden="true"
                />
              </div>
            </div>
          </div>
        </section>

        {/* 2. THREE CREATOR PILLARS */}
        <section className="border-b border-[#262A30] bg-[#0E1013] py-12 lg:py-16">
          <div className="cr-container">
            <div className="border-b border-[#262A30] pb-5">
              <p className="cr-mono text-xs font-semibold tracking-wider text-[#C8E600]">
                CREATOR STANDARD
              </p>
              <h2 className="mt-1 text-2xl font-bold tracking-tight text-white sm:text-3xl">
                Built Around Independent Filmmakers &amp; Educators
              </h2>
            </div>
            <div className="mt-7 grid grid-cols-1 gap-6 lg:grid-cols-3">
              {CREATOR_PILLARS.map((pillar) => (
                <article key={pillar.code} className="border border-[#262A30] bg-[#141619] p-6">
                  <span className="cr-mono text-xs font-semibold text-[#C8E600]">
                    {pillar.code}
                  </span>
                  <h3 className="mt-2 text-xl font-bold text-white">{pillar.title}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-[#9CA3AF]">{pillar.body}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* 3. PUBLISHED CREATOR FORMAT ROWS */}
        <CreatorMediaRow
          id="creator-films"
          kicker="WIDESCREEN BROADCAST"
          title="Films"
          emptyCaption="Published creator films appear here."
          kind="film"
          aspectClass="aspect-video"
          items={rows.films}
          moreHref="/watch"
          moreLabel="Open Watch →"
        />

        <CreatorMediaRow
          id="creator-stories"
          kicker="VERTICAL VIDEO"
          title="Stories"
          emptyCaption="Published creator stories appear here."
          kind="story"
          aspectClass="aspect-[9/16]"
          items={rows.stories}
          moreHref="/watch/short-form"
          moreLabel="Watch Stories →"
        />

        <CreatorMediaRow
          id="creator-flares"
          kicker="STATIC PHOTO POSTS"
          title="Flares"
          emptyCaption="Published creator photo Flares appear here."
          kind="flare"
          aspectClass="aspect-[4/5]"
          items={rows.flares}
          moreHref="/watch?tab=flares#watch-flares"
          moreLabel="Browse Flares →"
        />

        {/* 4. THREE-STEP CATALOG WORKFLOW */}
        <section className="border-b border-[#262A30] bg-[#0E1013] py-12 lg:py-16">
          <div className="cr-container">
            <div className="border-b border-[#262A30] pb-5">
              <p className="cr-mono text-xs font-semibold tracking-wider text-[#C8E600]">
                HOW CREATOR CHANNELS WORK
              </p>
              <h2 className="mt-1 text-2xl font-bold tracking-tight text-white sm:text-3xl">
                From Channel Setup to Clear Income
              </h2>
            </div>
            <div className="mt-7 grid grid-cols-1 gap-6 lg:grid-cols-3">
              {WORKFLOW_STEPS.map((step) => (
                <div key={step.code} className="border border-[#262A30] bg-[#141619] p-6">
                  <span className="cr-mono text-xs font-semibold text-[#C8E600]">{step.code}</span>
                  <h3 className="mt-2 text-lg font-bold text-white">{step.title}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-[#9CA3AF]">{step.body}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* 5. BOTTOM CREATOR CTA */}
        <section className="py-12 lg:py-16">
          <div className="cr-container">
            <div className="grid grid-cols-1 gap-6 border border-[#262A30] bg-[#141619] p-7 lg:grid-cols-12 lg:items-center lg:p-10">
              <div className="lg:col-span-8">
                <p className="cr-mono text-xs font-semibold tracking-wider text-[#C8E600]">
                  START YOUR CHANNEL
                </p>
                <h2 className="mt-2 text-2xl font-bold tracking-tight text-white sm:text-3xl">
                  Bring Your Films, Stories &amp; Flares to TNGO.TV
                </h2>
                <p className="mt-2 text-sm leading-relaxed text-[#9CA3AF]">
                  Complete verified creator onboarding to open your channel studio and begin
                  publishing directly to real adult members.
                </p>
              </div>
              <div className="flex flex-wrap gap-3 lg:col-span-4 lg:justify-end">
                <Link prefetch={false} href={CREATOR_SIGN_UP_PATH} className="cr-btn-lime">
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
