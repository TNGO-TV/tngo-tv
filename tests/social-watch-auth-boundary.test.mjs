import { loadD1Module } from "./support/academy-d1-fixture.mjs";
import assert from "node:assert/strict";
import test from "node:test";
import { AsyncLocalStorage } from "node:async_hooks";
import { DatabaseSync } from "node:sqlite";
import { readFile } from "node:fs/promises";
import { load } from "./helpers/studios-fixture.mjs";
import { storyEditDeps } from "./support/story-edit-deps.mjs";

const origin = "https://tngo.tv";
const env = {
  CLERK_PUBLISHABLE_KEY: `pk_test_${Buffer.from("fixture.clerk.accounts.dev$").toString("base64")}`,
  CLERK_SECRET_KEY: "sk_test_localfixtureonly",
  TNGO_CLERK_ENABLED: "true",
  TNGO_ENVIRONMENT: "test",
};
const users = ["first", "second"].map((name) => ({
  id: `user_${name}`,
  banned: false,
  locked: false,
  primaryEmailAddressId: `email_${name}`,
  emailAddresses: [
    {
      id: `email_${name}`,
      emailAddress: `${name}@fixture.test`,
      verification: { status: "verified" },
    },
  ],
  firstName: name,
  lastName: "Fixture",
}));

