import { rangeTiers, type Drill, type RangeTier } from "./pack";
export type ScoreInput = {
  time: number;
  points: number;
  hits: number;
  rounds: number;
  penalties: Record<string, number>;
  clean: boolean;
  tier: RangeTier;
  concealed: boolean;
  dryAcknowledged: boolean;
  specialConfirmed: boolean;
};
export type ScoreResult = {
  value: number;
  unit: string;
  tier: RangeTier | null;
  higher: boolean;
  eligible: boolean;
};
export type RangeRecord = {
  id: string;
  drillId: string;
  drillVersion: number;
  createdAt: string;
  gearId: string | null;
  source: "manual_entry";
  input: ScoreInput;
  result: ScoreResult;
};
export const emptyInput = (d: Drill, tier: RangeTier = "bronze"): ScoreInput => ({
  time: 0,
  points: 0,
  hits: 0,
  rounds: d.round_count,
  penalties: {},
  clean: false,
  tier,
  concealed: false,
  dryAcknowledged: false,
  specialConfirmed: false,
});
const integer = (v: number, max: number) => Number.isInteger(v) && v >= 0 && v <= max;
function check(v: boolean, msg: string) {
  if (!v) throw new Error(msg);
}
/** Manual results are never hardware verified. Final values derive from the supplied scoring schema. */
export function calculateRecord(d: Drill, input: ScoreInput): ScoreResult {
  const s = d.scoring;
  check(
    Number.isFinite(input.time) && input.time >= 0 && input.time <= 7200,
    "Enter a valid elapsed time.",
  );
  check(integer(input.rounds, d.round_count), "Enter the actual round count.");
  check(rangeTiers.includes(input.tier), "Select a tier.");
  check(
    d.track !== "dry_fire" || input.dryAcknowledged,
    "Complete the safety acknowledgement first.",
  );
  let value = 0,
    unit = "",
    higher = true,
    eligible = true;
  const p = input.penalties;
  const counts = Object.values(p);
  check(
    counts.every((n) => integer(n, 1000)),
    "Penalty counts must be whole numbers.",
  );
  switch (s.engine) {
    case "time_plus": {
      check(input.time > 0, "Enter elapsed time.");
      const penalties = s.penalties_sec ?? {};
      check(
        Object.keys(p).every((k) => Object.hasOwn(penalties, k)),
        "Unexpected penalty.",
      );
      value =
        input.time + Object.entries(penalties).reduce((n, [k, sec]) => n + (p[k] ?? 0) * sec, 0);
      if (d.concealed_offset_applies && input.concealed) value += 0.5;
      unit = "s";
      higher = false;
      break;
    }
    case "hit_factor": {
      check(input.time > 0, "Enter elapsed time.");
      const map = s.points_map ?? {};
      check(
        Object.keys(p).every((k) => Object.hasOwn(map, k)),
        "Unexpected scoring zone.",
      );
      check(counts.reduce((a, b) => a + b, 0) === input.rounds, "Record all scoring zones.");
      value =
        Math.max(
          0,
          Object.entries(map).reduce((n, [k, pts]) => n + (p[k] ?? 0) * pts, 0),
        ) / input.time;
      unit = "HF";
      break;
    }
    case "clean_best_string":
      check(input.time > 0, "Enter the recorded string time.");
      value = input.time;
      unit = "s";
      higher = false;
      eligible = input.clean;
      break;
    case "points_par":
    case "weighted_points_par":
    case "kyl_banked":
      check(integer(input.points, s.max_points ?? 100), "Points are out of range.");
      value = input.points;
      if (s.engine === "points_par" && s.par_time_sec !== undefined && input.time > s.par_time_sec)
        value = Math.max(0, value + (s.overtime_penalty_pts ?? 0));
      if (s.miss_resets_to_zero && !input.clean) value = 0;
      unit = "pts";
      break;
    case "impacts_par":
    case "broken_clays":
      check(
        integer(input.hits, s.max_impacts ?? s.max_targets ?? d.round_count),
        "Hit count is out of range.",
      );
      value = input.hits;
      unit = "hits";
      break;
    case "dry_fire_par_reps":
      check(integer(input.hits, d.reps ?? 0), "Rep count is out of range.");
      value = input.hits;
      unit = "reps";
      return {
        value,
        unit,
        higher: true,
        eligible: input.hits >= (s.pass_threshold_reps ?? Infinity),
        tier: input.hits >= (s.pass_threshold_reps ?? Infinity) ? input.tier : null,
      };
    default:
      throw new Error("Unsupported scoring mode.");
  }
  value = Math.round(value * 100) / 100;
  if (s.par_time_sec !== undefined && s.engine !== "points_par") {
    check(input.time > 0, "Enter elapsed time.");
    if (input.time > s.par_time_sec) eligible = false;
  }
  if (s.par_times_sec?.length && !input.specialConfirmed) eligible = false;
  if (input.rounds !== d.round_count && s.engine !== "kyl_banked") eligible = false;
  let attained: RangeTier | null = null;
  if (eligible)
    for (const tier of [...rangeTiers].reverse()) {
      const b = d.benchmarks[tier];
      if (
        tier === "pro" &&
        ((s.pro_time_cap_sec !== undefined && input.time >= s.pro_time_cap_sec) ||
          (s.pro_bonus_requirement && !input.specialConfirmed))
      )
        continue;
      const valid =
        unit === "s"
          ? b.max_sec !== undefined && value <= b.max_sec
          : unit === "HF"
            ? b.min_hf !== undefined && value >= b.min_hf
            : unit === "pts"
              ? b.min_pts !== undefined && value >= b.min_pts
              : b.min_hits !== undefined && value >= b.min_hits;
      if (valid) {
        attained = tier;
        break;
      }
    }
  return { value, unit, tier: attained, higher, eligible };
}
export function bestResults(records: RangeRecord[]) {
  const best = new Map<string, RangeRecord>();
  for (const r of records) {
    if (!r.result.eligible) continue;
    const old = best.get(r.drillId);
    if (
      !old ||
      (r.result.higher ? r.result.value > old.result.value : r.result.value < old.result.value)
    )
      best.set(r.drillId, r);
  }
  return best;
}
