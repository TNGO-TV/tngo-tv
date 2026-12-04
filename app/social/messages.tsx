"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import type { SocialFlare, SocialProfile } from "../../lib/domain/social";
import { DataState, ReportButton, SocialEmptyTile, socialApi, useSocialData } from "./social-app";
import { TextPlaceholder } from "../home-sections/placecard";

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
function MessageView({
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
  const list = (
    <>
      <label>
        Search
        <input
          type="search"
          placeholder="Search"
          maxLength={100}
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
      </label>
      <div className="socialMessageContacts">
        {filtered.length
          ? filtered.map((p) => (
              <article className="socialMessageContact" key={p.profile_id}>
                <span className="socialAccountIcon" aria-hidden="true" />
                <div>
                  <strong>{p.name}</strong>
                  <small>
                    {p.preview || p.type}
                    {p.unread > 0 && <span aria-label="Unread messages"> · {p.unread}</span>}
                  </small>
                </div>
                <Link className="socialPill" href={open(p.profile_id)}>
                  Open
                </Link>
                <ReportButton
                  type={p.message_id ? "message" : "profile"}
                  id={p.message_id ?? p.profile_id}
                />
              </article>
            ))
          : Array.from({ length: peerId ? 4 : 6 }, (_, n) => (
              <article className="socialMessageContact" key={n} aria-label="Account slot">
                <span className="socialAccountIcon" aria-hidden="true" />
                <div>
                  <strong>
                    <TextPlaceholder as="span" text="Title" />
                  </strong>
                  <small>
                    <TextPlaceholder as="span" text="Label" />
                  </small>
                </div>
                <button className="socialPill" disabled>
                  Open
                </button>
                <button className="socialPill outline" disabled>
                  Report
                </button>
              </article>
            ))}
      </div>
    </>
  );
  return (
    <>
      <div className="socialTitle socialMessagesTitle">
        <h1>Messages</h1>
        {peerId ? (
          <Link className="socialPill" href="/social/messages">
            Back
          </Link>
        ) : (
          <button
            className="socialPill primary"
            onClick={() => {
              setNewMessage(!newMessage);
              setTab("All");
            }}
          >
            {newMessage ? "Back" : "New message"}
          </button>
        )}
        {Number(inbox.data?.unread) > 0 && (
          <span aria-label="Unread messages">{String(inbox.data?.unread)}</span>
        )}
      </div>
      {!peerId && (
        <div className="socialTabs">
          {["All", "Unread", "Requests"].map((name) => (
            <button
              className={tab === name ? "active" : ""}
              key={name}
              onClick={() => {
                setTab(name);
                setNewMessage(name === "Requests");
              }}
            >
              {name}
            </button>
          ))}
        </div>
      )}
      <DataState data={inbox.data} error={inbox.error} retry={inbox.reload} />
      <div className={"socialMessages " + (peerId ? "conversation" : "inbox")}>
        <aside>{list}</aside>
        {peerId && (
          <section className="socialConversation">
            <DataState data={history.data} error={history.error} retry={history.reload} />
            {profile && (
              <>
                <div className="socialIdentity">
                  <span className="socialAccountIcon" aria-hidden="true" />
                  <div>
                    <strong>{profile.name}</strong>
                    <small>{profile.type}</small>
                  </div>
                </div>
                <div className="socialActions">
                  <Link className="socialPill" href={"/social/profiles/" + profile.id}>
                    Profile
                  </Link>
                  <button
                    className="socialPill"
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
                  <button
                    className="socialPill"
                    disabled={busy}
                    onClick={async () => {
                      if (await mutate("profiles/" + peerId + "/block", { on: true }))
                        location.assign("/social/messages");
                    }}
                  >
                    Block
                  </button>
                </div>
                {(history.data?.next != null || before) && (
                  <div className="socialActions">
                    {history.data?.next != null && (
                      <button
                        className="socialPill"
                        onClick={() => setBefore(Number(history.data?.next))}
                      >
                        Earlier messages
                      </button>
                    )}
                    {before && (
                      <button className="socialPill" onClick={() => setBefore(undefined)}>
                        Latest messages
                      </button>
                    )}
                  </div>
                )}
                <div className="socialMessageHistory" aria-live="polite">
                  {messages.length
                    ? messages.map((message) => (
                        <article
                          key={message.id}
                          className={
                            "socialMessage " + (message.senderId === me.id ? "sent" : "received")
                          }
                        >
                          <div className="socialMessageBubble">
                            {message.body && <p>{message.body}</p>}
                            {message.sharedFlare &&
                              (message.flare ? (
                                <Link href={"/social/flares/" + message.flare.id}>
                                  {message.flare.images[0] && (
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
                                  )}{" "}
                                  {!message.flare.images[0] && <SocialEmptyTile shape="flare" />}
                                  <span>{message.flare.caption || "Flare"}</span>
                                </Link>
                              ) : (
                                <span>Flare unavailable</span>
                              ))}
                          </div>
                          <ReportButton type="message" id={message.id} />
                        </article>
                      ))
                    : [0, 1, 2, 3].map((n) => (
                        <div key={n} className={"socialMessage " + (n % 2 ? "sent" : "received")}>
                          <div className="socialMessageBubble">
                            <TextPlaceholder as="span" text="Message · 3 lines" />
                          </div>
                          <button className="socialPill outline" disabled>
                            Report
                          </button>
                        </div>
                      ))}
                </div>
                <form
                  className="socialMessageForm"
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
                  <label>
                    Message
                    <input
                      value={body}
                      placeholder="Message"
                      maxLength={2000}
                      onChange={(event) => setBody(event.target.value)}
                    />
                  </label>
                  <div className="socialActions">
                    <button className="socialPill" type="button" onClick={() => setAttach(!attach)}>
                      Attach
                    </button>
                    {flareId && (
                      <button
                        className="socialPill outline"
                        type="button"
                        onClick={() => setFlareId(null)}
                      >
                        Remove Flare
                      </button>
                    )}
                  </div>
                  {attach && (
                    <label>
                      Flare
                      <select
                        value={flareId ?? ""}
                        onChange={(event) => setFlareId(event.target.value || null)}
                      >
                        <option value="">Flare</option>
                        {available.map((flare) => (
                          <option key={flare.id} value={flare.id}>
                            {flare.caption || "Flare"}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                  <button
                    className="socialPill primary"
                    disabled={busy || (!body.trim() && !flareId)}
                  >
                    Send
                  </button>
                </form>
              </>
            )}
            {error && <p role="alert">{error.replaceAll("_", " ")}</p>}
          </section>
        )}
      </div>
    </>
  );
}
