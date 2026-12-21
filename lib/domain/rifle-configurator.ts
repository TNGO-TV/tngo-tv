export type PlatformId = "prs-bolt" | "gas-dmr" | "carbon-hunter";

export type ConfigPart = {
  id: string;
  name: string;
  subtitle: string;
  priceMinor: number;
  weightOz: number;
  lengthDeltaIn?: number;
  platforms?: readonly PlatformId[];
  caliberLabel?: string;
  barrelIn?: number;
  effectiveRangeYd?: number;
  opticStyle?: "none" | "lpvo" | "match-scope" | "elr-scope" | "red-dot";
  muzzleStyle?: "thread" | "brake" | "qd" | "suppressor-mount";
  bipodStyle?: "none" | "carbon" | "tactical" | "arca-weights";
  stockStyle?: "precision" | "folding" | "carbon-fixed";
};

export type CerakoteFinish = {
  id: string;
  name: string;
  code: string;
  bodyHex: string;
  accentHex: string;
  priceMinor: number;
};

export type RifleBuildConfig = {
  platformId: PlatformId;
  caliberId: string;
  opticId: string;
  muzzleId: string;
  triggerId: string;
  bipodId: string;
  stockId: string;
  finishId: string;
};

export const RIFLE_PLATFORMS: readonly {
  id: PlatformId;
  name: string;
  tagline: string;
  basePriceMinor: number;
  baseWeightOz: number;
  baseLengthIn: number;
  requiresFfl: boolean;
}[] = [
  {
    id: "prs-bolt",
    name: "PRS Precision Bolt-Action",
    tagline: "700-pattern action in a match chassis",
    basePriceMinor: 249500,
    baseWeightOz: 112,
    baseLengthIn: 21,
    requiresFfl: true,
  },
  {
    id: "gas-dmr",
    name: "Modular Gas-Gun DMR",
    tagline: "Free-floated semi-auto",
    basePriceMinor: 189500,
    baseWeightOz: 92,
    baseLengthIn: 19,
    requiresFfl: true,
  },
  {
    id: "carbon-hunter",
    name: "Backcountry Carbon Hunter",
    tagline: "Carbon-stocked hunting rifle",
    basePriceMinor: 265000,
    baseWeightOz: 82,
    baseLengthIn: 20,
    requiresFfl: true,
  },
];

export const RIFLE_CALIBERS: readonly ConfigPart[] = [
  {
    id: "6mm-creedmoor-26",
    name: '6mm Creedmoor · 26" Heavy Match',
    subtitle: "1:7.5 twist",
    priceMinor: 0,
    weightOz: 64,
    barrelIn: 26,
    caliberLabel: "6mm Creedmoor",
    effectiveRangeYd: 1400,
    platforms: ["prs-bolt"],
  },
  {
    id: "65-creedmoor-24",
    name: '6.5 Creedmoor · 24" Fluted Match',
    subtitle: "1:8 twist",
    priceMinor: 12000,
    weightOz: 56,
    barrelIn: 24,
    caliberLabel: "6.5 Creedmoor",
    effectiveRangeYd: 1350,
    platforms: ["prs-bolt", "carbon-hunter"],
  },
  {
    id: "300-prc-26",
    name: '300 PRC · 26" Carbon Wrapped',
    subtitle: "1:8 twist",
    priceMinor: 45000,
    weightOz: 54,
    barrelIn: 26,
    caliberLabel: ".300 PRC",
    effectiveRangeYd: 1850,
    platforms: ["prs-bolt", "carbon-hunter"],
  },
  {
    id: "7mm-prc-22",
    name: '7mm PRC · 22" Carbon Mountain',
    subtitle: "1:8 twist",
    priceMinor: 32000,
    weightOz: 44,
    barrelIn: 22,
    caliberLabel: "7mm PRC",
    effectiveRangeYd: 1550,
    platforms: ["carbon-hunter"],
  },
  {
    id: "556-nato-16",
    name: '5.56 NATO · 16" SPR Match',
    subtitle: "1:7 twist",
    priceMinor: 0,
    weightOz: 34,
    barrelIn: 16,
    caliberLabel: "5.56 NATO",
    effectiveRangeYd: 650,
    platforms: ["gas-dmr"],
  },
  {
    id: "6mm-arc-18",
    name: '6mm ARC · 18" Precision Gas',
    subtitle: "AR-15 size · 1:7.5 twist",
    priceMinor: 24000,
    weightOz: 40,
    barrelIn: 18,
    caliberLabel: "6mm ARC",
    effectiveRangeYd: 1100,
    platforms: ["gas-dmr"],
  },
  {
    id: "308-win-20",
    name: '.308 Win · 20" Heavy Fluted',
    subtitle: "1:10 twist",
    priceMinor: 29000,
    weightOz: 48,
    barrelIn: 20,
    caliberLabel: ".308 Win",
    effectiveRangeYd: 1000,
    platforms: ["gas-dmr", "prs-bolt"],
  },
];

