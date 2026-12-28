import React, { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  Alert,
  AppState,
  FlatList,
  Keyboard,
  Linking,
  Modal,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";
import { useIsFocused } from "@react-navigation/native";
import { PostHogMaskView } from "posthog-react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { randomUUID } from "expo-crypto";
import {
  CHAT_BODY_LIMIT,
  ChatError,
  chatTitle,
  type ChatItem,
  type ChatSummary,
  type ChatTimer,
} from "../../lib/domain/chat-client.ts";
import { chat as chatSession, useChat } from "./chat-session.ts";
import { shouldAcknowledgeChatRead } from "./chat-visibility.ts";
import { Copy } from "./foundations.tsx";
import { TngoDisappearingTimerIcon, TngoE2eeLockIcon } from "./icons/tngo-icons.tsx";
import { parseMessageContacts, type MessagePeer } from "./messages-data.ts";
import { usePublicResource } from "./public-resource.ts";
import { SecurityExplainerScreen } from "./security-explainer-screen.tsx";
import { reportReasons, socialCreated, socialOK, type SocialApi } from "./social-data.ts";
import { ReportButton, SocialStatus } from "./social-screens.tsx";
import { useThemeColors } from "./theme.ts";
import { useTriggerAuth } from "./trigger-auth.tsx";

const PROBLEMS: Record<string, string> = {
  AUTH_REQUIRED: "Your sign-in has ended. Sign in again to open your messages.",
  CHAT_CLOCK: "This phone's clock is wrong. Set the date and time to automatic, then try again.",
  CHAT_CODE_CHANGED: "The safety code changed while you were comparing. Compare the new one.",
  CHAT_CONFIRM_REQUIRED: "Check this person's new device first.",
  CHAT_DEVICE_LIMIT: "You already use Messages on 10 devices. Switch one off, then try again here.",
  CHAT_FULL: "This chat is full.",
  CHAT_MEMBERSHIP_REQUIRED: "You're no longer in this chat.",
  CHAT_OUTBOX_FULL: "Too many messages are waiting to be sent. Try again once you're back online.",
  CHAT_STORAGE_INVALID: "The messages saved on this phone can't be opened.",
  CHAT_STORAGE_UNAVAILABLE:
    "This phone couldn't save your messages. Check that it has space left, then try again.",
  MESSAGE_ACCESS_REQUIRED: "You can message someone once you both follow each other.",
  RATE_LIMITED: "That's a lot at once. Wait a moment and try again.",
};
const problem = (error: unknown) =>
  PROBLEMS[error instanceof ChatError ? error.code : ""] ??
  "That didn't work. Check your connection and try again.";

type Rooms = {
  rooms: { id: string; name: string; eventId: string }[];
  events: { id: string; name: string }[];
};
type Act = (action: () => Promise<void>) => Promise<void>;

const dayOf = (at: number) =>
  new Date(at).toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" });
const timeOf = (at: number) =>
  new Date(at).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
const agoOf = (at: number) => {
  const minutes = Math.max(0, Math.floor((Date.now() - at) / 60_000));
  if (minutes < 1) return "now";
  if (minutes < 60) return minutes + "m";
  if (minutes < 1440) return Math.floor(minutes / 60) + "h";
  return Math.floor(minutes / 1440) + "d";
};
const statusText = (item: ChatItem, chat: ChatSummary, me: string) =>
  item.status === "waiting"
    ? item.expiresAt !== null
      ? "Waiting to send"
      : chat.kind === "dm"
        ? `Sends when ${chatTitle(chat, me)} opens Messages`
        : "Sends when someone else opens Messages"
    : { sending: "Sending", sent: "Sent", delivered: "Delivered", received: "" }[item.status];
/** Asks before something that can't be undone. */
const sure = (title: string, text: string, label: string, action: () => void) =>
  Alert.alert(title, text, [
    { text: "Cancel", style: "cancel" },
    { text: label, style: "destructive", onPress: action },
  ]);

type Props = {
  api: SocialApi;
  /** A chat, or a person to chat with. Without one, the list. */
  target?: string;
  /** A Flare being shared. */
  sharedFlareId?: string;
  open: (target: string, sharedFlareId?: string) => void;
  back: () => void;
  profile: (id: string) => void;
  flare: (id: string) => void;
};

export function MessagesScreen(props: Props) {
  const { getToken, userId } = useTriggerAuth();
  if (!userId)
    return (
      <Centered title="Messages" text="Sign in to open your messages.">
        {null}
      </Centered>
    );
  return <Messages key={userId} {...props} userId={userId} getToken={getToken} />;
}

function Messages({
  api,
  target,
  sharedFlareId,
  open,
  back,
  profile,
  flare,
  userId,
  getToken,
}: Props & { userId: string; getToken: () => Promise<string | null> }) {
  const session = useChat(true, userId, getToken);
  const contacts = usePublicResource(
    useCallback(
      (signal) => api.request("/api/social/messages", parseMessageContacts, { signal }),
      [api],
    ),
  );
  const [sheet, setSheet] = useState<"chat" | "group" | "security" | "details" | null>(null);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const act: Act = async (action) => {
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
  const show = (next: typeof sheet) => {
    setError("");
    setSheet(next);
  };
  const me = session.profile;
  const chat =
    session.chats.find((known) => known.id === target) ??
    session.chats.find(
      (known) =>
        known.kind === "dm" &&
        known.state !== "closed" &&
        known.members.some((member) => member.id === target && member.id !== me),
    );
  const peer = contacts.data?.find((contact) => contact.id === target);
  const go = (id: string) => {
    show(null);
    open(id, sharedFlareId);
  };
  const ready = session.phase === "ready";
  return (
    <View testID="messages-screen" style={{ flex: 1 }}>
      {!ready ? (
        <NotReady
          phase={session.phase}
          code={session.error}
          openSecurity={() => show("security")}
        />
      ) : !target ? (
        <ChatList
          me={me}
          chats={session.chats}
          sharing={!!sharedFlareId}
          busy={busy}
          error={sheet ? "" : error}
          act={act}
          open={go}
          show={show}
        />
      ) : chat || peer ? (
        <Conversation
          me={me}
          userId={userId}
          modalOpen={sheet !== null}
          chat={chat}
          peer={peer}
          version={session.version}
          offline={session.offline}
          sharedFlareId={sharedFlareId}
          api={api}
          flare={flare}
          details={() => show("details")}
        />
      ) : contacts.data ? (
        <Centered
          title="You can't message this person yet"
          text={PROBLEMS.MESSAGE_ACCESS_REQUIRED}
        />
      ) : (
        <View style={{ padding: 20 }}>
          <SocialStatus resource={contacts} />
        </View>
      )}
      {(sheet === "chat" || sheet === "group") && (
        <Sheet title={sheet === "group" ? "New group" : "New chat"} close={() => show(null)}>
          <SocialStatus resource={contacts} />
          {contacts.data && (
            <NewChat
              group={sheet === "group"}
              contacts={contacts.data}
              busy={busy}
              choose={go}
              createGroup={(name, members) =>
                void act(async () => {
                  const made = await chatSession.act((client) =>
                    client.create(name, "squad", members, null),
                  );
                  go(made.id);
                })
              }
            />
          )}
          <Problem text={error} />
        </Sheet>
      )}
      {sheet === "details" && chat && (
        <Sheet title={chatTitle(chat, me)} close={() => show(null)}>
          <ChatDetails
            me={me}
            chat={chat}
            contacts={contacts.data ?? []}
            api={api}
            busy={busy}
            act={act}
            profile={(id) => {
              show(null);
              profile(id);
            }}
            left={() => {
              show(null);
              back();
            }}
          />
          <Problem text={error} />
        </Sheet>
      )}
      {sheet === "security" && (
        <Sheet title="Security and devices" close={() => show(null)}>
          <Security
            here={session.device}
            devices={session.devices}
            busy={busy || session.phase === "starting"}
            act={act}
          />
          <Problem text={error} />
        </Sheet>
      )}
    </View>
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
  const [title, text] = {
    revoked: [
      "Messages is switched off on this phone",
      "Someone signed in to your account switched this phone off from another device. You can start again here as a new device.",
    ],
    unavailable: [
      "Messages isn't available",
      "Messages is switched off right now. Try again later.",
    ],
    failed: ["Messages couldn't start", PROBLEMS[code] ?? "Check your connection and try again."],
  }[phase] ?? ["Opening your messages", "Unlocking them on this phone."];
  return (
    <Centered title={title} text={text}>
      {phase === "failed" && <Button label="Try again" onPress={() => void chatSession.start()} />}
      {(phase === "revoked" || code === "CHAT_STORAGE_INVALID") && (
        <Button label="Security and devices" onPress={openSecurity} />
      )}
    </Centered>
  );
}

function ChatList({
  me,
  chats,
  sharing,
  busy,
  error,
  act,
  open,
  show,
}: {
  me: string;
  chats: ChatSummary[];
  sharing: boolean;
  busy: boolean;
  error: string;
  act: Act;
  open: (id: string) => void;
  show: (sheet: "chat" | "group" | "security") => void;
}) {
  const colors = useThemeColors();
  const [tab, setTab] = useState<"chats" | "rooms">("chats"),
    [search, setSearch] = useState(""),
    [rooms, setRooms] = useState<Rooms | null>(null);
  const matches = (value: string) => value.toLowerCase().includes(search.trim().toLowerCase());
  const listed = chats.filter(
    (known) =>
      (tab === "rooms") === (known.kind === "public") &&
      matches(chatTitle(known, me)) &&
      // An empty chat someone else started is nothing to look at yet.
      (known.preview || known.owner === me || known.kind !== "dm"),
  );
  const loadRooms = () =>
    act(async () => setRooms(await chatSession.act((client) => client.rooms())));
  const openEvents = rooms?.events.filter(
    (event) =>
      matches(event.name) &&
      !chats.some((chat) => chat.eventId === event.id && chat.state !== "closed"),
  );
  return (
    <ScrollView
      contentContainerStyle={{ padding: 20, gap: 16, flexGrow: 1 }}
      keyboardShouldPersistTaps="handled"
    >
      {sharing && (
        <View style={{ gap: 4 }}>
          <Copy kind="h3">Who should get this Flare?</Copy>
          <Copy muted>Choose a chat or start a new one. The link is ready to send.</Copy>
        </View>
      )}
      <View style={{ flexDirection: "row", gap: 10 }}>
        <Button label="New chat" primary grow onPress={() => show("chat")} />
        <Button label="New group" grow onPress={() => show("group")} />
      </View>
      <View
        accessibilityRole="tablist"
        style={{ flexDirection: "row", borderBottomWidth: 1, borderColor: colors.border }}
      >
        {(["chats", "rooms"] as const).map((item) => (
          <Pressable
            key={item}
            accessibilityRole="tab"
            accessibilityState={{ selected: tab === item }}
            aria-selected={tab === item}
            onPress={() => {
              setTab(item);
              if (item === "rooms") void loadRooms();
            }}
            style={{
              flex: 1,
              minHeight: 48,
              alignItems: "center",
              justifyContent: "center",
              borderBottomWidth: 3,
              borderColor: tab === item ? colors.accent : "transparent",
            }}
          >
            <Copy kind="nav" muted={tab !== item}>
              {item === "chats" ? "Chats" : "Event rooms"}
            </Copy>
          </Pressable>
        ))}
      </View>
      <Field label="Search conversations" value={search} onChange={setSearch} maxLength={100} />
      <Problem text={error} />
      <View>
        {listed.map((known) => {
          const title = chatTitle(known, me);
          return (
            <Pressable
              key={known.id}
              accessibilityRole="button"
              accessibilityLabel={`${title}. ${known.unread ? known.unread + " unread. " : ""}${known.preview || "No messages yet"}`}
              onPress={() => open(known.id)}
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 12,
                minHeight: 72,
                paddingVertical: 12,
                borderBottomWidth: 1,
                borderColor: colors.border,
              }}
            >
              <Initials name={title} />
              <View style={{ flex: 1, gap: 2 }}>
                <Copy kind="title" lines={1}>
                  {title}
                </Copy>
                <Copy kind="small" muted lines={1}>
                  {known.preview || "No messages yet"}
                </Copy>
              </View>
              <View style={{ alignItems: "flex-end", gap: 4 }}>
                {!!known.preview && (
                  <Copy kind="label" muted>
                    {agoOf(known.at)}
                  </Copy>
                )}
                {known.unread > 0 && (
                  <View
                    style={{
                      minWidth: 24,
                      alignItems: "center",
                      paddingHorizontal: 6,
                      paddingVertical: 2,
                      borderRadius: 12,
                      backgroundColor: colors.accent,
                    }}
                  >
                    <Copy kind="label" style={{ color: colors.onAccent }}>
                      {known.unread > 99 ? "99+" : known.unread}
                    </Copy>
                  </View>
                )}
              </View>
            </Pressable>
          );
        })}
        {tab === "rooms" &&
          openEvents?.map((event) => {
            const room = rooms!.rooms.find((known) => known.eventId === event.id);
            return (
              <View
                key={event.id}
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 12,
                  minHeight: 72,
                  paddingVertical: 12,
                  borderBottomWidth: 1,
                  borderColor: colors.border,
                }}
              >
                <Copy kind="title" style={{ flex: 1 }}>
                  {event.name}
                </Copy>
                <Button
                  label={room ? "Join" : "Open room"}
                  spoken={(room ? "Join " : "Open the room for ") + event.name}
                  disabled={busy}
                  onPress={() =>
                    void act(async () => {
                      const joined = await chatSession.act((client) =>
                        room
                          ? client.join(room.id)
                          : client.create(event.name.slice(0, 80), "public", [], event.id),
                      );
                      open(joined.id);
                    })
                  }
                />
              </View>
            );
          })}
        {tab === "rooms" && rooms?.events.length === 0 && (
          <Copy muted>There are no events yet.</Copy>
        )}
        {tab === "chats" && !listed.length && (
          <Copy muted>
            {search
              ? "Nothing matches your search."
              : "Your chats will appear here. Only you and the people in a chat can read it. Not even TNGO can."}
          </Copy>
        )}
      </View>
      {tab === "rooms" && (
        <Copy kind="small" muted>
          Any TNGO member can join an event room and read along, so treat it as public.
        </Copy>
      )}
      <View style={{ flex: 1, justifyContent: "flex-end" }}>
        <Button label="Security and devices" icon="lock" onPress={() => show("security")} />
      </View>
    </ScrollView>
  );
}

