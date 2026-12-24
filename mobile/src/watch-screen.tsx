import React, { useCallback, useState } from "react";
import { Pressable, View } from "react-native";
import { Action, Chip, Copy, EmptyMedia, Picture } from "./foundations.tsx";
import { loadBrandPages, type BrandPage } from "./catalogue.ts";
import { parseNews, siteImage } from "./site-data.ts";
import { usePublicResource } from "./public-resource.ts";
import { EventRows, PublicStatus } from "./calendar-screens.tsx";
import { calendarPath, parseCalendar, parseHome } from "./public-content.ts";
import { SquadList } from "./squad-screens.tsx";
import { Trailer } from "./trailer.tsx";
import { useThemeColors } from "./theme.ts";
import {
  TngoAcademyIcon,
  TngoFeaturedIcon,
  TngoRangeDayIcon,
  TngoSquadIcon,
} from "./icons/tngo-icons.tsx";
import type { createTransport } from "./transport.ts";

type Api = ReturnType<typeof createTransport>;
export type WatchFormat = "films" | "stories" | "flares";
export type WatchTab = "Squad" | "Range Day" | "Featured" | "Academy";
const formats: [WatchFormat, string][] = [
  ["films", "Films"],
  ["stories", "Stories"],
  ["flares", "Flares"],
];

export function WatchScreen({
  api,
  width,
  query,
  format: initialFormat = "films",
  tab: initialTab = "Featured",
  play,
  onBrand,
  onBrands,
  onFlare,
  onMember,
  open,
  academy,
}: {
  api: Api;
  width: number;
  query: string;
  format?: WatchFormat;
  tab?: WatchTab;
  play: (id: string, storyIds?: string[]) => void;
  onBrand: (slug: string) => void;
  onBrands: () => void;
  onFlare: (slug: string, id: string) => void;
  onMember: (slug: string) => void;
  open: (href: string) => void;
  academy: React.ReactNode;
}) {
  const colors = useThemeColors();
  const [tab, setTab] = useState<WatchTab>(initialTab);
  // Watch sub-tabs in their fixed order; Featured opens by default.
  const watchTabs = [
    { name: "Squad", Icon: TngoSquadIcon },
    { name: "Range Day", Icon: TngoRangeDayIcon },
    { name: "Featured", Icon: TngoFeaturedIcon },
    { name: "Academy", Icon: TngoAcademyIcon },
  ] as const;
  return (
    <View testID="watch-screen" style={{ backgroundColor: colors.page }}>
      <View
        accessibilityRole="tablist"
        style={{
          flexDirection: "row",
          paddingHorizontal: 20,
          borderBottomWidth: 1,
          borderColor: colors.border,
        }}
      >
        {watchTabs.map(({ name, Icon }) => (
          <Pressable
            key={name}
            accessibilityRole="tab"
            accessibilityLabel={name}
            accessibilityState={{ selected: tab === name }}
            aria-selected={tab === name}
            onPress={() => setTab(name)}
            style={{
              flex: 1,
              minHeight: 60,
              justifyContent: "center",
              alignItems: "center",
              gap: 4,
              borderBottomWidth: tab === name ? 3 : 0,
              borderColor: colors.mark,
            }}
          >
            <Icon active={tab === name} color={tab === name ? colors.mark : colors.muted} />
            <Copy kind="small" style={{ color: tab === name ? colors.mark : colors.muted }}>
              {name}
            </Copy>
          </Pressable>
        ))}
      </View>
      {tab === "Academy" ? (
        academy
      ) : (
        <View style={{ padding: 20, gap: 24 }}>
          <Copy kind="h2">{tab}</Copy>
          {tab === "Squad" ? (
            <SquadList api={api} width={width} query={query} onMember={onMember} open={open} />
          ) : tab === "Range Day" ? (
            <RangeDay api={api} width={width} open={open} />
          ) : (
            <Featured
              api={api}
              width={width}
              query={query}
              initialFormat={initialFormat}
              play={play}
              onBrand={onBrand}
              onBrands={onBrands}
              onLive={() => open("/live-shopping")}
              onFlare={onFlare}
              academy={() => setTab("Academy")}
            />
          )}
        </View>
      )}
    </View>
  );
}

/** Says which channels did not load. The ones that did are already on screen. */
export function MissingChannels({ names, retry }: { names: string[]; retry: () => void }) {
  if (!names.length) return null;
  return (
    <View style={{ gap: 12 }} testID="missing-channels">
      <Copy muted>Could not load {names.join(", ")}.</Copy>
      <Action label="Try again" secondary small onPress={retry} />
    </View>
  );
}