export const RIFLE_OPTICS: readonly ConfigPart[] = [
  {
    id: "optic-none",
    name: "No Optic (Rail Ready)",
    subtitle: "20 MOA rail included",
    priceMinor: 0,
    weightOz: 0,
    opticStyle: "none",
  },
  {
    id: "optic-lpvo-1-8",
    name: "1–8×24 FFP LPVO + Cantilever Mount",
    subtitle: "Low-power variable, first focal plane",
    priceMinor: 145000,
    weightOz: 25,
    opticStyle: "lpvo",
  },
  {
    id: "optic-match-5-25",
    name: "5–25×56 FFP Match Scope + 20 MOA Mount",
    subtitle: "Zero-stop locking turrets, MIL tree reticle",
    priceMinor: 219500,
    weightOz: 38,
    opticStyle: "match-scope",
  },
  {
    id: "optic-elr-7-35",
    name: "7–35×56 ELR Flagship FFP + 30 MOA Mount",
    subtitle: "34mm tube",
    priceMinor: 315000,
    weightOz: 43,
    opticStyle: "elr-scope",
  },
  {
    id: "optic-red-dot",
    name: "Enclosed Micro Red Dot + Lower 1/3 Mount",
    subtitle: "2 MOA dot",
    priceMinor: 54000,
    weightOz: 7,
    opticStyle: "red-dot",
  },
];

export const RIFLE_MUZZLES: readonly ConfigPart[] = [
  {
    id: "muzzle-thread",
    name: "Flush Thread Protector (5/8×24)",
    subtitle: "Threaded barrel, no device fitted",
    priceMinor: 0,
    weightOz: 1,
    lengthDeltaIn: 0,
    muzzleStyle: "thread",
  },
  {
    id: "muzzle-brake",
    name: "4-Port Self-Timing Competition Brake",
    subtitle: "Four-port muzzle brake",
    priceMinor: 19500,
    weightOz: 4,
    lengthDeltaIn: 2.2,
    muzzleStyle: "brake",
  },
  {
    id: "muzzle-qd",
    name: "Suppressor-Ready QD Flash Hider",
    subtitle: "Taper-lock suppressor mount",
    priceMinor: 13500,
    weightOz: 3,
    lengthDeltaIn: 1.8,
    muzzleStyle: "qd",
  },
  {
    id: "muzzle-ti-mount",
    name: "Titanium Direct-Thread Suppressor Mount",
    subtitle: "Grade 5 titanium",
    priceMinor: 16500,
    weightOz: 2,
    lengthDeltaIn: 1.5,
    muzzleStyle: "suppressor-mount",
  },
];

export const RIFLE_TRIGGERS: readonly ConfigPart[] = [
  {
    id: "trigger-factory",
    name: "Factory Match Trigger (2.5 lb)",
    subtitle: "Standard trigger",
    priceMinor: 0,
    weightOz: 0,
  },
  {
    id: "trigger-flat-15",
    name: "Single-Stage Flat Competition (1.5 lb)",
    subtitle: "Flat shoe, DLC-coated sear",
    priceMinor: 28500,
    weightOz: 0,
  },
  {
    id: "trigger-two-stage",
    name: "Two-Stage Precision Match (1.0 + 1.0 lb)",
    subtitle: "Two equal stages",
    priceMinor: 31500,
    weightOz: 0,
  },
];

