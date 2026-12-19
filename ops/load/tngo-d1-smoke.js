// Audit #32. Invoked only by tests/browser/dashboard-hardening-load.mjs.
// No base URL, host, credentials, production or shared-service options.
import http from "k6/http";
import { check, fail } from "k6";
import { Rate, Counter } from "k6/metrics";
const fixture = JSON.parse(open("../../.sites-runtime/dashboard-load/fixture.json"));
if (
  fixture.kind !== "tngo-disposable-checker" ||
  !/^http:\/\/127\.0\.0\.1:\d+$/.test(fixture.origin) ||
  Date.now() - fixture.createdAt > 120000 ||
  fixture.createdAt > Date.now()
)
  fail("A fresh isolated loopback fixture is required");
const errors = new Rate("unexpected_errors");
const limited = new Counter("rate_limited_writes");
const accepted = new Counter("accepted_writes");
export const options = {
  scenarios: {
    reads: { executor: "constant-vus", vus: 8, duration: "20s", exec: "readDashboard" },
    writes: {
      executor: "shared-iterations",
      vus: 1,
      iterations: 25,
      maxDuration: "20s",
      exec: "writeFunnel",
    },
  },
  thresholds: {
    unexpected_errors: ["rate==0"],
    checks: ["rate==1"],
    rate_limited_writes: ["count==15"],
    accepted_writes: ["count==10"],
    "http_req_duration{operation:read}": ["p(95)<1500"],
  },
  summaryTrendStats: ["med", "p(95)", "p(99)", "max"],
};
const headers = {
  Cookie: fixture.cookie,
  Origin: fixture.origin,
  "Content-Type": "application/json",
};
export function setup() {
  const response = http.get(fixture.origin + "/api/account/access", { headers, redirects: 0 });
  if (response.status !== 200 || response.json("accountType") !== "Platform owner")
    fail("Synthetic owner fixture unavailable");
}
export function readDashboard() {
  const response = http.get(fixture.origin + "/api/studio/overview", {
    headers,
    redirects: 0,
    tags: { operation: "read" },
    responseCallback: http.expectedStatuses(200),
  });
  errors.add(!check(response, { "isolated dashboard read 200": (r) => r.status === 200 }));
}
export function writeFunnel() {
  const response = http.post(
    fixture.origin + "/api/funnel",
    JSON.stringify({ event: "signup_completed" }),
    {
      headers,
      redirects: 0,
      tags: { operation: "write" },
      responseCallback: http.expectedStatuses(200, 429),
    },
  );
  if (response.status === 429) limited.add(1);
  if (response.status === 200) accepted.add(1);
  errors.add(
    !check(response, {
      "synthetic write accepted or rate limited": (r) => [200, 429].includes(r.status),
    }),
  );
}
export function handleSummary(data) {
  return {
    "artifacts/dashboard-hardening/k6-summary.json": JSON.stringify(data, null, 2),
    stdout:
      JSON.stringify(
        {
          audit: 32,
          duration: data.metrics.http_req_duration.values,
          errorRate: data.metrics.unexpected_errors.values.rate,
          rateLimited: data.metrics.rate_limited_writes.values.count,
        },
        null,
        2,
      ) + "\n",
  };
}
