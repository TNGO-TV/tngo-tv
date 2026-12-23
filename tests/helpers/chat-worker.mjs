/** The built website with Social chat switched on, two people who follow each
 * other, and one event. Disposable: nothing leaves this machine. */
import { AGE_COOKIE } from "../../scripts/acceptance/rendered-pages-rules.mjs";
import { startCheckerWorker } from "./trigger-page-worker.mjs";

export const PEOPLE = ["social", "peer"].map((name) => ({
  route: "/social/messages",
  fixture: "tests/fixtures/pages/social.sql",
  identity: { id: "fixture_" + name, email: name + "@tngo.test" },
}));

export async function chatWorker(bindings = { TNGO_E2EE_ENABLED: "true" }, extra = {}) {
  return startCheckerWorker(
    process.cwd(),
    [...PEOPLE, ...(extra.pages ?? [])],
    {},
    {
      bindings,
      exports: { ChatLog: { type: "durable-object", storage: "sqlite" } },
      env: { CHAT_LOG: { type: "durable-object", worker: "", exportName: "ChatLog" } },
      seedDatabase: async (db) => {
        db.exec(
          `UPDATE social_profiles SET account_user_id='trigger:user_fixturepeer' WHERE id='fixture_peer';
           INSERT INTO events(id,name,date,location,discipline,published,updated_at,updated_by)
           VALUES('event-chat','Winter Match','2027-01-01','Fixture','rifle',1,'2026-12-01','fixture')`,
        );
        await extra.seedDatabase?.(db);
      },
    },
  );
}

/** A signed-in browser of its own, as if on another computer. */
export async function person(worker, browser, who, options = {}) {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
    ...options,
  });
  await worker.configure(context, PEOPLE[who]);
  await context.addCookies([{ name: AGE_COOKIE, value: "1", url: worker.origin, sameSite: "Lax" }]);
  return context;
}
