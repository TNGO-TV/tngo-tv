import React, { useCallback } from "react";
import { Image, Pressable, View } from "react-native";
import { Action, Copy, EmptyMedia, Rail, Tile } from "./foundations.tsx";
import { ThemeModeContext, useThemeColors } from "./theme.ts";
import { parseHome, type HomeSlot } from "./public-content.ts";
import { usePublicResource } from "./public-resource.ts";
import { CalendarPreview, PublicStatus } from "./calendar-screens.tsx";
import { isProofResearchChannel, loadBrandPages } from "./catalogue.ts";
import { academyChannels, parseChannels, siteImage, type Channel } from "./site-data.ts";
import { SquadList } from "./squad-screens.tsx";
import { MissingChannels } from "./watch-screen.tsx";
import { Trailer } from "./trailer.tsx";
import { LiveShoppingEntry } from "./live-shopping-screen.tsx";
import type { createTransport } from "./transport.ts";

type Api = ReturnType<typeof createTransport>;
export function HomeScreen({
  api,
  width,
  open,
  onFlare,
  onMember,
  news,
  footer,
}: {
  api: Api;
  width: number;
  open: (href: string) => void;
  onFlare: (slug: string, id: string) => void;
  onMember: (slug: string) => void;
  news: React.ReactNode;
  footer: React.ReactNode;
}) {
  const colors = useThemeColors();
  const resource = usePublicResource(
    useCallback(
      (signal) => api.request("/api/v1/homepage", parseHome, { signal, auth: "optional" }),
      [api],
    ),
  );
  const slot = (name: HomeSlot) => resource.data?.media.find((item) => item.slot === name);
  const trailer = slot("live-broadcast-trailer");
  const section = { padding: 20, gap: 20 };
  return (
    <View testID="home-screen" style={{ backgroundColor: colors.page }}>
      <ThemeModeContext.Provider value="dark">
        <View style={{ ...section, backgroundColor: colors.cinema }} testID="home-trailer">
          <Trailer
            video={trailer?.video ?? null}
            poster={trailer?.image ?? null}
            title={trailer?.title || "Live broadcasts"}
            width={width}
          />
          <Copy kind="h2" mode="dark">
            {trailer?.title || "Live broadcasts"}
          </Copy>
          <Action label="On The Range" mode="dark" onPress={() => open("/on-the-range")} />
          <Action
            label="Range Day"
            secondary
            mode="dark"
            onPress={() => open("/shooting-sports")}
          />
        </View>
      </ThemeModeContext.Provider>
      {news}
      <View style={section} testID="home-calendar">
        <PublicStatus resource={resource} />
        <CalendarPreview
          width={width}
          events={resource.data?.events ?? []}
          openCalendar={(month) => open(`/calendar${month ? `?month=${month}` : ""}`)}
          openEvent={(id) => open(`/calendar/${id}`)}
        />
      </View>
      <HomeWatch api={api} width={width} open={open} onFlare={onFlare} />
      <LiveShoppingEntry api={api} width={width} open={() => open("/live-shopping")} />
      <HomeBrands api={api} width={width} open={open} />
      <View style={section} testID="home-squad">
        <Copy kind="h2">Squad</Copy>
        <SquadList api={api} width={width} onMember={onMember} open={open} />
      </View>
      <View style={section} testID="home-academy">
        <Rail
          title="Academy"
          items={academyChannels}
          width={width}
          more={() => open("/academy")}
          render={(item) => {
            const [slug, name] = item as (typeof academyChannels)[number];
            return (
              <Tile
                title={name}
                uri={slot(`academy-${slug}`)?.image ?? null}
                width={width}
                onPress={() => open(`/academy/${slug}`)}
              />
            );
          }}
        />
      </View>
      <View style={{ padding: 20 }}>{footer}</View>
    </View>
  );
}

