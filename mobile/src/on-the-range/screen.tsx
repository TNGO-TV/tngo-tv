import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  AppState,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  Platform,
  Alert,
  Image,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import Svg, { Circle, Line, Rect, Text as SvgText } from "react-native-svg";
import { useAudioPlayer, setAudioModeAsync } from "expo-audio";
import startCue from "../../assets/on-the-range/start.wav";
import endCue from "../../assets/on-the-range/end.wav";
import * as Crypto from "expo-crypto";
import * as Sharing from "expo-sharing";
import * as ImagePicker from "expo-image-picker";
import { useVideoPlayer, VideoView } from "expo-video";
import {
  rangeTiers,
  targetSheets,
  targetPath,
  planTotals,
  type Drill,
  type RangeTier,
} from "../../../lib/domain/on-the-range/pack.ts";
import {
  calculateRecord,
  emptyInput,
  bestResults,
  type ScoreInput,
  type RangeRecord,
} from "../../../lib/domain/on-the-range/records.ts";
import {
  parDuration,
  parReading,
  proceduralTimeline,
  type TimerReading,
} from "../../../lib/domain/on-the-range/timer.ts";
import {
  readSavedPack,
  downloadPack,
  removePack,
  materializeAsset,
  readJournal,
  updateJournal,
  newJournal,
  type SavedPack,
  type Journal,
} from "./storage.ts";
type Page = "Range" | "Library" | "Targets" | "Logbook" | "More";
type Sheet =
  | "score"
  | "scanner"
  | "safety"
  | "offline"
  | "gear"
  | "academy"
  | "standards"
  | "show"
  | "progressions"
  | "devices"
  | "publication"
  | null;
const palette = (sun: boolean) =>
  sun
    ? {
        bg: "#F5F5F2",
        surface: "#FFFFFF",
        well: "#EAEAE4",
        line: "#C7C7BE",
        ink: "#0D0F12",
        secondary: "#4B525C",
        signal: "#0D0F12",
        button: "#FFFFFF",
        brass: "#9A6F1A",
      }
    : {
        bg: "#0A0C0F",
        surface: "#12161B",
        well: "#1A2028",
        line: "#27303C",
        ink: "#F4F6F8",
        secondary: "#98A4B3",
        signal: "#C6F135",
        button: "#0A0C0F",
        brass: "#D4A63B",
      };
const nice = (s: string) => s.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());
const dist = (d: Drill) =>
  d.distance_ft
    ? `${d.distance_ft} ft`
    : `${Array.isArray(d.distance_yds) ? d.distance_yds.join("–") : (d.distance_yds ?? "—")} yd`;
const initialRead: TimerReading = { phase: "standby", rep: 1, elapsed: 0, remaining: 0 };
function Clip({ uri }: { uri: string }) {
  const player = useVideoPlayer(uri, (p) => {
    p.loop = true;
    p.muted = true;
  });
  return (
    <VideoView
      player={player}
      nativeControls
      style={{ width: "100%", aspectRatio: 9 / 16, backgroundColor: "#000" }}
    />
  );
}
function RangeButton({
  label,
  action,
  opts = {},
  p,
  sun,
}: {
  label: string;
  action: () => void;
  opts?: { selected?: boolean; primary?: boolean; disabled?: boolean; key?: string };
  p: ReturnType<typeof palette>;
  sun: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: !!opts.selected, disabled: !!opts.disabled }}
      disabled={opts.disabled}
      onPress={action}
      style={{
        minHeight: 56,
        flexShrink: 1,
        paddingHorizontal: 12,
        paddingVertical: 9,
        justifyContent: "center",
        backgroundColor: opts.primary ? p.signal : opts.selected ? p.well : p.surface,
        borderWidth: 1,
        borderColor: opts.selected ? p.signal : p.line,
        opacity: opts.disabled ? 0.45 : 1,
        borderLeftWidth: sun && opts.primary ? 4 : 1,
        borderLeftColor: sun && opts.primary ? "#C6F135" : opts.selected ? p.signal : p.line,
      }}
    >
      <Text
        style={{
          color: opts.primary ? p.button : p.ink,
          fontFamily: "BarlowBold",
          fontSize: 16,
          textAlign: "center",
        }}
      >
        {label}
      </Text>
    </Pressable>
  );
}

