import { transpileFixture } from "../support/fixture-logger.mjs";
import { getCustomerContext } from "./customer-context.mjs";
import { DatabaseSync } from "node:sqlite";
import { readFile, readdir } from "node:fs/promises";
import ts from "typescript";
export async function load(relative, dependencies = {}) {
  if (relative !== "lib/domain/page-cursor.ts")
    dependencies = { ...(await import("../../lib/domain/page-cursor.ts")), ...dependencies };
  if (relative === "lib/server/account-deletion.ts") {
    const crypto = await load("lib/server/crypto.ts");
    const d1Changes = await load("lib/server/d1-changes.ts");
    dependencies = {
      ...(await load("lib/server/account-redaction.ts", crypto)),
      ...d1Changes,
      ...dependencies,
    };
  }
  if (relative === "lib/server/social.ts") dependencies = { sendAlert() {}, ...dependencies };
  if (relative === "lib/server/social-community.ts") {
    const accountData = await load("lib/server/account-data.ts");
    const accountExport = await load("lib/server/account-export.ts", accountData);
    dependencies = {
      alertPlatforms: () => ({ android: false, ios: false }),
      ...accountExport,
      ...dependencies,
    };
  }
  if (relative === "app/api/v1/newsletter-preferences/route.ts")
    dependencies = {
      forwardNewsletterToTriggerCrm: async () => ({ forwarded: false, reason: "unconfigured" }),
      markNewsletterProviderLinkStatus: async () => {},
      ...dependencies,
    };
  if (relative === "worker/index.ts")
    dependencies = {
      ...(await load("lib/domain/public-indexing.ts", await load("lib/domain/public-browsing.ts"))),
      ...(await load("lib/domain/app-links.ts")),
      ...(await load("worker/public-data-cache.ts")),
      ...dependencies,
    };
  const source = await readFile(new URL("../../" + relative, import.meta.url), "utf8");
  const ast = ts.createSourceFile(relative, source, ts.ScriptTarget.Latest, true);
  const body = ast.statements
    .filter((n) => !ts.isImportDeclaration(n) && !(ts.isExportDeclaration(n) && n.moduleSpecifier))
    .map((n) => n.getFullText(ast))
    .join("\n");
  const key = "__studios_" + crypto.randomUUID().replaceAll("-", "");
  globalThis[key] = dependencies;
  const js = transpileFixture(
    `const {${Object.keys(dependencies).join(",")}}=globalThis[${JSON.stringify(key)}];\n${body}`,
    {
      fileName: relative,
      compilerOptions: {
        target: ts.ScriptTarget.ES2022,
        module: ts.ModuleKind.ESNext,
        jsx: ts.JsxEmit.React,
      },
    },
  ).outputText;
  try {
    return await import("data:text/javascript;base64," + Buffer.from(js).toString("base64"));
  } finally {
    delete globalThis[key];
  }
}
export function insert(raw, table, values) {
  const data = { ...values };
  for (const c of raw.prepare(`PRAGMA table_info(${table})`).all())
    if (c.notnull && c.dflt_value === null && !(c.name in data))
      data[c.name] = c.type.toLowerCase() === "integer" ? 0 : "";
  raw
    .prepare(
      `INSERT INTO ${table} (${Object.keys(data).join(",")}) VALUES (${Object.keys(data)
        .map(() => "?")
        .join(",")})`,
    )
    .run(...Object.values(data));
}
export async function studiosFixture() {
  const raw = new DatabaseSync(":memory:");
  raw.exec("PRAGMA foreign_keys=ON");
  for (const file of (await readdir(new URL("../../drizzle/", import.meta.url)))
    .filter((f) => /^\d.*\.sql$/.test(f))
    .sort()) {
    raw.exec(await readFile(new URL("../../drizzle/" + file, import.meta.url), "utf8"));
    if (file.startsWith("0000_"))
      insert(raw, "organizations", {
        id: "org_tngo",
        slug: "tngo",
        name: "TNGO",
        kind: "platform",
      });
  }
  class Statement {
    constructor(sql, args = []) {
      this.sql = sql;
      this.args = args;
    }
    bind(...args) {
      return new Statement(this.sql, args);
    }
    async first() {
      return raw.prepare(this.sql).get(...this.args) ?? null;
    }
    async all() {
      return { results: raw.prepare(this.sql).all(...this.args) };
    }
    async run() {
      return {
        success: true,
        meta: { changes: Number(raw.prepare(this.sql).run(...this.args).changes) },
      };
    }
  }
  let tail = Promise.resolve();
  const db = {
    withSession(hint) {
      if (hint !== "first-primary") throw Error("Primary read required");
      return db;
    },
    prepare: (sql) => new Statement(sql),
    batch(statements) {
      const task = tail.then(async () => {
        raw.exec("BEGIN IMMEDIATE");
        try {
          const results = [];
          for (const s of statements) results.push(await s.run());
          raw.exec("COMMIT");
          return results;
        } catch (e) {
          raw.exec("ROLLBACK");
          throw e;
        }
      });
      tail = task.catch(() => {});
      return task;
    },
  };
  const auth = { actor: "owner@fixture.test", organizationId: "org_tngo", role: "owner" };
  insert(raw, "organization_memberships", {
    id: "studio-fixture-owner",
    account_user_id: "clerk:fixture-owner",
    organization_id: auth.organizationId,
    user_email: auth.actor,
    role: "owner",
    status: "active",
  });

  const cryptoHelpers = await load("lib/server/crypto.ts");
  const requests = await load("lib/server/request.ts", {
    getD1: () => db,
    getCustomerContext,
    ...cryptoHelpers,
  });
  const deps = {
    getD1: () => db,
    ...cryptoHelpers,
    ...requests,
    actorUserId: () => getCustomerContext()?.user?.accountUserId ?? "clerk:fixture-owner",
    requireStudioOwner: async (request, options) => {
      if (auth.role !== "owner")
        return { response: requests.apiError("FORBIDDEN", "Owner access required.", 403) };
      const denied = options?.sameOrigin && requests.requireSameOrigin(request);
      return denied ? { response: denied } : auth;
    },
  };
  for (const file of [
    "lib/domain/homepage.ts",
    "lib/domain/homepage-validation.ts",
    "lib/server/homepage.ts",
    "lib/domain/partner-messages.ts",
    "lib/server/partner-messages.ts",
    "lib/domain/manufacturer-channels.ts",
  ])
    Object.assign(deps, await load(file, deps));
  // Exercise the enquiry flow using test addresses and the migrated channel identity.
  const enquiryChannel = raw
    .prepare("SELECT id, slug, name FROM channels WHERE slug = 'pof-usa'")
    .get();
  const disclosure = raw
    .prepare(
      "SELECT disclosure_text FROM channel_relationship_disclosures WHERE channel_id = ? AND disclosure_kind = 'official_channel_authorship' AND status = 'active' ORDER BY version DESC LIMIT 1",
    )
    .get(enquiryChannel.id);
  deps.launchManufacturerChannels = [
    {
      ...enquiryChannel,
      channelPath: "/brands/" + enquiryChannel.slug,
      officialChannelDisclosure: disclosure.disclosure_text,
      contact: {
        officialUrl: "https://example.test",
        recipients: [{ id: "sales", label: "Sales", email: "sales@fixture.test" }],
      },
      hero: {
        image: "/brands/pof/media/synthetic-fixture.webp",
        alt: "Fixture artwork",
        position: "center",
      },
      logo: { card: "", hero: "", compact: "", alt: "", surface: "light" },
    },
  ];
  const second = raw.prepare("SELECT id, slug, name FROM channels WHERE slug='hardy-rifles'").get();
  const secondDisclosure = raw
    .prepare(
      "SELECT disclosure_text FROM channel_relationship_disclosures WHERE channel_id=? AND disclosure_kind='official_channel_authorship' AND status='active' ORDER BY version DESC LIMIT 1",
    )
    .get(second.id);
  deps.launchManufacturerChannels.push({
    ...deps.launchManufacturerChannels[0],
    ...second,
    channelPath: "/brands/" + second.slug,
    officialChannelDisclosure: secondDisclosure.disclosure_text,
  });
  const profileStudio = await load("lib/server/brand-studio.ts", deps);
  Object.assign(
    deps,
    await load("lib/server/brand-capabilities.ts", { ...deps, ...profileStudio }),
  );
  Object.assign(deps, await load("lib/domain/channel-studio.ts", deps));
  Object.assign(
    deps,
    await load("lib/server/brand-public-profiles.ts", {
      ...deps,
      BrandStudioInputError: profileStudio.BrandStudioInputError,
      channelAuditStatement: profileStudio.channelAuditStatement,
    }),
  );
  Object.assign(deps, await load("lib/server/founding-brand-channels.ts", deps));
  const route = (file, extra = {}) => load(file, { ...deps, ...extra });
  const routes = {
    home: await route("app/api/studio/homepage/route.ts"),
    partners: await route("app/api/studio/partner-messages/route.ts"),
    partner: await route("app/api/studio/partner-messages/[messageId]/route.ts"),
    workspaces: await route(
      "app/api/studio/channel-workspaces/route.ts",
      await load("lib/domain/channel-studio.ts"),
    ),
  };
  Object.assign(deps, await load("lib/domain/founding-brand-media-review.ts", deps));
  // The deployed catalogue is empty. Review choices come from the verified channel.
  deps.foundingBrandMediaReviewChannels = [];
  Object.assign(deps, await load("lib/server/media-review-channels.ts", deps));
  Object.assign(deps, await load("lib/server/media-review.ts", deps));
  routes.review = await route("app/api/studio/media-review/route.ts");
  routes.editorial = await route("app/api/studio/media-review/[mediaId]/route.ts");
  const channel = raw.prepare("SELECT id FROM channels WHERE slug='pof-usa'").get();
  insert(raw, "official_channel_media", {
    id: "media_ui_fixture",
    organization_id: "org_tngo",
    channel_id: channel.id,
    title: "Private UI fixture film.mp4",
    collection: "Meet the line up",
    media_kind: "video",
    source_provider: "google_drive",
    source_file_id: "fixture-ui",
    inclusion_status: "included_private",
    release_status: "draft_only",
    automatic_publish: 0,
    automatic_syndication: 0,
  });
  routes.privatePlayback = await route(
    "app/api/brand-studio/channels/[slug]/official-media/[mediaId]/playback/route.ts",
    {
      requireBrandChannel: async () => ({
        channel,
        principal: { organizationId: auth.organizationId },
      }),
      validStreamUid: () => false,
      createStreamPlaybackToken: () => {
        throw Error("Provider signing forbidden in UI fixture");
      },
    },
  );
  const channels = () =>
    raw
      .prepare(
        "SELECT id,slug,name,channel_type AS channelType,verification_status AS verificationStatus,publishing_status AS publishingStatus FROM channels WHERE organization_id='org_tngo'",
      )
      .all()
      .map((c) => ({
        ...c,
        role: auth.role === "owner" ? "owner" : auth.role === "viewer" ? "brand_viewer" : auth.role,
      }));
  routes.session = await route("app/api/brand-studio/session/route.ts", {
    env: {},
    channelSecretEncryptionConfigured: () => false,
    youtubeOauthConfigured: () => false,
    requireBrandStudio: async () => ({
      principal: { actor: auth.actor, isOwner: auth.role === "owner", channels: channels() },
    }),
  });
  routes.channel = await route("app/api/brand-studio/channels/[slug]/route.ts", {
    ...(await load("lib/server/distribution-readiness.ts")),
    requireBrandChannel: async (request, slug) => {
      const channel = channels().find((c) => c.slug === slug);
      return channel
        ? { channel, principal: auth }
        : { response: deps.apiError("FORBIDDEN", "Channel access required.", 403) };
    },
  });
  return { raw, db, auth, deps, routes, route, close: () => raw.close() };
}
