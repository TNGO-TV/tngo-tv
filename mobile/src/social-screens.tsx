import { createNativeMutationControl } from "./native-mutation.ts";
import React, {
  createContext,
  useCallback,
  useContext,
  useLayoutEffect,
  useMemo,
  useState,
} from "react";
import {
  ActivityIndicator,
  FlatList,
  ScrollView,
  Modal,
  Pressable,
  PanResponder,
  Share,
  TextInput,
  View,
  useColorScheme,
  useWindowDimensions,
} from "react-native";
import { randomUUID } from "expo-crypto";
import {
  Action as BaseAction,
  Copy as BaseCopy,
  palette,
  type Mode,
  EmptyMedia as BaseEmptyMedia,
  FoundationIcon,
  Picture,
  type as typography,
} from "./foundations.tsx";
import {
  colors,
  ThemeModeContext,
  useThemeMode,
  resolveTheme,
  type ThemePreference,
} from "./theme.ts";
import { TngoIcon, TNGO_ICON_ACTIVE_LIME, type TngoIconName } from "./icons/tngo-icons.tsx";
import { SecurityExplainerScreen } from "./security-explainer-screen.tsx";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { AppError, errorMessage } from "./contracts.ts";
import { NativeAccess } from "./native-access.ts";
import { usePublicResource } from "./public-resource.ts";
import { SocialImage, SocialStoryPlayer } from "./social-media.tsx";
import { SITE } from "./runtime.ts";
import { storyProgress, storyDestination, storyPlaybackDuration } from "./story-data.ts";
import { parseStoryEdit } from "../../lib/domain/story-edit.ts";
import { loadBrandPages, parseManifest } from "./catalogue.ts";
import { object, text, siteImage } from "./site-data.ts";
import {
  socialFlarePagePath,
  type SocialCursor,
  parseSocialFilms,
  parseSocialStories,
  parseSocialConnections,
  parseSocialOwnedChannels,
  parseSocialMe,
  parseSocialFeed,
  parseSocialDetail,
  parseSocialPeople,
  parseSocialProfilePage,
  parseSocialComments,
  parseSocialProfile,
  socialId,
  socialOK,
  socialCreated,
  reportReasons,
  type SocialApi,
  type SocialFlare,
  type SocialProfile,
} from "./social-data.ts";

const FeedAppearance = createContext<Mode | undefined>(undefined);
function useFeedMode() {
  const local = useContext(FeedAppearance);
  const inherited = useThemeMode();
  return local ?? inherited;
}
function Copy(props: React.ComponentProps<typeof BaseCopy>) {
  const appearance = useFeedMode();
  const mode = props.mode ?? appearance;
  return (
    <BaseCopy
      {...props}
      mode={mode}
      style={{ color: palette[mode][props.muted ? "muted" : "text"], ...props.style }}
    />
  );
}
function Action({
  icon,
  ...props
}: React.ComponentProps<typeof BaseAction> & { icon?: TngoIconName }) {
  const inherited = useFeedMode();
  const mode = props.mode ?? inherited;
  const surface = palette[mode];
  const plain = props.raised || props.secondary;
  const ink = plain ? surface.text : "#0E1012";
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={props.label}
      accessibilityState={{ disabled: props.disabled }}
      disabled={props.disabled}
      onPress={props.onPress}
      testID={props.testID}
      style={{
        minHeight: 44,
        paddingHorizontal: 14,
        paddingVertical: 10,
        borderRadius: 4,
        flexDirection: "row",
        gap: 8,
        justifyContent: "center",
        alignItems: "center",
        borderWidth: 1,
        borderColor: surface.border,
        backgroundColor: plain ? surface.panel : TNGO_ICON_ACTIVE_LIME,
        opacity: props.disabled ? 0.5 : 1,
      }}
    >
      {icon && <TngoIcon name={icon} color={ink} size={20} />}
      <Copy kind="nav" style={{ color: ink }}>
        {props.label}
      </Copy>
    </Pressable>
  );
}
function EmptyMedia(props: React.ComponentProps<typeof BaseEmptyMedia>) {
  const surface = useFeedColors();
  return (
    <View
      accessible
      accessibilityLabel="Media unavailable"
      style={{
        width: props.width,
        aspectRatio: props.ratio,
        borderRadius: 4,
        backgroundColor: surface.border,
      }}
    />
  );
}
function useFeedColors() {
  const mode = useFeedMode();
  return { ...colors, ...palette[mode], accent: TNGO_ICON_ACTIVE_LIME };
}
function ReactionAction({
  name,
  label,
  active,
  disabled,
  onPress,
}: {
  name: "hit" | "miss" | "flip" | "bunker";
  label: string;
  active: boolean;
  disabled: boolean;
  onPress: () => void;
}) {
  const surface = useFeedColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: active, disabled }}
      disabled={disabled}
      onPress={onPress}
      style={{
        flex: 1,
        minWidth: 0,
        minHeight: 58,
        borderRadius: 4,
        gap: 4,
        paddingVertical: 8,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: active ? "#0E1012" : surface.panel,
        opacity: disabled ? 0.5 : 1,
      }}
    >
      <TngoIcon
        name={name}
        active={active}
        color={active ? TNGO_ICON_ACTIVE_LIME : surface.mark}
        size={24}
      />
      <Copy kind="small" style={{ color: active ? TNGO_ICON_ACTIVE_LIME : surface.text }}>
        {label}
      </Copy>
    </Pressable>
  );
}

