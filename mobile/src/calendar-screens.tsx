import React, { useCallback, useEffect, useRef } from "react";
import { ActivityIndicator, Pressable, ScrollView, View } from "react-native";
import { Action, Copy, EmptyMedia, Picture, Rail, Tile, palette } from "./foundations.tsx";
import { AppError, errorMessage } from "./contracts.ts";
import { calendarDetailPath, calendarPath, eventDate, monthName, parseCalendar, parseEvent, validMonth, type CalendarEvent } from "./public-content.ts";
import { usePublicResource } from "./public-resource.ts";
import type { createTransport } from "./transport.ts";
import { colors } from "./theme.ts";

type Api = ReturnType<typeof createTransport>;
export function PublicStatus({ resource }: { resource: { data?: unknown; error?: unknown; retry: () => void } }) {
  return resource.error ? <View style={{ gap: 16 }}><Copy mode="light">{resource.error instanceof AppError ? errorMessage[resource.error.code] : errorMessage.UNAVAILABLE}</Copy><Action label="Retry" mode="light" onPress={resource.retry} /></View>
    : resource.data === undefined ? <ActivityIndicator accessibilityLabel="Loading" color={colors.accent} /> : null;
}
export function MonthTabs({ months, selected, onMonth, all, compact = false }: { months: string[]; selected?: string; onMonth: (month: string) => void; all?: () => void; compact?: boolean }) {
  const scroll = useRef<ScrollView>(null);
  useEffect(() => { const index = months.indexOf(selected ?? ""); if (index >= 0) scroll.current?.scrollTo({ x: index * 122, animated: false }); }, [months, selected]);
  return <ScrollView ref={scroll} horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 16 }} accessibilityRole="tablist">
    {months.map((month) => <Pressable key={month} accessibilityRole="tab" accessibilityLabel={`${monthName(month, true)} ${month.slice(0, 4)}`} accessibilityState={{ selected: selected === month }} onPress={() => onMonth(month)} style={{ width: compact ? undefined : 106, alignItems: "center", gap: 8 }}>
      <Copy kind="nav" mode="light" muted={selected !== month}>{monthName(month)}</Copy><View style={{ width: 24, height: 3, borderRadius: 2, backgroundColor: selected === month ? colors.accent : "transparent" }} />
    </Pressable>)}
    {all && <Pressable accessibilityRole="button" onPress={all}><Copy kind="nav" mode="light">All</Copy></Pressable>}
  </ScrollView>;
}
export function EventRows({ events, open }: { events: CalendarEvent[]; open: (id: string) => void }) {
  return <View>{events.map((event) => <Pressable key={event.id} accessibilityRole="button" accessibilityLabel={`${event.name}, ${eventDate(event.date)}`} onPress={() => open(event.id)}
    style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 12, borderBottomWidth: 1, borderColor: palette.light.border }}>
    <View style={{ width: 52, height: 52, borderRadius: 12, borderWidth: 1, borderColor: palette.light.border, backgroundColor: palette.light.panel, alignItems: "center", justifyContent: "center" }}>
      <Copy kind="h3" mode="light">{event.date.slice(8, 10)}</Copy><Copy kind="label" mode="light" muted>{monthName(event.date.slice(0, 7)).toUpperCase()}</Copy>
    </View>
    <View style={{ flex: 1, gap: 4 }}><Copy kind="title" mode="light" lines={2}>{event.name}</Copy>
      {!!(event.discipline || event.location) && <Copy kind="small" mode="light" muted>{[event.discipline, event.location].filter(Boolean).join(" · ")}</Copy>}
    </View>
  </Pressable>)}</View>;
}
export function CalendarPreview({ events, openCalendar, openEvent, width = 350 }: { events: CalendarEvent[]; openCalendar: (month?: string) => void; openEvent: (id: string) => void; width?: number }) {
  const today = new Date();
  const months = [...new Set(events.map(event => event.date.slice(0, 7)))].slice(0, 3);
  if (!months.length) for (let offset = 0; offset < 3; offset++) {
    const date = new Date(today.getFullYear(), today.getMonth() + offset, 1);
    months.push(`${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`);
  }
  return <View style={{ gap: 20 }}>
    <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}><Copy kind="h3" mode="light">Sporting calendar</Copy><Pressable accessibilityRole="button" accessibilityLabel="More Sporting calendar" onPress={() => openCalendar()}><Copy kind="nav" mode="light">More</Copy></Pressable></View>
    <MonthTabs compact months={months} selected={months[0]} onMonth={openCalendar} all={() => openCalendar()} />
    <View><EventRows events={events.slice(0, 5)} open={openEvent} />
      {Array.from({ length: Math.max(0, 5 - events.length) }, (_, index) => <View key={index} style={{ borderBottomWidth: 1, borderColor: palette.light.border }}><EmptyMedia width={width} ratio={width / 76} rounded={false} /></View>)}
    </View>
  </View>;
}
export function CalendarScreen({ api, month, onMonth, openEvent, footer }: { api: Api; month?: string; onMonth: (month: string) => void; openEvent: (id: string) => void; footer: React.ReactNode }) {
  const selected = month && validMonth(month) ? month : new Date().toISOString().slice(0, 7);
  const resource = usePublicResource(useCallback((signal) => api.request(calendarPath({ month: selected, limit: 100 }), parseCalendar, { signal, auth: "optional" }), [api, selected]));
  const months = Array.from({ length: 12 }, (_, i) => `${selected.slice(0, 4)}-${String(i + 1).padStart(2, "0")}`);
  return <View style={{ padding: 20, gap: 24 }} testID="calendar-screen">
    <Copy kind="nav" mode="light" muted>Sporting calendar</Copy><Copy kind="h1" mode="light">Sporting calendar</Copy>
    <MonthTabs months={months} selected={selected} onMonth={onMonth} />
    <PublicStatus resource={resource} />
    {resource.data && <EventRows events={resource.data} open={openEvent} />}
    {footer}
  </View>;
}
function RelatedEvents({ api, id, width, openEvent, back }: { api: Api; id: string; width: number; openEvent: (id: string) => void; back: () => void }) {
  const resource = usePublicResource(useCallback((signal) => api.request(calendarPath({ upcoming: true, limit: 4 }), parseCalendar, { signal, auth: "optional" }), [api]));
  return <><PublicStatus resource={resource} /><Rail title="Related events" mode="light" more={back} width={width} items={(resource.data ?? []).filter((event) => event.id !== id).slice(0, 3)} render={(item) => {
    const event = item as CalendarEvent; return <Tile title={event.name} label={event.date} uri={event.image} mode="light" width={width} onPress={() => openEvent(event.id)} />;
  }} /></>;
}
export function CalendarEventScreen({ api, id, width, back, openEvent, openLink, footer }: { api: Api; id: string; width: number; back: () => void; openEvent: (id: string) => void; openLink: (href: string) => void; footer: React.ReactNode }) {
  const resource = usePublicResource(useCallback((signal) => api.request(calendarDetailPath(id), (value) => parseEvent(value, id), { signal, auth: "optional" }), [api, id]));
  const event = resource.data;
  return <View style={{ padding: 20, gap: 24 }} testID="calendar-event-screen">
    <Pressable accessibilityRole="button" onPress={back}><Copy kind="nav" mode="light" muted>Sporting calendar</Copy></Pressable>
    <PublicStatus resource={resource} />
    {event && <>
      <Copy kind="h1" mode="light">{event.name}</Copy><Copy kind="small" mode="light">{eventDate(event.date)}</Copy>
      <Picture uri={event.image} ratio={16 / 9} width={width} alt={event.name} />
      {[["Date", event.date], ["Location", event.location], ["Discipline", event.discipline]].filter(([, value]) => value).map(([label, value]) => <View key={label} style={{ gap: 24 }}><Copy kind="label" mode="light">{label.toUpperCase()}</Copy><Copy mode="light">{value}</Copy></View>)}
      {event.link && <Action label="Details" mode="light" onPress={() => openLink(event.link!)} />}
      <RelatedEvents api={api} id={id} width={width} openEvent={openEvent} back={back} />
    </>}
    {footer}
  </View>;
}
