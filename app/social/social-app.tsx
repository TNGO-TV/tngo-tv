"use client";
import { socialResponseError } from "./access-prompts";

import { useAuth } from "@clerk/react";
import { viewportWidth } from "../viewport";
import Link from "next/link";
import { nextFocusTarget } from "../watch/tv-focus";
import { SOCIAL_COMMUNITY_ENABLED } from "../../lib/domain/social-features";
import { useEffect, useRef, useState } from "react";
import type { SocialFlare, SocialProfile } from "../../lib/domain/social";
import { REPORT_REASONS } from "../../lib/domain/social";
import { CourseFilmRow, type FilmTileCourse } from "../academy/_ui/media";
import { Placecard } from "../home-sections/placecard";
import { MessagesScreen } from "./messages";
import { StoriesRow, StoryViewer } from "./story-screens";
import { StoryComposer } from "./story-composer";
import { FlareComposer } from "./flare-composer";
import {
  AccountSecurityBridge,
  CommentsScreen,
  NotificationsScreen,
  OnboardingScreen,
  SettingsScreen,
} from "./community-screens";
import {
  DiscoverFrame,
  FeedFrame,
  FlareFrame,
  MessagesFrame,
  NotificationsFrame,
  OnboardingFrame,
  ProfileFrame,
  SettingsFrame,
  StoryFrame,
  type AccountSecurity,
} from "./social-frames";
import { useCustomerSessionEnabled } from "../account/account-panel";
function SocialLink(props: React.ComponentProps<typeof Link>) {
  const href = typeof props.href === "string" ? props.href : "";
  if (
    !SOCIAL_COMMUNITY_ENABLED &&
    (href.startsWith("/social/comments/") || href === "/social/notifications")
  )
    return (
      <span className={props.className} aria-disabled="true">
        {props.children}
      </span>
    );
  return <Link {...props} />;
}
export async function socialApi(path: string, body?: unknown, signal?: AbortSignal) {
  const response = await fetch("/api/social/" + path, {
    method: body === undefined ? "GET" : "POST",
    headers: body === undefined ? undefined : { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
    cache: "no-store",
    signal,
  });
  const data = (await response.json()) as {
    error?: string;
    flare: SocialFlare;
    profile: SocialProfile;
  };
  if (!response.ok) throw socialResponseError(response, data.error, "SOCIAL_UNAVAILABLE");
  return data;
}
export function useSocialData(path: string | null) {
  const [data, setData] = useState<Record<string, unknown> | null>(null),
    [error, setError] = useState(""),
    [version, setVersion] = useState(0);
  useEffect(() => {
    if (path === null) return;
    const controller = new AbortController();
    let active = true;
    fetch("/api/social/" + path, { signal: controller.signal, cache: "no-store" })
      .then(async (r) => {
        const value = (await r.json()) as Record<string, unknown>;
        if (!active) return;
        if (!r.ok) throw socialResponseError(r, value.error, "SOCIAL_UNAVAILABLE");
        setData(value);
        setError("");
      })
      .catch((e) => {
        if (active) setError(e.message);
      });
    return () => {
      active = false;
      controller.abort();
      setData(null);
    };
  }, [path, version]);
  return { data, error, reload: () => setVersion((v) => v + 1) };
}
export function SocialModal({
  title,
  children,
  close,
}: {
  title: string;
  children: React.ReactNode;
  close: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null,
      dialog = ref.current;
    dialog?.showModal();
    return () => {
      dialog?.close();
      if (previous?.isConnected) previous.focus();
    };
  }, []);
  return (
    <dialog
      ref={ref}
      className={"socialModal" + (title === "Flip" ? " socialFlip" : "")}
      onCancel={close}
      aria-label={title}
      onClick={(e) => {
        if (e.target !== e.currentTarget) return;
        const box = e.currentTarget.getBoundingClientRect();
        if (
          e.clientX < box.left ||
          e.clientX > box.right ||
          e.clientY < box.top ||
          e.clientY > box.bottom
        )
          close();
      }}
      onKeyDown={(e) => {
        if (
          ["GoBack", "BrowserBack", "Backspace"].includes(e.key) &&
          !(e.target as HTMLElement).closest("input,textarea,[contenteditable]")
        ) {
          e.preventDefault();
          e.stopPropagation();
          close();
          return;
        }
        if (
          !["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.key) ||
          (e.target as HTMLElement).closest("input,textarea,select")
        )
          return;
        const items = Array.from(
            e.currentTarget.querySelectorAll<HTMLElement>(
              "button:not(:disabled),a[href],input,textarea,select",
            ),
          ).filter((item) => item.getClientRects().length > 0),
          index = items.indexOf(document.activeElement as HTMLElement);
        if (!items.length) return;
        e.preventDefault();
        items[
          (index + (e.key === "ArrowUp" || e.key === "ArrowLeft" ? -1 : 1) + items.length) %
            items.length
        ].focus();
      }}
    >
      <h2>{title}</h2>
      {children}
      <button className="socialPill outline" onClick={close}>
        Cancel
      </button>
    </dialog>
  );
}
export function ReportButton({
  type,
  id,
  block,
}: {
  block?: () => Promise<void>;
  type: string;
  id: string;
}) {
  const [open, setOpen] = useState(false),
    [reason, setReason] = useState<string>(REPORT_REASONS[0]),
    [details, setDetails] = useState(""),
    [reported, setReported] = useState(false),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  return (
    <>
      <button className="socialPill outline" onClick={() => setOpen(true)}>
        {reported ? "Reported" : "Report"}
      </button>
      {open && (
        <SocialModal title={"Report " + type} close={() => setOpen(false)}>
          {reported ? (
            <p role="status">Reported</p>
          ) : (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setBusy(true);
                setError("");
                try {
                  await socialApi("reports", { targetType: type, targetId: id, reason, details });
                  setReported(true);
                } catch (e) {
                  setError((e as Error).message);
                } finally {
                  setBusy(false);
                }
              }}
            >
              <fieldset>
                <legend>Reason</legend>
                {REPORT_REASONS.map((r) => (
                  <label key={r} className="socialReason">
                    <input
                      type="radio"
                      name="reason"
                      checked={reason === r}
                      onChange={() => setReason(r)}
                    />
                    {r}
                  </label>
                ))}
              </fieldset>
              <label>
                Details
                <textarea
                  maxLength={2000}
                  value={details}
                  onChange={(e) => setDetails(e.target.value)}
                />
              </label>
              <button disabled={busy} className="socialPill primary">
                Submit
              </button>
            </form>
          )}
          {block && (
            <button
              className="socialPill outline"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                setError("");
                try {
                  await block();
                  setOpen(false);
                } catch (e) {
                  setError((e as Error).message);
                } finally {
                  setBusy(false);
                }
              }}
            >
              Block
            </button>
          )}
          {error && <p role="alert">{error}</p>}
        </SocialModal>
      )}
    </>
  );
}
export function FlareCard({
  flare,
  onChange,
  detail = false,
}: {
  flare: SocialFlare;
  onChange?: (f: SocialFlare) => void;
  detail?: boolean;
}) {
  const [current, setCurrent] = useState(flare),
    [share, setShare] = useState(false),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [copied, setCopied] = useState(false);
  const act = async (action: string, on: boolean) => {
    setBusy(true);
    setError("");
    try {
      const { flare: updated } = await socialApi("flares/" + current.id + "/reaction", {
        action,
        on,
      });
      setCurrent(updated);
      onChange?.(updated);
      return true;
    } catch (e) {
      setError((e as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  };
  return (
    <article className="socialFlare" data-detail={detail ? "true" : undefined}>
      <header className="socialIdentity">
        <span className="socialAccountIcon" aria-hidden="true" />
        <SocialLink href={"/social/profiles/" + current.profile_id}>{current.name}</SocialLink>
        {current.verified === 1 && (
          <span className="socialVerified" aria-label="Verified">
            ✓
          </span>
        )}
        <time dateTime={current.created_at}>
          {new Intl.DateTimeFormat(undefined, { dateStyle: "medium" }).format(
            new Date(current.created_at),
          )}
        </time>
      </header>
      <div className="socialPictures">
        {!current.images.length && <SocialEmptyTile />}
        {current.images.map((im, i) => (
          <SocialLink
            key={im.id}
            href={detail ? "#flare-actions" : "/social/flares/" + current.id}
            aria-label="Open Flare"
          >
            <picture>
              <source
                type="image/avif"
                srcSet={[360, 720, 1080]
                  .map((w) => `/api/social/images/${im.id}?width=${w} ${w}w`)
                  .join(",")}
              />
              <img
                src={"/api/social/images/" + im.id + "?width=720"}
                srcSet={[360, 720, 1080]
                  .map((w) => `/api/social/images/${im.id}?width=${w} ${w}w`)
                  .join(",")}
                sizes="(max-width:767px) calc(100vw - 40px), (max-width:1919px) 44vw, 44vw"
                width={im.width}
                height={im.height}
                alt={im.alt}
                loading={i === 0 && detail ? "eager" : "lazy"}
                decoding="async"
              />
            </picture>
          </SocialLink>
        ))}
      </div>
      <p className="socialCaption">{current.caption}</p>
      {current.status === "published" && (
        <div className="socialActions" id={detail ? "flare-actions" : undefined}>
          {(["hit", "miss"] as const).map((k) => (
            <button
              disabled={busy}
              key={k}
              aria-pressed={current.mine === k}
              className="socialPill"
              onClick={() => act(k, current.mine !== k)}
            >
              {k === "hit" ? "Hit" : "Miss"} {current[k] || ""}
            </button>
          ))}
          <SocialLink className="socialPill" href={"/social/comments/" + current.id}>
            Reply
          </SocialLink>
          <button className="socialPill" onClick={() => setShare(true)}>
            Flip {current.flip || ""}
          </button>
          <button
            disabled={busy}
            className="socialPill"
            aria-pressed={!!current.saved}
            onClick={() => act("bunker", !current.saved)}
          >
            Bunker
          </button>
          <ReportButton type="flare" id={current.id} />
        </div>
      )}
      {current.status === "draft" && (
        <SocialLink href={"/social/create?draft=" + current.id}>Edit draft</SocialLink>
      )}
      {error && <p role="alert">{error}</p>}
      {share && (
        <SocialModal title="Flip" close={() => setShare(false)}>
          <button
            disabled={busy}
            className="socialPill primary"
            onClick={async () => {
              if (await act("flip", !current.flipped)) setShare(false);
            }}
          >
            {current.flipped ? "Remove Flip" : "Flip to my feed"}
          </button>
          <SocialLink className="socialPill" href={"/social/messages?flare=" + current.id}>
            Send in a message
          </SocialLink>
          <button
            className="socialPill"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(
                  new URL("/social/flares/" + current.id, location.origin).href,
                );
                setCopied(true);
              } catch {
                setError("COPY_LINK_UNAVAILABLE");
              }
            }}
          >
            {copied ? "Copied" : "Copy link"}
          </button>
        </SocialModal>
      )}
    </article>
  );
}
export function SocialEmptyTile({ shape = "flare" }: { shape?: "flare" | "story" | "film" }) {
  return <Placecard kind={shape} className={"socialEmptyTile " + shape} />;
}
export function SocialList({ items }: { items: SocialFlare[] }) {
  return items.length ? (
    <div className="socialFeed">
      {items.map((f) => (
        <FlareCard key={f.id + f.version} flare={f} />
      ))}
    </div>
  ) : (
    <div className="socialFeed socialEmptyFeed">
      {[0, 1, 2].map((n) => (
        <SocialEmptyTile key={n} />
      ))}
    </div>
  );
}
export function FollowRow({
  profile,
  reload,
  compact = false,
  block,
}: {
  block?: () => Promise<void>;
  compact?: boolean;
  profile: SocialProfile & {
    following?: number;
  };
  reload: () => void;
}) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [following, setFollowing] = useState(!!profile.following);
  return (
    <article className={compact ? "socialPerson socialFollowControls" : "socialPerson"}>
      {!compact && (
        <SocialLink href={"/social/profiles/" + profile.id}>
          <strong>{profile.name}</strong>
          <small>{profile.type}</small>
        </SocialLink>
      )}
      <button
        disabled={busy}
        className="socialPill"
        aria-pressed={following}
        onClick={async () => {
          setBusy(true);
          try {
            await socialApi("profiles/" + profile.id + "/follow", { on: !following });
            setFollowing(!following);
            reload();
          } catch (e) {
            setError((e as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        {following ? "Following" : "Follow"}
      </button>
      {compact &&
        (profile.mutual ? (
          <SocialLink className="socialPill" href={"/social/messages/" + profile.id}>
            Message
          </SocialLink>
        ) : (
          <button className="socialPill" disabled>
            Message
          </button>
        ))}
      <ReportButton type="profile" id={profile.id} block={block} />
      {error && <p role="alert">{error}</p>}
    </article>
  );
}
function ProfileSetup({
  reload,
  profile,
  channels = [],
}: {
  reload: () => void;
  profile?: SocialProfile | null;
  channels?: Array<{
    id: string;
    name: string;
    type: string;
  }>;
}) {
  const [name, setName] = useState(profile?.name ?? ""),
    [bio, setBio] = useState(profile?.bio ?? ""),
    [error, setError] = useState(""),
    [channelId, setChannelId] = useState(profile?.channel_id ?? "");
  return (
    <form
      className="socialForm"
      onSubmit={async (e) => {
        e.preventDefault();
        try {
          await socialApi("me", { name, bio, channelId: channelId || undefined });
          if (!profile) {
            location.assign("/social/onboarding");
            return;
          }
          reload();
        } catch (e) {
          setError((e as Error).message);
        }
      }}
    >
      <>
        {channels.length > 0 && (
          <label>
            Channel
            <select value={channelId} onChange={(e) => setChannelId(e.target.value)}>
              <option value="">Viewer</option>
              {channels.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} · {c.type}
                </option>
              ))}
            </select>
          </label>
        )}
      </>
      <label>
        Name
        <input
          autoComplete="nickname"
          required
          maxLength={80}
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
      </label>
      <label>
        Bio
        <textarea maxLength={500} value={bio} onChange={(e) => setBio(e.target.value)} />
      </label>
      <button className="socialPill primary">Save profile</button>
      {error && <p role="alert">{error}</p>}
    </form>
  );
}
function Discover({ initialMode = "discover" }: { initialMode?: string } = {}) {
  const [q, setQ] = useState(""),
    [type, setType] = useState(""),
    [mode, setMode] = useState(initialMode),
    { data, error, reload } = useSocialData(
      "profiles?q=" + encodeURIComponent(q) + "&type=" + type + "&mode=" + mode,
    );
  return (
    <>
      <h1>Follow &amp; Discover</h1>
      <div className="socialTabs">
        {["discover", "following", "followers"].map((m) => (
          <button className={mode === m ? "active" : ""} onClick={() => setMode(m)} key={m}>
            {m[0].toUpperCase() + m.slice(1)}
          </button>
        ))}
      </div>
      <label>
        Search
        <input type="search" value={q} maxLength={100} onChange={(e) => setQ(e.target.value)} />
      </label>
      <div className="socialTabs">
        {["", "viewer", "creator", "brand", "instructor"].map((t) => (
          <button className={type === t ? "active" : ""} key={t} onClick={() => setType(t)}>
            {t ? t[0].toUpperCase() + t.slice(1) + "s" : "All"}
          </button>
        ))}
      </div>
      <DataState error={error} data={data} retry={reload} />
      {data && (
        <div className="socialPeople">
          {(data.profiles as SocialProfile[]).map((p) => (
            <FollowRow key={p.id} profile={p} reload={reload} />
          ))}
        </div>
      )}
    </>
  );
}
function ProfileMedia({ id, kind }: { id: string; kind: "films" | "stories" }) {
  const { data, error, reload } = useSocialData("profiles/" + id + "/media?kind=" + kind);
  const media = (data?.items ?? []) as Array<{
      id: string;
      title: string;
      image: string;
      href: string;
    }>,
    stories = (data?.stories ?? []) as Array<{ id: string; caption: string; poster: string }>;
  const items = [
    ...media,
    ...stories.map((story) => ({
      id: story.id,
      title: story.caption,
      image: story.poster,
      href: "/social/stories/" + story.id,
    })),
  ];
  return (
    <section>
      <h2>{kind === "films" ? "Films" : "Stories"}</h2>
      <DataState data={data} error={error} retry={reload} />
      <div className={"socialProfileMedia " + kind}>
        {items.length
          ? items.map((item) => (
              <SocialLink key={item.id} href={item.href}>
                <img src={item.image} alt="" loading="lazy" />
                {item.title && <strong>{item.title}</strong>}
              </SocialLink>
            ))
          : Array.from({ length: kind === "films" ? 4 : 6 }, (_, n) => (
              <SocialEmptyTile key={n} shape={kind === "films" ? "film" : "story"} />
            ))}
      </div>
    </section>
  );
}
function ProfileConnections({ id, mode }: { id: string; mode: string }) {
  const endpoint = "profiles/" + id + "/connections?mode=" + mode,
    { data, error, reload } = useSocialData(endpoint),
    [extra, setExtra] = useState<SocialProfile[]>([]),
    [next, setNext] = useState<{ name: string; id: string } | null | undefined>(undefined),
    [failure, setFailure] = useState(""),
    [busy, setBusy] = useState(false);
  const profiles = [...((data?.profiles ?? []) as SocialProfile[]), ...extra],
    cursor =
      next === undefined ? (data?.next as { name: string; id: string } | null | undefined) : next;
  return (
    <section>
      <h2>{mode === "followers" ? "Followers" : "Following"}</h2>
      <DataState data={data} error={error} retry={reload} />
      <div className="socialPeople">
        {profiles.map((profile) => (
          <FollowRow
            key={profile.id}
            profile={profile}
            reload={() => {
              setExtra([]);
              setNext(undefined);
              reload();
            }}
          />
        ))}
      </div>
      {cursor && (
        <button
          className="socialPill"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            try {
              const response = await fetch(
                  "/api/social/" +
                    endpoint +
                    "&beforeName=" +
                    encodeURIComponent(cursor.name) +
                    "&beforeId=" +
                    encodeURIComponent(cursor.id),
                  { cache: "no-store" },
                ),
                result = (await response.json()) as {
                  profiles: SocialProfile[];
                  next: { name: string; id: string } | null;
                  error?: string;
                };
              if (!response.ok) throw socialResponseError(response, result.error);
              setExtra((old) => [
                ...old,
                ...result.profiles.filter(
                  (profile) => !profiles.some((existing) => existing.id === profile.id),
                ),
              ]);
              setNext(result.next);
            } catch (e) {
              setFailure((e as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        >
          More
        </button>
      )}
      {failure && <p role="alert">{failure}</p>}
    </section>
  );
}
function ProfileFlares({ id, initial }: { id: string; initial: SocialFlare[] }) {
  const [extra, setExtra] = useState<SocialFlare[]>([]),
    [more, setMore] = useState(true),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const items = [...initial, ...extra],
    last = items.at(-1);
  return (
    <>
      <h2>Flares</h2>
      <SocialList items={items} />
      {initial.length === 24 && more && last && (
        <button
          className="socialPill"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            try {
              const response = await fetch(
                  "/api/social/profiles/" +
                    id +
                    "/flares?before=" +
                    encodeURIComponent(last.created_at) +
                    "&beforeId=" +
                    encodeURIComponent(last.id),
                  { cache: "no-store" },
                ),
                result = (await response.json()) as { items: SocialFlare[]; error?: string };
              if (!response.ok) throw socialResponseError(response, result.error);
              setExtra((old) => [
                ...old,
                ...result.items.filter(
                  (item) => !items.some((existing) => existing.id === item.id),
                ),
              ]);
              setMore(result.items.length === 24);
            } catch (e) {
              setError((e as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        >
          More
        </button>
      )}
      {error && <p role="alert">{error}</p>}
    </>
  );
}
function ProfileView({ id, me }: { id: string; me: SocialProfile }) {
  const { data, error, reload } = useSocialData("profiles/" + id),
    p = data?.profile as SocialProfile | undefined,
    [tab, setTab] = useState("flares");
  const courses = (data?.courses ?? []) as FilmTileCourse[];
  return (
    <>
      <h1>Profile</h1>
      <DataState error={error} data={data} retry={reload} />
      {p && (
        <>
          <div className="socialTabs">
            <span className="active">{p.type[0].toUpperCase() + p.type.slice(1)}</span>
          </div>
          <div className="socialIdentity">
            <span className="socialAccountIcon" aria-hidden="true" />
            <strong>{p.name}</strong>
            {p.verified === 1 && (
              <span className="socialVerified" aria-label="Verified">
                ✓
              </span>
            )}
          </div>
          {p.id !== me.id && (
            <div className="socialActions">
              <FollowRow
                compact
                profile={p}
                reload={reload}
                block={async () => {
                  await socialApi("profiles/" + p.id + "/block", { on: true });
                  location.assign("/social");
                }}
              />
            </div>
          )}
          <div className="socialBio">{p.bio && <p>{p.bio}</p>}</div>
          {p.channel_slug && p.type !== "viewer" && (
            <SocialLink
              className="socialPill"
              href={
                (p.type === "brand"
                  ? "/brands/"
                  : p.type === "instructor"
                    ? "/instructors/"
                    : "/creators/") + p.channel_slug
              }
            >
              {p.type === "brand"
                ? "Visit brand channel"
                : p.type === "creator"
                  ? "Visit channel"
                  : "Courses"}
            </SocialLink>
          )}
          {p.id === me.id && (
            <>
              <div className="socialActions">
                <SocialLink className="socialPill" href="/social/messages">
                  Messages
                </SocialLink>
                <SocialLink className="socialPill" href="/social/settings">
                  Settings
                </SocialLink>
                {!p.onboarded && (
                  <SocialLink className="socialPill" href="/social/onboarding">
                    Pick interests
                  </SocialLink>
                )}
              </div>
              <details>
                <summary>Edit profile</summary>
                <ProfileSetup profile={p} reload={reload} />
              </details>
            </>
          )}
          <div className="socialTabs">
            {["flares", "films", "stories", "followers", "following"].map((value) => (
              <button
                key={value}
                className={tab === value ? "active" : ""}
                onClick={() => setTab(value)}
              >
                {value[0].toUpperCase() + value.slice(1)}
              </button>
            ))}
          </div>
          {tab === "flares" ? (
            <>
              <ProfileFlares key={p.id} id={p.id} initial={(data?.items ?? []) as SocialFlare[]} />
              {p.type === "instructor" && (
                <section className="socialCourses">
                  <h2>Courses</h2>
                  {courses.length ? (
                    <CourseFilmRow courses={courses} />
                  ) : (
                    <div className="socialCourseEmptyRow">
                      {[0, 1, 2, 3].map((n) => (
                        <SocialEmptyTile key={n} shape="film" />
                      ))}
                    </div>
                  )}
                </section>
              )}
            </>
          ) : tab === "films" || tab === "stories" ? (
            <ProfileMedia key={p.id + tab} id={p.id} kind={tab} />
          ) : (
            <ProfileConnections key={p.id + tab} id={p.id} mode={tab} />
          )}
        </>
      )}
    </>
  );
}
function Feed({ mode = "discover", bunker = false }: { mode?: string; bunker?: boolean }) {
  const [selected, setSelected] = useState(mode),
    [extra, setExtra] = useState<SocialFlare[]>([]),
    [more, setMore] = useState(true),
    [busy, setBusy] = useState(false),
    [failure, setFailure] = useState("");
  const endpoint = bunker ? "bunker" : "feed?mode=" + selected;
  const { data, error, reload } = useSocialData(endpoint);
  const first = (data?.items ?? []) as SocialFlare[],
    items = [
      ...first,
      ...extra.filter((item) => !first.some((existing) => existing.id === item.id)),
    ];
  const loadMore = async () => {
    const last = items.at(-1);
    if (!last || busy) return;
    setBusy(true);
    setFailure("");
    try {
      const response = await fetch(
        "/api/social/" +
          endpoint +
          "&before=" +
          encodeURIComponent(last.created_at) +
          "&beforeId=" +
          encodeURIComponent(last.id),
        { cache: "no-store" },
      );
      const result = (await response.json()) as { items: SocialFlare[]; error?: string };
      if (!response.ok) throw socialResponseError(response, result.error);
      setExtra((old) => [
        ...old,
        ...result.items.filter((item) => !old.some((existing) => existing.id === item.id)),
      ]);
      setMore(result.items.length === 24);
    } catch (e) {
      setFailure((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <div className="socialTitle">
        <h1>{bunker ? "Bunker" : "Feed"}</h1>
        {!bunker && (
          <SocialLink className="socialPill primary" href="/social/create">
            New Flare
          </SocialLink>
        )}
      </div>
      {!bunker && (
        <div className="socialTabs">
          {["following", "discover"].map((t) => (
            <button
              key={t}
              onClick={() => {
                setSelected(t);
                setExtra([]);
                setMore(true);
              }}
              className={selected === t ? "active" : ""}
            >
              {t === "following" ? "Following" : "Discover"}
            </button>
          ))}
        </div>
      )}
      <StoriesRow mode={bunker ? "bunker" : selected} />
      <DataState error={error} data={data} retry={reload} />
      {data && (
        <>
          <h2>Flares</h2>
          <SocialList items={items} />
        </>
      )}
      {!bunker && first.length === 24 && more && (
        <button className="socialPill" disabled={busy} onClick={loadMore}>
          More
        </button>
      )}
      {failure && <p role="alert">{failure}</p>}
    </>
  );
}
function FlareView({ id }: { id: string }) {
  const { data, error, reload } = useSocialData("flares/" + id);
  return (
    <>
      <h1>Flares</h1>
      <DataState error={error} data={data} retry={reload} />
      {data && (
        <div className="socialDetail">
          <FlareCard flare={data.flare as SocialFlare} detail />
        </div>
      )}
    </>
  );
}
export function DataState({
  error,
  data,
  retry,
}: {
  error: string;
  data: unknown;
  retry: () => void;
}) {
  return error ? (
    <div role="alert">
      <p>{error === "SIGN_IN_REQUIRED" ? "Sign in" : error.replaceAll("_", " ")}</p>
      {error === "SIGN_IN_REQUIRED" ? (
        <SocialLink className="socialPill primary" href="/sign-in?return_to=%2Fsocial">
          Sign in
        </SocialLink>
      ) : (
        <button className="socialPill" onClick={retry}>
          Retry
        </button>
      )}
    </div>
  ) : !data ? (
    <div className="socialLoading" role="status" aria-label="Loading">
      <progress />
    </div>
  ) : null;
}
function AccountWarnings() {
  const { data, reload } = useSocialData("warnings"),
    [error, setError] = useState("");
  return (
    <>
      {(data?.warnings as Array<{ id: string; message: string }> | undefined)?.map((w) => (
        <aside key={w.id} className="socialWarning" role="status">
          <strong>Account warning</strong>
          <p>{w.message}</p>
          <button
            className="socialPill"
            onClick={async () => {
              try {
                await socialApi("warnings/" + w.id, {});
                reload();
              } catch (e) {
                setError((e as Error).message);
              }
            }}
          >
            Acknowledge
          </button>
        </aside>
      ))}
      {error && <p role="alert">{error}</p>}
    </>
  );
}
function SocialIcon({ name }: { name: string }) {
  return (
    <span
      className="socialNavIcon"
      aria-hidden="true"
      style={{
        maskImage:
          "url(/social/icons/" +
          (name === "home"
            ? "feed"
            : name === "notifications"
              ? "notifications"
              : name === "account"
                ? "account"
                : "search") +
          ".svg)",
      }}
    />
  );
}
export function SocialApp({ path }: { path: string[] }) {
  return useCustomerSessionEnabled() ? (
    <AuthenticatedSocialSession path={path} />
  ) : (
    <SocialScreen path={path} session="guest" />
  );
}
function AuthenticatedSocialSession({ path }: { path: string[] }) {
  const { isLoaded, userId } = useAuth();
  return (
    <SocialScreen
      key={userId ?? "guest"}
      path={path}
      session={!isLoaded ? "loading" : userId ? "member" : "guest"}
    />
  );
}
function SocialScreen({
  path,
  session,
}: {
  path: string[];
  session: "loading" | "guest" | "member";
}) {
  const { data, error: profileError, reload } = useSocialData(session === "member" ? "me" : null),
    error = session === "guest" ? "SIGN_IN_REQUIRED" : profileError,
    me = data?.profile as SocialProfile | null | undefined,
    [page, target] = path;
  const active =
    page === "discover"
      ? "Discover"
      : page === "notifications"
        ? "Notifications"
        : page === "bunker"
          ? "Bunker"
          : ["profiles", "settings", "messages"].includes(page)
            ? "Profile"
            : "Feed";
  const links = [
    ["Feed", "/social", "home"],
    ["Discover", "/social/discover", "search"],
    ["New Flare", "/social/create", "add"],
    ["Notifications", "/social/notifications", "notifications"],
    ["Profile", me ? "/social/profiles/" + me.id : "/social/profile", "account"],
  ];
  useEffect(() => {
    const listener = (e: KeyboardEvent) => {
      if (e.defaultPrevented || viewportWidth() < 1920) return;
      const target = e.target as HTMLElement,
        input = target.closest("input");
      if (input instanceof HTMLInputElement && input.type === "checkbox" && e.key === "Enter") {
        e.preventDefault();
        input.click();
        return;
      }
      if (
        target.closest("textarea,select,[contenteditable]") ||
        (input instanceof HTMLInputElement && !["checkbox", "radio"].includes(input.type))
      )
        return;
      if (input instanceof HTMLInputElement && input.type === "radio" && e.key.startsWith("Arrow"))
        return;
      const focused = document.activeElement as HTMLElement | null;
      if (focused?.closest("dialog")) return;
      if (["GoBack", "BrowserBack", "Backspace"].includes(e.key)) {
        e.preventDefault();
        if (document.fullscreenElement) {
          void document.exitFullscreen().catch(() => {});
          return;
        }
        if (history.length > 1) history.back();
        else location.assign("/social");
        return;
      }
      const directions: Record<string, "left" | "right" | "up" | "down"> = {
          ArrowLeft: "left",
          ArrowRight: "right",
          ArrowUp: "up",
          ArrowDown: "down",
        },
        direction = directions[e.key];
      if (!direction) return;
      const items = Array.from(
        document.querySelectorAll<HTMLElement>(
          '.socialShell a[href],.socialShell button:not(:disabled),.socialShell input[type=checkbox]:not(:disabled),.socialShell input[type=radio]:not(:disabled),.socialShell [tabindex="0"]',
        ),
      ).filter((item) => item.getClientRects().length > 0);
      const next =
        !focused || focused === document.body
          ? items[0]
          : nextFocusTarget(
              focused.getBoundingClientRect(),
              items
                .filter((item) => item !== focused && !focused.contains(item))
                .map((item) => ({ box: item.getBoundingClientRect(), item })),
              direction,
            );
      if (next) {
        e.preventDefault();
        next.focus({ preventScroll: true });
        next.scrollIntoView({ block: "nearest", inline: "nearest" });
      }
    };
    addEventListener("keydown", listener);
    return () => removeEventListener("keydown", listener);
  }, []);
  const status = error === "PROFILE_REQUIRED" || (data && !me);
  const enabled = useCustomerSessionEnabled(),
    [security, setSecurity] = useState<AccountSecurity | null>(null);
  // Every approved Social screen renders from its Figma frame (app/social/social-frames.tsx).
  const framed =
    me && !["banned", "deleted"].includes(me.status) ? (
      !page ? (
        <FeedFrame me={me} />
      ) : page === "bunker" ? (
        <FeedFrame me={me} bunker />
      ) : page === "discover" ? (
        <DiscoverFrame me={me} />
      ) : page === "followers" ? (
        <DiscoverFrame me={me} initialMode="followers" />
      ) : page === "profiles" && target ? (
        <ProfileFrame key={target} me={me} id={target} />
      ) : page === "profile" ? (
        <ProfileFrame key={me.id} me={me} id={me.id} />
      ) : page === "flares" && target ? (
        <FlareFrame key={target} me={me} id={target} />
      ) : page === "comments" && target ? (
        <FlareFrame
          key={target}
          me={me}
          id={target}
          comments
          type={path[2] === "story" ? "story" : "flare"}
        />
      ) : page === "notifications" ? (
        <NotificationsFrame me={me} />
      ) : page === "messages" ? (
        <MessagesFrame key={target ?? "inbox"} me={me} peerId={target} />
      ) : page === "onboarding" ? (
        <OnboardingFrame me={me} />
      ) : page === "settings" ? (
        <SettingsFrame me={me} security={security} />
      ) : page === "create" ? (
        <FlareComposer me={me} />
      ) : page === "stories" && target === "create" ? (
        <StoryComposer me={me} />
      ) : page === "stories" && target ? (
        <StoryFrame key={target} me={me} id={target} />
      ) : null
    ) : null;
  if (framed)
    return (
      <>
        {enabled && <AccountSecurityBridge onReady={setSecurity} />}
        <div className="socialFramed">
          <AccountWarnings />
        </div>
        {framed}
      </>
    );
  return (
    <div className="socialShell">
      <header className="socialHeader">
        <SocialLink href="/" aria-label="TNGO TV">
          <img src="/tngo-logo.png" width="80" height="60" alt="TNGO" />
        </SocialLink>
        <nav aria-label="Social">
          {[
            ["Feed", "/social"],
            ["Discover", "/social/discover"],
            ["Notifications", "/social/notifications"],
            ["Bunker", "/social/bunker"],
            ["Profile", me ? "/social/profiles/" + me.id : "/social/profile"],
          ].map(([label, href]) => (
            <SocialLink className={active === label ? "active" : ""} href={href} key={label}>
              {label}
            </SocialLink>
          ))}
        </nav>
        <SocialLink className="socialPill outline tvLink" href="/">
          TNGO TV
        </SocialLink>
        <SocialLink className="socialPill primary newFlareLink" href="/social/create">
          New Flare
        </SocialLink>
        <SocialLink className="socialPhoneSearch" href="/search" aria-label="Search">
          <SocialIcon name="search" />
        </SocialLink>
      </header>
      <main className="socialMain">
        {me && <AccountWarnings />}
        <DataState error={error} data={data} retry={reload} />
        {status ? (
          <>
            <h1>Profile</h1>
            <ProfileSetup
              reload={reload}
              channels={
                data?.channels as Array<{
                  id: string;
                  name: string;
                  type: string;
                }>
              }
            />
          </>
        ) : me && ["banned", "deleted"].includes(me.status) ? (
          <p role="alert">Account unavailable</p>
        ) : me ? (
          !page ? (
            <Feed />
          ) : page === "messages" ? (
            <MessagesScreen key={target ?? "inbox"} peerId={target} me={me} />
          ) : page === "create" ? (
            <FlareComposer me={me} />
          ) : page === "discover" ? (
            <Discover />
          ) : page === "followers" ? (
            <Discover initialMode="followers" />
          ) : page === "profiles" && target ? (
            <ProfileView key={target} id={target} me={me} />
          ) : page === "profile" ? (
            <ProfileView key={me.id} id={me.id} me={me} />
          ) : page === "flares" && target ? (
            <FlareView id={target} />
          ) : page === "stories" && target === "create" ? (
            <StoryComposer me={me} />
          ) : page === "stories" && !target ? (
            <>
              <h1>Stories</h1>
              <StoriesRow />
            </>
          ) : page === "stories" && target ? (
            <StoryViewer key={target} id={target} me={me} />
          ) : page === "notifications" ? (
            <NotificationsScreen />
          ) : page === "settings" ? (
            <SettingsScreen />
          ) : page === "onboarding" ? (
            <OnboardingScreen />
          ) : page === "comments" && target ? (
            <CommentsScreen
              targetId={target}
              type={path[2] === "story" ? "story" : "flare"}
              me={me}
            />
          ) : page === "bunker" ? (
            <Feed bunker />
          ) : (
            <p>Not found</p>
          )
        ) : null}
      </main>
      <nav className="socialBottom" aria-label="Social phone navigation">
        {links.map(([label, href, icon]) => (
          <SocialLink
            key={label}
            className={
              (page === "create" ? label === "New Flare" : label === active) ? "active" : ""
            }
            href={href}
          >
            <span aria-hidden="true" className={icon === "add" ? "socialAdd" : ""}>
              {icon === "add" ? "+" : <SocialIcon name={icon} />}
            </span>
            {label}
          </SocialLink>
        ))}
      </nav>
    </div>
  );
}
