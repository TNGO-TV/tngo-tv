"use client";
import "./discover-control-surfaces.css";
import { socialResponseError } from "./access-prompts";

import { parseStoryEdit, storyPlacement } from "../../lib/domain/story-edit";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { REPORT_REASONS, type SocialFlare, type SocialProfile } from "../../lib/domain/social";
import {
  FigmaLayoutView,
  type Device,
  type DeviceBindings,
  type LayoutNode,
  type NodeBinding,
  type RouteLayouts,
} from "../figma-layouts/figma-layout-view";
import { bindDevices, DEVICES } from "../figma-layouts/bind";
import { bindFooter } from "../figma-layouts/footer";
import { SocialModal, socialApi, useSocialData } from "./social-app";
import {
  ago,
  bindChrome,
  bindFlareActions,
  bindFlareCard,
  bindIdentity,
  bindLabels,
  bindTile,
  contentList,
  flareImage,
  kit,
  rowGap,
  type FlareActions,
  type Kit,
  type ListItem,
  type Put,
} from "./frame-kit";

/** The approved Social frames, loaded per route (docs/figma/page-map.json). */
const FRAMES: Record<string, () => Promise<{ default: unknown }>> = {
  "/social": () => import("../figma-layouts/data/social.json"),
  "/social/discover": () => import("../figma-layouts/data/social--discover.json"),
  "/social/followers": () => import("../figma-layouts/data/social--followers.json"),
  "/social/flares/[flareId]": () => import("../figma-layouts/data/social--flares--_flareId.json"),
  "/social/stories/[storyId]": () => import("../figma-layouts/data/social--stories--_storyId.json"),
  "/social/stories/create": () => import("../figma-layouts/data/social--stories--create.json"),
  "/social/create": () => import("../figma-layouts/data/social--create.json"),
  "/social/profiles/[profileId]": () =>
    import("../figma-layouts/data/social--profiles--_profileId.json"),
  "/social/notifications": () => import("../figma-layouts/data/social--notifications.json"),
  "/social/comments/[targetId]": () =>
    import("../figma-layouts/data/social--comments--_targetId.json"),
  "/social/bunker": () => import("../figma-layouts/data/social--bunker.json"),
  "/social/settings": () => import("../figma-layouts/data/social--settings.json"),
  "/social/onboarding": () => import("../figma-layouts/data/social--onboarding.json"),
  "/social/messages": () => import("../figma-layouts/data/social--messages.json"),
  "/social/messages/[profileId]": () =>
    import("../figma-layouts/data/social--messages--_profileId.json"),
};
export type SocialRoute = keyof typeof FRAMES;
export function useSocialFrames(route: string) {
  const [layouts, setLayouts] = useState<{ route: string; value: RouteLayouts } | null>(null);
  useEffect(() => {
    let active = true;
    void FRAMES[route]?.().then((module) => {
      if (active) setLayouts({ route, value: module.default as RouteLayouts });
    });
    return () => {
      active = false;
    };
  }, [route]);
  return layouts?.route === route ? layouts.value : null;
}

/** Renders a Social route's approved frame with the screen's bindings, plus its dialogs. */
export function SocialFrame({
  route,
  me,
  active,
  bind,
  overlay,
  children,
}: {
  route: string;
  me: SocialProfile | null | undefined;
  active: string;
  bind: (k: Kit) => void;
  overlay?: { nodes: Partial<Record<Device, string>>; element: ReactNode; label?: string };
  children?: ReactNode;
}) {
  const layouts = useSocialFrames(route);
  const bindings: DeviceBindings = useMemo(
    () =>
      layouts
        ? bindDevices(layouts, (tree, set, device) => {
            const k = kit(tree, set, device);
            bindChrome(k, me, active);
            bind(k);
          })
        : {},
    [layouts, me, active, bind],
  );
  if (!layouts)
    return (
      <div className="socialLoading" role="status" aria-label="Loading">
        <progress />
      </div>
    );
  return (
    <>
      <FigmaLayoutView layouts={layouts} bindings={bindings} overlay={overlay} />
      {children}
    </>
  );
}

/** Report and Flip dialogs opened from frame controls. */
export function useSocialDialogs(onFlare?: (flare: SocialFlare) => void) {
  const [report, setReport] = useState<{
    type: string;
    id: string;
    block?: () => Promise<void>;
  } | null>(null);
  const [flip, setFlip] = useState<SocialFlare | null>(null);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const react = async (flare: SocialFlare, action: string, on: boolean) => {
    setBusy(true);
    setError("");
    try {
      const { flare: updated } = await socialApi("flares/" + flare.id + "/reaction", {
        action,
        on,
      });
      onFlare?.(updated as SocialFlare);
      return true;
    } catch (e) {
      setError((e as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  };
  const actions: FlareActions = {
    busy,
    react: (flare, action, on) => void react(flare, action, on),
    flip: setFlip,
    report: (type, id) => setReport({ type, id }),
  };
  const dialogs = (
    <>
      {report && (
        <ReportDialog key={report.type + report.id} {...report} close={() => setReport(null)} />
      )}
      {flip && (
        <SocialModal title="Flip" close={() => setFlip(null)}>
          <button
            disabled={busy}
            className="socialPill primary"
            onClick={async () => {
              if (await react(flip, "flip", !flip.flipped)) setFlip(null);
            }}
          >
            {flip.flipped ? "Remove Flip" : "Flip to my feed"}
          </button>
          <a className="socialPill" href={"/social/messages?flare=" + flip.id}>
            Send in a message
          </a>
          <CopyLink path={"/social/flares/" + flip.id} />
        </SocialModal>
      )}
      {error && (
        <p className="figmaExactStatus" role="alert">
          {error.replaceAll("_", " ")}
          <button onClick={() => setError("")}>Dismiss</button>
        </p>
      )}
    </>
  );
  return {
    actions,
    dialogs,
    report: (type: string, id: string, block?: () => Promise<void>) =>
      setReport({ type, id, block }),
    setError,
  };
}
function CopyLink({ path }: { path: string }) {
  const [copied, setCopied] = useState(false),
    [failed, setFailed] = useState(false);
  return (
    <button
      className="socialPill"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(new URL(path, location.origin).href);
          setCopied(true);
        } catch {
          setFailed(true);
        }
      }}
    >
      {failed ? "Copy unavailable" : copied ? "Copied" : "Copy link"}
    </button>
  );
}
export function ReportDialog({
  type,
  id,
  block,
  close,
}: {
  type: string;
  id: string;
  block?: () => Promise<void>;
  close: () => void;
}) {
  const [reason, setReason] = useState<string>(REPORT_REASONS[0]),
    [details, setDetails] = useState(""),
    [reported, setReported] = useState(false),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  return (
    <SocialModal title={"Report " + type} close={close}>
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
            } catch (failure) {
              setError((failure as Error).message);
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
              close();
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
  );
}

/** A text field drawn over the frame's "Input / …" box. */
export function FrameInput({
  label,
  value,
  onChange,
  multiline,
  placeholder = label,
  type = "text",
  maxLength = 500,
  id,
  onEnter,
  disabled,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  multiline?: boolean;
  placeholder?: string;
  type?: string;
  maxLength?: number;
  id?: string;
  onEnter?: () => void;
  disabled?: boolean;
}) {
  return multiline ? (
    <textarea
      id={id}
      className="figmaSocialInput"
      aria-label={label}
      placeholder={placeholder}
      value={value}
      maxLength={maxLength}
      disabled={disabled}
      onChange={(e) => onChange(e.target.value)}
    />
  ) : (
    <input
      id={id}
      className="figmaSocialInput"
      aria-label={label}
      placeholder={placeholder}
      type={type}
      value={value}
      maxLength={maxLength}
      disabled={disabled}
      onChange={(e) => onChange(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === "Enter" && onEnter) {
          e.preventDefault();
          onEnter();
        }
      }}
    />
  );
}
const inputIn = (k: Kit, scope: ReturnType<Kit["first"]>) =>
  scope &&
  (k.tree.base(scope).startsWith("Input /")
    ? scope
    : k.tree
        .descendants(scope)
        .find((node) => node.text === null && k.tree.base(node).startsWith("Input /")));

/** Infinite paging: calls `more` when the reader nears the end of the page. */
function useMore(more: (() => void) | null) {
  const ref = useRef(more);
  useEffect(() => {
    ref.current = more;
  });
  useEffect(() => {
    const check = () => {
      if (ref.current && innerHeight + scrollY > document.documentElement.scrollHeight - 800)
        ref.current();
    };
    addEventListener("scroll", check, { passive: true });
    return () => removeEventListener("scroll", check);
  }, []);
}
function usePaged<T extends { id: string }>(
  endpoint: string,
  key: string,
  cursor: (items: T[], data: Record<string, unknown>) => string | null,
) {
  const { data, error, reload } = useSocialData(endpoint);
  // Later pages belong to the endpoint (and first page) they were loaded for.
  const [paged, setPaged] = useState<{
      base: unknown;
      extra: T[];
      next: string | null | undefined;
    }>({ base: null, extra: [], next: undefined }),
    [busy, setBusy] = useState(false);
  const fresh = paged.base === data,
    extra = fresh ? paged.extra : [],
    next = fresh ? paged.next : undefined;
  const first = (data?.[key] ?? []) as T[];
  const items = [
    ...first,
    ...extra.filter((item) => !first.some((existing) => existing.id === item.id)),
  ];
  const query = next === undefined ? (data ? cursor(items, data) : null) : next;
  useMore(
    query && !busy
      ? () => {
          setBusy(true);
          fetch("/api/social/" + endpoint + (endpoint.includes("?") ? "&" : "?") + query, {
            cache: "no-store",
          })
            .then(async (response) => {
              const result = (await response.json()) as Record<string, unknown>;
              if (!response.ok) throw socialResponseError(response, String(result.error));
              const page = (result[key] ?? []) as T[];
              setPaged({
                base: data,
                extra: [...extra, ...page],
                next: page.length ? cursor([...items, ...page], result) : null,
              });
            })
            .catch(() => setPaged({ base: data, extra, next: null }))
            .finally(() => setBusy(false));
        }
      : null,
  );
  return { data, error, reload, items };
}
const flareCursor = (items: SocialFlare[]) => {
  const last = items.at(-1);
  return items.length >= 24 && last
    ? "before=" + encodeURIComponent(last.created_at) + "&beforeId=" + encodeURIComponent(last.id)
    : null;
};

