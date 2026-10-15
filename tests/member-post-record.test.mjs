import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import test from "node:test";
import { load } from "./helpers/studios-fixture.mjs";

const member = { accountUserId: "clerk:user_member1", email: "member@example.com", displayName: "Member", fullName: null, provider: "clerk" };
const other = { accountUserId: "clerk:user_member2", email: "other@example.com", displayName: "Other", fullName: null, provider: "clerk" };

function adapter(raw) {
  function statement(sql, args = []) {
    return {
      bind(...next) { return statement(sql, next); },
      async first() { return raw.prepare(sql).get(...args) ?? null; },
      async all() { return { results: raw.prepare(sql).all(...args) }; },
      async run() {
        const result = raw.prepare(sql).run(...args);
        return { meta: { changes: Number(result.changes) } };
      },
    };
  }
  return {
    prepare(sql) { return statement(sql); },
    async batch(statements) {
      raw.exec("BEGIN IMMEDIATE");
      try {
        const results = [];
        for (const statement of statements) results.push(await statement.run());
        raw.exec("COMMIT");
        return results;
      } catch (error) {
        raw.exec("ROLLBACK");
        throw error;
      }
    },
  };
}

async function database() {
  const raw = new DatabaseSync(":memory:");
  raw.exec("PRAGMA foreign_keys = ON");
  raw.exec(await readFile(new URL("../drizzle/0076_member_post_record.sql", import.meta.url), "utf8"));
  const domain = await load("lib/domain/member-post.ts");
  const db = adapter(raw);
  const server = await load("lib/server/member-posts.ts", { getD1: () => db, ...domain });
  const requests = await load("lib/server/request.ts", { getD1: () => db, getCustomerContext: () => null, sha256Hex: async (value) => value });
  let current = member;
  let owner = true;
  const memberRoute = await load("app/api/v1/member-posts/route.ts", {
    ...domain,
    ...server,
    apiError: requests.apiError,
    requireSameOrigin: requests.requireSameOrigin,
    getCustomerContext: () => (current ? { user: current } : { user: null }),
  });
  const studioRoute = await load("app/api/studio/member-post-record/route.ts", {
    ...domain,
    ...server,
    apiError: requests.apiError,
    requireStudioOwner: async (request, options) => {
      if (!owner) return { actor: null, organizationId: null, response: requests.apiError("STUDIO_OWNER_REQUIRED", "This account does not have owner access.", 403) };
      const denied = options?.sameOrigin && requests.requireSameOrigin(request);
      return denied ? { actor: null, organizationId: null, response: denied } : { actor: "owner@example.com", organizationId: "org_tngo", response: null };
    },
    getCustomerContext: () => ({ user: { ...member, email: owner ? "owner@example.com" : "member@example.com" } }),
  });
  return { raw, ...domain, ...server, memberRoute, studioRoute, use(next) { current = next; }, owner(next) { owner = next; } };
}

function post(body, key, origin = "https://tngo.tv") {
  return new Request(`${origin}/api/v1/member-posts`, {
    method: "POST",
    headers: { origin, "content-type": "application/json", "idempotency-key": key },
    body: JSON.stringify({ body }),
  });
}

