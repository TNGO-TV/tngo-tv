"use client";

import React, { useCallback, useContext, useEffect, useRef, useState } from "react";
import type { ChannelFilm } from "../../lib/domain/live-shopping";
import { runningTime } from "../../lib/domain/running-time";
import { FilmPlayer } from "../watch/film-player";
import { FilmViewer } from "../watch/film-viewer";
import { usePublishedShopping } from "../watch/films/[itemId]/published-shopping";
import { ProductOffer } from "./product-card";

/** The channel: the film fills the left, and the list beside it carries the product and its price. */
export function ShoppingChannel({
  films,
  onPlay,
}: {
  films: ChannelFilm[];
  /** Called once a film is playing. */
  onPlay?: () => void;
}) {
  const [index, setIndex] = useState(0);
  const [started, setStarted] = useState(false);
  const signedIn = useContext(FilmViewer);
  const film = films[index];
  const products = usePublishedShopping(film.id, signedIn && Boolean(film.product));
  const list = useRef<HTMLOListElement>(null);

  // Keep the film that is playing in view when it sits on the list's next page.
  useEffect(() => {
    const row = list.current?.children[index] as HTMLElement | undefined;
    if (row && list.current) list.current.scrollLeft = row.offsetLeft - list.current.offsetLeft;
  }, [index]);

  // The next film follows by itself, so the channel keeps running once a viewer presses Play.
  const onMedia = useCallback(
    (media: HTMLVideoElement | null) => {
      if (!media) return;
      onPlay?.();
      media.addEventListener(
        "ended",
        () => {
          setStarted(true);
          setIndex((now) => (now + 1) % films.length);
        },
        { once: true },
      );
    },
    [films.length, onPlay],
  );

  return (
    <section className="channelStage" aria-label="Live Shopping">
      <FilmPlayer
        key={film.id}
        className="publishedFilm channelPicture"
        title={film.title}
        endpoint={`/api/v1/official-channel-media/${encodeURIComponent(film.id)}/playback`}
        poster={film.poster}
        priorityPoster
        startOnMount={started}
        onMedia={onMedia}
        zinzan={products}
      />
      <div className="channelRail">
        <ChannelTitle />
        <ol ref={list} className="channelList" aria-label="Films on the channel">
          {films.map((item, position) => (
            <li key={item.id} data-playing={position === index ? "true" : undefined}>
              <button
                type="button"
                aria-current={position === index ? "true" : undefined}
                onClick={() => {
                  setStarted(true);
                  setIndex(position);
                }}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={item.poster} alt="" width={1920} height={1080} />
                <span>
                  <strong>{item.title}</strong>
                  <span>
                    {[item.brand, runningTime(item.durationMs)].filter(Boolean).join(", ")}
                  </span>
                </span>
              </button>
              {position === index && item.product ? <ProductOffer product={item.product} /> : null}
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

export function ChannelTitle() {
  return (
    <header className="channelTitle">
      <h1>Live Shopping</h1>
      <p>The brands on TNGO show you their rifles, pistols and gear at work.</p>
    </header>
  );
}
