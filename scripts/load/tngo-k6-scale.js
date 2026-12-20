import http from "k6/http";
import { check, sleep } from "k6";

// Only run through run-synthetic-scale.mjs. There is no external/default target.
const origin = __ENV.TNGO_SYNTHETIC_ORIGIN;
const nonce = __ENV.TNGO_SYNTHETIC_NONCE;
const profile = __ENV.TNGO_SYNTHETIC_PROFILE;
if (
  !/^http:\/\/127\.0\.0\.1:[1-9][0-9]{3,4}$/.test(origin || "") ||
  Number(origin.split(":").pop()) > 65535 ||
  !/^[a-f0-9]{48}$/.test(nonce || "") ||
  !["smoke", "load", "stress"].includes(profile) ||
  __ENV.BASE_URL !== undefined ||
  __ENV.MAX_VUS !== undefined
)
  throw new Error("Use the isolated synthetic runner; arbitrary targets/overrides are forbidden");
const stress = profile === "stress";
const scenario = (exec) => ({
  executor: "ramping-vus",
  exec,
  startVUs: 0,
  stages: stress
    ? [
        { duration: "30s", target: 400 },
        { duration: "1m", target: 400 },
        { duration: "15s", target: 0 },
      ]
    : [
        { duration: "5s", target: profile === "load" ? 100 : 10 },
        { duration: "20s", target: profile === "load" ? 100 : 10 },
        { duration: "5s", target: 0 },
      ],
  gracefulRampDown: "5s",
});
export const options = {
  maxRedirects: 0,
  hosts: { "127.0.0.1": "127.0.0.1" },
  scenarios: {
    public_browse: scenario("browse"),
    events: scenario("events"),
    watch: scenario("watch"),
    security: scenario("security"),
    capability: scenario("capability"),
  },
  thresholds: {
    http_req_duration: ["p(95)<800", "p(99)<1500"],
    http_req_failed: ["rate<0.001"],
    checks: ["rate>0.999"],
    "checks{gate:no_5xx}": ["rate==1"],
    ...Object.fromEntries(
      ["public_browse", "events", "watch", "security", "capability"].flatMap((name) => [
        [`http_req_duration{scenario:${name}}`, ["p(95)<800", "p(99)<1500"]],
        [`http_req_failed{scenario:${name}}`, ["rate<0.001"]],
      ]),
    ),
  },
};

export function setup() {
  const result = http.get(`${origin}/__synthetic__`, { redirects: 0 });
  if (result.status !== 200 || result.body !== `tngo-synthetic-v1:${nonce}`)
    throw new Error("Synthetic server identity missing; refusing benchmark");
}
function request(path, status, expected) {
  const result = http.get(origin + path, {
    redirects: 0,
    responseCallback: http.expectedStatuses(status),
    tags: { name: path },
  });
  check(result, {
    "expected fixture status": (r) => r.status === status,
    "expected fixture data": (r) => r.body === JSON.stringify(expected),
  });
  check(result, { "no HTTP 5xx": (r) => r.status < 500 || r.status >= 600 }, { gate: "no_5xx" });
  sleep(1);
}
export function browse() {
  request("/", 200, { page: "Public browse" });
  request("/brands", 200, { page: "Brands" });
}
export function events() {
  request("/calendar", 200, { events: [{ name: "Community gathering", venue: "Main hall" }] });
}
export function watch() {
  request("/watch", 200, { page: "Watch" });
}
export function security() {
  request("/social/security", 200, { page: "Security and data handling" });
}
export function capability() {
  request("/api/social/e2ee", 401, { error: "SIGN_IN_REQUIRED" });
}