export const RIFLE_BIPODS: readonly ConfigPart[] = [
  {
    id: "bipod-none",
    name: "No Bipod (ARCA / M-LOK Ready)",
    subtitle: "Full-length forend rail",
    priceMinor: 0,
    weightOz: 0,
    bipodStyle: "none",
  },
  {
    id: "bipod-carbon",
    name: "Carbon Match Bipod + ARCA Clamp",
    subtitle: "Carbon legs, cant and pan lock",
    priceMinor: 42500,
    weightOz: 13,
    bipodStyle: "carbon",
  },
  {
    id: "bipod-tactical",
    name: "Heavy-Duty Steel Competition Bipod",
    subtitle: "Steel legs, wide stance",
    priceMinor: 36500,
    weightOz: 19,
    bipodStyle: "tactical",
  },
  {
    id: "bipod-weights",
    name: "ARCA Forend Balance Weight Kit + Bipod",
    subtitle: "Adds forend weight",
    priceMinor: 52000,
    weightOz: 34,
    bipodStyle: "arca-weights",
  },
];

export const RIFLE_STOCKS: readonly ConfigPart[] = [
  {
    id: "stock-precision",
    name: "Adjustable Precision Buttstock",
    subtitle: "Adjustable cheek riser and length of pull",
    priceMinor: 0,
    weightOz: 0,
    lengthDeltaIn: 0,
    stockStyle: "precision",
  },
  {
    id: "stock-folding",
    name: "Side-Folding Competition Chassis Stock",
    subtitle: "Folding hinge and bag rider",
    priceMinor: 29500,
    weightOz: 6,
    lengthDeltaIn: 0.5,
    stockStyle: "folding",
  },
  {
    id: "stock-carbon",
    name: "Ultralight Carbon Fixed Stock",
    subtitle: "Fixed carbon stock",
    priceMinor: 24500,
    weightOz: -9,
    lengthDeltaIn: -0.5,
    stockStyle: "carbon-fixed",
  },
];

export const RIFLE_FINISHES: readonly CerakoteFinish[] = [
  {
    id: "graphite-black",
    name: "Graphite Black",
    code: "H-146",
    bodyHex: "#1e2225",
    accentHex: "#4b5258",
    priceMinor: 0,
  },
  {
    id: "tngo-collab-lime",
    name: "TNGO Collab Signature",
    code: "TNGO-01",
    bodyHex: "#1c201e",
    accentHex: "#c8e600",
    priceMinor: 29500,
  },
  {
    id: "flat-dark-earth",
    name: "Flat Dark Earth",
    code: "H-265",
    bodyHex: "#8c7456",
    accentHex: "#4c3e2e",
    priceMinor: 19500,
  },
  {
    id: "od-green",
    name: "OD Green",
    code: "H-236",
    bodyHex: "#4e5b44",
    accentHex: "#2d3527",
    priceMinor: 19500,
  },
  {
    id: "tungsten-grey",
    name: "Tungsten Grey",
    code: "H-237",
    bodyHex: "#5d656d",
    accentHex: "#2c3136",
    priceMinor: 19500,
  },
  {
    id: "burnt-bronze",
    name: "Burnt Bronze",
    code: "H-148",
    bodyHex: "#6e513a",
    accentHex: "#3b2a1d",
    priceMinor: 22500,
  },
  {
    id: "alpine-matte",
    name: "Alpine Matte",
    code: "H-297",
    bodyHex: "#c4c9c3",
    accentHex: "#3a403c",
    priceMinor: 24500,
  },
];

