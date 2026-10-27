import React, { useCallback, useEffect, useState } from "react";
import { Image, Pressable, ScrollView, View } from "react-native";
import { Action, Copy, EmptyMedia, palette } from "./foundations.tsx";
import { colors } from "./theme.ts";
import { academyChannels } from "./site-data.ts";
import { homeSlots, parseHome, matchesPublishedShape, type HomeMedia, type HomeSlot } from "./public-content.ts";
import { usePublicResource } from "./public-resource.ts";
import { CalendarPreview, PublicStatus } from "./calendar-screens.tsx";
import type { createTransport } from "./transport.ts";

const noMedia: HomeMedia[] = [];
const channels = [["brands", "Brands", "/brands"], ["creators", "Creators", "/creators"], ["academy", "Academy", "/academy"], ["news", "News", "/news"]] as const;
const formats = [["films", "Films", "/watch"], ["stories", "Stories", "/watch/short-form"], ["flares", "Flares", "/watch?format=flares"]] as const;
const offers = [["brands", "For Brands", "Partner with TNGO", "/advertise"], ["instructors", "For Instructors", "Teach on TNGO", "/academy/teach"], ["creators", "For Creators", "Become a creator", "/creators/sign-up"]] as const;

function useHomePictures(media: HomeMedia[]) {
  const [state, setState] = useState<{ source: HomeMedia[]; ready: Set<HomeSlot> }>({ source: noMedia, ready: new Set() });
  useEffect(() => {
    let alive = true;
    for (const item of media) if (item.image) Image.getSize(item.image, (width, height) => {
      if (alive && matchesPublishedShape(width, height, homeSlots[item.slot]))
        setState((previous) => ({ source: media, ready: new Set([...(previous.source === media ? previous.ready : []), item.slot]) }));
    }, () => {});
    return () => { alive = false; };
  }, [media]);
  const ready = state.source === media ? media.filter((item) => state.ready.has(item.slot)) : [];
  return { ready, failed: (slot: HomeSlot) => setState((previous) => ({ ...previous, ready: new Set([...previous.ready].filter((item) => item !== slot)) })) };
}
function Swipe({ width, children }: { width: number; children: React.ReactNode }) {
  return <ScrollView horizontal showsHorizontalScrollIndicator={false} snapToInterval={width + 12} decelerationRate="fast" disableIntervalMomentum style={{ width }} contentContainerStyle={{ gap: 12 }}>{children}</ScrollView>;
}
export function HomeScreen({ api, width, open, news, footer }: { api: ReturnType<typeof createTransport>; width: number; open: (href: string) => void; news: React.ReactNode; footer: React.ReactNode }) {
  const resource = usePublicResource(useCallback((signal) => api.request("/api/v1/homepage", parseHome, { signal, auth: "optional" }), [api]));
  const media = resource.data?.media ?? noMedia;
  const pictures = useHomePictures(media);
  const get = (slot: HomeSlot) => pictures.ready.find((item) => item.slot === slot);
  const intro = get("intro"), screen = get("app-screen"), hero = get("hero-phone");
  const heroTitle = media.find((item) => item.slot === "hero")?.title || media.find((item) => item.slot === "hero-phone")?.title;
  const channelCards = channels, formatCards = formats;
  const opportunities = offers, courses = academyChannels;
  const picture = (item: HomeMedia | undefined, pictureWidth = width, rounded = true, ratio = 16 / 9) => !item ? <EmptyMedia width={pictureWidth} ratio={ratio} rounded={rounded} /> : <Image source={{ uri: item.image! }} accessibilityLabel={item.alt || item.title} resizeMode="contain" onError={() => pictures.failed(item.slot)} style={{ width: pictureWidth, height: pictureWidth / homeSlots[item.slot], borderRadius: rounded ? 12 : 0 }} />;
  const section = { paddingHorizontal: 20, paddingVertical: 56, gap: 20 };
  return <View testID="home-screen">
    <View style={{ width: width + 40, height: (width + 40) * 16 / 9, backgroundColor: colors.raised }}>
      {picture(hero, width + 40, false, 9 / 16)}
      <View style={{ position: "absolute", left: 20, right: 20, bottom: 32, gap: 16 }}>
        {!!heroTitle && <Copy kind="h1">{heroTitle}</Copy>}
        <View style={{ flexDirection: "row", gap: 10 }}><Action label="Join TNGO" onPress={() => open("/sign-up")} /><Action label="Watch" raised onPress={() => open("/watch")} /></View>
      </View>
    </View>
    {(resource.error || resource.data === undefined) && <View style={{ padding: 20 }}><PublicStatus resource={resource} /></View>}
    {<View style={section} testID="home-intro"><Copy kind="label" mode="light" muted>About TNGO</Copy>{!!intro?.title && <Copy kind="h2" mode="light">{intro.title}</Copy>}{picture(intro)}<Action label="About TNGO" secondary mode="light" onPress={() => open(intro?.href ?? "/watch")} /></View>}
    {channelCards.length > 0 && <View style={section} testID="home-channels"><Copy kind="label" mode="light" muted>Channels</Copy>
      <Swipe width={width}>{channelCards.map(([id, title, href]) => <View key={id} style={{ width, gap: 10 }}>{picture(get(`channel-${id}`)!)}<Copy kind="h3" mode="light">{title}</Copy><Action label="Explore" small secondary mode="light" onPress={() => open(href)} /></View>)}</Swipe>
    </View>}
    {formatCards.length > 0 && <View style={section} testID="home-formats"><Copy kind="label" mode="light" muted>How it works</Copy>
      {formatCards.map(([id, title, href]) => <Pressable key={id} accessibilityRole="button" accessibilityLabel={title} onPress={() => open(get(id)?.href ?? href)} style={{ width, gap: 12, alignItems: "center" }}>{picture(get(id), width, true, homeSlots[id])}<Copy kind="h3" mode="light">{title}</Copy></Pressable>)}
    </View>}
    {<View style={{ ...section, backgroundColor: colors.page }} testID="home-app"><Copy kind="label" style={{ color: colors.accent }}>Flares</Copy>
      {!!screen?.title && <Copy kind="h2">{screen.title}</Copy>}{picture(screen, Math.min(260, width), true, 390 / 844)}
      <View style={{ width, gap: 8 }}>{["Hit", "Miss", "Flip", "Bunker"].map((label) => <Pressable key={label} accessibilityRole="button" onPress={() => open("/watch?format=flares")} style={{ width, paddingHorizontal: 16, paddingVertical: 12, borderRadius: 12, backgroundColor: colors.panel }}><Copy kind="title">{label}</Copy></Pressable>)}</View>
      <View style={{ flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 8 }}>{(["app-icon", "app-store", "google-play"] as const).map((slot) => {
        const item = get(slot); return item?.href ? <Pressable key={slot} testID={`home-${slot}`} accessibilityRole="link" accessibilityLabel={item.alt || item.title || (slot === "app-store" ? "App Store" : slot === "google-play" ? "Google Play" : "TNGO")} onPress={() => open(item.href!)}>{picture(item, slot === "app-icon" ? 64 : 135)}</Pressable> : null;
      })}</View>
    </View>}
    {news}
    {<View style={{ paddingHorizontal: 20, paddingBottom: 56 }} testID="home-calendar"><CalendarPreview width={width} events={resource.data?.events ?? []} openCalendar={(month) => open(`/calendar${month ? `?month=${month}` : ""}`)} openEvent={(id) => open(`/calendar/${id}`)} /></View>}
    {opportunities.length > 0 && <View style={section} testID="home-opportunities"><Copy kind="label" mode="light" muted>Work with TNGO</Copy>
      <Swipe width={width}>{opportunities.map(([id, title, label, href]) => <View key={id} style={{ width, gap: 12, padding: 20, borderRadius: 16, borderWidth: 1, borderColor: palette.light.border, backgroundColor: palette.light.panel }}>
        {picture(get(`opportunity-${id}`), width - 40, true, 4 / 5)}<Copy kind="h3" mode="light">{title}</Copy><Action label={label} mode="light" onPress={() => open(href)} />
      </View>)}</Swipe>
    </View>}
    {courses.length > 0 && <View style={section} testID="home-academy">
      <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}><Copy kind="h3" mode="light">Academy</Copy><Pressable accessibilityRole="button" accessibilityLabel="More Academy" onPress={() => open("/academy")}><Copy kind="nav" mode="light">More</Copy></Pressable></View>
      <Swipe width={width}>{courses.map(([id, title]) => <Pressable key={id} accessibilityRole="button" onPress={() => open(`/academy/${id}`)} style={{ width, gap: 12 }}>{picture(get(`academy-${id}`)!)}<Copy kind="title" mode="light" lines={2}>{title}</Copy></Pressable>)}</Swipe>
    </View>}
    <View style={{ ...section, backgroundColor: colors.deep, alignItems: "center" }}><Action label="Join TNGO" onPress={() => open("/sign-up")} /></View>
    <View style={{ paddingHorizontal: 20 }}>{footer}</View>
  </View>;
}
