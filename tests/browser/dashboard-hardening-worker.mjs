// Isolated dashboard harness based on scripts/local-page-worker.mjs.
// Adds the owned synthetic report fixture; keeps local-only bindings and denied outbound providers.
import assert from "node:assert/strict";
import { generateKeyPairSync, randomBytes } from "node:crypto";
import { execFileSync } from "node:child_process";
import { DatabaseSync } from "node:sqlite";
import path from "node:path";
import { readFile, mkdir, mkdtemp, readdir, rm } from "node:fs/promises";
import { createWorker, Log, LogLevel, textBindings } from "../support/miniflare.mjs";
import {
  checkerSessions,
  checkerIdentity,
  checkerAccountId,
} from "../../scripts/local-sessions.mjs";
function dashboardIdentity(page) {
  return page.signedOut === true ? null : checkerIdentity(page);
}

export async function startDashboardWorker(
  root,
  pages,
  setup = {},
  {
    freshInvitees = [],
    mailDirectory,
    localStripe,
    localMux,
    localDeletion,
    directorEnabled = false,
    directorService,
  } = {},
) {
  let state, server;
  async function close() {
    try {
      await server?.dispose();
    } finally {
      if (state) await rm(state, { recursive: true, force: true });
    }
  }
  try {
    const config = path.join(root, "dist/server/wrangler.json");
    const settings = JSON.parse(await readFile(config, "utf8"));
    assert.equal(settings.d1_databases?.length, 1, "One local D1 binding required");
    assert.equal(
      settings.d1_databases[0].database_id,
      "00000000-0000-4000-8000-000000000000",
      "Generated local bindings required",
    );
    assert.deepEqual(settings.vars, {}, "Hosted variables must not enter the checker");
    const temporaryRoot =
      process.env.TNGO_CHECKER_TMPDIR ?? path.join(root, ".sites-runtime/checker-tmp");
    await mkdir(temporaryRoot, { recursive: true });
    state = await mkdtemp(path.join(temporaryRoot, "tngo-checker-"));
    const identities = pages.map((page) => dashboardIdentity(page)).filter(Boolean);
    const sessions = checkerSessions(identities, localDeletion);
    const filmFixture = pages.some(
      (page) => page.fixture === "tests/fixtures/pages/zinzan-film.sql",
    );
    const playbackBindings =
      filmFixture || localMux
        ? {
            MUX_SIGNING_KEY_ID: "CheckerSigning01",
            MUX_SIGNING_PRIVATE_KEY: generateKeyPairSync("rsa", { modulusLength: 2048 })
              .privateKey.export({ type: "pkcs8", format: "der" })
              .toString("base64"),
          }
        : {};
    const databaseStarted = performance.now();
    execFileSync(
      process.execPath,
      [
        path.join(root, "scripts/local-d1.mjs"),
        path.join(state, "v3/d1"),
        settings.d1_databases[0].database_id,
        settings.compatibility_date,
      ],
      {
        cwd: root,
        stdio: "pipe",
        timeout: 120000,
        killSignal: "SIGKILL",
      },
    );
    setup.databaseInitializationMs = Math.round(performance.now() - databaseStarted);
    const databaseDirectory = path.join(state, "v3/d1/miniflare-D1DatabaseObject");
    const candidates = [];
    for (const file of await readdir(databaseDirectory)) {
      if (!file.endsWith(".sqlite")) continue;
      const candidate = new DatabaseSync(path.join(databaseDirectory, file), { readOnly: true });
      try {
        if (
          candidate
            .prepare("SELECT name FROM sqlite_master WHERE name='fixture_check_local_identity'")
            .get()
        )
          candidates.push(file);
      } finally {
        candidate.close();
      }
    }
    assert.equal(candidates.length, 1, "One disposable local DB required");
    const db = new DatabaseSync(path.join(databaseDirectory, candidates[0]));
    try {
      db.exec("DROP TABLE fixture_check_local_identity; PRAGMA foreign_keys=ON");
      for (const file of (await readdir(path.join(root, "drizzle")))
        .filter((file) => /^\d.*\.sql$/.test(file))
        .sort()) {
        db.exec(await readFile(path.join(root, "drizzle", file), "utf8"));
        if (file.startsWith("0000_"))
          db.prepare("INSERT INTO organizations (id,slug,name,kind) VALUES (?,?,?,?)").run(
            "org_tngo",
            "tngo",
            "TNGO",
            "platform",
          );
      }
      // Checker fixtures (tests/fixtures/pages) give parameterised and signed-in pages the records
      // their pages show. They enter only this disposable database.
      for (const fixture of new Set(
        pages
          .flatMap(
            (page) =>
              page.fixture ??
              (/^\/(channel|course|business|creator)-studio/.test(page.route)
                ? "tests/fixtures/pages/course-studio.sql"
                : null),
          )
          .filter(Boolean),
      )) {
        assert.match(
          fixture,
          /^(?:tests\/fixtures\/pages\/[\w-]+|tests\/browser\/dashboard-hardening-fixture)\.sql$/,
          "Only registered checker fixtures and this suite’s synthetic reporting fixture are allowed",
        );
        db.exec(await readFile(path.join(root, fixture), "utf8"));
      }
      const fresh = new Set(freshInvitees.map(checkerAccountId));
      for (const identity of new Set(identities.map(checkerAccountId))) {
        if (fresh.has(identity)) continue;
        db.prepare(
          "INSERT INTO memberships(account_user_id,status,current_period_end,cancel_at_period_end,stripe_customer_id,stripe_subscription_id,stripe_event_created,version) VALUES (?,'active','2099-01-01',0,?,?,0,1)",
        ).run(identity, "customer-" + identity, "sub-" + identity);
        db.prepare(
          "INSERT INTO community_member_profiles(account_user_id,display_name,created_at,updated_at) VALUES (?,?,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP)",
        ).run(identity, "Checker member");
        db.prepare(
          "INSERT INTO community_verifications(account_user_id,status,version,requested_at,reviewed_at,reviewer_account_id,method,evidence_reference,expires_at) VALUES (?,'approved',1,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP,'fixture-reviewer','assisted_identity_review','fixture','2099-01-01')",
        ).run(identity);
      }
      if (identities.some((identity) => identity.id === "fixture_owner")) {
        db.prepare(
          "INSERT OR IGNORE INTO organization_memberships (id,organization_id,user_email,account_user_id,role,status) VALUES (?,?,?,?,?,?)",
        ).run(
          "fixture_owner",
          "org_tngo",
          "owner@tngo.test",
          checkerAccountId(identities.find((identity) => identity.id === "fixture_owner")),
          "owner",
          "active",
        );
      }
      assert.deepEqual(db.prepare("PRAGMA foreign_key_check").all(), []);
    } finally {
      db.close();
    }
    const serverStarted = performance.now();
    const modulesRoot = path.dirname(config);
    const files = (await readdir(modulesRoot, { recursive: true })).filter((file) =>
      file.endsWith(".js"),
    );
    server = createWorker(
      {
        compatibilityDate: settings.compatibility_date,
        compatibilityFlags: settings.compatibility_flags,
        manifest: {
          mainModule: settings.main,
          modulesRoot,
          modules: Object.fromEntries(
            await Promise.all(
              files.map(async (file) => [
                file,
                { type: "esm", contents: await readFile(path.join(modulesRoot, file), "utf8") },
              ]),
            ),
          ),
        },
        assets: {
          directory: path.resolve(modulesRoot, settings.assets.directory),
          hasUserWorker: true,
        },
        env: {
          DB: { type: "d1", id: settings.d1_databases[0].database_id },
          BUCKET: { type: "r2", name: "checker-local" },
          ASSETS: { type: "assets" },
          ...(directorService
            ? { TNGO_DIRECTOR_OPLI: { type: "fetcher", handler: directorService } }
            : {}),
          ...textBindings({
            ...sessions.bindings,
            TNGO_SOCIAL_TOKEN_KEK_V1: randomBytes(32).toString("base64url"),
            ...(directorEnabled ? { TNGO_STUDIO_DIRECTOR_ENABLED: "true" } : {}),
            ...playbackBindings,
            ...localDeletion?.bindings,
            ...localStripe?.bindings,
            ...localMux?.bindings,
          }),
          ...(mailDirectory
            ? {
                IMAGES: { type: "images" },
                EMAIL: {
                  type: "send-email",
                  allowedDestinationAddresses: freshInvitees.map((user) => user.email),
                },
              }
            : {}),
        },
      },
      {
        host: "127.0.0.1",
        port: 0,
        // Local mail writes into this run’s private inbox. Miniflare info logs include bodies.
        ...(mailDirectory
          ? { https: true, resourceTmpPath: mailDirectory, log: new Log(LogLevel.ERROR) }
          : {}),
        resourcePersistencePath: path.join(state, "v3"),
        dev: {
          outboundService: {
            type: "fetcher",
            handler: (request) => {
              const origin = new URL(request.url).origin;
              if (localStripe && origin === "https://api.stripe.com")
                return localStripe.respond(request);
              if (localMux && origin === "https://api.mux.com")
                return localMux.respond(request, (url) => server.dispatchFetch(url));
              return sessions.outbound(request);
            },
          },
        },
      },
    );
    const origin = (await server.ready).origin;
    setup.serverStartupMs = Math.round(performance.now() - serverStarted);

    return {
      origin,
      close,
      ...(mailDirectory
        ? {
            localDatabase: await server.getD1Database("DB"),
            localMedia: await server.getR2Bucket("BUCKET"),
          }
        : {}),
      hasIdentity: (page) => Boolean(dashboardIdentity(page)),
      configure: (context, page) =>
        sessions.configure(context, origin, dashboardIdentity(page), Boolean(mailDirectory)),
    };
  } catch (error) {
    await close();
    throw error;
  }
}
