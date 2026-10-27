import { reconcileFlareSave, type FlareSave } from "./flare-save.ts";
import { temporaryFile } from "./lesson-files.tsx";
import { socialId, socialImagePath } from "./social-data.ts";
import type { LessonFile } from "./transport.ts";
import React, {
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import {
  Image,
  PanResponder,
  Platform,
  Pressable,
  ScrollView,
  View,
} from "react-native";
import * as ImagePicker from "expo-image-picker";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import { File } from "expo-file-system";
import { randomUUID } from "expo-crypto";
import { sanitiseFlareWebp } from "../../lib/domain/social.ts";
import { Action, Copy, EmptyMedia, FoundationIcon } from "./foundations.tsx";
import { colors } from "./theme.ts";
import { AppError } from "./contracts.ts";
import { NativeAccess } from "./native-access.ts";
import { cropGeometry, createCropGesture, type Crop } from "./flare-crop.ts";
import {
  SocialInput,
  SocialStatus,
  SocialTab,
  AddIcon,
  useSocialMutation,
} from "./social-screens.tsx";
import {
  parseSocialDetail,
  parseSocialImage,
  type SocialApi,
  type SocialFlare,
} from "./social-data.ts";
import { object } from "./site-data.ts";

type Photo = {
  key: string;
  uri: string;
  width: number;
  height: number;
  crop: Crop;
  rendered?: string;
  id?: string;
  alt: string;
};
type Payload = FlareSave;
function deleteGenerated(uri: string) {
  if (Platform.OS === "web") {
    if (uri.startsWith("blob:")) URL.revokeObjectURL(uri);
  } else {
    const file = new File(uri);
    if (file.exists) file.delete();
  }
}
function CropEditor({
  photo,
  width,
  update,
}: {
  photo: Photo;
  width: number;
  update: (key: string, crop: Crop) => void;
}) {
  const gesture = useMemo(
    () => createCropGesture(photo.width, photo.height, width),
    [photo.width, photo.height, width],
  );
  useLayoutEffect(() => {
    gesture.sync(photo.crop);
  }, [gesture, photo.crop]);
  const responder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderGrant: (event, state) =>
          gesture.begin(event.nativeEvent.touches, state.dx, state.dy),
        onPanResponderMove: (event, state) =>
          update(
            photo.key,
            gesture.move(event.nativeEvent.touches, state.dx, state.dy),
          ),
        onPanResponderRelease: () => gesture.end(),
        onPanResponderTerminate: () => gesture.end(),
      }),
    [gesture, photo.key, update],
  );
  const geometry = cropGeometry(photo.width, photo.height, width, photo.crop);
  return (
    <View
      {...responder.panHandlers}
      testID="flare-crop-4-5"
      accessibilityLabel="Drag and pinch to crop"
      style={{
        width,
        height: (width * 5) / 4,
        borderRadius: 12,
        overflow: "hidden",
        backgroundColor: colors.panel,
      }}
    >
      <Image
        source={{ uri: photo.uri }}
        accessibilityLabel={photo.alt}
        resizeMode="stretch"
        style={{ position: "absolute", ...geometry.display }}
      />
      <View
        pointerEvents="none"
        style={{
          position: "absolute",
          left: 12,
          right: 12,
          bottom: 12,
          alignItems: "center",
        }}
      >
        <View
          style={{
            paddingHorizontal: 16,
            paddingVertical: 9,
            borderRadius: 999,
            backgroundColor: colors.raised,
          }}
        >
          <Copy kind="nav">Drag · Pinch</Copy>
        </View>
      </View>
    </View>
  );
}
export function NativeFlareComposer({
  api,
  width,
  height,
  draftId,
  cancel,
  done,
}: {
  api: SocialApi;
  width: number;
  height: number;
  draftId?: string;
  cancel: () => void;
  done: (id: string) => void;
}) {
  const access = useContext(NativeAccess),
    mutation = useSocialMutation();
  const [photos, setPhotos] = useState<Photo[]>([]),
    [selected, setSelected] = useState(0),
    [caption, setCaption] = useState(""),
    [visibility, setVisibility] = useState<"public" | "followers">("public");
  const [tags, setTags] = useState({ brand: "", product: "", people: "" }),
    [notice, setNotice] = useState(""),
    [picking, setPicking] = useState(false),
    [processing, setProcessing] = useState(false),
    [localError, setLocalError] = useState<unknown>();
  const [identity, setIdentity] = useState(() => ({
    id: randomUUID(),
    version: 0,
  }));
  const version = useRef(0),
    pending = useRef<Payload | undefined>(undefined),
    mounted = useRef(false),
    generated = useRef(new Set<string>()),
    busy = useRef(false);
  useEffect(() => {
    mounted.current = true;
    const files = generated.current;
    return () => {
      mounted.current = false;
      for (const uri of files) deleteGenerated(uri);
    };
  }, []);
  const [loading, setLoading] = useState(!!draftId),
    [draftLoaded, setDraftLoaded] = useState(!draftId),
    [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!draftId) return;
    const controller = new AbortController();
    void (async () => {
      const flare = await api.request(
        `/api/social/flares/${socialId(draftId)}`,
        parseSocialDetail,
        { signal: controller.signal },
      );
      if (flare.status !== "draft") throw new AppError("FORBIDDEN");
      const items: Photo[] = [];
      for (const image of flare.images) {
        const data = await api.request(
          socialImagePath(image.id, 1080),
          (value) => value as LessonFile,
          { signal: controller.signal, response: "image" },
        );
        if (controller.signal.aborted || !mounted.current) return;
        const local = temporaryFile(data);
        generated.current.add(local.uri);
        const dimensions = await new Promise<{ width: number; height: number }>(
          (resolve, reject) =>
            Image.getSize(
              local.uri,
              (width, height) => resolve({ width, height }),
              () => reject(new AppError("INVALID_RESPONSE")),
            ),
        );
        if (dimensions.width * 5 !== dimensions.height * 4)
          throw new AppError("INVALID_RESPONSE");
        items.push({
          key: image.id,
          uri: local.uri,
          width: dimensions.width,
          height: dimensions.height,
          crop: { zoom: 1, x: 0, y: 0 },
          rendered: local.uri,
          id: image.id,
          alt: image.alt,
        });
      }
      if (controller.signal.aborted || !mounted.current) return;
      setIdentity({ id: flare.id, version: flare.version });
      version.current = flare.version;
      setPhotos(items);
      setCaption(flare.caption);
      setVisibility(flare.visibility);
      setTags({
        brand: flare.tags
          .filter((t) => t.type === "brand")
          .map((t) => t.value)
          .join(", "),
        product: flare.tags
          .filter((t) => t.type === "product")
          .map((t) => t.value)
          .join(", "),
        people: flare.tags
          .filter((t) => t.type === "people")
          .map((t) => t.value)
          .join(", "),
      });
      setDraftLoaded(true);
    })()
      .catch((error) => {
        if (!controller.signal.aborted && mounted.current) setLocalError(error);
      })
      .finally(() => {
        if (!controller.signal.aborted && mounted.current) setLoading(false);
      });
    return () => controller.abort();
  }, [api, draftId, attempt]);
  const disabled =
    mutation.blocked ||
    picking ||
    processing ||
    !access ||
    loading ||
    !draftLoaded;
  const photo = photos[selected];
  const updateCrop = useCallback(
    (key: string, crop: Crop) =>
      setPhotos((previous) =>
        previous.map((p) =>
          p.key === key
            ? { ...p, crop, rendered: undefined, id: undefined }
            : p,
        ),
      ),
    [],
  );
  const pick = async () => {
    if (disabled || photos.length >= 10 || busy.current) return;
    busy.current = true;
    setPicking(true);
    setLocalError(undefined);
    setNotice("");
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images"],
        allowsEditing: false,
        allowsMultipleSelection: false,
        exif: false,
        quality: 1,
      });
      if (result.canceled || !mounted.current) return;
      const asset = result.assets[0];
      if (
        (asset.fileSize ?? 0) > 20 * 1024 * 1024 ||
        asset.width * asset.height > 40_000_000
      )
        throw new AppError("INVALID_RESPONSE");
      cropGeometry(asset.width, asset.height, width, { zoom: 1, x: 0, y: 0 });
      const item: Photo = {
        key: randomUUID(),
        uri: asset.uri,
        width: asset.width,
        height: asset.height,
        crop: { zoom: 1, x: 0, y: 0 },
        alt: "",
      };
      setPhotos((previous) =>
        previous.length < 10 ? [...previous, item] : previous,
      );
      setSelected(photos.length);
    } catch (error) {
      if (mounted.current)
        setLocalError(
          error instanceof AppError ? error : new AppError("UNAVAILABLE"),
        );
    } finally {
      busy.current = false;
      if (mounted.current) {
        setPicking(false);
      }
    }
  };
  const confirm = async () => {
    if (!photo || disabled || busy.current) return;
    busy.current = true;
    setProcessing(true);
    setLocalError(undefined);
    const context = ImageManipulator.manipulate(photo.uri);
    let rendered: Awaited<ReturnType<typeof context.renderAsync>> | undefined;
    try {
      const area = cropGeometry(
        photo.width,
        photo.height,
        width,
        photo.crop,
      ).source;
      rendered = await context
        .crop(area)
        .resize({ width: 1080, height: 1350 })
        .renderAsync();
      const result = await rendered.saveAsync({
        format: SaveFormat.WEBP,
        compress: 0.9,
      });
      if (!mounted.current) {
        deleteGenerated(result.uri);
        return;
      }
      generated.current.add(result.uri);
      if (result.width !== 1080 || result.height !== 1350)
        throw new AppError("INVALID_RESPONSE");
      setPhotos((previous) =>
        previous.map((p) =>
          p.key === photo.key
            ? { ...p, rendered: result.uri, id: undefined }
            : p,
        ),
      );
    } catch (error) {
      if (mounted.current)
        setLocalError(
          error instanceof AppError ? error : new AppError("UNAVAILABLE"),
        );
    } finally {
      rendered?.release();
      context.release();
      busy.current = false;
      if (mounted.current) setProcessing(false);
    }
  };
  const bytes = async (uri: string) => {
    if (Platform.OS === "web") {
      if (!uri.startsWith("blob:") && !uri.startsWith("data:image/webp"))
        throw new AppError("FORBIDDEN");
      const response = await fetch(uri);
      return new Uint8Array(await response.arrayBuffer());
    }
    const file = new File(uri);
    if (!file.exists || file.size > 12 * 1024 * 1024)
      throw new AppError("INVALID_RESPONSE");
    return file.bytes();
  };
  const accept = (flare: SocialFlare, signal: AbortSignal) => {
    if (signal.aborted || !mounted.current) return;
    version.current = flare.version;
    pending.current = undefined;
    if (flare.status === "published") done(flare.id);
    else setNotice("Draft saved");
  };
  const save = (status: "draft" | "published") => {
    if (
      disabled ||
      busy.current ||
      photos.some((p) => !p.rendered) ||
      (status === "published" && !photos.length)
    )
      return;
    if (pending.current) {
      void recover();
      return;
    }
    setNotice("");
    setLocalError(undefined);
    void mutation.run(async (signal) => {
      const images = [];
      for (const p of photos) {
        if (signal.aborted) throw new AppError("CANCELLED");
        let id = p.id;
        if (!id) {
          const clean = sanitiseFlareWebp(await bytes(p.rendered!));
          const image = await api.request(
            "/api/social/images",
            (value) => parseSocialImage(object(value).image),
            { body: clean.bytes, idempotencyKey: p.key, signal },
          );
          id = image.id;
          if (!signal.aborted)
            setPhotos((previous) =>
              previous.map((item) =>
                item.key === p.key ? { ...item, id } : item,
              ),
            );
        }
        images.push({ id, alt: p.alt.trim() });
      }
      const payload: Payload = {
        id: identity.id,
        version: version.current,
        caption: caption.trim(),
        visibility,
        status,
        images,
        tags: Object.entries(tags).flatMap(([type, value]) =>
          value
            .split(",")
            .map((v) => v.trim())
            .filter(Boolean)
            .map((value) => ({ type, value })),
        ),
      };
      if (
        payload.tags.length > 30 ||
        payload.tags.some((t) => t.value.length > 100)
      )
        throw new AppError("INVALID_RESPONSE");
      pending.current = payload;
      const flare = await api.request("/api/social/flares", parseSocialDetail, {
        body: payload,
        idempotencyKey: identity.id,
        signal,
      });
      if (reconcileFlareSave(payload, flare) !== "saved")
        throw new AppError("INVALID_RESPONSE");
      accept(flare, signal);
    });
  };
  const recover = async () => {
    if (!access || busy.current) return;
    if (draftId && !draftLoaded) {
      setLocalError(undefined);
      setLoading(true);
      setAttempt((value) => value + 1);
      return;
    }
    const snapshot = pending.current;
    if (!snapshot) {
      mutation.reset();
      setLocalError(undefined);
      return;
    }
    busy.current = true;
    setProcessing(true);
    const controller = new AbortController();
    try {
      const flare = await api.request(
        `/api/social/flares/${snapshot.id}`,
        parseSocialDetail,
        { signal: controller.signal },
      );
      if (!mounted.current) return;
      const outcome = reconcileFlareSave(snapshot, flare);
      if (outcome === "conflict") throw new AppError("CONFLICT");
      if (outcome === "retry") {
        pending.current = undefined;
        mutation.reset();
        setLocalError(undefined);
        return;
      }
      mutation.reset();
      setLocalError(undefined);
      accept(flare, controller.signal);
    } catch (error) {
      if (mounted.current) {
        if (error instanceof AppError && error.code === "NOT_FOUND") {
          pending.current = undefined;
          mutation.reset();
          setLocalError(undefined);
        } else setLocalError(error);
      }
    } finally {
      busy.current = false;
      if (mounted.current) setProcessing(false);
    }
  };
  const reorder = (direction: number) => {
    if (disabled) return;
    const next = selected + direction;
    if (next < 0 || next >= photos.length) return;
    setPhotos((previous) => {
      const copy = [...previous];
      [copy[selected], copy[next]] = [copy[next], copy[selected]];
      return copy;
    });
    setSelected(next);
    setNotice("");
  };
  return (
    <View
      style={{ height, width: width + 40, backgroundColor: colors.page }}
      testID="create-flare"
    >
      <ScrollView
        automaticallyAdjustKeyboardInsets
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{
          padding: 20,
          paddingTop: 24,
          gap: 24,
          paddingBottom: 32,
        }}
      >
        <View style={{ flexDirection: "row", gap: 16, alignItems: "center" }}>
          <Action label="Cancel" raised small onPress={cancel} />
          <Copy kind="h2" style={{ color: colors.accent }}>
            Create Flare
          </Copy>
        </View>
        <View style={{ flexDirection: "row", gap: 24 }}>
          <SocialTab label="View" selected={false} onPress={cancel} />
          <SocialTab label="Create" selected onPress={() => {}} />
        </View>
        {photo ? (
          photo.rendered ? (
            <View style={{ gap: 12 }}>
              <Image
                source={{ uri: photo.rendered }}
                accessibilityLabel={photo.alt}
                resizeMode="contain"
                style={{ width, height: (width * 5) / 4, borderRadius: 12 }}
              />
              <Action
                label="Edit crop"
                secondary
                small
                disabled={disabled}
                onPress={() =>
                  setPhotos((previous) =>
                    previous.map((p) =>
                      p.key === photo.key
                        ? { ...p, rendered: undefined, id: undefined }
                        : p,
                    ),
                  )
                }
              />
            </View>
          ) : (
            <View style={{ gap: 12 }}>
              <CropEditor
                key={photo.key}
                photo={photo}
                width={width}
                update={updateCrop}
              />
              <Action
                label="Confirm crop"
                testID="flare-crop-confirm"
                disabled={disabled}
                onPress={() => void confirm()}
              />
            </View>
          )
        ) : (
          <EmptyMedia width={width} ratio={4 / 5} />
        )}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: 16 }}
        >
          <Pressable
            testID="flare-media-picker"
            accessibilityRole="button"
            accessibilityLabel="Add image"
            disabled={disabled || photos.length >= 10}
            onPress={() => void pick()}
            style={{ width: 128, gap: 8 }}
          >
            <View
              style={{
                width: 128,
                height: 160,
                backgroundColor: colors.panel,
                borderRadius: 10,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <AddIcon />
            </View>
            <Copy kind="label">Add image</Copy>
          </Pressable>
          {photos.map((p, index) => (
            <Pressable
              key={p.key}
              accessibilityRole="button"
              accessibilityLabel={`Image ${index + 1}`}
              onPress={() => setSelected(index)}
              style={{ width: 128, gap: 8 }}
            >
              {p.rendered ? (
                <Image
                  source={{ uri: p.rendered }}
                  accessibilityLabel={p.alt}
                  resizeMode="contain"
                  style={{ width: 128, height: 160, borderRadius: 10 }}
                />
              ) : (
                <EmptyMedia width={128} ratio={4 / 5} />
              )}
              <Copy kind="label">Image {index + 1}</Copy>
            </Pressable>
          ))}
        </ScrollView>
        <View style={{ flexDirection: "row", gap: 16, alignItems: "center" }}>
          <Copy kind="label" muted>
            Images · {photos.length} / 10
          </Copy>
          {photo && (
            <>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Move image left"
                disabled={disabled || selected === 0}
                onPress={() => reorder(-1)}
              >
                <FoundationIcon name="ChevronLeft" />
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Move image right"
                disabled={disabled || selected === photos.length - 1}
                onPress={() => reorder(1)}
              >
                <FoundationIcon name="ChevronRight" />
              </Pressable>
              <Action
                label="Remove image"
                secondary
                small
                disabled={disabled}
                onPress={() => {
                  setPhotos((previous) =>
                    previous.filter((p) => p.key !== photo.key),
                  );
                  setSelected(Math.max(0, selected - 1));
                }}
              />
            </>
          )}
        </View>
        <SocialInput
          testID="flare-caption"
          label="Caption"
          value={caption}
          onChange={setCaption}
          maxLength={2200}
          multiline
          disabled={disabled}
        />
        {(["brand", "product", "people"] as const).map((key) => (
          <SocialInput
            key={key}
            label={`Tag ${key}`}
            value={tags[key]}
            onChange={(value) =>
              setTags((previous) => ({ ...previous, [key]: value }))
            }
            maxLength={1000}
            disabled={disabled}
          />
        ))}
        <SocialInput
          label="Alt text"
          value={photo?.alt ?? ""}
          onChange={(value) =>
            photo &&
            setPhotos((previous) =>
              previous.map((p) =>
                p.key === photo.key ? { ...p, alt: value } : p,
              ),
            )
          }
          multiline
          maxLength={500}
          disabled={disabled || !photo}
        />
        <View style={{ flexDirection: "row", gap: 24 }}>
          {(["public", "followers"] as const).map((value) => (
            <SocialTab
              key={value}
              label={value === "public" ? "Public" : "Followers"}
              selected={visibility === value}
              onPress={() => !disabled && setVisibility(value)}
            />
          ))}
        </View>
        {!!notice && (
          <View accessibilityLiveRegion="polite">
            <Copy>{notice}</Copy>
          </View>
        )}
        {!!(localError || mutation.error) && (
          <SocialStatus
            resource={{
              error: localError ?? mutation.error,
              retry: () => void recover(),
            }}
          />
        )}
      </ScrollView>
      <View
        style={{
          paddingHorizontal: 20,
          paddingVertical: 16,
          backgroundColor: colors.panel,
          flexDirection: "row",
          justifyContent: "space-between",
          gap: 12,
        }}
      >
        <Action
          label="Save draft"
          secondary
          small
          disabled={disabled || photos.some((p) => !p.rendered)}
          onPress={() => save("draft")}
        />
        <Action
          label="Publish Flare"
          testID="flare-publish"
          small
          disabled={
            disabled || !photos.length || photos.some((p) => !p.rendered)
          }
          onPress={() => save("published")}
        />
      </View>
    </View>
  );
}
