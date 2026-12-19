import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AppState, Pressable, Text, TextInput, View } from "react-native";
import { randomUUID, getRandomBytes } from "expo-crypto";
import { useAuth } from "@clerk/expo";
import { Action, Copy, SlotMedia, FoundationIcon } from "./foundations.tsx";
import {
  SocialInput,
  SocialStatus,
  SocialTab,
  ReportButton,
  useSocialMutation,
} from "./social-screens.tsx";
import { usePublicResource } from "./public-resource.ts";
import {
  parseSocialMe,
  parseSocialFeed,
  socialId,
  socialOK,
  type SocialApi,
} from "./social-data.ts";
import {
  createE2eeTransport,
  parseMessageHistory,
  parseMessageInbox,
  parseMessageSent,
} from "./messages-data.ts";
import { useThemeColors } from "./theme.ts";
import {
  createE2eeSession,
  fingerprint,
  type DeviceSecrets,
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
import { SocialImage } from "./social-media.tsx";
import { AppError, errorMessage } from "./contracts.ts";

export function MessagesScreen({
  api,
  width,
  peerId,
  sharedFlareId,
  open,
  profile,
  flare,
}: {
  api: SocialApi;
  width: number;
  peerId?: string;
  sharedFlareId?: string;
  open: (peer?: string, sharedFlareId?: string) => void;
  profile: (id: string) => void;
  flare: (id: string) => void;
}) {
  const colors = useThemeColors();
  const inbox = usePublicResource(
    useCallback(
      (signal) => api.request("/api/social/messages", parseMessageInbox, { signal }),
      [api],
    ),
  );
  const me = usePublicResource(
    useCallback((signal) => api.request("/api/social/me", parseSocialMe, { signal }), [api]),
  );
  const [before, setBefore] = useState<number>();
  const history = usePublicResource(
    useCallback(
      async (signal) => {
        if (!peerId) return null;
        const path = "/api/social/messages/" + socialId(peerId);
        const readPath = path + (before ? "?before=" + before : "");
        const data = await api.request(readPath, parseMessageHistory, { signal });
        const last = data.items.at(-1);
        if (!signal.aborted && last)
          await api.request(path + "/read", socialOK, {
            body: { throughSequence: last.sequence },
            idempotencyKey: randomUUID(),
            signal,
          });
        return data;
      },
      [api, peerId, before],
    ),
  );
  const published = usePublicResource(
    useCallback((signal) => api.request("/api/social/flares", parseSocialFeed, { signal }), [api]),
  );
  const [search, setSearch] = useState(""),
    [tab, setTab] = useState("All"),
    [creating, setCreating] = useState(false);
  const [body, setBody] = useState(""),
    [shareId, setShareId] = useState(sharedFlareId),
    [attaching, setAttaching] = useState(false);
  const pending = useRef<{ id: string; body: string; flareId: string | null } | null>(null),
    mutation = useSocialMutation();
  const rows = creating
    ? (inbox.data?.contacts.map((peer) => ({
        peer,
        preview: peer.type,
        unread: 0,
        messageId: undefined as string | undefined,
      })) ?? [])
    : (inbox.data?.conversations ?? []);
  const available = (published.data ?? []).filter((item) => item.status === "published");
  const visible = rows.filter(
    (row) =>
      row.peer.name.toLowerCase().includes(search.toLowerCase()) &&
      (tab !== "Unread" || row.unread > 0),
  );
  return (
    <View style={{ padding: 20, paddingTop: 24, gap: 32, width: width + 40 }}>
      <TngoMessagesIcon color={colors.text} />
      <EncryptedMessagesPanel contacts={inbox.data?.contacts ?? []} />
      <View style={{ flexDirection: "row", alignItems: "center", gap: 24 }}>
        <Copy kind="h2" style={{ color: colors.accent }}>
          Messages
        </Copy>
        <Action
          label={peerId ? "Back" : creating ? "Back" : "New message"}
          small
          raised={!!peerId}
          onPress={() => (peerId ? open() : setCreating(!creating))}
        />
      </View>
      {!peerId ? (
        <>
          <View style={{ flexDirection: "row", gap: 24 }}>
            {["All", "Unread", "Requests"].map((name) => (
              <SocialTab
                key={name}
                label={name}
                selected={tab === name}
                onPress={() => setTab(name)}
              />
            ))}
          </View>
          <SocialInput label="Search" value={search} onChange={setSearch} maxLength={100} />
          <SocialStatus resource={inbox} />
          {visible.length && tab !== "Requests"
            ? visible.map((row) => (
                <View
                  key={row.peer.id}
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 16,
                    padding: 16,
                    backgroundColor: colors.panel,
                  }}
                >
                  <FoundationIcon name="Account" />
                  <View style={{ flex: 1, gap: 4 }}>
                    <Copy kind="title" style={{ lineHeight: 23 }}>
                      {row.peer.name}
                    </Copy>
                    <Copy kind="small" muted style={{ lineHeight: 20 }}>
                      {row.preview || row.peer.type}
                      {row.unread ? " · " + row.unread : ""}
                    </Copy>
                  </View>
                  <Action label="Open" small raised onPress={() => open(row.peer.id, shareId)} />
                  <ReportButton
                    api={api}
                    type={row.messageId ? "message" : "profile"}
                    id={row.messageId ?? row.peer.id}
                  />
                </View>
              ))
            : [0, 1, 2, 3, 4, 5].map((n) => (
                <View
                  key={n}
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 16,
                    padding: 16,
                    backgroundColor: colors.panel,
                  }}
                >
                  <FoundationIcon name="Account" />
                  <View style={{ flex: 1, gap: 4 }}>
                    <Copy kind="title" style={{ lineHeight: 23 }}>
                      Title
                    </Copy>
                    <Copy kind="small" muted style={{ lineHeight: 20 }}>
                      Label
                    </Copy>
                  </View>
                  <Action
                    label="Open"
                    small
                    raised
                    disabled
                    dimDisabled={false}
                    onPress={() => {}}
                  />
                  <Action
                    label="Report"
                    small
                    secondary
                    disabled
                    dimDisabled={false}
                    onPress={() => {}}
                  />
                </View>
              ))}
        </>
      ) : (
        <>
          <SocialStatus resource={history} />
          {history.data && (
            <>
              <View style={{ flexDirection: "row", gap: 12, alignItems: "center" }}>
                <FoundationIcon name="Account" />
                <View>
                  <Copy kind="title">{history.data.profile.name}</Copy>
                  <Copy kind="small" muted>
                    {history.data.profile.type}
                  </Copy>
                </View>
              </View>
              <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
                <Action label="Profile" small raised onPress={() => profile(peerId)} />
                <Action
                  label={history.data.muted ? "Unmute" : "Mute"}
                  small
                  raised
                  disabled={mutation.blocked}
                  onPress={() =>
                    void mutation.run(async (signal) => {
                      await api.request("/api/social/messages/" + peerId + "/mute", socialOK, {
                        body: { muted: !history.data?.muted },
                        idempotencyKey: randomUUID(),
                        signal,
                      });
                      if (!signal.aborted) history.retry();
                    })
                  }
                />
                <Action
                  label="Block"
                  small
                  raised
                  disabled={mutation.blocked}
                  onPress={() =>
                    void mutation.run(async (signal) => {
                      await api.request("/api/social/profiles/" + peerId + "/block", socialOK, {
                        body: { on: true },
                        idempotencyKey: randomUUID(),
                        signal,
                      });
                      if (!signal.aborted) open();
                    })
                  }
                />
              </View>
              {(history.data.next != null || before) && (
                <View style={{ flexDirection: "row", gap: 8 }}>
                  {history.data.next != null && (
                    <Action
                      label="Earlier messages"
                      small
                      raised
                      onPress={() => setBefore(history.data!.next!)}
                    />
                  )}{" "}
                  {!!before && (
                    <Action
                      label="Latest messages"
                      small
                      raised
                      onPress={() => setBefore(undefined)}
                    />
                  )}
                </View>
              )}
              {history.data.items.length
                ? history.data.items.map((message) => (
                    <View
                      key={message.id}
                      style={{
                        gap: 8,
                        alignItems: message.senderId === me.data?.id ? "flex-end" : "flex-start",
                      }}
                    >
                      <View
                        style={{
                          minHeight: 72,
                          padding: 12,
                          width: width * 0.78,
                          justifyContent: "center",
                          backgroundColor: colors.placeholder,
                        }}
                      >
                        {!!message.body && <Copy kind="small">{message.body}</Copy>}
                        {message.sharedFlare &&
                          (message.flare ? (
                            <>
                              <Action
                                label="Flare"
                                small
                                raised
                                onPress={() => flare(message.flare!.id)}
                              />
                              {message.flare.images[0] && (
                                <SocialImage
                                  api={api}
                                  image={message.flare.images[0]}
                                  width={Math.min(108, width * 0.6)}
                                />
                              )}
                            </>
                          ) : (
                            <Copy kind="small" muted>
                              Flare unavailable
                            </Copy>
                          ))}
                      </View>
                      <ReportButton api={api} type="message" id={message.id} />
                    </View>
                  ))
                : [0, 1, 2, 3].map((n) => (
                    <View key={n} style={{ gap: 8, alignItems: n % 2 ? "flex-end" : "flex-start" }}>
                      <View
                        style={{
                          minHeight: 72,
                          padding: 12,
                          width: width * 0.78,
                          justifyContent: "center",
                          backgroundColor: colors.placeholder,
                        }}
                      >
                        <Copy kind="small" muted>
                          Message · 3 lines
                        </Copy>
                      </View>
                      <Action
                        label="Report"
                        small
                        secondary
                        disabled
                        dimDisabled={false}
                        onPress={() => {}}
                      />
                    </View>
                  ))}
              <SocialInput label="Message" value={body} onChange={setBody} maxLength={2000} />
              <Action label="Attach" small raised onPress={() => setAttaching(!attaching)} />
              {shareId && (
                <Action
                  label="Remove Flare"
                  small
                  secondary
                  onPress={() => setShareId(undefined)}
                />
              )}{" "}
              {attaching && (
                <View style={{ gap: 12 }}>
                  <Copy kind="title">Flares</Copy>
                  {available.length ? (
                    available.map((item) => (
                      <Action
                        key={item.id}
                        label={item.caption || "Flare"}
                        small
                        raised
                        onPress={() => {
                          setShareId(item.id);
                          setAttaching(false);
                        }}
                      />
                    ))
                  ) : (
                    <SlotMedia width={Math.min(108, width)} kind="flare" />
                  )}
                </View>
              )}
              <Action
                label="Send"
                small
                disabled={mutation.blocked || (!body.trim() && !shareId)}
                onPress={() =>
                  void mutation.run(async (signal) => {
                    const previous = pending.current;
                    if (
                      !previous ||
                      previous.body !== body.trim() ||
                      previous.flareId !== (shareId ?? null)
                    )
                      pending.current = {
                        id: randomUUID(),
                        body: body.trim(),
                        flareId: shareId ?? null,
                      };
                    const input = pending.current!;
                    await api.request("/api/social/messages/" + peerId, parseMessageSent, {
                      body: input,
                      idempotencyKey: input.id,
                      signal,
                    });
                    if (!signal.aborted) {
                      pending.current = null;
                      setBody("");
                      setShareId(undefined);
                      setBefore(undefined);
                      history.retry();
                      inbox.retry();
                    }
                  })
                }
              />
            </>
          )}
          {!!mutation.error && (
            <>
              <Copy>
                {mutation.error instanceof AppError
                  ? errorMessage[mutation.error.code]
                  : errorMessage.UNAVAILABLE}
              </Copy>
              <Action label="Retry" small secondary onPress={mutation.reset} />
            </>
          )}
        </>
      )}
    </View>
  );
}

