"use client";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  createDevice,
  createE2eeSession,
  decryptLocal,
  encryptLocal,
  fingerprint,
  randomBytes,
  type AccountE2eeState,
  type DeviceSecrets,
  type E2eeAccountStore,
  type GroupMetadata,
} from "../../mobile/src/e2ee-crypto";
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
    <>
      <EncryptedWebMessages key={me.id} contacts={contacts} />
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
                      if (
                        !previous ||
                        previous.body !== body.trim() ||
                        previous.flareId !== flareId
                      )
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
                        <button
                          type="button"
                          className="sx-textBtn"
                          onClick={() => setFlareId(null)}
                        >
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
    </>
  );
}

/** Browser profile storage, not hardware-backed storage. A non-extractable
 * WebCrypto wrapping key protects serialized software keys in IndexedDB; any
 * script trusted by this origin can use it. Clearing browser data loses history.
 * Web Locks are required to serialize account state across tabs. */
async function browserE2eeStore(
  accountId: string,
): Promise<{ device: DeviceSecrets; store: E2eeAccountStore }> {
  if (!navigator.locks || !crypto.subtle || !window.indexedDB)
    throw new Error("E2EE_BROWSER_STORAGE_REQUIRED");
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open("tngo-e2ee-v1", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("accounts");
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(new Error("E2EE_STORAGE_UNAVAILABLE"));
  });
  type Row = {
    key: CryptoKey;
    nonce: Uint8Array<ArrayBuffer>;
    secrets: ArrayBuffer;
    history: string;
  };
  const read = () =>
    new Promise<Row | undefined>((resolve, reject) => {
      const tx = db.transaction("accounts", "readonly"),
        r = tx.objectStore("accounts").get(accountId);
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(new Error("E2EE_STORAGE_UNAVAILABLE"));
    });
  const write = (row: Row) =>
    new Promise<void>((resolve, reject) => {
      const tx = db.transaction("accounts", "readwrite");
      tx.objectStore("accounts").put(row, accountId);
      tx.oncomplete = () => resolve();
      tx.onabort = tx.onerror = () => reject(new Error("E2EE_STORAGE_UNAVAILABLE"));
    });
  const hex = (data: Uint8Array) =>
    Array.from(data, (b) => b.toString(16).padStart(2, "0")).join("");
  const label = new TextEncoder().encode(accountId),
    lock = "tngo-e2ee:" + accountId;
  const row = await navigator.locks.request(lock, async () => {
    const existing = await read();
    if (existing) return existing;
    const device = createDevice(accountId, hex(randomBytes(16))),
      localKey = hex(randomBytes(32));
    const key = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, [
      "encrypt",
      "decrypt",
    ]);
    const nonce = crypto.getRandomValues(new Uint8Array(12));
    const secrets = await crypto.subtle.encrypt(
      { name: "AES-GCM", iv: nonce, additionalData: label },
      key,
      new TextEncoder().encode(JSON.stringify({ device, localKey })),
    );
    const history = encryptLocal(
      localKey,
      accountId,
      JSON.stringify({
        version: 1,
        history: [],
        pins: {},
        encryptedConversations: [],
        protocolState: {},
      }),
    );
    const created = { key, nonce, secrets, history };
    await write(created);
    return created;
  });
  const open = async (value: Row) =>
    JSON.parse(
      new TextDecoder().decode(
        await crypto.subtle.decrypt(
          { name: "AES-GCM", iv: value.nonce, additionalData: label },
          value.key,
          value.secrets,
        ),
      ),
    ) as { device: DeviceSecrets; localKey: string };
  const secrets = await open(row);
  if (secrets.device.bundle.accountId !== accountId) throw new Error("E2EE_ACCOUNT_MISMATCH");
  const store: E2eeAccountStore = {
    exclusive: async (action) => await navigator.locks.request(lock + ":session", action),
    async read(now = Date.now()) {
      return await store.update((s) => s, now);
    },
    async update(change, now = Date.now()) {
      return await navigator.locks.request(lock, async () => {
        const current = await read();
        if (!current) throw new Error("E2EE_KEYS_LOST");
        const secret = await open(current);
        if (secret.device.bundle.deviceId !== secrets.device.bundle.deviceId)
          throw new Error("E2EE_DEVICE_CHANGED");
        const state = JSON.parse(
          decryptLocal(secret.localKey, accountId, current.history),
        ) as AccountE2eeState;
        if (state.version !== 1 || !Array.isArray(state.history))
          throw new Error("E2EE_STORAGE_INVALID");
        const encrypted = [...state.encryptedConversations];
        state.history = state.history.filter((m) => m.expiresAt === null || m.expiresAt > now);
        const next = change(state);
        if (encrypted.some((id) => !next.encryptedConversations.includes(id)))
          throw new Error("E2EE_DOWNGRADE_FORBIDDEN");
        const text = JSON.stringify(next);
        if (next.history.length > 1000 || text.length > 1024 * 1024)
          throw new Error("E2EE_HISTORY_LIMIT");
        await write({ ...current, history: encryptLocal(secret.localKey, accountId, text) });
        return structuredClone(next);
      });
    },
  };
  return { device: secrets.device, store };
}
async function clearBrowserE2eeData(accountId: string) {
  await navigator.locks.request("tngo-e2ee:" + accountId, async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const r = indexedDB.open("tngo-e2ee-v1", 1);
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(new Error("E2EE_STORAGE_UNAVAILABLE"));
    });
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction("accounts", "readwrite");
        tx.objectStore("accounts").delete(accountId);
        tx.oncomplete = () => resolve();
        tx.onerror = tx.onabort = () => reject(new Error("E2EE_STORAGE_UNAVAILABLE"));
      });
    } finally {
      db.close();
    }
  });
}
function EncryptedWebMessages({ contacts }: { contacts: Peer[] }) {
  const capability = useSocialData("e2ee");
  const [session, setSession] = useState<ReturnType<typeof createE2eeSession> | null>(null),
    [storage, setStorage] = useState<E2eeAccountStore | null>(null),
    [device, setDevice] = useState<DeviceSecrets | null>(null);
  const [groups, setGroups] = useState<GroupMetadata[]>([]),
    [selected, setSelected] = useState("");
  const [ownDevices, setOwnDevices] = useState<
    { device_id: string; revoked_at: number | null; prekey_expires_at: number }[]
  >([]);
  const [directory, setDirectory] = useState<{
    rooms: { id: string; name: string; event_id: string }[];
    events: { id: string; name: string }[];
  }>({ rooms: [], events: [] });
  const [state, setState] = useState<AccountE2eeState | null>(null),
    [name, setName] = useState(""),
    [members, setMembers] = useState<string[]>([]),
    [event, setEvent] = useState("");
  const [body, setBody] = useState(""),
    [disappear, setDisappear] = useState(false),
    [confirmation, setConfirmation] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const alive = useRef(true),
    inFlight = useRef(false),
    abort = useRef(new AbortController());
  useEffect(() => {
    alive.current = true;
    const controller = new AbortController();
    abort.current = controller;
    return () => {
      alive.current = false;
      controller.abort();
    };
  }, []);
  useEffect(() => () => session?.close(), [session]);
  const sync = useCallback(async () => {
    if (!session || inFlight.current || document.visibilityState !== "visible") return;
    inFlight.current = true;
    try {
      const rows = await session.groups(),
        data = await session.poll(),
        rooms = await session.rooms(),
        devices = await session.devices();
      if (alive.current) {
        setGroups(rows);
        setDirectory(rooms);
        setOwnDevices(devices);
        setState(data);
      }
    } catch {
      if (alive.current)
        setError(
          "Encrypted sync could not finish. Keep recipients online and retry. No legacy fallback was used.",
        );
    } finally {
      inFlight.current = false;
    }
  }, [session]);
  useEffect(() => {
    if (!session) return;
    const timer = setInterval(() => void sync(), 4000);
    const visibility = () => {
      if (document.visibilityState === "visible") void sync();
      else setState(null);
    };
    document.addEventListener("visibilitychange", visibility);
    void Promise.resolve().then(sync);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", visibility);
    };
  }, [session, sync]); // session owns this account's poll lifecycle
  const act = async (fn: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await fn();
    } catch {
      if (alive.current)
        setError(
          "Encrypted action failed. Verify fingerprints, membership and connectivity, then retry.",
        );
    } finally {
      if (alive.current) setBusy(false);
    }
  };
  if (capability.data?.enabled !== true || typeof capability.data.accountId !== "string")
    return null;
  const accountId = capability.data.accountId,
    group = groups.find((g) => g.id === selected);
  const controlStyle = {
    display: "block",
    width: "100%",
    minWidth: 0,
    minHeight: 44,
    padding: 10,
    border: "1px solid #66746b",
    borderRadius: 4,
    background: "#fff",
    color: "#111412",
  };
  return (
    <section
      aria-label="Device-encrypted messaging"
      style={{
        gridColumn: "1 / -1",
        minWidth: 0,
        marginBottom: 16,
        padding: 20,
        display: "grid",
        gap: 12,
        background: "#fff",
        color: "#111412",
        border: "1px solid #bac2bc",
      }}
    >
      <h2>Device-encrypted messaging</h2>
      <p>
        Private message bodies are encrypted; group names and membership are visible to the service.
        The relay holds encrypted envelopes in memory for up to 60 seconds. Restarts can lose queued
        messages; offline delivery is not guaranteed. Browser keys belong to this browser profile
        and are not hardware-backed.
      </p>
      {!session ? (
        <button
          className="sx-btn"
          type="button"
          disabled={busy}
          onClick={() =>
            void act(async () => {
              const local = await browserE2eeStore(accountId);
              const client = createE2eeSession(
                local.device,
                local.store,
                (input) =>
                  socialApi("e2ee", input, abort.current.signal) as Promise<
                    Record<string, unknown>
                  >,
              );
              await client.enroll();
              if (!alive.current) {
                client.close();
                return;
              }
              setDevice(local.device);
              setStorage(local.store);
              setSession(client);
            })
          }
        >
          {"Enable in this browser"}
        </button>
      ) : (
        <>
          <p>Your device fingerprint — compare through a trusted channel:</p>
          <code style={{ overflowWrap: "anywhere" }}>{device && fingerprint(device.bundle)}</code>
          {
            <button className="sx-btn" type="button" disabled={busy} onClick={() => void sync()}>
              {"Retry encrypted sync"}
            </button>
          }
          <details>
            <summary>Your other encrypted devices</summary>
            {ownDevices
              .filter((d) => d.device_id !== device?.bundle.deviceId && d.revoked_at === null)
              .map((d) => (
                <p key={d.device_id}>
                  {d.device_id}
                  {
                    <button
                      className="sx-btn"
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        void act(async () => {
                          if (!window.confirm("Revoke this device and rotate keys in its groups?"))
                            return;
                          await session.revoke(d.device_id);
                          await sync();
                        })
                      }
                    >
                      {"Revoke device " + d.device_id}
                    </button>
                  }
                </p>
              ))}
          </details>
          <p>
            Messages are saved locally. Delivery remains unconfirmed until recipient ACK; expired
            sends need a new explicit Send.
          </p>
          <label style={{ display: "grid", gap: 6 }}>
            Encrypted conversation
            <select
              style={controlStyle}
              aria-label="Encrypted conversation"
              value={selected}
              onChange={(e) => setSelected(e.target.value)}
            >
              <option value="">Choose a conversation</option>
              {groups.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
            </select>
          </label>
          <details>
            <summary style={{ cursor: "pointer", minHeight: 44, padding: 10, fontWeight: 700 }}>
              + New Group / Event rooms
            </summary>
            <div style={{ display: "grid", gap: 12, paddingTop: 12 }}>
              <label style={{ display: "grid", gap: 6 }}>
                Group name
                <input
                  style={controlStyle}
                  value={name}
                  maxLength={80}
                  onChange={(e) => setName(e.target.value)}
                />
              </label>
              <fieldset
                style={{
                  minWidth: 0,
                  border: "1px solid #66746b",
                  padding: 12,
                  display: "grid",
                  gap: 10,
                }}
              >
                <legend>Members</legend>
                {contacts.map((c) => (
                  <label
                    key={c.id}
                    style={{ display: "flex", alignItems: "center", gap: 10, minHeight: 44 }}
                  >
                    <input
                      type="checkbox"
                      checked={members.includes(c.id)}
                      onChange={() =>
                        setMembers((v) =>
                          v.includes(c.id) ? v.filter((id) => id !== c.id) : [...v, c.id],
                        )
                      }
                    />
                    {c.name}
                  </label>
                ))}
              </fieldset>
              <label style={{ display: "grid", gap: 6 }}>
                Event (optional for private groups)
                <select
                  style={controlStyle}
                  aria-label="Event (optional for private groups)"
                  value={event}
                  onChange={(e) => setEvent(e.target.value)}
                >
                  <option value="">No event</option>
                  {directory.events.map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.name}
                    </option>
                  ))}
                </select>
              </label>
              <h3>Public Event Match Rooms</h3>
              <p>
                Not private. Any signed-in member can join or rejoin. No server history is
                available.
              </p>
              {directory.rooms.map((room) => (
                <span key={room.id}>
                  {
                    <button
                      className="sx-btn"
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        void act(async () => {
                          const g = await session.join(room.id);
                          setGroups(await session.groups());
                          setSelected(g.id);
                        })
                      }
                    >
                      {"Join " + room.name}
                    </button>
                  }
                </span>
              ))}
              {
                <button
                  className="sx-btn"
                  type="button"
                  disabled={busy || !event}
                  onClick={() =>
                    void act(async () => {
                      const g = await session.create(
                        directory.events.find((e) => e.id === event)?.name.slice(0, 80) ??
                          "Event room",
                        "public",
                        [],
                        event,
                      );
                      setGroups(await session.groups());
                      setDirectory(await session.rooms());
                      setSelected(g.id);
                    })
                  }
                >
                  {"Create public event room"}
                </button>
              }
              {
                <button
                  className="sx-btn"
                  type="button"
                  disabled={busy || !name.trim() || !members.length}
                  onClick={() =>
                    void act(async () => {
                      const g = await session.create(name, "squad", members, event.trim() || null);
                      setGroups(await session.groups());
                      setSelected(g.id);
                      setMembers([]);
                      setName("");
                    })
                  }
                >
                  {"Create encrypted group"}
                </button>
              }
              {
                <button
                  className="sx-btn"
                  type="button"
                  disabled={busy || !name.trim() || !members.length}
                  onClick={() =>
                    void act(async () => {
                      const g = await session.create(name, "team", members, event || null);
                      setGroups(await session.groups());
                      setSelected(g.id);
                    })
                  }
                >
                  {"Create encrypted team"}
                </button>
              }
              {members.length === 1 && (
                <button
                  className="sx-btn"
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    void act(async () => {
                      const g = await session.create(
                        contacts.find((c) => c.id === members[0])?.name ?? "Direct message",
                        "dm",
                        members,
                        null,
                      );
                      setGroups(await session.groups());
                      setSelected(g.id);
                    })
                  }
                >
                  {"Start encrypted DM"}
                </button>
              )}
            </div>
          </details>
          {group && (
            <>
              <h3>
                {group.name} · {group.kind === "public" ? "public room" : "encrypted"}
              </h3>
              {group.event_id && <p>Event: {group.event_id}</p>}
              <p>
                Compare every device fingerprint before sending. Changes to membership or devices
                rotate sender keys.
              </p>
              {group.kind === "public" && (
                <p>This room is not private. Device identities are not verified out of band.</p>
              )}
              {(group.kind === "public" ? [] : group.devices)
                .filter((d) => d.deviceId !== device?.bundle.deviceId)
                .map((d) => (
                  <fieldset
                    style={{
                      minWidth: 0,
                      border: "1px solid #66746b",
                      padding: 12,
                      display: "grid",
                      gap: 10,
                    }}
                    key={d.deviceId}
                  >
                    <legend>
                      {group.members.find((m) => m.id === d.profileId)?.name ?? "Member"} ·{" "}
                      {d.deviceId}
                    </legend>
                    <code style={{ overflowWrap: "anywhere" }}>{fingerprint(d)}</code>
                    <label style={{ display: "grid", gap: 6 }}>
                      Compared fingerprint
                      <input
                        style={controlStyle}
                        maxLength={64}
                        autoComplete="off"
                        value={confirmation}
                        onChange={(e) => setConfirmation(e.target.value)}
                      />
                    </label>
                    {
                      <button
                        className="sx-btn"
                        type="button"
                        disabled={busy || state?.pins[d.deviceId] === fingerprint(d)}
                        onClick={() =>
                          void act(async () => {
                            await session.pin(d, confirmation.trim());
                            if (storage) setState(await storage.read());
                            setConfirmation("");
                          })
                        }
                      >
                        {state?.pins[d.deviceId] === fingerprint(d)
                          ? "Device verified"
                          : "Confirm compared fingerprint"}
                      </button>
                    }
                  </fieldset>
                ))}
              {group.members
                .filter(
                  (m) =>
                    m.id !== group.owner_profile_id &&
                    group.devices.some(
                      (d) =>
                        d.deviceId === device?.bundle.deviceId &&
                        d.profileId === group.owner_profile_id,
                    ),
                )
                .map((m) => (
                  <span key={m.id}>
                    {
                      <button
                        className="sx-btn"
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          void act(async () => {
                            await session.remove(group.id, m.id);
                            await sync();
                          })
                        }
                      >
                        {"Remove " + m.name}
                      </button>
                    }
                  </span>
                ))}
              <div aria-live="polite">
                {state?.history
                  .filter((m) => m.conversationId === group.id)
                  .map((m) => (
                    <p key={m.senderDeviceId + ":" + m.id}>{m.body}</p>
                  ))}
              </div>
              <label style={{ display: "grid", gap: 6 }}>
                <input
                  type="checkbox"
                  checked={disappear}
                  onChange={(e) => setDisappear(e.target.checked)}
                />
                Disappear from local history after 24 hours
              </label>
              <label style={{ display: "grid", gap: 6 }}>
                Encrypted message
                <textarea
                  style={{ ...controlStyle, minHeight: 88 }}
                  value={body}
                  maxLength={2000}
                  onChange={(e) => setBody(e.target.value)}
                />
              </label>
              {
                <button
                  className="sx-btn"
                  type="button"
                  disabled={busy || !body.trim()}
                  onClick={() =>
                    void act(async () => {
                      await session.send(group.id, body, disappear);
                      setBody("");
                      if (storage) setState(await storage.read());
                    })
                  }
                >
                  {"Send encrypted"}
                </button>
              }
            </>
          )}
        </>
      )}
      {session && device && (
        <button
          className="sx-btn"
          type="button"
          disabled={busy}
          onClick={() =>
            void act(async () => {
              if (
                !window.confirm(
                  "Revoke this browser device? It cannot send or receive encrypted messages afterward.",
                )
              )
                return;
              await session.revoke(device.bundle.deviceId);
              session.close();
              setSession(null);
              setDevice(null);
              setState(null);
              setGroups([]);
              setError("Device revoked. Reset local encrypted data before enrolling again.");
            })
          }
        >
          {"Revoke this encrypted device"}
        </button>
      )}
      <p>
        Reset erases this account&apos;s browser keys and history. Other devices retain their
        copies. Revoke the device first while enrolled; revoke lost devices from another enrolled
        device.
      </p>
      {
        <button
          className="sx-btn"
          type="button"
          disabled={busy}
          onClick={() =>
            void act(async () => {
              if (
                !window.confirm(
                  "Erase this account's encrypted keys and history in this browser? This cannot be undone.",
                )
              )
                return;
              session?.close();
              setSession(null);
              setDevice(null);
              setState(null);
              setGroups([]);
              await clearBrowserE2eeData(accountId);
            })
          }
        >
          {"Reset local encrypted data"}
        </button>
      }
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