type Story = {
  id: string;
  profile_id: string;
  name: string;
  caption: string;
  poster: string;
  created_at?: string;
};
const storyTile = (
  k: Kit,
  template: ReturnType<Kit["first"]>,
  story: Story,
  report: (type: string, id: string) => void,
) =>
  template &&
  k.copy(template, story.id, (put) =>
    bindTile(k, template, put, {
      href: "/social/stories/" + story.id,
      image: story.poster ? { src: story.poster, alt: "", fit: "cover" } : undefined,
      title: story.name,
      recordMeta: true,
      meta: story.caption || ago(story.created_at),
      report: () => report("story", story.id),
    }),
  );
const flareTile = (
  k: Kit,
  template: ReturnType<Kit["first"]>,
  flare: SocialFlare,
  report: (type: string, id: string) => void,
) =>
  template &&
  k.copy(template, flare.id, (put) =>
    bindTile(k, template, put, {
      href: "/social/flares/" + flare.id,
      image: flareImage(flare),
      title: flare.name,
      recordMeta: true,
      meta: flare.caption || ago(flare.created_at),
      report: () => report("flare", flare.id),
    }),
  );
const tiles = (items: Array<ListItem | undefined>) => items.filter(Boolean) as ListItem[];
// An empty row keeps the frame's own tiles as its placeholders (owner rule: nothing is hidden
// when empty; empty sections show their Figma placeholders).
const rowOf = (put: Put, row: ReturnType<Kit["first"]>, items: ListItem[]) => {
  if (row && items.length) put(row, { list: items, listLayout: { direction: "row" } });
};
const rowHeader = (
  k: Kit,
  put: Put,
  header: NonNullable<ReturnType<Kit["first"]>>,
  more?: string,
) => {
  bindLabels(
    k,
    header,
    more ? { More: { href: more } } : { More: { onClick: () => undefined, disabled: true } },
    put,
  );
};

/* ---------- Feed and Bunker ---------- */
/** /social, the feed (main TNGO TV file, FOR OWNER APPROVAL copy 470:9080: the /social frame
 * with the Social header and Flare actions). Flares from the people you follow, then Stories;
 * Search filters both. The Comments box belongs to an open Flare, so here it is switched off. */
export function FeedFrame({ me }: { me: SocialProfile }) {
  const [query, setQuery] = useState("");
  const [updates, setUpdates] = useState<Record<string, SocialFlare>>({});
  const feed = usePaged<SocialFlare>("feed?mode=following", "items", flareCursor);
  const stories = useSocialData("stories?mode=following");
  const { actions, dialogs } = useSocialDialogs((flare) =>
    setUpdates((old) => ({ ...old, [flare.id]: flare })),
  );
  const match = (text: string) => !query || text.toLowerCase().includes(query.toLowerCase());
  const flares = feed.items
    .map((flare) => updates[flare.id] ?? flare)
    .filter((flare) => match(flare.caption + " " + flare.name));
  const storyItems = ((stories.data?.stories ?? []) as Story[]).filter((story) =>
    match(story.caption + " " + story.name),
  );
  const bind = (k: Kit) => {
    if (!k.content) return;
    const panel = k.tree
      .children(k.content)
      .find((node) => k.tree.base(node) === "Feed" && node.text === null);
    if (panel) {
      const input = k.tree.children(panel).find((node) => k.tree.base(node) === "Input");
      if (input)
        k.set(input, {
          element: (
            <FrameInput
              label="Search"
              type="search"
              maxLength={100}
              value={query}
              onChange={setQuery}
            />
          ),
        });
      const row = k.first(panel, "flare placeholders");
      const template = row && k.tree.children(row)[0];
      if (template)
        rowOf(
          k.set,
          row,
          flares.map((flare) =>
            k.copy(template, flare.id + ":" + flare.version, (put) =>
              bindFeedFlare(k, template, put, flare, actions),
            ),
          ),
        );
    }
    const storyRow = k.first(k.content, "story placeholders");
    const storyTemplate = storyRow && k.tree.children(storyRow)[0];
    if (storyTemplate)
      rowOf(
        k.set,
        storyRow,
        tiles(storyItems.map((story) => storyTile(k, storyTemplate, story, actions.report))),
      );
    const comments = k.tree
      .children(k.content)
      .find((node) => k.tree.base(node) === "Comments" && node.text === null);
    if (comments) {
      const box = k.tree.children(comments).find((node) => k.tree.base(node) === "Input");
      if (box)
        k.set(box, {
          element: (
            <FrameInput label="Comment" multiline value="" onChange={() => undefined} disabled />
          ),
        });
      bindLabels(k, comments, {
        "Post comment": { onClick: () => undefined, disabled: true },
        Report: { onClick: () => undefined, disabled: true },
      });
    }
    bindFooter(k.tree, k.set);
  };
  return (
    <SocialFrame route="/social" me={me} active="Feed" bind={bind}>
      {dialogs}
      <Status error={feed.error} retry={feed.reload} />
    </SocialFrame>
  );
}

/** One Flare of the feed: the frame's tile (caption as its title, the poster as its channel
 * name) and its Hit · Miss · Reply · Flip · Bunker pills. */
function bindFeedFlare(
  k: Kit,
  template: LayoutNode,
  put: Put,
  flare: SocialFlare,
  actions: FlareActions,
) {
  const tile = k.tree.children(template).find((node) => k.tree.base(node) === "Tile");
  if (tile)
    bindTile(k, tile, put, {
      href: "/social/flares/" + flare.id,
      image: flareImage(flare),
      title: flare.caption || flare.name,
      recordMeta: true,
      meta: flare.name,
      label: flare.caption || flare.name,
    });
  bindFlareActions(k, k.first(template, "Flare actions"), put, flare, actions);
}

/** /social/bunker (TNGO SOCIAL frames): saved Films, Stories and Flares. */
export function BunkerFrame({ me }: { me: SocialProfile }) {
  const [kind, setKind] = useState("All"),
    [query, setQuery] = useState("");
  const [updates, setUpdates] = useState<Record<string, SocialFlare>>({});
  const feed = usePaged<SocialFlare>("bunker", "items", flareCursor);
  const stories = useSocialData("stories?mode=bunker");
  const { actions, dialogs } = useSocialDialogs((flare) =>
    setUpdates((old) => ({ ...old, [flare.id]: flare })),
  );
  const flares = feed.items
    .map((flare) => updates[flare.id] ?? flare)
    .filter(
      (flare) =>
        !query || (flare.caption + " " + flare.name).toLowerCase().includes(query.toLowerCase()),
    );
  const storyItems = ((stories.data?.stories ?? []) as Story[]).filter(
    (story) =>
      !query || (story.caption + " " + story.name).toLowerCase().includes(query.toLowerCase()),
  );
  // Saved films have no Bunker store yet; the Films row shows its empty state.
  const filmItems: Array<{ id: string; title: string; image: string; href: string }> = [];
  const bind = (k: Kit) => {
    if (!k.content) return;
    const items: ListItem[] = [];
    const children = k.tree.children(k.content);
    for (const child of children) {
      const base = k.tree.base(child);
      if (base === "Title bar")
        items.push(
          k.copy(child, "title", (put) => {
            put(k.texts(child)[0], { heading: "h1" });
          }),
        );
      else if (base === "Tabs")
        items.push(
          k.copy(child, "tabs", (put) =>
            bindLabels(
              k,
              child,
              Object.fromEntries(
                ["All", "Films", "Stories", "Flares"].map((label) => [
                  label,
                  { onClick: () => setKind(label), pressed: kind === label },
                ]),
              ),
              put,
            ),
          ),
        );
      else if (base === "Search")
        items.push(
          k.copy(child, "search", (put) => {
            const input = inputIn(k, child);
            if (input)
              put(input, {
                element: (
                  <FrameInput
                    label="Search the Bunker"
                    type="search"
                    maxLength={100}
                    value={query}
                    onChange={setQuery}
                  />
                ),
              });
          }),
        );
      else if (base === "Row header") {
        const label = k.texts(child)[0]?.text ?? "";
        const show = kind === "All" || kind === label;
        if (!show) continue;
        items.push(
          k.copy(child, "header-" + label, (put) =>
            rowHeader(k, put, child, label === "Stories" ? "/social/stories" : undefined),
          ),
        );
      } else if (base === "Row / Story") {
        if (!["All", "Stories"].includes(kind)) continue;
        const template = k.tree.children(child)[0];
        items.push(
          k.copy(child, "stories", (put) =>
            rowOf(
              put,
              child,
              tiles(storyItems.map((story) => storyTile(k, template, story, actions.report))),
            ),
          ),
        );
      } else if (base === "Row / Film") {
        if (!["All", "Films"].includes(kind)) continue;
        const template = k.tree.children(child)[0];
        items.push(
          k.copy(child, "films", (put) =>
            rowOf(
              put,
              child,
              tiles(
                filmItems.map(
                  (film) =>
                    template &&
                    k.copy(template, film.id, (inner) =>
                      bindTile(k, template, inner, {
                        href: film.href,
                        image: { src: film.image, alt: "", fit: "cover" },
                        title: film.title,
                        meta: "Film",
                      }),
                    ),
                ),
              ),
            ),
          ),
        );
      } else if (base === "Row / Flare") {
        if (!["All", "Flares"].includes(kind)) continue;
        const template = k.tree.children(child)[0];
        items.push(
          k.copy(child, "flare-tiles", (put) =>
            rowOf(
              put,
              child,
              tiles(flares.map((flare) => flareTile(k, template, flare, actions.report))),
            ),
          ),
        );
      } else items.push(k.copy(child, base + child.id));
    }
    contentList(k, items);
  };
  return (
    <SocialFrame route="/social/bunker" me={me} active="Bunker" bind={bind}>
      {dialogs}
      <Status error={feed.error} retry={feed.reload} />
    </SocialFrame>
  );
}

