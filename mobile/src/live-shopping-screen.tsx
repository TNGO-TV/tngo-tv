import React, { useCallback, useContext, useEffect, useRef, useState } from "react";
import { AppState, Image, Keyboard, Pressable, TextInput, View } from "react-native";
import { useFocusEffect } from "@react-navigation/native";
import { useEvent } from "expo";
import { randomUUID } from "expo-crypto";
import { useVideoPlayer, VideoView } from "expo-video";
import { SHOW_MESSAGE_MAX, showMessageProblem, showTime } from "../../lib/domain/live-shopping.ts";
import { runningTime } from "../../lib/domain/running-time.ts";
import { shopMoney } from "../../lib/domain/shop-money.ts";
import { PublicStatus } from "./calendar-screens.tsx";
import { parseManifest } from "./catalogue.ts";
import { AppError } from "./contracts.ts";
import { Action, Copy, Picture, Rail, Tile } from "./foundations.tsx";
import {
  nextChannel,
  parseSentMessage,
  parseShow,
  showPath,
  type AppChannel,
  type AppFilm,
  type AppLiveShow,
  type AppMessage,
  type AppPastShow,
  type AppProduct,
  type AppShow,
} from "./live-shopping.ts";
import { NativeAccess } from "./native-access.ts";
import { usePublicResource } from "./public-resource.ts";
import { ThemeModeContext, useThemeColors } from "./theme.ts";
import type { createTransport } from "./transport.ts";

type Api = ReturnType<typeof createTransport>;
/** How often the screen asks: often while a show is on, now and then while it waits for one. */
const ON_AIR_MS = 4_000;
const BETWEEN_SHOWS_MS = 30_000;
const withHost = (show: AppShow) => (show.host ? `${show.brand}, with ${show.host}` : show.brand);

