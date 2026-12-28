"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useTrigger, useUser } from "../account/trigger-session";
import { useCustomerSessionEnabled } from "../account/account-panel";
import type { SocialFlare, SocialProfile } from "../../lib/domain/social";
import { DataState, socialApi, useSocialData } from "./social-data";
import { Avatar, EmptyState, FlareCard, PageHead, ReportButton, timeAgo } from "./social-ui";
import { Icon, ICONS } from "./social-chrome";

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
/** A Flare (or Story) with its comment thread and a reply box. */
export function CommentsScreen({
  targetId,
  type = "flare",
  me,
}: {
  targetId: string;
  type?: string;
  me: SocialProfile;
}) {
  const [cursor, setCursor] = useState("");
  const { data, error, reload } = useSocialData(
      "comments/" +
        targetId +
        "?type=" +
        type +
        (cursor ? "&cursor=" + encodeURIComponent(cursor) : ""),
    ),
    flare = useSocialData(type === "flare" ? "flares/" + targetId : "stories/" + targetId),
    [body, setBody] = useState(""),
    [reply, setReply] = useState<string | null>(null),
    [failure, setFailure] = useState(""),
    [busy, setBusy] = useState(false),
    revision = useRef(0),
    pending = useRef(false);
  const comments = (data?.comments ?? []) as Comment[],
    ids = new Set(comments.map((c) => c.id)),
    replyingTo = comments.find((c) => c.id === reply);
  const action = async (path: string, input: unknown) => {
    if (pending.current) return;
    pending.current = true;
    setFailure("");
    setBusy(true);
    try {
      await socialApi(path, input);
      reload();
    } catch (e) {
      setFailure((e as Error).message);
    } finally {
      pending.current = false;
      setBusy(false);
    }
  };
  const row = (c: Comment, depth = 0): React.ReactNode => (
    <article key={c.id} className={"sx-comment socialComment" + (depth ? " isReply" : "")}>
      <Avatar name={c.name} size="sm" />
      <div className="sx-commentMain">
        <header>
          <Link href={"/social/profiles/" + c.profile_id}>{c.name}</Link>
          <time dateTime={c.created_at}>{timeAgo(c.created_at)}</time>
        </header>
        <p className="sx-commentBody">
          {c.status === "active" ? c.body : "This comment was deleted."}
        </p>
        {c.status === "active" && (
          <div className="sx-commentActions">
            {(["hit", "miss"] as const).map((kind) => (
              <button
                key={kind}
                type="button"
                disabled={busy}
                className={"sx-textBtn sx-commentReact " + kind}
                aria-pressed={c.mine === kind}
                onClick={() =>
                  action("comments/" + c.id + "/reaction", { action: kind, on: c.mine !== kind })
                }
              >
                <Icon size={14}>{ICONS[kind]}</Icon>
                <span>
                  {kind === "hit" ? "Hit" : "Miss"}
                  {c[kind] ? " · " + c[kind] : ""}
                </span>
              </button>
            ))}
            <button
              type="button"
              className="sx-textBtn"
              onClick={() => {
                revision.current++;
                setReply(c.id);
                document.getElementById("social-comment-input")?.focus();
              }}
            >
              Reply
            </button>
            <ReportButton variant="menu" type="comment" id={c.id} />
            {c.profile_id === me.id && (
              <button
                type="button"
                disabled={busy}
                className="sx-textBtn danger"
                onClick={() => action("comments/" + c.id + "/delete", {})}
              >
                Delete
              </button>
            )}
          </div>
        )}
        {depth < 8 &&
          comments
            .filter((child) => child.parent_id === c.id)
            .map((child) => row(child, depth + 1))}
      </div>
    </article>
  );
  return (
    <div className="sx-thread">
      <Link className="sx-threadBack" href="/social">
        <Icon size={16}>{ICONS.back}</Icon>
        Back to Feed
      </Link>
      {type === "flare" && flare.data?.flare ? (
        <div className="sx-threadFlare">
          <FlareCard flare={flare.data.flare as SocialFlare} detail />
        </div>
      ) : type === "story" && flare.data?.story ? (
        <Link className="sx-panel sx-threadStory" href={"/social/stories/" + targetId}>
          {(flare.data.story as { poster?: string }).poster ? (
            <img src={(flare.data.story as { poster: string }).poster} alt="" />
          ) : null}
          <span>
            <strong>{(flare.data.story as { name: string }).name}&apos;s Story</strong>
            <small>Watch the Story</small>
          </span>
        </Link>
      ) : null}
      {flare.error ? (
        // Comments only ever sit under a post: no post, no comment box.
        <DataState data={flare.data} error={flare.error} retry={flare.reload} />
      ) : (
        <section className="sx-panel sx-comments" aria-label="Comments">
          <h2 className="sx-sectionTitle">
            Comments{comments.length > 0 && <span>{comments.length}</span>}
          </h2>
          <DataState data={data} error={error} retry={reload} />
          {data &&
            (comments.length ? (
              <div className="sx-commentList socialComments">
                {comments.filter((c) => !c.parent_id || !ids.has(c.parent_id)).map((c) => row(c))}
              </div>
            ) : (
              <p className="sx-quiet">No comments yet. Start the conversation.</p>
            ))}
          <form
            className="sx-commentForm"
            onSubmit={async (e) => {
              e.preventDefault();
              if (pending.current) return;
              pending.current = true;
              const submittedRevision = revision.current;
              setBusy(true);
              setFailure("");
              try {
                await socialApi("comments", { targetType: type, targetId, parentId: reply, body });
                if (revision.current === submittedRevision) {
                  setBody("");
                  setReply(null);
                }
                reload();
              } catch (e) {
                setFailure((e as Error).message);
              } finally {
                pending.current = false;
                setBusy(false);
              }
            }}
          >
            {reply && (
              <div className="sx-replying">
                <span>Replying to {replyingTo?.name ?? "a comment"}</span>
                <button
                  type="button"
                  className="sx-textBtn"
                  onClick={() => {
                    revision.current++;
                    setReply(null);
                  }}
                >
                  Cancel reply
                </button>
              </div>
            )}
            <Avatar name={me.name} size="sm" />
            <label className="sx-srOnly" htmlFor="social-comment-input">
              {reply ? "Reply" : "Comment"}
            </label>
            <textarea
              id="social-comment-input"
              required
              maxLength={2000}
              rows={1}
              placeholder={reply ? "Write a reply" : "Add a comment"}
              value={body}
              onChange={(e) => {
                revision.current++;
                setBody(e.target.value);
              }}
            />
            <button disabled={busy || !body.trim()} className="sx-btn primary sm">
              {reply ? "Reply" : "Comment"}
            </button>
          </form>
          {failure && (
            <p className="sx-alert" role="alert">
              {failure.replaceAll("_", " ")}
            </p>
          )}
          {cursor && (
            <button type="button" className="sx-textBtn" onClick={() => setCursor("")}>
              First comments
            </button>
          )}
          {typeof data?.nextCursor === "string" && (
            <button
              type="button"
              className="sx-textBtn"
              onClick={() => setCursor(String(data.nextCursor))}
            >
              Next comments
            </button>
          )}
        </section>
      )}
    </div>
  );
}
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
  follow: "started following you",
  hit: "hit your",
  miss: "missed your",
  flip: "flipped your",
  comment: "commented on your",
  reply: "replied to your comment on",
};
export function NotificationsScreen() {
  const [kind, setKind] = useState(""),
    [version, setVersion] = useState(0),
    [failure, setFailure] = useState("");
  return (
    <>
      <PageHead
        eyebrow="Social"
        title="Notifications"
        lead="New followers, comments, Hits, Misses and Flips."
        actions={
          <button
            type="button"
            className="sx-btn ghost"
            onClick={async () => {
              try {
                await socialApi("notifications", {});
                setVersion((value) => value + 1);
              } catch (e) {
                setFailure((e as Error).message);
              }
            }}
          >
            Mark all read
          </button>
        }
      >
        <div className="sx-tabs chips" role="group" aria-label="Show">
          {[
            ["", "All"],
            ["follow", "Follows"],
            ["comment", "Comments"],
            ["hit", "Hits"],
            ["miss", "Misses"],
            ["flip", "Flips"],
          ].map(([k, label]) => (
            <button
              type="button"
              aria-pressed={kind === k}
              className={kind === k ? "active" : undefined}
              key={k}
              onClick={() => setKind(k)}
            >
              {label}
            </button>
          ))}
        </div>
      </PageHead>
      {failure && (
        <p className="sx-alert" role="alert">
          {failure}
        </p>
      )}
      <NotificationList key={kind + version} kind={kind} />
    </>
  );
}
function NotificationList({ kind }: { kind: string }) {
  const { data, error, reload } = useSocialData("notifications?kind=" + kind),
    [extra, setExtra] = useState<Notification[]>([]),
    [next, setNext] = useState<{ before: string; beforeId: string } | null | undefined>(undefined),
    [busy, setBusy] = useState(false),
    [failure, setFailure] = useState("");
  const notifications = [...((data?.notifications ?? []) as Notification[]), ...extra],
    cursor =
      next === undefined
        ? (data?.next as { before: string; beforeId: string } | null | undefined)
        : next;
  return (
    <>
      <DataState data={data} error={error} retry={reload} />
      {failure && (
        <p className="sx-alert" role="alert">
          {failure}
        </p>
      )}
      {notifications.length > 0 && (
        <div className="sx-panel sx-notices">
          {notifications.map((n) => {
            const href =
              n.kind === "follow"
                ? "/social/profiles/" + n.actor_id
                : ["comment", "reply"].includes(n.kind)
                  ? "/social/comments/" + n.target_id + (n.target_type === "story" ? "/story" : "")
                  : n.target_type === "story"
                    ? "/social/stories/" + n.target_id
                    : "/social/flares/" + n.target_id;
            return (
              <Link
                className="sx-notice socialNotification"
                data-unread={n.read_at ? undefined : "true"}
                key={n.id}
                href={href}
                onClick={async (e) => {
                  e.preventDefault();
                  try {
                    await socialApi("notifications", { id: n.id });
                    location.assign(href);
                  } catch (err) {
                    setFailure((err as Error).message);
                  }
                }}
              >
                <Avatar name={n.name} />
                <span className="sx-noticeText">
                  <strong>{n.name}</strong> {NOTICE[n.kind] ?? "interacted with your"}
                  {n.kind === "follow" ? "" : n.target_type === "story" ? " Story" : " Flare"}
                </span>
                <time dateTime={n.created_at}>{timeAgo(n.created_at)}</time>
                {!n.read_at && <span className="sx-unread" aria-label="Unread" />}
              </Link>
            );
          })}
        </div>
      )}
      {cursor && (
        <button
          type="button"
          className="sx-btn ghost sx-more"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            try {
              const response = await fetch(
                  "/api/social/notifications?kind=" +
                    encodeURIComponent(kind) +
                    "&before=" +
                    encodeURIComponent(cursor.before) +
                    "&beforeId=" +
                    encodeURIComponent(cursor.beforeId),
                  { cache: "no-store" },
                ),
                result = (await response.json()) as {
                  notifications: Notification[];
                  next: { before: string; beforeId: string } | null;
                  error?: string;
                };
              if (!response.ok) throw new Error(result.error);
              setExtra((old) => [
                ...old,
                ...result.notifications.filter(
                  (item) => !notifications.some((existing) => existing.id === item.id),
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
          Load more
        </button>
      )}
      {data && !notifications.length && (
        <EmptyState
          icon={ICONS.notifications}
          title="You're all caught up"
          text="When people follow you or react to your Flares, it shows up here."
          action={
            <Link className="sx-btn primary" href="/social/create">
              Post a Flare
            </Link>
          }
        />
      )}
    </>
  );
}

/** Hands the Settings screen account actions; issuer MFA status is not guessed. */
export function AccountSecurityBridge({
  onReady,
}: {
  onReady: (value: {
    email: string;
    twoFactor: boolean | null;
    open: () => void;
    remove: () => Promise<void>;
  }) => void;
}) {
  const { openUserProfile } = useTrigger(),
    { user } = useUser();
  const deleteAccount = async () => {
    location.assign("/account/settings");
  };
  const email = user?.primaryEmailAddress?.emailAddress ?? "",
    twoFactor = null;
  useEffect(() => {
    onReady({
      email,
      twoFactor,
      open: () => openUserProfile(),
      remove: async () => {
        await deleteAccount();
      },
    });
  }, [email, twoFactor]);
  return null;
}
function TriggerSecurity({ deletionReady }: { deletionReady: boolean }) {
  const { openUserProfile } = useTrigger(),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const deleteAccount = async () => {
    location.assign("/account/settings");
  };
  return (
    <>
      <div className="sx-setRow">
        <div>
          <strong>Two-step sign-in</strong>
          <small>{"Managed by Trigger"}</small>
        </div>
        <button type="button" className="sx-btn ghost sm" onClick={() => openUserProfile()}>
          Manage
        </button>
      </div>
      <div className="sx-setRow">
        <div>
          <strong>Password</strong>
          <small>Change the password you sign in with.</small>
        </div>
        <button type="button" className="sx-btn ghost sm" onClick={() => openUserProfile()}>
          Change password
        </button>
      </div>
      <div className="sx-setRow">
        <div>
          <strong>Delete account</strong>
          <small>
            {deletionReady
              ? "Removes your account and everything you posted."
              : "Account deletion is unavailable right now."}
          </small>
        </div>
        <button
          type="button"
          className="sx-btn danger sm"
          disabled={!deletionReady || busy}
          onClick={async () => {
            if (!confirm("Delete your TNGO account? This cannot be undone.")) return;
            setBusy(true);
            setError("");
            try {
              await deleteAccount();
            } catch (e) {
              setError((e as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        >
          Delete account
        </button>
      </div>
      {error && (
        <p className="sx-alert" role="alert">
          {error}
        </p>
      )}
    </>
  );
}
type Settings = {
  revision: string;
  privacy: string;
  deletionReady: boolean;
  phoneAlerts?: boolean;
  settings: { comments?: string; notifications?: Record<string, boolean> };
  blocks: Array<{ id: string; name: string }>;
};
function SettingsForm({ value, reload }: { value: Settings; reload: () => void }) {
  const [privacy, setPrivacy] = useState(value.privacy),
    [comments, setComments] = useState(value.settings.comments ?? "everyone"),
    [notifications, setNotifications] = useState<Record<string, boolean>>({
      follow: true,
      comment: true,
      reply: true,
      hit: true,
      miss: true,
      flip: true,
      message: true,
      ...value.settings.notifications,
    }),
    [status, setStatus] = useState(""),
    [busy, setBusy] = useState(false),
    [confirmVisibility, setConfirmVisibility] = useState(false),
    [conflict, setConflict] = useState(false),
    baseline = useRef({ privacy, comments, notifications, revision: value.revision }),
    enabled = useCustomerSessionEnabled(),
    revision = useRef(0),
    pending = useRef(false);
  const changed = (update: () => void) => {
    revision.current++;
    setConfirmVisibility(false);
    setStatus("");
    update();
  };
  return (
    <form
      className="sx-settings"
      onSubmit={async (e) => {
        e.preventDefault();
        if (pending.current || conflict) return;
        const saved = baseline.current;
        const rank = ["private", "followers", "public"];
        const widening = rank.indexOf(privacy) > rank.indexOf(saved.privacy);
        if (widening && !confirmVisibility) {
          setConfirmVisibility(true);
          setStatus(
            privacy === "public"
              ? "Everyone will be able to see your profile."
              : "Your followers will be able to see your profile.",
          );
          return;
        }
        const changes = Object.fromEntries(
          Object.entries(notifications).filter(([key, flag]) => saved.notifications[key] !== flag),
        );
        if (
          privacy === saved.privacy &&
          comments === saved.comments &&
          !Object.keys(changes).length
        ) {
          setStatus("Saved");
          return;
        }
        pending.current = true;
        const submittedRevision = revision.current;
        setBusy(true);
        try {
          const result = await socialApi("settings", {
            expectedRevision: saved.revision,
            ...(privacy !== saved.privacy ? { privacy } : {}),
            ...(widening ? { confirmBroadenVisibility: true } : {}),
            ...(comments !== saved.comments ? { comments } : {}),
            ...(Object.keys(changes).length ? { notifications: changes } : {}),
          });
          if (!("revision" in result) || typeof result.revision !== "string")
            throw Error("PREFERENCES_CONFLICT");
          baseline.current = { privacy, comments, notifications, revision: result.revision };
          setConfirmVisibility(false);
          setStatus(revision.current === submittedRevision ? "Saved" : "Unsaved changes");
        } catch (e) {
          setConfirmVisibility(false);
          if ((e as Error).message === "PREFERENCES_CONFLICT") {
            setConflict(true);
            setStatus("Your settings changed in another tab. Reload to review them before saving.");
          } else setStatus((e as Error).message);
        } finally {
          pending.current = false;
          setBusy(false);
        }
      }}
    >
      <section className="sx-panel">
        <h2 className="sx-sectionTitle">Privacy</h2>
        <label className="sx-setRow">
          <div>
            <strong>Who can see your profile</strong>
            <small>Private hides your Flares from everyone but you.</small>
          </div>
          <select value={privacy} onChange={(e) => changed(() => setPrivacy(e.target.value))}>
            <option value="public">Everyone</option>
            <option value="followers">Followers</option>
            <option value="private">Only me</option>
          </select>
        </label>
        <label className="sx-setRow">
          <div>
            <strong>Who can comment</strong>
            <small>On your Flares and Stories.</small>
          </div>
          <select value={comments} onChange={(e) => changed(() => setComments(e.target.value))}>
            <option value="everyone">Everyone</option>
            <option value="followers">Followers</option>
          </select>
        </label>
      </section>
      <section className="sx-panel">
        <h2 className="sx-sectionTitle">Notifications</h2>
        {[
          ["follow", "Follows"],
          ["comment", "Comments"],
          ["hit", "Hits"],
          ["miss", "Misses"],
          ["flip", "Flips"],
          ...(value.phoneAlerts ? [["message", "Messages, on your phone"]] : []),
        ].map(([kind, label]) => (
          <label key={kind} className="sx-setRow sx-switchRow">
            <div>
              <strong>{label}</strong>
            </div>
            <input
              type="checkbox"
              className="sx-switch"
              checked={notifications[kind]}
              onChange={(e) =>
                changed(() =>
                  setNotifications((old) => ({
                    ...old,
                    [kind]: e.target.checked,
                    ...(kind === "comment" ? { reply: e.target.checked } : {}),
                  })),
                )
              }
            />
          </label>
        ))}
      </section>
      <section className="sx-panel">
        <h2 className="sx-sectionTitle">Blocked accounts</h2>
        {value.blocks.length ? (
          value.blocks.map((b) => (
            <div className="sx-setRow" key={b.id}>
              <div>
                <strong>{b.name}</strong>
              </div>
              <button
                type="button"
                className="sx-btn ghost sm"
                onClick={async () => {
                  try {
                    await socialApi("profiles/" + b.id + "/block", { on: false });
                    reload();
                  } catch (e) {
                    setStatus((e as Error).message);
                  }
                }}
              >
                Unblock
              </button>
            </div>
          ))
        ) : (
          <p className="sx-quiet">You haven&apos;t blocked anyone.</p>
        )}
      </section>
      <section className="sx-panel">
        <h2 className="sx-sectionTitle">Account</h2>
        <div className="sx-setRow">
          <div>
            <strong>Account and membership</strong>
            <small>Your name, email, plan and billing.</small>
          </div>
          <Link className="sx-btn ghost sm" href="/account">
            Open account
          </Link>
        </div>
        {enabled ? (
          <TriggerSecurity deletionReady={value.deletionReady} />
        ) : (
          <div className="sx-setRow">
            <div>
              <strong>Two-step sign-in</strong>
            </div>
            <Link className="sx-btn ghost sm" href="/account">
              Manage
            </Link>
          </div>
        )}
        <div className="sx-setRow">
          <div>
            <strong>Your data</strong>
            <small>Download everything you posted on Social.</small>
          </div>
          <Link className="sx-btn ghost sm" href="/api/social/export" download>
            Download data
          </Link>
        </div>
      </section>
      <div className="sx-saveBar">
        {status && (
          <p className="sx-saveStatus" role="status">
            {status.replaceAll("_", " ")}
          </p>
        )}
        <Link className="sx-btn ghost" href="/social">
          Cancel
        </Link>
        {conflict ? (
          <button type="button" className="sx-btn primary" onClick={reload}>
            Reload settings
          </button>
        ) : (
          <button disabled={busy || !value.revision} className="sx-btn primary">
            {confirmVisibility
              ? privacy === "public"
                ? "Confirm public profile"
                : "Confirm followers"
              : "Save changes"}
          </button>
        )}
      </div>
    </form>
  );
}
export function SettingsScreen() {
  const { data, error, reload } = useSocialData("settings");
  return (
    <>
      <PageHead
        eyebrow="Social"
        title="Settings"
        lead="Privacy, notifications and the people you've blocked."
      />
      <DataState data={data} error={error} retry={reload} />
      {data && <SettingsForm value={data as unknown as Settings} reload={reload} />}
    </>
  );
}