/** How much of the screen's bottom the keyboard covers. */
function useKeyboardSpace() {
  const frame = useRef<View>(null);
  const [bottom, setBottom] = useState(0),
    [keyboard, setKeyboard] = useState<number | null>(null);
  useEffect(() => {
    const shown = Keyboard.addListener("keyboardDidShow", (event) =>
      setKeyboard(event.endCoordinates.screenY),
    );
    const hidden = Keyboard.addListener("keyboardDidHide", () => setKeyboard(null));
    return () => {
      shown.remove();
      hidden.remove();
    };
  }, []);
  return {
    frame,
    // Measured from the top of the screen, as the keyboard is. On Android
    // measureInWindow would leave out the status bar.
    measure: () =>
      frame.current?.measure((_x, _y, _w, height, _pageX, pageY) => setBottom(pageY + height)),
    space: keyboard === null ? 0 : Math.max(0, bottom - keyboard),
  };
}

function Conversation({
  me,
  userId,
  modalOpen,
  chat,
  peer,
  version,
  offline,
  sharedFlareId,
  api,
  flare,
  details,
}: {
  me: string;
  userId: string;
  modalOpen: boolean;
  chat?: ChatSummary;
  peer?: MessagePeer;
  version: number;
  offline: boolean;
  sharedFlareId?: string;
  api: SocialApi;
  flare: (id: string) => void;
  details: () => void;
}) {
  const colors = useThemeColors(),
    { frame, measure, space } = useKeyboardSpace();
  const isFocused = useIsFocused();
  const [appState, setAppState] = useState(AppState.currentState ?? "active");
  useEffect(() => {
    const sub = AppState.addEventListener("change", (next) => setAppState(next));
    return () => sub.remove();
  }, []);
  const [items, setItems] = useState<ChatItem[]>([]),
    [more, setMore] = useState(false),
    [pages, setPages] = useState(1);
  const [body, setBody] = useState(
      sharedFlareId ? "https://tngo.tv/social/flares/" + encodeURIComponent(sharedFlareId) : "",
    ),
    [timer, setTimer] = useState<ChatTimer>("off"),
    [choosing, setChoosing] = useState(false),
    [sending, setSending] = useState(false),
    [error, setError] = useState("");
  const [report, setReport] = useState<ChatItem | null>(null);
  const id = chat?.id;
  const acknowledge = shouldAcknowledgeChatRead({
    isFocused,
    appState,
    modalOpen: modalOpen || choosing || report !== null,
    chatId: id,
    activeAccountId: userId,
    loadedAccountId: chatSession.account(),
  });
  useEffect(() => {
    if (!id) return;
    let active = true;
    void chatSession
      .read(id, pages, { acknowledge })
      .then((history) => {
        if (!active || !history) return;
        setItems(history.items);
        setMore(history.more);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [id, pages, version, acknowledge]);
  // The list starts at the bottom, so the newest comes first in it.
  const newestFirst = useMemo(() => [...items].reverse(), [items]);
  const title = chat ? chatTitle(chat, me) : (peer?.name ?? "");
  const nameOf = (who: string) =>
    chat?.members.find((member) => member.id === who)?.name ?? "Former member";
  const waiting = chat?.state === "waiting" && chat.kind !== "public";
  const blocked = !!chat && ["confirm", "closed", "joining"].includes(chat.state);
  const changed = chat?.members
    .filter((member) => chat.changed.includes(member.id))
    .map((member) => member.name);

  const send = async () => {
    const text = body.trim();
    if (!text || sending || blocked) return;
    setSending(true);
    setError("");
    try {
      const target =
        id ??
        (await chatSession.act((client) => client.create("Direct chat", "dm", [peer!.id], null)))
          .id;
      await chatSession.act((client) => client.write(target, text, timer));
      setBody("");
      // From here the message is safely in line. Sending goes on by itself.
      void chatSession.sync();
    } catch (failure) {
      setError(problem(failure));
    } finally {
      setSending(false);
    }
  };
  const status = offline
    ? "You're offline. Timed messages can expire before you reconnect."
    : chat?.state === "joining"
      ? "This phone is being added. It works as soon as someone in the chat is online."
      : waiting
        ? `${chat.kind === "dm" ? title + " hasn't" : "Nobody else has"} opened Messages yet. Messages wait here until then or until they expire.`
        : "";

  return (
    <View ref={frame} onLayout={measure} style={{ flex: 1, paddingBottom: space }}>
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: 12,
          paddingHorizontal: 20,
          paddingBottom: 12,
          borderBottomWidth: 1,
          borderColor: colors.border,
        }}
      >
        <View style={{ flex: 1, gap: 4 }}>
          <Copy kind="h3" lines={1}>
            {title}
          </Copy>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            {chat?.kind !== "public" && <TngoE2eeLockIcon color={colors.mark} size={16} />}
            <Copy kind="label" muted style={{ flexShrink: 1 }}>
              {[
                chat?.kind === "public"
                  ? "Public room, any member can join"
                  : "End-to-end encrypted",
                chat && chat.kind !== "dm"
                  ? chat.members.length === 1
                    ? "1 member"
                    : chat.members.length + " members"
                  : "",
                chat?.kind === "dm" && chat.verified.some((who) => who !== me) ? "Verified" : "",
              ]
                .filter(Boolean)
                .join(" · ")}
            </Copy>
          </View>
        </View>
        {chat && <Button label="Details" onPress={details} />}
      </View>
      <FlatList
        testID="message-history"
        accessibilityLabel={"Messages with " + title}
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingHorizontal: 20, paddingVertical: 12, gap: 10 }}
        inverted={newestFirst.length > 0}
        data={newestFirst}
        keyExtractor={(item) => item.id}
        keyboardShouldPersistTaps="handled"
        // Keeps the place when something new comes in while reading back.
        maintainVisibleContentPosition={{ minIndexForVisible: 0, autoscrollToTopThreshold: 80 }}
        renderItem={({ item, index }) => {
          const before = newestFirst[index + 1];
          return (
            <View style={{ gap: 10 }}>
              {(!before || dayOf(before.at) !== dayOf(item.at)) && (
                <Notice>{dayOf(item.at)}</Notice>
              )}
              {item.kind === "notice" ? (
                <Notice>{item.body}</Notice>
              ) : (
                <Bubble
                  item={item}
                  own={item.profile === me}
                  name={chat?.kind === "dm" ? "" : nameOf(item.profile)}
                  status={chat && item.profile === me ? statusText(item, chat, me) : ""}
                  flare={flare}
                  report={() => setReport(item)}
                />
              )}
            </View>
          );
        }}
        ListFooterComponent={
          more ? (
            <Button label="Earlier messages" onPress={() => setPages((count) => count + 1)} />
          ) : null
        }
        ListEmptyComponent={
          <Notice>
            {chat?.kind === "public"
              ? "You see messages from the moment you join."
              : "Messages here are sealed on your phone and opened only on theirs."}
          </Notice>
        }
      />
      {chat?.state === "confirm" && changed && (
        <View
          accessibilityRole="alert"
          style={{ padding: 20, gap: 12, backgroundColor: colors.raised }}
        >
          <Copy>
            {changed.join(" and ")} {changed.length > 1 ? "are" : "is"} using a new device. You
            compared safety codes before, so check that it really is them.
          </Copy>
          <Button label="Check" onPress={details} />
        </View>
      )}
      {chat?.state === "closed" ? (
        <View style={{ padding: 20 }}>
          <Copy muted>This chat has ended. You can still read it here.</Copy>
        </View>
      ) : (
        <View
          style={{
            gap: 8,
            paddingHorizontal: 20,
            paddingVertical: 12,
            borderTopWidth: 1,
            borderColor: colors.border,
          }}
        >
          {!!status && (
            <Copy kind="small" muted>
              {status}
            </Copy>
          )}
          <View style={{ flexDirection: "row", alignItems: "flex-end", gap: 8 }}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={
                "Disappearing messages: " +
                { off: "never", "24h": "after 24 hours", "7d": "after 7 days" }[timer]
              }
              onPress={() => setChoosing(true)}
              style={{
                minWidth: 44,
                minHeight: 48,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <TngoDisappearingTimerIcon
                color={timer === "off" ? colors.muted : colors.mark}
                size={24}
              />
              {timer !== "off" && <Copy kind="label">{timer}</Copy>}
            </Pressable>
            <View style={{ flex: 1 }}>
              <Field
                label="Message"
                value={body}
                onChange={setBody}
                maxLength={CHAT_BODY_LIMIT}
                multiline
                disabled={blocked}
              />
            </View>
            <Button
              label="Send"
              primary
              disabled={sending || blocked || !body.trim()}
              onPress={() => void send()}
            />
          </View>
          <Problem text={error} />
        </View>
      )}
      {choosing && (
        <Sheet title="Disappearing messages" close={() => setChoosing(false)}>
          <Copy muted>
            The timer starts when you tap Send, even if the message is still waiting to go out.
            Offline devices may keep copies longer. The timer can’t erase screenshots or backups.
          </Copy>
          {(
            [
              ["off", "Never"],
              ["24h", "After 24 hours"],
              ["7d", "After 7 days"],
            ] as const
          ).map(([value, label]) => (
            <Button
              key={value}
              label={label}
              selected={timer === value}
              onPress={() => {
                setTimer(value);
                setChoosing(false);
              }}
            />
          ))}
        </Sheet>
      )}
      {report && chat && (
        <Sheet title="Report message" close={() => setReport(null)}>
          <ReportMessage chat={chat} item={report} name={nameOf(report.profile)} api={api} />
        </Sheet>
      )}
    </View>
  );
}

function Bubble({
  item,
  own,
  name,
  status,
  flare,
  report,
}: {
  item: ChatItem;
  own: boolean;
  name: string;
  status: string;
  flare: (id: string) => void;
  report: () => void;
}) {
  const colors = useThemeColors();
  const ink = own ? "#FFFFFF" : colors.text;
  return (
    <View
      style={{
        alignSelf: own ? "flex-end" : "flex-start",
        maxWidth: "85%",
        paddingHorizontal: 14,
        paddingVertical: 10,
        gap: 4,
        borderRadius: 12,
        backgroundColor: own ? "#333333" : colors.raised,
      }}
    >
      {!own && !!name && <Copy kind="label">{name}</Copy>}
      <Copy style={{ color: ink }}>
        {item.body.split(/(https:\/\/[^\s<>"']+)/).map((part, index) => {
          if (index % 2 === 0) return part;
          const shared = part.match(
            /^https:\/\/(?:www\.)?tngo\.tv\/social\/flares\/([A-Za-z0-9_-]{1,80})$/,
          );
          return (
            <Text
              key={index}
              accessibilityRole="link"
              onPress={() =>
                shared ? flare(shared[1]) : void Linking.openURL(part).catch(() => {})
              }
              style={{ textDecorationLine: "underline" }}
            >
              {shared ? "Open Flare" : part}
            </Text>
          );
        })}
      </Copy>
      <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 10 }}>
        <Copy kind="label" muted style={own ? { color: "#F6F7F8" } : undefined}>
          {[
            timeOf(item.at),
            item.expiresAt === null ? "" : "Expires " + dayOf(item.expiresAt),
            status,
          ]
            .filter(Boolean)
            .join(" · ")}
        </Copy>
        {!own && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Report message"
            hitSlop={14}
            onPress={report}
          >
            <Copy kind="label" muted style={{ textDecorationLine: "underline" }}>
              Report
            </Copy>
          </Pressable>
        )}
      </View>
    </View>
  );
}

