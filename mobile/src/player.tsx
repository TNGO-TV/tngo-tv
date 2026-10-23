import React, { useCallback, useEffect, useRef } from "react";
import { useFocusEffect } from "@react-navigation/native";
import { Pressable, Text, View } from "react-native";
import { useVideoPlayer, VideoView } from "expo-video";
import { useEvent } from "expo";
import { colors, styles } from "./theme.ts";
export function Player({
  manifest,
  portrait,
  onPlay,
  onEnd,
  onFail,
  onFlip,
  flipReady,
  reaction,
  onReaction,
}: {
  manifest: string;
  portrait: boolean;
  onPlay: () => void;
  onEnd: () => void;
  onFail: () => void;
  onFlip: () => void;
  flipReady: boolean;
  reaction: "hit" | "miss" | "bunker" | null;
  onReaction: (value: "hit" | "miss" | "bunker" | null) => void;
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
  endRef.current = onEnd;
  failRef.current = onFail;
  playRef.current = onPlay;
  useFocusEffect(useCallback(() => () => player.pause(), [player]));
  useEffect(() => {
    if (playingEvent.isPlaying && !started.current) {
      started.current = true;
      playRef.current();
    }
  }, [playingEvent.isPlaying]);
  useEffect(() => {
    const end = player.addListener("playToEnd", () => endRef.current());
    return () => end.remove();
  }, [player]);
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
        accessibilityLabel="Film player"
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
          disabled
          pressed={reaction === "hit"}
          onPress={() => onReaction(reaction === "hit" ? null : "hit")}
        />
        <Word
          icon="–"
          word="Miss"
          disabled
          pressed={reaction === "miss"}
          onPress={() => onReaction(reaction === "miss" ? null : "miss")}
        />
        <Word
          icon="■"
          word="Bunker"
          disabled
          pressed={reaction === "bunker"}
          onPress={() => onReaction(reaction === "bunker" ? null : "bunker")}
        />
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
