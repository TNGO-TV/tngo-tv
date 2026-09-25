import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = (relative) => readFile(new URL(relative, import.meta.url), "utf8");

test("Academy opportunity creation is owner-only and always starts as a draft", async () => {
  const createRoute = await read("../app/api/academy-studio/opportunities/route.ts");

  assert.match(createRoute, /requireAcademyOwner\(request,\{sameOrigin:true\}\)/);
  assert.match(createRoute, /validAcademyIdempotencyKey\(key\)/);
  assert.doesNotMatch(createRoute, /status\?:unknown|input\.status|statuses=new Set/);
  assert.match(createRoute, /status:"draft"/);
  assert.match(createRoute, /'sponsored','draft',0/);
  assert.doesNotMatch(createRoute, /'sponsored',\?,0/);
  assert.match(createRoute, /status:"draft",version:1/);
  assert.match(createRoute, /activation:\{automatic:false\}/);
});

test("opening an Academy opportunity is an audited optimistic transition", async () => {
  const route = await read(
    "../app/api/academy-studio/opportunities/[opportunityId]/route.ts",
  );

  assert.match(route, /export async function PATCH/);
  assert.match(
    route,
    /requireAcademyOwner\(request, \{ sameOrigin: true \}\)/,
  );
  assert.match(route, /validAcademyIdempotencyKey\(idempotencyKey\)/);
  assert.match(route, /assertExactKeys\(input, \["action", "expectedVersion"\]\)/);
  assert.match(route, /input\.action !== "open"/);
  assert.match(route, /Number\.isSafeInteger\(expectedVersion\)/);
  assert.match(
    route,
    /UPDATE academy_marketing_opportunities[\s\S]*?SET status = 'open',[\s\S]*?version = version \+ 1[\s\S]*?status = 'draft'[\s\S]*?version = \?/,
  );
  assert.match(route, /INSERT INTO audit_events/);
  assert.match(route, /academy\.marketing_opportunity\.opened/);
  assert.match(route, /brand_channel_id IS NULL/);
  assert.match(route, /reserved_by IS NULL/);
  assert.match(route, /activated_by IS NULL/);
  assert.match(route, /automatic_activation = 0/);
  assert.match(route, /hasOpenAudit\(db, opportunityId, idempotencyKey, auth.actor\)/);
  assert.match(route, /return opportunityResponse\(opportunity, true\)/);
  assert.doesNotMatch(
    route,
    /SET\s+[^\`]*(?:brand_channel_id|reserved_by|activated_by)\s*=/,
  );
});

test("Course Studio separates draft creation from opening and hides unsupported lessons", async () => {
  const [studio, styles] = await Promise.all([
    read("../app/course-studio/course-studio.tsx"),
    read("../app/course-studio/course-studio.css"),
  ]);
  const marketing = studio.slice(studio.indexOf("function Marketing"));

  assert.doesNotMatch(marketing, /name="status"|form\.get\("status"\)/);
  assert.match(marketing, /saved as a private draft/);
  assert.match(marketing, /"Open to brands"/);
  assert.match(
    marketing,
    /\/api\/academy-studio\/opportunities\/\$\{encodeURIComponent\(item\.id\)\}/,
  );
  assert.match(marketing, /\{ action: "open", expectedVersion: item\.version \}/);
  assert.match(marketing, /No brand was assigned, reserved or activated\./);
  assert.match(marketing, /Every new opportunity starts as a private draft\./);
  assert.match(styles, /\.csOpportunityActions/);

  assert.doesNotMatch(studio, /<option value="quiz">/);
  assert.doesNotMatch(studio, /<option value="live">/);
  assert.match(studio, /retryKeys = useRef/);
  assert.match(studio, /priorKey\?\.fingerprint === fingerprint/);
  assert.match(studio, /headers: \{ "idempotency-key": idempotencyKey \}/);
  assert.ok(
    (studio.match(/if \(succeeded\)\s*(?:\{\s*)?formElement\.reset\(\)/g) ?? []).length >= 4,
    "failed Studio actions must preserve form data for a safe retry",
  );
});

test("Course Studio keeps the 659px rail nav scroll local to its zero-minimum track", async () => {
  const styles = await read("../app/course-studio/course-studio.css");
  const viewportWidth = 659;

  assert.ok(viewportWidth <= 850 && viewportWidth > 620);
  assert.match(
    styles,
    /@media\(max-width:850px\)\{\.csShell\{grid-template-columns:minmax\(0,1fr\)\}/,
  );
  assert.match(
    styles,
    /@media\(max-width:850px\)[\s\S]*?\.csRail\{[^}]*min-width:0/,
  );
  assert.match(
    styles,
    /@media\(max-width:850px\)[\s\S]*?\.csRail nav\{[^}]*max-width:100%;[^}]*min-width:0;[^}]*overflow-x:auto;[^}]*width:100%/,
  );
  assert.doesNotMatch(
    styles,
    /@media\(max-width:850px\)\{\.csShell\{grid-template-columns:1fr\}/,
  );
});
