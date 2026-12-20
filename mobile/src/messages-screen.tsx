import React, { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { AppState, Modal, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { useFocusEffect } from "@react-navigation/native";
import { getRandomBytes, randomUUID } from "expo-crypto";
import { useTriggerAuth } from "./trigger-auth.tsx";
import { Copy } from "./foundations.tsx";
import { ReportButton, SocialStatus } from "./social-screens.tsx";
import { usePublicResource } from "./public-resource.ts";
import {
  parseSocialFeed,
  reportReasons,
  socialCreated,
  socialId,
  type SocialApi,
} from "./social-data.ts";
import { createE2eeTransport, parseMessageHistory, parseMessageInbox } from "./messages-data.ts";
import { useThemeColors, useThemeMode } from "./theme.ts";
import {
  createE2eeSession,
  encryptedDeliveryStatus,
  fingerprint,
  type AccountE2eeState,
  type DeviceSecrets,
  type DisappearTimer,
  type GroupMetadata,
  type LocalHistoryItem,
} from "./e2ee-crypto.ts";
import { openAccountE2eeData, clearAccountE2eeData } from "./e2ee-storage.ts";
import {
  TngoMessagesIcon,
  TngoGroupSquadIcon,
  TngoE2eeLockIcon,
  TngoDisappearingTimerIcon,
} from "./icons/tngo-icons.tsx";
import { SecurityExplainerScreen } from "./security-explainer-screen.tsx";

type Client = ReturnType<typeof createE2eeSession>;
type Storage = Awaited<ReturnType<typeof openAccountE2eeData>>;
type InboxState = {
  phase: "loading" | "ready" | "unavailable" | "error" | "paused";
  accountId: string | null;
  device: DeviceSecrets | null;
  accountState: AccountE2eeState | null;
  groups: GroupMetadata[];
  history: LocalHistoryItem[];
  pins: Record<string, string>;
  devices: Awaited<ReturnType<Client["devices"]>>;
  directory: Awaited<ReturnType<Client["rooms"]>>;
  busy: boolean;
  error: string;
  sending: { conversationId: string; body: string } | null;
};
const emptyInbox = (): InboxState => ({
  phase: "loading",
  accountId: null,
  device: null,
  accountState: null,
  groups: [],
  history: [],
  pins: {},
  devices: [],
  directory: { rooms: [], events: [] },
  busy: false,
  error: "",
  sending: null,
});

function deliveryStatusLabel(
  item: LocalHistoryItem,
  accountState: AccountE2eeState | null,
  now: number,
) {
  const status = encryptedDeliveryStatus(item, accountState, undefined, now);
  if (status === "Delivered") return "Delivered";
  if (status === "Queued") return "Queued";
  return "Delivery unconfirmed";
}

/** View lifecycle only. All enrollment, verification and message operations use the existing client. */
export function createMessagesController(transport: ReturnType<typeof createE2eeTransport>) {
  let state = emptyInbox(),
    revision = 0;
  let runtime: { client: Client; storage: Storage } | null = null;
  let working = false;
  const listeners = new Set<() => void>();
  const update = (patch: Partial<InboxState>) => {
    state = { ...state, ...patch };
    listeners.forEach((fn) => fn());
  };
  const current = (version: number) => version === revision;
  const stop = () => {
    revision++;
    runtime?.client.close();
    runtime = null;
    working = false;
    transport.clear();
    state = { ...emptyInbox(), phase: "paused" };
    listeners.forEach((fn) => fn());
  };
  const refresh = async () => {
    if (!runtime || working || state.phase !== "ready") return;
    const active = runtime,
      version = revision;
    working = true;
    update({ busy: true });
    try {
      const groups = await active.client.groups();
      const data = await active.client.poll();
      const directory = await active.client.rooms();
      const devices = await active.client.devices();
      if (current(version))
        update({
          groups,
          accountState: data,
          history: data.history,
          pins: data.pins,
          directory,
          devices,
          error: "",
        });
    } catch {
      if (current(version))
        update({
          error: "Messages could not refresh. Your encrypted chat has not switched to the archive.",
        });
    } finally {
      if (current(version)) {
        working = false;
        update({ busy: false });
      }
    }
  };
  const act = async <T,>(
    action: (client: Client) => Promise<T>,
  ): Promise<{ ok: true; value: T } | { ok: false }> => {
    if (!runtime || working || state.busy || state.phase !== "ready") return { ok: false };
    const active = runtime,
      version = revision;
    working = true;
    update({ busy: true, error: "" });
    try {
      const value = await action(active.client);
      const data = await active.storage.read();
      if (!current(version)) return { ok: false };
      update({ accountState: data, history: data.history, pins: data.pins });
      return { ok: true, value };
    } catch {
      if (current(version)) {
        try {
          const data = await active.storage.read();
          if (current(version))
            update({
              accountState: data,
              history: data.history,
              pins: data.pins,
              error: "The action could not be confirmed. Check your chat before trying again.",
            });
        } catch {
          if (current(version)) {
            active.client.close();
            runtime = null;
            update({
              phase: "error",
              accountState: null,
              history: [],
              pins: {},
              groups: [],
              device: null,
              error: "Local encrypted storage is unavailable. Retry to reopen it securely.",
            });
          }
        }
      }
      return { ok: false };
    } finally {
      if (current(version)) {
        working = false;
        update({ busy: false, sending: null });
      }
    }
  };
  return {
    subscribe(fn: () => void) {
      listeners.add(fn);
      return () => {
        listeners.delete(fn);
      };
    },
    snapshot: () => state,
    stop,
    retire() {
      const accountId = state.accountId;
      stop();
      update({
        phase: "error",
        accountId,
        error:
          "This device was revoked. Reset its local encrypted data before setting it up again.",
      });
    },
    refresh,
    act,
    async start() {
      stop();
      const version = revision;
      update({ phase: "loading" });
      let client: Client | null = null;
      try {
        const capability = await transport.request();
        if (!current(version)) return;
        if (capability.enabled !== true) {
          update({ phase: "unavailable" });
          return;
        }
        if (typeof capability.accountId !== "string" || !capability.accountId)
          throw new Error("Account unavailable");
        update({ accountId: capability.accountId });
        const storage = await openAccountE2eeData(capability.accountId);
        if (!current(version)) return;
        const device = await storage.device();
        if (!current(version)) return;
        client = createE2eeSession(
          device,
          storage,
          (input) => transport.request(input),
          getRandomBytes,
        );
        runtime = { client, storage };
        await client.enroll();
        if (!current(version)) {
          client.close();
          return;
        }
        const data = await storage.read();
        if (!current(version)) {
          client.close();
          return;
        }
        update({
          phase: "ready",
          device,
          accountState: data,
          history: data.history,
          pins: data.pins,
        });
        await refresh();
      } catch {
        client?.close();
        if (current(version)) {
          runtime = null;
          update({
            phase: "error",
            error:
              "Secure messaging could not start. Retry to open this device’s encrypted storage and connection.",
          });
        }
      }
    },
    async send(groupId: string, body: string, disappearing: boolean | DisappearTimer) {
      if (!runtime || working || state.phase !== "ready") return false;
      const previous = new Set(state.history.map((m) => m.id));
      update({ sending: { conversationId: groupId, body } });
      const result = await act((client) => client.send(groupId, body, disappearing));
      // A failed relay request may follow a successful local write. Do not offer an automatic duplicate send.
      return (
        result.ok ||
        state.history.some(
          (m) =>
            !previous.has(m.id) &&
            m.conversationId === groupId &&
            m.body === body &&
            m.senderDeviceId === state.device?.bundle.deviceId,
        )
      );
    },
    async reset() {
      const account = state.accountId;
      if (!account) return;
      stop();
      const version = revision;
      try {
        await clearAccountE2eeData(account);
        if (current(version))
          update({
            phase: "error",
            error: "Local encrypted data cleared. Retry to set up this device again.",
          });
      } catch {
        if (current(version))
          update({
            phase: "error",
            accountId: account,
            error: "Local encrypted data could not be cleared.",
          });
      }
    },
  };
}

type Props = {
  api: SocialApi;
  width: number;
  peerId?: string;
  sharedFlareId?: string;
  open: (peer?: string, sharedFlareId?: string) => void;
  profile: (id: string) => void;
  flare: (id: string) => void;
};
export function MessagesScreen(props: Props) {
  const { getToken, userId } = useTriggerAuth();
  if (!userId)
    return (
      <View style={{ padding: 20 }}>
        <Copy kind="h2">Messages</Copy>
        <Copy>Sign in to open your messages.</Copy>
      </View>
    );
  return <MessagesExperience key={userId} {...props} userId={userId} getToken={getToken} />;
}

function MessagesExperience({
  api,
  width,
  peerId,
  sharedFlareId,
  profile,
  flare,
  userId,
  getToken,
}: Props & { userId: string; getToken: () => Promise<string | null> }) {
  const colors = useThemeColors(),
    mode = useThemeMode();
  const controller = useMemo(
    () =>
      createMessagesController(
        createE2eeTransport(() => (userId ? getToken() : Promise.resolve(null))),
      ),
    [getToken, userId],
  );
  const [now, setNow] = useState(Date.now);
  const secure = useSyncExternalStore(
    controller.subscribe,
    controller.snapshot,
    controller.snapshot,
  );
  const [foreground, setForeground] = useState(
    AppState.currentState !== "background" && AppState.currentState !== "inactive",
  );
  useEffect(() => {
    const sub = AppState.addEventListener("change", (next) => setForeground(next === "active"));
    return () => sub.remove();
  }, []);
  useFocusEffect(
    useCallback(() => {
      if (!foreground) return;
      void controller.start();
      const interval = setInterval(() => void controller.refresh(), 4000);
      const expiry = setInterval(() => setNow(Date.now()), 1000);
      return () => {
        clearInterval(interval);
        clearInterval(expiry);
        controller.stop();
      };
    }, [controller, foreground]),
  );
  const [tab, setTab] = useState<"Chats" | "Events" | "Legacy">("Chats");
  const [selected, setSelected] = useState("");
  const [sheet, setSheet] = useState<
    | "new"
    | "dm"
    | "squad"
    | "security"
    | "manage"
    | "timer"
    | "attach"
    | "report"
    | "report-message"
    | null
  >(peerId ? "dm" : null);
  const [name, setName] = useState(""),
    [members, setMembers] = useState<string[]>(peerId ? [peerId] : []),
    [event, setEvent] = useState("");
  const [body, setBody] = useState(""),
    [attachment, setAttachment] = useState(sharedFlareId ?? "");
  const [timer, setTimer] = useState<DisappearTimer>("off"),
    [confirmation, setConfirmation] = useState<Record<string, string>>({}),
    [reset, setReset] = useState(false);
  const [reportMessage, setReportMessage] = useState<{
    groupId: string;
    messageId: string;
    senderId: string;
    senderName: string;
    excerpt: string;
  } | null>(null);
  const [reportReason, setReportReason] = useState<string>(reportReasons[0]);
  const [reportDetails, setReportDetails] = useState("");
  const [reportConsent, setReportConsent] = useState(false);
  const [reportBusy, setReportBusy] = useState(false);
  const [reportFeedback, setReportFeedback] = useState("");
  const [search, setSearch] = useState("");
  const inbox = usePublicResource(
    useCallback(
      (signal) => api.request("/api/social/messages", parseMessageInbox, { signal }),
      [api],
    ),
  );
  const published = usePublicResource(
    useCallback(
      async (signal) =>
        sheet === "attach" ? api.request("/api/social/flares", parseSocialFeed, { signal }) : [],
      [api, sheet],
    ),
  );
  const group = secure.groups.find((g) => g.id === selected);
  const ownProfile = group?.devices.find(
    (d) => d.deviceId === secure.device?.bundle.deviceId,
  )?.profileId;
  const peers = group?.members.filter((m) => m.id !== ownProfile) ?? [];
  const verified =
    !!group &&
    (group.kind === "public" ||
      (group.members.every((m) => group.devices.some((d) => d.profileId === m.id)) &&
        group.devices
          .filter((d) => d.deviceId !== secure.device?.bundle.deviceId)
          .every((d) => secure.pins[d.deviceId] === fingerprint(d))));
  const ready = secure.phase === "ready";
  const openGroup = (g: GroupMetadata) => {
    setSelected(g.id);
    setTab(g.kind === "public" ? "Events" : "Chats");
    setBody("");
    setTimer("off");
    setSheet(null);
  };
  const create = async (kind: "dm" | "squad") => {
    const existing =
      kind === "dm"
        ? secure.groups.find((g) => g.kind === "dm" && g.members.some((m) => m.id === members[0]))
        : undefined;
    if (existing) {
      openGroup(existing);
      return;
    }
    const title =
      kind === "dm"
        ? (inbox.data?.contacts.find((c) => c.id === members[0])?.name ?? "Direct message")
        : name.trim();
    const result = await controller.act((client) =>
      client.create(title, kind, members, kind === "squad" ? event || null : null),
    );
    if (result.ok) {
      await controller.refresh();
      openGroup(result.value);
      setName("");
      setMembers([]);
      setEvent("");
    }
  };
  const message = [body.trim(), attachment ? `https://tngo.tv/social/flares/${attachment}` : ""]
    .filter(Boolean)
    .join("\n");
  if (!foreground || secure.phase === "paused")
    return (
      <View testID="messages-paused" style={{ padding: 20, backgroundColor: colors.panel }}>
        <Copy>Messages are paused.</Copy>
      </View>
    );
  return (
    <View
      testID="messages-screen"
      style={{ width: width + 40, padding: 20, gap: 24, backgroundColor: colors.panel }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
        <TngoMessagesIcon color={colors.olive} />
        <Copy kind="h2" style={{ flex: 1 }}>
          Messages
        </Copy>
        <MessageButton
          label="+ New"
          primary
          disabled={!ready || secure.busy}
          onPress={() => setSheet("new")}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Security & Devices"
          onPress={() => setSheet("security")}
          style={{ minWidth: 44, minHeight: 44, alignItems: "center", justifyContent: "center" }}
        >
          <TngoE2eeLockIcon color={colors.olive} />
        </Pressable>
      </View>
      <View
        accessibilityRole="tablist"
        style={{ flexDirection: "row", borderBottomWidth: 1, borderColor: colors.border }}
      >
        {(["Chats", "Events", "Legacy"] as const).map((value) => (
          <Pressable
            key={value}
            accessibilityRole="tab"
            accessibilityLabel={value}
            accessibilityState={{ selected: tab === value }}
            aria-selected={tab === value}
            onPress={() => {
              setTab(value);
              setSelected("");
            }}
            style={{
              flex: 1,
              minHeight: 48,
              justifyContent: "center",
              alignItems: "center",
              borderBottomWidth: tab === value ? 3 : 0,
              borderColor: colors.olive,
            }}
          >
            <Copy kind="nav" style={{ color: tab === value ? colors.olive : colors.muted }}>
              {value}
            </Copy>
          </Pressable>
        ))}
      </View>
      {secure.phase === "loading" && <Copy muted>Opening secure messages…</Copy>}
      {secure.phase === "unavailable" && (
        <Copy>
          Encrypted messaging is unavailable for this account. The legacy archive remains read-only.
        </Copy>
      )}
      {!!secure.error && (
        <View
          accessibilityRole="alert"
          style={{ gap: 12, padding: 16, backgroundColor: colors.raised }}
        >
          <Copy>{secure.error}</Copy>
          <MessageButton
            label="Retry secure connection"
            disabled={secure.busy}
            onPress={() => {
              if (ready) void controller.refresh();
              else void controller.start();
            }}
          />
        </View>
      )}
      {tab === "Legacy" ? (
        <LegacyArchive api={api} profile={profile} flare={flare} />
      ) : group && ready ? (
        <>
          <MessageButton label={`Back to ${tab}`} onPress={() => setSelected("")} />
          <View style={{ gap: 12 }}>
            <Copy kind="h2">{group.name}</Copy>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              {group.kind !== "public" && <TngoE2eeLockIcon color={colors.olive} size={20} />}
              <Copy kind="small">
                {group.kind === "public" ? "Public Event Match Room" : "End-to-end encrypted"} ·{" "}
                {group.members.length} members
              </Copy>
            </View>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
              {group.kind !== "dm" && group.kind !== "public" && (
                <MessageButton label="Manage Squad" onPress={() => setSheet("manage")} />
              )}
              <MessageButton label="Security & Devices" onPress={() => setSheet("security")} />
              <MessageButton
                label={`Disappearing: ${timer === "off" ? "Off" : timer}`}
                onPress={() => setSheet("timer")}
                icon="timer"
              />
            </View>
          </View>
          {group.kind === "public" && (
            <Copy muted>
              This room is public. Any signed-in member can join. Messages shown here are stored on
              this device.
            </Copy>
          )}
          <View testID="encrypted-history" style={{ gap: 16 }}>
            {secure.history
              .filter(
                (m) => m.conversationId === group.id && (m.expiresAt === null || m.expiresAt > now),
              )
              .map((m) => {
                const own = m.senderDeviceId === secure.device?.bundle.deviceId;
                const sender = group.members.find((member) =>
                  group.devices.some(
                    (d) => d.deviceId === m.senderDeviceId && d.profileId === member.id,
                  ),
                );
                return (
                  <MessageBubble
                    key={`${m.senderDeviceId}:${m.id}`}
                    item={m}
                    own={own}
                    statusLabel={
                      own ? deliveryStatusLabel(m, secure.accountState, now) : "Received"
                    }
                    onReport={
                      !own && sender
                        ? () => {
                            setReportMessage({
                              groupId: group.id,
                              messageId: m.id,
                              senderId: sender.id,
                              senderName: sender.name,
                              excerpt: m.body.slice(0, 1200),
                            });
                            setReportReason(reportReasons[0]);
                            setReportDetails("");
                            setReportConsent(false);
                            setReportFeedback("");
                            setSheet("report-message");
                          }
                        : undefined
                    }
                    flare={flare}
                  />
                );
              })}
            {!secure.history.some(
              (m) => m.conversationId === group.id && (m.expiresAt === null || m.expiresAt > now),
            ) && <Copy muted>No messages on this device yet.</Copy>}
            {secure.sending?.conversationId === group.id && (
              <View style={{ padding: 14, backgroundColor: colors.tint }}>
                <Copy>{secure.sending.body}</Copy>
                <Copy kind="small" muted>
                  Sending
                </Copy>
              </View>
            )}
          </View>
          {!verified && (
            <View style={{ gap: 10 }}>
              <Copy muted>
                Compare contact fingerprints in Security & Devices before sending. Every member
                needs an enrolled device.
              </Copy>
              <MessageButton label="Verify contacts" onPress={() => setSheet("security")} />
            </View>
          )}
          <MessageInput
            label="Message"
            value={body}
            onChange={setBody}
            maxLength={2000}
            multiline
          />
          {!!attachment && (
            <View style={{ gap: 8 }}>
              <Copy kind="small">Flare link attached</Copy>
              <MessageButton label="Remove Flare" onPress={() => setAttachment("")} />
            </View>
          )}
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            <MessageButton
              label="Attach Flare"
              onPress={() => setSheet("attach")}
              disabled={secure.busy}
            />
            <MessageButton label="Report" onPress={() => setSheet("report")} />
            <MessageButton
              label="Send"
              primary
              disabled={secure.busy || !verified || !message || message.length > 2000}
              onPress={() => {
                void controller.send(group.id, message, timer).then((stored) => {
                  if (stored) {
                    setBody("");
                    setAttachment("");
                  }
                });
              }}
            />
          </View>
          {message.length > 2000 && <Copy muted>Shorten your message to fit the Flare link.</Copy>}
        </>
      ) : tab === "Chats" ? (
        <>
          <MessageInput label="Search chats" value={search} onChange={setSearch} />
          {secure.groups
            .filter(
              (g) => g.kind !== "public" && g.name.toLowerCase().includes(search.toLowerCase()),
            )
            .map((g) => {
              const last = secure.history
                .filter(
                  (m) => m.conversationId === g.id && (m.expiresAt === null || m.expiresAt > now),
                )
                .at(-1);
              return (
                <Pressable
                  key={g.id}
                  accessibilityRole="button"
                  accessibilityLabel={`Open ${g.name}`}
                  onPress={() => openGroup(g)}
                  style={{
                    flexDirection: "row",
                    gap: 12,
                    paddingVertical: 18,
                    borderBottomWidth: 1,
                    borderColor: colors.border,
                  }}
                >
                  {g.kind === "dm" ? (
                    <TngoMessagesIcon color={colors.olive} />
                  ) : (
                    <TngoGroupSquadIcon color={colors.olive} />
                  )}
                  <View style={{ flex: 1, gap: 6 }}>
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                      <Copy kind="title" style={{ flex: 1 }}>
                        {g.name}
                      </Copy>
                      <TngoE2eeLockIcon color={colors.olive} size={18} />
                    </View>
                    <Copy kind="small" muted lines={2}>
                      {last?.body || "No messages on this device"}
                    </Copy>
                    <Copy kind="small" muted>
                      {last
                        ? `${new Date(last.createdAt).toLocaleString()} · ${
                            last.senderDeviceId === secure.device?.bundle.deviceId
                              ? deliveryStatusLabel(last, secure.accountState, now)
                              : "Received"
                          }`
                        : "Encrypted"}
                    </Copy>
                  </View>
                </Pressable>
              );
            })}
          {ready && !secure.groups.some((g) => g.kind !== "public") && (
            <Copy muted>No encrypted chats yet. Choose + New to start a DM or squad.</Copy>
          )}
        </>
      ) : (
        <>
          <Copy kind="h2">Event Match Rooms</Copy>
          <Copy muted>
            Public conversations linked to events. These rooms are separate from your private chats.
          </Copy>
          {secure.directory.rooms.map((room) => {
            const joined = secure.groups.find((g) => g.id === room.id);
            return (
              <View
                key={room.id}
                style={{
                  gap: 10,
                  paddingVertical: 16,
                  borderBottomWidth: 1,
                  borderColor: colors.border,
                }}
              >
                <Copy kind="title">{room.name}</Copy>
                <Copy kind="small" muted>
                  {secure.directory.events.find((e) => e.id === room.event_id)?.name ??
                    "Event room"}
                </Copy>
                <MessageButton
                  label={`${joined ? "Open" : "Join"} ${room.name}`}
                  disabled={!ready || secure.busy}
                  onPress={() => {
                    if (joined) openGroup(joined);
                    else
                      void controller
                        .act((client) => client.join(room.id))
                        .then(async (result) => {
                          if (result.ok) {
                            await controller.refresh();
                            openGroup(result.value);
                          }
                        });
                  }}
                />
              </View>
            );
          })}
          {ready && !secure.directory.rooms.length && (
            <Copy muted>No public event rooms are available.</Copy>
          )}
        </>
      )}
      <MessageSheet
        visible={sheet !== null}
        title={
          sheet === "security"
            ? "Security & Devices"
            : sheet === "manage"
              ? "Manage Squad"
              : sheet === "timer"
                ? "Disappearing messages"
                : sheet === "attach"
                  ? "Attach Flare"
                  : sheet === "report"
                    ? "Report a member"
                    : sheet === "report-message"
                      ? "Report encrypted message"
                      : sheet === "dm"
                        ? "New Encrypted DM"
                        : sheet === "squad"
                          ? "New Squad Group"
                          : "New message"
        }
        close={() => {
          setSheet(null);
          setReset(false);
        }}
      >
        {sheet === "new" && (
          <>
            <MessageButton
              label="New Encrypted DM"
              onPress={() => {
                setMembers([]);
                setSheet("dm");
              }}
            />
            <MessageButton
              label="+ New Squad Group"
              onPress={() => {
                setMembers([]);
                setSheet("squad");
              }}
            />
          </>
        )}
        {(sheet === "dm" || sheet === "squad") && (
          <>
            {sheet === "squad" && (
              <MessageInput label="Squad name" value={name} onChange={setName} maxLength={80} />
            )}
            <SocialStatus resource={inbox} />
            {(inbox.data?.contacts ?? []).map((c) => (
              <MessageButton
                key={c.id}
                label={c.name}
                selected={members.includes(c.id)}
                onPress={() =>
                  setMembers((old) =>
                    sheet === "dm"
                      ? [c.id]
                      : old.includes(c.id)
                        ? old.filter((id) => id !== c.id)
                        : [...old, c.id],
                  )
                }
              />
            ))}
            {!inbox.data?.contacts.length && <Copy muted>No contacts are available.</Copy>}
            {sheet === "squad" && (
              <>
                <Copy kind="title">Event link · optional</Copy>
                <MessageButton label="No event" selected={!event} onPress={() => setEvent("")} />
                {secure.directory.events.map((e) => (
                  <MessageButton
                    key={e.id}
                    label={e.name}
                    selected={event === e.id}
                    onPress={() => setEvent(e.id)}
                  />
                ))}
              </>
            )}
            <MessageButton
              label={sheet === "dm" ? "Start encrypted DM" : "Create encrypted squad"}
              primary
              disabled={
                !ready || secure.busy || !members.length || (sheet === "squad" && !name.trim())
              }
              onPress={() => void create(sheet === "dm" ? "dm" : "squad")}
            />
          </>
        )}
        {sheet === "timer" && (
          <>
            <Copy>Applies to new messages you send. Recipients can still save copies.</Copy>
            <MessageButton
              label="Off"
              selected={timer === "off"}
              onPress={() => {
                setTimer("off");
                setSheet(null);
              }}
            />
            <MessageButton
              label="24h"
              selected={timer === "24h"}
              onPress={() => {
                setTimer("24h");
                setSheet(null);
              }}
            />
            <MessageButton
              label="7d"
              selected={timer === "7d"}
              onPress={() => {
                setTimer("7d");
                setSheet(null);
              }}
            />
          </>
        )}
        {sheet === "attach" && (
          <>
            <Copy>Share a published Flare as a link inside your encrypted message.</Copy>
            <SocialStatus resource={published} />
            {(published.data ?? [])
              .filter((f) => f.status === "published")
              .map((f) => (
                <MessageButton
                  key={f.id}
                  label={f.caption || "Published Flare"}
                  onPress={() => {
                    setAttachment(f.id);
                    setSheet(null);
                  }}
                />
              ))}
            {published.data?.length === 0 && <Copy muted>No published Flares are available.</Copy>}
          </>
        )}
        {sheet === "report" && (
          <>
            <Copy>
              Report a member below, or tap Report on any individual received message to forward
              only that single message excerpt with your consent.
            </Copy>
            {peers.map((member) => (
              <View key={member.id} style={{ gap: 8 }}>
                <Copy kind="title">{member.name}</Copy>
                <ReportButton api={api} type="profile" id={member.id} />
              </View>
            ))}
          </>
        )}
        {sheet === "report-message" && reportMessage && (
          <>
            <Copy>
              Only this single message from {reportMessage.senderName} and your note will be sent to
              TNGO moderation. Your other encrypted messages stay private on your device.
            </Copy>
            <View style={{ padding: 12, backgroundColor: colors.raised, borderRadius: 6 }}>
              <Copy>{reportMessage.excerpt}</Copy>
            </View>
            {!!reportFeedback ? (
              <Copy>{reportFeedback}</Copy>
            ) : (
              <>
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                  {reportReasons.map((item) => (
                    <MessageButton
                      key={item}
                      label={item}
                      selected={reportReason === item}
                      onPress={() => setReportReason(item)}
                    />
                  ))}
                </View>
                <MessageInput
                  label="Optional note"
                  value={reportDetails}
                  onChange={setReportDetails}
                  maxLength={500}
                  multiline
                />
                <MessageButton
                  label={
                    reportConsent
                      ? "Confirmed: share this message excerpt"
                      : "I choose to share this message excerpt"
                  }
                  selected={reportConsent}
                  onPress={() => setReportConsent((v) => !v)}
                />
                <MessageButton
                  label="Submit message report"
                  primary
                  disabled={reportBusy || !reportConsent}
                  onPress={() => {
                    setReportBusy(true);
                    void api
                      .request("/api/social/reports", socialCreated, {
                        body: {
                          targetType: "encrypted_message",
                          targetId: socialId(reportMessage.senderId),
                          groupId: reportMessage.groupId,
                          messageId: reportMessage.messageId,
                          reason: reportReason,
                          excerpt: reportMessage.excerpt,
                          details: reportDetails,
                          consent: true,
                        },
                        idempotencyKey: randomUUID(),
                      })
                      .then(() => {
                        setReportFeedback("Reported to TNGO moderation. Thank you.");
                      })
                      .catch(() => {
                        setReportFeedback("Report could not be submitted. Please retry.");
                      })
                      .finally(() => {
                        setReportBusy(false);
                      });
                  }}
                />
              </>
            )}
          </>
        )}
        {sheet === "manage" && group && (
          <>
            <Copy>{group.members.length} members</Copy>
            {group.members.map((member) => (
              <View key={member.id} style={{ gap: 8 }}>
                <Copy>
                  {member.name}
                  {member.id === group.owner_profile_id ? " · Owner" : ""}
                </Copy>
                {ownProfile === group.owner_profile_id && member.id !== ownProfile && (
                  <MessageButton
                    label={`Remove ${member.name}`}
                    disabled={secure.busy}
                    onPress={() => {
                      void controller
                        .act((client) => client.remove(group.id, member.id))
                        .then(() => controller.refresh());
                    }}
                  />
                )}
              </View>
            ))}
            {ownProfile === group.owner_profile_id && (
              <>
                <Copy kind="title">Add member</Copy>
                <Copy muted>
                  Adding a member rotates group encryption keys automatically. Compare their device
                  fingerprint in Security &amp; Devices before sending.
                </Copy>
                {(inbox.data?.contacts ?? [])
                  .filter((c) => !group.members.some((m) => m.id === c.id))
                  .map((contact) => (
                    <MessageButton
                      key={contact.id}
                      label={`Add ${contact.name}`}
                      disabled={secure.busy}
                      onPress={() => {
                        void controller
                          .act((client) => client.add(group.id, contact.id))
                          .then(() => controller.refresh());
                      }}
                    />
                  ))}
                {!(inbox.data?.contacts ?? []).some(
                  (c) => !group.members.some((m) => m.id === c.id),
                ) && <Copy muted>All mutual contacts are already in this squad.</Copy>}
              </>
            )}
          </>
        )}
        {sheet === "security" && (
          <>
            {secure.device ? (
              <>
                <Copy kind="title">This device’s safety number</Copy>
                <Copy muted>
                  Compare fingerprints through a trusted channel before confirming a contact.
                </Copy>
                <Text
                  selectable
                  style={{
                    color: colors.text,
                    fontFamily: "JetBrainsMono",
                    fontSize: 14,
                    lineHeight: 22,
                  }}
                >
                  {fingerprint(secure.device.bundle)}
                </Text>
              </>
            ) : (
              <Copy>Device details appear after secure setup completes.</Copy>
            )}
            {group &&
              group.kind !== "public" &&
              group.devices
                .filter((d) => d.deviceId !== secure.device?.bundle.deviceId)
                .map((d) => (
                  <View key={d.deviceId} style={{ gap: 10 }}>
                    <Copy kind="title">
                      {group.members.find((m) => m.id === d.profileId)?.name ?? "Contact"}
                    </Copy>
                    <Text
                      selectable
                      style={{
                        color: colors.text,
                        fontFamily: "JetBrainsMono",
                        fontSize: 14,
                        lineHeight: 22,
                      }}
                    >
                      {fingerprint(d)}
                    </Text>
                    <MessageInput
                      label={`Compared fingerprint for ${d.deviceId}`}
                      value={confirmation[d.deviceId] ?? ""}
                      onChange={(value) =>
                        setConfirmation((old) => ({ ...old, [d.deviceId]: value }))
                      }
                      maxLength={64}
                    />
                    <MessageButton
                      label={
                        secure.pins[d.deviceId] === fingerprint(d)
                          ? "Verified"
                          : "Confirm comparison"
                      }
                      disabled={
                        !ready ||
                        secure.busy ||
                        secure.pins[d.deviceId] === fingerprint(d) ||
                        !confirmation[d.deviceId]?.trim()
                      }
                      onPress={() => {
                        void controller
                          .act((client) => client.pin(d, confirmation[d.deviceId].trim()))
                          .then((result) => {
                            if (result.ok) setConfirmation((old) => ({ ...old, [d.deviceId]: "" }));
                          });
                      }}
                    />
                  </View>
                ))}
            <Copy kind="title">Linked devices</Copy>
            {secure.devices.map((d, index) => (
              <View key={d.device_id} style={{ gap: 8 }}>
                <Copy>
                  {d.device_id === secure.device?.bundle.deviceId
                    ? "This device"
                    : `Linked device ${index + 1}`}
                  {d.revoked_at !== null ? " · Revoked" : ""}
                </Copy>
                <Copy kind="small" muted>
                  {d.device_id}
                </Copy>
                {d.revoked_at === null && (
                  <MessageButton
                    label={
                      d.device_id === secure.device?.bundle.deviceId
                        ? "Revoke this device"
                        : `Revoke linked device ${index + 1}`
                    }
                    disabled={secure.busy}
                    onPress={() => {
                      void controller
                        .act((client) => client.revoke(d.device_id))
                        .then(async (result) => {
                          if (!result.ok) return;
                          if (d.device_id === secure.device?.bundle.deviceId) {
                            controller.retire();
                            setSheet(null);
                          } else await controller.refresh();
                        });
                    }}
                  />
                )}
              </View>
            ))}
            <Copy muted>
              Offline devices receive queued ciphertext for up to 14 days. “Delivered” appears once
              every recipient device acknowledges and is saved locally on this device.
            </Copy>
            <SecurityExplainerScreen mode={mode} />
            {!!secure.accountId && (
              <>
                <MessageButton
                  label={reset ? "Cancel local reset" : "Reset local encrypted data"}
                  onPress={() => setReset(!reset)}
                />
                {reset && (
                  <>
                    <Copy>
                      This erases this account’s keys and local encrypted history on this device.
                      Other devices keep their copies. Revoke this device first if possible.
                    </Copy>
                    <MessageButton
                      label="Confirm erase local encrypted data"
                      disabled={secure.busy}
                      onPress={() => {
                        void controller.reset().then(() => {
                          setReset(false);
                          setSheet(null);
                        });
                      }}
                    />
                  </>
                )}
              </>
            )}
          </>
        )}
      </MessageSheet>
    </View>
  );
}

function LegacyArchive({ api, profile, flare }: Pick<Props, "api" | "profile" | "flare">) {
  const [peer, setPeer] = useState(""),
    [before, setBefore] = useState<number>();
  const inbox = usePublicResource(
    useCallback(
      (signal) => api.request("/api/social/messages", parseMessageInbox, { signal }),
      [api],
    ),
  );
  const history = usePublicResource(
    useCallback(
      async (signal) =>
        peer
          ? api.request(
              `/api/social/messages/${socialId(peer)}${before ? `?before=${before}` : ""}`,
              parseMessageHistory,
              { signal },
            )
          : null,
      [api, peer, before],
    ),
  );
  return (
    <View testID="legacy-archive" style={{ gap: 20 }}>
      <Copy kind="h2">Legacy archive</Copy>
      <Copy muted>
        Read-only history from earlier, unencrypted conversations. New private messages belong in
        Chats.
      </Copy>
      {!peer ? (
        <>
          <SocialStatus resource={inbox} />
          {inbox.data?.conversations.map((row) => (
            <MessageButton
              key={row.id}
              label={`Open archive with ${row.peer.name}`}
              onPress={() => {
                setPeer(row.peer.id);
                setBefore(undefined);
              }}
            />
          ))}
          {inbox.data?.conversations.length === 0 && <Copy muted>No archived conversations.</Copy>}
        </>
      ) : (
        <>
          <MessageButton label="Back to archive" onPress={() => setPeer("")} />
          <SocialStatus resource={history} />
          {history.data && (
            <>
              <Copy kind="title">{history.data.profile.name}</Copy>
              <MessageButton label="View profile" onPress={() => profile(peer)} />
              {history.data.items.map((m) => (
                <View key={m.id} style={{ gap: 8 }}>
                  <Copy>{m.body}</Copy>
                  <Copy kind="small" muted>
                    {new Date(m.createdAt).toLocaleString()}
                  </Copy>
                  {m.flare && (
                    <MessageButton label="Open archived Flare" onPress={() => flare(m.flare!.id)} />
                  )}
                  {m.sharedFlare && !m.flare && <Copy muted>Flare unavailable</Copy>}
                </View>
              ))}
              {history.data.next !== null && (
                <MessageButton
                  label="Earlier messages"
                  onPress={() => setBefore(history.data!.next!)}
                />
              )}
              {before !== undefined && (
                <MessageButton label="Latest messages" onPress={() => setBefore(undefined)} />
              )}
            </>
          )}
        </>
      )}
    </View>
  );
}

function MessageBubble({
  item,
  own,
  statusLabel,
  onReport,
  flare,
}: {
  item: LocalHistoryItem;
  own: boolean;
  statusLabel?: string;
  onReport?: () => void;
  flare: (id: string) => void;
}) {
  const colors = useThemeColors();
  const match = item.body.match(/(?:^|\n)https:\/\/tngo\.tv\/social\/flares\/([A-Za-z0-9_-]+)$/);
  const expiryLabel =
    item.expiresAt !== null
      ? item.expiresAt - item.createdAt > 86400000
        ? " · Disappears (7d)"
        : " · Disappears (24h)"
      : "";
  return (
    <View style={{ alignItems: own ? "flex-end" : "flex-start", gap: 4 }}>
      <View
        style={{
          maxWidth: "90%",
          padding: 14,
          gap: 8,
          borderRadius: 8,
          backgroundColor: own ? colors.tint : colors.raised,
        }}
      >
        <Copy>{item.body}</Copy>
        {match && <MessageButton label="Open Flare" onPress={() => flare(match[1])} />}
        <Copy kind="small" muted>
          {new Date(item.createdAt).toLocaleTimeString()} ·{" "}
          {statusLabel ?? (own ? "Delivery unconfirmed" : "Received")}
          {expiryLabel}
        </Copy>
        {!own && onReport && <MessageButton label="Report message" onPress={onReport} />}
      </View>
    </View>
  );
}
function MessageButton({
  label,
  onPress,
  disabled = false,
  primary = false,
  selected,
  icon,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  primary?: boolean;
  selected?: boolean;
  icon?: "timer";
}) {
  const colors = useThemeColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled, ...(selected === undefined ? {} : { selected }) }}
      disabled={disabled}
      onPress={onPress}
      style={{
        minHeight: 44,
        paddingHorizontal: 14,
        paddingVertical: 10,
        borderRadius: 6,
        borderWidth: 1,
        borderColor: selected ? colors.olive : colors.border,
        backgroundColor: primary ? "#C6D92C" : selected ? colors.tint : colors.raised,
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "center",
        gap: 6,
        opacity: disabled ? 0.6 : 1,
      }}
    >
      {icon === "timer" && <TngoDisappearingTimerIcon size={18} color={colors.text} />}
      <Copy kind="small" style={{ color: primary ? "#111315" : colors.text, flexShrink: 1 }}>
        {label}
      </Copy>
    </Pressable>
  );
}
function MessageInput({
  label,
  value,
  onChange,
  maxLength = 100,
  multiline = false,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  maxLength?: number;
  multiline?: boolean;
}) {
  const colors = useThemeColors();
  return (
    <TextInput
      accessibilityLabel={label}
      placeholder={label}
      placeholderTextColor={colors.muted}
      value={value}
      onChangeText={onChange}
      maxLength={maxLength}
      multiline={multiline}
      autoCapitalize="none"
      style={{
        minHeight: multiline ? 88 : 48,
        padding: 12,
        borderWidth: 1,
        borderColor: colors.border,
        borderRadius: 6,
        color: colors.text,
        backgroundColor: colors.panel,
        fontFamily: "Inter",
        fontSize: 16,
        lineHeight: 24,
      }}
    />
  );
}
function MessageSheet({
  visible,
  title,
  close,
  children,
}: {
  visible: boolean;
  title: string;
  close: () => void;
  children: React.ReactNode;
}) {
  const colors = useThemeColors();
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={close}>
      <View style={{ flex: 1, justifyContent: "flex-end", backgroundColor: "#00000099" }}>
        <ScrollView
          accessibilityViewIsModal
          style={{ maxHeight: "90%", backgroundColor: colors.panel }}
          contentContainerStyle={{ padding: 20, gap: 20 }}
          keyboardShouldPersistTaps="handled"
        >
          <View style={{ flexDirection: "row", gap: 12, alignItems: "center" }}>
            <Copy kind="h2" style={{ flex: 1 }}>
              {title}
            </Copy>
            <MessageButton label="Close" onPress={close} />
          </View>
          {children}
        </ScrollView>
      </View>
    </Modal>
  );
}