export const RIFLE_PRESETS: readonly {
  id: string;
  label: string;
  badge: string;
  config: RifleBuildConfig;
}[] = [
  {
    id: "prs-open",
    label: "PRS Open Match",
    badge: "6mm Creedmoor",
    config: {
      platformId: "prs-bolt",
      caliberId: "6mm-creedmoor-26",
      opticId: "optic-match-5-25",
      muzzleId: "muzzle-brake",
      triggerId: "trigger-flat-15",
      bipodId: "bipod-weights",
      stockId: "stock-folding",
      finishId: "tngo-collab-lime",
    },
  },
  {
    id: "3gun-dmr",
    label: "3-Gun Tactical DMR",
    badge: "6mm ARC",
    config: {
      platformId: "gas-dmr",
      caliberId: "6mm-arc-18",
      opticId: "optic-lpvo-1-8",
      muzzleId: "muzzle-qd",
      triggerId: "trigger-flat-15",
      bipodId: "bipod-carbon",
      stockId: "stock-precision",
      finishId: "flat-dark-earth",
    },
  },
  {
    id: "mountain-carbon",
    label: "Backcountry 7mm Carbon",
    badge: "Ultralight",
    config: {
      platformId: "carbon-hunter",
      caliberId: "7mm-prc-22",
      opticId: "optic-match-5-25",
      muzzleId: "muzzle-ti-mount",
      triggerId: "trigger-two-stage",
      bipodId: "bipod-carbon",
      stockId: "stock-carbon",
      finishId: "od-green",
    },
  },
];

export const DEFAULT_RIFLE_BUILD: RifleBuildConfig = RIFLE_PRESETS[0].config;

export function calibersForPlatform(platformId: PlatformId): readonly ConfigPart[] {
  return RIFLE_CALIBERS.filter((c) => !c.platforms || c.platforms.includes(platformId));
}

export function normalizeBuildConfig(input: Partial<RifleBuildConfig>): RifleBuildConfig {
  const platform = RIFLE_PLATFORMS.find((p) => p.id === input.platformId) ?? RIFLE_PLATFORMS[0];
  const validCalibers = calibersForPlatform(platform.id);
  const caliber = validCalibers.find((c) => c.id === input.caliberId) ?? validCalibers[0];
  const optic = RIFLE_OPTICS.find((o) => o.id === input.opticId) ?? RIFLE_OPTICS[0];
  const muzzle = RIFLE_MUZZLES.find((m) => m.id === input.muzzleId) ?? RIFLE_MUZZLES[0];
  const trigger = RIFLE_TRIGGERS.find((t) => t.id === input.triggerId) ?? RIFLE_TRIGGERS[0];
  const bipod = RIFLE_BIPODS.find((b) => b.id === input.bipodId) ?? RIFLE_BIPODS[0];
  const stock = RIFLE_STOCKS.find((s) => s.id === input.stockId) ?? RIFLE_STOCKS[0];
  const finish = RIFLE_FINISHES.find((f) => f.id === input.finishId) ?? RIFLE_FINISHES[0];

  return {
    platformId: platform.id,
    caliberId: caliber.id,
    opticId: optic.id,
    muzzleId: muzzle.id,
    triggerId: trigger.id,
    bipodId: bipod.id,
    stockId: stock.id,
    finishId: finish.id,
  };
}

