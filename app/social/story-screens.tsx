"use client";
import { socialResponseError } from "./access-prompts";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { PublicStories, usePublicSocial } from "./social-public";
import { StoryPlayback } from "./story-playback";
import type { SocialProfile } from "../../lib/domain/social";
import { parseStoryEdit, storyPlacement } from "../../lib/domain/story-edit";
import { DataState, useSocialData } from "./social-data";
import { Icon, ICONS } from "./social-chrome";
import { Avatar, ReportButton, SocialEmptyTile, SocialModal, timeAgo } from "./social-ui";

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
  created_at?: string;
  edit?: unknown;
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
/** One scrollable strip of member and published channel Story/Flare avatar rings. */
export function StoriesRow({
  mode = "discover",
  saved = false,
}: {
  mode?: string;
  saved?: boolean;
}) {
  const { data, error, reload } = useSocialData("stories?mode=" + mode);
  const publicData = usePublicSocial();
  const items = data?.stories as Story[] | undefined;
  if (saved && !items?.length && !error) return null;
  return (
    <section className="sx-stories" aria-label={saved ? "Saved Stories" : "Stories"}>
      {saved && <h2 className="sx-sectionTitle">Saved Stories</h2>}
      <div className="sx-storyTrack socialStories">
        {!saved && (
          <Link className="sx-story add" href="/social/stories/create">
            <span className="sx-storyArt">
              <Icon size={26}>{ICONS.add}</Icon>
            </span>
            <span className="sx-storyName">Your Story</span>
          </Link>
        )}
        {items?.map((s) => (
          <Link className="sx-story" key={s.id} href={"/social/stories/" + s.id}>
            <span className="sx-storyArt">
              {s.poster ? (
                <img src={s.poster} alt="" loading="lazy" />
              ) : (
                <SocialEmptyTile shape="story" />
              )}
              <Avatar name={s.name} size="sm" />
            </span>
            <span className="sx-storyName">{s.name}</span>
          </Link>
        ))}
        {!saved && mode !== "following" && <PublicStories embedded />}
        {!items && !error && (
          <span className="sx-storyLoading" role="status" aria-label="Loading Stories" />
        )}
        {!saved &&
          items &&
          !items.length &&
          !publicData.flares.length &&
          !publicData.stories.length && (
            <p className="sx-storyHint">
              No Stories today. Short vertical videos, gone in 24 hours.
            </p>
          )}
      </div>
      {error && <DataState data={data} error={error} retry={reload} />}
    </section>
  );
}
export function StoryViewer({ id, me }: { id: string; me: SocialProfile }) {
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const [paused, setPaused] = useState(false);
  useEffect(() => {
    dialog.current?.showModal();
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, []);
  const holdStarted = useRef(0);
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
    router.push(item ? "/social/stories/" + item.id : "/social");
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
  const edit = parseStoryEdit(playing?.edit ?? story?.edit),
    place = storyPlacement(edit);
  // A Story shows only its chosen 9:16 window, the poster as well as the video.
  const windowStyle = edit
    ? {
        position: "absolute" as const,
        left: `${place.left * 100}%`,
        top: `${place.top * 100}%`,
        width: `${place.width * 100}%`,
        height: `${place.height * 100}%`,
        objectFit: "fill" as const,
      }
    : undefined;
  const pressed = (kind: string) =>
    actions[kind] ??
    (kind === "bunker"
      ? !!story?.saved
      : kind === "flip"
        ? !!story?.flipped
        : story?.mine === kind);
  return (
    <dialog
      ref={dialog}
      className="sx-storyView"
      aria-label="Story viewer"
      onClose={() => router.push("/social")}
      onKeyDown={(e) => {
        if (e.key === "ArrowRight") move(1);
        if (e.key === "ArrowLeft") move(-1);
      }}
    >
      <button
        type="button"
        className="sx-storyClose"
        aria-label="Close Story viewer"
        onClick={() => router.push("/social")}
      >
        <Icon size={24}>{ICONS.close}</Icon>
      </button>
      <DataState data={data} error={error} retry={reload} />
      {story && (
        <>
          <div className="sx-storyStage socialStoryViewer">
            <div className="sx-storyBars" aria-label="Story progress">
              {(items?.length ? items : [story]).map((s, i) => (
                <progress key={s.id} max={1} value={i < index ? 1 : s.id === id ? progress : 0} />
              ))}
            </div>
            <header className="sx-storyTop">
              <Link className="sx-who" href={"/social/profiles/" + story.profile_id}>
                <Avatar name={story.name} size="sm" />
                <span className="sx-whoText">
                  <strong>{story.name}</strong>
                  {story.created_at && <small>{timeAgo(story.created_at)}</small>}
                </span>
              </Link>
              <Link className="sx-iconBtn" href="/social" aria-label="Close Story">
                <Icon size={18}>{ICONS.close}</Icon>
              </Link>
            </header>
            <div
              className="sx-storyPicture socialStoryPicture"
              onContextMenu={(e) => e.preventDefault()}
              onPointerDown={() => {
                holdStarted.current = Date.now();
                setPaused(true);
              }}
              onPointerUp={() => setPaused(false)}
              onPointerCancel={() => setPaused(false)}
              onTouchStart={(e) => {
                const point = e.touches[0];
                touch.current =
                  e.touches.length === 1 &&
                  !(e.target as HTMLElement).closest("button:not(.sx-storyZone),input,a")
                    ? { x: point.clientX, y: point.clientY }
                    : null;
              }}
              onTouchEnd={(e) => {
                const start = touch.current;
                touch.current = null;
                if (!start || e.changedTouches.length !== 1) return;
                const point = e.changedTouches[0],
                  dy = point.clientY - start.y;
                const dx = point.clientX - start.x;
                if (Math.abs(dx) > 50 || Math.abs(dy) > 60)
                  move((Math.abs(dx) > Math.abs(dy) ? dx : dy) < 0 ? 1 : -1);
              }}
              onTouchCancel={() => {
                touch.current = null;
              }}
            >
              {playing?.url ? (
                <StoryPlayback
                  key={playing.id}
                  title={playing.caption || playing.name}
                  manifestUrl={playing.url}
                  poster={playing.poster}
                  edit={edit}
                  paused={paused}
                  onProgress={setProgress}
                  onEnded={() => move(1)}
                />
              ) : (
                <>
                  {story.poster && !posterFailed ? (
                    <img
                      src={story.poster}
                      alt=""
                      style={windowStyle}
                      onError={() => setPosterFailed(true)}
                    />
                  ) : (
                    <SocialEmptyTile shape="story" />
                  )}
                  <button
                    type="button"
                    className="sx-play"
                    aria-label="Play Story"
                    onClick={async () => {
                      try {
                        const value = await storyApi<{ story: Story }>(id + "/play");
                        setPlaying(value.story);
                      } catch (e) {
                        setFailure((e as Error).message);
                      }
                    }}
                  >
                    <svg viewBox="0 0 24 24" width="28" height="28" aria-hidden="true">
                      <path d="M8 5.5v13l10.5-6.5z" fill="currentColor" />
                    </svg>
                  </button>
                </>
              )}
              <button
                type="button"
                className="sx-storyZone left"
                aria-label="Previous Story"
                onClick={() => {
                  if (Date.now() - holdStarted.current < 250) move(-1);
                }}
              />
              <button
                type="button"
                className="sx-storyZone right"
                aria-label="Next Story"
                onClick={() => {
                  if (Date.now() - holdStarted.current < 250) move(1);
                }}
              />
            </div>
            {story.caption && <p className="sx-storyCaption">{story.caption}</p>}
          </div>
          <div className="sx-storyActions socialActions">
            {(["hit", "miss"] as const).map((kind) => (
              <button
                type="button"
                className={"sx-act " + kind}
                aria-pressed={pressed(kind)}
                key={kind}
                onClick={() => react(kind)}
              >
                <Icon size={20}>{ICONS[kind]}</Icon>
                <span>{kind === "hit" ? "Hit" : "Miss"}</span>
              </button>
            ))}
            <Link className="sx-act" href={"/social/comments/" + id + "/story"}>
              <Icon size={20}>{ICONS.reply}</Icon>
              <span>Comments</span>
            </Link>
            <button
              type="button"
              className="sx-act"
              aria-pressed={pressed("flip")}
              onClick={() => setFlip(true)}
            >
              <Icon size={20}>{ICONS.flip}</Icon>
              <span>Flip</span>
            </button>
            <button
              type="button"
              className="sx-act"
              aria-label="Save to Bunker"
              aria-pressed={pressed("bunker")}
              onClick={() => react("bunker")}
            >
              <Icon size={20}>{ICONS.save}</Icon>
              <span>Bunker</span>
            </button>
            {story.profile_id === me.id ? (
              <button
                type="button"
                className="sx-act"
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
                <Icon size={20}>{ICONS.profile}</Icon>
                <span>Viewed by</span>
              </button>
            ) : (
              <ReportButton type="story" id={id} />
            )}
          </div>
          {views && (
            <SocialModal title="Viewed by" close={() => setViews(null)}>
              {views.length ? (
                <div className="sx-people compact">
                  {views.map((v) => (
                    <Link className="sx-who" key={v.id} href={"/social/profiles/" + v.id}>
                      <Avatar name={v.name} size="sm" />
                      <span className="sx-whoText">
                        <strong>{v.name}</strong>
                      </span>
                    </Link>
                  ))}
                </div>
              ) : (
                <p className="sx-quiet">No one has watched this Story yet.</p>
              )}
              {viewsNext && (
                <button
                  type="button"
                  className="sx-btn ghost"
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
                  Load more
                </button>
              )}
            </SocialModal>
          )}
          {flip && (
            <SocialModal title="Flip this Story" close={() => setFlip(false)}>
              <div className="sx-stack">
                <button type="button" className="sx-btn primary" onClick={() => react("flip")}>
                  <Icon size={18}>{ICONS.flip}</Icon>
                  {pressed("flip") ? "Remove Flip" : "Flip to my followers"}
                </button>
                <button
                  type="button"
                  className="sx-btn ghost"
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
              </div>
            </SocialModal>
          )}
        </>
      )}
      {failure && (
        <p className="sx-alert" role="alert">
          {failure.replaceAll("_", " ")}
        </p>
      )}
    </dialog>
  );
}