function NewChat({
  group,
  contacts,
  busy,
  choose,
  createGroup,
}: {
  group: boolean;
  contacts: MessagePeer[];
  busy: boolean;
  choose: (id: string) => void;
  createGroup: (name: string, members: string[]) => void;
}) {
  const [name, setName] = useState(""),
    [members, setMembers] = useState<string[]>([]);
  if (!contacts.length) return <Copy>{PROBLEMS.MESSAGE_ACCESS_REQUIRED}</Copy>;
  return (
    <>
      {group && <Field label="Group name" value={name} onChange={setName} maxLength={80} />}
      {contacts.map((contact) => {
        const chosen = members.includes(contact.id);
        return (
          <Pressable
            key={contact.id}
            accessibilityRole={group ? "checkbox" : "button"}
            accessibilityLabel={contact.name}
            accessibilityState={group ? { checked: chosen } : undefined}
            disabled={group && !chosen && members.length >= 25}
            onPress={() =>
              group
                ? setMembers((list) =>
                    chosen ? list.filter((id) => id !== contact.id) : [...list, contact.id],
                  )
                : choose(contact.id)
            }
            style={{ flexDirection: "row", alignItems: "center", gap: 12, minHeight: 52 }}
          >
            <Initials name={contact.name} />
            <Copy kind="title" style={{ flex: 1 }}>
              {contact.name}
            </Copy>
            {group && <Copy kind="nav">{chosen ? "Added" : "Add"}</Copy>}
          </Pressable>
        );
      })}
      {group && (
        <Button
          label="Create group"
          primary
          disabled={busy || !members.length || !name.trim()}
          onPress={() => createGroup(name.trim(), members)}
        />
      )}
    </>
  );
}