function Featured({
  api,
  width,
  query,
  initialFormat,
  play,
  onBrand,
  onBrands,
  onLive,
  onFlare,
  academy,
}: {
  api: Api;
  width: number;
  query: string;
  initialFormat: WatchFormat;
  play: (id: string, storyIds?: string[]) => void;
  onBrand: (slug: string) => void;
  onBrands: () => void;
  onLive: () => void;
  onFlare: (slug: string, id: string) => void;
  academy: () => void;
}) {
  const [format, setFormat] = useState<WatchFormat>(initialFormat);
  const resource = usePublicResource(useCallback((signal) => loadBrandPages(api, signal), [api]));
  const items = watchItems(resource.data?.pages ?? [], format, query);
  const ratio = format === "films" ? 16 / 9 : format === "stories" ? 9 / 16 : 4 / 5;
  const name = formats.find(([id]) => id === format)![1];
  return (
    <>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12 }}>
        {formats.map(([id, label]) => (
          <Chip key={id} label={label} selected={format === id} onPress={() => setFormat(id)} />
        ))}
        <Chip label="Brand Channels" onPress={onBrands} />
        <Chip label="Live Shopping" onPress={onLive} />
      </View>
      <PublicStatus resource={resource} />
      <MissingChannels names={resource.data?.missing ?? []} retry={resource.retry} />
      {items.map((item) => (
        <View key={`${item.slug}/${item.id}`} style={{ gap: 12, paddingBottom: 12 }}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={item.title}
            onPress={() =>
              format === "flares"
                ? onFlare(item.slug, item.id)
                : play(item.id, format === "stories" ? items.map(({ id }) => id) : undefined)
            }
            style={{ gap: 12 }}
          >
            <Picture uri={siteImage(item.image)} alt={item.title} ratio={ratio} width={width} />
            <Copy kind={format === "flares" ? "title" : "h2"}>{item.title}</Copy>
          </Pressable>
          <Pressable
            accessibilityRole="link"
            accessibilityLabel={`${item.brand} Brand Channel`}
            onPress={() => onBrand(item.slug)}
            style={{ minHeight: 44, justifyContent: "center" }}
          >
            <Copy kind="label" muted>
              Brand Channel · {item.brand}
            </Copy>
          </Pressable>
          {format === "films" && !!item.description && <Copy lines={3}>{item.description}</Copy>}
        </View>
      ))}
      {!items.length && (
        <>
          <EmptyMedia width={width} ratio={ratio} />
          {resource.data && (
            <Copy muted>
              {query
                ? `No published ${name} match your search.`
                : `Published ${name} will appear here.`}
            </Copy>
          )}
        </>
      )}
      <Action label="My Academy" secondary onPress={academy} />
    </>
  );
}
function watchItems(pages: BrandPage[], format: WatchFormat, query: string) {
  return pages.flatMap((page) =>
    (format === "flares"
      ? page.flares.map((flare) => ({ ...flare, image: flare.imagePath }))
      : page[format].map((film) => ({ ...film, image: film.artworkPath }))
    )
      .filter((item) => item.title.toLowerCase().includes(query.toLowerCase()))
      .map(({ id, title, description, image }) => ({
        id,
        title,
        description,
        image,
        slug: page.slug,
        brand: page.name,
      })),
  );
}

/** Matches: the live broadcast trailer, the next dates and the latest Sport news. */
function RangeDay({ api, width, open }: { api: Api; width: number; open: (href: string) => void }) {
  const home = usePublicResource(
    useCallback(
      (signal) => api.request("/api/v1/homepage", parseHome, { signal, auth: "optional" }),
      [api],
    ),
  );
  const matches = usePublicResource(
    useCallback(
      (signal) =>
        api.request(calendarPath({ limit: 5, upcoming: true }), parseCalendar, {
          signal,
          auth: "optional",
        }),
      [api],
    ),
  );
  const news = usePublicResource(
    useCallback(
      (signal) => api.request("/api/v1/news?limit=50", parseNews, { signal, auth: "optional" }),
      [api],
    ),
  );
  const trailer = home.data?.media.find((item) => item.slot === "live-broadcast-trailer");
  const stories = (news.data ?? []).filter((item) => item.section === "sport").slice(0, 4);
  return (
    <>
      <View style={{ gap: 12 }} testID="range-day-trailer">
        <Trailer
          video={trailer?.video ?? null}
          poster={trailer?.image ?? null}
          title={trailer?.title || "Live broadcasts"}
          width={width}
        />
        <Copy kind="h3">{trailer?.title || "Live broadcasts"}</Copy>
      </View>
      <View style={{ gap: 12 }} testID="range-day-matches">
        <Copy kind="h3">Next matches</Copy>
        <PublicStatus resource={matches} />
        <EventRows events={matches.data ?? []} open={(id) => open(`/calendar/${id}`)} />
        {matches.data?.length === 0 && <Copy muted>No upcoming matches are listed.</Copy>}
        <Action label="All events" secondary onPress={() => open("/calendar")} />
      </View>
      <View style={{ gap: 20 }} testID="range-day-news">
        <Copy kind="h3">Sport news</Copy>
        <PublicStatus resource={news} />
        {stories.map((item) => (
          <Pressable
            key={item.slug}
            accessibilityRole="link"
            accessibilityLabel={item.title}
            onPress={() => open(item.path)}
            style={{ gap: 12 }}
          >
            <Picture uri={item.image} alt={item.title} ratio={16 / 9} width={width} />
            <Copy kind="title">{item.title}</Copy>
          </Pressable>
        ))}
        {news.data && !stories.length && <Copy muted>No Sport news is published yet.</Copy>}
        <Action label="All Sport news" secondary onPress={() => open("/news#sport")} />
      </View>
    </>
  );
}