export function resolveBuildSummary(raw: RifleBuildConfig) {
  const config = normalizeBuildConfig(raw);
  const platform = RIFLE_PLATFORMS.find((p) => p.id === config.platformId)!;
  const caliber = RIFLE_CALIBERS.find((c) => c.id === config.caliberId)!;
  const optic = RIFLE_OPTICS.find((o) => o.id === config.opticId)!;
  const muzzle = RIFLE_MUZZLES.find((m) => m.id === config.muzzleId)!;
  const trigger = RIFLE_TRIGGERS.find((t) => t.id === config.triggerId)!;
  const bipod = RIFLE_BIPODS.find((b) => b.id === config.bipodId)!;
  const stock = RIFLE_STOCKS.find((s) => s.id === config.stockId)!;
  const finish = RIFLE_FINISHES.find((f) => f.id === config.finishId)!;

  const totalPriceMinor =
    platform.basePriceMinor +
    caliber.priceMinor +
    optic.priceMinor +
    muzzle.priceMinor +
    trigger.priceMinor +
    bipod.priceMinor +
    stock.priceMinor +
    finish.priceMinor;

  const memberPriceMinor = Math.round(totalPriceMinor * 0.9);
  const loyaltyPoints = Math.floor((totalPriceMinor / 100) * 10);

  const totalWeightOz = Math.max(
    64,
    platform.baseWeightOz +
      caliber.weightOz +
      optic.weightOz +
      muzzle.weightOz +
      trigger.weightOz +
      bipod.weightOz +
      stock.weightOz,
  );
  const totalWeightLbs = Number((totalWeightOz / 16).toFixed(1));
  const totalLengthIn = Number(
    (
      platform.baseLengthIn +
      (caliber.barrelIn ?? 20) +
      (muzzle.lengthDeltaIn ?? 0) +
      (stock.lengthDeltaIn ?? 0)
    ).toFixed(1),
  );

  const buildCode = encodeBuildCode(config);

  return {
    config,
    platform,
    caliber,
    optic,
    muzzle,
    trigger,
    bipod,
    stock,
    finish,
    totalPriceMinor,
    memberPriceMinor,
    loyaltyPoints,
    totalWeightOz,
    totalWeightLbs,
    totalLengthIn,
    effectiveRangeYd: caliber.effectiveRangeYd ?? 1000,
    buildCode,
  };
}

export function encodeBuildCode(config: RifleBuildConfig): string {
  return [
    config.platformId,
    config.caliberId,
    config.opticId,
    config.muzzleId,
    config.triggerId,
    config.bipodId,
    config.stockId,
    config.finishId,
  ].join(".");
}

export function decodeBuildCode(code: string | null | undefined): RifleBuildConfig {
  if (!code || typeof code !== "string") return DEFAULT_RIFLE_BUILD;
  const parts = code.trim().split(".");
  if (parts.length !== 8) return DEFAULT_RIFLE_BUILD;
  return normalizeBuildConfig({
    platformId: parts[0] as PlatformId,
    caliberId: parts[1],
    opticId: parts[2],
    muzzleId: parts[3],
    triggerId: parts[4],
    bipodId: parts[5],
    stockId: parts[6],
    finishId: parts[7],
  });
}

/** Structured contract passed to the upcoming 3D/Interactive Rifle Player when mounted. */
export type RiflePlayerBridgePayload = {
  version: "1.0";
  buildCode: string;
  platformId: PlatformId;
  caliberId: string;
  barrelLengthIn: number;
  opticStyle: NonNullable<ConfigPart["opticStyle"]>;
  muzzleStyle: NonNullable<ConfigPart["muzzleStyle"]>;
  bipodStyle: NonNullable<ConfigPart["bipodStyle"]>;
  stockStyle: NonNullable<ConfigPart["stockStyle"]>;
  cerakoteHex: string;
  accentHex: string;
  totalWeightOz: number;
  totalLengthIn: number;
  totalPriceMinor: number;
};

export function buildPlayerBridgePayload(config: RifleBuildConfig): RiflePlayerBridgePayload {
  const s = resolveBuildSummary(config);
  return {
    version: "1.0",
    buildCode: s.buildCode,
    platformId: s.platform.id,
    caliberId: s.caliber.id,
    barrelLengthIn: s.caliber.barrelIn ?? 20,
    opticStyle: s.optic.opticStyle ?? "none",
    muzzleStyle: s.muzzle.muzzleStyle ?? "thread",
    bipodStyle: s.bipod.bipodStyle ?? "none",
    stockStyle: s.stock.stockStyle ?? "precision",
    cerakoteHex: s.finish.bodyHex,
    accentHex: s.finish.accentHex,
    totalWeightOz: s.totalWeightOz,
    totalLengthIn: s.totalLengthIn,
    totalPriceMinor: s.totalPriceMinor,
  };
}
