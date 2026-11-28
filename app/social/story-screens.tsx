"use client";
import { socialResponseError } from "./access-prompts";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { SocialProfile } from "../../lib/domain/social";
import { DataState, SocialEmptyTile, ReportButton, SocialModal, useSocialData } from "./social-app";

type Story = {
  id: string;
  profile_id: string;
  name: string;
  caption: string;
  poster: string;
  duration: number;
  url?: string;
  hit: number;
  miss: number;
  mine: string | null;
  flipped: number;
  saved: number;
};
async function storyApi<T>(path: string, body: unknown = {}): Promise<T> {
  const r = await fetch("/api/social/stories/" + path, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const value = (await r.json()) as T & { error?: string };
  if (!r.ok) throw socialResponseError(r, value.error, "STORY_UNAVAILABLE");
  return value;
}
function StoryVideo({
  story,
  onProgress,
  onEnded,
}: {
  story: Story;
  onProgress: (n: number) => void;
  onEnded: () => void;
}) {
  const ref = useRef<HTMLVideoElement>(null),
    [error, setError] = useState("");
  useEffect(() => {
    let active = true,
      destroy: () => void = () => {};
    const video = ref.current;
    if (!video || !story.url) return;
    const start = async () => {
      if (video.canPlayType("application/vnd.apple.mpegurl")) video.src = story.url!;
      else {
        const Hls = (await import("hls.js")).default;
        if (!active) return;
        if (!Hls.isSupported()) throw new Error("PLAYBACK_UNAVAILABLE");
        const hls = new Hls({ maxBufferLength: 10 });
        destroy = () => hls.destroy();
        hls.on(Hls.Events.ERROR, (_, data) => {
          if (data.fatal) setError("PLAYBACK_UNAVAILABLE");
        });
        hls.loadSource(story.url!);
        hls.attachMedia(video);
      }
      try {
        await video.play();
      } catch {
        /* Native controls remain available when autoplay needs a gesture. */
      }
    };
    start().catch((e) => setError(e.message));
    return () => {
      active = false;
      destroy();
      video.pause();
      video.removeAttribute("src");
      video.load();
    };
  }, [story.id, story.url]);
  return (
    <>
      <video
        ref={ref}
        poster={story.poster}
        controls
        playsInline
        onTimeUpdate={(e) =>
          onProgress(
            e.currentTarget.duration ? e.currentTarget.currentTime / e.currentTarget.duration : 0,
          )
        }
        onEnded={onEnded}
      />
      {error && <p role="alert">{error}</p>}
    </>
  );
}
export function StoriesRow({ mode = "discover" }: { mode?: string }) {
  const { data, error, reload } = useSocialData("stories?mode=" + mode);
  const items = data?.stories as Story[] | undefined;
  return (
    <section>
      <div className="socialTitle">
        <h2>Stories</h2>
        <Link className="socialPill" href="/social/stories/create">
          New Story
        </Link>
      </div>
      <DataState data={data} error={error} retry={reload} />
      <div className="socialStories">
        {items?.length
          ? items.map((s) => (
              <div className="socialStoryTile" key={s.id}>
                <Link href={"/social/stories/" + s.id}>
                  <img src={s.poster} width={1080} height={1920} alt="" />
                  <span>{s.name}</span>
                </Link>
                <ReportButton type="story" id={s.id} />
              </div>
            ))
          : [0, 1, 2, 3, 4, 5].map((n) => (
              <div className="socialStoryTile socialEmptyStory" key={n}>
                <SocialEmptyTile shape="story" />
              </div>
            ))}
      </div>
    </section>
  );
}
export function StoryViewer({ id, me }: { id: string; me: SocialProfile }) {
  const touch = useRef<{ x: number; y: number } | null>(null);
  const { data, error, reload } = useSocialData("stories/" + id),
    { data: all } = useSocialData("stories"),
    [playing, setPlaying] = useState<Story | null>(null),
    [posterFailed, setPosterFailed] = useState(false),
    [progress, setProgress] = useState(0),
    [failure, setFailure] = useState(""),
    [views, setViews] = useState<Array<{ id: string; name: string }> | null>(null),
    [viewsNext, setViewsNext] = useState<{ before: string; beforeId: string } | null>(null),
    [flip, setFlip] = useState(false),
    [actions, setActions] = useState<Record<string, boolean>>({});
  const story = data?.story as Story | undefined,
    items = all?.stories as Story[] | undefined,
    index = items?.findIndex((s) => s.id === id) ?? -1;
  const move = (delta: number) => {
    const item = items?.[index + delta];
    location.assign(item ? "/social/stories/" + item.id : "/social");
  };
  const react = async (kind: string) => {
    try {
      await storyApi(id + "/reaction", {
        action: kind,
        on: !(
          actions[kind] ??
          (kind === "bunker"
            ? story?.saved
            : kind === "flip"
              ? story?.flipped
              : story?.mine === kind)
        ),
      });
      setActions((old) => ({
        ...old,
        [kind]: !(
          old[kind] ??
          (kind === "bunker"
            ? story?.saved
            : kind === "flip"
              ? story?.flipped
              : story?.mine === kind)
        ),
        ...(kind === "hit" ? { miss: false } : kind === "miss" ? { hit: false } : {}),
      }));
    } catch (e) {
      setFailure((e as Error).message);
    }
  };
  return (
    <>
      <div className="socialTitle">
        <h1>Stories</h1>
        <Link className="socialPill" href="/social/stories/create">
          New Story
        </Link>
      </div>
      <DataState data={data} error={error} retry={reload} />
      {story && (
        <>
          <div className="socialStoryViewer">
            <div className="socialStoryProgress" aria-label="Story progress">
              {(items?.length ? items : [story]).map((s, i) => (
                <progress key={s.id} max={1} value={i < index ? 1 : s.id === id ? progress : 0} />
              ))}
            </div>
            <div
              className="socialStoryPicture"
              onTouchStart={(e) => {
                const point = e.touches[0];
                touch.current =
                  e.touches.length === 1 && !(e.target as HTMLElement).closest("button,input,a")
                    ? { x: point.clientX, y: point.clientY }
                    : null;
              }}
              onTouchEnd={(e) => {
                const start = touch.current;
                touch.current = null;
                if (!start || e.changedTouches.length !== 1) return;
                const point = e.changedTouches[0],
                  dy = point.clientY - start.y;
                if (Math.abs(dy) > 60 && Math.abs(dy) > Math.abs(point.clientX - start.x) * 1.5)
                  move(dy < 0 ? 1 : -1);
              }}
              onTouchCancel={() => {
                touch.current = null;
              }}
            >
              {playing ? (
                <StoryVideo story={playing} onProgress={setProgress} onEnded={() => move(1)} />
              ) : (
                <>
                  {story.poster && !posterFailed ? (
                    <img src={story.poster} alt="" onError={() => setPosterFailed(true)} />
                  ) : (
                    <SocialEmptyTile shape="story" />
                  )}
                  <button
                    className="socialPill primary socialStoryPlay"
                    onClick={async () => {
                      try {
                        const value = await storyApi<{ story: Story }>(id + "/play");
                        setPlaying(value.story);
                      } catch (e) {
                        setFailure((e as Error).message);
                      }
                    }}
                  >
                    Play
                  </button>
                </>
              )}
              <button
                className="socialStoryZone left"
                aria-label="Previous Story"
                onClick={() => move(-1)}
              />
              <button
                className="socialStoryZone right"
                aria-label="Next Story"
                onClick={() => move(1)}
              />
            </div>
            <Link href={"/social/profiles/" + story.profile_id}>{story.name}</Link>
            {story.caption && <p>{story.caption}</p>}
            <div className="socialActions">
              {["hit", "miss"].map((kind) => (
                <button
                  className="socialPill"
                  aria-pressed={actions[kind] ?? story.mine === kind}
                  key={kind}
                  onClick={() => react(kind)}
                >
                  {kind === "hit" ? "Hit" : "Miss"}
                </button>
              ))}
              <button className="socialPill" onClick={() => setFlip(true)}>
                Flip
              </button>
              <button
                className="socialPill"
                aria-pressed={actions.bunker ?? !!story.saved}
                onClick={() => react("bunker")}
              >
                Bunker
              </button>
              <Link className="socialPill" href={"/social/comments/" + id + "/story"}>
                Comments
              </Link>
              <ReportButton type="story" id={id} />
              {story.profile_id === me.id && (
                <button
                  className="socialPill"
                  onClick={async () => {
                    try {
                      const r = await fetch("/api/social/stories/" + id + "/views", {
                          cache: "no-store",
                        }),
                        v = (await r.json()) as {
                          error?: string;
                          views: Array<{ id: string; name: string }>;
                          next?: { before: string; beforeId: string } | null;
                        };
                      if (!r.ok) throw socialResponseError(r, v.error);
                      setViews(v.views);
                      setViewsNext(v.next ?? null);
                    } catch (e) {
                      setFailure((e as Error).message);
                    }
                  }}
                >
                  Viewed by
                </button>
              )}
            </div>
          </div>
          {views && (
            <SocialModal title="Viewed by" close={() => setViews(null)}>
              {views.map((v) => (
                <Link key={v.id} href={"/social/profiles/" + v.id}>
                  {v.name}
                </Link>
              ))}
              {viewsNext && (
                <button
                  className="socialPill"
                  onClick={async () => {
                    try {
                      const r = await fetch(
                          "/api/social/stories/" +
                            id +
                            "/views?before=" +
                            encodeURIComponent(viewsNext.before) +
                            "&beforeId=" +
                            encodeURIComponent(viewsNext.beforeId),
                          { cache: "no-store" },
                        ),
                        v = (await r.json()) as {
                          views: Array<{ id: string; name: string }>;
                          next: { before: string; beforeId: string } | null;
                          error?: string;
                        };
                      if (!r.ok) throw socialResponseError(r, v.error);
                      setViews((old) => [
                        ...(old ?? []),
                        ...v.views.filter(
                          (item) => !old?.some((existing) => existing.id === item.id),
                        ),
                      ]);
                      setViewsNext(v.next);
                    } catch (e) {
                      setFailure((e as Error).message);
                    }
                  }}
                >
                  More
                </button>
              )}
            </SocialModal>
          )}
          {flip && (
            <SocialModal title="Flip" close={() => setFlip(false)}>
              <button className="socialPill" onClick={() => react("flip")}>
                Flip to my feed
              </button>
              <button
                className="socialPill"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(location.href);
                    setFlip(false);
                  } catch {
                    setFailure("COPY_LINK_UNAVAILABLE");
                  }
                }}
              >
                Copy link
              </button>
            </SocialModal>
          )}
        </>
      )}
      {failure && <p role="alert">{failure}</p>}
    </>
  );
}
