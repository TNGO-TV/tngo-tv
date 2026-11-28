import { DatabaseSync } from "node:sqlite";
import { readFile } from "node:fs/promises";
import { load } from "./studios-fixture.mjs";
export async function socialFixture() {
  const raw = new DatabaseSync(":memory:");
  raw.exec(
    "PRAGMA foreign_keys=ON; CREATE TABLE channels(id TEXT,organization_id TEXT,slug TEXT,channel_type TEXT,verification_status TEXT); CREATE TABLE channel_memberships(channel_id TEXT,organization_id TEXT,account_user_id TEXT,status TEXT,role TEXT);",
  );
  raw.exec(
    await readFile(new URL("../../drizzle/0081_social_phase1.sql", import.meta.url), "utf8"),
  );
  raw.exec(
    await readFile(
      new URL("../../drizzle/0083_social_stories_comments_settings.sql", import.meta.url),
      "utf8",
    ),
  );
  raw.exec(
    await readFile(new URL("../../drizzle/0166_social_story_edit.sql", import.meta.url), "utf8"),
  );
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
      return { meta: { changes: Number(raw.prepare(this.sql).run(...this.args).changes) } };
    }
  }
  const db = {
    prepare: (sql) => new Statement(sql),
    async batch(stmts) {
      raw.exec("BEGIN");
      try {
        const results = [];
        for (const s of stmts) results.push(await s.run());
        raw.exec("COMMIT");
        return results;
      } catch (e) {
        raw.exec("ROLLBACK");
        throw e;
      }
    },
  };
  const domain = await load("lib/domain/social.ts");
  let user = { accountUserId: "account-a", displayName: "", email: "a@fixture.invalid" };
  const service = await load("lib/server/social.ts", {
    ...domain,
    getD1: () => db,
    getCustomerContext: () => ({ user }),
    requireSameOrigin: () => null,
  });
  const request = new Request("https://fixture.invalid/api/social/me", { method: "POST" });
  const profiles = [];
  for (const [i, name] of ["A", "B", "C"].entries()) {
    user = { ...user, accountUserId: "account-" + i };
    profiles.push(
      await service.saveSocialProfile(request, { name, bio: "", type: "brand", verified: 1 }),
    );
  }
  const image = (profile, flare = null, position = 0) => {
    const id = crypto.randomUUID();
    raw
      .prepare(
        "INSERT INTO social_images(id,profile_id,flare_id,position,object_key,width,height,created_at) VALUES(?,?,?,?,?,1080,1350,?)",
      )
      .run(id, profile, flare, position, "social/" + id, new Date().toISOString());
    return id;
  };
  const create = async (profile, extra = {}) =>
    service.saveSocialFlare(profile, {
      caption: "",
      tags: [],
      status: "published",
      images: [{ id: image(profile), alt: "" }],
      ...extra,
    });
  return {
    raw,
    db,
    service,
    domain,
    profiles,
    image,
    create,
    setUser: (value) => {
      user = value;
    },
  };
}
