"use client";
import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { BrandMediaTile } from "../../lib/domain/brand-presentation";
import { BRAND_IMAGE_WIDTHS } from "../../lib/domain/brand-presentation";
import type { PublicFlare } from "../../lib/server/brand-flares";
import { VideoBadge } from "./video-badge";
import "./channel-page.css";
import { Glyph } from "../ui/glyph";
const FilmPlayer = lazy(() =>
  import("../watch/film-player").then((module) => ({ default: module.FilmPlayer })),
);
const FlareView = lazy(() =>
  import("../manufacturers/brand-flares").then((module) => ({ default: module.BrandFlares })),
);
function MediaDialog({
  items,
  index,
  onClose,
}: {
  items: BrandMediaTile[];
  index: number;
  onClose: () => void;
}) {
  const [current, setCurrent] = useState(index),
    dialog = useRef<HTMLDialogElement>(null),
    start = useRef<number | null>(null);
  const item = items[current],
    portrait = item.width < item.height;
  // On a phone nothing else says the next Story is a swipe away: every time the viewer opens,
  // say so in words until the first swipe (or a few seconds pass).
  const [hint, setHint] = useState(
    () =>
      portrait &&
      items.length > 1 &&
      typeof window !== "undefined" &&
      Boolean(window.matchMedia?.("(pointer: coarse)").matches),
  );
  useEffect(() => {
    const timer = window.setTimeout(() => setHint(false), 5000);
    return () => window.clearTimeout(timer);
  }, []);
  const swiped = () => setHint(false);
  useEffect(() => {
    const element = dialog.current;
    const previous = document.activeElement as HTMLElement | null;
    element?.showModal();
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const landscape = () => {
      const video = element?.querySelector("video");
      if (
        video &&
        !video.paused &&
        matchMedia("(max-width:1000px) and (orientation:landscape)").matches
      )
        void video.requestFullscreen?.().catch(() => {});
    };
    window.addEventListener("orientationchange", landscape);
    return () => {
      element?.close();
      document.body.style.overflow = overflow;
      window.removeEventListener("orientationchange", landscape);
      previous?.focus({ preventScroll: true });
    };
  }, []);
  // Portalled to <body>: inside a scaled frame the dialog would inherit its zoom.
  return createPortal(
    <dialog
      ref={dialog}
      className={`channelMediaDialog ${portrait ? "isStory" : ""}`}
      aria-label={item.title}
      onCancel={onClose}
      onKeyDown={(event) => {
        if ((event.target as HTMLElement).closest("input,video")) return;
        if (portrait && (event.key === "ArrowDown" || event.key === "ArrowUp")) {
          event.preventDefault();
          setCurrent((i) =>
            Math.max(0, Math.min(items.length - 1, i + (event.key === "ArrowDown" ? 1 : -1))),
          );
        }
      }}
    >
      <button type="button" className="channelClose" aria-label="Close" onClick={onClose}>
        ×
      </button>
      <div
        className="channelPlayerStage"
        onTouchStart={(event) => {
          start.current = event.touches[0].clientY;
        }}
        onTouchEnd={(event) => {
          const y = start.current;
          start.current = null;
          if (portrait && y !== null && Math.abs(event.changedTouches[0].clientY - y) > 70) {
            swiped();
            setCurrent((i) =>
              Math.max(
                0,
                Math.min(items.length - 1, i + (event.changedTouches[0].clientY < y ? 1 : -1)),
              ),
            );
          }
        }}
      >
        {portrait && items.length > 1 && (
          <ol
            className="channelStoryProgress"
            aria-label={`Story ${current + 1} of ${items.length}`}
          >
            {items.map((story, i) => (
              <li
                key={story.id}
                className={i < current ? "isSeen" : i === current ? "isCurrent" : undefined}
              />
            ))}
          </ol>
        )}
        {hint && current < items.length - 1 && (
          <p className="channelSwipeHint" aria-hidden="true">
            <span className="channelSwipeHintArrow">
              <Glyph name="up" />
            </span>
            Swipe up for the next Story
          </p>
        )}
        <Suspense fallback={null}>
          <FilmPlayer
            key={item.id}
            title={item.title}
            poster={item.image}
            endpoint={item.playbackEndpoint}
            captionsEndpoint={item.captionsEndpoint}
            className="channelPlayer"
            startOnMount
          />
        </Suspense>
      </div>
      <h2>{item.title}</h2>
      {portrait && (
        <nav aria-label="Stories">
          {current > 0 && <button onClick={() => setCurrent((i) => i - 1)}>Previous Story</button>}
          {current < items.length - 1 && (
            <button onClick={() => setCurrent((i) => i + 1)}>Next Story</button>
          )}
        </nav>
      )}
    </dialog>,
    document.body,
  );
}
export function ChannelPlay({
  item,
  stories,
}: {
  item?: BrandMediaTile;
  stories: BrandMediaTile[];
}) {
  const [open, setOpen] = useState(false);
  if (!item) return null;
  const items = item.width < item.height ? stories : [item];
  return (
    <>
      <button
        // Films are free to watch within the daily allowance; Stories are for members.
        data-member-action={item.width < item.height ? "story" : undefined}
        className="tv-btn-ghost"
        onClick={() => setOpen(true)}
        data-tv-focus=""
      >
        Play
      </button>
      {open && <MediaDialog items={items} index={0} onClose={() => setOpen(false)} />}
    </>
  );
}
/** Phones only: a row holds more cards than the screen shows, so say so in words. */
function SwipeForMore() {
  return (
    <span className="channelSwipeMore" aria-hidden="true">
      Swipe for more
    </span>
  );
}
export function ChannelRow({
  title,
  kind,
  items,
  slug,
  more,
}: {
  title: string;
  kind: "film" | "story";
  items: BrandMediaTile[];
  slug: string;
  /** Where the full list lives, linked when the row holds more than it shows. */
  more?: string;
}) {
  const [index, setIndex] = useState<number | null>(null),
    track = useRef<HTMLDivElement>(null);
  if (!items.length) return null;
  return (
    <section
      className={`channelRow channelRow--${kind}`}
      id={`${slug}-${kind}s`}
      aria-label={title}
    >
      <header>
        <h2>{title}</h2>
        {items.length > 1 ? <SwipeForMore /> : null}
        {more && items.length > 12 ? <a href={more}>More</a> : null}
      </header>
      <div className="channelTrack" ref={track}>
        {items.slice(0, 12).map((item, i) => (
          <a
            className="channelTile"
            data-member-action={kind === "story" ? "story" : undefined}
            href={item.href}
            key={item.id}
            data-tv-focus=""
            onClick={(event) => {
              if (!event.ctrlKey && !event.metaKey && !event.shiftKey && event.button === 0) {
                event.preventDefault();
                setIndex(i);
              }
            }}
          >
            {item.image ? (
              <img
                src={item.image}
                srcSet={item.srcSet}
                sizes="(max-width:767px) calc(100vw - 40px), (max-width:1199px) 45vw, 25vw"
                width={item.width}
                height={item.height}
                alt=""
                loading="lazy"
                decoding="async"
              />
            ) : (
              <span className="channelTileMedia tv-neutral-box" />
            )}
            <VideoBadge durationMs={item.durationMs} />
            <h3>{item.title}</h3>
            {item.label && <p>{item.label}</p>}
          </a>
        ))}
      </div>
      {index !== null && <MediaDialog items={items} index={index} onClose={() => setIndex(null)} />}
    </section>
  );
}
/** Build the third row only when it approaches the viewport, preserving its space. */
/** A Flare's caption as a social feed shows it: two lines, then "… more" when there is more
 * to read. Pressing the card opens the whole post. */
