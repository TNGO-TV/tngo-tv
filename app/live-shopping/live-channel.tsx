"use client";

import React, { useCallback, useEffect, useState } from "react";
import { localOrHttps, type HomeMediaRecord } from "../../lib/domain/home-editorial";
import {
  showTime,
  type LiveShow,
  type PastShow,
  type ShowProgramme,
  type ShowSummary,
} from "../../lib/domain/live-shopping";
import { runningTime } from "../../lib/domain/running-time";
import { TngoPlayer } from "../player/tngo-player";
import Link from "../visitor-navigation";
import { ShowChat } from "./show-chat";
import { ShowingNow, ShowProductCard } from "./show-product";
import { ShowRow } from "./show-row";

/** How often a page asks: often while a show is on, now and then while it waits for one. */
const ON_AIR_MS = 4_000;
const BETWEEN_SHOWS_MS = 30_000;

export function isDirectVideoUrl(url: string | null | undefined): boolean {
  if (!url) return false;
  const trimmed = url.trim();
  return localOrHttps(trimmed) && /\.(?:mp4|webm|m4v)(?:\?.*)?$/i.test(trimmed);
}

/** The Live Shopping channel: on-air show stage with live shopping/chat, or the dedicated
 * Zin.Zan explainer stage between shows, framed inside .tv-container with zero cropping. */
export function LiveChannel({
  programme: first,
  explainer,
  signedIn,
  hotspotsSlot,
}: {
  programme: ShowProgramme;
  explainer?: HomeMediaRecord;
  signedIn: boolean;
  hotspotsSlot?: React.ReactNode;
}) {
  const [programme, setProgramme] = useState(first);
  const { live } = programme;
  const liveId = live?.id;

  const refresh = useCallback(async () => {
    const read = async <T,>(path: string) => {
      const response = await fetch(path, { cache: "no-store" });
      if (!response.ok) throw new Error("CHANNEL_UNAVAILABLE");
      return (await response.json()) as T;
    };
    try {
      if (liveId) {
        const { live: now } = await read<{ live: LiveShow | null }>(
          `/api/v1/live-shopping/shows/${encodeURIComponent(liveId)}`,
        );
        if (now) return setProgramme((old) => ({ ...old, live: now }));
      }
      const next = await read<ShowProgramme>("/api/v1/live-shopping");
      // The shared copy can still name the show that has just ended.
      setProgramme(liveId && next.live?.id === liveId ? { ...next, live: null } : next);
    } catch {
      // The page keeps what it shows and asks again at the next turn.
    }
  }, [liveId]);

  useEffect(() => {
    const ask = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    const timer = window.setInterval(ask, liveId ? ON_AIR_MS : BETWEEN_SHOWS_MS);
    document.addEventListener("visibilitychange", ask);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", ask);
    };
  }, [refresh, liveId]);

  const others = live
    ? live.products.filter((product) => product.id !== live.currentProductId)
    : [];

  return (
    <>
      {live ? (
        <OnAir key={live.id} show={live} signedIn={signedIn} />
      ) : (
        <ExplainerStage explainer={explainer} nextShow={programme.schedule[0]} />
      )}
      {others.length > 0 ? (
        <ShowRow id="show-products" title="Also in this show">
          {others.map((product) => (
            <li key={product.id}>
              <ShowProductCard product={product} />
            </li>
          ))}
        </ShowRow>
      ) : null}
      <Schedule shows={programme.schedule} />
      {hotspotsSlot ?? null}
      <PastShows shows={programme.past} />
    </>
  );
}

/** Official TNGO · powered by Zin.Zan player skin bar directly below the 16:9 frame. */
function LiveZinzanBar({ isLive = false }: { isLive?: boolean }) {
  return (
    <div className="liveZinzanBar" data-skin="zinzan">
      <div className="liveZinzanBarBrand">
        <Link prefetch={false} href="/" className="liveZinzanBarTngo" aria-label="TNGO TV">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/branding/tngo-icon-96.webp" alt="TNGO TV" width={51} height={96} />
        </Link>
        <span className="liveZinzanBarDivider" aria-hidden="true" />
        <Link prefetch={false} href="/brands/zin-zan" className="liveZinzanBarPowered">
          <span className="liveZinzanBarLabel">powered by</span>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/branding/zinzan-logo.webp" alt="Zin.Zan" width={463} height={96} />
        </Link>
      </div>
      <span className="liveZinzanBarStatus">
        {isLive ? <span className="liveZinzanBarDot" aria-hidden="true" /> : null}
        {isLive ? "Live drop" : "Shoppable video"}
      </span>
    </div>
  );
}

