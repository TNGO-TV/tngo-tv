import React, { useCallback } from "react";
import { View } from "react-native";
import { Action, Copy, Picture } from "./foundations.tsx";
import { ThemeModeContext, useThemeColors } from "./theme.ts";
import { parseHome } from "./public-content.ts";
import { usePublicResource } from "./public-resource.ts";
import { CalendarPreview, PublicStatus } from "./calendar-screens.tsx";
import type { createTransport } from "./transport.ts";

export function HomeScreen({
  api,
  width,
  open,
  news,
  footer,
}: {
  api: ReturnType<typeof createTransport>;
  width: number;
  open: (href: string) => void;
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
  const teaser = resource.data?.media.find((item) => item.slot === "films");
  return (
    <View testID="home-screen" style={{ backgroundColor: colors.page }}>
      {news}
      <View
        style={{ padding: 20, gap: 20, borderTopWidth: 1, borderColor: colors.border }}
        testID="home-calendar"
      >
        <PublicStatus resource={resource} />
        <CalendarPreview
          width={width}
          events={resource.data?.events ?? []}
          openCalendar={(month) => open(`/calendar${month ? `?month=${month}` : ""}`)}
          openEvent={(id) => open(`/calendar/${id}`)}
        />
      </View>
      <ThemeModeContext.Provider value="dark">
        <View style={{ padding: 20, gap: 16, backgroundColor: colors.cinema }} testID="home-watch">
          <Copy kind="label" mode="dark">
            On TNGO
          </Copy>
          <Picture
            uri={teaser?.image ?? null}
            alt={teaser?.alt || teaser?.title || "Watch"}
            ratio={16 / 9}
            width={width}
            rounded={false}
          />
          <Copy kind="h2" mode="dark">
            {teaser?.title || "Watch"}
          </Copy>
          <Action label="Explore Watch" onPress={() => open("/watch")} />
        </View>
      </ThemeModeContext.Provider>
      <View style={{ padding: 20 }}>{footer}</View>
    </View>
  );
}
