"use client";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { useSearchParams } from "next/navigation";
import {
  createDevice,
  createE2eeSession,
  decryptLocal,
  encryptLocal,
  fingerprint,
  randomBytes,
  type AccountE2eeState,
  type CipherEnvelope,
  type DeviceSecrets,
  type DisappearTimer,
  type E2eeAccountStore,
  type GroupMetadata,
  type LocalHistoryItem,
} from "../../lib/domain/e2ee-crypto";
import { REPORT_REASONS, type SocialFlare, type SocialProfile } from "../../lib/domain/social";
import { DataState, socialApi, useSocialData } from "./social-data";
import { Icon, ICONS } from "./social-chrome";
import { Avatar, MoreMenu, ReportButton, SocialEmptyTile, timeAgo, typeLabel } from "./social-ui";

type Peer = { id: string; name: string; type: string };
type Conversation = {
  id: string;
  profile_id: string;
  name: string;
  type: string;
  preview: string;
  unread: number;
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
const MESSAGE_TABS = ["Encrypted Chats", "Event Rooms", "Legacy Archive"] as const;
type MessageTab = (typeof MESSAGE_TABS)[number];
type DeliveryReceipt = { expected: string[]; acknowledged: string[] };
const receiptKey = (message: { conversationId: string; senderDeviceId?: string; id: string }) =>
  [message.conversationId, message.senderDeviceId ?? "", message.id].join(":");

// Receipt evidence comes strictly from recipient relay acknowledgements stored
// locally inside encrypted account state (never written to D1). Removal from the
// outbox due to expiry or membership rotation never marks a message Delivered.
export function encryptedDeliveryStatus(
  message: LocalHistoryItem,
  state: AccountE2eeState | null,
  receipt?: DeliveryReceipt,
  now = Date.now(),
): "Queued" | "Delivered" | "Unconfirmed" {
  const stored = (state?.protocolState?.delivery as Record<string, DeliveryReceipt> | undefined)?.[
    receiptKey(message)
  ];
  const active = receipt ?? stored;
  if (active?.expected.length && active.expected.every((id) => active.acknowledged.includes(id)))
    return "Delivered";
  const outgoing = (state?.protocolState?.outgoing ?? []) as CipherEnvelope[];
  return outgoing.some(
    (e) =>
      e.header.kind === "sender-key" &&
      e.header.conversationId === message.conversationId &&
      e.header.messageId === message.id &&
      e.header.senderDeviceId === message.senderDeviceId &&
      e.header.expiresAt > now,
  )
    ? "Queued"
    : "Unconfirmed";
}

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
export function MessagesScreen({ me, peerId }: { me: SocialProfile; peerId?: string }) {
  const params = useSearchParams();
  return (
    <MessageView
      key={me.id + ":" + (peerId ?? "inbox")}
      me={me}
      peerId={peerId}
      initialFlare={params.get("flare")}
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
  const inbox = useSocialData("messages");
  return (
    <EncryptedWebMessages
      key={me.id}
      me={me}
      peerId={peerId}
      initialFlare={initialFlare}
      contacts={(inbox.data?.contacts ?? []) as Peer[]}
      conversations={(inbox.data?.conversations ?? []) as Conversation[]}
      inboxState={<DataState data={inbox.data} error={inbox.error} retry={inbox.reload} />}
    />
  );
}
function LegacyConversation({ me, peerId }: { me: SocialProfile; peerId?: string }) {
  const [before, setBefore] = useState<number>();
  const history = useSocialData(
    peerId ? "messages/" + peerId + (before ? "?before=" + before : "") : null,
  );
  const [error, setError] = useState("");
  const profile = history.data?.profile as Peer | undefined;
  const messages = (history.data?.items ?? []) as Message[];
  const readThrough = useRef(0),
    latest = messages.at(-1)?.sequence ?? 0;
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
  if (!peerId)
    return (
      <div className="sx-messageEmpty">
        <h2>Legacy Archive</h2>
        <p>Read earlier conversations here. These messages are not end-to-end encrypted.</p>
      </div>
    );
  return (
    <>
      <header className="sx-messageHeader">
        <Link className="sx-messageButton" href="/social/messages">
          Back to messages
        </Link>
        <div>
          <h2>{profile?.name ?? "Legacy Archive"}</h2>
          <span className="sx-messageBadge">Legacy · Not encrypted</span>
        </div>
        {profile && (
          <MoreMenu label="Conversation options">
            <Link className="sx-menuItem" href={"/social/profiles/" + profile.id}>
              View profile
            </Link>
            <ReportButton variant="menu" type="profile" id={profile.id} />
            <button
              type="button"
              className="sx-menuItem"
              onClick={async () => {
                try {
                  await socialApi("messages/" + peerId + "/mute", { muted: !history.data?.muted });
                  history.reload();
                } catch {
                  setError("Conversation settings could not be updated.");
                }
              }}
            >
              {history.data?.muted ? "Unmute" : "Mute"}
            </button>
            <button
              type="button"
              className="sx-menuItem danger"
              onClick={async () => {
                try {
                  await socialApi("profiles/" + peerId + "/block", { on: true });
                  location.assign("/social/messages");
                } catch {
                  setError("This person could not be blocked. Please retry.");
                }
              }}
            >
              Block
            </button>
          </MoreMenu>
        )}
      </header>
      <DataState data={history.data} error={history.error} retry={history.reload} />
      <div className="sx-messageStream" aria-label="Legacy messages">
        {history.data?.next != null && (
          <button
            type="button"
            className="sx-messageButton"
            onClick={() => setBefore(Number(history.data?.next))}
          >
            Earlier messages
          </button>
        )}
        {before && (
          <button type="button" className="sx-messageButton" onClick={() => setBefore(undefined)}>
            Latest messages
          </button>
        )}
        {messages.map((message) => (
          <article
            key={message.id}
            className={"sx-messageBubble " + (message.senderId === me.id ? "sent" : "received")}
            data-sent={message.senderId === me.id}
          >
            {message.body && <p>{message.body}</p>}
            {message.sharedFlare &&
              (message.flare ? (
                <Link className="sx-bubbleFlare" href={"/social/flares/" + message.flare.id}>
                  {message.flare.images[0] ? (
                    <img
                      width="108"
                      height="135"
                      src={"/api/social/images/" + message.flare.images[0].id + "?width=240"}
                      alt={message.flare.images[0].alt}
                    />
                  ) : (
                    <SocialEmptyTile shape="flare" />
                  )}
                  <span>{message.flare.caption || "Flare"}</span>
                </Link>
              ) : (
                <p>Flare unavailable</p>
              ))}
            <footer>
              <time dateTime={message.createdAt}>{timeAgo(message.createdAt)}</time>
              {message.senderId !== me.id && (
                <ReportButton variant="menu" type="message" id={message.id} />
              )}
            </footer>
          </article>
        ))}
        {history.data && !messages.length && <p>No messages in this archive.</p>}
      </div>
      <p className="sx-messageNotice">Read-only archive. Start a new chat in Encrypted Chats.</p>
      {error && (
        <p role="alert" className="sx-messageNotice">
          {error}
        </p>
      )}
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
    request.onblocked = () => reject(new Error("E2EE_STORAGE_BLOCKED"));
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
function EncryptedWebMessages({
  me,
  contacts,
  conversations,
  inboxState,
  peerId,
  initialFlare,
}: {
  me: SocialProfile;
  contacts: Peer[];
  conversations: Conversation[];
  inboxState: ReactNode;
  peerId?: string;
  initialFlare: string | null;
}) {
  const capability = useSocialData("e2ee");
  const enabled = capability.data?.enabled === true;
  const accountId =
    enabled && typeof capability.data?.accountId === "string" ? capability.data.accountId : null;
  const [session, setSession] = useState<ReturnType<typeof createE2eeSession> | null>(null);
  const [storage, setStorage] = useState<E2eeAccountStore | null>(null);
  const [device, setDevice] = useState<DeviceSecrets | null>(null);
  const [state, setState] = useState<AccountE2eeState | null>(null);
  const [groups, setGroups] = useState<GroupMetadata[]>([]);
  const [ownDevices, setOwnDevices] = useState<
    { device_id: string; revoked_at: number | null; prekey_expires_at: number }[]
  >([]);
  const [directory, setDirectory] = useState<{
    rooms: { id: string; name: string; event_id: string }[];
    events: { id: string; name: string }[];
  }>({ rooms: [], events: [] });
  const [selected, setSelected] = useState("");
  const [tab, setTab] = useState<MessageTab>(
    peerId || initialFlare ? "Legacy Archive" : "Encrypted Chats",
  );
  const [search, setSearch] = useState("");
  const [dialog, setDialog] = useState<"security" | "chat" | "group" | null>(null);
  const [name, setName] = useState(""),
    [members, setMembers] = useState<string[]>([]),
    [event, setEvent] = useState("");
  const [body, setBody] = useState(""),
    [disappear, setDisappear] = useState<DisappearTimer>("off");
  const [confirmations, setConfirmations] = useState<Record<string, string>>({});
  const [copiedFingerprint, setCopiedFingerprint] = useState(false);
  const [addMemberId, setAddMemberId] = useState("");
  const [reportTarget, setReportTarget] = useState<{
    groupId: string;
    messageId: string;
    senderId: string;
    senderName: string;
    excerpt: string;
  } | null>(null);
  const [reportReason, setReportReason] = useState<string>("");
  const [reportNote, setReportNote] = useState("");
  const [reportConsent, setReportConsent] = useState(false);
  const [reportStatus, setReportStatus] = useState("");
  const [busy, setBusy] = useState(false),
    [sending, setSending] = useState("");
  const [error, setError] = useState(""),
    [enrollmentError, setEnrollmentError] = useState("");
  const [attempt, setAttempt] = useState(0),
    [stopped, setStopped] = useState(false);
  const receipts = useRef<Record<string, DeliveryReceipt>>({});
  const [deliveryReceipts, setDeliveryReceipts] = useState<Record<string, DeliveryReceipt>>({});
  const [clock, setClock] = useState(0);
  const currentSend = useRef<{ groupId: string; previousIds: Set<string> } | null>(null);
  const alive = useRef(true),
    acting = useRef(false),
    syncing = useRef(false);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  // Initialize only after the server explicitly advertises this capability.
  // The effect owns its request lifecycle, including StrictMode cleanup/account changes.
  useEffect(() => {
    if (!accountId || stopped) return;
    const abort = new AbortController();
    let active = true;
    let client: ReturnType<typeof createE2eeSession> | null = null;
    void (async () => {
      try {
        const local = await browserE2eeStore(accountId);
        if (!active) return;
        client = createE2eeSession(local.device, local.store, async (input) => {
          const envelope =
            input.action === "push"
              ? (input.payload as { envelope?: CipherEnvelope } | undefined)?.envelope
              : undefined;
          let key: string | undefined;
          if (envelope?.header.kind === "sender-key") {
            const h = envelope.header;
            key = receiptKey({
              conversationId: h.conversationId,
              senderDeviceId: h.senderDeviceId,
              id: h.messageId,
            });
            if (
              !receipts.current[key] &&
              currentSend.current?.groupId === h.conversationId &&
              !currentSend.current.previousIds.has(h.messageId)
            ) {
              const snapshot = await local.store.read();
              const outgoing = (snapshot.protocolState.outgoing ?? []) as CipherEnvelope[];
              receipts.current[key] = {
                expected: outgoing
                  .filter(
                    (e) =>
                      e.header.kind === "sender-key" &&
                      e.header.conversationId === h.conversationId &&
                      e.header.messageId === h.messageId &&
                      e.header.senderDeviceId === h.senderDeviceId,
                  )
                  .map((e) => e.header.recipientDeviceId),
                acknowledged: [],
              };
            }
          }
          const response = (await socialApi("e2ee", input, abort.signal)) as Record<
            string,
            unknown
          >;
          if (active && key && envelope && response.status === "acknowledged") {
            const receipt = receipts.current[key];
            if (receipt && !receipt.acknowledged.includes(envelope.header.recipientDeviceId))
              receipt.acknowledged.push(envelope.header.recipientDeviceId);
            setDeliveryReceipts(structuredClone(receipts.current));
          }
          return response;
        });
        await client.enroll();
        const snapshot = await local.store.read();
        if (!active) {
          client.close();
          return;
        }
        setDevice(local.device);
        setStorage(local.store);
        setState(snapshot);
        setClock(Date.now());
        setSession(client);
        setEnrollmentError("");
      } catch {
        client?.close();
        if (active)
          setEnrollmentError(
            "This browser could not set up encrypted messaging. Allow browser storage and retry. Your conversations will not be sent as plaintext.",
          );
      }
    })();
    return () => {
      active = false;
      abort.abort();
      client?.close();
    };
  }, [accountId, attempt, stopped]);

  const sync = useCallback(async () => {
    if (
      !session ||
      !accountId ||
      stopped ||
      syncing.current ||
      document.visibilityState !== "visible"
    )
      return;
    syncing.current = true;
    setClock(Date.now());
    try {
      const rows = await session.groups();
      // Keep verification controls reachable even when incoming envelopes cannot
      // yet be decrypted because the sender's fingerprint has not been compared.
      if (alive.current) setGroups(rows);
      const rooms = await session.rooms();
      const devices = await session.devices();
      if (alive.current) {
        setDirectory(rooms);
        setOwnDevices(devices);
      }
      const data = await session.poll();
      if (alive.current) {
        setState(data);
        setError("");
      }
    } catch {
      if (alive.current)
        setError(
          "Encrypted sync could not finish. Check connectivity and device verification, then retry.",
        );
    } finally {
      syncing.current = false;
    }
  }, [session, accountId, stopped]);
  useEffect(() => {
    if (!session || !accountId || stopped) return;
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
  }, [session, accountId, stopped, sync]);
  const act = async (fn: () => Promise<void>) => {
    if (acting.current) return;
    acting.current = true;
    setBusy(true);
    setError("");
    try {
      await fn();
    } catch {
      if (alive.current)
        setError(
          "Encrypted action failed. Check fingerprints, membership and connectivity before retrying. No plaintext fallback was used.",
        );
    } finally {
      acting.current = false;
      if (alive.current) setBusy(false);
    }
  };
  const ready = !!session && !!accountId && !stopped;
  const group = groups.find((g) => g.id === selected);
  const openGroup = (g: GroupMetadata) => {
    setSelected(g.id);
    setTab(g.kind === "public" ? "Event Rooms" : "Encrypted Chats");
    setBody("");
    setDisappear("off");
    setAddMemberId("");
    setConfirmations({});
  };
  const visibleGroup =
    tab !== "Legacy Archive" && group && (tab === "Event Rooms") === (group.kind === "public")
      ? group
      : undefined;
  const latestPreview = (id: string) =>
    state?.history
      .filter((m) => m.conversationId === id && (m.expiresAt === null || m.expiresAt > clock))
      .at(-1)?.body ?? "No messages on this browser";
  const otherDevices =
    visibleGroup?.devices.filter((d) => d.deviceId !== device?.bundle.deviceId) ?? [];
  const verified =
    !!visibleGroup &&
    (visibleGroup.kind === "public" ||
      (visibleGroup.members.every((m) => visibleGroup.devices.some((d) => d.profileId === m.id)) &&
        otherDevices.every((d) => state?.pins[d.deviceId] === fingerprint(d))));
  const matches = (value: string) => value.toLowerCase().includes(search.toLowerCase());
  const create = (kind: "dm" | "squad" | "public") =>
    void act(async () => {
      if (!session || !ready) return;
      const label =
        kind === "dm"
          ? (contacts.find((c) => c.id === members[0])?.name ?? "Direct message")
          : kind === "public"
            ? (directory.events.find((e) => e.id === event)?.name.slice(0, 80) ?? "Event room")
            : name.trim();
      const created = await session.create(
        label,
        kind,
        kind === "public" ? [] : members,
        kind === "dm" ? null : event || null,
      );
      setGroups(await session.groups());
      setDirectory(await session.rooms());
      openGroup(created);
      setDialog(null);
      setName("");
      setMembers([]);
      setEvent("");
    });
  return (
    <section
      className="sx-messageWorkspace"
      aria-label="Device-encrypted messaging"
      data-conversation={!!visibleGroup || (tab === "Legacy Archive" && !!peerId)}
    >
      <section className="sx-messageRail" aria-label="Conversations">
        <h1>Messages</h1>
        <label className="sx-messageSearch">
          <Icon size={18}>{ICONS.search}</Icon>
          <span className="sx-srOnly">Search conversations</span>
          <input
            type="search"
            placeholder="Search conversations"
            maxLength={100}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </label>
        <div className="sx-messageActions">
          <button
            type="button"
            className="sx-messageButton"
            data-primary="true"
            disabled={!ready || busy}
            onClick={() => {
              setMembers([]);
              setDialog("chat");
            }}
          >
            + New Chat
          </button>
          <button
            type="button"
            className="sx-messageButton"
            disabled={!ready || busy}
            onClick={() => {
              setMembers([]);
              setDialog("group");
            }}
          >
            + New Group
          </button>
        </div>
        <div className="sx-messageTabs" role="group" aria-label="Conversation categories">
          {MESSAGE_TABS.map((item) => (
            <button
              key={item}
              type="button"
              aria-pressed={tab === item}
              onClick={() => {
                setTab(item);
                setSelected("");
                setBody("");
              }}
            >
              {item}
            </button>
          ))}
        </div>
        <div className="sx-messageList">
          {tab === "Legacy Archive" ? (
            <>
              {inboxState}
              {conversations
                .filter((c) => matches(c.name))
                .map((c) => (
                  <Link
                    key={c.id}
                    href={"/social/messages/" + c.profile_id}
                    className="sx-messageRow"
                    aria-current={peerId === c.profile_id ? "page" : undefined}
                  >
                    <Avatar name={c.name} />
                    <span>
                      <strong>{c.name}</strong>
                      <small>{c.preview || typeLabel(c.type)}</small>
                    </span>
                    {c.unread > 0 && (
                      <span className="sx-messageBadge" aria-label={c.unread + " unread"}>
                        {c.unread}
                      </span>
                    )}
                  </Link>
                ))}
              {!conversations.length && <p>No archived conversations.</p>}
            </>
          ) : (
            <>
              {groups
                .filter(
                  (g) =>
                    (tab === "Event Rooms" ? g.kind === "public" : g.kind !== "public") &&
                    matches(g.name),
                )
                .map((g) => (
                  <button
                    type="button"
                    key={g.id}
                    className="sx-messageRow"
                    aria-pressed={visibleGroup?.id === g.id}
                    onClick={() => openGroup(g)}
                  >
                    {g.kind === "public" ? <Icon size={18}>{ICONS.user}</Icon> : <MessageLock />}
                    <span>
                      <strong>{g.name}</strong>
                      <small>{latestPreview(g.id)}</small>
                    </span>
                  </button>
                ))}
              {tab === "Event Rooms" ? (
                <>
                  <p className="sx-messageNotice">
                    Public rooms are not private. Any signed-in member can join. No server history
                    is available.
                  </p>
                  {directory.rooms
                    .filter((r) => !groups.some((g) => g.id === r.id) && matches(r.name))
                    .map((room) => (
                      <button
                        key={room.id}
                        type="button"
                        className="sx-messageButton"
                        disabled={!ready || busy}
                        onClick={() =>
                          void act(async () => {
                            if (!session) return;
                            const joined = await session.join(room.id);
                            setGroups(await session.groups());
                            openGroup(joined);
                          })
                        }
                      >
                        Join {room.name}
                      </button>
                    ))}
                  {!directory.rooms.length && <p>No event rooms available.</p>}
                  {ready && (
                    <label className="sx-messageField">
                      Event
                      <select
                        aria-label="Event"
                        value={event}
                        onChange={(e) => setEvent(e.target.value)}
                      >
                        <option value="">Choose an event</option>
                        {directory.events.map((e) => (
                          <option key={e.id} value={e.id}>
                            {e.name}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                  <button
                    type="button"
                    className="sx-messageButton"
                    disabled={!ready || busy || !event}
                    onClick={() => create("public")}
                  >
                    Create public event room
                  </button>
                </>
              ) : (
                !groups.some((g) => g.kind !== "public" && matches(g.name)) && (
                  <p>
                    {search
                      ? "No conversations match your search."
                      : "Your encrypted chats will appear here."}
                  </p>
                )
              )}
            </>
          )}
        </div>
      </section>
      <section className="sx-messagePane" aria-label="Conversation">
        {tab === "Legacy Archive" ? (
          <>
            <LegacyConversation key={peerId ?? "archive"} me={me} peerId={peerId} />
            {initialFlare && (
              <p className="sx-messageNotice">
                Flare attachments are not supported in encrypted chats yet.
              </p>
            )}
          </>
        ) : (
          <>
            <header className="sx-messageHeader">
              {visibleGroup && (
                <button
                  type="button"
                  className="sx-messageButton sx-messageBack"
                  onClick={() => {
                    setSelected("");
                    setBody("");
                  }}
                >
                  Back to conversations
                </button>
              )}
              <div className="sx-messageHeading">
                <h2>
                  {visibleGroup?.name ??
                    (tab === "Event Rooms" ? "Event Rooms" : "Encrypted Chats")}
                </h2>
                {visibleGroup && (
                  <div className="sx-messageBadges">
                    <span className="sx-messageBadge">
                      {visibleGroup.kind === "public" ? (
                        "Public · Not private"
                      ) : (
                        <>
                          <MessageLock /> End-to-end encrypted
                        </>
                      )}
                    </span>
                    <span className="sx-messageBadge">{visibleGroup.members.length} members</span>
                    {visibleGroup.event_id && (
                      <span className="sx-messageBadge">
                        Event:{" "}
                        {directory.events.find((e) => e.id === visibleGroup.event_id)?.name ??
                          visibleGroup.event_id}
                      </span>
                    )}
                  </div>
                )}
              </div>
              <button
                type="button"
                className="sx-messageButton"
                onClick={() => setDialog("security")}
              >
                Security &amp; Devices
              </button>
              {visibleGroup && (
                <label className="sx-messageTimer">
                  Disappearing messages
                  <select
                    aria-label="Disappearing messages"
                    value={disappear}
                    onChange={(e) => setDisappear(e.target.value as DisappearTimer)}
                  >
                    <option value="off">Off</option>
                    <option value="24h">24 hours locally</option>
                    <option value="7d">7 days locally</option>
                  </select>
                </label>
              )}
            </header>
            {!ready ? (
              <div className="sx-messageEmpty">
                <MessageLock />
                <h2>
                  {stopped
                    ? "Device revoked"
                    : enrollmentError
                      ? "Browser setup needs attention"
                      : accountId
                        ? "Preparing encrypted messaging"
                        : "Encrypted messaging unavailable"}
                </h2>
                <p role="status">
                  {stopped
                    ? "Reset local encrypted data in Security & Devices before enrolling again."
                    : enrollmentError ||
                      (capability.error
                        ? "We could not check encrypted messaging availability."
                        : accountId
                          ? "Setting up this browser securely…"
                          : capability.data
                            ? "Encrypted messaging is not enabled for this account. Earlier messages are available in Legacy Archive."
                            : "Checking encrypted messaging availability…")}
                </p>
                {enrollmentError && !stopped && (
                  <button
                    type="button"
                    className="sx-messageButton"
                    onClick={() => {
                      setEnrollmentError("");
                      setAttempt((v) => v + 1);
                    }}
                  >
                    Retry browser setup
                  </button>
                )}
                {capability.error && (
                  <button type="button" className="sx-messageButton" onClick={capability.reload}>
                    Retry availability check
                  </button>
                )}
              </div>
            ) : visibleGroup ? (
              <>
                <div
                  className="sx-messageStream"
                  role="log"
                  aria-label="Encrypted messages"
                  aria-live="polite"
                >
                  {state?.history
                    .filter(
                      (m) =>
                        m.conversationId === visibleGroup.id &&
                        (m.expiresAt === null || m.expiresAt > clock),
                    )
                    .map((m) => {
                      const sent = m.senderDeviceId === device?.bundle.deviceId;
                      const sender = visibleGroup.members.find((member) =>
                        visibleGroup.devices.some(
                          (d) => d.deviceId === m.senderDeviceId && d.profileId === member.id,
                        ),
                      );
                      return (
                        <article
                          key={(m.senderDeviceId ?? "") + m.id}
                          className="sx-messageBubble"
                          data-sent={sent}
                        >
                          {!sent && <strong>{sender?.name ?? "Member"}</strong>}
                          <p>{m.body}</p>
                          <footer>
                            <time dateTime={new Date(m.createdAt).toISOString()}>
                              {timeAgo(new Date(m.createdAt).toISOString())}
                            </time>
                            {m.expiresAt !== null && (
                              <span>
                                {m.expiresAt - m.createdAt > 86400000
                                  ? "Disappears (7d)"
                                  : "Disappears (24h)"}
                              </span>
                            )}
                            {sent && (
                              <span>
                                {encryptedDeliveryStatus(
                                  m,
                                  state,
                                  deliveryReceipts[receiptKey(m)],
                                  clock,
                                )}
                              </span>
                            )}
                            {!sent && sender && (
                              <button
                                type="button"
                                className="sx-messageButton"
                                onClick={() => {
                                  setReportTarget({
                                    groupId: visibleGroup.id,
                                    messageId: m.id,
                                    senderId: sender.id,
                                    senderName: sender.name,
                                    excerpt: m.body.slice(0, 1200),
                                  });
                                  setReportReason(REPORT_REASONS[0]);
                                  setReportNote("");
                                  setReportConsent(false);
                                  setReportStatus("");
                                }}
                              >
                                Report message
                              </button>
                            )}
                          </footer>
                        </article>
                      );
                    })}
                  {!state?.history.some((m) => m.conversationId === visibleGroup.id) && (
                    <p className="sx-messageNotice">
                      Messages you send and receive are saved on this browser.
                    </p>
                  )}
                </div>
                <form
                  className="sx-messageComposer"
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!session || !ready || !verified || !body.trim() || acting.current) return;
                    const target = visibleGroup.id,
                      text = body;
                    void act(async () => {
                      setSending(target);
                      try {
                        const snapshot = await storage?.read();
                        currentSend.current = {
                          groupId: target,
                          previousIds: new Set(snapshot?.history.map((m) => m.id) ?? []),
                        };
                        await session.send(target, text, disappear);
                        setBody("");
                      } finally {
                        currentSend.current = null;
                        setSending("");
                        if (storage) setState(await storage.read());
                      }
                    });
                  }}
                >
                  {!verified && (
                    <p>
                      Compare every member device fingerprint in Security &amp; Devices before
                      sending. All members need an enrolled device.
                    </p>
                  )}
                  <label className="sx-messageField">
                    <span className="sx-srOnly">Encrypted message</span>
                    <textarea
                      aria-label="Encrypted message"
                      placeholder="Write an encrypted message"
                      value={body}
                      maxLength={2000}
                      rows={3}
                      onChange={(e) => setBody(e.target.value)}
                      disabled={!ready || busy}
                    />
                  </label>
                  <div className="sx-messageComposerFoot">
                    <span role="status">
                      {sending === visibleGroup.id
                        ? "Sending"
                        : "Queued messages are not yet delivered."}
                    </span>
                    <button
                      className="sx-messageButton"
                      data-primary="true"
                      type="submit"
                      disabled={!ready || busy || !verified || !body.trim()}
                    >
                      Send encrypted
                    </button>
                  </div>
                </form>
              </>
            ) : (
              <div className="sx-messageEmpty">
                {tab === "Event Rooms" ? <Icon size={18}>{ICONS.user}</Icon> : <MessageLock />}
                <h2>
                  {tab === "Event Rooms" ? "Join an event room" : "Your conversations, together"}
                </h2>
                <p>
                  {tab === "Event Rooms"
                    ? "Public event rooms are open to signed-in members. They are not private."
                    : "Choose a chat or start a new one. Compare device fingerprints before your first message."}
                </p>
              </div>
            )}
            {error && (
              <div className="sx-messageNotice" role="alert">
                <p>{error}</p>
                <button
                  type="button"
                  className="sx-messageButton"
                  disabled={!ready || busy}
                  onClick={() => void sync()}
                >
                  Retry encrypted sync
                </button>
              </div>
            )}
          </>
        )}
      </section>
      {(dialog === "chat" || dialog === "group") && (
        <MessageDialog
          title={dialog === "chat" ? "New encrypted chat" : "New encrypted group"}
          close={() => setDialog(null)}
        >
          {inboxState}
          {dialog === "group" && (
            <label className="sx-messageField">
              Group name
              <input value={name} maxLength={80} onChange={(e) => setName(e.target.value)} />
            </label>
          )}
          <fieldset className="sx-messageMembers">
            <legend>{dialog === "chat" ? "Choose a contact" : "Members"}</legend>
            {contacts.map((c) => (
              <label key={c.id}>
                <input
                  type={dialog === "chat" ? "radio" : "checkbox"}
                  name="encrypted-members"
                  checked={members.includes(c.id)}
                  onChange={() =>
                    setMembers((v) =>
                      dialog === "chat"
                        ? [c.id]
                        : v.includes(c.id)
                          ? v.filter((id) => id !== c.id)
                          : [...v, c.id],
                    )
                  }
                />
                {c.name}
              </label>
            ))}
            {!contacts.length && (
              <p>When you and someone follow each other, you can start a chat.</p>
            )}
          </fieldset>
          {dialog === "group" && (
            <label className="sx-messageField">
              Event (optional for private groups)
              <select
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
          )}
          <p>
            All members must have an enrolled device. You will compare fingerprints before sending.
          </p>
          <button
            type="button"
            className="sx-messageButton"
            data-primary="true"
            disabled={!ready || busy || !members.length || (dialog === "group" && !name.trim())}
            onClick={() => create(dialog === "chat" ? "dm" : "squad")}
          >
            {dialog === "chat" ? "Start encrypted DM" : "Create encrypted group"}
          </button>
          {error && <p role="alert">{error}</p>}
        </MessageDialog>
      )}
      {dialog === "security" && (
        <MessageDialog title="Security & Devices" close={() => setDialog(null)}>
          <p>
            Message bodies in private chats are encrypted. Group names and membership are visible to
            the service. Browser keys and history belong to this browser profile; clearing browser
            data loses them.
          </p>
          <Link href="/social/security">About messaging security</Link>
          {device && (
            <section>
              <h3>Your device fingerprint</h3>
              <p>Compare through a trusted channel.</p>
              <code>{fingerprint(device.bundle)}</code>
              <button
                type="button"
                className="sx-messageButton"
                onClick={() => {
                  void navigator.clipboard?.writeText(fingerprint(device.bundle)).then(() => {
                    setCopiedFingerprint(true);
                    setTimeout(() => setCopiedFingerprint(false), 2000);
                  });
                }}
              >
                {copiedFingerprint ? "Fingerprint copied" : "Copy fingerprint"}
              </button>
            </section>
          )}
          <p>
            Offline recipients receive queued ciphertext for up to 14 days before auto-expiry.
            Delivery is confirmed when every recipient device acknowledges and saved locally on this
            browser. Unconfirmed sends need a new explicit Send.
          </p>
          <p>
            Disappearing timers (24 hours or 7 days) remove messages from local history. They do not
            guarantee deletion of copies elsewhere.
          </p>
          {visibleGroup?.kind === "public" && (
            <p>This public room is not private. Device identities are not verified out of band.</p>
          )}
          {ready &&
            session &&
            visibleGroup?.kind !== "public" &&
            otherDevices.map((d) => (
              <fieldset key={d.deviceId} className="sx-messageVerification">
                <legend>
                  {visibleGroup?.members.find((m) => m.id === d.profileId)?.name ?? "Member"} ·{" "}
                  {d.deviceId}
                </legend>
                <code>{fingerprint(d)}</code>
                <label className="sx-messageField">
                  Compared fingerprint
                  <input
                    value={confirmations[d.deviceId] ?? ""}
                    maxLength={64}
                    autoComplete="off"
                    spellCheck={false}
                    onChange={(e) =>
                      setConfirmations((v) => ({ ...v, [d.deviceId]: e.target.value }))
                    }
                  />
                </label>
                <button
                  type="button"
                  className="sx-messageButton"
                  disabled={busy || state?.pins[d.deviceId] === fingerprint(d)}
                  onClick={() =>
                    void act(async () => {
                      await session.pin(d, (confirmations[d.deviceId] ?? "").trim());
                      if (storage) setState(await storage.read());
                      setConfirmations((v) => ({ ...v, [d.deviceId]: "" }));
                    })
                  }
                >
                  {state?.pins[d.deviceId] === fingerprint(d)
                    ? "Device verified"
                    : "Confirm compared fingerprint"}
                </button>
              </fieldset>
            ))}
          {visibleGroup && (
            <section>
              <h3>Members</h3>
              <p>
                Report an individual message from its bubble (only the single excerpt you confirm is
                shared), or report/block a member below.
              </p>
              {ready &&
                session &&
                visibleGroup.kind !== "dm" &&
                visibleGroup.kind !== "public" &&
                visibleGroup.owner_profile_id === me.id && (
                  <div className="sx-messageMember">
                    <label className="sx-messageField">
                      Add squad member
                      <select
                        aria-label="Add squad member"
                        value={addMemberId}
                        onChange={(e) => setAddMemberId(e.target.value)}
                      >
                        <option value="">Choose a contact</option>
                        {contacts
                          .filter((c) => !visibleGroup.members.some((m) => m.id === c.id))
                          .map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.name}
                            </option>
                          ))}
                      </select>
                    </label>
                    <button
                      type="button"
                      className="sx-messageButton"
                      disabled={busy || !addMemberId}
                      onClick={() =>
                        void act(async () => {
                          await session.add(visibleGroup.id, addMemberId);
                          setAddMemberId("");
                          await sync();
                        })
                      }
                    >
                      Add member
                    </button>
                  </div>
                )}
              {visibleGroup.members
                .filter((m) => m.id !== me.id)
                .map((m) => (
                  <div key={m.id} className="sx-messageMember">
                    <Link href={"/social/profiles/" + m.id}>{m.name}</Link>
                    <ReportButton variant="menu" type="profile" id={m.id} />
                    <button
                      type="button"
                      className="sx-messageButton"
                      disabled={busy}
                      onClick={() =>
                        void act(async () => {
                          await socialApi("profiles/" + m.id + "/block", { on: true });
                          setSelected("");
                          setState(null);
                          setGroups([]);
                          setDialog(null);
                          await sync();
                        })
                      }
                    >
                      Block {m.name}
                    </button>
                    {ready && session && visibleGroup.owner_profile_id === me.id && (
                      <button
                        type="button"
                        className="sx-messageButton"
                        disabled={busy}
                        onClick={() =>
                          void act(async () => {
                            await session.remove(visibleGroup.id, m.id);
                            await sync();
                          })
                        }
                      >
                        Remove {m.name}
                      </button>
                    )}
                  </div>
                ))}
            </section>
          )}
          <section>
            <h3>Linked devices</h3>
            {ownDevices
              .filter((d) => d.device_id !== device?.bundle.deviceId && d.revoked_at === null)
              .map((d) => (
                <div key={d.device_id} className="sx-messageMember">
                  <code>{d.device_id}</code>
                  <button
                    type="button"
                    className="sx-messageButton"
                    disabled={!ready || busy}
                    onClick={() =>
                      void act(async () => {
                        if (
                          !session ||
                          !window.confirm("Revoke this device and rotate keys in its groups?")
                        )
                          return;
                        await session.revoke(d.device_id);
                        await sync();
                      })
                    }
                  >
                    {"Revoke device " + d.device_id}
                  </button>
                </div>
              ))}
            {!ownDevices.some(
              (d) => d.device_id !== device?.bundle.deviceId && d.revoked_at === null,
            ) && <p>No other linked devices loaded.</p>}
          </section>
          {ready && session && device && (
            <button
              type="button"
              className="sx-messageButton"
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
                  setStopped(true);
                  setSession(null);
                  setDevice(null);
                  setState(null);
                  setGroups([]);
                  setStorage(null);
                  receipts.current = {};
                  setDeliveryReceipts({});
                })
              }
            >
              Revoke this encrypted device
            </button>
          )}
          <p>
            Reset erases this account&apos;s browser keys and history. Other devices retain their
            copies. Revoke this device first; revoke lost devices from another enrolled device.
          </p>
          <button
            type="button"
            className="sx-messageButton"
            disabled={busy || !accountId || (!stopped && !enrollmentError)}
            onClick={() =>
              void act(async () => {
                if (
                  !accountId ||
                  !window.confirm(
                    "Erase this account's encrypted keys and history in this browser? This cannot be undone.",
                  )
                )
                  return;
                await clearBrowserE2eeData(accountId);
                session?.close();
                setSession(null);
                setDevice(null);
                setState(null);
                setGroups([]);
                setStorage(null);
                receipts.current = {};
                setDeliveryReceipts({});
                setStopped(false);
                setEnrollmentError("");
                setAttempt((v) => v + 1);
              })
            }
          >
            Reset local encrypted data
          </button>
          {ready && (
            <button
              type="button"
              className="sx-messageButton"
              disabled={busy}
              onClick={() => void sync()}
            >
              Retry encrypted sync
            </button>
          )}
          {error && <p role="alert">{error}</p>}
        </MessageDialog>
      )}
      {reportTarget && (
        <MessageDialog title="Report encrypted message" close={() => setReportTarget(null)}>
          <p>
            Only this single message from <strong>{reportTarget.senderName}</strong> and your note
            will be sent to TNGO moderation. Your other encrypted messages stay private on your
            device.
          </p>
          <blockquote className="sx-messageNotice">{reportTarget.excerpt}</blockquote>
          {reportStatus ? (
            <p role="status">{reportStatus}</p>
          ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!reportConsent || busy) return;
                void act(async () => {
                  await socialApi("reports", {
                    targetType: "encrypted_message",
                    targetId: reportTarget.senderId,
                    groupId: reportTarget.groupId,
                    messageId: reportTarget.messageId,
                    reason: reportReason || REPORT_REASONS[0],
                    excerpt: reportTarget.excerpt,
                    details: reportNote,
                    consent: true,
                  });
                  setReportStatus("Reported to TNGO moderation. Thank you.");
                });
              }}
            >
              <label className="sx-messageField">
                Reason
                <select
                  aria-label="Report reason"
                  value={reportReason || REPORT_REASONS[0]}
                  onChange={(e) => setReportReason(e.target.value)}
                >
                  {REPORT_REASONS.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </label>
              <label className="sx-messageField">
                Optional note
                <textarea
                  value={reportNote}
                  maxLength={500}
                  rows={2}
                  onChange={(e) => setReportNote(e.target.value)}
                />
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={reportConsent}
                  onChange={(e) => setReportConsent(e.target.checked)}
                />{" "}
                I choose to share this message excerpt with TNGO moderation
              </label>
              <button
                type="submit"
                className="sx-messageButton"
                data-primary="true"
                disabled={busy || !reportConsent}
              >
                Submit report
              </button>
            </form>
          )}
        </MessageDialog>
      )}
    </section>
  );
}