function ExplainerStage({
  explainer,
  nextShow,
}: {
  explainer?: HomeMediaRecord;
  nextShow?: ShowSummary;
}) {
  const rawImage = explainer?.image?.trim() || "";
  const explainerVideo = isDirectVideoUrl(rawImage) ? rawImage : undefined;
  const explainerPoster =
    rawImage && !explainerVideo && localOrHttps(rawImage) ? rawImage : undefined;

  return (
    <section className="liveStage" aria-label="Live Shopping">
      <div className="tv-container">
        <div className="liveStageGrid">
          <div className="liveStageColumn">
            <div className="liveStageFrame">
              {explainer?.playbackEndpoint ? (
                <TngoPlayer
                  mode="film"
                  title={explainer.title || "TNGO Live Shopping powered by Zin.Zan"}
                  endpoint={explainer.playbackEndpoint}
                  poster={explainerPoster}
                  priorityPoster
                />
              ) : explainerVideo ? (
                <video
                  key={explainerVideo}
                  src={explainerVideo}
                  controls
                  playsInline
                  preload="metadata"
                  aria-label={
                    explainer?.alt || explainer?.title || "TNGO Live Shopping explainer film"
                  }
                  className="liveStageMedia"
                />
              ) : explainerPoster ? (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src={explainerPoster}
                  alt={
                    explainer?.alt || explainer?.title || "TNGO Live Shopping powered by Zin.Zan"
                  }
                  width={explainer?.width || 1920}
                  height={explainer?.height || 1080}
                  className="liveStageMedia"
                />
              ) : (
                <div className="liveStageSlate">
                  <div className="liveStageSlateAccent" aria-hidden="true" />
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src="/branding/zinzan-logo.webp"
                    alt="Zin.Zan"
                    width={463}
                    height={96}
                    className="liveStageSlateLogo"
                  />
                  <h2 className="liveStageSlateHeading">
                    Live Drops · Shoppable Video · Powered by Zin.Zan
                  </h2>
                  <p className="liveStageSlateCaption">
                    Explainer film coming soon — watch live product drops, inspect every part on
                    screen, and add straight to your bag.
                  </p>
                </div>
              )}
            </div>
            <LiveZinzanBar />
          </div>

          <div className="liveStageRail">
            <div className="liveStageAccent" aria-hidden="true" />
            <header className="channelTitle">
              <h1>Live Shopping</h1>
              <p>
                Live product drops and interactive shoppable video on TNGO, powered by Zin.Zan.
                Watch makers break down rifles, optics and gear in real time and add straight to
                your bag.
              </p>
            </header>

            {nextShow ? (
              <div className="liveStageNext">
                <span className="liveStageNextLabel">Next live show</span>
                <strong className="liveStageNextTitle">{nextShow.title}</strong>
                <p className="liveStageNextMeta">
                  <time dateTime={nextShow.startsAt}>{showTime(nextShow.startsAt)}</time>
                  {" · "}
                  {nextShow.brand}, with {nextShow.host}
                </p>
              </div>
            ) : (
              <p className="liveStageStatus">
                No live drop is on air right now. Watch the explainer or browse live-ready gear in
                the store while the next broadcast is scheduled.
              </p>
            )}

            <div className="liveStageActions">
              <Link prefetch={false} href="/shop" className="tv-btn-lime">
                Shop the Store
              </Link>
              <Link prefetch={false} href="/brands/zin-zan" className="tv-btn-ghost">
                Zin.Zan Channel
              </Link>
              <Link prefetch={false} href="/enquire?intent=advertising" className="tv-btn-ghost">
                Run a Brand Show
              </Link>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

function OnAir({ show, signedIn }: { show: LiveShow; signedIn: boolean }) {
  const [tab, setTab] = useState<"shop" | "chat">("shop");
  const current = show.products.find((product) => product.id === show.currentProductId);
  const tabs = current ? (["shop", "chat"] as const) : (["chat"] as const);
  const open = current ? tab : "chat";
  return (
    <section className="liveStage" aria-label="On air now">
      <div className="tv-container">
        <div className="liveStageGrid">
          <div className="liveStageColumn">
            <div className="liveStageFrame showPicture">
              <TngoPlayer
                mode="live"
                title={show.title}
                endpoint={`/api/v1/live-shopping/shows/${encodeURIComponent(show.id)}/playback`}
                poster={show.image}
                priorityPoster
              />
              <span className="showLive">Live</span>
            </div>
            <LiveZinzanBar isLive />
          </div>
          <div className="liveStageRail">
            <div className="liveStageAccent" aria-hidden="true" />
            <header className="channelTitle">
              <h1>{show.title}</h1>
              <p>
                {show.brand}, with {show.host}
              </p>
            </header>
            {tabs.length > 1 ? (
              <div className="showTabs" role="group" aria-label="Beside the show">
                {tabs.map((name) => (
                  <button
                    key={name}
                    type="button"
                    aria-pressed={open === name}
                    onClick={() => setTab(name)}
                  >
                    {name === "shop" ? "Shop" : "Chat"}
                  </button>
                ))}
              </div>
            ) : null}
            {open === "shop" && current ? (
              <ShowingNow product={current} />
            ) : (
              <ShowChat showId={show.id} messages={show.messages} signedIn={signedIn} />
            )}
          </div>
        </div>
      </div>
    </section>
  );
}

const Picture = ({ show }: { show: ShowSummary }) => (
  <span className="photoCardMedia">
    {/* eslint-disable-next-line @next/next/no-img-element */}
    <img src={show.image} alt="" width={1920} height={1080} loading="lazy" />
  </span>
);

function Schedule({ shows }: { shows: ShowSummary[] }) {
  if (shows.length === 0) return null;
  return (
    <ShowRow id="show-schedule" title="Coming up">
      {shows.map((show) => (
        <li key={show.id}>
          <article className="channelProduct">
            <Picture show={show} />
            <h3>{show.title}</h3>
            <p>
              <time dateTime={show.startsAt}>{showTime(show.startsAt)}</time>
              <br />
              {show.brand}, with {show.host}
            </p>
          </article>
        </li>
      ))}
    </ShowRow>
  );
}

function PastShows({ shows }: { shows: PastShow[] }) {
  if (shows.length === 0) return null;
  return (
    <ShowRow id="show-past" title="Watch past shows">
      {shows.map((show) => (
        <li key={show.id}>
          <article className="channelProduct">
            <Link prefetch={false} href={`/live-shopping/${encodeURIComponent(show.id)}`}>
              <Picture show={show} />
              <h3>{show.title}</h3>
            </Link>
            <p>
              {[
                show.brand,
                runningTime(show.durationMs),
                show.productCount === 1
                  ? "1 product"
                  : show.productCount > 1
                    ? `${show.productCount} products`
                    : "",
              ]
                .filter(Boolean)
                .join(", ")}
            </p>
          </article>
        </li>
      ))}
    </ShowRow>
  );
}