/** Films on the dark band, then Flares. Both come from the Brand Channels. */
function HomeWatch({
  api,
  width,
  open,
  onFlare,
}: {
  api: Api;
  width: number;
  open: (href: string) => void;
  onFlare: (slug: string, id: string) => void;
}) {
  const colors = useThemeColors();
  const resource = usePublicResource(useCallback((signal) => loadBrandPages(api, signal), [api]));
  const pages = resource.data?.pages ?? [];
  // One film from each channel first, so no single brand fills the row.
  const films = pages.flatMap((page) =>
    page.films.slice(0, 1).map((film) => ({ ...film, brand: page.name })),
  );
  const flares = pages.flatMap((page) =>
    page.flares.slice(0, 2).map((flare) => ({ ...flare, brand: page.name, slug: page.slug })),
  );
  return (
    <>
      <ThemeModeContext.Provider value="dark">
        <View style={{ padding: 20, gap: 20, backgroundColor: colors.cinema }} testID="home-watch">
          <PublicStatus resource={resource} />
          <MissingChannels names={resource.data?.missing ?? []} retry={resource.retry} />
          <Rail
            title="Watch"
            items={films}
            width={width}
            render={(item) => {
              const film = item as (typeof films)[number];
              return (
                <Tile
                  title={film.title}
                  label={film.brand}
                  uri={siteImage(film.artworkPath)}
                  width={width}
                  onPress={() => open(`/watch/films/${film.id}`)}
                />
              );
            }}
          />
          <Action label="Explore Watch" onPress={() => open("/watch")} />
        </View>
      </ThemeModeContext.Provider>
      <View style={{ padding: 20 }} testID="home-flares">
        <Rail
          title="Flares"
          ratio={4 / 5}
          items={flares}
          width={width}
          more={() => open("/watch?format=flares")}
          render={(item) => {
            const flare = item as (typeof flares)[number];
            return (
              <Tile
                title={flare.title}
                label={flare.brand}
                ratio={4 / 5}
                uri={siteImage(flare.imagePath)}
                width={width}
                onPress={() => onFlare(flare.slug, flare.id)}
              />
            );
          }}
        />
      </View>
    </>
  );
}

function HomeBrands({
  api,
  width,
  open,
}: {
  api: Api;
  width: number;
  open: (href: string) => void;
}) {
  const resource = usePublicResource(
    useCallback(
      (signal) =>
        api.request("/api/v1/channels/founding-brands", parseChannels, {
          signal,
          auth: "optional",
        }),
      [api],
    ),
  );
  const brands = (resource.data ?? []).filter(
    (brand) => !isProofResearchChannel(brand.slug, brand.name),
  );
  const column = (width - 16) / 2;
  return (
    <View style={{ padding: 20, gap: 20 }} testID="home-brands">
      <Copy kind="h2">Brand Channels</Copy>
      <PublicStatus resource={resource} />
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 16 }}>
        {brands.map((brand) => (
          <BrandLogo
            key={brand.slug}
            brand={brand}
            width={column}
            onPress={() => open(`/brands/${brand.slug}`)}
          />
        ))}
        {!brands.length && <EmptyMedia width={width} />}
      </View>
      <Action label="All Brand Channels" secondary onPress={() => open("/brands")} />
    </View>
  );
}
/** Logos made for dark backgrounds, so they always sit on the dark brand color. */
function BrandLogo({
  brand,
  width,
  onPress,
}: {
  brand: Channel;
  width: number;
  onPress: () => void;
}) {
  const colors = useThemeColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={brand.name}
      onPress={onPress}
      style={{
        width,
        height: 96,
        padding: 16,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: colors.cinema,
      }}
    >
      {brand.logo ? (
        <Image
          source={{ uri: brand.logo }}
          accessible={false}
          resizeMode="contain"
          style={{ width: width - 32, height: 64 }}
        />
      ) : (
        <Copy kind="title" mode="dark">
          {brand.name}
        </Copy>
      )}
    </Pressable>
  );
}
