import React, { useEffect, useState } from "react";
import {
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type ImageSourcePropType,
  type TextStyle,
} from "react-native";
import { colors } from "./theme.ts";
import { matchesPublishedShape } from "./public-content.ts";
import { mediaPlaceholder, type MediaPlaceholderKind } from '../../lib/domain/media-placeholders.ts';

// 00 Foundations 60:2; dark values mirror app/globals.css, light values are its Figma mode.
export const palette = {
  dark: {
    page: colors.page,
    text: colors.text,
    muted: colors.muted,
    panel: colors.panel,
    border: colors.border,
  },
  light: {
    page: "#F5F6F1",
    text: colors.page,
    muted: "#4B534C",
    panel: "#FFFFFF",
    border: "#D8DCD2",
  },
};
export type Mode = keyof typeof palette;
export const type = StyleSheet.create({
  h1: {
    fontFamily: "PlusJakartaBold",
    fontSize: 48,
    lineHeight: 50.4,
    letterSpacing: -1.5,
  },
  h2: {
    fontFamily: "PlusJakartaBold",
    fontSize: 32,
    lineHeight: 36.8,
    letterSpacing: -0.5,
  },
  h3: { fontFamily: "PlusJakartaBold", fontSize: 24, lineHeight: 28.8 },
  title: { fontFamily: "PlusJakartaBold", fontSize: 18, lineHeight: 22.5 },
  body: { fontFamily: "PlusJakarta", fontSize: 16, lineHeight: 24 },
  small: { fontFamily: "PlusJakartaMedium", fontSize: 14, lineHeight: 19.6 },
  nav: { fontFamily: "PlusJakartaSemi", fontSize: 15, lineHeight: 18 },
  label: {
    fontFamily: "PlusJakartaBold",
    fontSize: 12,
    lineHeight: 15.6,
    letterSpacing: 1.2,
  },
});
export function Copy({
  children,
  kind = "body",
  mode = "dark",
  muted = false,
  lines,
  style,
}: {
  children: React.ReactNode;
  kind?: keyof typeof type;
  mode?: Mode;
  muted?: boolean;
  lines?: number;
  style?: TextStyle;
}) {
  return (
    <Text
      numberOfLines={lines}
      style={[
        type[kind],
        { color: palette[mode][muted ? "muted" : "text"] },
        style,
      ]}
    >
      {children}
    </Text>
  );
}
export function Action({
  label,
  onPress,
  secondary = false,
  raised = false,
  disabled = false,
  dimDisabled = true,
  small = false,
  mode = "dark",
  testID,
}: {
  label: string;
  testID?: string;
  onPress: () => void;
  secondary?: boolean;
  raised?: boolean;
  disabled?: boolean;
  dimDisabled?: boolean;
  small?: boolean;
  mode?: Mode;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      testID={testID}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={{
        minHeight: small ? 36 : 46,
        paddingHorizontal: small ? 16 : 24,
        paddingVertical: small ? 9 : 14,
        borderRadius: 999,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: raised
          ? colors.raised
          : secondary
            ? palette[mode].page
            : colors.accent,
        borderWidth: secondary && !raised ? 1.5 : 0,
        borderColor: palette[mode].border,
        opacity: disabled && dimDisabled ? 0.5 : 1,
      }}
    >
      <Copy
        kind="nav"
        mode={secondary || raised ? mode : "light"}
        style={{ fontFamily: "PlusJakartaBold" }}
      >
        {label}
      </Copy>
    </Pressable>
  );
}
/** A media item is rendered only after its natural shape is known. Wrong-shaped art is never cropped. */
export function Picture({
  uri,
  ratio,
  width,
  alt,
  logo = false,
  rounded = true,
}: {
  uri: string | null;
  ratio: number;
  width: number;
  alt: string;
  logo?: boolean;
  rounded?: boolean;
}) {
  const [state, setState] = useState<{ uri: string; valid: boolean }>();
  useEffect(() => {
    let alive = true;
    if (uri)
      Image.getSize(
        uri,
        (w, h) => {
          if (alive)
            setState({
              uri,
              valid: logo || matchesPublishedShape(w, h, ratio),
            });
        },
        () => {
          if (alive) setState({ uri, valid: false });
        },
      );
    return () => {
      alive = false;
    };
  }, [uri, ratio, logo]);
  if (!uri || state?.uri !== uri || !state.valid)
    return <EmptyMedia width={width} ratio={ratio} rounded={rounded} />;
  return (
    <Image
      source={{ uri }}
      accessibilityLabel={alt}
      resizeMode="contain"
      onError={() => setState({ uri, valid: false })}
      style={{ width, height: width / ratio, borderRadius: logo || !rounded ? 0 : 10 }}
    />
  );
}
export function EmptyMedia({
  width,
  ratio = 16 / 9,
  rounded = true,
}: {
  width: number;
  ratio?: number;
  rounded?: boolean;
}) {
  return (
    <View
      testID="empty-media"
      accessible
      accessibilityLabel="TNGO"
      style={{
        width,
        height: width / ratio,
        borderRadius: rounded ? 12 : 0,
        backgroundColor: colors.panel,
        alignItems: "center",
        justifyContent: "center",
        overflow: "hidden",
      }}
    >
      <Mark />
    </View>
  );
}
export function SlotMedia({ width, kind, rounded = true }: { width: number; kind: MediaPlaceholderKind; rounded?: boolean }) {
  const slot = mediaPlaceholder(kind), [w, h] = slot.aspect.split('/').map(Number);
  return <View testID="empty-media" accessible accessibilityLabel={slot.label} style={{ width, height: width * h / w, borderRadius: rounded ? 10 : 0, backgroundColor: colors.placeholder, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}><Copy kind="small" style={{ color: colors.subdued }}>{slot.label}</Copy>{kind === 'story' && <View style={{ position: 'absolute', top: 10, left: 10, borderRadius: 999, backgroundColor: colors.accent, paddingHorizontal: 10, paddingVertical: 5 }}><Copy kind="label" mode="light">▶ VIDEO</Copy></View>}</View>;
}
const icons = {
  Play: require("../assets/foundations/play.png"),
  ChevronLeft: require("../assets/foundations/chevron-left.png"),
  ChevronRight: require("../assets/foundations/chevron-right.png"),
  Home: require("../assets/foundations/home.png"),
  Watch: require("../assets/foundations/watch.png"),
  Brands: require("../assets/foundations/brands.png"),
  Academy: require("../assets/foundations/academy.png"),
  News: require("../assets/foundations/news.png"),
  Account: require("../assets/foundations/account.png"),
  Search: require("../assets/foundations/search.png"),
};
export function FoundationIcon({
  name,
  selected = false,
}: {
  name: keyof typeof icons;
  selected?: boolean;
}) {
  return (
    <Image
      source={icons[name]}
      accessible={false}
      style={{
        width: 24,
        height: 24,
        tintColor: selected
          ? colors.accent
          : name === "Search" || name === "Play" || name.startsWith("Chevron")
            ? colors.text
            : colors.muted,
      }}
    />
  );
}
export function SocialWordmark() {
  return (
    <Image
      source={
        require("../assets/foundations/social-wordmark.png") as ImageSourcePropType
      }
      accessibilityLabel="TNGO"
      testID="tngo-mark"
      resizeMode="contain"
      style={{ width: 53, height: 40 }}
    />
  );
}
export function Mark() {
  return (
    <Image
      source={require("../assets/icon.png") as ImageSourcePropType}
      accessibilityLabel="TNGO"
      testID="tngo-mark"
      resizeMode="contain"
      style={{ width: 40, height: 40 }}
    />
  );
}
/** 00 Foundations Tab: unscaled 15px text and the shared 16×9 padding. */
export function Chip({
  label,
  selected = false,
  onPress,
  mode = "light",
}: {
  label: string;
  selected?: boolean;
  onPress: () => void;
  mode?: Mode;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected }}
      onPress={onPress}
      style={{
        paddingHorizontal: 16,
        paddingVertical: 9,
        borderWidth: 1.5,
        borderColor: palette[mode].border,
        borderRadius: 999,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: selected ? colors.accent : palette[mode].page,
      }}
    >
      <Copy
        kind="nav"
        mode={selected ? "light" : mode}
        style={{ fontFamily: "PlusJakartaBold" }}
      >
        {label}
      </Copy>
    </Pressable>
  );
}
export function Rail({
  title,
  items,
  width,
  render,
  mode = "dark",
  more,
  sponsor,
  ratio = 16 / 9,
}: {
  title: string;
  items: readonly unknown[];
  width: number;
  render: (item: unknown, index: number) => React.ReactNode;
  mode?: Mode;
  more?: () => void;
  sponsor?: string;
  ratio?: number;
}) {
  return (
    <View
      style={{ gap: 16 }}
      testID={`${title.toLowerCase().replaceAll(" ", "-")}-rail`}
    >
      {Boolean(title || more) && (
        <View
          style={{
            flexDirection: "row",
            justifyContent: "space-between",
            alignItems: "center",
            gap: 12,
          }}
        >
          <Copy kind="h3" mode={mode}>
            {title}
          </Copy>
          {more && (
            <Pressable
              onPress={more}
              accessibilityRole="button"
              accessibilityLabel={`More ${title}`}
              style={{ minHeight: 44, justifyContent: "center" }}
            >
              <Copy kind="nav" mode={mode}>
                More
              </Copy>
            </Pressable>
          )}
        </View>
      )}
      {sponsor && (
        <Copy kind="small" mode={mode} muted>
          {sponsor}
        </Copy>
      )}
      <ScrollView
        horizontal
        snapToInterval={width + 24}
        decelerationRate="fast"
        disableIntervalMomentum
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: 24 }}
        style={{ width }}
      >
        {!items.length && <EmptyMedia width={width} ratio={ratio} />}
        {items.map((item, index) => (
          <View key={index} style={{ width }}>
            {render(item, index)}
          </View>
        ))}
      </ScrollView>
    </View>
  );
}
export function Tile({
  title,
  label,
  uri,
  ratio = 16 / 9,
  width,
  onPress,
  mode = "dark",
}: {
  title: string;
  label?: string;
  uri: string | null;
  ratio?: number;
  width: number;
  onPress: () => void;
  mode?: Mode;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      onPress={onPress}
      style={{ gap: 12, width }}
    >
      <Picture uri={uri} ratio={ratio} width={width} alt={title} />
      <Copy kind="title" mode={mode} lines={2}>
        {title}
      </Copy>
      {label ? (
        <Copy kind="small" mode={mode} muted>
          {label}
        </Copy>
      ) : null}
    </Pressable>
  );
}