/** The channel, asked again while the screen is open. A failed answer leaves what is on screen. */
export function useLiveChannel(api: Api, onAirMs = ON_AIR_MS) {
  const [state, setState] = useState<{ data?: AppChannel; error?: unknown }>({});
  const [attempt, setAttempt] = useState(0);
  const latest = useRef<AppChannel | undefined>(undefined);
  useFocusEffect(
    useCallback(() => {
      let timer: ReturnType<typeof setTimeout> | undefined;
      let controller: AbortController | undefined;
      const stop = () => {
        clearTimeout(timer);
        controller?.abort();
      };
      const ask = async () => {
        stop();
        const { signal } = (controller = new AbortController());
        try {
          const data = await nextChannel(api, latest.current, signal);
          if (signal.aborted) return;
          latest.current = data;
          setState({ data });
        } catch (error) {
          if (signal.aborted) return;
          if (!latest.current) setState({ error });
        }
        timer = setTimeout(ask, latest.current?.live ? onAirMs : BETWEEN_SHOWS_MS);
      };
      if (AppState.currentState !== "background") void ask();
      const listener = AppState.addEventListener("change", (next) => {
        if (next === "active") void ask();
        else if (next === "background") stop();
      });
      return () => {
        listener.remove();
        stop();
      };
      // A retry asks again at once.
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [api, attempt, onAirMs]),
  );
  return {
    ...state,
    retry: () => {
      setState({});
      setAttempt((value) => value + 1);
    },
  };
}

export type LiveShoppingProps = {
  api: Api;
  width: number;
  signedIn: boolean;
  /** Off when the Store is switched off: products are then shown without a price or button. */
  storeOn: boolean;
  signIn: () => void;
  setUpProfile: () => void;
  buy: (path: string) => void;
  play: (filmId: string) => void;
  openShow: (showId: string) => void;
  footer: React.ReactNode;
};

/** TNGO's shopping channel: the show while it is on air, and the films between shows. */
export function LiveShoppingScreen(props: LiveShoppingProps) {
  const { api, width, storeOn, buy, play, openShow, footer } = props;
  const colors = useThemeColors();
  const channel = useLiveChannel(api);
  const { live, films = [], schedule = [], past = [] } = channel.data ?? {};
  const others = live?.products.filter((item) => item.id !== live.currentProductId) ?? [];
  return (
    <View testID="live-shopping-screen" style={{ backgroundColor: colors.page }}>
      {live ? <OnAir key={live.id} show={live} {...props} /> : null}
      <View style={{ padding: 20, gap: 36 }}>
        {!live && (
          <View style={{ gap: 20 }}>
            <View style={{ gap: 8 }}>
              <Copy kind="h1">Live Shopping</Copy>
              <Copy muted>The brands on TNGO show you their rifles, pistols and gear at work.</Copy>
            </View>
            <PublicStatus resource={channel} />
            {films[0] && <Film film={films[0]} width={width} play={play} />}
          </View>
        )}
        {others.length > 0 && (
          <Products title="Also in this show" items={others} storeOn={storeOn} buy={buy} />
        )}
        {schedule.length > 0 && (
          <Rail
            title="Coming up"
            items={schedule}
            width={width}
            render={(item) => <Announced show={item as AppShow} width={width} />}
          />
        )}
        {films.length > (live ? 0 : 1) && (
          <Rail
            title="Watch the products"
            items={live ? films : films.slice(1)}
            width={width}
            render={(item) => <Film film={item as AppFilm} width={width} play={play} />}
          />
        )}
        {past.length > 0 && (
          <Rail
            title="Past shows"
            items={past}
            width={width}
            render={(item) => {
              const show = item as AppPastShow;
              return (
                <Tile
                  title={show.title}
                  label={[show.brand, runningTime(show.durationMs)].filter(Boolean).join(", ")}
                  uri={show.image}
                  width={width}
                  onPress={() => openShow(show.id)}
                />
              );
            }}
          />
        )}
        {footer}
      </View>
    </View>
  );
}

/** A past show with its products, or the show itself while it is on air. */
export function LiveShowScreen({ id, ...props }: LiveShoppingProps & { id: string }) {
  const { api, width, storeOn, buy, footer } = props;
  const resource = usePublicResource(
    useCallback(
      (signal) => api.request(showPath(id), parseShow, { signal, auth: "optional" }),
      [api, id],
    ),
  );
  if (resource.data?.live) return <LiveShoppingScreen {...props} />;
  const show = resource.data?.past;
  return (
    <View testID="live-show-screen">
      {show && (
        <ShowVideo
          api={api}
          showId={show.id}
          title={show.title}
          poster={show.image}
          width={width + 40}
        />
      )}
      <View style={{ padding: 20, gap: 32 }}>
        <PublicStatus resource={resource} />
        {show && (
          <View style={{ gap: 8 }}>
            <Copy kind="h2">{show.title}</Copy>
            <Copy muted>{withHost(show)}</Copy>
          </View>
        )}
        {show && show.products.length > 0 && (
          <Products title="In this show" items={show.products} storeOn={storeOn} buy={buy} />
        )}
        {footer}
      </View>
    </View>
  );
}

function OnAir({
  show,
  api,
  width,
  signedIn,
  storeOn,
  signIn,
  setUpProfile,
  buy,
}: LiveShoppingProps & { show: AppLiveShow }) {
  const colors = useThemeColors();
  const current = show.products.find((item) => item.id === show.currentProductId);
  return (
    <ThemeModeContext.Provider value="dark">
      <View testID="show-on-air" style={{ backgroundColor: colors.cinema }}>
        <ShowVideo
          api={api}
          showId={show.id}
          title={show.title}
          poster={show.image}
          width={width + 40}
        />
        <View style={{ padding: 20, gap: 28 }}>
          <View style={{ gap: 8 }}>
            <LiveMark />
            <Copy kind="h2">{show.title}</Copy>
            <Copy muted>{withHost(show)}</Copy>
          </View>
          {current && <Product item={current} storeOn={storeOn} buy={buy} />}
          <ShowChat
            api={api}
            showId={show.id}
            messages={show.messages}
            signedIn={signedIn}
            signIn={signIn}
            setUpProfile={setUpProfile}
          />
        </View>
      </View>
    </ThemeModeContext.Provider>
  );
}

export function LiveMark() {
  const colors = useThemeColors();
  return (
    <View
      style={{
        alignSelf: "flex-start",
        backgroundColor: colors.accent,
        borderRadius: 3,
        paddingHorizontal: 8,
        paddingVertical: 3,
      }}
    >
      <Copy kind="label" style={{ color: colors.onAccent }}>
        Live
      </Copy>
    </View>
  );
}

function Film({ film, width, play }: { film: AppFilm; width: number; play: (id: string) => void }) {
  return (
    <View style={{ width, gap: 6 }}>
      <Tile
        title={film.title}
        label={[film.brand, runningTime(film.durationMs)].filter(Boolean).join(", ")}
        uri={film.poster}
        width={width}
        onPress={() => play(film.id)}
      />
      {!!film.about && <Copy kind="small">{film.about}</Copy>}
    </View>
  );
}

function Announced({ show, width }: { show: AppShow; width: number }) {
  return (
    <View style={{ width, gap: 6 }}>
      <Picture uri={show.image} ratio={16 / 9} width={width} alt={show.title} />
      <Copy kind="title" lines={2} style={{ marginTop: 6 }}>
        {show.title}
      </Copy>
      <Copy kind="small">{showTime(show.startsAt)}</Copy>
      <Copy kind="small" muted>
        {withHost(show)}
      </Copy>
    </View>
  );
}

function Products({
  title,
  items,
  storeOn,
  buy,
}: {
  title: string;
  items: AppProduct[];
  storeOn: boolean;
  buy: (path: string) => void;
}) {
  return (
    <View style={{ gap: 20 }}>
      <Copy kind="h3">{title}</Copy>
      {items.map((item) => (
        <Product key={item.id} item={item} storeOn={storeOn} buy={buy} />
      ))}
    </View>
  );
}

function Product({
  item,
  storeOn,
  buy,
}: {
  item: AppProduct;
  storeOn: boolean;
  buy: (path: string) => void;
}) {
  const offer = storeOn ? item.offer : null;
  return (
    <View style={{ flexDirection: "row", gap: 16 }}>
      {item.image && (
        <Image
          source={{ uri: item.image }}
          accessibilityLabel={item.imageAlt}
          resizeMode="contain"
          style={{ width: 120, height: 120 }}
        />
      )}
      <View style={{ flex: 1, gap: 6 }}>
        <Copy kind="title">{item.name}</Copy>
        {!!item.brand && (
          <Copy kind="small" muted>
            {item.brand}
          </Copy>
        )}
        {!!item.summary && <Copy kind="small">{item.summary}</Copy>}
        {offer && (
          <View style={{ flexDirection: "row", alignItems: "baseline", gap: 8 }}>
            <Copy kind="title">{shopMoney(offer.priceMinor, offer.currency)}</Copy>
            {offer.regularPriceMinor && (
              <Copy kind="small" muted style={{ textDecorationLine: "line-through" }}>
                {shopMoney(offer.regularPriceMinor, offer.currency)}
              </Copy>
            )}
          </View>
        )}
        {offer && (
          <Copy kind="small" muted>
            {offer.stock > 0 ? `${offer.stock} in stock` : "Sold out"}
          </Copy>
        )}
        {offer && offer.stock > 0 && (
          <View style={{ alignSelf: "flex-start", marginTop: 4 }}>
            <Action label="Buy on tngo.tv" small onPress={() => buy(offer.href)} />
          </View>
        )}
      </View>
    </View>
  );
}

/** The show's picture. It stops when the screen is left, and starts at the present on return. */
function ShowVideo({
  api,
  showId,
  title,
  poster,
  width,
}: {
  api: Api;
  showId: string;
  title: string;
  poster: string | null;
  width: number;
}) {
  const allowed = useContext(NativeAccess);
  const [failed, setFailed] = useState(false);
  const resource = usePublicResource(
    useCallback(
      (signal) =>
        api.request(showPath(showId, "/playback"), parseManifest, { signal, auth: "optional" }),
      [api, showId],
    ),
  );
  if (failed || resource.error)
    return (
      <View style={{ padding: 20, gap: 16 }}>
        <Copy>The show did not play. Check your connection and try again.</Copy>
        <Action
          label="Retry playback"
          onPress={() => {
            setFailed(false);
            resource.retry();
          }}
        />
      </View>
    );
  return resource.data && allowed ? (
    <ShowPlayer
      key={resource.data}
      manifest={resource.data}
      title={title}
      width={width}
      onFail={() => setFailed(true)}
    />
  ) : (
    <Picture uri={poster} ratio={16 / 9} width={width} alt={title} />
  );
}
function ShowPlayer({
  manifest,
  title,
  width,
  onFail,
}: {
  manifest: string;
  title: string;
  width: number;
  onFail: () => void;
}) {
  const colors = useThemeColors();
  const player = useVideoPlayer(manifest, (item) => {
    item.staysActiveInBackground = false;
    item.play();
  });
  const { status } = useEvent(player, "statusChange", { status: player.status });
  const fail = useRef(onFail);
  useEffect(() => {
    fail.current = onFail;
  }, [onFail]);
  useEffect(() => {
    if (status === "error") fail.current();
  }, [status]);
  return (
    <VideoView
      testID="show-video"
      accessibilityLabel={title}
      player={player}
      nativeControls
      contentFit="contain"
      allowsPictureInPicture={false}
      style={{ width, height: (width * 9) / 16, backgroundColor: colors.cinema }}
    />
  );
}

/** Questions to the host, newest first under the message box. */
function ShowChat({
  api,
  showId,
  messages,
  signedIn,
  signIn,
  setUpProfile,
}: {
  api: Api;
  showId: string;
  messages: AppMessage[];
  signedIn: boolean;
  signIn: () => void;
  setUpProfile: () => void;
}) {
  const colors = useThemeColors();
  // The site's shared copy is a few seconds old, so the member's own message is added here.
  const [sent, setSent] = useState<AppMessage[]>([]);
  const [reported, setReported] = useState<string[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ text: string; profile?: boolean } | null>(null);
  const own = new Set(sent.map((item) => item.id));
  const lines = [
    ...messages,
    ...sent.filter((item) => !messages.some((other) => other.id === item.id)),
  ]
    .filter((item) => !reported.includes(item.id))
    .reverse();
  const explain = (error: unknown) => {
    const code = error instanceof AppError ? error.code : "UNAVAILABLE";
    if (code === "PROFILE_REQUIRED")
      return setNotice({ text: "Choose the name people see first.", profile: true });
    setNotice({
      text:
        code === "CONFLICT"
          ? "The show has ended, so its chat is closed."
          : code === "RATE_LIMITED"
            ? "You're sending messages quickly. Wait a minute and try again."
            : "Your message wasn't sent. Try again.",
    });
  };
  const send = async () => {
    const clean = text.replace(/\s+/g, " ").trim();
    if (busy || !clean) return;
    const problem = showMessageProblem(clean);
    if (problem) return setNotice({ text: problem });
    setBusy(true);
    setNotice(null);
    try {
      const mine = await api.request(showPath(showId, "/messages"), parseSentMessage, {
        body: { text: clean },
        idempotencyKey: randomUUID(),
      });
      setSent((now) => [...now.slice(-9), mine]);
      setText("");
      Keyboard.dismiss();
    } catch (error) {
      explain(error);
    } finally {
      setBusy(false);
    }
  };
  const report = async (item: AppMessage) => {
    try {
      await api.request(showPath(showId, `/messages/${item.id}/report`), () => true, {
        body: {},
        idempotencyKey: randomUUID(),
      });
      setReported((now) => [...now, item.id]);
    } catch {
      setNotice({ text: "The report wasn't sent. Try again." });
    }
  };
  return (
    <View testID="show-chat" style={{ gap: 16 }}>
      <Copy kind="h3">Chat</Copy>
      {signedIn ? (
        <View style={{ flexDirection: "row", gap: 12 }}>
          <TextInput
            accessibilityLabel="Ask the host"
            placeholder="Ask the host"
            placeholderTextColor={colors.muted}
            maxLength={SHOW_MESSAGE_MAX}
            value={text}
            onChangeText={setText}
            onSubmitEditing={() => void send()}
            returnKeyType="send"
            style={{
              flex: 1,
              minHeight: 46,
              paddingHorizontal: 12,
              backgroundColor: colors.raised,
              color: colors.text,
              fontFamily: "Barlow",
              fontSize: 16,
            }}
          />
          <Action
            label="Send"
            testID="show-chat-send"
            disabled={busy || !text.trim()}
            onPress={() => void send()}
          />
        </View>
      ) : (
        <Action label="Sign in to ask the host" onPress={signIn} />
      )}
      {notice && (
        <View accessibilityLiveRegion="polite" style={{ gap: 12 }}>
          <Copy>{notice.text}</Copy>
          {notice.profile && (
            <Action label="Set up your profile" secondary small onPress={setUpProfile} />
          )}
        </View>
      )}
      {lines.length ? (
        lines.map((item) => (
          <View key={item.id} style={{ flexDirection: "row", gap: 12 }}>
            <View style={{ flex: 1, gap: 2 }}>
              <Copy kind="label" style={{ color: item.host ? colors.mark : colors.text }}>
                {item.host ? `${item.name}, host` : item.name}
              </Copy>
              <Copy kind="small">{item.text}</Copy>
            </View>
            {signedIn && !item.host && !own.has(item.id) && (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Report ${item.name}'s message`}
                onPress={() => void report(item)}
                style={{ minHeight: 44, justifyContent: "center" }}
              >
                <Copy kind="label" muted>
                  Report
                </Copy>
              </Pressable>
            )}
          </View>
        ))
      ) : (
        <Copy muted>Ask the host about anything you see in the show.</Copy>
      )}
    </View>
  );
}

/** The way in from Home and the Store: the show when one is on, or when the next one starts. */
export function LiveShoppingEntry({
  api,
  width,
  open,
}: {
  api: Api;
  width: number;
  open: () => void;
}) {
  const colors = useThemeColors();
  const { data } = useLiveChannel(api, BETWEEN_SHOWS_MS);
  const show = data?.live;
  const next = data?.schedule[0];
  return (
    <ThemeModeContext.Provider value="dark">
      <View
        testID="live-shopping-entry"
        style={{ padding: 20, gap: 16, backgroundColor: colors.cinema }}
      >
        {show && <Picture uri={show.image} ratio={16 / 9} width={width} alt={show.title} />}
        {show && <LiveMark />}
        <View style={{ gap: 8 }}>
          <Copy kind="h2">{show ? show.title : "Live Shopping"}</Copy>
          <Copy muted>
            {show
              ? withHost(show)
              : next
                ? `${next.title}, ${showTime(next.startsAt)}`
                : "The brands on TNGO show you their rifles, pistols and gear at work."}
          </Copy>
        </View>
        <Action label={show ? "Watch the show" : "Open Live Shopping"} onPress={open} />
      </View>
    </ThemeModeContext.Provider>
  );
}