test("a member post is copied as it is written, and the private status is not a login", async () => {
  const db = await database();
  const saved = await db.recordMemberPost(member.accountUserId, "  Range day #TNGO https://tngotv.com/watch.  ", "post-key-1");
  assert.equal(saved.replayed, false);
  assert.equal(saved.body, "Range day #TNGO https://tngotv.com/watch.");
  assert.deepEqual(saved.hashtags, ["TNGO"]);
  assert.deepEqual(saved.links, ["https://tngotv.com/watch"]);
  const again = await db.recordMemberPost(member.accountUserId, "Range day #TNGO https://tngotv.com/watch.", "post-key-1");
  assert.equal(again.replayed, true);
  assert.equal(again.id, saved.id);
  assert.equal(db.raw.prepare("SELECT COUNT(*) AS n FROM member_posts").get().n, 1);
  assert.equal(db.raw.prepare("SELECT COUNT(*) AS n FROM known_status_records").get().n, 1);
  const copy = db.raw.prepare("SELECT * FROM member_posts").get();
  const status = db.raw.prepare("SELECT * FROM known_status_records").get();
  const author = db.raw.prepare("SELECT * FROM known_author_refs").get();
  assert.equal(copy.source, "known_copy");
  assert.equal(copy.body, status.body);
  assert.equal(copy.hashtags_json, status.hashtags_json);
  assert.equal(copy.links_json, status.links_json);
  assert.equal(copy.known_uuid, status.uuid);
  assert.equal(copy.written_at, status.created);
  assert.notEqual(copy.id, status.uuid);
  assert.equal(status.entity_subtype, db.STATUS_SUBTYPE);
  assert.equal(status.access, "SITE");
  assert.equal(status.publish_status, "published");
  assert.equal(author.account_user_id, member.accountUserId);
  assert.equal(status.known_owner, author.known_owner);
  assert.notEqual(author.known_owner, member.accountUserId);
  assert.equal(JSON.stringify(copy).includes("member@example.com"), false);
  const columns = db.raw.prepare("PRAGMA table_info(known_status_records)").all().map((column) => column.name);
  assert.equal(columns.includes("image_key"), false);
  assert.equal(columns.includes("webmention"), false);
  const control = db.raw.prepare("SELECT * FROM known_record_control").get();
  assert.equal(control.recording, 1);
  assert.equal(control.open_registration, 0);
  assert.equal(control.webmention, 0);
  assert.equal(control.syndication, 0);
  assert.equal(control.photo_posts, 0);
  assert.throws(() => db.raw.exec("UPDATE known_record_control SET open_registration = 1"), /CHECK|stops once|switches/i);
  assert.throws(() => db.raw.exec("UPDATE known_record_control SET webmention = 1"), /CHECK|stops once/i);
  assert.throws(() => db.raw.exec("UPDATE known_record_control SET syndication = 1"), /CHECK|stops once/i);
  assert.throws(() => db.raw.exec("UPDATE known_record_control SET photo_posts = 1"), /CHECK|stops once/i);
  assert.throws(() => db.raw.exec("DELETE FROM member_posts"), /copy is kept/);
  assert.throws(() => db.raw.exec("DELETE FROM known_status_records"), /status record is kept/);
  db.raw.close();
});

