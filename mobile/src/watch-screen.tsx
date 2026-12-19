import React, { useCallback, useState } from "react";
import { Pressable, View } from "react-native";
import { Action, Copy, EmptyMedia, Picture } from "./foundations.tsx";
import { parseBrand, parseBrands } from "./catalogue.ts";
import { siteImage } from "./site-data.ts";
import { usePublicResource } from "./public-resource.ts";
import { PublicStatus } from "./calendar-screens.tsx";
import { useThemeColors } from "./theme.ts";
import {
  TngoAcademyIcon,
  TngoFeaturedIcon,
  TngoRangeDayIcon,
  TngoSquadIcon,
} from "./icons/tngo-icons.tsx";
import type { createTransport } from "./transport.ts";

export function WatchScreen({
  api,
  width,
  query,
  play,
  academy,
}: {
  api: ReturnType<typeof createTransport>;
  width: number;
  query: string;
  play: (id: string, storyIds?: string[]) => void;
  academy: React.ReactNode;
}) {
  const colors = useThemeColors();
  const [tab, setTab] = useState("Featured");
  // Watch sub-tabs in their fixed order; Featured opens by default.
  const watchTabs = [
    { name: "Squad", Icon: TngoSquadIcon },
    { name: "Range Day", Icon: TngoRangeDayIcon },
    { name: "Featured", Icon: TngoFeaturedIcon },
    { name: "Academy", Icon: TngoAcademyIcon },
  ];
  const resource = usePublicResource(
    useCallback(
      async (signal) => {
        const brands = await api.request("/api/mobile/v1/catalogue", parseBrands, {
          signal,
          auth: "optional",
        });
        return Promise.all(
          brands.map((brand) =>
            api.request(`/api/mobile/v1/brands/${brand.slug}`, parseBrand, {
              signal,
              auth: "optional",
            }),
          ),
        );
      },
      [api],
    ),
  );
  const pages = resource.data ?? [];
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
              borderColor: colors.olive,
            }}
          >
            <Icon active={tab === name} color={tab === name ? colors.olive : colors.muted} />
            <Copy
              kind="small"
              style={{ fontSize: 12, color: tab === name ? colors.olive : colors.muted }}
            >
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
          {tab === "Range Day" ? (
            <>
              <EmptyMedia width={width} />
              <Copy muted>Published Range Day stories will appear here.</Copy>
            </>
          ) : tab === "Squad" ? (
            <>
              <Copy muted>
                Meet the people behind TNGO. Published Squad stories will appear here.
              </Copy>
              <EmptyMedia width={width} />
            </>
          ) : (
            <>
              <PublicStatus resource={resource} />
              {pages.flatMap((page) =>
                page.films
                  .filter((film) => film.title.toLowerCase().includes(query.toLowerCase()))
                  .map((film) => (
                    <Pressable
                      key={`${page.slug}/${film.id}`}
                      accessibilityRole="button"
                      accessibilityLabel={film.title}
                      onPress={() => play(film.id)}
                      style={{
                        gap: 12,
                        paddingBottom: 24,
                        borderBottomWidth: 1,
                        borderColor: colors.border,
                      }}
                    >
                      <Picture
                        uri={siteImage(film.artworkPath)}
                        alt={film.title}
                        ratio={16 / 9}
                        width={width}
                        rounded={false}
                      />
                      <Copy kind="label" muted>
                        Brand Channel · {page.name}
                      </Copy>
                      <Copy kind="h2">{film.title}</Copy>
                      {!!film.description && <Copy lines={3}>{film.description}</Copy>}
                    </Pressable>
                  )),
              )}
              {!pages.some((page) =>
                page.films.some((film) => film.title.toLowerCase().includes(query.toLowerCase())),
              ) && (
                <>
                  <EmptyMedia width={width} />
                  {resource.data && (
                    <Copy muted>
                      {query
                        ? "No published films match your search."
                        : "Published films will appear here."}
                    </Copy>
                  )}
                </>
              )}
              <Action label="My Academy" secondary onPress={() => setTab("Academy")} />
            </>
          )}
        </View>
      )}
    </View>
  );
}
