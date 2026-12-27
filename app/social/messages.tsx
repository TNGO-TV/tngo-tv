"use client";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useSearchParams } from "next/navigation";
import {
  CHAT_BODY_LIMIT,
  chatTitle,
  ChatError,
  type ChatItem,
  type ChatSummary,
  type ChatTimer,
} from "../../lib/domain/chat-client";
import { REPORT_REASONS, type SocialProfile } from "../../lib/domain/social";
import {
  readChat,
  resetChat,
  startChat,
  syncChat,
  useChatSession,
  withChat,
} from "../../lib/client/chat-session";
import { useAuth } from "../account/trigger-session";
import { DataState, socialApi, useSocialData } from "./social-data";
import { Icon, ICONS } from "./social-chrome";
import { Avatar, ReportButton, timeAgo } from "./social-ui";

type Peer = { id: string; name: string; type: string };
type Rooms = {
  rooms: { id: string; name: string; eventId: string }[];
  events: { id: string; name: string }[];
};
/** A chat that is open on screen but not started yet: its first message starts it. */
type Draft = { peer: Peer };

const PROBLEMS: Record<string, string> = {
  CHAT_CLOCK: "This device's clock is wrong. Set the date and time to automatic, then try again.",
  CHAT_CODE_CHANGED: "The safety code changed while you were comparing. Compare the new one.",
  CHAT_CONFIRM_REQUIRED: "Check this person's new device first.",
  CHAT_CORE_CHANGED: "Messages couldn't start safely. Reload the page to try again.",
  CHAT_CORE_RESET:
    "Encrypted messaging encountered a runtime interruption. Select Try again to reload from saved storage.",
  CHAT_DEVICE_LIMIT: "You already use Messages on 10 devices. Switch one off, then try again here.",
  CHAT_FULL: "This chat is full.",
  CHAT_MEMBERSHIP_REQUIRED: "You're no longer in this chat.",
  CHAT_OUTBOX_FULL: "Too many messages are waiting to be sent. Try again once you're back online.",
  CHAT_STORAGE_INVALID: "The messages saved in this browser can't be opened.",
  CHAT_STORAGE_UNAVAILABLE:
    "This browser doesn't let TNGO save messages. Allow site data and leave private browsing, then try again.",
  MESSAGE_ACCESS_REQUIRED: "You can message someone once you both follow each other.",
  RATE_LIMITED: "That's a lot at once. Wait a moment and try again.",
};
const problem = (error: unknown) =>
  PROBLEMS[error instanceof ChatError ? error.code : (error as Error)?.message] ??
  "That didn't work. Check your connection and try again.";

function MessageLock() {
  return (
    <Icon size={16}>
      <path d="M6 10V7a6 6 0 0 1 12 0v3M5 10h14v12H5zM12 14v4" />
    </Icon>
  );
}
function MessageDialog({
  title,
  children,
  close,
}: {
  title: string;
  children: ReactNode;
  close: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current;
    const previous = document.activeElement as HTMLElement | null;
    element?.showModal();
    return () => {
      element?.close();
      previous?.focus();
    };
  }, []);
  return (
    <dialog ref={dialog} className="sx-messageDialog" aria-label={title} onCancel={close}>
      <header className="sx-messageDialogHead">
        <h2>{title}</h2>
        <button
          type="button"
          className="sx-messageButton"
          onClick={close}
          aria-label={"Close " + title}
        >
          Close
        </button>
      </header>
      {children}
    </dialog>
  );
}