test("stopping the private record keeps the copy and later posts stay in TNGO", async () => {
  const db = await database();
  const first = await db.recordMemberPost(member.accountUserId, "First post #range", "post-key-1");
  const stopped = await db.stopMemberPostRecord("owner@example.com");
  assert.equal(stopped.recording, false);
  assert.match(stopped.stoppedAt, /^\d{4}-\d{2}-\d{2}T/);
  const again = await db.stopMemberPostRecord("owner@example.com");
  assert.equal(again.stoppedAt, stopped.stoppedAt);
  assert.throws(() => db.raw.exec("UPDATE known_record_control SET recording = 1, stopped_at = NULL, stopped_by = NULL"), /stops once/);
  const second = await db.recordMemberPost(member.accountUserId, "Second post stays here", "post-key-2");
  assert.notEqual(second.id, first.id);
  assert.equal(db.raw.prepare("SELECT COUNT(*) AS n FROM known_status_records").get().n, 1);
  assert.equal(db.raw.prepare("SELECT COUNT(*) AS n FROM member_posts").get().n, 2);
  const kept = db.raw.prepare("SELECT source, known_uuid AS knownUuid FROM member_posts WHERE id = ?").get(second.id);
  assert.equal(kept.source, "tngo");
  assert.equal(kept.knownUuid, null);
  assert.throws(() => db.raw.prepare(`
    INSERT INTO known_status_records (uuid, entity_subtype, known_owner, body, hashtags_json, links_json, access, publish_status, created, updated)
    VALUES (?, ?, (SELECT known_owner FROM known_author_refs LIMIT 1), 'Late', '[]', '[]', 'SITE', 'published', ?, ?)
  `).run(crypto.randomUUID(), db.STATUS_SUBTYPE, new Date().toISOString(), new Date().toISOString()), /stopped/);
  const fresh = await db.recordMemberPost(other.accountUserId, "Another member after the stop", "post-key-9");
  assert.equal(db.raw.prepare("SELECT COUNT(*) AS n FROM known_author_refs WHERE account_user_id = ?").get(other.accountUserId).n, 0);
  const state = await db.readMemberPostRecord();
  assert.equal(state.recording, false);
  assert.equal(state.complete, true);
  assert.equal(state.copies.length, 3);
  assert.equal(state.statuses.length, 1);
  assert.equal(state.statuses[0].access, "SITE");
  assert.equal(state.statuses[0].uuid, state.copies.find((copy) => copy.id === first.id).recordUuid);
  assert.equal(state.copies.find((copy) => copy.id === fresh.id).recordUuid, null);
  assert.equal(JSON.stringify(state).includes("member@example.com"), false);
  assert.equal(JSON.stringify(state).includes("owner@example.com"), false);
  const own = await db.listOwnMemberPosts(member.accountUserId);
  assert.deepEqual(own.map((row) => row.id).sort(), [first.id, second.id].sort());
  assert.equal(own.some((row) => row.id === fresh.id), false);
  assert.equal(JSON.stringify(own).includes("recordUuid"), false);
  db.raw.close();
});

test("the member route saves a post without naming the private record, and pictures are refused", async () => {
  const db = await database();
  const response = await db.memberRoute.POST(post("Range day #TNGO https://tngotv.com/watch", "post-key-1"));
  assert.equal(response.status, 201);
  const payload = await response.json();
  assert.deepEqual(Object.keys(payload).sort(), ["body", "hashtags", "id", "links", "replayed", "writtenAt"]);
  assert.equal(JSON.stringify(payload).includes("IdnoPlugins"), false);
  assert.equal(JSON.stringify(payload).includes("SITE"), false);
  const replay = await db.memberRoute.POST(post("Range day #TNGO https://tngotv.com/watch", "post-key-1"));
  assert.equal(replay.status, 200);
  assert.equal((await replay.json()).id, payload.id);
  const conflict = await db.memberRoute.POST(post("Different text", "post-key-1"));
  assert.equal(conflict.status, 409);
  const image = await db.memberRoute.POST(post("Look ![bench](https://tngotv.com/bench.jpg)", "post-key-2"));
  assert.equal(image.status, 400);
  const extra = await db.memberRoute.POST(new Request("https://tngotv.com/api/v1/member-posts", {
    method: "POST",
    headers: { origin: "https://tngotv.com", "content-type": "application/json", "idempotency-key": "post-key-3" },
    body: JSON.stringify({ body: "Hello", image: "flares/a" }),
  }));
  assert.equal(extra.status, 400);
  const foreign = await db.memberRoute.POST(new Request("https://tngo.tv/api/v1/member-posts", {
    method: "POST",
    headers: { origin: "https://example.test", "content-type": "application/json", "idempotency-key": "post-key-4" },
    body: JSON.stringify({ body: "Hello from elsewhere" }),
  }));
  assert.equal(foreign.status, 403);
  db.use(null);
  const signedOut = await db.memberRoute.POST(post("Hello", "post-key-5"));
  assert.equal(signedOut.status, 401);
  db.use(member);
  const listed = await db.memberRoute.GET();
  const list = await listed.json();
  assert.equal(list.posts.length, 1);
  assert.equal(Object.hasOwn(list.posts[0], "recordUuid"), false);
  db.use(other);
  const empty = await db.memberRoute.GET();
  assert.deepEqual(await empty.json(), { posts: [] });
  db.raw.close();
});

