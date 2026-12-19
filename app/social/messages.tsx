"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import type { SocialFlare, SocialProfile } from "../../lib/domain/social";
import { DataState, socialApi, useSocialData } from "./social-data";
import { Icon, ICONS } from "./social-chrome";
import {
  Avatar,
  EmptyState,
  MoreMenu,
  ReportButton,
  SocialEmptyTile,
  timeAgo,
  typeLabel,
} from "./social-ui";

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
type Send = { id: string; body: string; flareId: string | null };
export function MessagesScreen({ me, peerId }: { me: SocialProfile; peerId?: string }) {
  const params = useSearchParams(),
    initialFlare = params.get("flare");
  return (
    <MessageView
      key={(peerId ?? "inbox") + ":" + (initialFlare ?? "")}
      me={me}
      peerId={peerId}
      initialFlare={initialFlare}
    />
  );
}
export function MessageView({
  me,
  peerId,
  initialFlare,
}: {
  me: SocialProfile;
  peerId?: string;
  initialFlare: string | null;
}) {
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
    [error, setError] = useState(""),
    [attach, setAttach] = useState(false);
  const [flareId, setFlareId] = useState<string | null>(initialFlare);
  const pending = useRef<Send | null>(null),
    controller = useRef<AbortController | null>(null);
  const readThrough = useRef(0);
  const profile = history.data?.profile as Peer | undefined;
  const messages = (history.data?.items ?? []) as Message[];
  const contacts = (inbox.data?.contacts ?? []) as Peer[];
  const conversations = (inbox.data?.conversations ?? []) as Conversation[];
  const drafts = useSocialData("flares"),
    available = ((drafts.data?.items ?? []) as SocialFlare[]).filter(
      (f) => f.status === "published",
    );
  useEffect(() => () => controller.current?.abort(), []);
  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState === "visible") {
        inbox.reload();
        history.reload();
      }
    };
    window.addEventListener("focus", refresh);
    return () => window.removeEventListener("focus", refresh);
  }, [inbox, history]);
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
  const open = (id: string) =>
    "/social/messages/" + id + (flareId ? "?flare=" + encodeURIComponent(flareId) : "");
  const mutate = async (path: string, value: unknown) => {
    if (busy) return false;
    controller.current?.abort();
    const abort = new AbortController();
    controller.current = abort;
    setBusy(true);
    setError("");
    try {
      await socialApi(path, value, abort.signal);
      return !abort.signal.aborted;
    } catch (failure) {
      if (!abort.signal.aborted) setError((failure as Error).message);
      return false;
    } finally {
      if (!abort.signal.aborted) setBusy(false);
    }
  };
  const rows: Conversation[] = newMessage
    ? contacts.map((p) => ({ ...p, profile_id: p.id, preview: p.type, unread: 0 }))
    : conversations;
  const filtered = rows.filter(
    (p) =>
      p.name.toLowerCase().includes(search.toLowerCase()) && (tab !== "Unread" || p.unread > 0),
  );
  const list = (
    <section className="sx-inbox" aria-label="Conversations">
      <div className="sx-inboxHead">
        <h1>Messages</h1>
        {Number(inbox.data?.unread) > 0 && (
          <span className="sx-badge" aria-label="Unread messages">
            {String(inbox.data?.unread)}
          </span>
        )}
        <button
          type="button"
          className="sx-iconBtn"
          aria-label={newMessage ? "Back to conversations" : "New message"}
          aria-pressed={newMessage}
          onClick={() => {
            setNewMessage(!newMessage);
            setTab("All");
          }}
        >
          <Icon size={18}>{newMessage ? ICONS.close : ICONS.add}</Icon>
        </button>
      </div>
      <label className="sx-search">
        <Icon size={18}>{ICONS.search}</Icon>
        <span className="sx-srOnly">Search</span>
        <input
          type="search"
          placeholder={newMessage ? "Search people you can message" : "Search conversations"}
          maxLength={100}
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
      </label>
      {!newMessage && (
        <div className="sx-tabs chips" role="group" aria-label="Show">
          {["All", "Unread"].map((name) => (
            <button
              type="button"
              aria-pressed={tab === name}
              className={tab === name ? "active" : undefined}
              key={name}
              onClick={() => setTab(name)}
            >
              {name}
            </button>
          ))}
        </div>
      )}
      {newMessage && <p className="sx-quiet">You can message people who follow you back.</p>}
      <DataState data={inbox.data} error={inbox.error} retry={inbox.reload} />
      {inbox.data && (
        <div className="sx-convos">
          {filtered.length ? (
            filtered.map((p) => (
              <Link
                className="sx-convo"
                key={p.profile_id}
                href={open(p.profile_id)}
                aria-current={p.profile_id === peerId ? "page" : undefined}
                data-unread={p.unread > 0 ? "true" : undefined}
              >
                <Avatar name={p.name} />
                <span className="sx-whoText">
                  <strong>{p.name}</strong>
                  <small>{newMessage ? typeLabel(p.type) : p.preview || typeLabel(p.type)}</small>
                </span>
                {p.unread > 0 && (
                  <span className="sx-badge" aria-label={p.unread + " unread"}>
                    {p.unread}
                  </span>
                )}
              </Link>
            ))
          ) : (
            <p className="sx-quiet">
              {search
                ? "No one matches that search."
                : newMessage
                  ? "No one to message yet. When you and someone follow each other, you can message them."
                  : tab === "Unread"
                    ? "You're all caught up."
                    : "No conversations yet."}
            </p>
          )}
        </div>
      )}
    </section>
  );
  return (
    <div className={"sx-messages socialMessages " + (peerId ? "conversation" : "inbox")}>
      {list}
      <section className="sx-chat socialConversation" aria-label="Conversation">
        {!peerId ? (
          <EmptyState
            icon={ICONS.messages}
            title="Your messages"
            text="Private conversations with people you follow, and who follow you back."
            action={
              <button
                type="button"
                className="sx-btn primary"
                onClick={() => {
                  setNewMessage(true);
                  setTab("All");
                }}
              >
                New message
              </button>
            }
          />
        ) : (
          <>
            <DataState data={history.data} error={history.error} retry={history.reload} />
            {profile && (
              <>
                <header className="sx-chatHead">
                  <Link
                    className="sx-iconBtn sx-chatBack"
                    href="/social/messages"
                    aria-label="Back"
                  >
                    <Icon size={18}>{ICONS.back}</Icon>
                  </Link>
                  <Link className="sx-who" href={"/social/profiles/" + profile.id}>
                    <Avatar name={profile.name} />
                    <span className="sx-whoText">
                      <strong>{profile.name}</strong>
                      <small>{typeLabel(profile.type)}</small>
                    </span>
                  </Link>
                  <MoreMenu label="Conversation options">
                    <Link className="sx-menuItem" href={"/social/profiles/" + profile.id}>
                      View profile
                    </Link>
                    <button
                      type="button"
                      className="sx-menuItem"
                      disabled={busy}
                      onClick={async () => {
                        if (
                          await mutate("messages/" + peerId + "/mute", {
                            muted: !history.data?.muted,
                          })
                        )
                          history.reload();
                      }}
                    >
                      {history.data?.muted ? "Unmute" : "Mute"}
                    </button>
                    <ReportButton variant="menu" type="profile" id={profile.id} />
                    <button
                      type="button"
                      className="sx-menuItem danger"
                      disabled={busy}
                      onClick={async () => {
                        if (await mutate("profiles/" + peerId + "/block", { on: true }))
                          location.assign("/social/messages");
                      }}
                    >
                      Block
                    </button>
                  </MoreMenu>
                </header>
                <div className="sx-chatHistory socialMessageHistory" aria-live="polite">
                  {(history.data?.next != null || before) && (
                    <div className="sx-chatPager">
                      {history.data?.next != null && (
                        <button
                          type="button"
                          className="sx-textBtn"
                          onClick={() => setBefore(Number(history.data?.next))}
                        >
                          Earlier messages
                        </button>
                      )}
                      {before && (
                        <button
                          type="button"
                          className="sx-textBtn"
                          onClick={() => setBefore(undefined)}
                        >
                          Latest messages
                        </button>
                      )}
                    </div>
                  )}
                  {messages.length ? (
                    messages.map((message) => {
                      const sent = message.senderId === me.id;
                      return (
                        <article
                          key={message.id}
                          className={"sx-bubbleRow socialMessage " + (sent ? "sent" : "received")}
                        >
                          <div className="sx-bubble socialMessageBubble">
                            {message.body && <p>{message.body}</p>}
                            {message.sharedFlare &&
                              (message.flare ? (
                                <Link
                                  className="sx-bubbleFlare"
                                  href={"/social/flares/" + message.flare.id}
                                >
                                  {message.flare.images[0] ? (
                                    <img
                                      width="108"
                                      height="135"
                                      src={
                                        "/api/social/images/" +
                                        message.flare.images[0].id +
                                        "?width=240"
                                      }
                                      alt={message.flare.images[0].alt}
                                    />
                                  ) : (
                                    <SocialEmptyTile shape="flare" />
                                  )}
                                  <span>{message.flare.caption || "Flare"}</span>
                                </Link>
                              ) : (
                                <span className="sx-quiet">Flare unavailable</span>
                              ))}
                          </div>
                          <footer>
                            <time dateTime={message.createdAt}>{timeAgo(message.createdAt)}</time>
                            {!sent && (
                              <ReportButton variant="menu" type="message" id={message.id} />
                            )}
                          </footer>
                        </article>
                      );
                    })
                  ) : (
                    <p className="sx-chatStart">
                      This is the start of your conversation with {profile.name}.
                    </p>
                  )}
                </div>
                <form
                  className="sx-chatForm socialMessageForm"
                  onSubmit={async (event) => {
                    event.preventDefault();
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
                  }}
                >
                  {flareId && (
                    <div className="sx-attached">
                      <Icon size={16}>{ICONS.image}</Icon>
                      <span>
                        {available.find((flare) => flare.id === flareId)?.caption || "Flare"}{" "}
                        attached
                      </span>
                      <button type="button" className="sx-textBtn" onClick={() => setFlareId(null)}>
                        Remove Flare
                      </button>
                    </div>
                  )}
                  {attach && (
                    <label className="sx-field">
                      <span>Attach one of your Flares</span>
                      <select
                        value={flareId ?? ""}
                        onChange={(event) => {
                          setFlareId(event.target.value || null);
                          setAttach(false);
                        }}
                      >
                        <option value="">Choose a Flare</option>
                        {available.map((flare) => (
                          <option key={flare.id} value={flare.id}>
                            {flare.caption || "Flare"}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                  <div className="sx-chatInput">
                    <button
                      className="sx-iconBtn"
                      type="button"
                      aria-label="Attach a Flare"
                      aria-pressed={attach}
                      onClick={() => setAttach(!attach)}
                    >
                      <Icon size={18}>{ICONS.image}</Icon>
                    </button>
                    <label className="sx-srOnly" htmlFor="social-message-input">
                      Message
                    </label>
                    <input
                      id="social-message-input"
                      value={body}
                      placeholder={"Message " + profile.name}
                      maxLength={2000}
                      autoComplete="off"
                      onChange={(event) => setBody(event.target.value)}
                    />
                    <button
                      className="sx-btn primary sm"
                      aria-label="Send"
                      disabled={busy || (!body.trim() && !flareId)}
                    >
                      <Icon size={18}>{ICONS.send}</Icon>
                    </button>
                  </div>
                </form>
              </>
            )}
          </>
        )}
        {error && (
          <p className="sx-alert" role="alert">
            {error.replaceAll("_", " ")}
          </p>
        )}
      </section>
    </div>
  );
}
