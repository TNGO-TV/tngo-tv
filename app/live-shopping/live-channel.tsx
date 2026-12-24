"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  showTime,
  type ChannelFilm,
  type LiveShow,
  type PastShow,
  type ShowProgramme,
  type ShowSummary,
} from "../../lib/domain/live-shopping";
import { runningTime } from "../../lib/domain/running-time";
import { TngoPlayer } from "../player/tngo-player";
import Link from "../visitor-navigation";
import { FilmViewerProvider } from "../watch/film-viewer";
import { ChannelTitle, ShoppingChannel } from "./channel";
import { FilmProducts } from "./product-card";
import { ShowChat } from "./show-chat";
import { ShowingNow, ShowProductCard } from "./show-product";
import { ShowRow } from "./show-row";

/** How often a page asks: often while a show is on, now and then while it waits for one. */
const ON_AIR_MS = 4_000;
const BETWEEN_SHOWS_MS = 30_000;

/** The whole channel. The show takes the picture while it is on air and the films run between
 * shows. A film that someone is watching is never cut off: the page offers the show instead. */
export function LiveChannel({
  programme: first,
  films,
  signedIn,
}: {
  programme: ShowProgramme;
  films: ChannelFilm[];
  signedIn: boolean;
}) {
  const [programme, setProgramme] = useState(first);
  const [watchingFilm, setWatchingFilm] = useState(false);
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

  const onFilm = useCallback(() => setWatchingFilm(true), []);
  const onStage = live && !(watchingFilm && films.length > 0) ? live : null;
  const others = onStage
    ? onStage.products.filter((product) => product.id !== onStage.currentProductId)
    : [];

  return (
    <>
      {onStage ? (
        <OnAir key={onStage.id} show={onStage} signedIn={signedIn} />
      ) : films.length > 0 ? (
        <FilmViewerProvider signedIn={signedIn}>
          {live ? (
            <div className="showStarted" role="status">
              <strong>{live.title} is on now</strong>
              <button type="button" className="tv-btn-lime" onClick={() => setWatchingFilm(false)}>
                Watch the show
              </button>
            </div>
          ) : null}
          <ShoppingChannel films={films} onPlay={onFilm} />
        </FilmViewerProvider>
      ) : (
        <div className="tv-container channelAlone">
          <ChannelTitle />
          <Link prefetch={false} href="/watch" className="tv-btn-lime">
            Watch films
          </Link>
        </div>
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
      <FilmProducts films={films} />
      <PastShows shows={programme.past} />
    </>
  );
}

function OnAir({ show, signedIn }: { show: LiveShow; signedIn: boolean }) {
  const [tab, setTab] = useState<"shop" | "chat">("shop");
  const current = show.products.find((product) => product.id === show.currentProductId);
  const tabs = current ? (["shop", "chat"] as const) : (["chat"] as const);
  const open = current ? tab : "chat";
  return (
    <section className="channelStage" aria-label="On air now">
      <div className="showPicture">
        <TngoPlayer
          mode="live"
          title={show.title}
          endpoint={`/api/v1/live-shopping/shows/${encodeURIComponent(show.id)}/playback`}
          poster={show.image}
          priorityPoster
        />
        <span className="showLive">Live</span>
      </div>
      <div className="channelRail">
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