export function OnTheRangeScreen({
  accountId,
  initialId,
  onClose,
  onSignIn,
}: {
  accountId?: string;
  initialId?: string;
  onClose: () => void;
  onSignIn: () => void;
}) {
  const [pack, setPack] = useState<SavedPack | null>(null),
    [journal, setJournal] = useState<Journal>(newJournal),
    [journalReady, setJournalReady] = useState(!accountId),
    [loading, setLoading] = useState(true),
    [error, setError] = useState(""),
    [download, setDownload] = useState("");
  const [page, setPage] = useState<Page>("Library"),
    [sheet, setSheet] = useState<Sheet>(null),
    [active, setActive] = useState(initialId ?? ""),
    [sun, setSun] = useState(false),
    [track, setTrack] = useState(
      initialId === "LOOP-PST" || initialId === "DRYFIRE" ? "dry_fire" : "all",
    ),
    [platform, setPlatform] = useState("all"),
    [env, setEnv] = useState("all"),
    [budgetFilter, setBudgetFilter] = useState("all"),
    [typeFilter, setTypeFilter] = useState("all"),
    [query, setQuery] = useState("");
  const [tier, setTier] = useState<RangeTier>("bronze"),
    [concealed, setConcealed] = useState(false),
    [ack, setAck] = useState(false),
    [running, setRunning] = useState(false),
    [reading, setReading] = useState(initialRead),
    [mode, setMode] = useState<"par" | "ghost">("par"),
    [ghostElapsed, setGhostElapsed] = useState(0),
    [audio, setAudio] = useState(true),
    [input, setInput] = useState<ScoreInput | null>(null),
    [planBudget, setPlanBudget] = useState(50),
    [planDuration, setPlanDuration] = useState(30),
    [gearLabel, setGearLabel] = useState(""),
    [gearPlatform, setGearPlatform] = useState("pistol"),
    [gearId, setGearId] = useState<string | null>(null),
    [clipUri, setClipUri] = useState("");
  const [photo, setPhoto] = useState<{ uri: string; width: number; height: number } | null>(null);
  const [pins, setPins] = useState<{ x: number; y: number }[]>([]);
  const [photoLayout, setPhotoLayout] = useState({ width: 1, height: 1 });
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false),
    alive = useRef(true),
    abort = useRef<AbortController | null>(null),
    started = useRef(0),
    phaseRef = useRef(""),
    ghostCue = useRef(-1);
  const startSound = useAudioPlayer(startCue);
  const endSound = useAudioPlayer(endCue);
  const p = palette(sun),
    catalog = pack?.catalog,
    drills = catalog?.drills ?? [],
    drill = drills.find((d) => d.id === active),
    par = drill ? parDuration(drill, tier, concealed) : null;
  const run = useMemo(() => (drill ? proceduralTimeline(drill, tier) : null), [drill, tier]);
  const ghostTimes = useMemo(() => run?.events ?? [], [run]);
  const best = bestResults(journal.records);
  const totals = planTotals(drills, journal.plan);
  const safeError = (e: unknown) =>
    e instanceof Error ? e.message : "Unable to complete the request.";
  useEffect(() => {
    alive.current = true;
    void readSavedPack()
      .then((v) => {
        if (alive.current) {
          setPack(v);
          if (initialId && v?.catalog.drills.some((d) => d.id === initialId)) setPage("Range");
        }
      })
      .catch(() => {
        if (alive.current) setError("Offline pack could not be opened.");
      })
      .finally(() => {
        if (alive.current) setLoading(false);
      });
    return () => {
      alive.current = false;
      abort.current?.abort();
    };
  }, [initialId]);
  useEffect(() => {
    let live = true;
    if (accountId)
      void readJournal(accountId)
        .then((j) => {
          if (live) {
            setJournal(j);
            setSun(j.sun);
            setJournalReady(true);
          }
        })
        .catch(() => {
          if (live) setError("Your local journal is unavailable.");
        });
    return () => {
      live = false;
    };
  }, [accountId]);
  useEffect(() => {
    const sub = AppState.addEventListener("change", (s) => {
      if (s !== "active") {
        setRunning(false);
        setAck(false);
        setReading(initialRead);
        setGhostElapsed(0);
      }
    });
    return () => sub.remove();
  }, []);
  useEffect(() => {
    if (!running || !drill) return;
    const timer = setInterval(() => {
      const ms = performance.now() - started.current;
      if (mode === "ghost") {
        const elapsed = ms / 1000;
        setGhostElapsed(Math.min(elapsed, run?.duration ?? 0));
        const cue = ghostTimes.filter((t) => t <= elapsed).length - 1;
        if (cue > ghostCue.current) {
          ghostCue.current = cue;
          if (audio)
            void startSound
              .seekTo(0)
              .then(() => startSound.play())
              .catch(() => setError("Audio cue unavailable."));
        }
        if (elapsed >= (run?.duration ?? 0)) setRunning(false);
        return;
      }
      if (!par) {
        setRunning(false);
        return;
      }
      const next = parReading(ms, par, drill.reps ?? 1, (drill.reset_sec ?? 0) * 1000);
      setReading(next);
      const phase = next.phase + next.rep;
      if (phase !== phaseRef.current) {
        phaseRef.current = phase;
        if (
          audio &&
          (next.phase === "active" || next.phase === "reset" || next.phase === "complete")
        ) {
          const sound = next.phase === "active" ? startSound : endSound;
          void sound
            .seekTo(0)
            .then(() => sound.play())
            .catch(() => setError("Audio cue unavailable."));
        }
      }
      if (next.phase === "complete") {
        setRunning(false);
        setAck(false);
      }
    }, 25);
    return () => clearInterval(timer);
  }, [running, mode, drill, par, tier, audio, run, ghostTimes, startSound, endSound]); // deadline calculation does not depend on screen refresh rate
  function reset() {
    setRunning(false);
    setAck(false);
    setReading(initialRead);
    setGhostElapsed(0);
    phaseRef.current = "";
    ghostCue.current = -1;
  }
  function navigate(next: Page) {
    reset();
    setPage(next);
    setSheet(null);
    setError("");
  }
  function openDrill(id: string) {
    reset();
    setActive(id);
    setTier("bronze");
    setConcealed(false);
    setInput(null);
    setPage("Range");
    setSheet(null);
    setMode("par");
    setError("");
  }
  async function persist(change: (j: Journal) => Journal) {
    if (!accountId) {
      setJournal(change(journal));
      return true;
    }
    if (!journalReady) {
      setError("Journal not ready.");
      return false;
    }
    try {
      const j = await updateJournal(accountId, change);
      if (alive.current) setJournal(j);
      return true;
    } catch {
      if (alive.current) setError("Could not save the local journal.");
      return false;
    }
  }
  async function savePack() {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setError("");
    const controller = new AbortController();
    abort.current = controller;
    try {
      const result = await downloadPack((n, total) => {
        if (alive.current) setDownload(`${n} / ${total} files`);
      }, controller.signal);
      if (!alive.current) return;
      setPack(result);
      setDownload("Saved on this device");
      if (initialId && result.catalog.drills.some((d) => d.id === initialId)) openDrill(initialId);
    } catch (e) {
      if (alive.current) setError(safeError(e));
    } finally {
      busyRef.current = false;
      if (alive.current) setBusy(false);
    }
  }
  async function begin(confirmed = false) {
    if (!drill) return;
    if (drill.track === "dry_fire" && !confirmed) {
      setAck(false);
      setSheet("safety");
      return;
    }
    if (mode === "par" && !par) {
      setError("No par interval is specified for this module. Use manual logging.");
      return;
    }
    if (mode === "ghost" && !run) {
      setError("No procedural run has been supplied.");
      return;
    }
    setSheet(null);
    setError("");
    setGhostElapsed(0);
    setReading(initialRead);
    ghostCue.current = -1;
    phaseRef.current = "";
    if (audio) {
      try {
        await setAudioModeAsync({
          playsInSilentMode: true,
          interruptionMode: "doNotMix",
          shouldPlayInBackground: false,
        });
      } catch {
        setError("Audio unavailable. Turn audio off or retry.");
        return;
      }
    }
    if (!alive.current || (AppState.currentState !== null && AppState.currentState !== "active"))
      return;
    started.current = performance.now();
    setRunning(true);
  }
  function addPlan(id: string) {
    const exists = journal.plan.includes(id),
      next = exists ? journal.plan.filter((x) => x !== id) : [...journal.plan, id];
    const t = planTotals(drills, next);
    if (!exists && (t.rounds > planBudget || t.minutes > planDuration)) {
      setError("This module exceeds the selected plan budget or duration.");
      return;
    }
    void persist((j) => ({ ...j, plan: next }));
  }
  function openScore() {
    if (!drill) return;
    if (!accountId) {
      onSignIn();
      return;
    }
    reset();
    setInput({ ...emptyInput(drill, tier), concealed });
    setSheet("score");
  }
  async function selectPhoto(camera: boolean) {
    try {
      if (camera) {
        const permission = await ImagePicker.requestCameraPermissionsAsync();
        if (!permission.granted) {
          setError("Camera permission not granted. Choose a photo instead.");
          return;
        }
      }
      const result = camera
        ? await ImagePicker.launchCameraAsync({ mediaTypes: ["images"], quality: 0.8 })
        : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 0.8 });
      if (!result.canceled && result.assets[0] && alive.current) {
        const asset = result.assets[0];
        if (asset.width < 1 || asset.height < 1 || asset.width > 12000 || asset.height > 12000) {
          setError("Image dimensions are not supported.");
          return;
        }
        setPhoto({ uri: asset.uri, width: asset.width, height: asset.height });
        setPins([]);
        setError("");
      }
    } catch {
      setError("Unable to open the selected photo.");
    }
  }
  async function saveScore() {
    if (!drill || !input || !accountId || busyRef.current) return;
    let result;
    try {
      result = calculateRecord(drill, input);
    } catch (e) {
      setError(safeError(e));
      return;
    }
    busyRef.current = true;
    setBusy(true);
    try {
      const item: RangeRecord = {
        id: Crypto.randomUUID(),
        drillId: drill.id,
        drillVersion: drill.version,
        createdAt: new Date().toISOString(),
        gearId,
        source: "manual_entry",
        input,
        result,
      };
      if (await persist((j) => ({ ...j, records: [item, ...j.records] }))) {
        setSheet(null);
        setPage("Logbook");
        setInput(null);
        setError("");
      }
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }
  async function sharePdf(stem: string) {
    if (!pack || busyRef.current) return;
    const path = targetPath(pack.manifest, stem, "pdf");
    if (!path) {
      setError("PDF not in the saved pack.");
      return;
    }
    busyRef.current = true;
    setBusy(true);
    try {
      if (!(await Sharing.isAvailableAsync()))
        throw new Error("File sharing is unavailable on this device.");
      const file = await materializeAsset(path, pack);
      try {
        await Sharing.shareAsync(file.uri, {
          mimeType: "application/pdf",
          UTI: "com.adobe.pdf",
          dialogTitle: "Print at 100% actual size",
        });
      } finally {
        if (file.exists) file.delete();
      }
    } catch (e) {
      setError(safeError(e));
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }
  const text = (v: React.ReactNode, kind: "body" | "small" | "title" | "clock" = "body") => (
    <Text
      style={{
        color: kind === "small" ? p.secondary : p.ink,
        fontFamily: kind === "title" ? "BarlowBold" : "Barlow",
        fontSize: kind === "clock" ? 48 : kind === "title" ? 27 : kind === "small" ? 13 : 17,
        fontVariant: kind === "clock" ? ["tabular-nums"] : undefined,
      }}
    >
      {v}
    </Text>
  );
  const panel = (content: React.ReactNode) => (
    <View
      style={{
        backgroundColor: p.surface,
        borderColor: p.line,
        borderWidth: 1,
        padding: 12,
        gap: 10,
      }}
    >
      {content}
    </View>
  );
  const heading = (v: string) => (
    <Text style={{ color: p.secondary, fontFamily: "BarlowBold", fontSize: 14, letterSpacing: 1 }}>
      {v.toUpperCase()}
    </Text>
  );
  const field = (
    value: string,
    change: (s: string) => void,
    placeholder: string,
    numeric = false,
  ) => (
    <TextInput
      accessibilityLabel={placeholder}
      value={value}
      onChangeText={change}
      placeholder={placeholder}
      placeholderTextColor={p.secondary}
      keyboardType={numeric ? "decimal-pad" : "default"}
      maxLength={numeric ? 10 : 80}
      style={{
        color: p.ink,
        borderColor: p.line,
        borderWidth: 1,
        minHeight: 56,
        backgroundColor: p.well,
        padding: 12,
        fontFamily: "Barlow",
        fontSize: 17,
      }}
    />
  );
  const filter = (
    label: string,
    values: string[],
    value: string,
    onChange: (s: string) => void,
  ) => (
    <View style={{ gap: 5 }}>
      {heading(label)}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: 6 }}
      >
        {["all", ...values].map((v) => (
          <RangeButton
            key={v}
            p={p}
            sun={sun}
            label={v === "all" ? "Any" : nice(v)}
            action={() => onChange(v)}
            opts={{
              selected: v === value,
              key: v,
            }}
          />
        ))}
      </ScrollView>
    </View>
  );
  const numberField = (label: string, key: "time" | "points" | "hits" | "rounds", step = 1) =>
    input && (
      <View style={styles.row}>
        {text(label)}
        <View style={styles.row}>
          {
            <RangeButton
              key={"−"}
              p={p}
              sun={sun}
              label={"−"}
              action={() =>
                setInput({
                  ...input,
                  [key]: Math.max(0, Math.round((input[key] - step) * 100) / 100),
                })
              }
            />
          }
          {field(
            String(input[key]),
            (v) => {
              const n = Number(v);
              if (v === "" || Number.isFinite(n)) setInput({ ...input, [key]: Math.max(0, n) });
            },
            label,
            true,
          )}
          {
            <RangeButton
              key={"+"}
              p={p}
              sun={sun}
              label={"+"}
              action={() =>
                setInput({ ...input, [key]: Math.round((input[key] + step) * 100) / 100 })
              }
            />
          }
        </View>
      </View>
    );
  const penalty = (key: string) =>
    input && (
      <View key={key} style={styles.row}>
        {text(nice(key))}
        <View style={styles.row}>
          {
            <RangeButton
              key={"−"}
              p={p}
              sun={sun}
              label={"−"}
              action={() =>
                setInput({
                  ...input,
                  penalties: {
                    ...input.penalties,
                    [key]: Math.max(0, (input.penalties[key] ?? 0) - 1),
                  },
                })
              }
            />
          }
          {text(input.penalties[key] ?? 0)}
          {
            <RangeButton
              key={"+"}
              p={p}
              sun={sun}
              label={"+"}
              action={() =>
                setInput({
                  ...input,
                  penalties: { ...input.penalties, [key]: (input.penalties[key] ?? 0) + 1 },
                })
              }
            />
          }
        </View>
      </View>
    );
  const confirm = (label: string, checked: boolean, onChange: () => void) => (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked }}
      onPress={onChange}
      style={{ minHeight: 56, flexDirection: "row", alignItems: "center", gap: 12 }}
    >
      <Text style={{ color: p.signal, fontSize: 25 }}>{checked ? "☑" : "☐"}</Text>
      <View style={{ flex: 1 }}>{text(label)}</View>
    </Pressable>
  );
  const groups = (group: "standards" | "weekly_drops" | "progressions") => {
    const rows = catalog?.[group] ?? [];
    return rows.length
      ? rows.map((g) => (
          <View key={g.id}>
            {panel(
              <>
                {text(g.title, "title")}
                {g.drill_ids.map((id) => (
                  <RangeButton
                    key={id}
                    p={p}
                    sun={sun}
                    label={drills.find((d) => d.id === id)?.name ?? id}
                    action={() => openDrill(id)}
                    opts={{
                      key: id,
                    }}
                  />
                ))}
              </>,
            )}
          </View>
        ))
      : panel(text("No published entries yet."));
  };
  if (Platform.OS === "web")
    return (
      <SafeAreaView style={{ flex: 1, padding: 20, backgroundColor: p.bg, gap: 15 }}>
        {text("On The Range", "title")}
        {text("Open the installed TNGO app to use the offline pack and local journal.")}
        {<RangeButton key={"Back"} p={p} sun={sun} label={"Back"} action={onClose} />}
      </SafeAreaView>
    );
  const visible = drills.filter(
    (d) =>
      (track === "all" || d.track === track) &&
      (platform === "all" || d.platform === platform) &&
      (env === "all" || d.environments.includes(env)) &&
      (budgetFilter === "all" ||
        (budgetFilter === "0" && d.round_count === 0) ||
        (budgetFilter === "25" && d.round_count > 0 && d.round_count <= 25) ||
        (budgetFilter === "50" && d.round_count > 25 && d.round_count <= 50) ||
        (budgetFilter === "100" && d.round_count >= 100)) &&
      (typeFilter === "all" ||
        (typeFilter === "printable" &&
          catalog?.target_templates[d.target_template_id]?.printable_pdf) ||
        d.target_template_id.includes(typeFilter)) &&
      `${d.id} ${d.name}`.toLowerCase().includes(query.toLowerCase()),
  );
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: p.bg }} edges={["top", "bottom"]}>
      <View style={{ ...styles.row, padding: 10, borderBottomWidth: 1, borderColor: p.line }}>
        {<RangeButton key={"‹ TNGO"} p={p} sun={sun} label={"‹ TNGO"} action={onClose} />}
        <Text style={{ color: p.ink, fontFamily: "BarlowBold", fontSize: 19 }}>ON THE RANGE</Text>
        {
          <RangeButton
            key={sun ? "DARK" : "SUN"}
            p={p}
            sun={sun}
            label={sun ? "DARK" : "SUN"}
            action={() => {
              setSun(!sun);
              void persist((j) => ({ ...j, sun: !sun }));
            }}
          />
        }
      </View>
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ padding: 12, gap: 12 }}
        keyboardShouldPersistTaps="handled"
      >
        {error
          ? panel(
              <>
                {text(error)}
                {
                  <RangeButton
                    key={"Dismiss"}
                    p={p}
                    sun={sun}
                    label={"Dismiss"}
                    action={() => setError("")}
                  />
                }
              </>,
            )
          : null}
        {loading ? (
          <ActivityIndicator color={p.signal} />
        ) : !pack ? (
          <>
            {text("RANGE PACK", "title")}
            {text(
              "Download the library and printable resources once. They remain available without connectivity.",
            )}
            {
              <RangeButton
                key={busy ? download || "Downloading…" : "SAVE RANGE PACK OFFLINE"}
                p={p}
                sun={sun}
                label={busy ? download || "Downloading…" : "SAVE RANGE PACK OFFLINE"}
                action={() => void savePack()}
                opts={{ primary: true, disabled: busy }}
              />
            }
            {busy && (
              <RangeButton
                key={"Cancel download"}
                p={p}
                sun={sun}
                label={"Cancel download"}
                action={() => abort.current?.abort()}
              />
            )}
          </>
        ) : sheet ? (
          <>
            {
              <RangeButton
                key={"‹ Back"}
                p={p}
                sun={sun}
                label={"‹ Back"}
                action={() => {
                  setSheet(null);
                  setError("");
                  setClipUri("");
                  setPhoto(null);
                  setPins([]);
                }}
              />
            }
            {sheet === "offline" && (
              <>
                {text("OFFLINE RANGE PACK", "title")}
                {panel(
                  <>
                    {text(`Version ${pack.manifest.version}`)}
                    {text(
                      `${pack.catalog.drills.length} modules • ${pack.manifest.assets.length} verified files`,
                      "small",
                    )}
                    {text(`Saved ${new Date(pack.savedAt).toLocaleDateString()}`, "small")}
                  </>,
                )}
                {
                  <RangeButton
                    key={busy ? download : "CHECK FOR UPDATE"}
                    p={p}
                    sun={sun}
                    label={busy ? download : "CHECK FOR UPDATE"}
                    action={() => void savePack()}
                    opts={{
                      primary: true,
                      disabled: busy,
                    }}
                  />
                }
                {
                  <RangeButton
                    key={"REMOVE PACK"}
                    p={p}
                    sun={sun}
                    label={"REMOVE PACK"}
                    action={() =>
                      Alert.alert("Remove range pack?", "Your private journal is kept.", [
                        { text: "Cancel" },
                        {
                          text: "Remove",
                          onPress: () => {
                            void removePack()
                              .then(() => {
                                setPack(null);
                                setSheet(null);
                                reset();
                              })
                              .catch(() => setError("Could not remove the pack."));
                          },
                        },
                      ])
                    }
                    opts={{ disabled: busy }}
                  />
                }
              </>
            )}
            {sheet === "safety" && (
              <>
                {text("SAFETY CHECK", "title")}
                {panel(
                  <>
                    {text("Confirm a clear practice area.")}
                    {text(
                      "Verify the firearm is cleared, magazine well empty, and zero live ammunition present in the session space.",
                    )}
                  </>,
                )}
                {confirm("I confirm the safety checks are complete.", ack, () => setAck(!ack))}
                {
                  <RangeButton
                    key={"CONTINUE TO TIMER"}
                    p={p}
                    sun={sun}
                    label={"CONTINUE TO TIMER"}
                    action={() => void begin(true)}
                    opts={{
                      primary: true,
                      disabled: !ack,
                    }}
                  />
                }
              </>
            )}
            {sheet === "scanner" && (
              <>
                {text("TARGET PHOTO REVIEW", "title")}
                {text(
                  "Review the selected photo locally. Automatic impact recognition and calibrated scoring are not enabled.",
                  "small",
                )}
                <View style={styles.wrap}>
                  <RangeButton
                    p={p}
                    sun={sun}
                    label="TAKE PHOTO"
                    action={() => void selectPhoto(true)}
                    opts={{ primary: true }}
                  />
                  <RangeButton
                    p={p}
                    sun={sun}
                    label="CHOOSE PHOTO"
                    action={() => void selectPhoto(false)}
                  />
                </View>
                {photo && (
                  <>
                    <Pressable
                      accessibilityLabel="Target photo, tap to add a manual mark"
                      onLayout={(e) => setPhotoLayout(e.nativeEvent.layout)}
                      onPress={(e) => {
                        const { locationX, locationY } = e.nativeEvent;
                        setPins((old) =>
                          old.length >= 250
                            ? old
                            : [
                                ...old,
                                {
                                  x: Math.max(0, Math.min(1, locationX / photoLayout.width)),
                                  y: Math.max(0, Math.min(1, locationY / photoLayout.height)),
                                },
                              ],
                        );
                      }}
                      style={{
                        width: "100%",
                        aspectRatio: photo.width / photo.height,
                        backgroundColor: p.well,
                      }}
                    >
                      <View pointerEvents="none" style={StyleSheet.absoluteFill}>
                        <Image
                          source={{ uri: photo.uri }}
                          style={{ width: "100%", height: "100%" }}
                          resizeMode="stretch"
                        />
                      </View>
                      {pins.map((pin, i) => (
                        <View
                          pointerEvents="none"
                          key={i}
                          style={{
                            position: "absolute",
                            left: pin.x * photoLayout.width - 9,
                            top: pin.y * photoLayout.height - 9,
                            borderRadius: 9,
                            backgroundColor: "#C6F135",
                            width: 18,
                            height: 18,
                            justifyContent: "center",
                            alignItems: "center",
                          }}
                        >
                          <Text style={{ color: "#0A0C0F", fontSize: 10, fontWeight: "bold" }}>
                            {i + 1}
                          </Text>
                        </View>
                      ))}
                    </Pressable>
                    {text(`${pins.length} manually marked locations`)}
                    <RangeButton
                      p={p}
                      sun={sun}
                      label="UNDO MARK"
                      action={() => setPins((old) => old.slice(0, -1))}
                      opts={{ disabled: !pins.length }}
                    />
                    <RangeButton
                      p={p}
                      sun={sun}
                      label="CLEAR PHOTO"
                      action={() => {
                        setPhoto(null);
                        setPins([]);
                      }}
                    />
                    {drill && (
                      <RangeButton
                        p={p}
                        sun={sun}
                        label="OPEN MANUAL SCORECARD"
                        action={() => {
                          setPhoto(null);
                          setPins([]);
                          openScore();
                        }}
                        opts={{ primary: true }}
                      />
                    )}
                  </>
                )}
              </>
            )}
            {sheet === "score" && input && drill && (
              <>
                {heading(drill.id + " • " + nice(drill.scoring.engine))}
                {text("SCORECARD", "title")}
                {text(drill.name)}
                {numberField("Elapsed seconds", "time", 0.1)}
                {drill.track === "live_fire" && numberField("Actual rounds", "rounds")}
                {drill.scoring.engine === "hit_factor"
                  ? Object.keys(drill.scoring.points_map ?? {}).map(penalty)
                  : drill.scoring.engine === "time_plus"
                    ? Object.keys(drill.scoring.penalties_sec ?? {}).map(penalty)
                    : drill.scoring.engine.includes("points") ||
                        drill.scoring.engine === "kyl_banked"
                      ? numberField("Points", "points")
                      : drill.scoring.engine === "clean_best_string"
                        ? confirm("Recorded string was clean", input.clean, () =>
                            setInput({ ...input, clean: !input.clean }),
                          )
                        : numberField(
                            drill.track === "dry_fire" ? "Clean repetitions" : "Recorded hits",
                            "hits",
                          )}
                {drill.scoring.miss_resets_to_zero &&
                  confirm("No miss before banking", input.clean, () =>
                    setInput({ ...input, clean: !input.clean }),
                  )}
                {(drill.scoring.pro_bonus_requirement || drill.scoring.par_times_sec) &&
                  confirm("Required special condition confirmed", input.specialConfirmed, () =>
                    setInput({ ...input, specialConfirmed: !input.specialConfirmed }),
                  )}
                {drill.track === "dry_fire" &&
                  confirm(
                    "Safety checks completed for this recorded session",
                    input.dryAcknowledged,
                    () => setInput({ ...input, dryAcknowledged: !input.dryAcknowledged }),
                  )}
                {
                  <RangeButton
                    key={"SAVE SCORECARD"}
                    p={p}
                    sun={sun}
                    label={"SAVE SCORECARD"}
                    action={() => void saveScore()}
                    opts={{
                      primary: true,
                      disabled: busy || !journalReady,
                    }}
                  />
                }
                {text("Manual entry • stored on this device • not a verified result", "small")}
              </>
            )}
            {sheet === "gear" && (
              <>
                {text("GEAR LOCKER", "title")}
                {journal.gear.map((g) => (
                  <View key={g.id}>
                    {panel(
                      <>
                        {text(g.label)}
                        {text(
                          `${nice(g.platform)} • ${journal.records.filter((r) => r.gearId === g.id).reduce((n, r) => n + r.input.rounds, 0)} recorded rounds`,
                          "small",
                        )}
                        {
                          <RangeButton
                            key={gearId === g.id ? "SELECTED" : "SELECT"}
                            p={p}
                            sun={sun}
                            label={gearId === g.id ? "SELECTED" : "SELECT"}
                            action={() => setGearId(g.id)}
                            opts={{
                              selected: gearId === g.id,
                            }}
                          />
                        }
                      </>,
                    )}
                  </View>
                ))}
                {accountId ? (
                  <>
                    {field(gearLabel, setGearLabel, "Equipment label")}
                    {filter(
                      "Platform",
                      ["pistol", "carbine", "precision_rifle", "shotgun", "rimfire"],
                      gearPlatform,
                      (v) => setGearPlatform(v === "all" ? "pistol" : v),
                    )}
                    {
                      <RangeButton
                        key={"ADD EQUIPMENT"}
                        p={p}
                        sun={sun}
                        label={"ADD EQUIPMENT"}
                        action={() => {
                          if (!gearLabel.trim()) return;
                          const id = Crypto.randomUUID();
                          void persist((j) => ({
                            ...j,
                            gear: [
                              ...j.gear,
                              { id, label: gearLabel.trim(), platform: gearPlatform },
                            ],
                          })).then((ok) => {
                            if (ok) {
                              setGearLabel("");
                              setGearId(id);
                            }
                          });
                        }}
                        opts={{ primary: true, disabled: !gearLabel.trim() || !journalReady }}
                      />
                    }
                  </>
                ) : (
                  <RangeButton
                    key={"SIGN IN TO SAVE EQUIPMENT"}
                    p={p}
                    sun={sun}
                    label={"SIGN IN TO SAVE EQUIPMENT"}
                    action={onSignIn}
                    opts={{ primary: true }}
                  />
                )}
                {text(
                  "Local equipment records only. External inventory and commerce integrations are not connected.",
                  "small",
                )}
              </>
            )}
            {sheet === "academy" && (
              <>
                {text("ACADEMY FUNDAMENTALS", "title")}
                {clipUri ? <Clip uri={clipUri} /> : null}
                {catalog?.academy_clips.length
                  ? catalog.academy_clips
                      .filter((c) => !drill || c.tags.some((t) => drill.mechanics_tags.includes(t)))
                      .map((c) => (
                        <RangeButton
                          key={c.id}
                          p={p}
                          sun={sun}
                          label={c.title}
                          action={() => {
                            void materializeAsset(c.path, pack)
                              .then((f) => setClipUri(f.uri))
                              .catch((e) => setError(safeError(e)));
                          }}
                          opts={{ key: c.id }}
                        />
                      ))
                  : panel(text("No published clips yet."))}
              </>
            )}
            {sheet === "standards" && (
              <>
                {text("TNGO STANDARDS", "title")}
                {groups("standards")}
              </>
            )}
            {sheet === "show" && (
              <>
                {text("SHOOT THE SHOW", "title")}
                {groups("weekly_drops")}
              </>
            )}
            {sheet === "progressions" && (
              <>
                {text("PRO PROGRESSIONS", "title")}
                {groups("progressions")}
              </>
            )}
            {sheet === "devices" && (
              <>
                {text("TIMER DEVICES", "title")}
                {panel(
                  <>
                    {text("INTERNAL PAR TIMER")}
                    {text(
                      "External timer adapters require validated vendor protocols and device support. No hardware is connected.",
                      "small",
                    )}
                  </>,
                )}
                {
                  <RangeButton
                    key={"BACK TO RANGE"}
                    p={p}
                    sun={sun}
                    label={"BACK TO RANGE"}
                    action={() => {
                      setSheet(null);
                      setPage("Range");
                    }}
                  />
                }
              </>
            )}
            {sheet === "publication" && (
              <>
                {text("VERIFIED RUNS", "title")}
                {panel(
                  text(
                    "Only authenticated, hardware-attested runs may enter verified results. Manual records stay in your private journal.",
                  ),
                )}
                {
                  <RangeButton
                    key={"OPEN LOGBOOK"}
                    p={p}
                    sun={sun}
                    label={"OPEN LOGBOOK"}
                    action={() => navigate("Logbook")}
                  />
                }
              </>
            )}
          </>
        ) : page === "Library" ? (
          <>
            {text("PRACTICE LIBRARY", "title")}
            {heading(`${drills.length} modules • saved offline`)}
            {
              <RangeButton
                key={"UPDATE OFFLINE PACK"}
                p={p}
                sun={sun}
                label={"UPDATE OFFLINE PACK"}
                action={() => setSheet("offline")}
              />
            }
            <View style={styles.wrap}>
              {
                <RangeButton
                  key={"10-MIN DRY FIRE"}
                  p={p}
                  sun={sun}
                  label={"10-MIN DRY FIRE"}
                  action={() => setTrack("dry_fire")}
                  opts={{
                    selected: track === "dry_fire",
                  }}
                />
              }
              {
                <RangeButton
                  key={"RANGE SESSIONS"}
                  p={p}
                  sun={sun}
                  label={"RANGE SESSIONS"}
                  action={() => setTrack("live_fire")}
                  opts={{
                    selected: track === "live_fire",
                  }}
                />
              }
              {
                <RangeButton
                  key={"TNGO STANDARDS"}
                  p={p}
                  sun={sun}
                  label={"TNGO STANDARDS"}
                  action={() => setSheet("standards")}
                />
              }
              {
                <RangeButton
                  key={"SHOOT THE SHOW"}
                  p={p}
                  sun={sun}
                  label={"SHOOT THE SHOW"}
                  action={() => setSheet("show")}
                />
              }
            </View>
            {field(query, setQuery, "Search modules")}
            {filter("Platform", [...new Set(drills.map((d) => d.platform))], platform, setPlatform)}
            {filter(
              "Environment",
              [...new Set(drills.flatMap((d) => d.environments))],
              env,
              setEnv,
            )}
            {filter("Round budget", ["0", "25", "50", "100"], budgetFilter, setBudgetFilter)}
            {filter(
              "Target type",
              ["printable", "uspsa", "b8", "steel", "clays"],
              typeFilter,
              setTypeFilter,
            )}
            {
              <RangeButton
                key={"CLEAR FILTERS"}
                p={p}
                sun={sun}
                label={"CLEAR FILTERS"}
                action={() => {
                  setTrack("all");
                  setPlatform("all");
                  setEnv("all");
                  setBudgetFilter("all");
                  setTypeFilter("all");
                  setQuery("");
                }}
              />
            }
            {track === "dry_fire" && (
              <>
                {heading("Daily routines")}
                {catalog?.dry_fire_auto_loops.map((l) => (
                  <RangeButton
                    key={l.id}
                    p={p}
                    sun={sun}
                    label={`${l.name} • ${Math.ceil(l.total_duration_sec / 60)} min`}
                    action={() => {
                      setPlanBudget(0);
                      setPlanDuration(10);
                      void persist((j) => ({ ...j, plan: l.sequence.map((s) => s.drill_id) })).then(
                        () => navigate("More"),
                      );
                    }}
                    opts={{ key: l.id }}
                  />
                ))}
              </>
            )}
            {heading(`${visible.length} matching modules`)}
            {visible.map((d) => (
              <View key={d.id}>
                {panel(
                  <>
                    <View style={styles.row}>
                      <View style={{ flex: 1 }}>
                        {heading(d.id)}
                        {text(d.name)}
                        {text(
                          `${nice(d.platform)} • ${dist(d)} • ${d.round_count} rounds`,
                          "small",
                        )}
                      </View>
                      {
                        <RangeButton
                          key={"OPEN"}
                          p={p}
                          sun={sun}
                          label={"OPEN"}
                          action={() => openDrill(d.id)}
                        />
                      }
                    </View>
                    {
                      <RangeButton
                        key={journal.plan.includes(d.id) ? "REMOVE FROM PLAN" : "ADD TO PLAN"}
                        p={p}
                        sun={sun}
                        label={journal.plan.includes(d.id) ? "REMOVE FROM PLAN" : "ADD TO PLAN"}
                        action={() => addPlan(d.id)}
                        opts={{ selected: journal.plan.includes(d.id) }}
                      />
                    }
                  </>,
                )}
              </View>
            ))}
          </>
        ) : page === "Range" ? (
          drill ? (
            <>
              {heading(`${drill.id} • ${nice(drill.platform)} • ${nice(drill.track)}`)}
              {text(drill.name, "title")}
              {panel(
                <>
                  <View style={styles.wrap}>
                    {text(dist(drill))}
                    {text(`${drill.reps ?? drill.round_count} ${drill.reps ? "reps" : "rounds"}`)}
                    {text(nice(drill.scoring.engine))}
                  </View>
                  {drill.stage_animation ? (
                    <Svg width="100%" height={168} viewBox="0 0 100 100">
                      <Rect x={4} y={4} width={92} height={92} stroke={p.line} fill={p.bg} />
                      <Line
                        x1={10}
                        y1={75}
                        x2={90}
                        y2={75}
                        stroke={p.secondary}
                        strokeDasharray="2 3"
                      />
                      {(drill.stage_animation.targets ?? []).map((t) => (
                        <React.Fragment key={t.id}>
                          <Circle cx={t.x} cy={t.y} r={4.5} stroke={p.brass} fill={p.well} />
                          <SvgText
                            x={t.x}
                            y={t.y + 8}
                            fill={p.secondary}
                            fontSize={3}
                            textAnchor="middle"
                          >
                            {t.id}
                          </SvgText>
                        </React.Fragment>
                      ))}
                    </Svg>
                  ) : null}
                </>,
              )}
              {panel(
                <>
                  {heading(
                    running
                      ? mode === "ghost"
                        ? "PROCEDURAL RUN"
                        : reading.phase.toUpperCase()
                      : "INTERNAL TIMER",
                  )}
                  {text(
                    `${(mode === "ghost" ? ghostElapsed : reading.elapsed / 1000).toFixed(2)} s`,
                    "clock",
                  )}
                  {text(
                    mode === "par"
                      ? `Rep ${reading.rep} / ${drill.reps ?? 1} • ${par ? `${(par / 1000).toFixed(2)}s par` : "No specified par"}`
                      : "Procedural timing • not a verified run",
                    "small",
                  )}
                  <View style={styles.wrap}>
                    {
                      <RangeButton
                        key={"PAR TIMER"}
                        p={p}
                        sun={sun}
                        label={"PAR TIMER"}
                        action={() => {
                          reset();
                          setMode("par");
                        }}
                        opts={{ selected: mode === "par" }}
                      />
                    }
                    {
                      <RangeButton
                        key={"PROCEDURAL"}
                        p={p}
                        sun={sun}
                        label={"PROCEDURAL"}
                        action={() => {
                          reset();
                          setMode("ghost");
                        }}
                        opts={{ selected: mode === "ghost", disabled: !run }}
                      />
                    }
                    {
                      <RangeButton
                        key={audio ? "AUDIO ON" : "AUDIO OFF"}
                        p={p}
                        sun={sun}
                        label={audio ? "AUDIO ON" : "AUDIO OFF"}
                        action={() => setAudio(!audio)}
                        opts={{
                          selected: audio,
                        }}
                      />
                    }
                  </View>
                  {
                    <RangeButton
                      key={
                        running
                          ? "STOP"
                          : mode === "par"
                            ? "START PAR TIMER"
                            : "PLAY PROCEDURAL RUN"
                      }
                      p={p}
                      sun={sun}
                      label={
                        running
                          ? "STOP"
                          : mode === "par"
                            ? "START PAR TIMER"
                            : "PLAY PROCEDURAL RUN"
                      }
                      action={() => (running ? reset() : void begin())}
                      opts={{ primary: true }}
                    />
                  }
                </>,
              )}
              {heading("Benchmark tier")}
              <View style={styles.wrap}>
                {rangeTiers.map((t) => (
                  <RangeButton
                    key={t}
                    p={p}
                    sun={sun}
                    label={`${t.toUpperCase()}\n${drill.benchmarks[t].label}`}
                    action={() => {
                      reset();
                      setTier(t);
                    }}
                    opts={{ selected: t === tier, key: t }}
                  />
                ))}
              </View>
              {drill.concealed_offset_applies && (
                <Pressable
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: concealed }}
                  onPress={() => {
                    reset();
                    setConcealed(!concealed);
                  }}
                  style={{ minHeight: 56, flexDirection: "row", alignItems: "center", gap: 12 }}
                >
                  <Text style={{ color: p.signal, fontSize: 25 }}>{concealed ? "☑" : "☐"}</Text>
                  {text("Concealed division")}
                </Pressable>
              )}
              {drill.scanner_enabled && (
                <RangeButton
                  p={p}
                  sun={sun}
                  label="REVIEW TARGET PHOTO"
                  action={() => {
                    reset();
                    setPhoto(null);
                    setPins([]);
                    setSheet("scanner");
                  }}
                  opts={{ disabled: running }}
                />
              )}
              {heading("Course of fire")}
              {panel(
                <>
                  {text(drill.start_position)}
                  {drill.course_of_fire.map((s, i) => (
                    <View key={i}>{text(`${i + 1}. ${s}`)}</View>
                  ))}
                </>,
              )}
              {
                <RangeButton
                  key={"LOG SCORE"}
                  p={p}
                  sun={sun}
                  label={"LOG SCORE"}
                  action={openScore}
                  opts={{ primary: true, disabled: running }}
                />
              }
              {
                <RangeButton
                  key={journal.plan.includes(drill.id) ? "REMOVE FROM PLAN" : "ADD TO PLAN"}
                  p={p}
                  sun={sun}
                  label={journal.plan.includes(drill.id) ? "REMOVE FROM PLAN" : "ADD TO PLAN"}
                  action={() => addPlan(drill.id)}
                />
              }
              {
                <RangeButton
                  key={"ACADEMY LIBRARY"}
                  p={p}
                  sun={sun}
                  label={"ACADEMY LIBRARY"}
                  action={() => {
                    reset();
                    setSheet("academy");
                  }}
                />
              }
            </>
          ) : (
            panel(
              <>
                {text("Choose a module from the library.")}
                {
                  <RangeButton
                    key={"OPEN LIBRARY"}
                    p={p}
                    sun={sun}
                    label={"OPEN LIBRARY"}
                    action={() => navigate("Library")}
                    opts={{ primary: true }}
                  />
                }
              </>,
            )
          )
        ) : page === "Targets" ? (
          <>
            {text("TARGET PACK", "title")}
            <RangeButton
              p={p}
              sun={sun}
              label="REVIEW TARGET PHOTO"
              action={() => {
                setPhoto(null);
                setPins([]);
                setSheet("scanner");
              }}
              opts={{ primary: true }}
            />
            {text("US Letter • Print at 100% actual size, no fit-to-page.")}
            {targetSheets.map(([id, stem, linked]) => (
              <View key={id}>
                {panel(
                  <>
                    {text(catalog?.target_templates[id]?.name ?? id)}
                    {heading(linked)}
                    {
                      <RangeButton
                        key={"OPEN / SHARE PDF"}
                        p={p}
                        sun={sun}
                        label={"OPEN / SHARE PDF"}
                        action={() => void sharePdf(stem)}
                        opts={{
                          disabled: busy,
                          primary: true,
                        }}
                      />
                    }
                    {
                      <RangeButton
                        key={"OPEN MODULE"}
                        p={p}
                        sun={sun}
                        label={"OPEN MODULE"}
                        action={() => openDrill(linked)}
                      />
                    }
                  </>,
                )}
              </View>
            ))}
          </>
        ) : page === "Logbook" ? (
          <>
            {text("RANGE LOG", "title")}
            {heading("Personal records")}
            {accountId ? (
              <>
                {panel(
                  <>
                    {text(
                      `${journal.records.length} sessions • ${journal.records.reduce((n, r) => n + r.input.rounds, 0)} rounds`,
                    )}
                    {text(`${best.size} recorded module bests`, "small")}
                  </>,
                )}
                {journal.records.length === 0 && panel(text("No recorded sessions yet."))}
                {journal.records.map((r) => (
                  <View key={r.id}>
                    {panel(
                      <>
                        {heading(`${r.drillId} • ${new Date(r.createdAt).toLocaleDateString()}`)}
                        {text(drills.find((d) => d.id === r.drillId)?.name ?? r.drillId)}
                        {text(
                          `${r.result.value} ${r.result.unit} • ${r.result.tier?.toUpperCase() ?? "Unclassified"}`,
                          "title",
                        )}
                        {text(
                          `${r.input.rounds} rounds • Manual${best.get(r.drillId)?.id === r.id ? " • Personal best" : ""}`,
                          "small",
                        )}
                        {
                          <RangeButton
                            key={"OPEN MODULE"}
                            p={p}
                            sun={sun}
                            label={"OPEN MODULE"}
                            action={() => openDrill(r.drillId)}
                          />
                        }
                        {journal.plan.indexOf(r.drillId) >= 0 &&
                          journal.plan[journal.plan.indexOf(r.drillId) + 1] && (
                            <RangeButton
                              key={"NEXT PLANNED MODULE"}
                              p={p}
                              sun={sun}
                              label={"NEXT PLANNED MODULE"}
                              action={() =>
                                openDrill(journal.plan[journal.plan.indexOf(r.drillId) + 1])
                              }
                            />
                          )}
                      </>,
                    )}
                  </View>
                ))}
              </>
            ) : (
              <RangeButton
                key={"SIGN IN TO OPEN YOUR JOURNAL"}
                p={p}
                sun={sun}
                label={"SIGN IN TO OPEN YOUR JOURNAL"}
                action={onSignIn}
                opts={{ primary: true }}
              />
            )}
          </>
        ) : (
          <>
            {text("MY RANGE", "title")}
            {heading("Range plan")}
            {panel(
              <>
                {text(
                  `${totals.rounds} / ${planBudget} rounds • ${totals.minutes} / ${planDuration} min`,
                )}
                <View style={styles.wrap}>
                  {[0, 25, 50, 100].map((n) => (
                    <RangeButton
                      key={String(n)}
                      p={p}
                      sun={sun}
                      label={`${n} rounds`}
                      action={() => setPlanBudget(n)}
                      opts={{
                        selected: planBudget === n,
                        key: String(n),
                      }}
                    />
                  ))}
                </View>
                <View style={styles.wrap}>
                  {[10, 30, 60].map((n) => (
                    <RangeButton
                      key={String(n)}
                      p={p}
                      sun={sun}
                      label={`${n} min`}
                      action={() => setPlanDuration(n)}
                      opts={{
                        selected: planDuration === n,
                        key: String(n),
                      }}
                    />
                  ))}
                </View>
                {journal.plan.map((id) => (
                  <View key={id} style={styles.row}>
                    <View style={{ flex: 1 }}>
                      {text(drills.find((d) => d.id === id)?.name ?? id)}
                    </View>
                    {
                      <RangeButton
                        key={id}
                        p={p}
                        sun={sun}
                        label={"REMOVE"}
                        action={() => addPlan(id)}
                        opts={{ key: id }}
                      />
                    }
                  </View>
                ))}
                {
                  <RangeButton
                    key={"START PLAN"}
                    p={p}
                    sun={sun}
                    label={"START PLAN"}
                    action={() => openDrill(journal.plan[0])}
                    opts={{
                      primary: true,
                      disabled:
                        !journal.plan.length ||
                        totals.rounds > planBudget ||
                        totals.minutes > planDuration,
                    }}
                  />
                }
                {
                  <RangeButton
                    key={"BROWSE MODULES"}
                    p={p}
                    sun={sun}
                    label={"BROWSE MODULES"}
                    action={() => navigate("Library")}
                  />
                }
              </>,
            )}
            {
              <RangeButton
                key={"OFFLINE PACK"}
                p={p}
                sun={sun}
                label={"OFFLINE PACK"}
                action={() => setSheet("offline")}
              />
            }
            {
              <RangeButton
                key={"GEAR LOCKER"}
                p={p}
                sun={sun}
                label={"GEAR LOCKER"}
                action={() => setSheet("gear")}
              />
            }
            {
              <RangeButton
                key={"TIMER DEVICES"}
                p={p}
                sun={sun}
                label={"TIMER DEVICES"}
                action={() => setSheet("devices")}
              />
            }
            {
              <RangeButton
                key={"ACADEMY FUNDAMENTALS"}
                p={p}
                sun={sun}
                label={"ACADEMY FUNDAMENTALS"}
                action={() => setSheet("academy")}
              />
            }
            {
              <RangeButton
                key={"TNGO STANDARDS"}
                p={p}
                sun={sun}
                label={"TNGO STANDARDS"}
                action={() => setSheet("standards")}
              />
            }
            {
              <RangeButton
                key={"SHOOT THE SHOW"}
                p={p}
                sun={sun}
                label={"SHOOT THE SHOW"}
                action={() => setSheet("show")}
              />
            }
            {
              <RangeButton
                key={"PRO PROGRESSIONS"}
                p={p}
                sun={sun}
                label={"PRO PROGRESSIONS"}
                action={() => setSheet("progressions")}
              />
            }
            {
              <RangeButton
                key={"VERIFIED RUNS"}
                p={p}
                sun={sun}
                label={"VERIFIED RUNS"}
                action={() => setSheet("publication")}
              />
            }
          </>
        )}
      </ScrollView>
      <View
        style={{
          ...styles.row,
          padding: 6,
          backgroundColor: p.bg,
          borderTopWidth: 1,
          borderColor: p.line,
          gap: 4,
        }}
      >
        {(["Range", "Library", "Targets", "Logbook", "More"] as Page[]).map((v) => (
          <RangeButton
            key={v}
            p={p}
            sun={sun}
            label={v}
            action={() => navigate(v)}
            opts={{ selected: v === page && !sheet, key: v }}
          />
        ))}
      </View>
    </SafeAreaView>
  );
}
const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 6 },
  wrap: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 6 },
});