test("only an owner can stop the record, and public pages do not name it", async () => {
  const db = await database();
  db.owner(false);
  const denied = await db.studioRoute.POST(new Request("https://tngo.tv/api/studio/member-post-record", {
    method: "POST",
    headers: { origin: "https://tngo.tv", "content-type": "application/json" },
    body: JSON.stringify({ action: "stop" }),
  }));
  assert.equal(denied.status, 403);
  assert.equal(db.raw.prepare("SELECT recording FROM known_record_control").get().recording, 1);
  db.owner(true);
  const register = await db.studioRoute.POST(new Request("https://tngo.tv/api/studio/member-post-record", {
    method: "POST",
    headers: { origin: "https://tngo.tv", "content-type": "application/json" },
    body: JSON.stringify({ action: "register" }),
  }));
  assert.equal(register.status, 400);
  const stopped = await db.studioRoute.POST(new Request("https://tngo.tv/api/studio/member-post-record", {
    method: "POST",
    headers: { origin: "https://tngo.tv", "content-type": "application/json" },
    body: JSON.stringify({ action: "stop" }),
  }));
  assert.equal(stopped.status, 200);
  const body = await stopped.json();
  assert.equal(body.recording, false);
  assert.equal(JSON.stringify(body).toLowerCase().includes("known"), false);
  const view = await db.studioRoute.GET(new Request("https://tngo.tv/api/studio/member-post-record"));
  assert.equal((await view.json()).recording, false);
  const names = db.raw.prepare("SELECT name FROM sqlite_master").all().map((row) => row.name).join(" ");
  assert.doesNotMatch(names, /friend|follower|webmention|message/i);
  for (const file of ["app/api/v1/member-posts/route.ts", "app/api/studio/member-post-record/route.ts"]) {
    const source = await readFile(new URL(`../${file}`, import.meta.url), "utf8");
    assert.doesNotMatch(source, /\bKnown\b|withknown|webmention|syndication|\bodoo\b/i);
  }
  const pages = [];
  async function walk(directory) {
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      const path = join(directory, entry.name);
      if (entry.isDirectory()) await walk(path);
      else if (entry.name === "page.tsx" || entry.name === "layout.tsx") pages.push(path);
    }
  }
  await walk(new URL("../app", import.meta.url).pathname);
  for (const path of pages) {
    const source = await readFile(path, "utf8");
    assert.equal(source.includes("Known"), false, path);
    assert.equal(source.toLowerCase().includes("withknown"), false, path);
    assert.equal(source.toLowerCase().includes("webmention"), false, path);
  }
  db.raw.close();
});

test("a short post rejects an empty body, too many tags, and a photo payload", async () => {
  const db = await database();
  assert.throws(() => db.parseMemberPost("   "), /POST_INVALID/);
  assert.throws(() => db.parseMemberPost(`${"a".repeat(501)}`), /POST_INVALID/);
  assert.throws(() => db.parseMemberPost("#a #b #c #d #e #f #g #h #i"), /POST_INVALID/);
  assert.throws(() => db.parseMemberPost("data:image/png;base64,aaaa"), /POST_INVALID/);
  const parsed = db.parseMemberPost("Hello #Range #range https://tngotv.com/a https://tngotv.com/a");
  assert.deepEqual(parsed.hashtags, ["Range"]);
  assert.deepEqual(parsed.links, ["https://tngotv.com/a"]);
  await assert.rejects(() => db.recordMemberPost("visitor-key", "Hello", "post-key-1"), /MEMBER_REQUIRED/);
  await assert.rejects(() => db.recordMemberPost(member.accountUserId, "Hello", "short"), /POST_INVALID/);
  db.raw.close();
});
