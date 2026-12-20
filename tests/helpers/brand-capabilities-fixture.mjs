import { DatabaseSync } from "node:sqlite";
import { readFile, readdir } from "node:fs/promises";
import { load, insert } from "./studios-fixture.mjs";
export async function brandCapabilitiesFixture() {
  const raw = new DatabaseSync(":memory:");
  raw.exec("PRAGMA foreign_keys=ON");
  for (const file of (await readdir("drizzle")).filter((f) => /^\d.*\.sql$/.test(f)).sort()) {
    raw.exec(await readFile("drizzle/" + file, "utf8"));
    if (file.startsWith("0000_"))
      insert(raw, "organizations", {
        id: "org_tngo",
        slug: "tngo",
        name: "TNGo",
        kind: "platform",
      });
  }
  insert(raw, "organization_memberships", {
    id: "cap-owner",
    organization_id: "org_tngo",
    user_email: "owner@fixture.test",
    account_user_id: "fixture-owner",
    role: "owner",
    status: "active",
  });
  insert(raw, "channels", {
    id: "cap-brand",
    organization_id: "org_tngo",
    slug: "cap-brand",
    name: "Capability Brand",
    channel_type: "manufacturer",
    publishing_status: "draft",
  });
  insert(raw, "channel_studio_workspaces", {
    channel_id: "cap-brand",
    organization_id: "org_tngo",
    status: "active",
    template_key: "standard_channel_v1",
    template_version: 1,
    terms_version: "manufacturer_media_terms_v1",
    created_by: "owner@fixture.test",
    updated_by: "owner@fixture.test",
    version: 1,
  });
  let beforeBatch;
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
  const db = {
    prepare: (sql) => new Statement(sql),
    async batch(statements) {
      if (beforeBatch) {
        const fn = beforeBatch;
        beforeBatch = null;
        fn();
      }
      raw.exec("BEGIN IMMEDIATE");
      try {
        const out = [];
        for (const s of statements) out.push(await s.run());
        raw.exec("COMMIT");
        return out;
      } catch (e) {
        raw.exec("ROLLBACK");
        throw e;
      }
    },
  };
  let principal = "fixture-owner";
  const deps = {
    actorUserId: () => principal,
    getD1: () => db,
    apiError: (error, message, status = 400) => Response.json({ error, message }, { status }),
    requestId: () => crypto.randomUUID(),
    ...(await load("lib/server/crypto.ts")),
  };
  Object.assign(deps, await load("lib/server/brand-studio.ts", deps));
  const helper = await load("lib/server/brand-capabilities.ts", deps);
  const request = new Request("https://tngo.tv/api/studio/brand-capabilities/cap-brand", {
    method: "PATCH",
    headers: { origin: "https://tngo.tv", "content-type": "application/json" },
  });
  const save = (expectedVersion, plan = "premium", actor = "owner@fixture.test") => {
    principal = actor === "owner@fixture.test" ? "fixture-owner" : "fixture-other";
    return helper.setBrandCapabilities("cap-brand", actor, request, {
      expectedVersion,
      plan,
      reason: "Owner configured capacity for fixture",
    });
  };
  return {
    raw,
    db,
    deps,
    helper,
    request,
    save,
    race: (fn) => (beforeBatch = fn),
    close: () => raw.close(),
  };
}