function SafetyCode({
  chat,
  member,
  busy,
  act,
}: {
  chat: ChatSummary;
  member: { id: string; name: string };
  busy: boolean;
  act: Act;
}) {
  const [code, setCode] = useState("");
  if (code)
    return (
      <>
        <Copy>
          Read this out to {member.name} in person or on a call. They find theirs under Details in
          this chat. If both are the same, nobody is in between.
        </Copy>
        <Copy kind="title" style={{ fontVariant: ["tabular-nums"] }}>
          {code}
        </Copy>
        <View style={{ flexDirection: "row", gap: 10 }}>
          <Button
            label="They match"
            primary
            disabled={busy}
            onPress={() =>
              void act(async () => {
                await chatSession.act((client) => client.verify(chat.id, member.id, code));
                setCode("");
              })
            }
          />
          <Button label="Not now" onPress={() => setCode("")} />
        </View>
      </>
    );
  return (
    <>
      <Button
        label="Compare safety code"
        spoken={"Compare safety code with " + member.name}
        disabled={busy || chat.state === "waiting" || chat.state === "joining"}
        onPress={() =>
          void act(async () =>
            setCode(await chatSession.act((client) => client.safetyCode(chat.id, member.id))),
          )
        }
      />
      {chat.changed.includes(member.id) && (
        <Button
          label="Continue without comparing"
          disabled={busy}
          onPress={() => void act(() => chatSession.act((client) => client.accept(member.id)))}
        />
      )}
    </>
  );
}

