import React, {
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { View } from "react-native";
import { useVideoPlayer } from "expo-video";
import * as ImagePicker from "expo-image-picker";
import { File } from "expo-file-system";
import { randomUUID } from "expo-crypto";
import { sanitiseStoryMp4 } from "../../lib/domain/social-mp4.ts";
import { Action, Copy, SlotMedia } from "./foundations.tsx";
import { SocialInput, SocialStatus, SocialTab, useSocialMutation } from "./social-screens.tsx";
import { NativeAccess } from "./native-access.ts";
import { usePublicResource } from "./public-resource.ts";
import { parseStoryUpload, storyEditRevision } from "./story-data.ts";
import { type SocialApi } from "./social-data.ts";
import { AppError, errorMessage } from "./contracts.ts";
import {
  storyWindow,
  STORY_MAX_SECONDS,
  STORY_MAX_ZOOM,
  STORY_MIN_SECONDS,
} from "../../lib/domain/story-edit.ts";
import { StoryRange, StoryWindow, mmss, seekPlayer } from "./story-crop.tsx";
import { colors } from "./theme.ts";

type Selected = {
  uri: string;
  bytes: Uint8Array;
  key: string;
  width: number;
  height: number;
  duration: number;
};
export function NativeStoryComposer({
  api,
  width,
  cancel,
  done,
}: {
  api: SocialApi;
  width: number;
  cancel: () => void;
  done: (id: string) => void;
}) {
  const access = useContext(NativeAccess),
    mutation = useSocialMutation();
  const [selected, setSelected] = useState<Selected>(),
    [story, setStory] = useState<ReturnType<typeof parseStoryUpload>>();
  const [caption, setCaption] = useState(""),
    [visibility, setVisibility] = useState<"public" | "followers">("public");
  const [picking, setPicking] = useState(false),
    [preview, setPreview] = useState(false),
    [localError, setLocalError] = useState("");
  const [panel, setPanel] = useState<"crop" | "trim">("crop"),
    [crop, setCrop] = useState({ x: 0.5, y: 0.5, zoom: 1 }),
    [range, setRange] = useState({ start: 0, end: STORY_MAX_SECONDS });
  const player = useVideoPlayer(selected?.uri ?? null, (item) => {
    item.loop = false;
    item.muted = true;
    item.timeUpdateEventInterval = 0.1;
  });
  const clip = useRef(range);
  useLayoutEffect(() => {
    clip.current = range;
  }, [range]);
  useEffect(() => {
    // Preview plays only the chosen part.
    const tick = player.addListener("timeUpdate", ({ currentTime }) => {
      if (currentTime >= clip.current.end || currentTime < clip.current.start - 0.2)
        seekPlayer(player, clip.current.start);
    });
    const end = player.addListener("playToEnd", () => {
      seekPlayer(player, clip.current.start);
      player.play();
    });
    return () => {
      tick.remove();
      end.remove();
    };
  }, [player]);
  useEffect(() => {
    if (selected) seekPlayer(player, range.start);
  }, [player, selected, range.start]);
  useEffect(() => {
    if (preview) player.play();
    else player.pause();
  }, [player, preview]);
  const window = selected ? storyWindow(selected.width, selected.height, crop) : null;
  const edit = selected && window ? { ...window, start: range.start, end: range.end } : null;
  const mounted = useRef(false),
    busy = useRef(false),
    selectionSeq = useRef(0),
    completedId = useRef<string | null>(null);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const status = usePublicResource(
    useCallback(
      async (signal) => {
        if (!story) return null;
        const seq = selectionSeq.current;
        const result = await api.request(
          "/api/social/stories/" + story.id + "/status",
          parseStoryUpload,
          { body: {}, idempotencyKey: randomUUID(), signal },
        );
        if (seq !== selectionSeq.current) return null;
        return result;
      },
      [api, story],
    ),
  );
  const current = status.data ?? story;
  const locked = !!story && current?.status !== "error";
  useEffect(() => {
    if (current?.status === "published" && completedId.current !== current.id) {
      completedId.current = current.id;
      done(current.id);
    }
  }, [current, done]);
  const disabled = !access || picking || mutation.blocked;
  const pick = async (camera = false) => {
    if (disabled || busy.current) return;
    busy.current = true;
    setPicking(true);
    setLocalError("");
    try {
      if (camera && !(await ImagePicker.requestCameraPermissionsAsync()).granted)
        throw new AppError("FORBIDDEN");
      const options: ImagePicker.ImagePickerOptions = {
        mediaTypes: ["videos"],
        allowsEditing: false,
        videoMaxDuration: 60,
        videoQuality: ImagePicker.UIImagePickerControllerQualityType.High,
        videoExportPreset: ImagePicker.VideoExportPreset.Passthrough,
        exif: false,
      };
      const result = camera
        ? await ImagePicker.launchCameraAsync(options)
        : await ImagePicker.launchImageLibraryAsync(options);
      if (result.canceled || !mounted.current) return;
      const asset = result.assets[0],
        file = new File(asset.uri);
      if ((asset.fileSize ?? file.size) > 20 * 1024 * 1024) throw new AppError("INVALID_RESPONSE");
      const clean = sanitiseStoryMp4(await file.bytes());
      if (!mounted.current) return;
      selectionSeq.current += 1;
      completedId.current = null;
      setSelected({
        uri: asset.uri,
        bytes: clean.bytes,
        key: randomUUID(),
        width: clean.width,
        height: clean.height,
        duration: clean.duration,
      });
      setStory(undefined);
      setPreview(false);
      mutation.reset();
      setCrop({ x: 0.5, y: 0.5, zoom: 1 });
      setRange({ start: 0, end: Math.min(STORY_MAX_SECONDS, clean.duration) });
    } catch (error) {
      if (mounted.current)
        setLocalError(
          error instanceof AppError && error.code === "FORBIDDEN"
            ? errorMessage.FORBIDDEN
            : "Choose a video up to 60 seconds and 20 MB.",
        );
    } finally {
      busy.current = false;
      if (mounted.current) setPicking(false);
    }
  };
  return (
    <View style={{ padding: 20, paddingTop: 24, gap: 32 }}>
      <Copy kind="h2" style={{ color: colors.accent }}>
        Create Story
      </Copy>
      <View style={{ flexDirection: "row", gap: 24 }}>
        <SocialTab label="View" selected={false} onPress={cancel} />
        <SocialTab label="Create" selected onPress={() => {}} />
      </View>
      <View style={{ gap: 24 }}>
        {selected ? (
          <StoryWindow
            player={player}
            edit={edit}
            label="Story crop 9:16. Drag to position."
            onDrag={
              locked
                ? undefined
                : (dx, dy, w, h) =>
                    setCrop((old) => {
                      // Dragging moves the picture: the window moves the opposite way across the spare source.
                      const spareX = window ? ((1 - window.width) * w) / window.width : 0,
                        spareY = window ? ((1 - window.height) * h) / window.height : 0;
                      return {
                        ...old,
                        x: spareX ? Math.max(0, Math.min(1, old.x - dx / spareX)) : old.x,
                        y: spareY ? Math.max(0, Math.min(1, old.y - dy / spareY)) : old.y,
                      };
                    })
            }
          />
        ) : (
          <SlotMedia width={width} kind="story" />
        )}
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          <Action
            label="Crop 9:16"
            small
            raised
            disabled={disabled || !selected}
            onPress={() => setPanel("crop")}
          />
          <Action
            label="Trim"
            small
            raised
            disabled={disabled || !selected}
            onPress={() => setPanel("trim")}
          />
          <Action
            label="Record in app"
            small
            raised
            disabled={disabled || locked}
            onPress={() => void pick(true)}
          />
        </View>
        <Action
          label="Upload"
          small
          raised
          disabled={disabled || locked}
          onPress={() => void pick()}
        />
        <View
          accessibilityRole="progressbar"
          accessibilityLabel="Trimmed length"
          accessibilityValue={{
            min: 0,
            max: 100,
            now: selected ? Math.round(((range.end - range.start) / selected.duration) * 100) : 0,
          }}
          style={{ height: 4, backgroundColor: colors.border, width }}
        >
          {!!selected && (
            <View
              style={{
                position: "absolute",
                height: 4,
                left: `${(range.start / selected.duration) * 100}%`,
                width: `${((range.end - range.start) / selected.duration) * 100}%`,
                backgroundColor: colors.accent,
              }}
            />
          )}
        </View>
        {panel === "trim" ? (
          <View style={{ flexDirection: "row", gap: 16 }}>
            <View style={{ flex: 1 }}>
              <StoryRange
                label="Start · mm:ss"
                text={mmss(range.start)}
                value={range.start}
                min={0}
                max={Math.max(0, (selected?.duration ?? 0) - STORY_MIN_SECONDS)}
                step={0.1}
                disabled={!selected || locked}
                onChange={(start) =>
                  setRange((old) => ({
                    start,
                    end: Math.min(
                      selected?.duration ?? start,
                      Math.max(old.end, start + STORY_MIN_SECONDS),
                      start + STORY_MAX_SECONDS,
                    ),
                  }))
                }
              />
            </View>
            <View style={{ flex: 1 }}>
              <StoryRange
                label="End · mm:ss"
                text={mmss(range.end)}
                value={range.end}
                min={range.start + STORY_MIN_SECONDS}
                max={Math.min(selected?.duration ?? 0, range.start + STORY_MAX_SECONDS)}
                step={0.1}
                disabled={!selected || locked}
                onChange={(end) => setRange((old) => ({ ...old, end }))}
              />
            </View>
          </View>
        ) : (
          <View style={{ gap: 8 }}>
            <Copy kind="small">Crop · 9:16</Copy>
            <View style={{ flexDirection: "row", gap: 16 }}>
              <View style={{ flex: 1 }}>
                <StoryRange
                  label="Position X"
                  text={`${Math.round(crop.x * 100)}%`}
                  value={crop.x}
                  min={0}
                  max={1}
                  step={0.01}
                  disabled={!selected || locked || (window?.width ?? 1) >= 0.9999}
                  onChange={(x) => setCrop((old) => ({ ...old, x }))}
                />
              </View>
              <View style={{ flex: 1 }}>
                <StoryRange
                  label="Position Y"
                  text={`${Math.round(crop.y * 100)}%`}
                  value={crop.y}
                  min={0}
                  max={1}
                  step={0.01}
                  disabled={!selected || locked || (window?.height ?? 1) >= 0.9999}
                  onChange={(y) => setCrop((old) => ({ ...old, y }))}
                />
              </View>
            </View>
            <StoryRange
              label="Zoom"
              text={`${crop.zoom.toFixed(2)}×`}
              value={crop.zoom}
              min={1}
              max={STORY_MAX_ZOOM}
              step={0.01}
              disabled={!selected || locked}
              onChange={(zoom) => setCrop((old) => ({ ...old, zoom }))}
            />
          </View>
        )}
        <SocialInput
          label="Caption"
          value={caption}
          onChange={setCaption}
          maxLength={2200}
          disabled={disabled || current?.status === "published"}
        />
        <View style={{ flexDirection: "row", gap: 24 }}>
          {(["public", "followers"] as const).map((value) => (
            <SocialTab
              key={value}
              label={value === "public" ? "Public" : "Followers"}
              selected={visibility === value}
              onPress={() => {
                if (!disabled && current?.status !== "published") setVisibility(value);
              }}
            />
          ))}
        </View>
        <View style={{ flexDirection: "row", gap: 8 }}>
          <Action label="Cancel" small raised onPress={cancel} />
          <Action
            label={preview ? "Pause" : "Preview"}
            small
            raised
            disabled={!selected}
            onPress={() => setPreview(!preview)}
          />
        </View>
        {!!story && <SocialStatus resource={status} />}
        {current?.status === "processing" && (
          <>
            <Copy kind="small">Processing</Copy>
            <Action label="Refresh" small raised disabled={disabled} onPress={status.retry} />
          </>
        )}
        {current?.status === "error" && <Copy>Story unavailable. Select the video again.</Copy>}
        <Action
          label="Publish Story"
          small
          disabled={
            disabled || !selected || current?.status === "processing" || current?.status === "error"
          }
          onPress={() =>
            void mutation.run(async (signal) => {
              const seq = selectionSeq.current;
              const editPayload = {
                x: crop.x,
                y: crop.y,
                zoom: crop.zoom,
                start: range.start,
                end: range.end,
              };
              const editRevision = storyEditRevision(editPayload);
              let ready = current;
              if (!ready) {
                const uploaded = await api.request("/api/social/stories", parseStoryUpload, {
                  body: selected!.bytes,
                  idempotencyKey: selected!.key,
                  signal,
                });
                if (signal.aborted || seq !== selectionSeq.current) return;
                setStory(uploaded);
                ready = uploaded;
              }
              if (ready.status !== "draft") return;
              const published = await api.request(
                "/api/social/stories/" + ready.id + "/publish",
                (value) => parseStoryUpload(value, { expectedEditRevision: editRevision }),
                {
                  body: {
                    caption,
                    visibility,
                    edit: editPayload,
                    editRevision,
                    requireVerifiedDerivative: true,
                  },
                  idempotencyKey: selected!.key,
                  signal,
                },
              );
              if (
                !signal.aborted &&
                seq === selectionSeq.current &&
                published.status === "published" &&
                completedId.current !== published.id
              ) {
                completedId.current = published.id;
                done(published.id);
              }
            })
          }
        />
        {!!localError && <Copy>{localError}</Copy>}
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
      </View>
    </View>
  );
}
