import React, {
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { Image, View } from "react-native";
import { Action, EmptyMedia, palette, type Mode } from "./foundations.tsx";
import { usePublicResource } from "./public-resource.ts";
import { temporaryFile, type LocalFile } from "./lesson-files.tsx";
import { matchesPublishedShape } from "./public-content.ts";
import { socialImagePath, type SocialApi, type SocialImage as Picture } from "./social-data.ts";
import { AppError } from "./contracts.ts";
import type { LessonFile } from "./transport.ts";
import { useVideoPlayer } from "expo-video";
import { useEvent } from "expo";
import { useFocusEffect } from "@react-navigation/native";
import { NativeAccess } from "./native-access.ts";
import { StoryWindow, seekPlayer } from "./story-crop.tsx";
import type { StoryEdit } from "../../lib/domain/story-edit.ts";

/** Account-bound images remain private transient files, cleared by blur/logout/background. */
export function SocialImage({
  api,
  image,
  width,
  mode = "dark",
}: {
  api: SocialApi;
  image: Picture;
  width: number;
  mode?: Mode;
}) {
  const path = socialImagePath(image.id, width);
  const resource = usePublicResource(
    useCallback(
      async (signal) => {
        let local: LocalFile | undefined;
        signal.addEventListener("abort", () => local?.dispose(), {
          once: true,
        });
        try {
          const bytes = await api.request(path, (value) => value as LessonFile, {
            signal,
            response: "image",
          });
          if (signal.aborted) throw new AppError("CANCELLED");
          local = temporaryFile(bytes);
          await new Promise<void>((resolve, reject) =>
            Image.getSize(
              local!.uri,
              (w, h) =>
                matchesPublishedShape(w, h, 4 / 5)
                  ? resolve()
                  : reject(new AppError("INVALID_RESPONSE")),
              () => reject(new AppError("INVALID_RESPONSE")),
            ),
          );
          if (signal.aborted) throw new AppError("CANCELLED");
          return local;
        } catch (error) {
          local?.dispose();
          throw error;
        }
      },
      [api, path],
    ),
  );
  const [failed, setFailed] = useState<string>();
  return resource.data && failed !== resource.data.uri ? (
    <Image
      source={{ uri: resource.data.uri }}
      accessibilityLabel={image.alt}
      resizeMode="contain"
      onError={() => setFailed(resource.data?.uri)}
      style={{ width, height: (width * 5) / 4, borderRadius: 12 }}
    />
  ) : mode === "light" ? (
    <View
      accessible
      accessibilityLabel="Media unavailable"
      style={{ width, aspectRatio: 4 / 5, borderRadius: 12, backgroundColor: palette.light.border }}
    />
  ) : (
    <EmptyMedia width={width} ratio={4 / 5} />
  );
}

/** Story playback uses the existing crop window, with explicit lifecycle-bound
 * controls and progress from native media time rather than a wall-clock timer. */
export function SocialStoryPlayer(props: {
  manifest: string;
  edit: StoryEdit | null;
  onTime: (seconds: number) => void;
  onEnd: () => void;
  onFail: () => void;
}) {
  const allowed = useContext(NativeAccess);
  return allowed ? <ActiveStoryPlayer key={props.manifest} {...props} /> : null;
}
function ActiveStoryPlayer({
  manifest,
  edit,
  onTime,
  onEnd,
  onFail,
}: React.ComponentProps<typeof SocialStoryPlayer>) {
  const player = useVideoPlayer(manifest, (video) => {
    video.staysActiveInBackground = false;
    video.timeUpdateEventInterval = 0.1;
  });
  const { isPlaying } = useEvent(player, "playingChange", { isPlaying: player.playing });
  const { status } = useEvent(player, "statusChange", { status: player.status });
  const { availableSubtitleTracks } = useEvent(player, "availableSubtitleTracksChange", {
    availableSubtitleTracks: player.availableSubtitleTracks,
  });
  const { subtitleTrack } = useEvent(player, "subtitleTrackChange", {
    subtitleTrack: player.subtitleTrack,
  });
  const active = useRef<typeof player | null>(null),
    ended = useRef(false),
    started = useRef(false);
  const callbacks = useRef({ onTime, onEnd, onFail, edit });
  useLayoutEffect(() => {
    callbacks.current = { onTime, onEnd, onFail, edit };
  }, [onTime, onEnd, onFail, edit]);
  useLayoutEffect(() => {
    active.current = player;
    return () => {
      active.current = null;
    };
  }, [player]);
  useFocusEffect(
    useCallback(
      () => () => {
        if (active.current === player) player.pause();
      },
      [player],
    ),
  );
  useEffect(() => {
    const finish = () => {
      if (active.current !== player || ended.current) return;
      ended.current = true;
      player.pause();
      callbacks.current.onEnd();
    };
    const end = player.addListener("playToEnd", finish);
    const tick = player.addListener("timeUpdate", ({ currentTime }) => {
      if (active.current !== player) return;
      const range = callbacks.current.edit;
      callbacks.current.onTime(Math.max(0, currentTime - (range?.start ?? 0)));
      if (range && currentTime >= range.end) finish();
    });
    return () => {
      end.remove();
      tick.remove();
    };
  }, [player]);
  useEffect(() => {
    if (active.current !== player) return;
    if (status === "error") callbacks.current.onFail();
    if (status === "readyToPlay" && !started.current) {
      started.current = true;
      seekPlayer(player, callbacks.current.edit?.start ?? 0);
      player.play();
    }
  }, [player, status]);
  return (
    <View style={{ gap: 12 }}>
      <StoryWindow player={player} edit={edit} label="Story player" />
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12 }}>
        <Action
          mode="dark"
          label={isPlaying ? "Pause Story" : "Play Story"}
          onPress={() => {
            if (active.current !== player) return;
            if (isPlaying) player.pause();
            else {
              if (ended.current) {
                ended.current = false;
                seekPlayer(player, edit?.start ?? 0);
              }
              player.play();
            }
          }}
        />
        <Action
          mode="dark"
          label={subtitleTrack ? "Hide captions" : "Show captions"}
          secondary
          disabled={!availableSubtitleTracks.length}
          onPress={() => {
            if (active.current && active.current === player)
              active.current.subtitleTrack = subtitleTrack
                ? null
                : (active.current.availableSubtitleTracks[0] ?? null);
          }}
        />
      </View>
    </View>
  );
}
