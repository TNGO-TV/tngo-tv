import { transpileFixture } from "./support/fixture-logger.mjs";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";

// Execute the actual page's handlers with deferred transport and deterministic hook
// state. These checks exercise client transitions; they do not claim browser acceptance.
async function harness({ clock = Date } = {}) {
  const states = [];
  const requests = [];
  let cursor = 0,
    started = false,
    effect,
    cleanup,
    stateWrites = 0;
  let timer;
  const dependencies = {
    window: {
      setInterval(callback) {
        timer = callback;
        return 1;
      },
      clearInterval() {
        timer = undefined;
      },
    },
    React,
    Date: clock,
    Link: ({ children, ...props }) => React.createElement("a", props, children),
    useState(initial) {
      const index = cursor++;
      if (!(index in states)) states[index] = typeof initial === "function" ? initial() : initial;
      return [
        states[index],
        (next) => {
          stateWrites++;
          states[index] = typeof next === "function" ? next(states[index]) : next;
        },
      ];
    },
    useRef(initial) {
      const index = cursor++;
      if (!(index in states)) states[index] = { current: initial };
      return states[index];
    },
    useCallback(fn) {
      return fn;
    },
    useEffect(fn) {
      if (!started) effect = fn;
    },
    fetch(url, init = {}) {
      return new Promise((resolve, reject) => {
        requests.push({
          url,
          method: init.method || "GET",
          init,
          respond(data, status = 200) {
            resolve(Response.json(data, { status }));
          },
          reject,
        });
      });
    },
  };
  const raw = await readFile(new URL("../app/studio/processing/page.tsx", import.meta.url), "utf8");
  const ast = ts.createSourceFile("page.tsx", raw, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const body = ast.statements
    .filter((node) => !ts.isImportDeclaration(node))
    .map((node) => node.getFullText(ast))
    .join("\n");
  const key = "__processing_ui_" + crypto.randomUUID().replaceAll("-", "");
  globalThis[key] = dependencies;
  const source = `const {${Object.keys(dependencies).join(",")}}=globalThis[${JSON.stringify(key)}];\n${body}`;
  const js = transpileFixture(source, {
    compilerOptions: {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.ESNext,
      jsx: ts.JsxEmit.React,
    },
  }).outputText;
  let component;
  try {
    component = (await import("data:text/javascript;base64," + Buffer.from(js).toString("base64")))
      .default;
  } finally {
    delete globalThis[key];
  }
  function render() {
    cursor = 0;
    return component();
  }
  render();
  started = true;
  cleanup = effect();
  return {
    requests,
    refreshHeartbeat: () => timer?.(),
    render,
    html: () => renderToStaticMarkup(render()),
    button: (label) =>
      find(render(), (element) => element.type === "button" && element.props.children === label),
    writes: () => stateWrites,
    unmount() {
      cleanup?.();
    },
    replayEffect() {
      cleanup?.();
      cleanup = effect();
    },
  };
}
function find(tree, predicate) {
  if (!React.isValidElement(tree)) return null;
  if (predicate(tree)) return tree;
  return (
    React.Children.toArray(tree.props.children)
      .map((child) => find(child, predicate))
      .find(Boolean) || null
  );
}
// Inspect displayed status messages separately from metadata such as datetime.
function statusMessages(h) {
  function collect(tree) {
    if (!React.isValidElement(tree)) return [];
    if (tree.props.role === "status") return [renderToStaticMarkup(tree)];
    return React.Children.toArray(tree.props.children).flatMap(collect);
  }
  return collect(h.render()).join(" ");
}
const tick = () => new Promise((resolve) => setImmediate(resolve));
const health = {
  jobs: { total: 14, processing: 4, stalled: 2, failed: 1, uncertainSubmissions: 3 },
  recovery: { heartbeat: "never_run", completedAt: null, running: 0 },
  checks: [],
};
function totals(h) {
  const panel = find(h.render(), (element) => element.props["aria-label"] === "Processing totals");
  if (!panel) return null;
  return React.Children.toArray(panel.props.children).map((article) => ({
    label: find(article, (element) => element.type === "span").props.children,
    count: find(article, (element) => element.type === "strong").props.children,
  }));
}
const knownTotals = [
  { label: "Processing", count: 4 },
  { label: "Older than 30 minutes", count: 2 },
  { label: "Failed", count: 1 },
  { label: "Unconfirmed submissions", count: 3 },
];
async function loaded(options) {
  const h = await harness(options);
  h.requests[0].respond(health);
  await tick();
  return h;
}

test("entry waits for authenticated health and never starts provider recovery", async () => {
  const h = await harness();
  assert.deepEqual(
    h.requests.map(({ method, url }) => ({ method, url })),
    [{ method: "GET", url: "/api/studio/media-recovery" }],
  );
  assert.equal(h.requests[0].init.cache, "no-store");
  assert.match(h.html(), /Loading processing health/);
  assert.equal(totals(h), null, "no fabricated totals before an actual GET response");
  assert.equal(h.button("Refresh").props.disabled, true);
  assert.equal(h.button("Check waiting videos").props.disabled, true);
  h.requests[0].respond(health);
  await tick();
  assert.deepEqual(totals(h), knownTotals);
  assert.doesNotMatch(h.html(), /Loading processing health/);
  assert.match(h.html(), /No completed recovery pass has been recorded/);
  assert.equal(h.button("Refresh").props.disabled, false);
  assert.equal(
    h.requests.some((request) => request.method === "POST"),
    false,
  );
});

test("failed initial GET ends loading and offers a retry without invented zero totals", async () => {
  for (const failure of ["http", "network"]) {
    const h = await harness();
    if (failure === "http") h.requests[0].respond({ message: "Service unavailable" }, 503);
    else h.requests[0].reject(new Error("Connection interrupted"));
    await tick();
    assert.ok(find(h.render(), (element) => element.props.role === "alert"));
    assert.doesNotMatch(h.html(), /Loading processing health/);
    assert.match(h.html(), /Processing health is unavailable\. Refresh to retry/);
    assert.equal(totals(h), null);
    assert.equal(h.button("Refresh").props.disabled, false);
    assert.equal(h.requests.length, 1);
    h.button("Refresh").props.onClick();
    assert.deepEqual(
      h.requests.map((request) => request.method),
      ["GET", "GET"],
    );
    h.requests[1].respond(health);
    await tick();
    assert.deepEqual(totals(h), knownTotals);
    assert.equal(
      find(h.render(), (element) => element.props.role === "alert"),
      null,
    );
  }
});

test("failed refresh retains the last successful totals and explicitly marks them stale", async () => {
  const h = await loaded();
  const firstLoadedAt = find(h.render(), (element) => element.type === "time").props.dateTime;
  h.button("Refresh").props.onClick();
  assert.deepEqual(totals(h), knownTotals);
  assert.match(h.html(), /Refreshing processing health/);
  h.requests[1].respond({ message: "Unavailable" }, 500);
  await tick();
  assert.deepEqual(totals(h), knownTotals);
  assert.match(h.html(), /Showing last loaded totals\. The latest check did not complete/);
  assert.ok(find(h.render(), (element) => element.props.role === "alert"));
  assert.equal(
    find(h.render(), (element) => element.type === "time").props.dateTime,
    firstLoadedAt,
  );
  assert.equal(h.button("Refresh").props.disabled, false);
  assert.equal(
    h.requests.some((request) => request.method === "POST"),
    false,
  );
});

test("recovery reports actual outcomes then reloads authoritative totals, suppressing duplicate clicks", async () => {
  const h = await loaded();
  const recover = h.button("Check waiting videos").props.onClick;
  const refresh = h.button("Refresh").props.onClick;
  recover();
  recover();
  refresh();
  assert.deepEqual(
    h.requests.map((request) => request.method),
    ["GET", "POST"],
    "same-tick handlers must not dispatch a second recovery or overlapping refresh",
  );
  assert.equal(h.button("Check waiting videos").props.disabled, true);
  assert.deepEqual(totals(h), knownTotals);
  h.requests[1].respond({ checked: 5, ready: 1, processing: 2, deferred: 1, attention: 1 });
  await tick();
  assert.deepEqual(
    h.requests.map((request) => request.method),
    ["GET", "POST", "GET"],
  );
  assert.match(h.html(), /Checked 5 jobs\. 1 ready; 2 processing; 1 deferred; 1 need review/);
  assert.deepEqual(
    totals(h),
    knownTotals,
    "a bounded recovery receipt cannot replace global totals",
  );
  assert.equal(
    h.button("Refresh").props.disabled,
    true,
    "remain busy until authoritative GET finishes",
  );
  h.requests[2].respond({
    ...health,
    jobs: { ...health.jobs, processing: 7, failed: 0 },
    recovery: { heartbeat: "recent", completedAt: "2026-10-07T00:00:00.000Z" },
  });
  await tick();
  assert.equal(totals(h).find((metric) => metric.label === "Processing").count, 7);
  assert.equal(totals(h).find((metric) => metric.label === "Failed").count, 0);
  assert.equal(h.button("Refresh").props.disabled, false);
});

test("409 recovery response reports busy and reloads without claiming fabricated outcome counts", async () => {
  const h = await loaded();
  h.button("Check waiting videos").props.onClick();
  h.requests[1].respond(
    { checked: 999, ready: 999, processing: 999, deferred: 999, attention: 999 },
    409,
  );
  await tick();
  assert.match(h.html(), /A recovery pass is already running/);
  assert.doesNotMatch(statusMessages(h), /Checked \d+ jobs|999/);
  assert.deepEqual(totals(h), knownTotals, "busy receipt cannot change displayed counts");
  assert.deepEqual(
    h.requests.map((request) => request.method),
    ["GET", "POST", "GET"],
  );
  h.requests[2].respond({ ...health, recovery: { heartbeat: "stale", running: 1 } });
  await tick();
  assert.deepEqual(totals(h), knownTotals);
  assert.match(h.html(), /A recovery pass is running/);
  assert.equal(h.button("Refresh").props.disabled, false);
});

test("409 outcome assertions ignore a deterministic .999Z loaded timestamp", async () => {
  const timestamp = "2026-10-24T00:00:00.999Z";
  class Clock extends Date {
    constructor(value = timestamp) {
      super(value);
    }
  }
  const h = await loaded({ clock: Clock });
  assert.equal(find(h.render(), (element) => element.type === "time").props.dateTime, timestamp);
  h.button("Check waiting videos").props.onClick();
  h.requests[1].respond(
    { checked: 999, ready: 999, processing: 999, deferred: 999, attention: 999 },
    409,
  );
  await tick();
  assert.match(
    h.html(),
    /\.999Z/,
    "the colliding timestamp must be present in actual rendered HTML",
  );
  assert.match(statusMessages(h), /A recovery pass is already running/);
  assert.doesNotMatch(statusMessages(h), /Checked \d+ jobs|999/);
  assert.deepEqual(totals(h), knownTotals);
  assert.deepEqual(
    h.requests.map((request) => request.method),
    ["GET", "POST", "GET"],
  );
  h.requests[2].respond(health);
  await tick();
  assert.equal(find(h.render(), (element) => element.type === "time").props.dateTime, timestamp);
  assert.doesNotMatch(statusMessages(h), /Checked \d+ jobs|999/);
  assert.deepEqual(totals(h), knownTotals);
  assert.equal(h.button("Refresh").props.disabled, false);
});

test("failed or incomplete recovery receipts preserve totals and do not claim success", async () => {
  for (const [response, status] of [
    [{ message: "Not available" }, 503],
    [{ checked: 5, ready: 1, attention: 1 }, 200],
  ]) {
    const h = await loaded();
    h.button("Check waiting videos").props.onClick();
    h.requests[1].respond(response, status);
    await tick();
    assert.ok(find(h.render(), (element) => element.props.role === "alert"));
    assert.deepEqual(totals(h), knownTotals);
    assert.doesNotMatch(h.html(), /Checked \d+ jobs/);
    assert.match(h.html(), /Showing last loaded totals/);
    assert.equal(h.button("Check waiting videos").props.disabled, false);
  }
});

test("malformed health cannot replace existing totals or become initial fake metrics", async () => {
  const check = {
    jobId: "fixture_deferred",
    outcome: "deferred",
    errorCode: null,
    consecutiveFailures: 3,
    checkedAt: "2026-10-07T00:00:00.000Z",
    nextCheckAt: "2026-10-07T00:15:00.000Z",
  };
  const invalid = [
    { ...health, jobs: { ...health.jobs, processing: -1 } },
    { ...health, jobs: { ...health.jobs, failed: "0" } },
    { ...health, jobs: { total: 0 } },
    { ...health, recovery: { heartbeat: "made_up" } },
    { ...health, checks: null },
    { ...health, checks: [null] },
    { ...health, checks: [{ ...check, consecutiveFailures: { value: 3 } }] },
    { ...health, checks: [{ ...check, consecutiveFailures: -1 }] },
    { ...health, checks: [{ ...check, consecutiveFailures: 1.5 }] },
    { ...health, checks: [{ ...check, errorCode: { value: "RECOVERY_PROVIDER_ERROR" } }] },
    { ...health, checks: [{ ...check, outcome: "scheduled" }] },
    { ...health, checks: [{ ...check, checkedAt: "not-a-date" }] },
    { ...health, checks: [{ ...check, nextCheckAt: { timestamp: 1 } }] },
    { ...health, checks: [{ ...check, nextCheckAt: "not-a-date" }] },
    { ...health, recovery: { heartbeat: "recent", running: { count: 1 } } },
    { ...health, recovery: { heartbeat: "recent", running: -1 } },
    { ...health, recovery: { heartbeat: "recent", completedAt: { timestamp: 1 } } },
    { ...health, recovery: { heartbeat: "recent", completedAt: "not-a-date" } },
  ];
  for (const payload of invalid) {
    const h = await loaded();
    h.button("Refresh").props.onClick();
    h.requests[1].respond(payload);
    await tick();
    assert.deepEqual(totals(h), knownTotals);
    assert.match(h.html(), /incomplete data/);
    assert.equal(h.button("Refresh").props.disabled, false);
  }
  const initial = await harness();
  initial.requests[0].respond(invalid[0]);
  await tick();
  assert.equal(totals(initial), null);
  assert.doesNotMatch(initial.html(), /Loading processing health/);
});

test("unmount ignores pending read and recovery responses without starting another request", async () => {
  const initial = await harness();
  initial.unmount();
  const initialWrites = initial.writes();
  initial.requests[0].respond(health);
  await tick();
  assert.equal(initial.writes(), initialWrites);
  assert.equal(initial.requests.length, 1);
  const recovery = await loaded();
  recovery.button("Check waiting videos").props.onClick();
  recovery.unmount();
  const recoveryWrites = recovery.writes();
  recovery.requests[1].respond({ checked: 1, ready: 1, processing: 0, deferred: 0, attention: 0 });
  await tick();
  assert.equal(recovery.writes(), recoveryWrites);
  assert.deepEqual(
    recovery.requests.map((request) => request.method),
    ["GET", "POST"],
  );
});

test("effect replay cannot let an older request overwrite newer totals or clear the newer busy state", async () => {
  for (const order of ["stale_first", "newer_first"]) {
    const h = await harness();
    h.replayEffect();
    assert.deepEqual(
      h.requests.map((request) => request.method),
      ["GET", "GET"],
    );
    const newer = { ...health, jobs: { ...health.jobs, processing: 8 } };
    if (order === "stale_first") {
      h.requests[0].respond(health);
      await tick();
      assert.equal(totals(h), null);
      assert.equal(h.button("Refresh").props.disabled, true);
      h.requests[1].respond(newer);
    } else {
      h.requests[1].respond(newer);
      await tick();
      assert.equal(totals(h).find((metric) => metric.label === "Processing").count, 8);
      h.requests[0].respond(health);
    }
    await tick();
    assert.equal(totals(h).find((metric) => metric.label === "Processing").count, 8);
    assert.equal(h.button("Refresh").props.disabled, false);
  }
});

test("deferred recovery check shows recorded failures and earliest eligibility without promising a scheduled retry", async () => {
  const check = {
    jobId: "fixture_deferred",
    outcome: "deferred",
    errorCode: "RECOVERY_STATUS_UNAVAILABLE",
    consecutiveFailures: 3,
    checkedAt: "2026-10-07T00:00:00.000Z",
    nextCheckAt: "2026-10-07T00:15:00.000Z",
  };
  const h = await harness();
  h.requests[0].respond({ ...health, checks: [check] });
  await tick();
  const issue = find(h.render(), (element) => element.type === "li");
  assert.ok(issue);
  const html = renderToStaticMarkup(issue);
  assert.match(html, /Waiting for another recovery pass/);
  assert.match(html, /provider status could not be read/);
  assert.match(html, /Job fixture_deferred · 3 unsuccessful checks/);
  assert.match(html, /Eligible to check after/);
  assert.equal(find(issue, (element) => element.type === "time").props.dateTime, check.nextCheckAt);
  assert.doesNotMatch(html, /scheduled|will retry|automatically/i);
  assert.deepEqual(totals(h), knownTotals);
  assert.deepEqual(
    h.requests.map((request) => request.method),
    ["GET"],
  );
});

test("an open processing page marks a missed recovery pass on its next health refresh", async () => {
  const h = await harness();
  h.requests[0].respond({ ...health, recovery: { heartbeat: "recent" } });
  await tick();
  assert.match(h.html(), /data-heartbeat="recent"/);
  h.refreshHeartbeat();
  assert.equal(h.requests[1].method, "GET");
  h.requests[1].respond({ ...health, recovery: { heartbeat: "stale" } });
  await tick();
  assert.match(h.html(), /data-heartbeat="stale"/);
  h.unmount();
  h.refreshHeartbeat();
  assert.equal(h.requests.length, 2);
});
