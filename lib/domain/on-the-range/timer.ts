import type { Drill, RangeTier } from "./pack";
/** Monotonic deadlines. The engine never treats client clock readings as shot evidence. */
export type TimerPhase = "standby" | "active" | "reset" | "complete";
export type TimerReading = { phase: TimerPhase; rep: number; elapsed: number; remaining: number };
export function parDuration(d: Drill, tier: RangeTier, concealed: boolean) {
  const time =
    d.benchmarks[tier].par_sec ??
    d.scoring.par_time_sec ??
    d.benchmarks[tier].max_sec ??
    d.scoring.par_times_sec?.[0];
  if (!time || !Number.isFinite(time)) return null;
  return (
    (time + (concealed && d.concealed_offset_applies && d.track === "dry_fire" ? 0.3 : 0)) * 1000
  );
}
export function parReading(
  elapsedMs: number,
  parMs: number,
  reps = 1,
  resetMs = 0,
  standbyMs = 2000,
): TimerReading {
  const e = Math.max(0, elapsedMs);
  if (e < standbyMs) return { phase: "standby", rep: 1, elapsed: 0, remaining: standbyMs - e };
  const t = e - standbyMs,
    cycle = parMs + resetMs,
    rep = Math.floor(t / cycle) + 1;
  const pos = t % cycle;
  if (t >= (reps - 1) * cycle + parMs)
    return { phase: "complete", rep: reps, elapsed: parMs, remaining: 0 };
  return pos < parMs
    ? { phase: "active", rep, elapsed: pos, remaining: parMs - pos }
    : { phase: "reset", rep, elapsed: parMs, remaining: cycle - pos };
}
/** Keep source-provided timing separate from unverified or missing events. */
export function proceduralTimeline(
  d: Drill,
  tier: RangeTier,
): { duration: number; events: number[] } | null {
  const run = d.stage_animation?.ghost_runs?.[tier];
  if (!run) return null;
  if (run.shot_times?.length) {
    const events = [...run.shot_times];
    if (events.some((t, i) => i > 0 && t <= events[i - 1])) return null;
    return { duration: events.at(-1)!, events };
  }
  const first = run.first_shot ?? run.turn_draw;
  if (first !== undefined && (run.splits || run.reload_sec !== undefined)) {
    let cursor = first;
    const events = [first];
    for (const delta of run.splits ?? []) {
      cursor += delta;
      events.push(cursor);
    }
    if (run.reload_sec !== undefined) {
      cursor += run.reload_sec;
      events.push(cursor);
    }
    for (const delta of run.splits_2 ?? []) {
      cursor += delta;
      events.push(cursor);
    }
    return { duration: run.total_sec ?? cursor, events };
  }
  if (run.total_sec !== undefined && run.total_sec > 0)
    return { duration: run.total_sec, events: [] };
  return null;
}