function EncryptedMessagesPanel({ contacts }: { contacts: { id: string; name: string }[] }) {
  const { getToken, userId } = useAuth(),
    palette = useThemeColors();
  const transport = useMemo(
    () => createE2eeTransport(() => (userId ? getToken() : Promise.resolve(null))),
    [getToken, userId],
  );
  const [capability, setCapability] = useState<{ accountId: string } | null>(null);
  const [session, setSession] = useState<ReturnType<typeof createE2eeSession> | null>(null);
  const [local, setLocal] = useState<Awaited<ReturnType<typeof openAccountE2eeData>> | null>(null);
  const [device, setDevice] = useState<DeviceSecrets | null>(null);
  const [groups, setGroups] = useState<GroupMetadata[]>([]),
    [selected, setSelected] = useState("");
  const [ownDevices, setOwnDevices] = useState<
    { device_id: string; revoked_at: number | null; prekey_expires_at: number }[]
  >([]);
  const [directory, setDirectory] = useState<{
    rooms: { id: string; name: string; event_id: string }[];
    events: { id: string; name: string }[];
  }>({ rooms: [], events: [] });
  const [resetConfirmed, setResetConfirmed] = useState(false);
  const [history, setHistory] = useState<LocalHistoryItem[]>([]),
    [pins, setPins] = useState<Record<string, string>>({});
  const [name, setName] = useState(""),
    [members, setMembers] = useState<string[]>([]),
    [event, setEvent] = useState("");
  const [body, setBody] = useState(""),
    [confirmation, setConfirmation] = useState(""),
    [timer, setTimer] = useState(false);
  const [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const alive = useRef(true),
    running = useRef(false);
  useEffect(() => {
    alive.current = true;
    void transport
      .request()
      .then((c) => {
        if (alive.current && c.enabled === true && typeof c.accountId === "string")
          setCapability({ accountId: c.accountId });
      })
      .catch(() => {});
    return () => {
      alive.current = false;
      transport.clear();
    };
  }, [transport]);
  useEffect(() => () => session?.close(), [session]);
  const sync = useCallback(async () => {
    if (!session || !local || running.current || AppState.currentState !== "active") return;
    running.current = true;
    try {
      const rows = await session.groups();
      const data = await session.poll();
      const rooms = await session.rooms();
      const devices = await session.devices();
      if (alive.current) {
        setGroups(rows);
        setDirectory(rooms);
        setOwnDevices(devices);
        setHistory(data.history);
        setPins(data.pins);
      }
    } catch {
      if (alive.current)
        setError(
          "Encrypted sync failed. Keep both devices online and retry. Nothing was sent through legacy messaging.",
        );
    } finally {
      running.current = false;
    }
  }, [session, local]);
  useEffect(() => {
    if (!session) return;
    void Promise.resolve().then(sync);
    const interval = setInterval(() => void sync(), 4000);
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") void sync();
      else setHistory([]);
    });
    return () => {
      clearInterval(interval);
      subscription.remove();
    };
  }, [session, sync]);
  const act = async (action: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await action();
    } catch {
      if (alive.current)
        setError(
          "Encrypted action could not complete. Verify fingerprints, membership and connectivity, then retry.",
        );
    } finally {
      if (alive.current) setBusy(false);
    }
  };
  if (!capability) return null;
  const group = groups.find((g) => g.id === selected);
  const textStyle = { color: palette.text, fontSize: 15, lineHeight: 22 };
  const inputStyle = {
    borderWidth: 1,
    borderColor: palette.border,
    color: palette.text,
    backgroundColor: palette.panel,
    padding: 12,
    minHeight: 44,
  };
  return (
    <View
      style={{
        padding: 16,
        gap: 12,
        backgroundColor: palette.panel,
        borderWidth: 1,
        borderColor: palette.border,
      }}
    >
      <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
        <TngoE2eeLockIcon color={palette.text} />
        <Text style={{ ...textStyle, fontWeight: "700" }}>Device-encrypted messaging</Text>
      </View>
      <Text style={textStyle}>
        Private message bodies are encrypted; group names and membership are visible to the service.
        The relay holds encrypted envelopes in memory for up to 60 seconds. Restarts can lose them;
        offline delivery is not guaranteed.
      </Text>
      {!session ? (
        <EncryptedMessageButton
          key={"Enable on this device"}
          label={"Enable on this device"}
          onPress={() =>
            void act(async () => {
              const storage = await openAccountE2eeData(capability.accountId);
              const keys = await storage.device();
              const client = createE2eeSession(
                keys,
                storage,
                (input) => transport.request(input),
                getRandomBytes,
              );
              await client.enroll();
              if (!alive.current) {
                client.close();
                return;
              }
              setLocal(storage);
              setDevice(keys);
              setSession(client);
            })
          }
          disabled={busy}
          palette={palette}
        />
      ) : (
        <>
          {device && (
            <>
              <Text style={textStyle}>
                Your device fingerprint — compare through a trusted channel:
              </Text>
              <Text selectable style={textStyle}>
                {fingerprint(device.bundle)}
              </Text>
            </>
          )}
          {
            <EncryptedMessageButton
              key={"Retry encrypted sync"}
              label={"Retry encrypted sync"}
              onPress={() => void sync()}
              disabled={busy}
              palette={palette}
            />
          }
          <Text style={textStyle}>
            Your other encrypted devices. Revoking rotates keys in their groups.
          </Text>
          {ownDevices
            .filter((d) => d.device_id !== device?.bundle.deviceId && d.revoked_at === null)
            .map((d) => (
              <EncryptedMessageButton
                key={"Revoke device " + d.device_id}
                label={"Revoke device " + d.device_id}
                onPress={() =>
                  void act(async () => {
                    await session.revoke(d.device_id);
                    await sync();
                  })
                }
                disabled={busy}
                palette={palette}
              />
            ))}
          <Text style={textStyle}>
            Delivery remains unconfirmed until acknowledged. Expired sends need a new explicit Send.
          </Text>
          {groups.map((g) => (
            <EncryptedMessageButton
              key={g.name}
              label={g.name}
              onPress={() => setSelected(g.id)}
              disabled={false}
              palette={palette}
            />
          ))}
          <View style={{ flexDirection: "row", gap: 8 }}>
            <TngoGroupSquadIcon color={palette.text} />
            <Text style={textStyle}>+ New Group</Text>
          </View>
          <TextInput
            accessibilityLabel="Group name"
            value={name}
            onChangeText={setName}
            maxLength={80}
            style={inputStyle}
          />
          {contacts.map((c) => (
            <EncryptedMessageButton
              key={(members.includes(c.id) ? "✓ " : "") + c.name}
              label={(members.includes(c.id) ? "✓ " : "") + c.name}
              onPress={() =>
                setMembers((old) =>
                  old.includes(c.id) ? old.filter((id) => id !== c.id) : [...old, c.id],
                )
              }
              disabled={false}
              palette={palette}
            />
          ))}
          <Text style={textStyle}>Event (optional for private groups)</Text>
          {
            <EncryptedMessageButton
              key={event ? "Clear event" : "No event selected"}
              label={event ? "Clear event" : "No event selected"}
              onPress={() => setEvent("")}
              disabled={false}
              palette={palette}
            />
          }
          {directory.events.map((e) => (
            <EncryptedMessageButton
              key={(event === e.id ? "✓ " : "") + e.name}
              label={(event === e.id ? "✓ " : "") + e.name}
              onPress={() => setEvent(e.id)}
              disabled={false}
              palette={palette}
            />
          ))}
          <Text style={textStyle}>
            Public Event Match Rooms — not private. Any signed-in member can join or rejoin. No
            server history is available.
          </Text>
          {directory.rooms.map((room) => (
            <EncryptedMessageButton
              key={"Join " + room.name}
              label={"Join " + room.name}
              onPress={() =>
                void act(async () => {
                  const g = await session.join(room.id);
                  setGroups(await session.groups());
                  setSelected(g.id);
                })
              }
              disabled={busy}
              palette={palette}
            />
          ))}
          {
            <EncryptedMessageButton
              key={"Create public event room"}
              label={"Create public event room"}
              onPress={() =>
                void act(async () => {
                  const g = await session.create(
                    directory.events.find((e) => e.id === event)?.name.slice(0, 80) ?? "Event room",
                    "public",
                    [],
                    event,
                  );
                  setGroups(await session.groups());
                  setDirectory(await session.rooms());
                  setSelected(g.id);
                })
              }
              disabled={busy || !event}
              palette={palette}
            />
          }
          {
            <EncryptedMessageButton
              key={"Create encrypted group"}
              label={"Create encrypted group"}
              onPress={() =>
                void act(async () => {
                  if (!session) return;
                  const g = await session.create(name, "squad", members, event.trim() || null);
                  setGroups(await session.groups());
                  setSelected(g.id);
                  setName("");
                  setMembers([]);
                })
              }
              disabled={busy || !name.trim() || !members.length}
              palette={palette}
            />
          }
          {
            <EncryptedMessageButton
              key={"Create encrypted team"}
              label={"Create encrypted team"}
              onPress={() =>
                void act(async () => {
                  const g = await session.create(name, "team", members, event || null);
                  setGroups(await session.groups());
                  setSelected(g.id);
                })
              }
              disabled={busy || !name.trim() || !members.length}
              palette={palette}
            />
          }
          {members.length === 1 && (
            <EncryptedMessageButton
              key={"Start encrypted DM"}
              label={"Start encrypted DM"}
              onPress={() =>
                void act(async () => {
                  if (!session) return;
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
              disabled={busy}
              palette={palette}
            />
          )}
          {group && (
            <>
              <Text style={{ ...textStyle, fontWeight: "700" }}>
                {group.name} · {group.kind === "public" ? "public room" : "encrypted"}
              </Text>
              {group.event_id && <Text style={textStyle}>Event: {group.event_id}</Text>}
              <Text style={textStyle}>
                Verify every device before sending. New devices and membership changes require fresh
                keys.
              </Text>
              {group.kind === "public" && (
                <Text style={textStyle}>
                  This room is not private. Device identities are not verified out of band.
                </Text>
              )}
              {(group.kind === "public" ? [] : group.devices)
                .filter((d) => d.deviceId !== device?.bundle.deviceId)
                .map((d) => (
                  <View key={d.deviceId} style={{ gap: 8 }}>
                    <Text style={textStyle}>
                      {group.members.find((m) => m.id === d.profileId)?.name ?? "Member"} ·{" "}
                      {d.deviceId}
                    </Text>
                    <Text selectable style={textStyle}>
                      {fingerprint(d)}
                    </Text>
                    <TextInput
                      accessibilityLabel={"Verified fingerprint for " + d.deviceId}
                      value={confirmation}
                      onChangeText={setConfirmation}
                      maxLength={64}
                      autoCapitalize="none"
                      style={inputStyle}
                    />
                    {
                      <EncryptedMessageButton
                        key={
                          pins[d.deviceId] === fingerprint(d)
                            ? "Device verified"
                            : "Confirm compared fingerprint"
                        }
                        label={
                          pins[d.deviceId] === fingerprint(d)
                            ? "Device verified"
                            : "Confirm compared fingerprint"
                        }
                        onPress={() =>
                          void act(async () => {
                            await session?.pin(d, confirmation.trim());
                            if (local) setPins((await local.read()).pins);
                            setConfirmation("");
                          })
                        }
                        disabled={busy || pins[d.deviceId] === fingerprint(d)}
                        palette={palette}
                      />
                    }
                  </View>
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
                  <EncryptedMessageButton
                    key={"Remove " + m.name}
                    label={"Remove " + m.name}
                    onPress={() =>
                      void act(async () => {
                        await session?.remove(group.id, m.id);
                        await sync();
                      })
                    }
                    disabled={busy}
                    palette={palette}
                  />
                ))}
              {history
                .filter((m) => m.conversationId === group.id)
                .map((m) => (
                  <Text key={m.senderDeviceId + ":" + m.id} style={textStyle}>
                    {m.body}
                  </Text>
                ))}
              <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
                <TngoDisappearingTimerIcon color={palette.text} />
                {
                  <EncryptedMessageButton
                    key={timer ? "Disappearing: 24 hours" : "Disappearing: Off"}
                    label={timer ? "Disappearing: 24 hours" : "Disappearing: Off"}
                    onPress={() => setTimer((v) => !v)}
                    disabled={false}
                    palette={palette}
                  />
                }
              </View>
              <TextInput
                accessibilityLabel="Encrypted message"
                value={body}
                onChangeText={setBody}
                maxLength={2000}
                multiline
                style={inputStyle}
              />
              {
                <EncryptedMessageButton
                  key={"Send encrypted"}
                  label={"Send encrypted"}
                  onPress={() =>
                    void act(async () => {
                      await session?.send(group.id, body, timer);
                      setBody("");
                      if (local) setHistory((await local.read()).history);
                    })
                  }
                  disabled={busy || !body.trim()}
                  palette={palette}
                />
              }
            </>
          )}
        </>
      )}
      <Text style={textStyle}>
        Reset removes this account's local keys and history. Other devices retain their copies.
        Revoke this device first while enrolled; revoke lost devices from another enrolled device.
      </Text>
      {
        <EncryptedMessageButton
          key={resetConfirmed ? "Cancel local reset" : "Reset local encrypted data"}
          label={resetConfirmed ? "Cancel local reset" : "Reset local encrypted data"}
          onPress={() => setResetConfirmed((v) => !v)}
          disabled={false}
          palette={palette}
        />
      }
      {resetConfirmed && (
        <EncryptedMessageButton
          key={"Confirm erase local encrypted data"}
          label={"Confirm erase local encrypted data"}
          onPress={() =>
            void act(async () => {
              session?.close();
              setSession(null);
              setDevice(null);
              setLocal(null);
              setHistory([]);
              setGroups([]);
              setPins({});
              await clearAccountE2eeData(capability.accountId);
              setResetConfirmed(false);
            })
          }
          disabled={busy}
          palette={palette}
        />
      )}
      {session && device && (
        <EncryptedMessageButton
          key={"Revoke this encrypted device"}
          label={"Revoke this encrypted device"}
          onPress={() =>
            void act(async () => {
              await session.revoke(device.bundle.deviceId);
              session.close();
              setSession(null);
              setDevice(null);
              setHistory([]);
              setGroups([]);
              setError("Device revoked. Reset local encrypted data before enrolling again.");
            })
          }
          disabled={busy}
          palette={palette}
        />
      )}
      {!!error && (
        <Text accessibilityRole="alert" style={textStyle}>
          {error}
        </Text>
      )}
    </View>
  );
}

function EncryptedMessageButton({
  label,
  onPress,
  disabled,
  palette,
}: {
  label: string;
  onPress: () => void;
  disabled: boolean;
  palette: ReturnType<typeof useThemeColors>;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      onPress={onPress}
      style={{
        padding: 12,
        minHeight: 44,
        borderWidth: 1,
        borderColor: palette.border,
        backgroundColor: palette.raised,
        opacity: disabled ? 0.6 : 1,
      }}
    >
      <Text style={{ color: palette.text, fontSize: 15, lineHeight: 22 }}>{label}</Text>
    </Pressable>
  );
}
