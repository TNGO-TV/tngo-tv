/** Unauthenticated, versioned public catalog. No member identifiers or training history. */
export const rangeTiers = ["bronze", "silver", "gold", "pro"] as const;
export type RangeTier = (typeof rangeTiers)[number];
export type Bench = {
  label: string;
  par_sec?: number;
  min_sec?: number;
  max_sec?: number;
  min_hf?: number;
  min_hits?: number;
  min_pts?: number;
};
export type GhostRun = {
  first_shot?: number;
  turn_draw?: number;
  splits?: number[];
  splits_2?: number[];
  reload_sec?: number;
  shot_times?: number[];
  total_sec?: number;
  sequence?: string[];
  [field: string]: unknown;
};
export type Stage = {
  targets?: { id: string; type?: string; x: number; y: number }[];
  shooter_start?: { x: number; y: number };
  ghost_runs?: Partial<Record<RangeTier, GhostRun>>;
};
export type Drill = {
  id: string;
  version: number;
  track: "dry_fire" | "live_fire";
  platform: string;
  name: string;
  environments: string[];
  distance_yds?: number | number[];
  distance_ft?: number;
  round_count: number;
  estimated_minutes?: number;
  reps?: number;
  reset_sec?: number;
  target_template_id: string;
  start_position: string;
  course_of_fire: string[];
  mechanics_tags: string[];
  scoring: {
    engine: string;
    par_time_sec?: number;
    par_times_sec?: number[];
    max_points?: number;
    max_impacts?: number;
    max_targets?: number;
    pass_threshold_reps?: number;
    overtime_penalty_pts?: number;
    penalties_sec?: Record<string, number>;
    points_map?: Record<string, number>;
    pro_time_cap_sec?: number;
    pro_bonus_requirement?: string;
    first_round_pts?: number;
    second_round_pts?: number;
    miss_resets_to_zero?: boolean;
  };
  benchmarks: Record<RangeTier, Bench>;
  stage_animation?: Stage;
  scanner_enabled: boolean;
  concealed_offset_applies: boolean;
};
export type ContentGroup = { id: string; title: string; drill_ids: string[] };
export type RangeCatalog = {
  content_version: string;
  drills: Drill[];
  target_templates: Record<string, { name: string; printable_pdf?: boolean }>;
  dry_fire_auto_loops: {
    id: string;
    name: string;
    total_duration_sec: number;
    sequence: { drill_id: string; reps: number }[];
  }[];
  standards: ContentGroup[];
  weekly_drops: ContentGroup[];
  progressions: ContentGroup[];
  academy_clips: { id: string; title: string; tags: string[]; path: string }[];
};
export type RangeAsset = { path: string; sha256: string; bytes: number };
export type RangeManifest = {
  schema_version: 1;
  version: string;
  catalog_path: string;
  assets: RangeAsset[];
};
const fail = (): never => {
  throw new Error("Invalid range pack. The previous offline pack has been retained.");
};
const obj = (v: unknown): Record<string, unknown> => {
  if (!v || typeof v !== "object" || Array.isArray(v)) return fail();
  return v as Record<string, unknown>;
};
const str = (v: unknown, max = 300): v is string =>
  typeof v === "string" && v.trim().length > 0 && v.length <= max;
const num = (v: unknown, min = 0, max = 10000): v is number =>
  typeof v === "number" && Number.isFinite(v) && v >= min && v <= max;
const strings = (v: unknown, max = 100): v is string[] =>
  Array.isArray(v) && v.length <= max && v.every((x) => str(x, 2000));
const version = /^\d{1,5}\.\d{1,5}\.\d{1,5}$/;
const assetPath =
  /^\/range-pack\/v[1-9]\d{0,5}\/(?:[a-z0-9_-]+\/)*[a-z0-9_-]+\.(?:json|svg|pdf|mp4|webm|wav|png)$/;