function FlareCaption({ text }: { text: string }) {
  const caption = useRef<HTMLSpanElement>(null),
    [more, setMore] = useState(false);
  useEffect(() => {
    const element = caption.current;
    if (!element) return;
    const measure = () => setMore(element.scrollHeight > element.clientHeight + 1);
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [text]);
  return (
    <span className="channelFlareCaptionWrap">
      <span className="channelFlareCaption" ref={caption}>
        {text}
      </span>
      {more ? (
        <span className="channelFlareMore" aria-hidden="true">
          … more
        </span>
      ) : null}
    </span>
  );
}
export function ChannelFlares(props: { items: PublicFlare[]; slug: string; name: string }) {
  const section = useRef<HTMLElement>(null),
    [visible, setVisible] = useState(false);
  useEffect(() => {
    const element = section.current;
    if (!element) return;
    if (typeof IntersectionObserver === "undefined") {
      const frame = requestAnimationFrame(() => setVisible(true));
      return () => cancelAnimationFrame(frame);
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { rootMargin: "600px" },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  if (!props.items.length) return null;
  return (
    <section
      ref={section}
      className={`channelDeferredFlares${visible ? " isVisible" : ""}`}
      aria-label="Flares"
    >
      {visible && <ChannelFlaresContent {...props} />}
    </section>
  );
}
function ChannelFlaresContent({
  items,
  slug,
  name,
}: {
  items: PublicFlare[];
  slug: string;
  name: string;
}) {
  const [selected, setSelected] = useState<string | null>(null),
    [showAll, setShowAll] = useState(false),
    dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (selected || showAll) {
      const previous = document.activeElement as HTMLElement | null;
      const overflow = document.body.style.overflow;
      document.body.style.overflow = "hidden";
      dialog.current?.showModal();
      return () => {
        document.body.style.overflow = overflow;
        previous?.focus({ preventScroll: true });
      };
    }
  }, [selected, showAll]);
  const close = () => {
    setSelected(null);
    setShowAll(false);
  };
  if (!items.length) return null;
  return (
    <section className="channelRow channelRow--flare" aria-label="Flares">
      <header>
        <h2>Flares</h2>
        {items.length > 1 ? <SwipeForMore /> : null}
        {items.length > 12 && (
          <button className="channelMore" onClick={() => setShowAll(true)}>
            More
          </button>
        )}
      </header>
      <div className="channelTrack">
        {items.slice(0, 12).map((item) => (
          <button
            className="channelTile"
            key={item.id}
            data-member-action="flare"
            onClick={() => setSelected(item.id)}
            data-tv-focus=""
          >
            <img
              src={item.imagePath}
              srcSet={
                item.srcSet ??
                BRAND_IMAGE_WIDTHS.filter((width) => width <= item.width)
                  .map((width) => `${item.imagePath}?w=${width} ${width}w`)
                  .join(", ")
              }
              sizes="(max-width:767px) calc(100vw - 40px), (max-width:1199px) 45vw, 25vw"
              alt={item.alt}
              width={item.width}
              height={item.height}
              loading="lazy"
            />
            <FlareCaption text={item.body} />
          </button>
        ))}
      </div>
      {(selected || showAll) && (
        <dialog ref={dialog} className="channelFlareDialog" aria-label="Flare" onCancel={close}>
          <button className="channelClose" onClick={close} aria-label="Close">
            ×
          </button>
          <Suspense fallback={null}>
            <FlareView slug={slug} brandName={name} embedded selectedId={selected || undefined} />
          </Suspense>
        </dialog>
      )}
    </section>
  );
}
