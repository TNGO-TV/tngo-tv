import React, {
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
} from "react";
import { useFocusEffect } from "@react-navigation/native";
import { Pressable, Text, View } from "react-native";
import { useVideoPlayer, VideoView } from "expo-video";
import { useEvent } from "expo";
import { colors, styles } from "./theme.ts";
import type { FilmAction, FilmActions } from "./film-actions.ts";
import { NativeAccess } from "./native-access.ts";
import { LessonPlaybackAccess } from "./lesson-playback-access.ts";
// Release native video surfaces while lesson access is being revalidated. The
// surrounding editable tools stay mounted so their drafts and request IDs survive.
export function Player(props: Parameters<typeof ActivePlayer>[0]) {
  const nativeAllowed = useContext(NativeAccess);
  const lessonAllowed = useContext(LessonPlaybackAccess);
  return nativeAllowed && lessonAllowed ? (
    <ActivePlayer key={props.manifest} {...props} />
  ) : null;
}
function ActivePlayer({
  manifest,
  portrait,
  onPlay,
  onEnd,
  onFail,
  onFlip,
  flipReady,
  actions,
  actionsDisabled = false,
  onAction,
  lesson = false,
  onTime,
  seekTo,
  pauseRequested = false,
}: {
  manifest: string;
  portrait: boolean;
  onPlay: () => void;
  onEnd: () => void;
  onFail: () => void;
  onFlip: () => void;
  flipReady: boolean;
  actions?: FilmActions;
  actionsDisabled?: boolean;
  onAction?: (value: FilmAction) => void;
  lesson?: boolean;
  onTime?: (seconds: number) => void;
  seekTo?: { seconds: number; revision: number };
  pauseRequested?: boolean;
}) {
  const player = useVideoPlayer(manifest, (item) => {
    item.staysActiveInBackground = false;
    item.timeUpdateEventInterval = 0.5;
  });
  const status = useEvent(player, "statusChange", { status: player.status });
  const playingEvent = useEvent(player, "playingChange", {
    isPlaying: player.playing,
  });
  const started = useRef(false);
  const failed = useRef(false);
  const endRef = useRef(onEnd);
  const failRef = useRef(onFail);
  const playRef = useRef(onPlay);
  const timeRef = useRef(onTime);
  const committedPlayer = useRef<typeof player | null>(null);
  const lastSeek = useRef<number | undefined>(undefined);
  // Native listeners must only observe callbacks from the committed render.
  useLayoutEffect(() => {
    endRef.current = onEnd;
    failRef.current = onFail;
    playRef.current = onPlay;
    timeRef.current = onTime;
  }, [onEnd, onFail, onPlay, onTime]);
  // Expo owns and releases this mutable native handle. Keep imperative seeks
  // bound to its committed lifetime without replacing precise absolute seeking.
  useLayoutEffect(() => {
    committedPlayer.current = player;
    return () => {
      committedPlayer.current = null;
    };
  }, [player]);
  useFocusEffect(
    useCallback(
      () => () => {
        // On unmount Expo may release its handle before this passive cleanup.
        // Layout cleanup already cleared the ref; ordinary blur still pauses it.
        if (committedPlayer.current === player) player.pause();
      },
      [player],
    ),
  );
  useEffect(() => {
    if (playingEvent.isPlaying && !started.current) {
      started.current = true;
      playRef.current();
    }
  }, [playingEvent.isPlaying]);
  useEffect(() => {
    const end = player.addListener("playToEnd", () => endRef.current());
    const tick = player.addListener("timeUpdate", ({ currentTime }) =>
      timeRef.current?.(currentTime),
    );
    return () => {
      end.remove();
      tick.remove();
    };
  }, [player]);
  useEffect(() => {
    if (
      committedPlayer.current &&
      committedPlayer.current === player &&
      seekTo &&
      status.status === "readyToPlay" &&
      lastSeek.current !== seekTo.revision &&
      Number.isFinite(seekTo.seconds)
    ) {
      committedPlayer.current.currentTime = Math.max(
        0,
        Math.min(
          seekTo.seconds,
          committedPlayer.current.duration > 0
            ? committedPlayer.current.duration
            : seekTo.seconds,
        ),
      );
      lastSeek.current = seekTo.revision;
    }
  }, [player, seekTo, status.status]);
  useEffect(() => {
    if (pauseRequested) player.pause();
  }, [player, pauseRequested]);
  useEffect(() => {
    if (status.status === "error" && !failed.current) {
      failed.current = true;
      failRef.current();
    }
  }, [status.status]);
  const playing = playingEvent.isPlaying;
  return (
    <View style={{ gap: 16 }}>
      <VideoView
        style={portrait ? styles.videoStory : styles.videoFilm}
        player={player}
        nativeControls
        contentFit="contain"
        fullscreenOptions={{
          enable: true,
          orientation: portrait ? "portrait" : "landscape",
        }}
        allowsPictureInPicture={false}
        accessibilityLabel={lesson ? "Lesson player" : "Film player"}
      />
      <View style={styles.controls}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={playing ? "Pause" : "Play"}
          style={styles.control}
          onPress={() => {
            if (player.playing) player.pause();
            else {
              player.play();
            }
          }}
        >
          <Text style={styles.icon}>{playing ? "❚❚" : "▶"}</Text>
        </Pressable>
        {!lesson && (
          <>
            <Word
              icon="↗"
              word="Flip"
              pressed={false}
              disabled={!flipReady}
              onPress={onFlip}
            />
            <Word
              icon="+"
              word="Hit"
              disabled={actionsDisabled || !actions}
              pressed={actions?.reaction === "hit"}
              onPress={() => onAction?.("hit")}
            />
            <Word
              icon="–"
              word="Miss"
              disabled={actionsDisabled || !actions}
              pressed={actions?.reaction === "miss"}
              onPress={() => onAction?.("miss")}
            />
            <Word
              icon="■"
              word="Bunker"
              disabled={actionsDisabled || !actions}
              pressed={actions?.bunker === true}
              onPress={() => onAction?.("bunker")}
            />
          </>
        )}
      </View>
    </View>
  );
}

function Word({
  icon,
  word,
  pressed,
  disabled,
  onPress,
}: {
  icon: string;
  word: string;
  pressed: boolean;
  disabled?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={word}
      accessibilityState={{ selected: pressed, disabled }}
      disabled={disabled}
      style={styles.control}
      onPress={onPress}
    >
      <Text style={styles.icon}>{icon}</Text>
      <Text style={[styles.word, pressed ? { color: colors.accent } : null]}>
        {word}
      </Text>
    </Pressable>
  );
}