type Navigate = {
  createStory: () => void;
  messages: (peerId?: string, flareId?: string) => void;
  flare: (id: string) => void;
  profile: (id: string) => void;
  create: () => void;
  editDraft: (id: string) => void;
  feed: () => void;
  bunker: () => void;
  discover: (mode?: "discover" | "following" | "followers") => void;
  website: (path: string) => void;
  account: () => void;
  brand: (slug: string) => void;
  member: (slug: string) => void;
  story: (id: string) => void;
  film: (id: string) => void;
  course: (id: string, slug: string) => void;
};
export function useSocialMutation(epoch = 0) {
  const permitted = useContext(NativeAccess);
  const control = useMemo(
    () => Object.assign(createNativeMutationControl(permitted), { epoch }),
    [permitted, epoch],
  );
  const [state, setState] = useState<{
    source: typeof control;
    busy: boolean;
    signal: AbortSignal;
    error?: unknown;
  }>();
  const current = state?.source === control && !state.signal.aborted ? state : undefined;
  useLayoutEffect(() => {
    control.activate();
    return () => control.cancel();
  }, [control]);
  const run = async (task: (signal: AbortSignal) => Promise<void>) => {
    if (current?.error || !control.acquire()) return;
    const signal = control.controller.signal;
    setState({ source: control, signal, busy: true });
    try {
      await task(signal);
    } catch (error) {
      if (!signal.aborted)
        setState((previous) =>
          previous?.source === control && previous.signal === signal
            ? { ...previous, error }
            : previous,
        );
    } finally {
      control.release(signal);
      setState((previous) =>
        previous?.source === control && previous.signal === signal
          ? { ...previous, busy: false }
          : previous,
      );
    }
  };
  return {
    run,
    allowed: permitted,
    busy: !permitted || !!current?.busy,
    blocked: !permitted || !!current?.busy || !!current?.error,
    error: current?.error,
    cancel: control.cancel,
    reset: () =>
      setState((previous) =>
        previous?.source === control ? { ...previous, error: undefined } : previous,
      ),
  };
}
export function SocialStatus({
  resource,
  signIn,
}: {
  resource: { data?: unknown; error?: unknown; retry: () => void };
  signIn?: () => void;
}) {
  const colors = useFeedColors();
  return resource.error ? (
    <View style={{ gap: 12 }}>
      <Copy>
        {resource.error instanceof AppError
          ? errorMessage[resource.error.code]
          : errorMessage.UNAVAILABLE}
      </Copy>
      <Action label="Reload" secondary small onPress={resource.retry} />
      {signIn && resource.error instanceof AppError && resource.error.code === "AUTH_REQUIRED" && (
        <Action label="Sign in" small onPress={signIn} />
      )}
    </View>
  ) : resource.data === undefined ? (
    <ActivityIndicator color={colors.accent} accessibilityLabel="Loading" />
  ) : null;
}
export function SocialInput({
  label,
  value,
  onChange,
  multiline = false,
  maxLength = 2200,
  testID,
  disabled = false,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  multiline?: boolean;
  maxLength?: number;
  testID?: string;
  disabled?: boolean;
}) {
  const colors = useFeedColors();
  return (
    <View style={{ gap: 8 }}>
      <Copy kind="small">{label}</Copy>
      <TextInput
        testID={testID}
        accessibilityLabel={label}
        placeholder={label}
        placeholderTextColor={colors.muted}
        value={value}
        editable={!disabled}
        onChangeText={onChange}
        multiline={multiline}
        maxLength={maxLength}
        style={{
          ...typography.body,
          color: colors.text,
          backgroundColor: colors.panel,
          borderWidth: 1,
          borderColor: colors.border,
          borderRadius: 6,
          padding: 12,
          minHeight: multiline ? 96 : 48,
          textAlignVertical: "top",
        }}
      />
    </View>
  );
}
function MutationError({
  mutation,
  reload,
}: {
  mutation: ReturnType<typeof useSocialMutation>;
  reload: () => void;
}) {
  return mutation.error ? (
    <SocialStatus
      resource={{
        error: mutation.error,
        retry: () => {
          mutation.reset();
          reload();
        },
      }}
    />
  ) : null;
}
export function SocialTab({
  label,
  selected,
  onPress,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
}) {
  const colors = useFeedColors();
  return (
    <Pressable
      accessibilityRole="tab"
      accessibilityLabel={label}
      accessibilityState={{ selected }}
      aria-selected={selected}
      onPress={onPress}
      style={{
        gap: 8,
        minHeight: 44,
        justifyContent: "center",
        alignItems: "center",
      }}
    >
      <Copy kind="nav" muted={!selected}>
        {label}
      </Copy>
      <View
        style={{
          width: 24,
          height: 3,
          borderRadius: 2,
          backgroundColor: selected ? colors.accent : "transparent",
        }}
      />
    </Pressable>
  );
}
export function AddIcon() {
  return (
    <View
      style={{
        width: 24,
        height: 24,
        borderRadius: 12,
        backgroundColor: colors.accent,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Copy kind="title" style={{ color: colors.page }}>
        +
      </Copy>
    </View>
  );
}
export function SocialBar({ active, go }: { active: string; go: (name: string) => void }) {
  return (
    <View
      style={{
        height: 76,
        paddingHorizontal: 20,
        backgroundColor: colors.deep,
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
      }}
    >
      {["Feed", "Discover", "New Flare", "Notifications", "Profile"].map((label) => (
        <Pressable
          key={label}
          testID={label === "New Flare" ? "new-flare" : undefined}
          accessibilityRole="tab"
          accessibilityLabel={label}
          accessibilityState={{ selected: active === label }}
          onPress={() => go(label)}
          style={{
            alignItems: "center",
            gap: 4,
            minHeight: 44,
            justifyContent: "center",
          }}
        >
          {label === "New Flare" ? (
            <AddIcon />
          ) : (
            <FoundationIcon
              name={
                label === "Feed"
                  ? "Home"
                  : label === "Discover"
                    ? "Search"
                    : label === "Notifications"
                      ? "News"
                      : "Account"
              }
              selected={active === label}
            />
          )}
          <Copy
            kind="small"
            style={{
              color: active === label ? colors.accent : colors.muted,
            }}
          >
            {label}
          </Copy>
        </Pressable>
      ))}
    </View>
  );
}
function Identity({
  name,
  type,
  verified,
  onPress,
}: {
  name: string;
  type?: string;
  verified?: boolean;
  onPress: () => void;
}) {
  const surface = useFeedColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={name}
      onPress={onPress}
      style={{
        flexDirection: "row",
        gap: 12,
        alignItems: "center",
        minHeight: 47,
      }}
    >
      <View
        style={{
          width: 40,
          height: 40,
          borderRadius: 20,
          backgroundColor: surface.border,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <Copy kind="small">{name.slice(0, 2).toUpperCase()}</Copy>
      </View>
      <View style={{ flex: 1, gap: 4 }}>
        <Copy kind="title">{name}</Copy>
        {!!type && (
          <Copy kind="small" muted>
            {type[0].toUpperCase() + type.slice(1)}
            {verified ? " · Verified" : ""}
          </Copy>
        )}
      </View>
    </Pressable>
  );
}
export function ReportButton({
  api,
  type,
  id,
}: {
  api: SocialApi;
  type: "flare" | "profile" | "comment" | "message";
  id: string;
}) {
  const colors = useFeedColors();
  const [visible, setVisible] = useState(false),
    [reason, setReason] = useState<string>(),
    [details, setDetails] = useState("");
  const mutation = useSocialMutation();
  return (
    <>
      <Action label="Report" icon="report-flag" secondary small onPress={() => setVisible(true)} />
      <Modal
        visible={visible && mutation.allowed}
        transparent
        onRequestClose={() => setVisible(false)}
      >
        <View
          style={{
            flex: 1,
            justifyContent: "flex-end",
            backgroundColor: `${colors.deep}99`,
          }}
        >
          <View style={{ padding: 20, gap: 20, backgroundColor: colors.panel }}>
            <Copy kind="h2">Report</Copy>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
              {reportReasons.map((item) => (
                <Action
                  key={item}
                  label={item}
                  small
                  secondary={reason !== item}
                  onPress={() => setReason(item)}
                />
              ))}
            </View>
            <SocialInput
              label="Details"
              value={details}
              onChange={setDetails}
              multiline
              maxLength={2000}
            />
            <MutationError mutation={mutation} reload={() => setVisible(false)} />
            <Action
              label="Send report"
              disabled={!reason || mutation.blocked}
              onPress={() =>
                void mutation.run(async (signal) => {
                  await api.request("/api/social/reports", socialCreated, {
                    body: {
                      targetType: type,
                      targetId: socialId(id),
                      reason,
                      details,
                    },
                    idempotencyKey: randomUUID(),
                    signal,
                  });
                  if (!signal.aborted) setVisible(false);
                })
              }
            />
            <Action label="Cancel" secondary onPress={() => setVisible(false)} />
          </View>
        </View>
      </Modal>
    </>
  );
}
export function FlareCard({
  api,
  flare,
  width,
  navigate,
  reload,
  detail = false,
}: {
  api: SocialApi;
  flare: SocialFlare;
  width: number;
  navigate: Navigate;
  reload: () => void;
  detail?: boolean;
}) {
  const appearance = useFeedMode();
  const colors = useFeedColors();
  const mutation = useSocialMutation(),
    [flip, setFlip] = useState(false),
    [more, setMore] = useState(false);
  const react = (action: "hit" | "miss" | "flip" | "bunker", on: boolean) =>
    mutation.run(async (signal) => {
      const updated = await api.request(
        `/api/social/flares/${flare.id}/reaction`,
        parseSocialDetail,
        { body: { action, on }, idempotencyKey: randomUUID(), signal },
      );
      if (updated.id !== flare.id) throw new AppError("INVALID_RESPONSE");
      if (!signal.aborted) {
        setFlip(false);
        reload();
      }
    });
  return (
    <View
      style={{ width, gap: 16, paddingBottom: 24 }}
      testID={detail && flare.status === "published" ? "published-flare" : undefined}
    >
      <Identity
        name={flare.name}
        type={flare.type}
        verified={flare.verified}
        onPress={() => navigate.profile(flare.profileId)}
      />
      <FlatList
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        data={flare.images}
        initialNumToRender={1}
        maxToRenderPerBatch={2}
        windowSize={3}
        keyExtractor={(image) => image.id}
        getItemLayout={(_data, index) => ({
          length: width,
          offset: width * index,
          index,
        })}
        renderItem={({ item }) => (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Open Flare"
            onPress={() => !detail && navigate.flare(flare.id)}
          >
            <SocialImage api={api} image={item} width={width} mode={appearance} />
          </Pressable>
        )}
        ListEmptyComponent={<EmptyMedia width={width} ratio={4 / 5} />}
      />
      <View style={{ flexDirection: "row", gap: 4 }} accessibilityLabel="Flare reactions">
        <ReactionAction
          name="hit"
          label={`Hit${flare.hit ? " " + flare.hit : ""}`}
          active={flare.mine === "hit"}
          disabled={mutation.blocked || flare.status !== "published"}
          onPress={() => void react("hit", flare.mine !== "hit")}
        />
        <ReactionAction
          name="miss"
          label={`Miss${flare.miss ? " " + flare.miss : ""}`}
          active={flare.mine === "miss"}
          disabled={mutation.blocked || flare.status !== "published"}
          onPress={() => void react("miss", flare.mine !== "miss")}
        />
        <ReactionAction
          name="flip"
          label="Flip"
          active={flare.flipped}
          disabled={mutation.blocked || flare.status !== "published"}
          onPress={() => setFlip(true)}
        />
        <ReactionAction
          name="bunker"
          label="Bunker"
          active={flare.saved}
          disabled={mutation.blocked || flare.status !== "published"}
          onPress={() => void react("bunker", !flare.saved)}
        />
      </View>
      {!!flare.caption && <Copy>{flare.caption}</Copy>}
      <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
        <Action label="Reply" secondary small onPress={() => navigate.flare(flare.id)} />
        <Action
          label="Share"
          icon="share"
          secondary
          small
          onPress={() => void Share.share({ message: `${SITE}/social/flares/${flare.id}` })}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="More actions"
          accessibilityState={{ expanded: more }}
          onPress={() => setMore((value) => !value)}
          style={{ minHeight: 44, minWidth: 44, alignItems: "center", justifyContent: "center" }}
        >
          <TngoIcon name="more-menu" color={colors.text} />
        </Pressable>
      </View>
      {more && (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          <ReportButton api={api} type="flare" id={flare.id} />
          <Action
            label="Block profile"
            icon="block-user"
            secondary
            small
            disabled={mutation.blocked}
            onPress={() =>
              void mutation.run(async (signal) => {
                await api.request(`/api/social/profiles/${flare.profileId}/block`, socialOK, {
                  body: { on: true },
                  idempotencyKey: randomUUID(),
                  signal,
                });
                if (!signal.aborted) {
                  setMore(false);
                  reload();
                }
              })
            }
          />
        </View>
      )}
      {flare.status === "draft" && (
        <>
          <Copy kind="label">Draft</Copy>
          <Action label="Edit draft" secondary small onPress={() => navigate.editDraft(flare.id)} />
        </>
      )}
      <MutationError mutation={mutation} reload={reload} />
      <Modal visible={flip && mutation.allowed} transparent onRequestClose={() => setFlip(false)}>
        <View
          style={{
            flex: 1,
            justifyContent: "flex-end",
            backgroundColor: `${colors.deep}99`,
          }}
        >
          <View style={{ padding: 20, gap: 20, backgroundColor: colors.panel }}>
            <Copy kind="h2">Flip</Copy>
            <Action
              label={flare.flipped ? "Remove Flip" : "Flip"}
              disabled={mutation.blocked}
              onPress={() => void react("flip", !flare.flipped)}
            />
            <Action
              label="Send in a message"
              secondary
              onPress={() => {
                setFlip(false);
                navigate.messages(undefined, flare.id);
              }}
            />
            <Action
              label="Share"
              icon="share"
              secondary
              onPress={() =>
                void Share.share({
                  message: `${SITE}/social/flares/${flare.id}`,
                })
              }
            />
            <Action label="Cancel" secondary onPress={() => setFlip(false)} />
          </View>
        </View>
      </Modal>
    </View>
  );
}
function FlareRow({
  api,
  items,
  width,
  navigate,
  reload,
}: {
  api: SocialApi;
  items: SocialFlare[];
  width: number;
  navigate: Navigate;
  reload: () => void;
}) {
  return (
    <View style={{ gap: 32 }}>
      <Copy kind="h3">Flares</Copy>
      <FlatList
        horizontal
        data={items}
        keyExtractor={(f) => f.id}
        initialNumToRender={1}
        maxToRenderPerBatch={2}
        windowSize={3}
        showsHorizontalScrollIndicator={false}
        snapToInterval={width + 24}
        decelerationRate="fast"
        disableIntervalMomentum
        ItemSeparatorComponent={() => <View style={{ width: 24 }} />}
        renderItem={({ item }) => (
          <FlareCard api={api} flare={item} width={width} navigate={navigate} reload={reload} />
        )}
        ListEmptyComponent={<EmptyMedia width={width} ratio={4 / 5} />}
      />
    </View>
  );
}
function ProfileSetup({
  api,
  profile,
  done,
}: {
  api: SocialApi;
  profile?: SocialProfile;
  done: () => void;
}) {
  const [name, setName] = useState(profile?.name ?? ""),
    [bio, setBio] = useState(profile?.bio ?? "");
  const [channelId, setChannelId] = useState<string | null>(null);
  const creating = !profile;
  const channels = usePublicResource(
    useCallback(
      async (signal) =>
        creating ? api.request("/api/social/me", parseSocialOwnedChannels, { signal }) : [],
      [api, creating],
    ),
  );
  const mutation = useSocialMutation();
  const unavailable =
    creating &&
    (!channels.data || !!(channelId && !channels.data.some((channel) => channel.id === channelId)));
  return (
    <View style={{ gap: 20 }}>
      <Copy kind="h2" style={{ color: colors.accent }}>
        Profile
      </Copy>
      <SocialInput
        label="Name"
        value={name}
        onChange={setName}
        maxLength={80}
        disabled={mutation.blocked}
      />
      <SocialInput
        label="Bio"
        value={bio}
        onChange={setBio}
        multiline
        maxLength={500}
        disabled={mutation.blocked}
      />
      {creating && <SocialStatus resource={channels} />}
      {creating && !!channels.data?.length && (
        <View style={{ gap: 12 }}>
          <Copy kind="title">Channel</Copy>
          <SocialTab
            label="Personal profile"
            selected={channelId === null}
            onPress={() => {
              if (!mutation.blocked) setChannelId(null);
            }}
          />
          {channels.data.map((channel) => (
            <SocialTab
              key={channel.id}
              label={channel.name}
              selected={channelId === channel.id}
              onPress={() => {
                if (!mutation.blocked) setChannelId(channel.id);
              }}
            />
          ))}
        </View>
      )}
      <MutationError mutation={mutation} reload={channels.retry} />
      <Action
        label="Save profile"
        disabled={!name.trim() || mutation.blocked || unavailable}
        onPress={() =>
          void mutation.run(async (signal) => {
            await api.request(
              "/api/social/me",
              (value) => parseSocialProfile(object(value).profile),
              {
                body: {
                  name: name.trim(),
                  bio,
                  ...(creating && channelId ? { channelId } : {}),
                },
                idempotencyKey: randomUUID(),
                signal,
              },
            );
            if (!signal.aborted) done();
          })
        }
      />
    </View>
  );
}
export function SocialFeedScreen({
  api,
  width,
  navigate,
  signIn,
  bunker = false,
  appearance,
  onAppearance,
}: {
  api: SocialApi;
  width: number;
  navigate: Navigate;
  signIn: () => void;
  bunker?: boolean;
  appearance: ThemePreference;
  onAppearance: (value: ThemePreference) => void;
}) {
  const systemMode = useColorScheme();
  const modeColor = resolveTheme(appearance, systemMode),
    surface = palette[modeColor];
  const [options, setOptions] = useState(false),
    [security, setSecurity] = useState(false),
    [openStory, setOpenStory] = useState<string>();
  const [filter, setFilter] = useState<"All" | "Flares" | "Stories" | "Videos">("All");
  const [mode, setMode] = useState<"following" | "discover">("discover");
  const [cursors, setCursors] = useState<SocialCursor[]>([]);
  const cursor = cursors.at(-1),
    feedPath = bunker ? "/api/social/bunker" : socialFlarePagePath(null, mode, cursor);
  const me = usePublicResource(
    useCallback((signal) => api.request("/api/social/me", parseSocialMe, { signal }), [api]),
  );
  const resource = usePublicResource(
    useCallback(
      async (signal) => ({
        items: await api.request(feedPath, parseSocialFeed, { signal }),
      }),
      [api, feedPath],
    ),
  );
  const storyResource = usePublicResource(
    useCallback(
      (signal) =>
        api.request(`/api/social/stories?mode=${bunker ? "bunker" : mode}`, parseSocialStories, {
          signal,
        }),
      [api, bunker, mode],
    ),
  );
  const videos = usePublicResource(
    useCallback(
      async (signal) => {
        if ((filter !== "Videos" && filter !== "All") || bunker) return [];
        const { pages } = await loadBrandPages(api, signal);
        return pages.flatMap((page) => [...page.films, ...page.stories]);
      },
      [api, filter, bunker],
    ),
  );
  const stories = storyResource.data ?? [];
  const flares = resource.data?.items ?? [];
  return (
    <ThemeModeContext.Provider value={modeColor}>
      <FeedAppearance.Provider value={modeColor}>
        <View
          style={{ padding: 20, paddingTop: 24, gap: 24, backgroundColor: surface.page }}
          testID="social-feed"
        >
          <View
            style={{
              flexDirection: "row",
              flexWrap: "wrap",
              gap: 12,
              alignItems: "center",
              justifyContent: "space-between",
            }}
          >
            <Copy kind="h2">{bunker ? "Bunker" : "Feed"}</Copy>
            <Action label="New Flare" small onPress={navigate.create} />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Feed options"
              accessibilityState={{ expanded: options }}
              onPress={() => setOptions((value) => !value)}
              style={{
                minWidth: 44,
                minHeight: 44,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <TngoIcon name="more-menu" color={surface.text} />
            </Pressable>
          </View>
          {options && (
            <View style={{ gap: 12 }}>
              <Copy kind="small">Appearance</Copy>
              <View style={{ flexDirection: "row", gap: 16, flexWrap: "wrap" }}>
                {(["light", "dark", "system"] as const).map((value) => (
                  <SocialTab
                    key={value}
                    label={value[0].toUpperCase() + value.slice(1)}
                    selected={appearance === value}
                    onPress={() => onAppearance(value)}
                  />
                ))}
              </View>
            </View>
          )}
          <Action
            label="Privacy explained"
            icon="e2ee-lock"
            secondary
            small
            onPress={() => setSecurity(true)}
          />
          <Modal
            visible={security}
            presentationStyle="fullScreen"
            onRequestClose={() => setSecurity(false)}
          >
            <SafeAreaView style={{ flex: 1, backgroundColor: surface.page }}>
              <ScrollView contentContainerStyle={{ padding: 20, gap: 20 }}>
                <Action label="Back to Feed" secondary onPress={() => setSecurity(false)} />
                <SecurityExplainerScreen />
              </ScrollView>
            </SafeAreaView>
          </Modal>
          <Modal
            visible={!!openStory}
            presentationStyle="fullScreen"
            statusBarTranslucent
            onRequestClose={() => setOpenStory(undefined)}
          >
            <SafeAreaView style={{ flex: 1, backgroundColor: "#0E1012" }}>
              <FeedAppearance.Provider value="dark">
                <Action label="Close Story" secondary onPress={() => setOpenStory(undefined)} />
                <ScrollView contentContainerStyle={{ flexGrow: 1 }}>
                  {openStory && <SocialStoryScreen api={api} id={openStory} />}
                </ScrollView>
              </FeedAppearance.Provider>
            </SafeAreaView>
          </Modal>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ gap: 16 }}
            accessibilityLabel="Stories and Flares"
          >
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Create a Story"
              onPress={navigate.createStory}
              style={{ width: 76, alignItems: "center", gap: 8 }}
            >
              <View
                style={{
                  height: 64,
                  width: 64,
                  borderRadius: 32,
                  backgroundColor: surface.panel,
                  borderWidth: 2,
                  borderColor: surface.border,
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Copy kind="h2">+</Copy>
              </View>
              <Copy kind="small">Your Story</Copy>
            </Pressable>
            {stories.map((story) => (
              <Pressable
                key={story.id}
                accessibilityRole="button"
                accessibilityLabel={`Story by ${story.name}`}
                onPress={() => setOpenStory(story.id)}
                style={{ width: 76, alignItems: "center", gap: 8 }}
              >
                <View
                  style={{
                    height: 64,
                    width: 64,
                    borderRadius: 32,
                    borderWidth: 3,
                    borderColor: TNGO_ICON_ACTIVE_LIME,
                    alignItems: "center",
                    justifyContent: "center",
                    backgroundColor: surface.panel,
                  }}
                >
                  <Copy kind="title">{story.name.slice(0, 2).toUpperCase()}</Copy>
                </View>
                <Copy kind="small" lines={1}>
                  {story.name}
                </Copy>
              </Pressable>
            ))}
            {flares.slice(0, 6).map((flare) => (
              <Pressable
                key={flare.id}
                accessibilityRole="button"
                accessibilityLabel={`Flare by ${flare.name}`}
                onPress={() => navigate.flare(flare.id)}
                style={{ width: 76, alignItems: "center", gap: 8 }}
              >
                <View
                  style={{
                    height: 64,
                    width: 64,
                    borderRadius: 32,
                    borderWidth: 2,
                    borderColor: surface.border,
                    alignItems: "center",
                    justifyContent: "center",
                    backgroundColor: surface.panel,
                  }}
                >
                  <Copy kind="title">{flare.name.slice(0, 2).toUpperCase()}</Copy>
                </View>
                <Copy kind="small" lines={1}>
                  {flare.name}
                </Copy>
              </Pressable>
            ))}
          </ScrollView>
          <View
            style={{ flexDirection: "row", flexWrap: "wrap", gap: 20 }}
            accessibilityLabel="Feed format"
          >
            {(["All", "Flares", "Stories", "Videos"] as const).map((value) => (
              <SocialTab
                key={value}
                label={value}
                selected={filter === value}
                onPress={() => setFilter(value)}
              />
            ))}
          </View>
          {!bunker && (
            <View style={{ flexDirection: "row", gap: 24 }}>
              {(["discover", "following"] as const).map((value) => (
                <SocialTab
                  key={value}
                  label={value === "following" ? "Following" : "For you"}
                  selected={mode === value}
                  onPress={() => {
                    setCursors([]);
                    setMode(value);
                  }}
                />
              ))}
            </View>
          )}
          <SocialStatus resource={resource} signIn={signIn} />
          {me.data === null && (
            <ProfileSetup
              api={api}
              done={() => {
                me.retry();
                resource.retry();
              }}
            />
          )}
          {(filter === "All" || filter === "Flares") && (
            <View style={{ gap: 28 }}>
              {flares.map((flare) => (
                <View
                  key={flare.id}
                  style={{
                    backgroundColor: surface.panel,
                    borderRadius: 16,
                    overflow: "hidden",
                    paddingTop: 16,
                  }}
                >
                  <FlareCard
                    api={api}
                    flare={flare}
                    width={width}
                    navigate={navigate}
                    reload={resource.retry}
                  />
                </View>
              ))}
              {resource.data && !flares.length && (
                <>
                  <EmptyMedia width={width} ratio={4 / 5} />
                  <Copy muted>No Flares here yet.</Copy>
                </>
              )}
              {!bunker && (
                <FlarePageControls
                  items={resource.data?.items}
                  cursor={cursor}
                  back={
                    cursors.length ? () => setCursors((value) => value.slice(0, -1)) : undefined
                  }
                  more={(next) => setCursors((value) => [...value, next])}
                />
              )}
            </View>
          )}
          {(filter === "All" || filter === "Stories" || filter === "Videos") && (
            <View style={{ gap: 24 }}>
              {/* One message is enough when Flares and Stories fail for the same reason. */}
              {!(filter === "All" && resource.error) && (
                <SocialStatus resource={storyResource} signIn={signIn} />
              )}
              {(filter === "Videos" || filter === "All") && (
                <>
                  <SocialStatus resource={videos} signIn={signIn} />
                  {videos.data?.map((video) => (
                    <Pressable
                      key={video.id}
                      accessibilityRole="button"
                      accessibilityLabel={`Play ${video.title}`}
                      onPress={() => navigate.film(video.id)}
                      style={{ gap: 12 }}
                    >
                      <Picture
                        uri={siteImage(video.artworkPath)}
                        width={video.orientation === "portrait" ? Math.min(width, 300) : width}
                        ratio={video.orientation === "portrait" ? 9 / 16 : 16 / 9}
                        alt={video.title}
                      />
                      <Copy kind="title">{video.title}</Copy>
                    </Pressable>
                  ))}
                </>
              )}
              {stories.map((story) => (
                <Pressable
                  key={story.id}
                  accessibilityRole="button"
                  accessibilityLabel={`Play Story by ${story.name}`}
                  onPress={() => setOpenStory(story.id)}
                  style={{ gap: 12 }}
                >
                  <Picture
                    uri={story.poster}
                    width={Math.min(width, 300)}
                    ratio={9 / 16}
                    alt={story.caption || story.name}
                  />
                  <Copy kind="title">{story.name}</Copy>
                  <Copy>{story.caption}</Copy>
                </Pressable>
              ))}
              {storyResource.data &&
                !stories.length &&
                (filter !== "Videos" || videos.data?.length === 0) && (
                  <>
                    <EmptyMedia width={Math.min(width, 300)} ratio={9 / 16} />
                    <Copy muted>No {filter === "Videos" ? "videos" : "Stories"} here yet.</Copy>
                  </>
                )}
            </View>
          )}
        </View>
      </FeedAppearance.Provider>
    </ThemeModeContext.Provider>
  );
}

function Comments({
  api,
  id,
  me,
  reloadFlare,
}: {
  api: SocialApi;
  id: string;
  me: SocialProfile | null | undefined;
  reloadFlare: () => void;
}) {
  const resource = usePublicResource(
    useCallback(
      (signal) =>
        api.request(`/api/social/comments/${socialId(id)}?type=flare`, parseSocialComments, {
          signal,
        }),
      [api, id],
    ),
  );
  const [body, setBody] = useState(""),
    [parent, setParent] = useState<string | null>(null);
  const mutation = useSocialMutation();
  const comments = resource.data ?? [],
    depth = (id: string) => {
      let n = 0,
        at = comments.find((c) => c.id === id);
      const seen = new Set<string>();
      while (at?.parentId && !seen.has(at.id) && n < 8) {
        seen.add(at.id);
        at = comments.find((c) => c.id === at?.parentId);
        n++;
      }
      return Math.min(n * 25, 75);
    };
  return (
    <View style={{ gap: 24 }}>
      <Copy kind="h3">Comments</Copy>
      <SocialStatus resource={resource} />
      {comments.map((comment) => (
        <View
          key={comment.id}
          style={{
            padding: 16,
            marginLeft: depth(comment.id),
            backgroundColor: colors.panel,
            gap: 16,
          }}
        >
          <Copy kind="title">{comment.name}</Copy>
          <Copy>{comment.body}</Copy>
          <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
            {(["hit", "miss"] as const).map((action) => (
              <Action
                key={action}
                label={action === "hit" ? "Hit" : "Miss"}
                raised={comment.mine !== action}
                small
                disabled={mutation.blocked}
                onPress={() =>
                  void mutation.run(async (signal) => {
                    await api.request(`/api/social/comments/${comment.id}/reaction`, socialOK, {
                      body: { action, on: comment.mine !== action },
                      idempotencyKey: randomUUID(),
                      signal,
                    });
                    if (!signal.aborted) resource.retry();
                  })
                }
              />
            ))}
            <Action label="Reply" raised small onPress={() => setParent(comment.id)} />
            <ReportButton api={api} type="comment" id={comment.id} />
            {comment.profileId === me?.id && (
              <Action
                label="Delete"
                secondary
                small
                disabled={mutation.blocked}
                onPress={() =>
                  void mutation.run(async (signal) => {
                    await api.request(`/api/social/comments/${comment.id}/delete`, socialOK, {
                      body: {},
                      idempotencyKey: randomUUID(),
                      signal,
                    });
                    if (!signal.aborted) resource.retry();
                  })
                }
              />
            )}
          </View>
        </View>
      ))}
      {parent && <Action label="Cancel reply" secondary small onPress={() => setParent(null)} />}
      <SocialInput label="Reply" value={body} onChange={setBody} multiline maxLength={2000} />
      <MutationError mutation={mutation} reload={resource.retry} />
      <Action
        label="Reply"
        small
        disabled={!body.trim() || mutation.blocked || !resource.data}
        onPress={() =>
          void mutation.run(async (signal) => {
            await api.request("/api/social/comments", socialCreated, {
              body: {
                targetType: "flare",
                targetId: id,
                body: body.trim(),
                parentId: parent,
              },
              idempotencyKey: randomUUID(),
              signal,
            });
            if (!signal.aborted) {
              setBody("");
              setParent(null);
              resource.retry();
              reloadFlare();
            }
          })
        }
      />
    </View>
  );
}
export function SocialFlareScreen({
  api,
  id,
  width,
  navigate,
}: {
  api: SocialApi;
  id: string;
  width: number;
  navigate: Navigate;
}) {
  const resource = usePublicResource(
    useCallback(
      (signal) =>
        api.request(`/api/social/flares/${socialId(id)}`, parseSocialDetail, {
          signal,
        }),
      [api, id],
    ),
  );
  const me = usePublicResource(
    useCallback((signal) => api.request("/api/social/me", parseSocialMe, { signal }), [api]),
  );
  return (
    <View style={{ padding: 20, paddingTop: 24, gap: 32 }}>
      <Copy kind="h2" style={{ color: colors.accent }}>
        Flares
      </Copy>
      <View style={{ flexDirection: "row", gap: 24 }}>
        <SocialTab label="View" selected onPress={() => {}} />
        <SocialTab label="Create" selected={false} onPress={navigate.create} />
      </View>
      <SocialStatus resource={resource} />
      {resource.data ? (
        <FlareCard
          detail
          api={api}
          flare={resource.data}
          width={width}
          navigate={navigate}
          reload={resource.retry}
        />
      ) : (
        <EmptyMedia width={width} ratio={4 / 5} />
      )}
      <Comments api={api} id={id} me={me.data} reloadFlare={resource.retry} />
    </View>
  );
}
function Person({
  api,
  profile,
  navigate,
  reload,
  ownId,
}: {
  api: SocialApi;
  profile: SocialProfile;
  navigate: Navigate;
  reload: () => void;
  ownId?: string;
}) {
  const mutation = useSocialMutation();
  return (
    <View
      style={{
        padding: 16,
        backgroundColor: colors.panel,
        borderRadius: 12,
        gap: 16,
      }}
    >
      <Identity
        name={profile.name}
        type={profile.type}
        verified={profile.verified}
        onPress={() => navigate.profile(profile.id)}
      />
      {profile.id !== ownId && (
        <Action
          label={profile.following ? "Following" : "Follow"}
          small
          raised={profile.following}
          disabled={mutation.blocked}
          onPress={() =>
            void mutation.run(async (signal) => {
              await api.request(`/api/social/profiles/${profile.id}/follow`, socialOK, {
                body: { on: !profile.following },
                idempotencyKey: randomUUID(),
                signal,
              });
              if (!signal.aborted) reload();
            })
          }
        />
      )}
      <MutationError mutation={mutation} reload={reload} />
    </View>
  );
}
export function SocialDiscoverScreen({
  api,
  navigate,
  initialMode = "discover",
}: {
  api: SocialApi;
  navigate: Navigate;
  initialMode?: "discover" | "following" | "followers";
}) {
  const [query, setQuery] = useState(""),
    [mode, setMode] = useState(initialMode);
  const resource = usePublicResource(
    useCallback(
      (signal) =>
        api.request(
          `/api/social/profiles?q=${encodeURIComponent(query)}&mode=${mode}`,
          parseSocialPeople,
          { signal },
        ),
      [api, query, mode],
    ),
  );
  return (
    <View style={{ padding: 20, paddingTop: 24, gap: 32 }}>
      <Copy kind="h2" style={{ color: colors.accent }}>
        Discover
      </Copy>
      <SocialInput label="Search people" value={query} onChange={setQuery} maxLength={100} />
      <View style={{ flexDirection: "row", gap: 20 }}>
        {(["discover", "following", "followers"] as const).map((value) => (
          <SocialTab
            key={value}
            label={value[0].toUpperCase() + value.slice(1)}
            selected={mode === value}
            onPress={() => setMode(value)}
          />
        ))}
      </View>
      <SocialStatus resource={resource} />
      {resource.data?.map((profile) => (
        <Person
          key={profile.id}
          api={api}
          profile={profile}
          navigate={navigate}
          reload={resource.retry}
        />
      ))}
    </View>
  );
}
function FlarePageControls({
  items,
  cursor,
  back,
  more,
}: {
  items: SocialFlare[] | undefined;
  cursor?: SocialCursor;
  back?: () => void;
  more: (cursor: SocialCursor) => void;
}) {
  const last = items?.at(-1);
  return (
    <View style={{ flexDirection: "row", gap: 12 }}>
      {back && <Action label="Back" secondary small onPress={back} />}
      {items?.length === 24 && last && last.id !== cursor?.id && (
        <Action
          label="More"
          secondary
          small
          onPress={() => more({ createdAt: last.createdAt, id: last.id })}
        />
      )}
    </View>
  );
}
function ProfileFlares({
  api,
  id,
  width,
  navigate,
}: {
  api: SocialApi;
  id: string;
  width: number;
  navigate: Navigate;
}) {
  const [cursors, setCursors] = useState<SocialCursor[]>([]),
    cursor = cursors.at(-1),
    path = socialFlarePagePath(id, "discover", cursor);
  const resource = usePublicResource(
    useCallback((signal) => api.request(path, parseSocialFeed, { signal }), [api, path]),
  );
  return (
    <View style={{ gap: 24 }}>
      <SocialStatus resource={resource} />
      <FlareRow
        api={api}
        items={resource.data ?? []}
        width={width}
        navigate={navigate}
        reload={resource.retry}
      />
      <FlarePageControls
        items={resource.data}
        cursor={cursor}
        back={cursors.length ? () => setCursors((value) => value.slice(0, -1)) : undefined}
        more={(next) => setCursors((value) => [...value, next])}
      />
    </View>
  );
}
function ProfileMedia({
  api,
  id,
  kind,
  width,
  navigate,
}: {
  api: SocialApi;
  id: string;
  kind: "films" | "stories";
  width: number;
  navigate: Navigate;
}) {
  const resource = usePublicResource(
    useCallback(
      async (signal) => {
        const value = await api.request(
          `/api/social/profiles/${socialId(id)}/media?kind=${kind}`,
          object,
          { signal },
        );
        // The endpoint's legacy `items` in Stories has no shape contract. Only the
        // explicitly typed Social Stories collection enters the 9:16 player.
        return kind === "films"
          ? { films: parseSocialFilms(value), stories: [] }
          : { films: [], stories: parseSocialStories(value) };
      },
      [api, id, kind],
    ),
  );
  return (
    <View style={{ gap: 24 }}>
      <Copy kind="h3">{kind === "films" ? "Films" : "Stories"}</Copy>
      <SocialStatus resource={resource} />
      {kind === "films"
        ? resource.data?.films.map((item) => (
            <Pressable
              key={item.id}
              accessibilityRole="button"
              accessibilityLabel={item.title}
              onPress={() => navigate.film(item.id)}
              style={{ gap: 12 }}
            >
              <Picture uri={item.image} ratio={16 / 9} width={width} alt={item.title} />
              <Copy kind="title">{item.title}</Copy>
            </Pressable>
          ))
        : resource.data?.stories.map((item) => (
            <Pressable
              key={item.id}
              accessibilityRole="button"
              accessibilityLabel={item.caption || item.name}
              onPress={() => navigate.story(item.id)}
              style={{ gap: 12 }}
            >
              <Picture
                uri={item.poster}
                ratio={9 / 16}
                width={width}
                alt={item.caption || item.name}
              />
              {!!item.caption && <Copy>{item.caption}</Copy>}
            </Pressable>
          ))}
      {!(kind === "films" ? resource.data?.films.length : resource.data?.stories.length) && (
        <EmptyMedia width={width} ratio={kind === "films" ? 16 / 9 : 9 / 16} />
      )}
    </View>
  );
}
function ProfileConnections({
  api,
  id,
  mode,
  navigate,
  ownId,
}: {
  api: SocialApi;
  id: string;
  mode: "followers" | "following";
  navigate: Navigate;
  ownId?: string;
}) {
  const [cursors, setCursors] = useState<{ id: string; name: string }[]>([]),
    cursor = cursors.at(-1);
  const path =
    `/api/social/profiles/${socialId(id)}/connections?mode=${mode}` +
    (cursor
      ? `&beforeName=${encodeURIComponent(cursor.name)}&beforeId=${encodeURIComponent(cursor.id)}`
      : "");
  const resource = usePublicResource(
    useCallback((signal) => api.request(path, parseSocialConnections, { signal }), [api, path]),
  );
  return (
    <View style={{ gap: 24 }}>
      <Copy kind="h3">{mode === "followers" ? "Followers" : "Following"}</Copy>
      <SocialStatus resource={resource} />
      {resource.data?.profiles.map((person) => (
        <Person
          key={person.id}
          api={api}
          profile={person}
          ownId={ownId}
          navigate={navigate}
          reload={resource.retry}
        />
      ))}
      <View style={{ flexDirection: "row", gap: 12 }}>
        {!!cursors.length && (
          <Action
            label="Back"
            secondary
            small
            onPress={() => setCursors((value) => value.slice(0, -1))}
          />
        )}
        {resource.data?.next && (
          <Action
            label="More"
            secondary
            small
            onPress={() => {
              const next = resource.data?.next;
              if (next && next.id !== cursor?.id) setCursors((value) => [...value, next]);
            }}
          />
        )}
      </View>
    </View>
  );
}

export function SocialProfileScreen({
  api,
  id,
  width,
  navigate,
}: {
  api: SocialApi;
  id?: string;
  width: number;
  navigate: Navigate;
}) {
  const me = usePublicResource(
    useCallback((signal) => api.request("/api/social/me", parseSocialMe, { signal }), [api]),
  );
  const target = id ?? me.data?.id;
  const resource = usePublicResource(
    useCallback(
      async (signal) =>
        target
          ? api.request(`/api/social/profiles/${socialId(target)}`, parseSocialProfilePage, {
              signal,
            })
          : null,
      [api, target],
    ),
  );
  const [tab, setTab] = useState<"Flares" | "Films" | "Stories" | "Followers" | "Following">(
    "Flares",
  );
  const [editing, setEditing] = useState(false),
    mutation = useSocialMutation();
  const p = resource.data?.profile;
  return (
    <View style={{ padding: 20, paddingTop: 24, gap: 32 }} testID="social-profile">
      <Copy kind="h2" style={{ color: colors.accent }}>
        Profile
      </Copy>
      <SocialStatus resource={me} />
      {me.data === null || editing ? (
        <ProfileSetup
          api={api}
          profile={p}
          done={() => {
            setEditing(false);
            me.retry();
            resource.retry();
          }}
        />
      ) : (
        <>
          <SocialStatus resource={resource} />
          {p && (
            <>
              <View style={{ flexDirection: "row", gap: 24 }}>
                <SocialTab
                  label={p.type[0].toUpperCase() + p.type.slice(1)}
                  selected
                  onPress={() => {}}
                />
              </View>
              <Identity name={p.name} type={p.type} verified={p.verified} onPress={() => {}} />
              <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
                {p.id !== me.data?.id ? (
                  <>
                    <Action
                      label={p.following ? "Following" : "Follow"}
                      raised={p.following}
                      small
                      disabled={mutation.blocked}
                      onPress={() =>
                        void mutation.run(async (signal) => {
                          await api.request(`/api/social/profiles/${p.id}/follow`, socialOK, {
                            body: { on: !p.following },
                            idempotencyKey: randomUUID(),
                            signal,
                          });
                          if (!signal.aborted) resource.retry();
                        })
                      }
                    />
                    <Action
                      label="Message"
                      secondary
                      small
                      disabled={!p.mutual}
                      onPress={() => navigate.messages(p.id)}
                    />
                    <Action
                      label="Block"
                      secondary
                      small
                      disabled={mutation.blocked}
                      onPress={() =>
                        void mutation.run(async (signal) => {
                          await api.request(`/api/social/profiles/${p.id}/block`, socialOK, {
                            body: { on: true },
                            idempotencyKey: randomUUID(),
                            signal,
                          });
                          if (!signal.aborted) navigate.feed();
                        })
                      }
                    />
                    <ReportButton api={api} type="profile" id={p.id} />
                  </>
                ) : (
                  <>
                    <Action label="Edit profile" secondary small onPress={() => setEditing(true)} />
                    <Action label="Settings" secondary small onPress={navigate.account} />
                    <Action label="Messages" secondary small onPress={() => navigate.messages()} />
                    <Action label="Bunker" secondary small onPress={navigate.bunker} />
                  </>
                )}
              </View>
              {!!p.bio && <Copy>{p.bio}</Copy>}
              {p.channelSlug && (
                <Action
                  label={
                    p.type === "brand"
                      ? "Visit brand channel"
                      : p.type === "instructor"
                        ? "Courses"
                        : "Visit channel"
                  }
                  secondary
                  onPress={() =>
                    p.type === "brand"
                      ? navigate.brand(p.channelSlug!)
                      : p.type === "instructor"
                        ? navigate.website(`/instructors/${p.channelSlug}`)
                        : navigate.member(p.channelSlug!)
                  }
                />
              )}
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ gap: 24 }}
              >
                {(["Flares", "Films", "Stories", "Followers", "Following"] as const).map(
                  (label) => (
                    <SocialTab
                      key={label}
                      label={label}
                      selected={tab === label}
                      onPress={() => setTab(label)}
                    />
                  ),
                )}
              </ScrollView>
              <MutationError mutation={mutation} reload={resource.retry} />
              {tab === "Flares" && (
                <ProfileFlares key={p.id} api={api} id={p.id} width={width} navigate={navigate} />
              )}
              {(tab === "Films" || tab === "Stories") && (
                <ProfileMedia
                  key={`${p.id}:${tab}`}
                  api={api}
                  id={p.id}
                  kind={tab === "Films" ? "films" : "stories"}
                  width={width}
                  navigate={navigate}
                />
              )}
              {(tab === "Followers" || tab === "Following") && (
                <ProfileConnections
                  ownId={me.data?.id}
                  key={`${p.id}:${tab}`}
                  api={api}
                  id={p.id}
                  mode={tab === "Followers" ? "followers" : "following"}
                  navigate={navigate}
                />
              )}
              {p.type === "instructor" && (
                <View style={{ gap: 24 }}>
                  <Copy kind="h3">Courses</Copy>
                  {resource.data?.courses.map((course) => (
                    <Pressable
                      key={course.id}
                      accessibilityRole="button"
                      accessibilityLabel={course.title}
                      onPress={() => navigate.course(course.id, course.slug)}
                      style={{ gap: 12 }}
                    >
                      <Picture uri={course.cover} width={width} ratio={16 / 9} alt={course.title} />
                      <Copy kind="title">{course.title}</Copy>
                    </Pressable>
                  ))}
                  {!resource.data?.courses.length && <EmptyMedia width={width} ratio={16 / 9} />}
                </View>
              )}
            </>
          )}
        </>
      )}
    </View>
  );
}
const happened: Record<string, string> = {
  follow: "Started following you",
  hit: "Gave you a Hit",
  miss: "Gave you a Miss",
  flip: "Flipped your post",
  comment: "Commented",
  reply: "Replied to your comment",
};
export function SocialNotificationsScreen({
  api,
  navigate,
  alerts,
}: {
  api: SocialApi;
  navigate: Navigate;
  alerts?: React.ReactNode;
}) {
  const mutation = useSocialMutation();
  const resource = usePublicResource(
    useCallback(
      (signal) =>
        api.request(
          "/api/social/notifications",
          (value) => {
            const items = object(value).notifications;
            if (!Array.isArray(items) || items.length > 100) throw new AppError("INVALID_RESPONSE");
            return items.map((entry) => {
              const n = object(entry);
              return {
                id: socialId(n.id),
                actor: socialId(n.actor_id),
                target: socialId(n.target_id),
                type: text(n.target_type),
                kind: text(n.kind),
                name: text(n.name),
              };
            });
          },
          { signal },
        ),
      [api],
    ),
  );
  return (
    <View style={{ padding: 20, paddingTop: 24, gap: 24 }}>
      <Copy kind="h2" style={{ color: colors.accent }}>
        Notifications
      </Copy>
      {alerts}
      <SocialStatus resource={resource} />
      <MutationError mutation={mutation} reload={resource.retry} />
      {resource.data?.map((item) => (
        <Pressable
          key={item.id}
          accessibilityRole="button"
          disabled={mutation.blocked}
          onPress={() =>
            void mutation.run(async (signal) => {
              await api.request("/api/social/notifications", socialOK, {
                body: { id: item.id },
                idempotencyKey: randomUUID(),
                signal,
              });
              if (signal.aborted) return;
              if (item.kind === "follow") navigate.profile(item.actor);
              else if (item.type === "profile") navigate.profile(item.target);
              else if (item.type === "story") navigate.story(item.target);
              else navigate.flare(item.target);
            })
          }
          style={{ padding: 16, backgroundColor: colors.panel, gap: 8 }}
        >
          <Copy kind="title">{item.name}</Copy>
          <Copy kind="small" muted>
            {happened[item.kind] ?? item.kind}
          </Copy>
        </Pressable>
      ))}
    </View>
  );
}
export function SocialStoryScreen({ api, id }: { api: SocialApi; id: string }) {
  return (
    <FeedAppearance.Provider value="dark">
      <StorySequence key={id} api={api} initialId={id} />
    </FeedAppearance.Provider>
  );
}
function StorySequence({ api, initialId }: { api: SocialApi; initialId: string }) {
  const [selected, setSelected] = useState(initialId);
  const sequence = usePublicResource(
    useCallback(
      (signal) => api.request("/api/social/stories?mode=discover", parseSocialStories, { signal }),
      [api],
    ),
  );
  const ids = sequence.data?.map((story) => story.id) ?? [];
  if (!ids.includes(initialId)) ids.unshift(initialId);
  const previous = storyDestination(ids, selected, -1);
  const next = storyDestination(ids, selected, 1);
  return (
    <StoryPlayback
      key={selected}
      api={api}
      id={selected}
      ids={ids}
      previous={previous ? () => setSelected(previous) : undefined}
      next={next ? () => setSelected(next) : undefined}
    />
  );
}
function StoryPlayback({
  api,
  id,
  ids,
  previous,
  next,
}: {
  api: SocialApi;
  id: string;
  ids: string[];
  previous?: () => void;
  next?: () => void;
}) {
  const resource = usePublicResource(
    useCallback(
      (signal) =>
        api.request(
          `/api/social/stories/${socialId(id)}/play`,
          (value) => {
            const story = object(object(value).story);
            if (
              story.id !== id ||
              typeof story.duration !== "number" ||
              !Number.isFinite(story.duration) ||
              story.duration <= 0 ||
              story.duration > 180
            )
              throw new AppError("INVALID_RESPONSE");
            const edit = parseStoryEdit(story.edit);
            if (story.edit != null && !edit) throw new AppError("INVALID_RESPONSE");
            return {
              manifest: parseManifest({ kind: "stream_hls", manifestUrl: story.url }),
              caption: text(story.caption),
              name: text(story.name),
              duration: storyPlaybackDuration(story.duration, edit),
              edit,
            };
          },
          { body: {}, idempotencyKey: randomUUID(), signal },
        ),
      [api, id],
    ),
  );
  const [failed, setFailed] = useState(false),
    [progress, setProgress] = useState(0);
  const gesture = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_event, state) =>
          Math.abs(state.dx) > 24 && Math.abs(state.dx) > Math.abs(state.dy) * 1.5,
        onPanResponderRelease: (_event, state) => {
          if (state.dx < -50) next?.();
          else if (state.dx > 50) previous?.();
        },
      }),
    [previous, next],
  );
  const index = Math.max(0, ids.indexOf(id));
  const window = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const frameWidth = Math.max(
    120,
    Math.min(window.width - 32, 420, ((window.height - insets.top - insets.bottom - 320) * 9) / 16),
  );
  return (
    <View
      style={{
        backgroundColor: "#0E1012",
        padding: 16,
        gap: 16,
        width: "100%",
        alignItems: "center",
      }}
      testID="story-viewer"
    >
      <View style={{ width: frameWidth, gap: 12 }} {...gesture.panHandlers}>
        <View
          accessibilityRole="progressbar"
          accessibilityLabel={`Story ${index + 1} of ${ids.length}`}
          accessibilityValue={{ min: 0, max: 100, now: Math.round(progress * 100) }}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(progress * 100)}
          style={{ flexDirection: "row", gap: 4 }}
        >
          {ids.map((storyId, i) => (
            <View
              key={storyId}
              style={{
                flex: 1,
                height: 4,
                borderRadius: 2,
                backgroundColor: "rgba(255,255,255,0.3)",
                overflow: "hidden",
              }}
            >
              <View
                style={{
                  width: `${(i < index ? 1 : i === index ? progress : 0) * 100}%`,
                  height: 4,
                  backgroundColor: "#FFFFFF",
                }}
              />
            </View>
          ))}
        </View>
        <SocialStatus
          resource={
            failed
              ? {
                  error: new AppError("UNAVAILABLE"),
                  retry: () => {
                    setFailed(false);
                    setProgress(0);
                    resource.retry();
                  },
                }
              : resource
          }
        />
        {resource.data && !failed && (
          <>
            <Copy kind="title" lines={1}>
              {resource.data.name}
            </Copy>
            <SocialStoryPlayer
              manifest={resource.data.manifest}
              edit={resource.data.edit}
              onEnd={() => {
                setProgress(1);
                next?.();
              }}
              onFail={() => setFailed(true)}
              onTime={(seconds) => setProgress(storyProgress(seconds, resource.data!.duration))}
            />
            {!!resource.data.caption && <Copy lines={2}>{resource.data.caption}</Copy>}
          </>
        )}
        <View
          style={{
            flexDirection: "row",
            flexWrap: "wrap",
            justifyContent: "space-between",
            gap: 12,
          }}
        >
          <Action
            label="Previous Story"
            secondary
            disabled={!previous}
            onPress={() => previous?.()}
          />
          <Action label="Next Story" secondary disabled={!next} onPress={() => next?.()} />
        </View>
      </View>
    </View>
  );
}
