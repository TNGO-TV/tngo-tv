import { readFileSync, readdirSync } from "node:fs";
import { createHash } from "node:crypto";
import { pathToFileURL } from "node:url";
import { isDeepStrictEqual } from "node:util";
import { spawnSync } from "node:child_process";
import { toProductionConfig, assertProduction } from "../cloudflare-production-config.mjs";
class GateFailure extends Error {}
function check(value, label) {
  if (!value) throw new GateFailure(label);
}
const read = (file) => readFileSync(file, "utf8");
const json = (file) => JSON.parse(read(file));
const site = "https://tngo.tv";
export function inputs(built) {
  const vite = read("vite.config.ts");
  const bindings = read("build/local-bindings.ts");
  check(
    /config:\s*localBindingConfig/.test(vite) && /d1:\s*"DB",\s*r2:\s*"BUCKET"/.test(bindings),
    "local bindings",
  );
  for (const field of ["d1", "r2"]) check(vite.includes("binding: " + field + ","), "Vite storage");
  const binding = (key) => ({
    binding: vite.match(new RegExp(key + ':\\s*\\{\\s*binding:\\s*"([^"]+)"'))?.[1],
  });
  const base = {
    assets: binding("assets"),
    images: binding("images"),
    main: vite.match(/main:\s*"([^"]+)"/)?.[1],
    compatibility_flags: JSON.parse(
      vite.match(/compatibility_flags:\s*(\[[^\]]+\])/)?.[1] ?? "null",
    ),
  };
  check(
    base.main === "./worker/index.ts" &&
      base.images.binding === "IMAGES" &&
      base.assets.binding === "ASSETS",
    "Vite bindings",
  );
  const verifier = read("scripts/security/verify_android_binary.py");
  const forbidden = verifier.match(/^FORBIDDEN = \{([^}]+)\}/m)?.[1];
  check(forbidden && /^(?:\s*'[A-Z_]+'\s*,)+\s*$/.test(forbidden), "Android verifier format");
  return {
    entries: json("drizzle/meta/_journal.json").entries,
    files: readdirSync("drizzle")
      .filter((name) => name.endsWith(".sql"))
      .sort(),
    migration: json("deploy/cloudflare-production/wrangler.migrations.json"),
    config: toProductionConfig(built ? json(built) : base),
    settings: read("docs/SETTINGS.md"),
    app: json("mobile/app.json").expo,
    eas: json("mobile/eas.json"),
    permissions: [...forbidden.matchAll(/'([A-Z_]+)'/g)].map((m) => "android.permission." + m[1]),
  };
}
function mobile({ app, eas, permissions }) {
  const { ios, android } = app;
  check(
    ios.bundleIdentifier === "tv.tngo.app" && android.package === ios.bundleIdentifier,
    "store identity",
  );
  check(
    isDeepStrictEqual(ios.infoPlist, { ITSAppUsesNonExemptEncryption: true }),
    "iOS encryption or permission drift",
  );
  check(
    isDeepStrictEqual(
      ios.privacyManifests.NSPrivacyAccessedAPITypes,
      [
        ["UserDefaults", "CA92.1"],
        ["FileTimestamp", "C617.1"],
      ].map(([category, reason]) => ({
        NSPrivacyAccessedAPIType: "NSPrivacyAccessedAPICategory" + category,
        NSPrivacyAccessedAPITypeReasons: [reason],
      })),
    ),
    "required reasons",
  );
  const video = app.plugins.find((p) => p[0] === "expo-video")?.[1];
  check(
    video?.supportsBackgroundPlayback === false && video.supportsPictureInPicture === false,
    "background media",
  );
  check(
    permissions.length === 11 &&
      new Set(permissions).size === 11 &&
      !android.permissions?.length &&
      isDeepStrictEqual([...android.blockedPermissions].sort(), permissions.sort()),
    "Android permission drift",
  );
  check(app.plugins.includes("./plugins/with-disable-android-backup"), "backup policy");
  check(
    eas.build.base.env.EXPO_PUBLIC_TNGO_API_ORIGIN === site &&
      eas.build.production.android.buildType === "app-bundle",
    "store bundle",
  );
  for (const p of [eas.build.testflight, eas.build.production]) {
    check(
      p.extends === "base" &&
        p.distribution === "store" &&
        p.ios.simulator === false &&
        p.ios.buildConfiguration === "Release" &&
        p.autoIncrement === true &&
        p.credentialsSource === "remote" &&
        p.environment === "production" &&
        !p.developmentClient &&
        !p.env,
      "store profile",
    );
  }
}
export function offline(x) {
  const { entries, files, config: c, migration, settings } = x;
  // Reserved migration numbers have gaps. Pin the ordered names through 0256 even if both sources lose a file.
  const tags = entries.map((e) => e.tag);
  check(
    tags[165] === "0256_scale_progress_and_captions" &&
      createHash("sha256")
        .update(JSON.stringify(tags.slice(0, 166)))
        .digest("hex") === "51a74b754b74cc788e20cd11094014e386b5772668c701cb8c02249c05039bb9",
    "historical migration drift",
  );
  check(
    files.length === entries.length &&
      entries.every(
        ({ idx, tag }, i) =>
          idx === i && files[i] === tag + ".sql" && read("drizzle/" + files[i]).trim(),
      ),
    "journal/file mismatch",
  );
  assertProduction(c);
  const same = (a, b, label) => check(isDeepStrictEqual(a, b), label);
  const db = {
    binding: "DB",
    database_name: "tngo-tv",
    database_id: "1a8c5a4d-d405-4d0f-a3f4-4a1d48318bb5",
  };
  same(migration.d1_databases, [{ ...db, migrations_dir: "../../drizzle" }], "migration DB");
  same(c.d1_databases, [db], "Worker DB");
  same(c.r2_buckets, [{ binding: "BUCKET", bucket_name: "tngo-tv" }], "R2");
  same(
    c.durable_objects.bindings,
    [
      { name: "TRIGGER_AUTH_STATE", class_name: "TriggerAuthState" },
      { name: "CHAT_LOG", class_name: "ChatLog" },
    ],
    "DO",
  );
  same(c.send_email, [{ name: "EMAIL", allowed_sender_addresses: ["no-reply@tngo.tv"] }], "email");
  check(
    c.assets?.binding === "ASSETS" &&
      c.images?.binding === "IMAGES" &&
      c.workers_dev === false &&
      c.preview_urls === false,
    "public bindings",
  );
  for (const [key, value] of Object.entries(c)) {
    if (Array.isArray(value) && value.length)
      check(
        [
          "compatibility_flags",
          "r2_buckets",
          "d1_databases",
          "rules",
          "migrations",
          "send_email",
        ].includes(key),
        "unexpected binding group",
      );
  }
  same(c.vars, { TNGO_E2EE_ENABLED: "true" }, "unexpected runtime flags");
  same(c.compatibility_flags, ["nodejs_compat"], "compatibility flags");
  for (const name of [
    "ASSETS",
    "DB",
    "BUCKET",
    "IMAGES",
    "CHAT_LOG",
    "TRIGGER_AUTH_STATE",
    "EMAIL",
    "TNGO_E2EE_ENABLED",
  ]) {
    check(
      settings.split("\n").some((row) => row.startsWith("| `" + name + "` ")),
      "undocumented binding " + name,
    );
  }
  mobile(x);
  return entries.length;
}
export async function live(origin, request = fetch) {
  check(origin === site, "unexpected origin");
  const failed = [];
  for (const path of ["/", "/brands", "/api/v1/catalog/home"]) {
    try {
      const response = await request(site + path, {
        redirect: "manual",
        signal: AbortSignal.timeout(15000),
      });
      const get = (name) => response.headers.get(name) ?? "";
      const policy = get("cache-control");
      const html = path !== "/api/v1/catalog/home";
      const safe =
        !response.headers.has("set-cookie") &&
        (html
          ? /\bprivate\b/i.test(policy) &&
            /\bno-store\b/i.test(policy) &&
            /^(hit|miss|stale)$/.test(get("x-tngo-edge"))
          : /\bpublic\b/.test(policy) &&
            /s-maxage=30\b/.test(policy) &&
            /stale-while-revalidate=120\b/.test(policy));
      const body = await response.text();
      const ok =
        response.status === 200 &&
        get("x-content-type-options") === "nosniff" &&
        /max-age=[1-9]/i.test(get("strict-transport-security")) &&
        get("content-security-policy") &&
        safe &&
        ["cookie", "authorization"].every((v) =>
          get("vary").toLowerCase().split(/, */).includes(v),
        ) &&
        !/D1_ERROR|SQLITE_ERROR|Internal Server Error|Uncaught (?:Type)?Error|Cloudflare Error 1\d{3}/i.test(
          body,
        );
      console.log(path, response.status, ok ? "PASS" : "FAIL");
      if (!ok) failed.push(path);
    } catch {
      failed.push(path);
      console.error(path, "unavailable");
    }
  }
  check(!failed.length, "live checks incomplete");
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const args = process.argv.slice(2);
    check(
      !args.length ||
        (args.length === 2 && ["--live-origin", "--built-config"].includes(args[0])) ||
        (args.length === 1 && args[0] === "--synthetic"),
      "arguments",
    );
    const count = offline(inputs(args[0] === "--built-config" ? args[1] : undefined));
    console.log(
      "Offline PASS",
      count,
      "journal entries, production configuration and mobile source. Live D1, backup/restore, serving SHA and signed binaries unverified.",
    );
    if (args[0] === "--live-origin") await live(args[1]);
    if (args[0] === "--synthetic") {
      const suites = [
        "edge-cache-cutover-and-mobile-release",
        "trigger-web-auth",
        "public-watch-film",
        "chat-hardening-a3",
        "public-flares",
        "tngo-enquiries.integration",
        "account-deletion-erasure-a1",
      ];
      const result = spawnSync(
        process.execPath,
        [
          "--import=./tests/support/d1-changes.mjs",
          "--test",
          ...suites.map((s) => "tests/" + s + ".test.mjs"),
        ],
        { stdio: "inherit" },
      );
      check(result.status === 0, "synthetic journeys");
    }
  } catch (error) {
    console.error(
      "Cutover check failed.",
      error instanceof GateFailure ? error.message : "Invalid input. Inspect local configuration.",
    );
    process.exitCode = 1;
  }
}