function ChatDetails({
  me,
  chat,
  contacts,
  api,
  busy,
  act,
  profile,
  left,
}: {
  me: string;
  chat: ChatSummary;
  contacts: MessagePeer[];
  api: SocialApi;
  busy: boolean;
  act: Act;
  profile: (id: string) => void;
  left: () => void;
}) {
  const colors = useThemeColors();
  const [adding, setAdding] = useState(false);
  const mine = chat.owner === me && (chat.kind === "squad" || chat.kind === "team");
  const others = chat.members.filter((member) => member.id !== me);
  const available = contacts.filter(
    (contact) => !chat.members.some((member) => member.id === contact.id),
  );
  const ends = chat.kind === "dm" || (chat.owner === me && chat.kind !== "public");
  const leaving = chat.kind === "dm" ? "Delete chat" : ends ? "End group" : "Leave";
  const active = chat.state !== "closed";
  return (
    <>
      <Copy muted>
        {chat.kind === "public"
          ? "Any TNGO member can join this room and read what is written from then on."
          : "Only the people in this chat can read it. TNGO sees who is in it and when messages are sent, never what they say."}
      </Copy>
      {active && mine && !!available.length && (
        <Button
          label={adding ? "Done adding" : "Add someone"}
          onPress={() => setAdding((on) => !on)}
        />
      )}
      {adding &&
        available.map((contact) => (
          <Button
            key={contact.id}
            label={"Add " + contact.name}
            disabled={busy}
            onPress={() =>
              void act(async () => {
                await chatSession.act((client) => client.add(chat.id, contact.id));
              })
            }
          />
        ))}
      {others.map((member) => (
        <View
          key={member.id}
          style={{ gap: 10, paddingTop: 16, borderTopWidth: 1, borderColor: colors.border }}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={"Open the profile of " + member.name}
            onPress={() => profile(member.id)}
            style={{ flexDirection: "row", alignItems: "center", gap: 12, minHeight: 48 }}
          >
            <Initials name={member.name} />
            <View style={{ flex: 1 }}>
              <Copy kind="title">{member.name}</Copy>
              {(chat.verified.includes(member.id) || chat.changed.includes(member.id)) && (
                <Copy kind="small" muted>
                  {chat.verified.includes(member.id) ? "Verified" : "New device"}
                </Copy>
              )}
            </View>
          </Pressable>
          {active && chat.kind !== "public" && (
            <SafetyCode chat={chat} member={member} busy={busy} act={act} />
          )}
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
            <ReportButton api={api} type="profile" id={member.id} />
            {active && mine && (
              <Button
                label="Remove"
                spoken={"Remove " + member.name}
                disabled={busy}
                onPress={() =>
                  void act(async () => {
                    await chatSession.act((client) => client.remove(chat.id, member.id));
                  })
                }
              />
            )}
            <Button
              label="Block"
              spoken={"Block " + member.name}
              disabled={busy}
              onPress={() =>
                sure(
                  `Block ${member.name}?`,
                  "Your chats together will end.",
                  "Block",
                  () =>
                    void act(async () => {
                      await api.request(`/api/social/profiles/${member.id}/block`, socialOK, {
                        body: { on: true },
                        idempotencyKey: randomUUID(),
                      });
                      await chatSession.sync();
                      left();
                    }),
                )
              }
            />
          </View>
        </View>
      ))}
      {active && (
        <Button
          label={leaving}
          disabled={busy}
          onPress={() =>
            sure(
              leaving + "?",
              ends
                ? "This ends the chat for everyone in it. Messages already received stay on their devices."
                : "You won't receive its messages any more.",
              leaving,
              () =>
                void act(async () => {
                  await chatSession.act((client) => client.leave(chat.id));
                  left();
                }),
            )
          }
        />
      )}
    </>
  );
}