function Status({ error, retry }: { error: string; retry: () => void }) {
  if (!error) return null;
  return (
    <p className="figmaExactStatus" role="alert">
      {error === "SIGN_IN_REQUIRED" ? (
        <a href="/sign-in?return_to=%2Fsocial">Sign in</a>
      ) : (
        error.replaceAll("_", " ")
      )}
      <button onClick={retry}>Retry</button>
    </p>
  );
}

/* ---------- Follow & Discover / Followers ---------- */
export function DiscoverFrame({
  me,
  initialMode = "discover",
}: {
  me: SocialProfile;
  initialMode?: string;
}) {
  const [q, setQ] = useState(""),
    [type, setType] = useState(""),
    [mode, setMode] = useState(initialMode),
    [following, setFollowing] = useState<Record<string, boolean>>({}),
    [busy, setBusy] = useState("");
  const discovery = initialMode === "discover";
  const people = useSocialData(
    "profiles?q=" + encodeURIComponent(q) + "&type=" + type + "&mode=" + mode,
  );
  const flares = useSocialData("feed?mode=discover");
  const { actions, dialogs, setError } = useSocialDialogs();
  const profiles = (people.data?.profiles ?? []) as Array<SocialProfile & { following?: number }>;
  const follow = async (profile: SocialProfile & { following?: number }) => {
    const on = !(following[profile.id] ?? !!profile.following);
    setBusy(profile.id);
    try {
      await socialApi("profiles/" + profile.id + "/follow", { on });
      setFollowing((old) => ({ ...old, [profile.id]: on }));
      people.reload();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy("");
    }
  };
  const types: Record<string, string> = {
    All: "",
    Viewers: "viewer",
    Creators: "creator",
    Brands: "brand",
    Instructors: "instructor",
  };
  const bind = (k: Kit) => {
    if (!k.content) return;
    if (discovery) {
      const title = k.first(k.content, "Title bar");
      if (title) k.set(k.texts(title)[0], { heading: "h1" });
    }
    const modes = discovery
      ? { Scout: "discover", Scouting: "following", Squad: "followers" }
      : { Discover: "discover", Following: "following", Followers: "followers" };
    const items: ListItem[] = [];
    const peopleSlots = k.tree
      .children(k.content)
      .filter((node) => k.tree.base(node) === "Full-width list row")
      .flatMap((node) => k.tree.children(node));
    const useFrameSlots =
      discovery &&
      !q.trim() &&
      !type &&
      mode === "discover" &&
      profiles.length <= peopleSlots.length;
    const bindPerson = (
      slot: (typeof peopleSlots)[number],
      profile: (typeof profiles)[number],
      put: Put,
    ) => {
      const scouting = following[profile.id] ?? !!profile.following;
      personItem(k, slot, put, profile, {
        label: discovery ? (scouting ? "Scouting" : "Scout") : "Follow",
        pressed: scouting,
        busy: busy === profile.id,
        onClick: () => void follow(profile),
        report: () => actions.report("profile", profile.id),
      });
    };
    let gap: number | undefined,
      tabs = 0;
    for (const child of k.tree.children(k.content)) {
      const base = k.tree.base(child);
      if (base === "Tabs") {
        const which = tabs++;
        items.push(
          k.copy(child, "tabs" + which, (put) =>
            bindLabels(
              k,
              child,
              which === 0
                ? Object.fromEntries(
                    Object.entries(modes).map(([label, value]) => [
                      label,
                      {
                        onClick: () => setMode(value),
                        pressed: mode === value,
                      },
                    ]),
                  )
                : Object.fromEntries(
                    Object.entries(types).map(([label, value]) => [
                      label,
                      { onClick: () => setType(value), pressed: type === value },
                    ]),
                  ),
              put,
            ),
          ),
        );
      } else if (base === "Search")
        items.push(
          k.copy(child, "search", (put) => {
            const input = inputIn(k, child);
            if (input)
              put(input, {
                covered: discovery ? Boolean(q) : undefined,
                element: (
                  <FrameInput
                    label="Search people"
                    placeholder={discovery ? "" : "Search people"}
                    type="search"
                    maxLength={100}
                    value={q}
                    onChange={setQ}
                  />
                ),
              });
          }),
        );
      else if (base === "Full-width list row") {
        if (useFrameSlots) {
          items.push(
            k.copy(child, child.id, (put) => {
              for (const slot of k.tree.children(child)) {
                const profile = profiles[peopleSlots.indexOf(slot)];
                if (profile) bindPerson(slot, profile, put);
              }
            }),
          );
          continue;
        }
        if (
          items.some((item) => item.key.startsWith("person:")) ||
          items.some((item) => item.key === "people-empty")
        )
          continue;
        const template = k.tree.children(child)[0];
        gap = rowGap(k, child);
        if (!template) continue;
        for (const profile of profiles)
          items.push(
            k.copy(template, "person:" + profile.id, (put) => bindPerson(template, profile, put)),
          );
        if (!profiles.length)
          items.push(
            // No one to suggest yet: the frame's own rows stay as placeholders.
            k.copy(child, "people-empty"),
          );
      } else if (base === "Row header")
        items.push(k.copy(child, "header", (put) => rowHeader(k, put, child, "/social")));
      else if (base === "Row / Flare") {
        const slots = k.tree.children(child);
        const template = slots[0];
        const records = (flares.data?.items ?? []) as SocialFlare[];
        if (discovery && records.length <= slots.length) {
          items.push(
            k.copy(child, "flares", (put) => {
              records.forEach((flare, index) =>
                bindTile(k, slots[index], put, {
                  href: "/social/flares/" + flare.id,
                  image: flareImage(flare),
                  title: flare.name,
                  recordMeta: true,
                  meta: flare.caption || ago(flare.created_at),
                  report: () => actions.report("flare", flare.id),
                }),
              );
            }),
          );
          continue;
        }
        items.push(
          k.copy(child, "flares", (put) =>
            rowOf(
              put,
              child,
              tiles(
                ((flares.data?.items ?? []) as SocialFlare[]).map((flare) =>
                  flareTile(k, template, flare, actions.report),
                ),
              ),
            ),
          ),
        );
      } else items.push(k.copy(child, base + child.id));
    }
    if (useFrameSlots) {
      for (const item of items) {
        for (const [id, binding] of Object.entries(item.bindings ?? {})) {
          const node = k.tree.byId.get(id);
          const parent = node?.parent ? k.tree.byId.get(node.parent) : undefined;
          const recordText =
            parent && ["Identity", "Identity slots", "Tile / Flare"].includes(k.tree.base(parent));
          k.set(
            node,
            recordText && binding.text !== undefined ? { ...binding, cmsText: true } : binding,
          );
        }
      }
    } else contentList(k, items, gap);
  };
  return (
    <SocialFrame
      route={initialMode === "followers" ? "/social/followers" : "/social/discover"}
      me={me}
      active="Discover"
      bind={bind}
    >
      {dialogs}
      {discovery && q.trim() && people.data && profiles.length === 0 && (
        <p role="status">No matching profiles.</p>
      )}
      <Status error={people.error} retry={people.reload} />
    </SocialFrame>
  );
}
/** A list item: account icon, identity (name links to the profile), a button and Report. */
function personItem(
  k: Kit,
  template: NonNullable<ReturnType<Kit["first"]>>,
  put: Put,
  profile: { id: string; name: string; type?: string; label?: string },
  button: {
    label: string;
    pressed?: boolean;
    busy?: boolean;
    onClick?: () => void;
    href?: string;
    report?: () => void;
  },
) {
  bindIdentity(k, template, put, {
    id: profile.id,
    name: profile.name,
    type: profile.type,
    label: profile.label,
  });
  const action = k.controls(template).find((node) => k.tree.base(node) === "Button");
  if (action) {
    put(action, {
      label:
        button.pressed && button.label === "Follow" ? "Following " + profile.name : button.label,
      pressed: button.pressed,
      disabled: button.busy,
      ...(button.href ? { href: button.href } : { onClick: button.onClick }),
    });
    put(k.texts(action)[0], { text: button.label });
  }
  const report = k.controls(template).find((node) => node.name.startsWith("Report /"));
  if (report)
    put(
      report,
      button.report
        ? { onClick: button.report, label: "Report " + profile.name }
        : { onClick: () => undefined, disabled: true },
    );
}

