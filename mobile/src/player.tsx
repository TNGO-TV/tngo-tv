import React, {
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
} from "react";
import { useFocusEffect } from "@react-navigation/native";
import { Pressable, View } from "react-native";
import { useVideoPlayer, VideoView } from "expo-video";
import { useEvent } from "expo";
import { Action, Copy, FoundationIcon } from "./foundations.tsx";
import { colors, styles } from "./theme.ts";
import type { FilmAction, FilmActions } from "./film-actions.ts";
import { NativeAccess } from "./native-access.ts";
import { LessonPlaybackAccess } from "./lesson-playback-access.ts";
import type { StoryEdit } from "../../lib/domain/story-edit.ts";
import { StoryWindow, seekPlayer } from "./story-crop.tsx";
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
  info,
  edit = null,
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
  info?: React.ReactNode;
  /** A Story's 9:16 window and part to play; the source is shown through it. */
  edit?: StoryEdit | null;
}) {
  const player = useVideoPlayer(manifest, (item) => {
    item.staysActiveInBackground = false;
    item.timeUpdateEventInterval = edit ? 0.1 : 0.5;
  });
  const status = useEvent(player, "statusChange", { status: player.status });
  const playingEvent = useEvent(player, "playingChange", {
    isPlaying: player.playing,
  });
  const videoView = useRef<VideoView>(null);
  const captions = useEvent(player, "availableSubtitleTracksChange", {
    availableSubtitleTracks: player.availableSubtitleTracks,
  });
  const selectedCaption = useEvent(player, "subtitleTrackChange", {
    subtitleTrack: player.subtitleTrack,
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
  const clip = useRef(edit);
  useLayoutEffect(() => {
    clip.current = edit;
  }, [edit]);
  useEffect(() => {
    const end = player.addListener("playToEnd", () => endRef.current());
    const tick = player.addListener("timeUpdate", ({ currentTime }) => {
      const range = clip.current;
      if (range && currentTime >= range.end) {
        player.pause();
        seekPlayer(player, range.start);
        endRef.current();
        return;
      }
      timeRef.current?.(range ? Math.max(0, currentTime - range.start) : currentTime);
    });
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
    if (status.status === "readyToPlay" && clip.current && committedPlayer.current === player && player.currentTime < clip.current.start)
      seekPlayer(player, clip.current.start);
  }, [player, status.status]);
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
      {edit ? <StoryWindow player={player} edit={edit} label="Story player"/> : <VideoView
        ref={videoView}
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
      />}
      {info}
      <View style={{ flexDirection: "row", gap: 24, alignItems: "center" }}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={playing ? "Pause" : "Play"}
          style={{
            minWidth: 44,
            minHeight: 44,
            alignItems: "center",
            justifyContent: "center",
          }}
          onPress={() => {
            if (player.playing) player.pause();
            else {
              // The native player stays at the end, where playing on does nothing.
              if (player.duration > 0 && player.currentTime >= player.duration - 0.5)
                seekPlayer(player, clip.current?.start ?? 0);
              player.play();
            }
          }}
        >
          {playing ? (
            <Copy kind="nav">Pause</Copy>
          ) : (
            <FoundationIcon name="Play" />
          )}
        </Pressable>
        <Action
          label="Captions"
          raised
          disabled={!captions.availableSubtitleTracks?.length}
          onPress={() => {
            if (!committedPlayer.current || committedPlayer.current !== player) return;
            const tracks = committedPlayer.current.availableSubtitleTracks;
            committedPlayer.current.subtitleTrack = selectedCaption.subtitleTrack
              ? null
              : (tracks[0] ?? null);
          }}
        />
        <Action
          label="Full screen"
          raised
          disabled={!!edit}
          onPress={() => {
            if (committedPlayer.current !== player) return;
            const view = videoView.current;
            if (view)
              void view.enterFullscreen().catch(() => {
                if (committedPlayer.current === player) failRef.current();
              });
          }}
        />
      </View>
      {!lesson && (
        <View style={{ gap: 12 }}>
          <Word
            word="Flip"
            primary
            pressed={actions?.flipped === true}
            disabled={!flipReady}
            onPress={onFlip}
          />
          <Word
            word="Hit"
            disabled={actionsDisabled || !actions}
            pressed={actions?.reaction === "hit"}
            onPress={() => onAction?.("hit")}
          />
          <Word
            word="Miss"
            disabled={actionsDisabled || !actions}
            pressed={actions?.reaction === "miss"}
            onPress={() => onAction?.("miss")}
          />
          <Word
            word="Bunker"
            disabled={actionsDisabled || !actions}
            pressed={actions?.bunker === true}
            onPress={() => onAction?.("bunker")}
          />
        </View>
      )}
    </View>
  );
}

function Word({
  word,
  primary = false,
  pressed,
  disabled,
  onPress,
}: {
  word: string;
  primary?: boolean;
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
      onPress={onPress}
      style={{
        width: "100%",
        paddingHorizontal: 24,
        paddingVertical: 14,
        borderRadius: 999,
        alignItems: "center",
        backgroundColor: primary || pressed ? colors.accent : colors.raised,
        opacity: disabled ? 0.5 : 1,
      }}
    >
      <Copy
        kind="nav"
        style={{
          fontFamily: "BarlowBold",
          color: primary || pressed ? colors.page : colors.text,
        }}
      >
        {word}
      </Copy>
    </Pressable>
  );
}
