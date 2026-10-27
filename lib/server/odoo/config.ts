import { env } from "cloudflare:workers";

/**
 * Academy Odoo environment target.
 * - "test" (default): pinned test copy only.
 * - "live": refused unless ACADEMY_ODOO_ALLOW_LIVE=true AND the owner has approved.
 *   Live is never the default and must not be enabled without explicit owner approval.
 */
export type AcademyOdooTarget = "test" | "live";

export type AcademyOdooConfig = {
  target: AcademyOdooTarget;
  host: string;
  origin: string;
  database: string;
  uuid: string;
  /** TNGo company used for every Academy create/write. */
  companyId: number;
  companyName: string;
  websiteId: number;
  channelTagGroupName: string;
  /** Tag name → Academy channel slug (site routes). */
  channelTags: Readonly<Record<string, string>>;
  crm: {
    instructorsTeamName: string;
    academyTeamName: string;
    instructorStages: ReadonlyArray<{ name: string; sequence: number; isWon: boolean }>;
    academyStages: ReadonlyArray<{ name: string; sequence: number; isWon: boolean }>;
    /** Shared/global stages that must NOT appear on Instructors/Academy; scoped to this team. */
    sharedStagesSalesTeamName: string;
  };
  cacheTtlMs: number;
  webhookTokenEnv: "ACADEMY_ODOO_WEBHOOK_TOKEN";
  /** Visitor/settlement currency at launch (USD). Company books may stay ZAR. */
  launchCurrency: "USD";
};

const TEST = {
  host: "tngo-tv-test-12102026.odoo.com",
  database: "tngo-tv-test-12102026",
  uuid: "6321c716-9d7d-4ff7-beaa-c5753b20bdae",
} as const;

/** Live host — only reachable when allow-live is explicitly set (owner approval required). */
const LIVE = {
  host: "tngo-tv.odoo.com",
  database: "tngo-tv",
  uuid: "", // must be supplied via env if live is ever enabled
} as const;

export function academyOdooTarget(): AcademyOdooTarget {
  const raw = (env.ACADEMY_ODOO_TARGET?.trim().toLowerCase() || "test") as AcademyOdooTarget;
  return raw === "live" ? "live" : "test";
}

export function academyOdooAllowLive(): boolean {
  return (env.ACADEMY_ODOO_ALLOW_LIVE?.trim().toLowerCase() || "") === "true";
}

export function getAcademyOdooConfig(): AcademyOdooConfig {
  const target = academyOdooTarget();
  if (target === "live" && !academyOdooAllowLive()) {
    throw new Error("ACADEMY_ODOO_LIVE_REFUSED: live target requires ACADEMY_ODOO_ALLOW_LIVE=true and owner approval.");
  }
  const host = target === "live" ? LIVE.host : TEST.host;
  const database = target === "live" ? (env.ACADEMY_ODOO_LIVE_DB?.trim() || LIVE.database) : TEST.database;
  const uuid = target === "live" ? (env.ACADEMY_ODOO_LIVE_UUID?.trim() || "") : TEST.uuid;
  return {
    target,
    host,
    origin: `https://${host}`,
    database,
    uuid,
    companyId: Number(env.ACADEMY_ODOO_COMPANY_ID?.trim() || "1") || 1,
    companyName: env.ACADEMY_ODOO_COMPANY_NAME?.trim() || "TNGo Media",
    websiteId: Number(env.ACADEMY_ODOO_WEBSITE_ID?.trim() || "1") || 1,
    channelTagGroupName: env.ACADEMY_ODOO_CHANNEL_TAG_GROUP?.trim() || "Channel",
    channelTags: {
      "Firearms 101": "firearms-101",
      "Skills and Training": "skills-and-training",
      Gunsmith: "gunsmith",
      "Sport Shooting": "sport-shooting",
      "Advanced Skills": "advanced-skills",
    },
    crm: {
      instructorsTeamName: env.ACADEMY_ODOO_INSTRUCTORS_TEAM?.trim() || "Instructors",
      academyTeamName: env.ACADEMY_ODOO_ACADEMY_TEAM?.trim() || "Academy",
      instructorStages: [
        { name: "New Enquiry", sequence: 10, isWon: false },
        { name: "Instructor Fit Review", sequence: 20, isWon: false },
        { name: "Course Proposal", sequence: 30, isWon: false },
        { name: "Agreement Review", sequence: 40, isWon: false },
        { name: "Won", sequence: 50, isWon: true },
      ],
      academyStages: [
        { name: "New", sequence: 10, isWon: false },
        { name: "Qualified", sequence: 20, isWon: false },
        { name: "Enrolled", sequence: 30, isWon: false },
        { name: "Lost", sequence: 40, isWon: false },
      ],
      sharedStagesSalesTeamName: "Sales",
    },
    cacheTtlMs: Number(env.ACADEMY_ODOO_CACHE_TTL_MS?.trim() || "60000") || 60_000,
    webhookTokenEnv: "ACADEMY_ODOO_WEBHOOK_TOKEN",
    launchCurrency: "USD",
  };
}

export function assertNotLiveHost(hostname: string, config = getAcademyOdooConfig()) {
  if (hostname === "tngo-tv.odoo.com" && config.target !== "live") {
    throw new Error("ACADEMY_ODOO_LIVE_REFUSED: refusing live host while target is test.");
  }
  if (config.target === "live" && !academyOdooAllowLive()) {
    throw new Error("ACADEMY_ODOO_LIVE_REFUSED: live allow flag is off.");
  }
}