const idPattern = /^(?:DF-)?(?:PST|CRB|PRC|SHT)-\d{2,3}$/;
const engines = new Set([
  "points_par",
  "time_plus",
  "hit_factor",
  "clean_best_string",
  "impacts_par",
  "weighted_points_par",
  "kyl_banked",
  "broken_clays",
  "dry_fire_par_reps",
]);
export function parseRangeManifest(value: unknown): RangeManifest {
  const m = obj(value);
  if (
    m.schema_version !== 1 ||
    !str(m.version) ||
    !version.test(m.version) ||
    !str(m.catalog_path) ||
    !assetPath.test(m.catalog_path) ||
    !Array.isArray(m.assets) ||
    m.assets.length < 1 ||
    m.assets.length > 250
  )
    return fail();
  const paths = new Set<string>();
  let total = 0;
  for (const v of m.assets) {
    const a = obj(v);
    if (
      !str(a.path) ||
      !assetPath.test(a.path) ||
      paths.has(a.path) ||
      !str(a.sha256) ||
      !/^([a-f0-9]{64})$/.test(a.sha256) ||
      !num(a.bytes, 1, 20_000_000) ||
      !Number.isInteger(a.bytes)
    )
      return fail();
    paths.add(a.path);
    total += a.bytes;
  }
  if (!paths.has(m.catalog_path) || total > 100_000_000) return fail();
  return m as unknown as RangeManifest;
}
export function parseRangeCatalog(value: unknown): RangeCatalog {
  const c = obj(value);
  if (
    !str(c.content_version) ||
    !version.test(c.content_version) ||
    !Array.isArray(c.drills) ||
    c.drills.length < 1 ||
    c.drills.length > 500
  )
    return fail();
  const templates = obj(c.target_templates);
  const ids = new Set<string>();
  for (const raw of c.drills) {
    const d = obj(raw);
    if (
      !str(d.id) ||
      !idPattern.test(d.id) ||
      ids.has(d.id) ||
      !str(d.name) ||
      !num(d.version, 1, 10000) ||
      !Number.isInteger(d.version) ||
      !["dry_fire", "live_fire"].includes(String(d.track)) ||
      !str(d.platform) ||
      !strings(d.environments) ||
      !num(d.round_count, 0, 250) ||
      !Number.isInteger(d.round_count) ||
      !str(d.target_template_id) ||
      !Object.hasOwn(templates, d.target_template_id) ||
      !str(d.start_position, 4000) ||
      !strings(d.course_of_fire) ||
      !strings(d.mechanics_tags) ||
      typeof d.scanner_enabled !== "boolean" ||
      typeof d.concealed_offset_applies !== "boolean"
    )
      return fail();
    ids.add(d.id);
    const s = obj(d.scoring);
    if (!str(s.engine) || !engines.has(s.engine)) return fail();
    if (
      d.track === "dry_fire" &&
      (!num(d.reps, 1, 100) ||
        !num(d.reset_sec, 1, 120) ||
        d.round_count !== 0 ||
        s.engine !== "dry_fire_par_reps")
    )
      return fail();
    const b = obj(d.benchmarks);
    for (const tier of rangeTiers) {
      const t = obj(b[tier]);
      if (!str(t.label)) return fail();
      for (const [k, v] of Object.entries(t))
        if (k !== "label" && !num(v, 0, 100000)) return fail();
    }
    for (const key of [
      "par_time_sec",
      "max_points",
      "max_impacts",
      "max_targets",
      "pass_threshold_reps",
      "pro_time_cap_sec",
      "first_round_pts",
      "second_round_pts",
    ])
      if (s[key] !== undefined && !num(s[key], 0, 10000)) return fail();
    if (
      s.penalties_sec !== undefined &&
      Object.values(obj(s.penalties_sec)).some((v) => !num(v, 0, 10000))
    )
      return fail();
    if (d.stage_animation !== undefined) {
      const stage = obj(d.stage_animation);
      if (
        stage.targets !== undefined &&
        (!Array.isArray(stage.targets) ||
          stage.targets.length > 50 ||
          stage.targets.some((v) => {
            const t = obj(v);
            return (
              !str(t.id) ||
              (t.type !== undefined && !str(t.type)) ||
              !num(t.x, 0, 100) ||
              !num(t.y, 0, 100)
            );
          }))
      )
        return fail();
      if (stage.ghost_runs) {
        for (const run of Object.values(obj(stage.ghost_runs))) {
          const r = obj(run);
          for (const key of [
            "first_shot",
            "turn_draw",
            "reload_sec",
            "total_sec",
            "plate_split",
            "load_fire_cycle",
            "quad_load_sec",
          ])
            if (r[key] !== undefined && !num(r[key], 0, 7200)) return fail();
          for (const key of ["splits", "splits_2", "shot_times"]) {
            const values = r[key];
            if (
              values !== undefined &&
              (!Array.isArray(values) ||
                values.length > 250 ||
                values.some((n) => !num(n, 0, 7200)))
            )
              return fail();
          }
          if (r.sequence !== undefined && !strings(r.sequence, 251)) return fail();
        }
      }
    }
  }
  for (const t of Object.values(templates)) if (!str(obj(t).name)) return fail();
  if (!Array.isArray(c.dry_fire_auto_loops) || c.dry_fire_auto_loops.length > 100) return fail();
  for (const v of c.dry_fire_auto_loops) {
    const l = obj(v);
    if (
      !str(l.id) ||
      !str(l.name) ||
      !num(l.total_duration_sec, 1, 7200) ||
      !Array.isArray(l.sequence) ||
      !l.sequence.length ||
      l.sequence.length > 50
    )
      return fail();
    for (const v of l.sequence) {
      const s = obj(v);
      if (!str(s.drill_id) || !ids.has(s.drill_id) || !num(s.reps, 1, 100)) return fail();
    }
  }
  for (const k of ["standards", "weekly_drops", "progressions"]) {
    const list = c[k];
    if (!Array.isArray(list) || list.length > 300) return fail();
    for (const v of list) {
      const g = obj(v);
      if (
        !str(g.id) ||
        !str(g.title) ||
        !strings(g.drill_ids) ||
        !g.drill_ids.every((id) => ids.has(id))
      )
        return fail();
    }
  }
  if (!Array.isArray(c.academy_clips) || c.academy_clips.length > 100) return fail();
  for (const v of c.academy_clips) {
    const clip = obj(v);
    if (
      !str(clip.id) ||
      !str(clip.title) ||
      !strings(clip.tags) ||
      !str(clip.path) ||
      !assetPath.test(clip.path) ||
      !/\.(mp4|webm)$/.test(clip.path)
    )
      return fail();
  }
  return c as unknown as RangeCatalog;
}
export const targetSheets = [
  ["nra_b8_pdf", "tngo_target_01_b8_repair", "PST-01"],
  ["tngo_chest_head_pdf", "tngo_target_02_chest_head", "PST-03"],
  ["tngo_4box_offset_pdf", "tngo_target_03_4box_offset", "CRB-01"],
  ["tngo_5dot_coldbore_pdf", "tngo_target_04_5dot_coldbore", "PRC-01"],
  ["tngo_positional_3circle_pdf", "tngo_target_05_positional_3circle", "PRC-02"],
  ["dryfire_third_scale_pdf", "tngo_dryfire_01_third_scale_uspsa", "DF-PST-01"],
  ["dryfire_dots_pdf", "tngo_dryfire_02_precision_dots", "DF-PST-02"],
] as const;
export function targetPath(
  manifest: RangeManifest,
  stem: string,
  extension: "pdf" | "svg" | "png",
) {
  return manifest.assets.find((a) => a.path.endsWith(`/targets/${stem}.${extension}`))?.path;
}
export function planTotals(drills: Drill[], ids: string[]) {
  return ids.reduce(
    (total, id) => {
      const d = drills.find((v) => v.id === id);
      if (!d) return total;
      return {
        rounds: total.rounds + d.round_count,
        minutes:
          total.minutes +
          (d.estimated_minutes ??
            Math.ceil(
              ((d.reps ?? 1) * ((d.benchmarks.bronze.par_sec ?? 0) + (d.reset_sec ?? 0))) / 60,
            )),
      };
    },
    { rounds: 0, minutes: 0 },
  );
}
