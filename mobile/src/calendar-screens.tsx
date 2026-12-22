import React, { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { ActivityIndicator, Pressable, ScrollView, View } from "react-native";
import { Action, Copy, EmptyMedia, Picture, palette } from "./foundations.tsx";
import { AppError, errorMessage } from "./contracts.ts";
import {
  calendarDetailPath,
  calendarPath,
  eventDate,
  monthName,
  parseCalendar,
  parseEvent,
  validMonth,
  type CalendarEvent,
} from "./public-content.ts";
import { usePublicResource } from "./public-resource.ts";
import type { createTransport } from "./transport.ts";
import { colors } from "./theme.ts";
import { TngoEventsIcon, TngoOfflineSavedIcon, TngoStageGuideIcon } from "./icons/tngo-icons.tsx";
import { eventPacketStore, packetAsEvent } from "./event-packet-storage.ts";

type Api = ReturnType<typeof createTransport>;
/** The site can't be reached or can't answer, so the saved copy is the best there is. */
function isOutage(error: unknown) {
  return !(error instanceof AppError) || ["UNAVAILABLE", "OFFLINE"].includes(error.code);
}
export function PublicStatus({
  resource,
}: {
  resource: { data?: unknown; error?: unknown; retry: () => void };
}) {
  return resource.error ? (
    <View style={{ gap: 16 }}>
      <Copy mode="light">
        {resource.error instanceof AppError
          ? errorMessage[resource.error.code]
          : errorMessage.UNAVAILABLE}
      </Copy>
      <Action label="Retry" mode="light" onPress={resource.retry} />
    </View>
  ) : resource.data === undefined ? (
    <ActivityIndicator accessibilityLabel="Loading" color={colors.accent} />
  ) : null;
}
export function MonthTabs({
  months,
  selected,
  onMonth,
  all,
  compact = false,
}: {
  months: string[];
  selected?: string;
  onMonth: (month: string) => void;
  all?: () => void;
  compact?: boolean;
}) {
  const scroll = useRef<ScrollView>(null);
  useEffect(() => {
    const index = months.indexOf(selected ?? "");
    if (index >= 0) scroll.current?.scrollTo({ x: index * 122, animated: false });
  }, [months, selected]);
  return (
    <ScrollView
      ref={scroll}
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={{ gap: 16 }}
      accessibilityRole="tablist"
    >
      {months.map((month) => (
        <Pressable
          key={month}
          accessibilityRole="tab"
          accessibilityLabel={`${monthName(month, true)} ${month.slice(0, 4)}`}
          accessibilityState={{ selected: selected === month }}
          onPress={() => onMonth(month)}
          style={{ width: compact ? undefined : 106, alignItems: "center", gap: 8 }}
        >
          <Copy kind="nav" mode="light" muted={selected !== month}>
            {monthName(month)}
          </Copy>
          <View
            style={{
              width: 24,
              height: 3,
              borderRadius: 2,
              backgroundColor: selected === month ? colors.accent : "transparent",
            }}
          />
        </Pressable>
      ))}
      {all && (
        <Pressable accessibilityRole="button" onPress={all}>
          <Copy kind="nav" mode="light">
            All
          </Copy>
        </Pressable>
      )}
    </ScrollView>
  );
}
export function EventRows({
  events,
  open,
}: {
  events: CalendarEvent[];
  open: (id: string) => void;
}) {
  return (
    <View>
      {events.map((event) => (
        <Pressable
          key={event.id}
          accessibilityRole="button"
          accessibilityLabel={`${event.name}, ${eventDate(event.date)}`}
          onPress={() => open(event.id)}
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: 12,
            paddingVertical: 12,
            borderBottomWidth: 1,
            borderColor: palette.light.border,
          }}
        >
          <View
            style={{
              width: 52,
              height: 52,
              borderRadius: 12,
              borderWidth: 1,
              borderColor: palette.light.border,
              backgroundColor: palette.light.panel,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            {/* The date badge keeps a light surface even inside the dark Home preview. */}
            <Copy kind="h3" mode="light" style={{ color: palette.light.text }}>
              {event.date.slice(8, 10)}
            </Copy>
            <Copy kind="label" mode="light" muted style={{ color: palette.light.muted }}>
              {monthName(event.date.slice(0, 7)).toUpperCase()}
            </Copy>
          </View>
          <View style={{ flex: 1, gap: 4 }}>
            <Copy kind="title" mode="light" lines={2}>
              {event.name}
            </Copy>
            {!!(event.discipline || event.location) && (
              <Copy kind="small" mode="light" muted>
                {[event.discipline, event.location].filter(Boolean).join(" · ")}
              </Copy>
            )}
          </View>
        </Pressable>
      ))}
    </View>
  );
}
export function CalendarPreview({
  events,
  openCalendar,
  openEvent,
  width = 350,
}: {
  events: CalendarEvent[];
  openCalendar: (month?: string) => void;
  openEvent: (id: string) => void;
  width?: number;
}) {
  const today = new Date();
  const months = [...new Set(events.map((event) => event.date.slice(0, 7)))].slice(0, 3);
  if (!months.length)
    for (let offset = 0; offset < 3; offset++) {
      const date = new Date(today.getFullYear(), today.getMonth() + offset, 1);
      months.push(`${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`);
    }
  return (
    <View style={{ gap: 20 }}>
      <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
        <Copy kind="h3" mode="light">
          Sporting calendar
        </Copy>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="More Sporting calendar"
          onPress={() => openCalendar()}
        >
          <Copy kind="nav" mode="light">
            More
          </Copy>
        </Pressable>
      </View>
      <MonthTabs
        compact
        months={months}
        selected={months[0]}
        onMonth={openCalendar}
        all={() => openCalendar()}
      />
      <View>
        <EventRows events={events.slice(0, 5)} open={openEvent} />
        {Array.from({ length: Math.max(0, 5 - events.length) }, (_, index) => (
          <View key={index} style={{ borderBottomWidth: 1, borderColor: palette.light.border }}>
            <EmptyMedia width={width} ratio={width / 76} rounded={false} />
          </View>
        ))}
      </View>
    </View>
  );
}
function useSavedEvents() {
  const cache = useSyncExternalStore(
    eventPacketStore.subscribe,
    eventPacketStore.snapshot,
    eventPacketStore.snapshot,
  );
  const [error, setError] = useState(false);
  useEffect(() => {
    void eventPacketStore.load().catch(() => setError(true));
  }, []);
  return { cache, error };
}
function CacheStatus({
  offline,
  savedAt,
  persisted,
}: {
  offline: boolean;
  savedAt?: string;
  persisted: boolean;
}) {
  return (
    <View style={{ gap: 8 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
        {persisted && <TngoOfflineSavedIcon size={24} color={palette.light.text} active />}
        <Copy mode="light" style={{ flex: 1 }}>
          {offline ? "Offline copy · may be out of date" : "Up to date"}
        </Copy>
      </View>
      {savedAt && (
        <Copy kind="small" mode="light">
          {offline ? "Saved" : "Updated"}: {new Date(savedAt).toLocaleString()}
        </Copy>
      )}
      {!persisted && <Copy mode="light">Could not save an offline copy on this device.</Copy>}
      <Copy kind="small" mode="light">
        Confirm changes with the organizer. Saved information is not a live safety service.
      </Copy>
    </View>
  );
}
export function CalendarScreen({
  api,
  month,
  onMonth,
  openEvent,
  footer,
}: {
  api: Api;
  month?: string;
  onMonth: (month: string) => void;
  openEvent: (id: string) => void;
  footer: React.ReactNode;
}) {
  const chosen = month && validMonth(month) ? month : undefined;
  // With no month chosen, open on the month of the next event instead of an empty page.
  const next = usePublicResource(
    useCallback(
      async (signal: AbortSignal) =>
        chosen
          ? []
          : api.request(calendarPath({ limit: 1, upcoming: true }), parseCalendar, {
              signal,
              auth: "optional",
            }),
      [api, chosen],
    ),
  );
  const selected =
    chosen ?? next.data?.[0]?.date.slice(0, 7) ?? new Date().toISOString().slice(0, 7);
  const [tab, setTab] = useState<"All" | "My Events" | "Series">("All");
  const saved = useSavedEvents();
  const resource = usePublicResource(
    useCallback(
      async (signal: AbortSignal) => {
        const revision = eventPacketStore.revision();
        try {
          const events = await api.request(
            calendarPath({ month: selected, limit: 100 }),
            parseCalendar,
            { signal, auth: "optional" },
          );
          if (signal.aborted) throw new AppError("CANCELLED");
          const savedAt = await eventPacketStore
            .put(events, revision, selected)
            .catch(() => undefined);
          return {
            events,
            savedAt: savedAt ?? new Date().toISOString(),
            persisted: !!savedAt,
            offline: false,
          };
        } catch (error) {
          if (signal.aborted || !isOutage(error)) throw error;
          const cached = await eventPacketStore.month(selected);
          if (!cached) throw error;
          return {
            events: cached.events.map(packetAsEvent),
            savedAt: cached.savedAt,
            persisted: true,
            offline: true,
          };
        }
      },
      [api, selected],
    ),
  );
  const months = Array.from(
    { length: 12 },
    (_, i) => `${selected.slice(0, 4)}-${String(i + 1).padStart(2, "0")}`,
  );
  const cachedMonth = saved.cache.months[selected];
  const data =
    resource.data ??
    (!resource.error && cachedMonth
      ? {
          events: cachedMonth.ids.map((id) => packetAsEvent(saved.cache.packets[id])),
          savedAt: cachedMonth.savedAt,
          persisted: true,
          offline: true,
        }
      : undefined);
  const myEvents = saved.cache.saved
    .map((id) => packetAsEvent(saved.cache.packets[id]))
    .sort((a, b) => a.date.localeCompare(b.date));
  return (
    <View
      style={{ padding: 20, gap: 24, backgroundColor: palette.light.page }}
      testID="calendar-screen"
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
        <TngoEventsIcon size={32} color={palette.light.text} />
        <Copy kind="h1" mode="light" style={{ flex: 1 }}>
          Events
        </Copy>
      </View>
      <View accessibilityRole="tablist" style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        {(["All", "My Events", "Series"] as const).map((value) => (
          <Pressable
            key={value}
            accessibilityRole="tab"
            accessibilityState={{ selected: tab === value }}
            onPress={() => setTab(value)}
            style={{
              padding: 14,
              minHeight: 48,
              borderRadius: 12,
              borderWidth: 2,
              borderColor: palette.light.text,
              backgroundColor: tab === value ? colors.accent : palette.light.panel,
            }}
          >
            <Copy kind="nav" mode="light">
              {value}
            </Copy>
          </Pressable>
        ))}
      </View>
      {tab === "All" && (
        <>
          <MonthTabs months={months} selected={selected} onMonth={onMonth} />
          <Action label="Refresh events" mode="light" secondary onPress={resource.retry} />
          <PublicStatus resource={resource} />
          {data && (
            <>
              <CacheStatus {...data} />
              <EventRows events={data.events} open={openEvent} />
              {data.events.length === 0 && (
                <Copy mode="light">No events listed for this month.</Copy>
              )}
            </>
          )}
        </>
      )}
      {tab === "My Events" && (
        <>
          <Copy mode="light">
            Saved on this device. Saving an event does not register you with its organizer.
          </Copy>
          {saved.error && <Copy mode="light">Saved events could not be loaded.</Copy>}
          <EventRows events={myEvents} open={openEvent} />
          {!myEvents.length && (
            <Copy mode="light">No saved events yet. Open an event to save it here.</Copy>
          )}
        </>
      )}
      {tab === "Series" && <Series api={api} open={openEvent} />}
      {footer}
    </View>
  );
}
/** Every listed event under the club or series that runs it. */
export function groupBySeries(events: CalendarEvent[]) {
  const groups = new Map<string, CalendarEvent[]>();
  for (const event of events) {
    if (!event.organizer) continue;
    groups.set(event.organizer, [...(groups.get(event.organizer) ?? []), event]);
  }
  return [...groups].sort(([a], [b]) => a.localeCompare(b));
}
function Series({ api, open }: { api: Api; open: (id: string) => void }) {
  const [shown, setShown] = useState<string>();
  const resource = usePublicResource(
    useCallback(
      (signal: AbortSignal) =>
        api.request(calendarPath({ limit: 100 }), parseCalendar, { signal, auth: "optional" }),
      [api],
    ),
  );
  const groups = groupBySeries(resource.data ?? []);
  return (
    <View style={{ gap: 8 }} testID="calendar-series">
      <PublicStatus resource={resource} />
      {groups.map(([name, events]) => (
        <View key={name}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${name}, ${events.length} ${events.length === 1 ? "event" : "events"}`}
            accessibilityState={{ expanded: shown === name }}
            onPress={() => setShown(shown === name ? undefined : name)}
            style={{ minHeight: 64, flexDirection: "row", alignItems: "center", gap: 12 }}
          >
            <View style={{ flex: 1, gap: 4 }}>
              <Copy kind="title" mode="light">
                {name}
              </Copy>
              <Copy kind="small" mode="light" muted>
                {`${events.length} ${events.length === 1 ? "event" : "events"}`}
              </Copy>
            </View>
            <Copy kind="nav" mode="light">
              {shown === name ? "Close" : "Open"}
            </Copy>
          </Pressable>
          {shown === name && <EventRows events={events} open={open} />}
        </View>
      ))}
      {resource.data && !groups.length && <Copy mode="light">No series are listed yet.</Copy>}
    </View>
  );
}
export function CalendarEventScreen({
  api,
  id,
  width,
  back,
  openEvent: _openEvent,
  openLink,
  footer,
}: {
  api: Api;
  id: string;
  width: number;
  back: () => void;
  openEvent: (id: string) => void;
  openLink: (href: string) => void;
  footer: React.ReactNode;
}) {
  // Key isolates state when navigation replaces an event in the same screen instance.
  return (
    <EventDetail
      key={id}
      api={api}
      id={id}
      width={width}
      back={back}
      openLink={openLink}
      footer={footer}
    />
  );
}
function EventDetail({
  api,
  id,
  width,
  back,
  openLink,
  footer,
}: {
  api: Api;
  id: string;
  width: number;
  back: () => void;
  openLink: (href: string) => void;
  footer: React.ReactNode;
}) {
  const saved = useSavedEvents();
  const [saving, setSaving] = useState(false),
    [saveError, setSaveError] = useState(false);
  const busy = useRef(false);
  const resource = usePublicResource(
    useCallback(
      async (signal: AbortSignal) => {
        const revision = eventPacketStore.revision();
        try {
          const event = await api.request(
            calendarDetailPath(id),
            (value) => parseEvent(value, id),
            { signal, auth: "optional" },
          );
          if (signal.aborted) throw new AppError("CANCELLED");
          const savedAt = await eventPacketStore.put([event], revision).catch(() => undefined);
          return {
            event,
            savedAt: savedAt ?? new Date().toISOString(),
            persisted: !!savedAt,
            offline: false,
          };
        } catch (error) {
          if (!signal.aborted && error instanceof AppError && error.code === "NOT_FOUND")
            await eventPacketStore.forget(id).catch(() => {});
          if (signal.aborted || !isOutage(error)) throw error;
          const cached = await eventPacketStore.get(id);
          if (!cached) throw error;
          return {
            event: packetAsEvent(cached),
            savedAt: cached.savedAt,
            persisted: true,
            offline: true,
          };
        }
      },
      [api, id],
    ),
  );
  // Show the saved copy immediately, even while a network request is timing out.
  const cached = saved.cache.packets[id];
  const data =
    resource.data ??
    (!resource.error && cached
      ? {
          event: packetAsEvent(cached),
          savedAt: cached.savedAt,
          persisted: true,
          offline: true,
        }
      : undefined);
  const event = data?.event,
    isSaved = saved.cache.saved.includes(id);
  const toggleSaved = async () => {
    if (busy.current) return;
    busy.current = true;
    setSaving(true);
    setSaveError(false);
    try {
      await eventPacketStore.save(id, !isSaved);
    } catch {
      setSaveError(true);
    } finally {
      busy.current = false;
      setSaving(false);
    }
  };
  return (
    <View
      style={{ padding: 20, gap: 24, backgroundColor: palette.light.page }}
      testID="calendar-event-screen"
    >
      <Action label="Back to Events" mode="light" secondary onPress={back} />
      <Action label="Refresh event" mode="light" secondary onPress={resource.retry} />
      <PublicStatus resource={resource} />
      {event && data && (
        <>
          <View style={{ padding: 20, backgroundColor: "#0E1012", borderRadius: 12 }}>
            <Copy kind="h1" style={{ color: "#FFFFFF" }}>
              {event.name}
            </Copy>
          </View>
          <CacheStatus {...data} />
          <Picture uri={event.image} ratio={16 / 9} width={width} alt={event.name} />
          <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
            <TngoStageGuideIcon size={24} color={palette.light.text} />
            <Copy kind="h3" mode="light" style={{ flex: 1 }}>
              Schedule
            </Copy>
          </View>
          <Copy mode="light">{event.dates || eventDate(event.date)}</Copy>
          {!!(event.discipline || event.level) && (
            <Copy mode="light">{[event.discipline, event.level].filter(Boolean).join(" · ")}</Copy>
          )}
          {!!event.organizer && (
            <>
              <Copy kind="h3" mode="light">
                Organizer
              </Copy>
              <Copy mode="light">{event.organizer}</Copy>
            </>
          )}
          <Copy kind="h3" mode="light">
            Venue
          </Copy>
          <Copy mode="light">{event.location || "The organizer has not listed a venue."}</Copy>
          <Action
            label={isSaved ? "Remove from My Events" : "Save to My Events"}
            mode="light"
            disabled={saving || !data.persisted}
            onPress={() => void toggleSaved()}
          />
          <Copy mode="light">
            {isSaved ? "Saved on this device. " : ""}Saving does not register you with the
            organizer.
          </Copy>
          {saveError && <Copy mode="light">Could not update My Events. Please try again.</Copy>}
          <Copy kind="h3" mode="light">
            Before you travel
          </Copy>
          <Copy mode="light">
            Check-in times, safety notices and weather changes come from the organizer. Check with
            them before you leave.
          </Copy>
          {event.link && (
            <Action label="Organizer details" mode="light" onPress={() => openLink(event.link!)} />
          )}
        </>
      )}
      {footer}
    </View>
  );
}