async function fixture({ invalid = null } = {}) {
  const raw = new DatabaseSync(":memory:");
  raw.exec(`PRAGMA foreign_keys=ON;
    CREATE TABLE official_channel_media(id TEXT PRIMARY KEY); INSERT INTO official_channel_media VALUES('published');
    CREATE TABLE channels(id TEXT,slug TEXT,channel_type TEXT,name TEXT,organization_id TEXT);
    CREATE TABLE channel_memberships(channel_id TEXT,organization_id TEXT,account_user_id TEXT,status TEXT,role TEXT);
    CREATE TABLE organization_memberships(organization_id TEXT,user_email TEXT,status TEXT,role TEXT,account_user_id TEXT);
    INSERT INTO organization_memberships VALUES('org_tngo','first@fixture.test','active','owner','clerk:user_first');
    CREATE TABLE devices(id TEXT PRIMARY KEY,user_email TEXT,account_user_id TEXT,token_hash TEXT,status TEXT,token_expires_at TEXT,last_seen_at TEXT,updated_at TEXT);`);
  for (const migration of [
    "0076_watch_film_actions",
    "0081_social_phase1",
    "0083_social_stories_comments_settings",
    "0166_social_story_edit",
  ]) {
    raw.exec(await readFile(new URL("../drizzle/" + migration + ".sql", import.meta.url), "utf8"));
  }
  const queries = [],
    authentications = [];
  const db = {
    prepare(sql) {
      return {
        bind(...args) {
          return {
            async first() {
              queries.push(sql);
              return raw.prepare(sql).get(...args) ?? null;
            },
            async all() {
              queries.push(sql);
              return { results: raw.prepare(sql).all(...args) };
            },
            async run() {
              queries.push(sql);
              return raw.prepare(sql).run(...args);
            },
          };
        },
      };
    },
  };
  const context = await load("lib/server/customer-context.ts", { AsyncLocalStorage });
  const configuration = await load("lib/server/clerk-configuration.ts");
  const crypto = await load("lib/server/crypto.ts");
  const requests = await load("lib/server/request.ts", { ...context, ...crypto, getD1: () => db });
  const handler = await load("lib/server/clerk-customer.ts", {
    ...context,
    ...configuration,
    createClerkClient: () => ({
      authenticateRequest: async (request, options) => {
        authentications.push(request);
        assert.equal(options.acceptsToken, "session_token");
        assert.deepEqual(options.authorizedParties, [origin]);
        const name = request.headers.get("cookie")?.match(/__session=(first|second)(?:;|$)/)?.[1];
        const user = users.find((user) => user.id === `user_${name}`);
        return {
          status: user ? "signed-in" : "signed-out",
          isAuthenticated: Boolean(user),
          headers: new Headers(),
          toAuth: () =>
            user
              ? {
                  userId: user.id,
                  sessionStatus: invalid === "pending" ? "pending" : "active",
                  sessionClaims: {
                    iss:
                      invalid === "issuer"
                        ? "https://wrong.test"
                        : "https://fixture.clerk.accounts.dev",
                    azp: invalid === "party" ? "https://wrong.test" : origin,
                  },
                }
              : { userId: null },
        };
      },
      users: {
        getUser: async (id) => {
          const user = structuredClone(users.find((user) => user.id === id));
          if (invalid === "banned") user.banned = true;
          if (invalid === "unverified") user.emailAddresses[0].verification.status = "unverified";
          return user;
        },
      },
    }),
  });
  const domain = await load("lib/domain/social.ts");
  const social = await load("lib/server/social.ts", {
    ...context,
    ...requests,
    ...domain,
    getD1: () => db,
  });
  const http = await load("lib/server/social-http.ts", domain);
  const studio = await load("lib/server/studio.ts", { ...context, ...requests, getD1: () => db });
  const interests = await load(
    "lib/domain/community-profile.ts",
    await load("lib/domain/content-limits.ts"),
  );
  const providerBoundary = {
    env: {},
    getD1: () => db,
    getMediaBucket: () => {
      throw new Error("No provider storage allowed");
    },
    fetch: () => {
      throw new Error("No provider requests allowed");
    },
  };
  const stories = await load("lib/server/social-stories.ts", {
    ...storyEditDeps,
    ...social,
    ...domain,
    ...providerBoundary,
  });
  const deletion = await load("lib/server/social-account-deletion.ts", {
    ...domain,
    ...stories,
    ...providerBoundary,
  });
  const community = await load("lib/server/social-community.ts", {
    ...social,
    ...http,
    ...domain,
    ...stories,
    ...deletion,
    ...interests,
    getD1: () => db,
  });
  const socialRoute = await loadD1Module("app/api/social/[...path]/route.ts", {
    ...social,
    ...http,
    ...domain,
    ...studio,
    ...community,
    getD1: () => db,
  });
  let filmReads = 0;
  const watchRoute = await load("app/api/v1/watch/[itemId]/actions/route.ts", {
    ...requests,
    ...crypto,
    getD1: () => db,
    getPublicWatchFilm: async (id) => {
      filmReads++;
      return id === "published" ? { id } : null;
    },
  });
  const send = async (path, { method = "GET", user = "first", headers = {}, body } = {}) => {
    const request = new Request(origin + path, {
      method,
      headers: {
        ...(user ? { cookie: `__session=${user}` } : {}),
        ...headers,
        ...(body === undefined ? {} : { "content-type": "application/json" }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const response = await handler.handleCustomerAuthentication(request, env, () =>
      path.startsWith("/api/social/")
        ? socialRoute[method](request, {
            params: Promise.resolve({ path: path.slice("/api/social/".length).split("/") }),
          })
        : watchRoute[method](request, { params: Promise.resolve({ itemId: path.split("/")[4] }) }),
    );
    assert.equal(
      context.getCustomerContext(),
      undefined,
      "request context must not leak after completion",
    );
    return response;
  };
  return {
    raw,
    queries,
    authentications,
    handler,
    send,
    crypto,
    filmReads: () => filmReads,
    close: () => raw.close(),
  };
}

test("verified Social and Watch sessions traverse the actual boundary and persist per-user state", async () => {
  const f = await fixture();
  try {
    const profile = await f.send("/api/social/me", {
      method: "POST",
      headers: { origin, "oai-authenticated-user-email": "forged@fixture.test" },
      body: { name: "First profile", bio: "" },
    });
    assert.equal(profile.status, 200);
    assert.equal((await profile.json()).profile.account_user_id, "clerk:user_first");
    const read = await f.send("/api/social/me");
    assert.equal(read.status, 200);
    assert.equal((await read.json()).profile.name, "First profile");
    const action = await f.send("/api/v1/watch/published/actions", {
      method: "PUT",
      headers: { origin, "oai-authenticated-user-email": "forged@fixture.test" },
      body: { kind: "hit", active: true },
    });
    assert.equal(action.status, 200);
    assert.equal((await action.json()).reaction, "hit");
    assert.equal((await (await f.send("/api/v1/watch/published/actions")).json()).reaction, "hit");
    assert.equal(
      (await (await f.send("/api/v1/watch/published/actions", { user: "second" })).json()).reaction,
      null,
    );
    assert.equal(
      f.raw.prepare("SELECT viewer_hash FROM watch_film_actions").get().viewer_hash,
      await f.crypto.sha256Hex("watch\nclerk:user_first"),
    );
    assert.match(action.headers.get("cache-control"), /private, no-store/);
    assert.ok(f.authentications.length >= 5);
  } finally {
    f.close();
  }
});

test("anonymous and invalid sessions cannot use legacy identity headers on either API", async () => {
  const f = await fixture();
  try {
    for (const user of [null, "invalid"])
      for (const path of [
        "/api/social/me",
        "/api/social/settings",
        "/api/social/notifications",
        "/api/v1/watch/published/actions",
      ]) {
        const response = await f.send(path, {
          user,
          headers: {
            "oai-authenticated-user-email": "first@fixture.test",
            "oai-authenticated-user-id": "clerk:user_first",
          },
        });
        assert.equal(response.status, 401, `${user} ${path}`);
      }
    assert.equal(f.queries.length, 0);
    assert.equal(f.filmReads(), 0);
  } finally {
    f.close();
  }
});

test("invalid issuer, party, pending, banned and unverified sessions fail before route storage", async () => {
  for (const invalid of ["issuer", "party", "pending", "banned", "unverified"]) {
    const f = await fixture({ invalid });
    try {
      for (const path of [
        "/api/social/me",
        "/api/social/settings",
        "/api/social/notifications",
        "/api/v1/watch/published/actions",
      ])
        assert.equal((await f.send(path)).status, 401, `${invalid} ${path}`);
      assert.equal(f.queries.length, 0);
      assert.equal(f.filmReads(), 0);
    } finally {
      f.close();
    }
  }
});

test("Social and Watch writes retain missing/cross-origin refusal with verified sessions", async () => {
  const f = await fixture();
  try {
    for (const headers of [
      {},
      { origin: "https://wrong.test" },
      { "sec-fetch-site": "cross-site" },
      { "sec-fetch-site": "same-origin", referer: "https://wrong.test" },
    ]) {
      assert.equal(
        (
          await f.send("/api/social/me", {
            method: "POST",
            headers,
            body: { name: "Must not save" },
          })
        ).status,
        403,
      );
      for (const path of ["/api/social/settings", "/api/social/notifications"])
        assert.equal((await f.send(path, { method: "POST", headers, body: {} })).status, 403);
      assert.equal(
        (
          await f.send("/api/v1/watch/published/actions", {
            method: "PUT",
            headers,
            body: { kind: "hit", active: true },
          })
        ).status,
        403,
      );
    }
    assert.equal(f.queries.length, 0);
    assert.equal(f.filmReads(), 0);
  } finally {
    f.close();
  }
});

test("Watch retains device lookup, bearer isolation, mixed identity refusal and existing write-origin contract", async () => {
  const f = await fixture();
  try {
    const token = "local_device_fixture_".padEnd(48, "x");
    const headers = {
      authorization: `Bearer ${token}`,
      "oai-authenticated-user-email": "forged@fixture.test",
    };
    f.raw
      .prepare(
        "INSERT INTO devices(id,user_email,account_user_id,token_hash,status,token_expires_at) VALUES(?,?,'clerk:user_first',?,?,?)",
      )
      .run(
        "device",
        "first@fixture.test",
        await f.crypto.sha256Hex(token),
        "active",
        "2099-01-01T00:00:00Z",
      );
    assert.equal(
      (await f.send("/api/v1/watch/published/actions", { user: null, headers })).status,
      200,
    );
    assert.equal(f.authentications.length, 0, "opaque device bearer must not reach Clerk");
    assert.equal(
      (
        await f.send("/api/v1/watch/published/actions", {
          user: null,
          method: "PUT",
          headers,
          body: { kind: "hit", active: true },
        })
      ).status,
      403,
    );
    const sameOrigin = await f.send("/api/v1/watch/published/actions", {
      user: null,
      method: "PUT",
      headers: { ...headers, origin },
      body: { kind: "hit", active: true },
    });
    assert.equal(sameOrigin.status, 200);
    assert.equal((await f.send("/api/v1/watch/published/actions", { headers })).status, 200);
    assert.equal(f.authentications.at(-1).headers.has("authorization"), false);
    assert.equal(
      (await f.send("/api/v1/watch/published/actions", { user: "invalid", headers })).status,
      200,
      "an unverified cookie does not override an independently valid device token",
    );
    assert.equal(
      (await f.send("/api/v1/watch/published/actions", { user: "second", headers })).status,
      401,
    );
    f.raw.prepare("UPDATE devices SET status='revoked'").run();
    assert.equal(
      (await f.send("/api/v1/watch/published/actions", { user: null, headers })).status,
      401,
    );
    f.raw
      .prepare("UPDATE devices SET status='active',token_expires_at='2000-01-01T00:00:00Z'")
      .run();
    assert.equal(
      (await f.send("/api/v1/watch/published/actions", { user: null, headers })).status,
      401,
    );
  } finally {
    f.close();
  }
});

test("Social moderation retains pinned-owner requirements despite matching legacy owner membership", async () => {
  const f = await fixture();
  try {
    const response = await f.send("/api/social/moderation", {
      headers: { "oai-authenticated-user-email": "first@fixture.test" },
    });
    assert.equal(response.status, 403);
    assert.equal((await response.json()).error, "STUDIO_OWNER_REQUIRED");
    assert.equal(
      f.queries.length,
      0,
      "ordinary member must not reach moderation or legacy membership storage",
    );
  } finally {
    f.close();
  }
});

test("interleaved Social requests keep the verified identities separate across async work", async () => {
  const f = await fixture();
  try {
    const results = await Promise.all(
      ["first", "second"].map((user) =>
        f.send("/api/social/me", {
          user,
          method: "POST",
          headers: { origin },
          body: { name: `${user} profile`, bio: "" },
        }),
      ),
    );
    for (let i = 0; i < results.length; i++) {
      assert.equal(results[i].status, 200);
      assert.equal(
        (await results[i].json()).profile.account_user_id,
        `clerk:user_${["first", "second"][i]}`,
      );
    }
    const reads = await Promise.all(
      ["first", "second"].map((user) =>
        f.send("/api/social/me", { user }).then((response) => response.json()),
      ),
    );
    assert.deepEqual(
      reads.map((result) => result.profile.name),
      ["first profile", "second profile"],
    );
  } finally {
    f.close();
  }
});

test("route classifier admits only the intended Social family and exact Watch action route", async () => {
  const f = await fixture();
  try {
    for (const path of [
      "/api/social",
      "/api/social/me",
      "/api/social/settings",
      "/api/social/moderation",
      "/api/v1/watch/film/actions",
    ])
      assert.equal(f.handler.isCustomerPath(path), true, path);
    for (const path of [
      "/api/socialish",
      "/api/v1/watch/film/actions/extra",
      "/api/v1/watch/film/playback",
      "/api/internal/media-recovery",
      "/api/webhooks/stripe-academy",
    ])
      assert.equal(f.handler.isCustomerPath(path), false, path);
  } finally {
    f.close();
  }
});

test("Social B settings and notification receipts use the verified account across the real boundary", async () => {
  const f = await fixture();
  try {
    const profiles = [];
    for (const user of ["first", "second"]) {
      const response = await f.send("/api/social/me", {
        user,
        method: "POST",
        headers: { origin },
        body: { name: `${user} profile`, bio: "" },
      });
      assert.equal(response.status, 200);
      profiles.push((await response.json()).profile);
    }
    const notifications = Object.fromEntries(
      ["follow", "hit", "miss", "flip", "comment", "reply"].map((kind) => [kind, kind !== "hit"]),
    );
    const saved = await f.send("/api/social/settings", {
      method: "POST",
      headers: { origin },
      body: {
        privacy: "followers",
        comments: "followers",
        notifications,
        accountUserId: "clerk:user_second",
      },
    });
    assert.equal(saved.status, 200);
    const first = await (await f.send("/api/social/settings")).json();
    const second = await (await f.send("/api/social/settings", { user: "second" })).json();
    assert.equal(first.privacy, "followers");
    assert.equal(first.settings.comments, "followers");
    assert.equal(first.settings.notifications.hit, false);
    assert.equal(second.privacy, "public");
    assert.deepEqual(second.settings, {});
    assert.equal(first.deletionReady, false);
    const own = crypto.randomUUID(),
      other = crypto.randomUUID(),
      at = new Date().toISOString();
    const insert = f.raw.prepare(
      "INSERT INTO social_notifications(id,profile_id,actor_id,kind,target_id,target_type,created_at) VALUES(?,?,?,'follow',?,'profile',?)",
    );
    insert.run(own, profiles[0].id, profiles[1].id, profiles[1].id, at);
    insert.run(other, profiles[1].id, profiles[0].id, profiles[0].id, at);
    const inbox = await (await f.send("/api/social/notifications")).json();
    assert.deepEqual(
      inbox.notifications.map((item) => item.id),
      [own],
    );
    assert.equal(
      (
        await f.send("/api/social/notifications", {
          method: "POST",
          headers: { origin },
          body: { id: other },
        })
      ).status,
      200,
    );
    assert.equal(
      f.raw.prepare("SELECT read_at FROM social_notifications WHERE id=?").get(other).read_at,
      null,
    );
    assert.equal(
      (
        await f.send("/api/social/notifications", {
          method: "POST",
          headers: { origin },
          body: { id: own },
        })
      ).status,
      200,
    );
    assert.ok(
      f.raw.prepare("SELECT read_at FROM social_notifications WHERE id=?").get(own).read_at,
    );
    assert.match(saved.headers.get("cache-control"), /private, no-store/);
  } finally {
    f.close();
  }
});