/* ---------- Profile ---------- */
export function ProfileFrame({ me, id }: { me: SocialProfile; id: string }) {
  const { data, error, reload } = useSocialData("profiles/" + id),
    profile = data?.profile as
      (SocialProfile & { following?: number; mutual?: number }) | undefined;
  const [tab, setTab] = useState("Flares"),
    [following, setFollowing] = useState<boolean | null>(null),
    [busy, setBusy] = useState(false);
  const flares = (data?.flares ?? []) as SocialFlare[];
  const media = useSocialData(
    tab === "Films" || tab === "Stories"
      ? "profiles/" + id + "/media?kind=" + tab.toLowerCase()
      : "profiles/" + id + "/media?kind=stories",
  );
  const connections = useSocialData(
    tab === "Followers" || tab === "Following"
      ? "profiles/" + id + "/connections?mode=" + tab.toLowerCase()
      : "profiles/" + id + "/connections?mode=followers",
  );
  const { actions, dialogs, report, setError } = useSocialDialogs();
  const own = profile?.id === me.id,
    isFollowing = following ?? !!profile?.following;
  const bind = (k: Kit) => {
    if (!k.content || !profile) return;
    const items: ListItem[] = [];
    let tabsSeen = 0;
    for (const child of k.tree.children(k.content)) {
      const base = k.tree.base(child);
      if (base === "Tabs" && tabsSeen++ === 0)
        items.push(
          k.copy(child, "kind", (put) => {
            // The type ("Creator", "Instructor") is longer than the frame's "Viewer" sample.
            put(child, { flow: true });
            const first = k.controls(child)[0];
            if (first) {
              put(first, { label: profile.type, pressed: true, onClick: () => undefined });
              put(k.texts(first)[0], {
                text: profile.type[0].toUpperCase() + profile.type.slice(1),
              });
            }
          }),
        );
      else if (base === "Tabs")
        items.push(
          k.copy(child, "tabs", (put) =>
            bindLabels(
              k,
              child,
              Object.fromEntries(
                ["Flares", "Films", "Stories", "Followers", "Following"].map((label) => [
                  label,
                  { onClick: () => setTab(label), pressed: tab === label },
                ]),
              ),
              put,
            ),
          ),
        );
      else if (base === "Identity")
        items.push(
          k.copy(child, "identity", (put) =>
            bindIdentity(k, child, put, {
              name: profile.name + (profile.verified === 1 ? " ✓" : ""),
              type: profile.type,
            }),
          ),
        );
      else if (base === "Actions")
        items.push(
          k.copy(child, "actions", (put) => {
            // "Following" and "Messages" are longer than the frame's "Follow" and "Message".
            put(child, { flow: true });
            const buttons = k.controls(child).filter((node) => k.tree.base(node) === "Button");
            const reportNode = k.controls(child).find((node) => node.name.startsWith("Report /"));
            if (own) {
              if (buttons[0]) {
                put(buttons[0], { href: "/social/messages", label: "Messages" });
                put(k.texts(buttons[0])[0], { text: "Messages" });
              }
              if (buttons[1]) {
                put(buttons[1], { href: "/social/settings", label: "Settings" });
                put(k.texts(buttons[1])[0], { text: "Settings" });
              }
              if (reportNode) {
                put(reportNode, {
                  href: profile.onboarded ? "/social/settings" : "/social/onboarding",
                  label: profile.onboarded ? "Edit profile" : "Pick interests",
                });
                put(k.texts(reportNode)[0], { text: profile.onboarded ? "Edit" : "Interests" });
              }
              return;
            }
            if (buttons[0]) {
              put(buttons[0], {
                label: isFollowing ? "Following" : "Follow",
                pressed: isFollowing,
                disabled: busy,
                onClick: async () => {
                  setBusy(true);
                  try {
                    await socialApi("profiles/" + profile.id + "/follow", { on: !isFollowing });
                    setFollowing(!isFollowing);
                  } catch (e) {
                    setError((e as Error).message);
                  } finally {
                    setBusy(false);
                  }
                },
              });
              put(k.texts(buttons[0])[0], { text: isFollowing ? "Following" : "Follow" });
            }
            if (buttons[1]) {
              put(
                buttons[1],
                profile.mutual
                  ? { href: "/social/messages/" + profile.id, label: "Message" }
                  : {
                      onClick: () => undefined,
                      disabled: true,
                      label: "Message (mutual follows only)",
                    },
              );
              put(k.texts(buttons[1])[0], { text: "Message" });
            }
            if (reportNode)
              put(reportNode, {
                onClick: () =>
                  report("profile", profile.id, async () => {
                    await socialApi("profiles/" + profile.id + "/block", { on: true });
                    location.assign("/social");
                  }),
                label: "Report or block",
              });
          }),
        );
      else if (base === "Bio")
        items.push(
          k.copy(child, "bio", (put) =>
            put(k.texts(child)[0], { text: profile.bio, cmsText: true }),
          ),
        );
      else if (base === "Row header")
        items.push(
          k.copy(child, "header", (put) => {
            const title = k.texts(child)[0];
            put(title, { text: tab });
            bindLabels(k, child, { More: { onClick: () => undefined, disabled: true } }, put);
          }),
        );
      else if (base.startsWith("Row /")) {
        const template = k.tree.children(child)[0];
        const records: ListItem[] =
          tab === "Flares"
            ? tiles(flares.map((flare) => flareTile(k, template, flare, actions.report)))
            : tab === "Films" || tab === "Stories"
              ? tiles(
                  [
                    ...((media.data?.items ?? []) as Array<{
                      id: string;
                      title: string;
                      image: string;
                      href: string;
                    }>),
                    ...(
                      (media.data?.stories ?? []) as Array<{
                        id: string;
                        caption: string;
                        poster: string;
                      }>
                    ).map((story) => ({
                      id: story.id,
                      title: story.caption,
                      image: story.poster,
                      href: "/social/stories/" + story.id,
                    })),
                  ].map(
                    (item) =>
                      template &&
                      k.copy(template, item.id, (inner) =>
                        bindTile(k, template, inner, {
                          href: item.href,
                          image: item.image
                            ? { src: item.image, alt: "", fit: "cover" }
                            : undefined,
                          title: item.title || profile.name,
                          meta: tab.slice(0, -1),
                        }),
                      ),
                  ),
                )
              : tiles(
                  ((connections.data?.profiles ?? []) as SocialProfile[]).map(
                    (person) =>
                      template &&
                      k.copy(template, person.id, (inner) =>
                        bindTile(k, template, inner, {
                          href: "/social/profiles/" + person.id,
                          title: person.name,
                          recordMeta: true,
                          meta: person.type,
                        }),
                      ),
                  ),
                );
        items.push(k.copy(child, "row", (put) => rowOf(put, child, records)));
      } else items.push(k.copy(child, base + child.id));
    }
    contentList(k, items);
  };
  return (
    <SocialFrame route="/social/profiles/[profileId]" me={me} active="Profile" bind={bind}>
      {dialogs}
      <Status error={error} retry={reload} />
    </SocialFrame>
  );
}

/* ---------- Notifications ---------- */
type Notification = {
  id: string;
  kind: string;
  target_id: string;
  target_type: string;
  actor_id: string;
  name: string;
  read_at: string | null;
  created_at: string;
};
const NOTICE: Record<string, string> = {
  follow: "followed you",
  hit: "gave your Flare a Hit",
  miss: "gave your Flare a Miss",
  flip: "flipped your Flare",
  reply: "replied to your comment",
  comment: "commented on your Flare",
};
export function NotificationsFrame({ me }: { me: SocialProfile }) {
  const [kind, setKind] = useState(""),
    [version, setVersion] = useState(0);
  const list = usePaged<Notification>(
    "notifications?kind=" + kind + "&v=" + version,
    "notifications",
    (_items, data) => {
      const next = data.next as { before: string; beforeId: string } | null;
      return next
        ? "before=" +
            encodeURIComponent(next.before) +
            "&beforeId=" +
            encodeURIComponent(next.beforeId)
        : null;
    },
  );
  const { dialogs, setError } = useSocialDialogs();
  const open = async (n: Notification, href: string) => {
    try {
      await socialApi("notifications", { id: n.id });
      location.assign(href);
    } catch (e) {
      setError((e as Error).message);
    }
  };
  const kinds: Record<string, string> = {
    All: "",
    Follows: "follow",
    Comments: "comment",
    Hits: "hit",
    Misses: "miss",
    Flips: "flip",
  };
  const bind = (k: Kit) => {
    if (!k.content) return;
    const items: ListItem[] = [];
    for (const child of k.tree.children(k.content)) {
      const base = k.tree.base(child);
      if (base === "Title bar")
        items.push(
          k.copy(child, "title", (put) =>
            bindLabels(
              k,
              child,
              {
                "Mark all read": {
                  onClick: async () => {
                    try {
                      await socialApi("notifications", {});
                      setVersion((v) => v + 1);
                    } catch (e) {
                      setError((e as Error).message);
                    }
                  },
                },
              },
              put,
            ),
          ),
        );
      else if (base === "Tabs")
        items.push(
          k.copy(child, "tabs", (put) =>
            bindLabels(
              k,
              child,
              Object.fromEntries(
                Object.entries(kinds).map(([label, value]) => [
                  label,
                  { onClick: () => setKind(value), pressed: kind === value },
                ]),
              ),
              put,
            ),
          ),
        );
      else if (base === "Notification") {
        if (items.some((item) => item.key.startsWith("n:"))) continue;
        for (const n of list.items) {
          const href =
            n.kind === "follow"
              ? "/social/profiles/" + n.actor_id
              : ["comment", "reply"].includes(n.kind)
                ? "/social/comments/" + n.target_id + (n.target_type === "story" ? "/story" : "")
                : n.target_type === "story"
                  ? "/social/stories/" + n.target_id
                  : "/social/flares/" + n.target_id;
          items.push(
            k.copy(child, "n:" + n.id, (put) => {
              bindIdentity(k, child, put, {
                id: n.actor_id,
                name: n.name,
                label: n.read_at ? ago(n.created_at) : "New · " + ago(n.created_at),
              });
              const body = k.first(child, "Notification");
              put(body && k.texts(body).at(-1), {
                text: `${n.name} ${NOTICE[n.kind] ?? "sent you a notification"}.`,
              });
              const view = k.controls(child).find((node) => k.tree.base(node) === "Button");
              if (view) put(view, { onClick: () => void open(n, href), label: "View" });
            }),
          );
        }
      } else items.push(k.copy(child, base + child.id));
    }
    contentList(k, items);
  };
  return (
    <SocialFrame route="/social/notifications" me={me} active="Notifications" bind={bind}>
      {dialogs}
      <Status error={list.error} retry={list.reload} />
    </SocialFrame>
  );
}