function Security({
  here,
  devices,
  busy,
  act,
}: {
  here: string;
  devices: { id: string; label: string; seenAt: number }[];
  busy: boolean;
  act: Act;
}) {
  const [explain, setExplain] = useState(false);
  return (
    <>
      <Copy>
        Messages are locked on your device and opened only on the devices of the people you write
        to. The locks are built to hold against quantum computers too.
      </Copy>
      <Button
        label={explain ? "Hide how it works" : "How it works"}
        onPress={() => setExplain((on) => !on)}
      />
      {explain && <SecurityExplainerScreen />}
      <Copy kind="title">Your devices</Copy>
      <Copy muted>Each one receives your messages from the moment it is added.</Copy>
      {devices.map((device) => (
        <View key={device.id} style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
          <View style={{ flex: 1 }}>
            <Copy kind="nav">{device.label || "Device"}</Copy>
            <Copy kind="small" muted>
              {device.id === here ? "This phone" : "Last used " + dayOf(device.seenAt)}
            </Copy>
          </View>
          <Button
            label="Switch off"
            spoken={"Switch off " + (device.label || "device")}
            disabled={busy}
            onPress={() =>
              sure(
                "Switch off Messages?",
                device.id === here
                  ? "This phone stops receiving messages."
                  : "That device stops receiving messages at once.",
                "Switch off",
                () =>
                  void act(async () => {
                    await chatSession.act((client) => client.revoke(device.id));
                    await chatSession.sync();
                  }),
              )
            }
          />
        </View>
      ))}
      {!devices.length && <Copy muted>No devices to show yet.</Copy>}
      <Copy kind="title">Start again on this phone</Copy>
      <Copy muted>
        Erases the messages and keys saved here and adds this phone as a new device. Your other
        devices keep theirs. This can&apos;t be undone.
      </Copy>
      <Button
        label="Erase and start again"
        disabled={busy}
        onPress={() =>
          sure(
            "Erase the messages on this phone?",
            "This can't be undone.",
            "Erase",
            () => void act(() => chatSession.reset()),
          )
        }
      />
    </>
  );
}