/** Links in a message. TNGO's own stay in this tab. */
function MessageText({ body }: { body: string }) {
  return (
    <p>
      {body.split(/(https:\/\/[^\s<>"']+)/).map((part, index) => {
        if (index % 2 === 0) return part;
        const own = part.match(/^https:\/\/(?:www\.)?tngo\.tv(\/.*)?$/);
        if (own)
          return (
            <Link key={index} href={own[1] ?? "/"}>
              {/^\/social\/flares\//.test(own[1] ?? "") ? "Open Flare" : part}
            </Link>
          );
        return (
          <a key={index} href={part} target="_blank" rel="noopener noreferrer nofollow">
            {part}
          </a>
        );
      })}
    </p>
  );
}

const dayOf = (at: number) =>
  new Intl.DateTimeFormat(undefined, { weekday: "long", day: "numeric", month: "long" }).format(at);
const timeOf = (at: number) =>
  new Intl.DateTimeFormat(undefined, { hour: "2-digit", minute: "2-digit" }).format(at);

function statusText(item: ChatItem, chat: ChatSummary, me: string) {
  if (item.status === "waiting")
    return chat.kind === "dm"
      ? `Sends when ${chatTitle(chat, me)} opens Messages`
      : "Sends when someone else opens Messages";
  return { sending: "Sending", sent: "Sent", delivered: "Delivered", received: "" }[item.status];
}

export function MessagesScreen({ me, peerId }: { me: SocialProfile; peerId?: string }) {
  const params = useSearchParams();
  return <MessageView key={me.id} me={me} target={peerId} flare={params.get("flare")} />;
}

export function MessageView({
  me,
  target,
  flare,
}: {
  me: SocialProfile;
  /** A chat, or a person to chat with. */
  target?: string;
  flare: string | null;
}) {
  const { userId } = useAuth();
  const session = useChatSession(true, userId ?? undefined);
  const inbox = useSocialData("messages");
  const contacts = useMemo(() => (inbox.data?.contacts ?? []) as Peer[], [inbox.data]);
  const [selected, setSelected] = useState(target ?? ""),
    [draft, setDraft] = useState<Draft | null>(null);
  const [tab, setTab] = useState<"chats" | "rooms">("chats"),
    [search, setSearch] = useState(""),
    [dialog, setDialog] = useState<"chat" | "group" | "security" | "details" | null>(null);
  const [rooms, setRooms] = useState<Rooms | null>(null);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const [shared, setShared] = useState(flare);
  const ready = session.phase === "ready";
  const invalidated = session.phase === "revoked" || session.phase === "off";
  const activeSelected = invalidated ? "" : selected;
  const activeDraft = invalidated ? null : draft;
  const activeSearch = invalidated ? "" : search;
  const activeDialog = invalidated && dialog !== "security" ? null : dialog;
  const activeRooms = invalidated ? null : rooms;

  const chat =
    session.chats.find((known) => known.id === activeSelected) ??
    session.chats.find(
      (known) =>
        known.kind === "dm" &&
        known.state !== "closed" &&
        known.members.some((member) => member.id === activeSelected && member.id !== me.id),
    );
  const peer = activeDraft?.peer ?? contacts.find((contact) => contact.id === activeSelected);
  const matches = (value: string) =>
    value.toLowerCase().includes(activeSearch.trim().toLowerCase());
  const listed = session.chats.filter(
    (known) =>
      (tab === "rooms") === (known.kind === "public") &&
      matches(chatTitle(known, me.id)) &&
      // An empty chat someone else started is nothing to look at yet.
      (known.preview || known.owner === me.id || known.kind !== "dm"),
  );

  const act = async (action: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await action();
    } catch (failure) {
      setError(problem(failure));
    } finally {
      setBusy(false);
    }
  };
  const open = (id: string) => {
    setSelected(id);
    setDraft(null);
    setError("");
    setDialog(null);
  };
  useEffect(() => {
    if (tab !== "rooms" || !ready) return;
    let active = true;
    withChat((client) => client.rooms())
      .then((found) => active && setRooms(found))
      .catch((failure) => active && setError(problem(failure)));
    return () => {
      active = false;
    };
  }, [tab, ready]);
  const flareLink = shared ? "https://tngo.tv/social/flares/" + encodeURIComponent(shared) : "";
  const showing = !!chat || !!peer;

  return (
    <section className="sx-messageWorkspace" aria-label="Messages" data-conversation={showing}>
      <section className="sx-messageRail" aria-label="Conversations">
        <h1>Messages</h1>
        <label className="sx-messageSearch">
          <Icon size={18}>{ICONS.search}</Icon>
          <span className="sx-srOnly">Search conversations</span>
          <input
            type="search"
            placeholder="Search conversations"
            maxLength={100}
            value={activeSearch}
            onChange={(e) => setSearch(e.target.value)}
          />
        </label>
        <div className="sx-messageActions">
          <button
            type="button"
            className="sx-messageButton"
            data-primary="true"
            disabled={!ready}
            onClick={() => setDialog("chat")}
          >
            New chat
          </button>
          <button
            type="button"
            className="sx-messageButton"
            disabled={!ready}
            onClick={() => setDialog("group")}
          >
            New group
          </button>
        </div>
        <div className="sx-messageTabs" role="group" aria-label="Conversation categories">
          {(["chats", "rooms"] as const).map((item) => (
            <button
              key={item}
              type="button"
              aria-pressed={tab === item}
              onClick={() => {
                setTab(item);
                open("");
              }}
            >
              {item === "chats" ? "Chats" : "Event rooms"}
            </button>
          ))}
        </div>
        <div className="sx-messageList">
          {listed.map((known) => (
            <button
              type="button"
              key={known.id}
              className="sx-messageRow"
              aria-pressed={chat?.id === known.id}
              onClick={() => open(known.id)}
            >
              <Avatar name={chatTitle(known, me.id)} />
              <span>
                <strong>{chatTitle(known, me.id)}</strong>
                <small>{known.preview || "No messages yet"}</small>
              </span>
              <span className="sx-messageMeta">
                {known.preview && (
                  <time dateTime={new Date(known.at).toISOString()}>
                    {timeAgo(new Date(known.at).toISOString())}
                  </time>
                )}
                {known.unread > 0 && <b aria-label={known.unread + " unread"}>{known.unread}</b>}
              </span>
            </button>
          ))}
          {tab === "rooms" ? (
            <EventRooms
              rooms={activeRooms}
              joined={session.chats}
              matches={matches}
              disabled={!ready || busy}
              enter={(eventId, roomId, name) =>
                void act(async () => {
                  const room = await withChat((client) =>
                    roomId ? client.join(roomId) : client.create(name, "public", [], eventId),
                  );
                  open(room.id);
                })
              }
            />
          ) : (
            !listed.length &&
            ready && (
              <p className="sx-messageQuiet">
                {activeSearch ? "Nothing matches your search." : "Your chats will appear here."}
              </p>
            )
          )}
        </div>
        <button
          type="button"
          className="sx-messageButton sx-messageSecurity"
          onClick={() => setDialog("security")}
        >
          <MessageLock /> Security and devices
        </button>
      </section>
      <section className="sx-messagePane" aria-label="Conversation">
        {!ready ? (
          <NotReady
            phase={session.phase}
            code={session.error}
            openSecurity={() => setDialog("security")}
          />
        ) : chat || peer ? (
          <Conversation
            key={chat?.id ?? "new:" + peer!.id}
            me={me}
            chat={chat}
            peer={peer}
            version={session.version}
            offline={session.offline}
            prefill={flareLink}
            onSent={() => setShared(null)}
            started={open}
            back={() => open("")}
            details={() => setDialog("details")}
          />
        ) : (
          <div className="sx-messageEmpty">
            {tab === "rooms" ? <Icon size={18}>{ICONS.user}</Icon> : <MessageLock />}
            <h2>
              {tab === "rooms"
                ? "Join an event room"
                : flareLink
                  ? "Who should get this Flare?"
                  : activeSelected && inbox.data
                    ? "You can't message this person yet"
                    : "Private by design"}
            </h2>
            <p>
              {tab === "rooms"
                ? "Any TNGO member can join an event room and read along, so treat it as public."
                : flareLink
                  ? "Choose a chat or start a new one. The link is ready to send."
                  : activeSelected && inbox.data
                    ? PROBLEMS.MESSAGE_ACCESS_REQUIRED
                    : "Only you and the people in a chat can read it. Not even TNGO can."}
            </p>
          </div>
        )}
        {error && !activeDialog && (
          <p className="sx-messageNotice" role="alert">
            {error}
          </p>
        )}
      </section>
      {(activeDialog === "chat" || activeDialog === "group") && (
        <NewChat
          group={activeDialog === "group"}
          contacts={contacts}
          inboxState={<DataState data={inbox.data} error={inbox.error} retry={inbox.reload} />}
          busy={busy}
          error={error}
          close={() => {
            setDialog(null);
            setError("");
          }}
          choose={(contact) => {
            open(contact.id);
            setTab("chats");
            setDraft({ peer: contact });
          }}
          createGroup={(name, members) =>
            void act(async () => {
              const created = await withChat((client) =>
                client.create(name, "squad", members, null),
              );
              setTab("chats");
              open(created.id);
            })
          }
        />
      )}
      {activeDialog === "details" && chat && (
        <ChatDetailsDialog
          me={me}
          chat={chat}
          contacts={contacts}
          busy={busy}
          error={error}
          act={act}
          left={() => open("")}
          close={() => {
            setDialog(null);
            setError("");
          }}
        />
      )}
      {activeDialog === "security" && (
        <SecurityDialog
          phase={session.phase}
          here={session.device}
          devices={session.devices}
          busy={busy}
          error={error}
          act={act}
          reset={() => open("")}
          close={() => {
            setDialog(null);
            setError("");
          }}
        />
      )}
    </section>
  );
}

function NotReady({
  phase,
  code,
  openSecurity,
}: {
  phase: string;
  code: string;
  openSecurity: () => void;
}) {
  const text = {
    revoked: [
      "Messages is switched off in this browser",
      "Someone signed in to your account switched this browser off from another device. You can start again here as a new device.",
    ],
    unavailable: [
      "Messages isn't available",
      "Messages is switched off right now. Try again later.",
    ],
    failed: ["Messages couldn't start", PROBLEMS[code] ?? "Check your connection and try again."],
  }[phase] ?? ["Opening your messages", "Unlocking them on this device."];
  return (
    <div className="sx-messageEmpty">
      <MessageLock />
      <h2>{text[0]}</h2>
      <p role="status">{text[1]}</p>
      {phase === "failed" && (
        <button type="button" className="sx-messageButton" onClick={() => void startChat()}>
          Try again
        </button>
      )}
      {(phase === "revoked" || code === "CHAT_STORAGE_INVALID") && (
        <button type="button" className="sx-messageButton" onClick={openSecurity}>
          Security and devices
        </button>
      )}
    </div>
  );
}

function EventRooms({
  rooms,
  joined,
  matches,
  disabled,
  enter,
}: {
  rooms: Rooms | null;
  joined: ChatSummary[];
  matches: (value: string) => boolean;
  disabled: boolean;
  enter: (eventId: string, roomId: string | null, name: string) => void;
}) {
  if (!rooms) return null;
  const open = rooms.events.filter(
    (event) => !joined.some((chat) => chat.eventId === event.id && chat.state !== "closed"),
  );
  return (
    <>
      {open
        .filter((event) => matches(event.name))
        .map((event) => {
          const room = rooms.rooms.find((known) => known.eventId === event.id);
          return (
            <div key={event.id} className="sx-messageRoom">
              <strong>{event.name}</strong>
              <button
                type="button"
                className="sx-messageButton"
                disabled={disabled}
                aria-label={(room ? "Join " : "Open the room for ") + event.name}
                onClick={() => enter(event.id, room?.id ?? null, event.name.slice(0, 80))}
              >
                {room ? "Join" : "Open room"}
              </button>
            </div>
          );
        })}
      {!rooms.events.length && <p className="sx-messageQuiet">There are no events yet.</p>}
    </>
  );
}

function Conversation({
  me,
  chat,
  peer,
  version,
  offline,
  prefill,
  onSent,
  started,
  back,
  details,
}: {
  me: SocialProfile;
  chat?: ChatSummary;
  peer?: Peer;
  version: number;
  offline: boolean;
  prefill: string;
  onSent: () => void;
  started: (id: string) => void;
  back: () => void;
  details: () => void;
}) {
  const [items, setItems] = useState<ChatItem[]>([]),
    [more, setMore] = useState(false),
    [pages, setPages] = useState(1);
  const [body, setBody] = useState(prefill),
    [timer, setTimer] = useState<ChatTimer>("off"),
    [sending, setSending] = useState(false),
    [error, setError] = useState("");
  const [report, setReport] = useState<ChatItem | null>(null);
  const stream = useRef<HTMLDivElement>(null),
    atEnd = useRef(true);
  const id = chat?.id;
  useEffect(() => {
    if (!id) return;
    let active = true;
    void readChat(id, pages)
      .then((history) => {
        if (!active || !history) return;
        setItems(history.items);
        setMore(history.more);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [id, pages, version]);
  useEffect(() => {
    if (atEnd.current) stream.current?.scrollTo({ top: stream.current.scrollHeight });
  }, [items]);
  const title = chat ? chatTitle(chat, me.id) : (peer?.name ?? "");
  const nameOf = (profile: string) =>
    chat?.members.find((member) => member.id === profile)?.name ?? "Former member";
  const waiting = chat?.state === "waiting" && chat.kind !== "public";
  const blocked = chat && ["confirm", "closed", "joining"].includes(chat.state);

  const send = async () => {
    const text = body.trim();
    if (!text || sending || blocked) return;
    setSending(true);
    setError("");
    atEnd.current = true;
    try {
      const target =
        id ?? (await withChat((client) => client.create("Direct chat", "dm", [peer!.id], null))).id;
      await withChat((client) => client.write(target, text, timer));
      setBody("");
      onSent();
      // From here the message is safely in line. Sending goes on by itself.
      void syncChat();
      if (!id) started(target);
    } catch (failure) {
      setError(problem(failure));
    } finally {
      setSending(false);
    }
  };

  return (
    <>
      <header className="sx-messageHeader">
        <button
          type="button"
          className="sx-messageButton sx-messageBack"
          onClick={back}
          aria-label="Back to conversations"
        >
          <Icon size={18}>
            <path d="M15 5l-7 7 7 7" />
          </Icon>
        </button>
        <div className="sx-messageHeading">
          <h2>{title}</h2>
          <div className="sx-messageBadges">
            <span className="sx-messageBadge">
              {chat?.kind === "public" ? (
                "Public room · any member can join"
              ) : (
                <>
                  <MessageLock /> End-to-end encrypted
                </>
              )}
            </span>
            {chat && chat.kind !== "dm" && (
              <span className="sx-messageBadge">
                {chat.members.length === 1 ? "1 member" : chat.members.length + " members"}
              </span>
            )}
            {chat?.kind === "dm" && chat.verified.some((who) => who !== me.id) && (
              <span className="sx-messageBadge">Verified</span>
            )}
          </div>
        </div>
        {chat && (
          <button type="button" className="sx-messageButton" onClick={details}>
            Details
          </button>
        )}
      </header>
      <div
        className="sx-messageStream"
        role="log"
        aria-label={"Messages with " + title}
        aria-live="polite"
        ref={stream}
        onScroll={(event) => {
          const box = event.currentTarget;
          atEnd.current = box.scrollHeight - box.scrollTop - box.clientHeight < 80;
        }}
      >
        {more && (
          <button
            type="button"
            className="sx-messageButton sx-messageEarlier"
            onClick={() => {
              atEnd.current = false;
              setPages((count) => count + 1);
            }}
          >
            Earlier messages
          </button>
        )}
        {items.map((item, index) => {
          const own = item.profile === me.id,
            newDay = !index || dayOf(items[index - 1].at) !== dayOf(item.at);
          return (
            <div key={item.id} className="sx-messageItem">
              {newDay && <p className="sx-messageDay">{dayOf(item.at)}</p>}
              {item.kind === "notice" ? (
                <p className="sx-messageDay">{item.body}</p>
              ) : (
                <article className="sx-messageBubble" data-sent={own}>
                  {!own && chat?.kind !== "dm" && <strong>{nameOf(item.profile)}</strong>}
                  <MessageText body={item.body} />
                  <footer>
                    <time dateTime={new Date(item.at).toISOString()}>{timeOf(item.at)}</time>
                    {item.expiresAt !== null && <span>Disappears {dayOf(item.expiresAt)}</span>}
                    {own ? (
                      <span>{chat && statusText(item, chat, me.id)}</span>
                    ) : (
                      <button type="button" onClick={() => setReport(item)}>
                        Report
                      </button>
                    )}
                  </footer>
                </article>
              )}
            </div>
          );
        })}
        {!items.length && (
          <p className="sx-messageDay">
            {chat?.kind === "public"
              ? "You see messages from the moment you join."
              : "Messages here are sealed on your device and opened only on theirs."}
          </p>
        )}
      </div>
      {chat?.state === "confirm" && <NewDevice chat={chat} review={details} />}
      {chat?.state === "closed" ? (
        <p className="sx-messageNotice">This chat has ended. You can still read it here.</p>
      ) : (
        <form
          className="sx-messageComposer"
          onSubmit={(event) => {
            event.preventDefault();
            void send();
          }}
        >
          {offline && (
            <p role="status">You&apos;re offline. Messages go out as soon as you&apos;re back.</p>
          )}
          {chat?.state === "joining" && (
            <p role="status">
              This device is being added. It works as soon as someone in the chat is online.
            </p>
          )}
          {waiting && !offline && (
            <p role="status">
              {chat.kind === "dm" ? title + " hasn't" : "Nobody else has"} opened Messages yet. What
              you write is kept here and sent when they do.
            </p>
          )}
          <label className="sx-messageField">
            <span className="sx-srOnly">Message</span>
            <textarea
              aria-label="Message"
              placeholder={"Message " + title}
              value={body}
              maxLength={CHAT_BODY_LIMIT}
              rows={2}
              onChange={(event) => setBody(event.target.value)}
              onKeyDown={(event) => {
                if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing)
                  return;
                event.preventDefault();
                void send();
              }}
              disabled={blocked}
            />
          </label>
          <div className="sx-messageComposerFoot">
            <label className="sx-messageTimer">
              Disappears
              <select
                aria-label="Disappearing messages"
                value={timer}
                onChange={(event) => setTimer(event.target.value as ChatTimer)}
              >
                <option value="off">Never</option>
                <option value="24h">After 24 hours</option>
                <option value="7d">After 7 days</option>
              </select>
            </label>
            <button
              className="sx-messageButton"
              data-primary="true"
              type="submit"
              disabled={sending || blocked || !body.trim()}
            >
              Send
            </button>
          </div>
          {error && <p role="alert">{error}</p>}
        </form>
      )}
      {report && chat && (
        <ReportDialog
          chat={chat}
          item={report}
          name={nameOf(report.profile)}
          close={() => setReport(null)}
        />
      )}
    </>
  );
}
function NewDevice({ chat, review }: { chat: ChatSummary; review: () => void }) {
  const names = chat.members
    .filter((member) => chat.changed.includes(member.id))
    .map((member) => member.name);
  return (
    <div className="sx-messageNotice sx-messageAlert" role="alert">
      <p>
        <strong>{names.join(" and ")}</strong> {names.length > 1 ? "are" : "is"} using a new device.
        You compared safety codes before, so check that it really is them.
      </p>
      <button type="button" className="sx-messageButton" onClick={review}>
        Check
      </button>
    </div>
  );
}

function NewChat({
  group,
  contacts,
  inboxState,
  busy,
  error,
  close,
  choose,
  createGroup,
}: {
  group: boolean;
  contacts: Peer[];
  inboxState: ReactNode;
  busy: boolean;
  error: string;
  close: () => void;
  choose: (contact: Peer) => void;
  createGroup: (name: string, members: string[]) => void;
}) {
  const [name, setName] = useState(""),
    [members, setMembers] = useState<string[]>([]);
  return (
    <MessageDialog title={group ? "New group" : "New chat"} close={close}>
      {inboxState}
      {group && (
        <label className="sx-messageField">
          Group name
          <input value={name} maxLength={80} onChange={(event) => setName(event.target.value)} />
        </label>
      )}
      {!contacts.length ? (
        <p>{PROBLEMS.MESSAGE_ACCESS_REQUIRED}</p>
      ) : group ? (
        <fieldset className="sx-messageMembers">
          <legend>Members</legend>
          {contacts.map((contact) => (
            <label key={contact.id}>
              <input
                type="checkbox"
                checked={members.includes(contact.id)}
                disabled={!members.includes(contact.id) && members.length >= 25}
                onChange={() =>
                  setMembers((list) =>
                    list.includes(contact.id)
                      ? list.filter((id) => id !== contact.id)
                      : [...list, contact.id],
                  )
                }
              />
              {contact.name}
            </label>
          ))}
        </fieldset>
      ) : (
        <div className="sx-messageList">
          {contacts.map((contact) => (
            <button
              key={contact.id}
              type="button"
              className="sx-messageRow"
              onClick={() => choose(contact)}
            >
              <Avatar name={contact.name} />
              <span>
                <strong>{contact.name}</strong>
              </span>
            </button>
          ))}
        </div>
      )}
      {group && (
        <button
          type="button"
          className="sx-messageButton"
          data-primary="true"
          disabled={busy || !members.length || !name.trim()}
          onClick={() => createGroup(name.trim(), members)}
        >
          Create group
        </button>
      )}
      {error && <p role="alert">{error}</p>}
    </MessageDialog>
  );
}

type DialogProps = {
  busy: boolean;
  error: string;
  act: (action: () => Promise<void>) => Promise<void>;
  close: () => void;
};

function SafetyCode({
  chat,
  member,
  busy,
  act,
}: { chat: ChatSummary; member: { id: string; name: string } } & Pick<
  DialogProps,
  "busy" | "act"
>) {
  const [code, setCode] = useState("");
  const verified = chat.verified.includes(member.id),
    changed = chat.changed.includes(member.id);
  if (!code)
    return (
      <>
        <span className="sx-messageBadge">
          {verified ? "Verified" : changed ? "New device" : ""}
        </span>
        <button
          type="button"
          className="sx-messageButton"
          disabled={busy || chat.state === "waiting" || chat.state === "joining"}
          onClick={() =>
            void act(async () =>
              setCode(await withChat((client) => client.safetyCode(chat.id, member.id))),
            )
          }
        >
          Compare safety code
        </button>
        {changed && (
          <button
            type="button"
            className="sx-messageButton"
            disabled={busy}
            onClick={() => void act(() => withChat((client) => client.accept(member.id)))}
          >
            Continue without comparing
          </button>
        )}
      </>
    );
  return (
    <div className="sx-messageVerification">
      <p>
        Read this out to {member.name} in person or on a call. They find theirs under Details in
        this chat. If both are the same, nobody is in between.
      </p>
      <code>{code}</code>
      <div className="sx-messageActions">
        <button
          type="button"
          className="sx-messageButton"
          data-primary="true"
          disabled={busy}
          onClick={() =>
            void act(async () => {
              await withChat((client) => client.verify(chat.id, member.id, code));
              setCode("");
            })
          }
        >
          They match
        </button>
        <button type="button" className="sx-messageButton" onClick={() => setCode("")}>
          Not now
        </button>
      </div>
    </div>
  );
}

function ChatDetailsDialog({
  me,
  chat,
  contacts,
  left,
  busy,
  error,
  act,
  close,
}: { me: SocialProfile; chat: ChatSummary; contacts: Peer[]; left: () => void } & DialogProps) {
  const [adding, setAdding] = useState("");
  const mine = chat.owner === me.id && (chat.kind === "squad" || chat.kind === "team");
  const others = chat.members.filter((member) => member.id !== me.id);
  const available = contacts.filter(
    (contact) => !chat.members.some((member) => member.id === contact.id),
  );
  const ends = chat.kind === "dm" || (chat.owner === me.id && chat.kind !== "public");
  const leaving = chat.kind === "dm" ? "Delete chat" : ends ? "End group" : "Leave";
  const active = chat.state !== "closed";
  return (
    <MessageDialog title={chatTitle(chat, me.id)} close={close}>
      <p>
        {chat.kind === "public"
          ? "Any TNGO member can join this room and read what is written from then on."
          : "Only the people in this chat can read it. TNGO sees who is in it and when messages are sent, never what they say."}
      </p>
      {active && mine && !!available.length && (
        <div className="sx-messageMember">
          <label className="sx-messageField">
            Add someone
            <select value={adding} onChange={(event) => setAdding(event.target.value)}>
              <option value="">Choose a contact</option>
              {available.map((contact) => (
                <option key={contact.id} value={contact.id}>
                  {contact.name}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            className="sx-messageButton"
            disabled={busy || !adding}
            onClick={() =>
              void act(async () => {
                await withChat((client) => client.add(chat.id, adding));
                setAdding("");
              })
            }
          >
            Add
          </button>
        </div>
      )}
      {others.map((member) => (
        <section key={member.id} className="sx-messageMember" aria-label={member.name}>
          <Link href={"/social/profiles/" + member.id}>{member.name}</Link>
          {active && chat.kind !== "public" && (
            <SafetyCode chat={chat} member={member} busy={busy} act={act} />
          )}
          <ReportButton variant="menu" type="profile" id={member.id} />
          {active && mine && (
            <button
              type="button"
              className="sx-messageButton"
              disabled={busy}
              aria-label={"Remove " + member.name}
              onClick={() =>
                void act(async () => {
                  await withChat((client) => client.remove(chat.id, member.id));
                })
              }
            >
              Remove
            </button>
          )}
          <button
            type="button"
            className="sx-messageButton"
            disabled={busy}
            aria-label={"Block " + member.name}
            onClick={() =>
              void act(async () => {
                if (!window.confirm(`Block ${member.name}? Your chats together will end.`)) return;
                await socialApi("profiles/" + member.id + "/block", { on: true });
                await syncChat();
                left();
              })
            }
          >
            Block
          </button>
        </section>
      ))}
      {active && (
        <button
          type="button"
          className="sx-messageButton"
          disabled={busy}
          onClick={() =>
            void act(async () => {
              if (
                !window.confirm(
                  ends
                    ? "This ends the chat for everyone in it. Messages already received stay on their devices."
                    : "Leave this chat? You won't receive its messages any more.",
                )
              )
                return;
              await withChat((client) => client.leave(chat.id));
              left();
            })
          }
        >
          {leaving}
        </button>
      )}
      {error && <p role="alert">{error}</p>}
    </MessageDialog>
  );
}

function SecurityDialog({
  phase,
  here,
  devices,
  reset,
  busy,
  error,
  act,
  close,
}: {
  phase: string;
  here: string;
  devices: { id: string; label: string; createdAt: number; seenAt: number }[];
  reset: () => void;
} & DialogProps) {
  return (
    <MessageDialog title="Security and devices" close={close}>
      <p>
        Messages are locked on your device and opened only on the devices of the people you write
        to. The locks are built to hold against quantum computers too.{" "}
        <Link href="/social/security">How it works</Link>
      </p>
      <section>
        <h3>Your devices</h3>
        <p>Each one receives your messages from the moment it is added.</p>
        {devices.map((device) => (
          <div key={device.id} className="sx-messageMember">
            <span className="sx-messageDevice">
              <strong>{device.label || "Device"}</strong>
              <small>
                {device.id === here ? "This browser" : "Last used " + dayOf(device.seenAt)}
              </small>
            </span>
            <button
              type="button"
              className="sx-messageButton"
              disabled={busy}
              aria-label={"Switch off " + (device.label || "device")}
              onClick={() =>
                void act(async () => {
                  if (
                    !window.confirm(
                      device.id === here
                        ? "Switch off Messages in this browser? It stops receiving messages."
                        : "Switch off this device? It stops receiving messages at once.",
                    )
                  )
                    return;
                  await withChat((client) => client.revoke(device.id));
                  await syncChat();
                })
              }
            >
              Switch off
            </button>
          </div>
        ))}
        {!devices.length && <p>No devices to show yet.</p>}
      </section>
      <section>
        <h3>Start again in this browser</h3>
        <p>
          Erases the messages and keys saved here and adds this browser as a new device. Your other
          devices keep theirs. This can&apos;t be undone.
        </p>
        <button
          type="button"
          className="sx-messageButton"
          disabled={busy || phase === "starting"}
          onClick={() =>
            void act(async () => {
              if (!window.confirm("Erase the messages saved in this browser?")) return;
              await resetChat();
              reset();
            })
          }
        >
          Erase and start again
        </button>
      </section>
      {error && <p role="alert">{error}</p>}
    </MessageDialog>
  );
}

function ReportDialog({
  chat,
  item,
  name,
  close,
}: {
  chat: ChatSummary;
  item: ChatItem;
  name: string;
  close: () => void;
}) {
  const [reason, setReason] = useState<string>(REPORT_REASONS[0]),
    [note, setNote] = useState(""),
    [consent, setConsent] = useState(false),
    [status, setStatus] = useState(""),
    [busy, setBusy] = useState(false);
  const excerpt = item.body.slice(0, 1200);
  return (
    <MessageDialog title="Report message" close={close}>
      <p>
        Only this message from <strong>{name}</strong> and your note go to TNGO. The rest of the
        chat stays private.
      </p>
      <blockquote className="sx-messageNotice">{excerpt}</blockquote>
      {status === "sent" ? (
        <p role="status">Reported. Thank you, we will look at it.</p>
      ) : (
        <form
          className="sx-messageReport"
          onSubmit={async (event) => {
            event.preventDefault();
            if (!consent || busy) return;
            setBusy(true);
            setStatus("");
            try {
              await socialApi("reports", {
                targetType: "encrypted_message",
                targetId: item.profile,
                groupId: chat.id,
                messageId: item.id,
                reason,
                excerpt,
                details: note,
                consent: true,
              });
              setStatus("sent");
            } catch (failure) {
              setStatus(problem(failure));
            } finally {
              setBusy(false);
            }
          }}
        >
          <label className="sx-messageField">
            Reason
            <select
              aria-label="Report reason"
              value={reason}
              onChange={(event) => setReason(event.target.value)}
            >
              {REPORT_REASONS.map((value) => (
                <option key={value} value={value}>
                  {value}
                </option>
              ))}
            </select>
          </label>
          <label className="sx-messageField">
            Note (optional)
            <textarea
              value={note}
              maxLength={500}
              rows={2}
              onChange={(event) => setNote(event.target.value)}
            />
          </label>
          <label className="sx-messageConsent">
            <input
              type="checkbox"
              checked={consent}
              onChange={(event) => setConsent(event.target.checked)}
            />
            Share this message with TNGO
          </label>
          <button
            type="submit"
            className="sx-messageButton"
            data-primary="true"
            disabled={busy || !consent}
          >
            Send report
          </button>
          {status && <p role="alert">{status}</p>}
        </form>
      )}
    </MessageDialog>
  );
}