/* ---------- Flare detail and Comments ---------- */
type Comment = {
  id: string;
  profile_id: string;
  parent_id: string | null;
  name: string;
  body: string;
  status: string;
  created_at: string;
  hit: number;
  miss: number;
  mine: string | null;
};
function useComments(targetId: string, type: string) {
  const { data, error, reload } = useSocialData("comments/" + targetId + "?type=" + type);
  const [body, setBody] = useState(""),
    [reply, setReply] = useState<string | null>(null),
    [busy, setBusy] = useState(false),
    [failure, setFailure] = useState("");
  const comments = (data?.comments ?? []) as Comment[],
    ids = new Set(comments.map((c) => c.id));
  const ordered: Array<{ comment: Comment; depth: number }> = [];
  const walk = (parent: string | null, depth: number) => {
    for (const c of comments.filter((item) =>
      parent ? item.parent_id === parent : !item.parent_id || !ids.has(item.parent_id),
    )) {
      ordered.push({ comment: c, depth });
      if (depth < 8) walk(c.id, depth + 1);
    }
  };
  walk(null, 0);
  const act = async (path: string, input: unknown) => {
    setBusy(true);
    setFailure("");
    try {
      await socialApi(path, input);
      reload();
      return true;
    } catch (e) {
      setFailure((e as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  };
  const submit = async () => {
    if (!body.trim()) return;
    if (await act("comments", { targetType: type, targetId, parentId: reply, body })) {
      setBody("");
      setReply(null);
    }
  };
  return { ordered, error, reload, body, setBody, reply, setReply, busy, failure, act, submit };
}
function bindComments(
  k: Kit,
  scope: NonNullable<ReturnType<Kit["first"]>>,
  me: SocialProfile,
  c: ReturnType<typeof useComments>,
  report: (type: string, id: string) => void,
): ListItem[] {
  const children = k.tree.children(scope);
  const own = children.find((node) => k.tree.base(node) === "Comment / Own");
  const plain = children.find(
    (node) =>
      k.tree.base(node) === "Comment" &&
      !k.tree.children(node).some((inner) => k.tree.base(inner).startsWith("Input /")),
  );
  const threaded = children.find((node) => k.tree.base(node) === "Threaded reply");
  const items: ListItem[] = [];
  for (const child of children) {
    const base = k.tree.base(child);
    const isInput = k.tree.children(child).some((node) => k.tree.base(node).startsWith("Input /"));
    if (isInput) {
      items.push(
        k.copy(child, "input", (put) => {
          const input = inputIn(k, child);
          const label = k.texts(child)[0];
          if (label) put(label, { text: c.reply ? "Reply" : "Comment" });
          if (input)
            put(input, {
              element: (
                <FrameInput
                  id="social-comment-input"
                  label={c.reply ? "Reply" : "Comment"}
                  maxLength={2000}
                  value={c.body}
                  onChange={c.setBody}
                  onEnter={() => void c.submit()}
                />
              ),
            });
        }),
      );
    } else if (["Comment / Own", "Comment", "Threaded reply"].includes(base)) {
      if (items.some((item) => item.key.startsWith("c:"))) continue;
      for (const { comment, depth } of c.ordered) {
        const template =
          comment.profile_id === me.id
            ? (own ?? plain)
            : depth
              ? (threaded ?? plain)
              : (plain ?? own);
        if (!template) continue;
        items.push(
          k.copy(template, "c:" + comment.id, (put) => {
            bindIdentity(k, template, put, {
              id: comment.profile_id,
              name: comment.name,
              label: depth ? "Reply" : "Comment",
              time: ago(comment.created_at),
            });
            const text = k.first(template, "Comment");
            put(text && k.texts(text).find((node) => k.tree.base(node) === "Comment"), {
              cmsText: comment.status === "active",
              text: comment.status === "active" ? comment.body : "Deleted",
            });
            const actions = k.named(template, "Actions")[0];
            const active = comment.status === "active";
            bindLabels(
              k,
              actions,
              {
                Hit: {
                  onClick: () =>
                    void c.act("comments/" + comment.id + "/reaction", {
                      action: "hit",
                      on: comment.mine !== "hit",
                    }),
                  pressed: comment.mine === "hit",
                  disabled: !active || c.busy,
                  label: `Hit ${comment.hit || ""}`.trim(),
                },
                Miss: {
                  onClick: () =>
                    void c.act("comments/" + comment.id + "/reaction", {
                      action: "miss",
                      on: comment.mine !== "miss",
                    }),
                  pressed: comment.mine === "miss",
                  disabled: !active || c.busy,
                  label: `Miss ${comment.miss || ""}`.trim(),
                },
                Reply: {
                  onClick: () => {
                    c.setReply(comment.id);
                    document.getElementById("social-comment-input")?.focus();
                  },
                  disabled: !active,
                  label: "Reply",
                },
                Report: {
                  onClick: () => report("comment", comment.id),
                  disabled: !active,
                  label: "Report comment",
                },
                Delete: {
                  onClick: () => void c.act("comments/" + comment.id + "/delete", {}),
                  disabled: !active || c.busy,
                  label: "Delete comment",
                },
              },
              put,
            );
          }),
        );
      }
      if (!c.ordered.length)
        items.push(
          k.copy(child, "c-empty", (put) => {
            for (const node of k.tree.children(child)) put(node, { covered: true });
          }),
        );
    } else if (base === "Button")
      items.push(
        k.copy(child, "submit", (put) => {
          put(child, {
            onClick: () => void c.submit(),
            disabled: c.busy || !c.body.trim(),
            label: c.reply ? "Reply" : "Comment",
          });
        }),
      );
    else items.push(k.copy(child, base + child.id));
  }
  return items;
}
export function FlareFrame({
  me,
  id,
  comments: commentsPage = false,
  type = "flare",
}: {
  me: SocialProfile;
  id: string;
  comments?: boolean;
  type?: string;
}) {
  const { data, error, reload } = useSocialData(
    type === "flare" ? "flares/" + id : "stories/" + id,
  );
  const [updated, setUpdated] = useState<SocialFlare | null>(null);
  const flare = updated ?? (data?.flare as SocialFlare | undefined);
  const c = useComments(id, type);
  const { actions, dialogs } = useSocialDialogs(setUpdated);
  const bind = (k: Kit) => {
    if (!k.content) return;
    const items: ListItem[] = [];
    for (const child of k.tree.children(k.content)) {
      const base = k.tree.base(child);
      if (base === "Tabs" && !commentsPage)
        items.push(
          k.copy(child, "tabs", (put) =>
            bindLabels(
              k,
              child,
              {
                View: { onClick: () => undefined, pressed: true },
                Create: { href: "/social/create" },
              },
              put,
            ),
          ),
        );
      else if (base === "Flare and comments" || base === "Flare and conversation") {
        items.push(
          k.copy(child, "stage", (put) => {
            const primary = k.tree.children(child).find((node) => k.tree.base(node) === "Primary");
            const details = k.tree.children(child).find((node) => k.tree.base(node) === "Details");
            if (primary && flare) bindFlareCard(k, primary, put, flare, actions, true);
            if (details)
              put(details, {
                list: bindComments(k, details, me, c, actions.report),
                listLayout: { grow: false },
              });
          }),
        );
      } else items.push(k.copy(child, base + child.id));
    }
    contentList(k, items);
  };
  return (
    <SocialFrame
      route={commentsPage ? "/social/comments/[targetId]" : "/social/flares/[flareId]"}
      me={me}
      active="Feed"
      bind={bind}
    >
      {dialogs}
      <Status
        error={error || c.error}
        retry={() => {
          reload();
          c.reload();
        }}
      />
      {c.failure && (
        <p className="figmaExactStatus" role="alert">
          {c.failure.replaceAll("_", " ")}
        </p>
      )}
    </SocialFrame>
  );
}

/* ---------- Messages ---------- */
type Peer = { id: string; name: string; type: string };
type Conversation = {
  id: string;
  profile_id: string;
  name: string;
  type: string;
  preview: string;
  unread: number;
  message_id?: string;
};
type Message = {
  id: string;
  sequence: number;
  senderId: string;
  body: string;
  createdAt: string;
  flare: SocialFlare | null;
  sharedFlare: boolean;
};
export function MessagesFrame({ me, peerId }: { me: SocialProfile; peerId?: string }) {
  const initialFlare =
    typeof location === "undefined" ? null : new URLSearchParams(location.search).get("flare");
  const [before, setBefore] = useState<number>();
  const inbox = useSocialData("messages"),
    history = useSocialData(
      peerId ? "messages/" + peerId + (before ? "?before=" + before : "") : "messages",
    );
  const [search, setSearch] = useState(""),
    [tab, setTab] = useState("All"),
    [newMessage, setNewMessage] = useState(false);
  const [body, setBody] = useState(""),
    [busy, setBusy] = useState(false),
    [flareId, setFlareId] = useState<string | null>(initialFlare),
    [attach, setAttach] = useState(false);
  const pending = useRef<{ id: string; body: string; flareId: string | null } | null>(null),
    readThrough = useRef(0);
  const { dialogs, report, setError } = useSocialDialogs();
  const profile = history.data?.profile as (Peer & { muted?: number }) | undefined;
  const messages = (history.data?.items ?? []) as Message[];
  const contacts = (inbox.data?.contacts ?? []) as Peer[],
    conversations = (inbox.data?.conversations ?? []) as Conversation[];
  const mine = useSocialData("flares"),
    shareable = ((mine.data?.items ?? []) as SocialFlare[]).filter((f) => f.status === "published");
  const latest = messages.at(-1)?.sequence ?? 0;
  useEffect(() => {
    if (!peerId || latest <= readThrough.current) return;
    const abort = new AbortController();
    void socialApi("messages/" + peerId + "/read", { throughSequence: latest }, abort.signal)
      .then(() => {
        if (!abort.signal.aborted) readThrough.current = latest;
      })
      .catch(() => {});
    return () => abort.abort();
  }, [peerId, latest]);
  const mutate = async (path: string, value: unknown) => {
    if (busy) return false;
    setBusy(true);
    try {
      await socialApi(path, value);
      return true;
    } catch (e) {
      setError((e as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  };
  const send = async () => {
    if (!peerId || (!body.trim() && !flareId)) return;
    const previous = pending.current;
    if (!previous || previous.body !== body.trim() || previous.flareId !== flareId)
      pending.current = { id: crypto.randomUUID(), body: body.trim(), flareId };
    if (await mutate("messages/" + peerId, pending.current)) {
      pending.current = null;
      setBody("");
      setFlareId(null);
      setBefore(undefined);
      history.reload();
      inbox.reload();
    }
  };
  const open = (id: string) =>
    "/social/messages/" + id + (flareId ? "?flare=" + encodeURIComponent(flareId) : "");
  const rows: Conversation[] =
    tab === "Requests"
      ? []
      : newMessage
        ? contacts.map((p) => ({ ...p, profile_id: p.id, preview: p.type, unread: 0 }))
        : conversations;
  const filtered = rows.filter(
    (p) =>
      p.name.toLowerCase().includes(search.toLowerCase()) && (tab !== "Unread" || p.unread > 0),
  );
  const inboxItem = (k: Kit, template: NonNullable<ReturnType<Kit["first"]>>, p: Conversation) =>
    k.copy(template, "p:" + p.profile_id, (put) =>
      personItem(
        k,
        template,
        put,
        {
          id: p.profile_id,
          name: p.name,
          label: (p.preview || p.type) + (p.unread > 0 ? ` · ${p.unread} new` : ""),
        },
        {
          label: "Open",
          pressed: p.profile_id === peerId,
          href: open(p.profile_id),
          report: p.message_id
            ? () => report("message", p.message_id!)
            : () => report("profile", p.profile_id),
        },
      ),
    );
  const bind = (k: Kit) => {
    if (!k.content) return;
    const items: ListItem[] = [];
    let gap: number | undefined,
      phoneDone = false;
    const searchBinding = (put: Put, scope: NonNullable<ReturnType<Kit["first"]>>) => {
      const input = inputIn(k, scope);
      if (input)
        put(input, {
          element: (
            <FrameInput
              label="Search messages"
              type="search"
              maxLength={100}
              value={search}
              onChange={setSearch}
            />
          ),
        });
    };
    for (const child of k.tree.children(k.content)) {
      const base = k.tree.base(child);
      if (base === "Title bar")
        items.push(
          k.copy(child, "title", (put) =>
            bindLabels(
              k,
              child,
              {
                "New message": {
                  onClick: () => {
                    setNewMessage(!newMessage);
                    setTab("All");
                  },
                  pressed: newMessage,
                  label: newMessage ? "Back to conversations" : "New message",
                },
                Back: { href: "/social/messages" },
              },
              put,
            ),
          ),
        );
      else if (base === "Tabs")
        items.push(
          k.copy(child, "tabs", (put) =>
            bindLabels(
              k,
              child,
              Object.fromEntries(
                ["All", "Unread", "Requests"].map((label) => [
                  label,
                  {
                    onClick: () => {
                      setTab(label);
                      setNewMessage(label === "Requests");
                    },
                    pressed: tab === label,
                  },
                ]),
              ),
              put,
            ),
          ),
        );
      else if (base === "Search")
        items.push(k.copy(child, "search", (put) => searchBinding(put, child)));
      else if (base === "Full-width list row") {
        if (items.some((item) => item.key.startsWith("p:") || item.key === "empty")) continue;
        const template = k.tree.children(child)[0];
        gap = rowGap(k, child);
        if (template) for (const p of filtered) items.push(inboxItem(k, template, p));
        if (!filtered.length)
          items.push(
            k.copy(child, "empty", (put) => {
              for (const node of k.tree.children(child)) put(node, { covered: true });
            }),
          );
      } else if (base === "Inbox and conversation") {
        // Desktop / TV: the inbox list and the open conversation side by side.
        items.push(
          k.copy(child, "split", (put) => {
            const primary = k.tree.children(child).find((node) => k.tree.base(node) === "Primary"),
              details = k.tree.children(child).find((node) => k.tree.base(node) === "Details");
            if (primary) {
              const template = k.tree
                .children(primary)
                .find((node) => k.tree.base(node) === "List item");
              const list: ListItem[] = [];
              for (const node of k.tree.children(primary)) {
                if (k.tree.base(node) === "Search")
                  list.push(k.copy(node, "search", (inner) => searchBinding(inner, node)));
                else if (k.tree.base(node) === "List item") {
                  if (template && !list.some((item) => item.key.startsWith("p:")))
                    for (const p of filtered) list.push(inboxItem(k, template, p));
                } else list.push(k.copy(node, k.tree.base(node) + node.id));
              }
              put(primary, { list });
            }
            if (details)
              put(details, { list: conversationItems(k, details), listLayout: { grow: false } });
          }),
        );
      } else if (
        ["Identity", "Actions", "Received message", "Sent message", "Message", "Button"].includes(
          base,
        )
      ) {
        // Phone: the conversation fills the content area.
        if (!phoneDone) {
          phoneDone = true;
          items.push(...conversationItems(k, k.content, true));
        }
      } else items.push(k.copy(child, base + child.id));
    }
    contentList(k, items, gap);
  };
  // The conversation's identity, actions, message bubbles and composer, from the frame's own layers.
  const conversationItems = (
    k: Kit,
    scope: NonNullable<ReturnType<Kit["first"]>>,
    phone = false,
  ): ListItem[] => {
    const children = k.tree
      .children(scope)
      .filter(
        (node) =>
          !phone ||
          ["Identity", "Actions", "Received message", "Sent message", "Message", "Button"].includes(
            k.tree.base(node),
          ),
      );
    const received = children.find((node) => k.tree.base(node) === "Received message"),
      sent = children.find((node) => k.tree.base(node) === "Sent message");
    const items: ListItem[] = [];
    let actionsSeen = 0;
    for (const child of children) {
      const base = k.tree.base(child);
      if (base === "Identity")
        items.push(
          k.copy(child, "peer", (put) =>
            profile
              ? bindIdentity(k, child, put, {
                  id: profile.id,
                  name: profile.name,
                  type: profile.type,
                })
              : bindIdentity(k, child, put, {
                  name: peerId ? "Loading" : "Choose a conversation",
                  label: "",
                }),
          ),
        );
      else if (base === "Actions" && actionsSeen++ === 0 && k.control(child, "Profile").length)
        items.push(
          k.copy(child, "peer-actions", (put) =>
            bindLabels(
              k,
              child,
              {
                Profile: profile
                  ? { href: "/social/profiles/" + profile.id }
                  : { onClick: () => undefined, disabled: true },
                Mute: {
                  onClick: async () => {
                    if (
                      profile &&
                      (await mutate("messages/" + profile.id + "/mute", { on: !profile.muted }))
                    )
                      history.reload();
                  },
                  pressed: !!profile?.muted,
                  disabled: !profile || busy,
                  label: profile?.muted ? "Unmute" : "Mute",
                },
                Block: {
                  onClick: async () => {
                    if (
                      profile &&
                      (await mutate("profiles/" + profile.id + "/block", { on: true }))
                    )
                      location.assign("/social/messages");
                  },
                  disabled: !profile || busy,
                },
              },
              put,
            ),
          ),
        );
      else if (base === "Received message" || base === "Sent message") {
        if (items.some((item) => item.key.startsWith("m:") || item.key === "m-empty")) continue;
        if (history.data?.next != null || before)
          items.push(
            ...(received
              ? [
                  k.copy(received, "earlier", (put) => {
                    put(k.texts(received)[0], {
                      text: history.data?.next != null ? "Earlier messages" : "Latest messages",
                    });
                    put(received, {
                      onClick: () =>
                        setBefore(
                          history.data?.next != null ? Number(history.data?.next) : undefined,
                        ),
                      label: "Earlier messages",
                    });
                    const r = k.controls(received).find((node) => node.name.startsWith("Report /"));
                    if (r) put(r, { covered: true });
                  }),
                ]
              : []),
          );
        for (const message of messages) {
          const template = message.senderId === me.id ? sent : received;
          if (!template) continue;
          items.push(
            k.copy(template, "m:" + message.id, (put) => {
              put(
                k.texts(template).find((node) => k.tree.base(node).startsWith("Message")),
                {
                  cmsText: Boolean(message.body || message.flare?.name),
                  text:
                    (message.body || "") +
                    (message.sharedFlare
                      ? message.flare
                        ? `${message.body ? "\n" : ""}Shared Flare · ${message.flare.name}`
                        : "\nShared Flare unavailable"
                      : ""),
                },
              );
              if (message.sharedFlare && message.flare)
                put(k.first(template, "Message"), { href: "/social/flares/" + message.flare.id });
              const r = k.controls(template).find((node) => node.name.startsWith("Report /"));
              if (r)
                put(
                  r,
                  message.senderId === me.id
                    ? // The frame's Report pill stays under your own messages, switched off.
                      { onClick: () => undefined, disabled: true, label: "Report message" }
                    : { onClick: () => report("message", message.id), label: "Report message" },
                );
            }),
          );
        }
        if (!messages.length)
          items.push(
            k.copy(child, "m-empty", (put) => {
              put(k.texts(child)[0], {
                text: peerId ? "No messages yet" : "Open a conversation to read it here.",
              });
              const r = k.controls(child).find((node) => node.name.startsWith("Report /"));
              if (r) put(r, { covered: true });
            }),
          );
      } else if (
        base === "Message" &&
        k.tree.children(child).some((node) => k.tree.base(node).startsWith("Input /"))
      )
        items.push(
          k.copy(child, "compose", (put) => {
            const input = inputIn(k, child);
            if (input)
              put(input, {
                element: (
                  <FrameInput
                    label={flareId ? "Message with shared Flare" : "Message"}
                    maxLength={2000}
                    value={body}
                    onChange={setBody}
                    onEnter={() => void send()}
                    disabled={!peerId}
                  />
                ),
              });
          }),
        );
      else if (base === "Actions")
        items.push(
          k.copy(child, "attach", (put) =>
            bindLabels(
              k,
              child,
              {
                Attach: {
                  onClick: () => setAttach(!attach),
                  pressed: attach || !!flareId,
                  disabled: !peerId,
                  label: flareId ? "Flare attached" : "Attach a Flare",
                },
              },
              put,
            ),
          ),
        );
      else if (base === "Button")
        items.push(
          k.copy(child, "send", (put) =>
            put(child, {
              onClick: () => void send(),
              disabled: !peerId || busy || (!body.trim() && !flareId),
              label: "Send",
            }),
          ),
        );
      else items.push(k.copy(child, base + child.id));
    }
    return items;
  };
  return (
    <SocialFrame
      route={peerId ? "/social/messages/[profileId]" : "/social/messages"}
      me={me}
      active="Profile"
      bind={bind}
    >
      {dialogs}
      <Status
        error={inbox.error || history.error}
        retry={() => {
          inbox.reload();
          history.reload();
        }}
      />
      {attach && (
        <SocialModal title="Attach a Flare" close={() => setAttach(false)}>
          {shareable.length ? (
            shareable.map((f) => (
              <button
                key={f.id}
                className="socialPill"
                aria-pressed={flareId === f.id}
                onClick={() => {
                  setFlareId(flareId === f.id ? null : f.id);
                  setAttach(false);
                }}
              >
                {f.caption || f.id}
              </button>
            ))
          ) : (
            <p>No published Flares yet.</p>
          )}
        </SocialModal>
      )}
    </SocialFrame>
  );
}

/* ---------- Pick interests ---------- */
export function OnboardingFrame({ me }: { me: SocialProfile }) {
  const { data, error, reload } = useSocialData("onboarding"),
    [step, setStep] = useState(0),
    [selected, setSelected] = useState<string[] | null>(null),
    [busy, setBusy] = useState(false);
  const { dialogs, setError } = useSocialDialogs();
  const interests = (data?.interests ?? []) as Array<{ id: string; label: string }>,
    choices = selected ?? (data?.selected as string[] | undefined) ?? [];
  const suggested = (data?.profiles ?? []) as Array<SocialProfile & { following?: number }>;
  const next = async () => {
    setBusy(true);
    try {
      await socialApi("onboarding", { interests: choices, done: step === 1 });
      if (step === 1) location.assign("/social");
      else {
        setStep(1);
        reload();
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const bind = (k: Kit) => {
    if (!k.content) return;
    const title = k.texts(k.content).find((node) => node.text === "Pick interests");
    if (title)
      k.set(title, { text: step === 0 ? "Pick interests" : "Suggested accounts", heading: "h1" });
    const box = k.first(k.content, "Interests");
    if (!box) return;
    const option = k.tree
      .children(box)
      .find((node) => k.tree.base(node).startsWith("Interest option"));
    const button = k.controls(box).find((node) => node.name.startsWith("Button /"));
    const items: ListItem[] = [];
    if (option) {
      const records =
        step === 0
          ? interests.map((i) => ({
              id: i.id,
              label: i.label,
              on: choices.includes(i.id),
              limit: !choices.includes(i.id) && choices.length >= 5,
            }))
          : suggested.map((p) => ({
              id: p.id,
              label: `${p.name} · ${p.type}`,
              on: !!p.following,
              limit: false,
            }));
      for (const record of records)
        items.push(
          k.copy(option, record.id, (put) => {
            put(option, {
              onClick: async () => {
                if (step === 0)
                  setSelected(
                    record.on ? choices.filter((v) => v !== record.id) : [...choices, record.id],
                  );
                else {
                  try {
                    await socialApi("profiles/" + record.id + "/follow", { on: !record.on });
                    reload();
                  } catch (e) {
                    setError((e as Error).message);
                  }
                }
              },
              pressed: record.on,
              disabled: record.limit,
              label: record.label,
            });
            const check = k.controls(option).find((node) => node.name.startsWith("Checkbox"));
            if (check) put(check, { switch: record.on });
            put(k.texts(option)[0], { text: record.label });
          }),
        );
    }
    if (button)
      items.push(
        k.copy(button, "next", (put) => {
          put(button, {
            onClick: () => void next(),
            disabled: busy || !data,
            label: step === 0 ? "Next" : "Done",
          });
          put(k.texts(button)[0], { text: step === 0 ? "Next" : "Done" });
        }),
      );
    k.set(box, { list: items, listLayout: { fit: true } });
  };
  return (
    <SocialFrame route="/social/onboarding" me={me} active="Profile" bind={bind}>
      {dialogs}
      <Status error={error} retry={reload} />
    </SocialFrame>
  );
}

export function frameNodes(layouts: RouteLayouts | null, find: (k: Kit) => string | undefined) {
  if (!layouts) return {};
  const result: Partial<Record<Device, string>> = {};
  bindDevices(layouts, (tree, set, device) => {
    result[device] = find(kit(tree, set, device));
  });
  return result;
}
export { DEVICES, type NodeBinding };

/* ---------- Story viewer ---------- */
type ViewerStory = Story & {
  duration: number;
  url?: string;
  edit?: unknown;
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
function StoryPlayer({
  story,
  playing,
  onPlay,
  onProgress,
  onEnded,
}: {
  story: ViewerStory;
  playing: ViewerStory | null;
  onPlay: () => void;
  onProgress: (n: number) => void;
  onEnded: () => void;
}) {
  const ref = useRef<HTMLVideoElement>(null),
    [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true,
      destroy = () => {};
    const video = ref.current;
    if (!video || !playing?.url) return;
    const url = playing.url;
    (async () => {
      if (video.canPlayType("application/vnd.apple.mpegurl")) video.src = url;
      else {
        const Hls = (await import("hls.js")).default;
        if (!active || !Hls.isSupported()) return;
        const hls = new Hls({ maxBufferLength: 10 });
        destroy = () => hls.destroy();
        hls.loadSource(url);
        hls.attachMedia(video);
      }
      try {
        await video.play();
      } catch {
        /* native controls remain when autoplay needs a gesture */
      }
    })().catch(() => setFailed(true));
    return () => {
      active = false;
      destroy();
      video.pause();
      video.removeAttribute("src");
      video.load();
    };
  }, [playing?.id, playing?.url]);
  // A Story shows only its chosen 9:16 window and part of the source.
  const edit = parseStoryEdit(playing?.edit ?? story.edit),
    place = storyPlacement(edit);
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
  return (
    <div className="figmaSocialStory">
      {playing ? (
        <video
          ref={ref}
          poster={edit ? undefined : story.poster}
          controls={!edit}
          playsInline
          style={windowStyle}
          aria-label="Story"
          onClick={
            edit
              ? (e) => {
                  const v = e.currentTarget;
                  if (v.paused) void v.play().catch(() => undefined);
                  else v.pause();
                }
              : undefined
          }
          onLoadedMetadata={
            edit
              ? (e) => {
                  e.currentTarget.currentTime = edit.start;
                }
              : undefined
          }
          onTimeUpdate={(e) => {
            const v = e.currentTarget,
              start = edit?.start ?? 0,
              end = edit?.end ?? v.duration;
            if (edit && v.currentTime >= edit.end) {
              v.pause();
              v.currentTime = edit.start;
              onEnded();
              return;
            }
            onProgress(end > start ? Math.max(0, v.currentTime - start) / (end - start) : 0);
          }}
          onEnded={onEnded}
        />
      ) : (
        <>
          {story.poster && !failed ? (
            <img src={story.poster} alt="" style={windowStyle} onError={() => setFailed(true)} />
          ) : null}
          <button className="socialPill primary socialStoryPlay" onClick={onPlay}>
            Play
          </button>
        </>
      )}
    </div>
  );
}
export function StoryFrame({ me, id }: { me: SocialProfile; id: string }) {
  const { data, error, reload } = useSocialData("stories/" + id),
    { data: all } = useSocialData("stories");
  const story = data?.story as ViewerStory | undefined,
    items = (all?.stories as ViewerStory[] | undefined) ?? [],
    index = items.findIndex((s) => s.id === id);
  const [playing, setPlaying] = useState<ViewerStory | null>(null),
    [progress, setProgress] = useState(0),
    [state, setState] = useState<Record<string, boolean>>({});
  const [reply, setReply] = useState(""),
    [views, setViews] = useState<Array<{ id: string; name: string }> | null>(null),
    [flip, setFlip] = useState(false);
  const { dialogs, report, setError } = useSocialDialogs();
  const move = (delta: number) => {
    const item = items[index + delta];
    location.assign(item ? "/social/stories/" + item.id : "/social");
  };
  const on = (kind: string) =>
    state[kind] ??
    (kind === "bunker"
      ? !!story?.saved
      : kind === "flip"
        ? !!story?.flipped
        : story?.mine === kind);
  const react = async (kind: string) => {
    try {
      await storyApi(id + "/reaction", { action: kind, on: !on(kind) });
      setState((old) => ({
        ...old,
        [kind]: !on(kind),
        ...(kind === "hit" ? { miss: false } : kind === "miss" ? { hit: false } : {}),
      }));
    } catch (e) {
      setError((e as Error).message);
    }
  };
  const play = async () => {
    try {
      const value = await storyApi<{ story: ViewerStory }>(id + "/play");
      setPlaying(value.story);
    } catch (e) {
      setError((e as Error).message);
    }
  };
  const sendReply = async () => {
    if (!reply.trim()) return;
    try {
      await socialApi("comments", {
        targetType: "story",
        targetId: id,
        parentId: null,
        body: reply,
      });
      setReply("");
      location.assign("/social/comments/" + id + "/story");
    } catch (e) {
      setError((e as Error).message);
    }
  };
  const layouts = useSocialFrames("/social/stories/[storyId]");
  const nodes = frameNodes(layouts, (k) => k.first(k.content, "Tile / Story")?.id);
  const bind = (k: Kit) => {
    if (!k.content || !story) return;
    bindLabels(k, k.content, {
      View: { onClick: () => undefined, pressed: true },
      Create: { href: "/social/stories/create" },
    });
    const track = k.first(k.content, "Story progress");
    const bars = track ? k.tree.children(track) : [];
    bars.forEach((bar, n) =>
      k.set(bar, {
        meter: {
          value: n < index ? 100 : n === Math.max(0, index) ? progress * 100 : 0,
          label: `Story ${n + 1} progress`,
        },
      }),
    );
    const tile = k.first(k.content, "Tile / Story");
    if (tile) k.set(tile, { covered: true, label: story.caption || story.name });
    const reportNode = k.controls(k.content).find((node) => node.name.startsWith("Report /"));
    if (reportNode)
      k.set(reportNode, { onClick: () => report("story", id), label: "Report Story" });
    const zones = k.first(k.content, "Tap navigation zones");
    if (zones) {
      k.set(k.first(zones, "Tap left"), { onClick: () => move(-1), label: "Previous Story" });
      k.set(k.first(zones, "Tap right"), { onClick: () => move(1), label: "Next Story" });
    }
    const details = k.first(k.content, "Details");
    if (details) {
      bindIdentity(k, details, k.set, {
        id: story.profile_id,
        name: story.name,
        label: "Story",
        time: ago(story.created_at),
      });
      const caption = k.first(details, "Caption");
      if (caption) k.set(k.texts(caption)[0], { text: story.caption, cmsText: true });
      bindLabels(k, details, {
        Hit: { onClick: () => void react("hit"), pressed: on("hit") },
        Miss: { onClick: () => void react("miss"), pressed: on("miss") },
        Flip: { onClick: () => setFlip(true), pressed: on("flip") },
        Bunker: { onClick: () => void react("bunker"), pressed: on("bunker") },
        Previous: { onClick: () => move(-1), disabled: index <= 0 },
        Next: { onClick: () => move(1) },
        Reply: { onClick: () => void sendReply(), disabled: !reply.trim() },
        "Viewed by":
          story.profile_id === me.id
            ? {
                onClick: async () => {
                  try {
                    const r = await fetch("/api/social/stories/" + id + "/views", {
                        cache: "no-store",
                      }),
                      v = (await r.json()) as {
                        views: Array<{ id: string; name: string }>;
                        error?: string;
                      };
                    if (!r.ok) throw socialResponseError(r, v.error);
                    setViews(v.views);
                  } catch (e) {
                    setError((e as Error).message);
                  }
                },
              }
            : { onClick: () => undefined, disabled: true, label: "Viewed by (your Stories only)" },
      });
      const input = inputIn(k, k.first(details, "Reply"));
      if (input)
        k.set(input, {
          element: (
            <FrameInput
              label="Reply"
              maxLength={2000}
              value={reply}
              onChange={setReply}
              onEnter={() => void sendReply()}
            />
          ),
        });
    }
  };
  return (
    <SocialFrame
      route="/social/stories/[storyId]"
      me={me}
      active="Feed"
      bind={bind}
      overlay={
        story
          ? {
              nodes,
              label: story.caption || story.name,
              element: (
                <StoryPlayer
                  story={story}
                  playing={playing}
                  onPlay={() => void play()}
                  onProgress={setProgress}
                  onEnded={() => move(1)}
                />
              ),
            }
          : undefined
      }
    >
      {dialogs}
      <Status error={error} retry={reload} />
      {views && (
        <SocialModal title="Viewed by" close={() => setViews(null)}>
          {views.length ? (
            views.map((v) => (
              <a key={v.id} href={"/social/profiles/" + v.id}>
                {v.name}
              </a>
            ))
          ) : (
            <p>No views yet.</p>
          )}
        </SocialModal>
      )}
      {flip && (
        <SocialModal title="Flip" close={() => setFlip(false)}>
          <button
            className="socialPill primary"
            onClick={() => {
              void react("flip");
              setFlip(false);
            }}
          >
            {on("flip") ? "Remove Flip" : "Flip to my feed"}
          </button>
          <CopyLink path={"/social/stories/" + id} />
        </SocialModal>
      )}
    </SocialFrame>
  );
}

/* ---------- Settings ---------- */
type Settings = {
  privacy: string;
  deletionReady: boolean;
  settings: { comments?: string; notifications?: Record<string, boolean> };
  blocks: Array<{ id: string; name: string }>;
};
export type AccountSecurity = {
  email: string;
  twoFactor: boolean;
  open: () => void;
  remove: () => Promise<void>;
};
export function SettingsFrame({
  me,
  security,
}: {
  me: SocialProfile;
  security: AccountSecurity | null;
}) {
  const { data, error, reload } = useSocialData("settings");
  const value = data as unknown as Settings | null;
  const [draft, setDraft] = useState<{
    privacy: string;
    comments: string;
    notifications: Record<string, boolean>;
    name: string;
    bio: string;
  } | null>(null);
  const [busy, setBusy] = useState(false),
    [status, setStatus] = useState(""),
    [blocks, setBlocks] = useState(false);
  const { dialogs, setError } = useSocialDialogs();
  const current =
    draft ??
    (value
      ? {
          privacy: value.privacy,
          comments: value.settings.comments ?? "everyone",
          notifications: {
            follow: true,
            comment: true,
            reply: true,
            hit: true,
            miss: true,
            flip: true,
            ...value.settings.notifications,
          },
          name: me.name,
          bio: me.bio ?? "",
        }
      : null);
  const change = (update: Partial<NonNullable<typeof current>>) => {
    if (current) {
      setDraft({ ...current, ...update });
      setStatus("");
    }
  };
  const save = async () => {
    if (!current) return;
    setBusy(true);
    try {
      await socialApi("settings", {
        privacy: current.privacy,
        comments: current.comments,
        notifications: current.notifications,
      });
      if (current.name !== me.name || current.bio !== (me.bio ?? ""))
        await socialApi("me", {
          name: current.name,
          bio: current.bio,
          channelId: me.channel_id || undefined,
        });
      setStatus("Saved");
      setDraft(null);
      reload();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const bind = (k: Kit) => {
    if (!k.content || !current || !value) return;
    const field = (name: string, element: ReactNode) => {
      const input = inputIn(k, k.first(k.content, name));
      if (input) k.set(input, { element });
    };
    const account = k.first(k.content, "Account settings");
    if (account) bindIdentity(k, account, k.set, { id: me.id, name: me.name, type: me.type });
    field(
      "Name",
      <FrameInput
        label="Name"
        maxLength={80}
        value={current.name}
        onChange={(name) => change({ name })}
      />,
    );
    field(
      "Username",
      <FrameInput
        label="Profile link"
        value={"tngo.tv/social/profiles/" + me.id}
        onChange={() => undefined}
        disabled
      />,
    );
    field(
      "Email",
      <FrameInput
        label="Email"
        type="email"
        value={security?.email ?? ""}
        onChange={() => undefined}
        disabled
      />,
    );
    field(
      "Bio",
      <FrameInput
        label="Bio"
        maxLength={500}
        value={current.bio}
        onChange={(bio) => change({ bio })}
      />,
    );
    const secure = security ? { onClick: security.open } : { href: "/account" };
    bindLabels(k, k.content, {
      "Upload photo": {
        onClick: () => undefined,
        disabled: true,
        label: "Profile photos are not available yet",
      },
      "Change password": secure,
      "Enable two-step sign-in": {
        ...secure,
        label: security?.twoFactor ? "Two-step sign-in is on" : "Enable two-step sign-in",
      },
      "Delete account":
        security && value.deletionReady
          ? {
              onClick: async () => {
                if (!confirm("Delete account?")) return;
                try {
                  await security.remove();
                } catch (e) {
                  setError((e as Error).message);
                }
              },
            }
          : { onClick: () => undefined, disabled: true, label: "Account deletion unavailable" },
      "Blocked accounts": {
        onClick: () => setBlocks(true),
        label: `Blocked accounts (${value.blocks.length})`,
      },
      "Download data": { href: "/api/social/export" },
      Cancel: {
        onClick: () => {
          setDraft(null);
          setStatus("");
        },
      },
      "Save changes": { onClick: () => void save(), disabled: busy || !draft },
    });
    for (const name of ["Authenticator", "Verification code"])
      for (const node of k
        .controls(k.content)
        .filter((item) => k.tree.base(item) === "Input / " + name))
        k.set(node, { ...secure, label: name + " · set up in the security panel" });
    // Privacy and notification choices are pairs of tabs under a text label.
    const choice = (section: string, label: string, options: Record<string, NodeBinding>) => {
      const scope = k.first(k.content, section);
      if (!scope) return;
      const children = k.tree.children(scope),
        at = children.findIndex((node) => node.text === label);
      const tabs = children.slice(at + 1).find((node) => k.tree.base(node) === "Tabs");
      bindLabels(k, tabs, options);
    };
    choice("Privacy settings", "Profile", {
      Public: {
        onClick: () => change({ privacy: "public" }),
        pressed: current.privacy === "public",
      },
      Private: {
        onClick: () => change({ privacy: "private" }),
        pressed: current.privacy === "private",
      },
    });
    choice("Privacy settings", "Comments", {
      Everyone: {
        onClick: () => change({ comments: "everyone" }),
        pressed: current.comments === "everyone",
      },
      Followers: {
        onClick: () => change({ comments: "followers" }),
        pressed: current.comments === "followers",
      },
    });
    choice("Privacy settings", "Messages", {
      Everyone: {
        onClick: () => undefined,
        disabled: true,
        label: "Messages are open to mutual follows only",
      },
      Following: {
        onClick: () => undefined,
        pressed: true,
        label: "Mutual follows can message you",
      },
    });
    const notify = (label: string, kinds: string[]) =>
      choice("Notification settings", label, {
        On: {
          onClick: () =>
            change({
              notifications: {
                ...current.notifications,
                ...Object.fromEntries(kinds.map((kind) => [kind, true])),
              },
            }),
          pressed: current.notifications[kinds[0]] !== false,
        },
        Off: {
          onClick: () =>
            change({
              notifications: {
                ...current.notifications,
                ...Object.fromEntries(kinds.map((kind) => [kind, false])),
              },
            }),
          pressed: current.notifications[kinds[0]] === false,
        },
      });
    notify("Follows", ["follow"]);
    notify("Comments", ["comment", "reply"]);
    notify("Hits", ["hit", "miss"]);
    notify("Flips", ["flip"]);
    choice("Notification settings", "Messages", {
      On: {
        onClick: () => undefined,
        pressed: true,
        disabled: true,
        label: "Message alerts show as unread counts",
      },
      Off: { onClick: () => undefined, disabled: true },
    });
  };
  return (
    <SocialFrame route="/social/settings" me={me} active="Profile" bind={bind}>
      {dialogs}
      <Status error={error} retry={reload} />
      {status && (
        <p className="figmaExactStatus" role="status">
          {status}
        </p>
      )}
      {blocks && value && (
        <SocialModal title="Blocked accounts" close={() => setBlocks(false)}>
          {value.blocks.length ? (
            value.blocks.map((b) => (
              <div className="socialPerson" key={b.id}>
                <span>{b.name}</span>
                <button
                  className="socialPill"
                  onClick={async () => {
                    try {
                      await socialApi("profiles/" + b.id + "/block", { on: false });
                      reload();
                    } catch (e) {
                      setError((e as Error).message);
                    }
                  }}
                >
                  Unblock
                </button>
              </div>
            ))
          ) : (
            <p>No blocked accounts.</p>
          )}
        </SocialModal>
      )}
    </SocialFrame>
  );
}
