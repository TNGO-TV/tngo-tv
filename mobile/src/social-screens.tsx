import { createNativeMutationControl } from "./native-mutation.ts";
import React, {
  useCallback,
  useContext,
  useLayoutEffect,
  useMemo,
  useState,
} from "react";
import {
  ActivityIndicator,
  FlatList,
  Modal,
  Pressable,
  Share,
  TextInput,
  View,
} from "react-native";
import { randomUUID } from "expo-crypto";
import {
  Action,
  Copy,
  EmptyMedia,
  FoundationIcon,
  Picture,
  type as typography,
} from "./foundations.tsx";
import { colors } from "./theme.ts";
import { AppError, errorMessage } from "./contracts.ts";
import { NativeAccess } from "./native-access.ts";
import { usePublicResource } from "./public-resource.ts";
import { SocialImage } from "./social-media.tsx";
import { TEST_SITE } from "./runtime.ts";
import { Player } from "./player.tsx";
import { parseManifest } from "./catalogue.ts";
import { object, siteImage, text } from "./site-data.ts";
import {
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

type Navigate = {
  flare: (id: string) => void;
  profile: (id: string) => void;
  create: () => void;
  editDraft: (id: string) => void;
  feed: () => void;
  discover: (mode?: "discover" | "following" | "followers") => void;
  website: (path: string) => void;
  story: (id: string) => void;
};
export function useSocialMutation(epoch = 0) {
  const permitted = useContext(NativeAccess);
  const control = useMemo(
    () => ({ ...createNativeMutationControl(permitted), epoch }),
    [permitted, epoch],
  );
  const [state, setState] = useState<{
    source: typeof control;
    busy: boolean;
    error?: unknown;
  }>();
  const current = state?.source === control ? state : undefined;
  useLayoutEffect(() => () => control.cancel(), [control]);
  const run = async (task: (signal: AbortSignal) => Promise<void>) => {
    if (current?.error || !control.acquire()) return;
    setState({ source: control, busy: true });
    try {
      await task(control.controller.signal);
    } catch (error) {
      if (!control.controller.signal.aborted)
        setState((previous) =>
          previous?.source === control ? { ...previous, error } : previous,
        );
    } finally {
      control.release();
      setState((previous) =>
        previous?.source === control ? { ...previous, busy: false } : previous,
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
        previous?.source === control
          ? { ...previous, error: undefined }
          : previous,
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
  return resource.error ? (
    <View style={{ gap: 12 }}>
      <Copy>
        {resource.error instanceof AppError
          ? errorMessage[resource.error.code]
          : errorMessage.UNAVAILABLE}
      </Copy>
      <Action label="Reload" secondary small onPress={resource.retry} />
      {signIn &&
        resource.error instanceof AppError &&
        resource.error.code === "AUTH_REQUIRED" && (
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
  return (
    <Pressable
      accessibilityRole="tab"
      accessibilityLabel={label}
      accessibilityState={{ selected }}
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
export function SocialBar({
  active,
  go,
}: {
  active: string;
  go: (name: string) => void;
}) {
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
      {["Feed", "Discover", "New Flare", "Notifications", "Profile"].map(
        (label) => (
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
                fontSize: 12,
                color: active === label ? colors.accent : colors.muted,
              }}
            >
              {label}
            </Copy>
          </Pressable>
        ),
      )}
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
      <FoundationIcon name="Account" />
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
  type: "flare" | "profile" | "comment";
  id: string;
}) {
  const [visible, setVisible] = useState(false),
    [reason, setReason] = useState<string>(),
    [details, setDetails] = useState("");
  const mutation = useSocialMutation();
  return (
    <>
      <Action label="Report" secondary small onPress={() => setVisible(true)} />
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
            <MutationError
              mutation={mutation}
              reload={() => setVisible(false)}
            />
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
            <Action
              label="Cancel"
              secondary
              onPress={() => setVisible(false)}
            />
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
  const mutation = useSocialMutation(),
    [flip, setFlip] = useState(false);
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
      style={{ width, gap: 16 }}
      testID={
        detail && flare.status === "published" ? "published-flare" : undefined
      }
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
            <SocialImage api={api} image={item} width={width} />
          </Pressable>
        )}
        ListEmptyComponent={<EmptyMedia width={width} ratio={4 / 5} />}
      />
      <ReportButton api={api} type="flare" id={flare.id} />
      {!!flare.caption && <Copy>{flare.caption}</Copy>}
      <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
        <Action
          label={`Hit${flare.hit ? " " + flare.hit : ""}`}
          raised={flare.mine !== "hit"}
          small
          disabled={mutation.blocked || flare.status !== "published"}
          onPress={() => void react("hit", flare.mine !== "hit")}
        />
        <Action
          label={`Miss${flare.miss ? " " + flare.miss : ""}`}
          raised={flare.mine !== "miss"}
          small
          disabled={mutation.blocked || flare.status !== "published"}
          onPress={() => void react("miss", flare.mine !== "miss")}
        />
        <Action
          label="Reply"
          raised
          small
          onPress={() => navigate.flare(flare.id)}
        />
        <Action
          label="Flip"
          raised
          small
          disabled={mutation.blocked || flare.status !== "published"}
          onPress={() => setFlip(true)}
        />
        <Action
          label="Bunker"
          raised={!flare.saved}
          small
          disabled={mutation.blocked || flare.status !== "published"}
          onPress={() => void react("bunker", !flare.saved)}
        />
      </View>
      {flare.status === "draft" && (
        <>
          <Copy kind="label">Draft</Copy>
          <Action
            label="Edit draft"
            secondary
            small
            onPress={() => navigate.editDraft(flare.id)}
          />
        </>
      )}
      <MutationError mutation={mutation} reload={reload} />
      <Modal
        visible={flip && mutation.allowed}
        transparent
        onRequestClose={() => setFlip(false)}
      >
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
              label="Share"
              secondary
              onPress={() =>
                void Share.share({
                  message: `${TEST_SITE}/social/flares/${flare.id}`,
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
          <FlareCard
            api={api}
            flare={item}
            width={width}
            navigate={navigate}
            reload={reload}
          />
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
  const mutation = useSocialMutation();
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
      />
      <SocialInput
        label="Bio"
        value={bio}
        onChange={setBio}
        multiline
        maxLength={500}
      />
      <MutationError mutation={mutation} reload={done} />
      <Action
        label="Save profile"
        disabled={!name.trim() || mutation.blocked}
        onPress={() =>
          void mutation.run(async (signal) => {
            await api.request(
              "/api/social/me",
              (value) => parseSocialProfile(object(value).profile),
              {
                body: { name: name.trim(), bio },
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
type Story = {
  id: string;
  name: string;
  caption: string;
  poster: string | null;
};
function parseStories(value: unknown): Story[] {
  const list = object(value).stories;
  if (!Array.isArray(list) || list.length > 24)
    throw new AppError("INVALID_RESPONSE");
  return list.map((entry) => {
    const s = object(entry);
    return {
      id: socialId(s.id),
      name: text(s.name),
      caption: text(s.caption),
      poster: siteImage(s.poster),
    };
  });
}
export function SocialFeedScreen({
  api,
  width,
  navigate,
  signIn,
  bunker = false,
}: {
  api: SocialApi;
  width: number;
  navigate: Navigate;
  signIn: () => void;
  bunker?: boolean;
}) {
  const [mode, setMode] = useState<"following" | "discover">("discover");
  const me = usePublicResource(
    useCallback(
      (signal) => api.request("/api/social/me", parseSocialMe, { signal }),
      [api],
    ),
  );
  const resource = usePublicResource(
    useCallback(
      async (signal) => {
        const [items, stories] = await Promise.all([
          api.request(
            bunker ? "/api/social/bunker" : `/api/social/feed?mode=${mode}`,
            parseSocialFeed,
            { signal },
          ),
          api.request(`/api/social/stories?mode=${mode}`, parseStories, {
            signal,
          }),
        ]);
        return { items, stories };
      },
      [api, mode, bunker],
    ),
  );
  return (
    <View style={{ padding: 20, paddingTop: 24, gap: 32 }} testID="social-feed">
      <View style={{ flexDirection: "row", gap: 24, alignItems: "center" }}>
        <Copy kind="h2" style={{ color: colors.accent }}>
          {bunker ? "Bunker" : "Feed"}
        </Copy>
        <Action
          label="New Flare"
          small
          onPress={navigate.create}
        />
      </View>
      <View style={{ flexDirection: "row", gap: 24 }}>
        {(["following", "discover"] as const).map((value) => (
          <SocialTab
            key={value}
            label={value === "following" ? "Following" : "Discover"}
            selected={mode === value}
            onPress={() => setMode(value)}
          />
        ))}
      </View>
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
      <View style={{ gap: 32 }}>
        <Copy kind="h3">Stories</Copy>
        <FlatList
          horizontal
          data={resource.data?.stories ?? []}
          keyExtractor={(s) => s.id}
          initialNumToRender={1}
          windowSize={3}
          showsHorizontalScrollIndicator={false}
          snapToInterval={width + 24}
          decelerationRate="fast"
          ItemSeparatorComponent={() => <View style={{ width: 24 }} />}
          renderItem={({ item }) => (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={item.caption || item.name}
              onPress={() => navigate.story(item.id)}
              style={{ width, gap: 12 }}
            >
              <Picture
                uri={item.poster}
                width={width}
                ratio={9 / 16}
                alt={item.caption || item.name}
              />
              {!!item.name && <Copy kind="title">{item.name}</Copy>}
            </Pressable>
          )}
          ListEmptyComponent={<EmptyMedia width={width} ratio={9 / 16} />}
        />
      </View>
      <FlareRow
        api={api}
        items={resource.data?.items ?? []}
        width={width}
        navigate={navigate}
        reload={resource.retry}
      />
    </View>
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
        api.request(
          `/api/social/comments/${socialId(id)}?type=flare`,
          parseSocialComments,
          { signal },
        ),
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
                    await api.request(
                      `/api/social/comments/${comment.id}/reaction`,
                      socialOK,
                      {
                        body: { action, on: comment.mine !== action },
                        idempotencyKey: randomUUID(),
                        signal,
                      },
                    );
                    if (!signal.aborted) resource.retry();
                  })
                }
              />
            ))}
            <Action
              label="Reply"
              raised
              small
              onPress={() => setParent(comment.id)}
            />
            <ReportButton api={api} type="comment" id={comment.id} />
            {comment.profileId === me?.id && (
              <Action
                label="Delete"
                secondary
                small
                disabled={mutation.blocked}
                onPress={() =>
                  void mutation.run(async (signal) => {
                    await api.request(
                      `/api/social/comments/${comment.id}/delete`,
                      socialOK,
                      { body: {}, idempotencyKey: randomUUID(), signal },
                    );
                    if (!signal.aborted) resource.retry();
                  })
                }
              />
            )}
          </View>
        </View>
      ))}
      {parent && (
        <Action
          label="Cancel reply"
          secondary
          small
          onPress={() => setParent(null)}
        />
      )}
      <SocialInput
        label="Reply"
        value={body}
        onChange={setBody}
        multiline
        maxLength={2000}
      />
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
    useCallback(
      (signal) => api.request("/api/social/me", parseSocialMe, { signal }),
      [api],
    ),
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
}: {
  api: SocialApi;
  profile: SocialProfile;
  navigate: Navigate;
  reload: () => void;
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
      <Action
        label={profile.following ? "Following" : "Follow"}
        small
        raised={profile.following}
        disabled={mutation.blocked}
        onPress={() =>
          void mutation.run(async (signal) => {
            await api.request(
              `/api/social/profiles/${profile.id}/follow`,
              socialOK,
              {
                body: { on: !profile.following },
                idempotencyKey: randomUUID(),
                signal,
              },
            );
            if (!signal.aborted) reload();
          })
        }
      />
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
      <SocialInput
        label="Search people"
        value={query}
        onChange={setQuery}
        maxLength={100}
      />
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
    useCallback(
      (signal) => api.request("/api/social/me", parseSocialMe, { signal }),
      [api],
    ),
  );
  const target = id ?? me.data?.id;
  const resource = usePublicResource(
    useCallback(
      async (signal) =>
        target
          ? api.request(
              `/api/social/profiles/${socialId(target)}`,
              parseSocialProfilePage,
              { signal },
            )
          : null,
      [api, target],
    ),
  );
  const [editing, setEditing] = useState(false),
    mutation = useSocialMutation();
  const p = resource.data?.profile;
  return (
    <View
      style={{ padding: 20, paddingTop: 24, gap: 32 }}
      testID="social-profile"
    >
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
              <Identity
                name={p.name}
                type={p.type}
                verified={p.verified}
                onPress={() => {}}
              />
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
                          await api.request(
                            `/api/social/profiles/${p.id}/follow`,
                            socialOK,
                            {
                              body: { on: !p.following },
                              idempotencyKey: randomUUID(),
                              signal,
                            },
                          );
                          if (!signal.aborted) resource.retry();
                        })
                      }
                    />
                    <Action
                      label="Block"
                      secondary
                      small
                      disabled={mutation.blocked}
                      onPress={() =>
                        void mutation.run(async (signal) => {
                          await api.request(
                            `/api/social/profiles/${p.id}/block`,
                            socialOK,
                            {
                              body: { on: true },
                              idempotencyKey: randomUUID(),
                              signal,
                            },
                          );
                          if (!signal.aborted) navigate.feed();
                        })
                      }
                    />
                    <ReportButton api={api} type="profile" id={p.id} />
                  </>
                ) : (
                  <>
                    <Action
                      label="Edit profile"
                      secondary
                      small
                      onPress={() => setEditing(true)}
                    />
                    <Action
                      label="Settings"
                      secondary
                      small
                      onPress={() => navigate.website("/account/settings")}
                    />
                    <Action
                      label="Bunker"
                      secondary
                      small
                      onPress={() => navigate.website("/social/bunker")}
                    />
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
                    navigate.website(
                      `/${p.type === "brand" ? "brands" : p.type === "instructor" ? "instructors" : "creators"}/${p.channelSlug}`,
                    )
                  }
                />
              )}
              <View style={{ flexDirection: "row", gap: 24 }}>
                <SocialTab label="Flares" selected onPress={() => {}} />
                {p.id === me.data?.id && (
                  <>
                    <SocialTab
                      label="Followers"
                      selected={false}
                      onPress={() => navigate.discover("followers")}
                    />
                    <SocialTab
                      label="Following"
                      selected={false}
                      onPress={() => navigate.discover("following")}
                    />
                  </>
                )}
              </View>
              <MutationError mutation={mutation} reload={resource.retry} />
              <FlareRow
                api={api}
                items={resource.data?.items ?? []}
                width={width}
                navigate={navigate}
                reload={resource.retry}
              />
            </>
          )}
        </>
      )}
    </View>
  );
}
export function SocialNotificationsScreen({
  api,
  navigate,
}: {
  api: SocialApi;
  navigate: Navigate;
}) {
  const mutation = useSocialMutation();
  const resource = usePublicResource(
    useCallback(
      (signal) =>
        api.request(
          "/api/social/notifications",
          (value) => {
            const items = object(value).notifications;
            if (!Array.isArray(items) || items.length > 100)
              throw new AppError("INVALID_RESPONSE");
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
            {item.kind}
          </Copy>
        </Pressable>
      ))}
    </View>
  );
}
export function SocialStoryScreen({ api, id }: { api: SocialApi; id: string }) {
  const resource = usePublicResource(
    useCallback(
      (signal) =>
        api.request(
          `/api/social/stories/${socialId(id)}/play`,
          (value) => {
            const story = object(object(value).story);
            return {
              manifest: parseManifest({
                kind: "stream_hls",
                manifestUrl: story.url,
              }),
              caption: text(story.caption),
            };
          },
          { body: {}, idempotencyKey: randomUUID(), signal },
        ),
      [api, id],
    ),
  );
  const [failed, setFailed] = useState(false);
  return (
    <View style={{ gap: 20, padding: 20 }}>
      <SocialStatus
        resource={
          failed
            ? {
                error: new AppError("UNAVAILABLE"),
                retry: () => {
                  setFailed(false);
                  resource.retry();
                },
              }
            : resource
        }
      />
      {resource.data && !failed && (
        <>
          <Player
            manifest={resource.data.manifest}
            portrait
            onPlay={() => {}}
            onEnd={() => {}}
            onFail={() => setFailed(true)}
            onFlip={() => {}}
            flipReady={false}
          />
          {!!resource.data.caption && <Copy>{resource.data.caption}</Copy>}
        </>
      )}
    </View>
  );
}