function ReportMessage({
  chat,
  item,
  name,
  api,
}: {
  chat: ChatSummary;
  item: ChatItem;
  name: string;
  api: SocialApi;
}) {
  const colors = useThemeColors();
  const [reason, setReason] = useState<string>(reportReasons[0]),
    [note, setNote] = useState(""),
    [consent, setConsent] = useState(false),
    [status, setStatus] = useState<"" | "sending" | "sent" | "failed">("");
  const excerpt = item.body.slice(0, 1200);
  return (
    <>
      <Copy>
        Only this message from {name} and your note go to TNGO. The rest of the chat stays private.
      </Copy>
      <View style={{ padding: 14, borderRadius: 12, backgroundColor: colors.raised }}>
        <Copy>{excerpt}</Copy>
      </View>
      {status === "sent" ? (
        <Copy kind="title">Reported. Thank you, we will look at it.</Copy>
      ) : (
        <>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            {reportReasons.map((value) => (
              <Button
                key={value}
                label={value}
                selected={reason === value}
                onPress={() => setReason(value)}
              />
            ))}
          </View>
          <Field
            label="Note (optional)"
            value={note}
            onChange={setNote}
            maxLength={500}
            multiline
          />
          <Pressable
            accessibilityRole="checkbox"
            accessibilityState={{ checked: consent }}
            onPress={() => setConsent((on) => !on)}
            style={{ flexDirection: "row", alignItems: "center", gap: 12, minHeight: 48 }}
          >
            <View
              style={{
                width: 24,
                height: 24,
                alignItems: "center",
                justifyContent: "center",
                borderWidth: 2,
                borderRadius: 4,
                borderColor: colors.text,
                backgroundColor: consent ? colors.accent : "transparent",
              }}
            >
              {consent && (
                <Copy kind="label" style={{ color: colors.onAccent }}>
                  ✓
                </Copy>
              )}
            </View>
            <Copy style={{ flex: 1 }}>Share this message with TNGO</Copy>
          </Pressable>
          <Button
            label="Send report"
            primary
            disabled={!consent || status === "sending"}
            onPress={() => {
              setStatus("sending");
              void api
                .request("/api/social/reports", socialCreated, {
                  body: {
                    targetType: "encrypted_message",
                    targetId: item.profile,
                    groupId: chat.id,
                    messageId: item.id,
                    reason,
                    excerpt,
                    details: note,
                    consent: true,
                  },
                  idempotencyKey: randomUUID(),
                })
                .then(
                  () => setStatus("sent"),
                  () => setStatus("failed"),
                );
            }}
          />
          <Problem text={status === "failed" ? problem(null) : ""} />
        </>
      )}
    </>
  );
}

