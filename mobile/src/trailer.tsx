import React, { useCallback, useState } from "react";
import { Pressable, View } from "react-native";
import { useFocusEffect } from "@react-navigation/native";
import { useVideoPlayer, VideoView } from "expo-video";
import { FoundationIcon, Picture } from "./foundations.tsx";
import { colors } from "./theme.ts";

/** A public film file from the site. The poster shows first; nothing downloads until it is played. */
export function Trailer({
  video,
  poster,
  title,
  width,
}: {
  video: string | null;
  poster: string | null;
  title: string;
  width: number;
}) {
  const [playing, setPlaying] = useState(false);
  useFocusEffect(useCallback(() => () => setPlaying(false), []));
  const still = <Picture uri={poster} alt={title} ratio={16 / 9} width={width} />;
  if (!video) return still;
  if (playing) return <TrailerVideo video={video} title={title} width={width} />;
  return (
    <Pressable
      testID="trailer-play"
      accessibilityRole="button"
      accessibilityLabel={`Play ${title}`}
      onPress={() => setPlaying(true)}
    >
      {still}
      <View
        style={{
          position: "absolute",
          left: 16,
          bottom: 16,
          width: 56,
          height: 56,
          borderRadius: 28,
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: colors.cinema,
        }}
      >
        <FoundationIcon name="Play" />
      </View>
    </Pressable>
  );
}
function TrailerVideo({ video, title, width }: { video: string; title: string; width: number }) {
  const player = useVideoPlayer(video, (item) => {
    item.staysActiveInBackground = false;
    item.play();
  });
  return (
    <VideoView
      testID="trailer-video"
      accessibilityLabel={title}
      player={player}
      nativeControls
      contentFit="contain"
      style={{ width, height: (width * 9) / 16, backgroundColor: colors.cinema }}
    />
  );
}