function Centered({
  title,
  text,
  children,
}: {
  title: string;
  text: string;
  children?: ReactNode;
}) {
  const colors = useThemeColors();
  return (
    <View style={{ flex: 1, padding: 32, gap: 12, alignItems: "center", justifyContent: "center" }}>
      <TngoE2eeLockIcon color={colors.mark} size={32} />
      <Copy kind="h3" style={{ textAlign: "center" }}>
        {title}
      </Copy>
      <Copy muted style={{ textAlign: "center" }}>
        {text}
      </Copy>
      {children}
    </View>
  );
}
function Problem({ text }: { text: string }) {
  return text ? (
    <View accessibilityRole="alert" accessibilityLiveRegion="polite">
      <Copy kind="nav">{text}</Copy>
    </View>
  ) : null;
}
function Notice({ children }: { children: ReactNode }) {
  return (
    <Copy kind="small" muted style={{ textAlign: "center", paddingVertical: 4 }}>
      {children}
    </Copy>
  );
}
function Initials({ name }: { name: string }) {
  const colors = useThemeColors();
  return (
    <View
      style={{
        width: 44,
        height: 44,
        borderRadius: 22,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: colors.raised,
      }}
    >
      <Copy kind="label">{name.slice(0, 2).toUpperCase()}</Copy>
    </View>
  );
}
function Button({
  label,
  spoken,
  onPress,
  disabled = false,
  primary = false,
  grow = false,
  selected,
  icon,
}: {
  label: string;
  /** What a screen reader says, when the label alone isn't clear. */
  spoken?: string;
  onPress: () => void;
  disabled?: boolean;
  primary?: boolean;
  grow?: boolean;
  selected?: boolean;
  icon?: "lock";
}) {
  const colors = useThemeColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={spoken ?? label}
      accessibilityState={{ disabled, ...(selected === undefined ? {} : { selected }) }}
      disabled={disabled}
      onPress={onPress}
      style={{
        flexGrow: grow ? 1 : 0,
        minHeight: 48,
        paddingHorizontal: 16,
        paddingVertical: 10,
        borderRadius: 6,
        borderWidth: selected ? 2 : 1,
        borderColor: selected ? colors.mark : primary ? colors.accent : colors.border,
        backgroundColor: primary ? colors.accent : colors.panel,
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "center",
        gap: 8,
        opacity: disabled ? 0.5 : 1,
      }}
    >
      {icon === "lock" && <TngoE2eeLockIcon color={colors.mark} size={18} />}
      <Copy kind="nav" style={{ color: primary ? colors.onAccent : colors.text, flexShrink: 1 }}>
        {label}
      </Copy>
    </Pressable>
  );
}
function Field({
  label,
  value,
  onChange,
  maxLength,
  multiline = false,
  disabled = false,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  maxLength: number;
  multiline?: boolean;
  disabled?: boolean;
}) {
  const colors = useThemeColors();
  return (
    <TextInput
      // A screen reader reads the placeholder of an empty box; with a label as
      // well, an iPhone says it twice.
      accessibilityLabel={value ? label : undefined}
      placeholder={label}
      placeholderTextColor={colors.muted}
      value={value}
      onChangeText={onChange}
      maxLength={maxLength}
      multiline={multiline}
      editable={!disabled}
      style={{
        minHeight: 48,
        maxHeight: 132,
        paddingHorizontal: 12,
        paddingVertical: 11,
        borderWidth: 1,
        borderColor: colors.border,
        borderRadius: 6,
        color: colors.text,
        backgroundColor: colors.panel,
        fontFamily: "Barlow",
        fontSize: 17,
        lineHeight: 24,
      }}
    />
  );
}
function Sheet({
  title,
  close,
  children,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
}) {
  const colors = useThemeColors(),
    // Clear of the phone's own buttons or home bar.
    { bottom } = useSafeAreaInsets(),
    { frame, measure, space } = useKeyboardSpace();
  return (
    <Modal visible transparent animationType="slide" onRequestClose={close}>
      {/* A sheet is a window of its own, so the mask around Messages doesn't cover it. */}
      <PostHogMaskView style={{ flex: 1 }}>
        <View
          ref={frame}
          onLayout={measure}
          style={{
            flex: 1,
            justifyContent: "flex-end",
            paddingBottom: space,
            backgroundColor: "rgba(14,16,18,0.6)",
          }}
        >
          <ScrollView
            accessibilityViewIsModal
            style={{ flexGrow: 0, maxHeight: "88%", backgroundColor: colors.panel }}
            contentContainerStyle={{
              padding: 20,
              paddingBottom: 24 + (space ? 0 : bottom),
              gap: 16,
            }}
            keyboardShouldPersistTaps="handled"
          >
            <View style={{ flexDirection: "row", gap: 12, alignItems: "center" }}>
              <Copy kind="h3" style={{ flex: 1 }}>
                {title}
              </Copy>
              <Button label="Close" spoken={"Close " + title} onPress={close} />
            </View>
            {children}
          </ScrollView>
        </View>
      </PostHogMaskView>
    </Modal>
  );
}
