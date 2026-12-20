import http from "k6/http";
import { check, sleep } from "k6";

/**
 * Open-source Grafana k6 scale & concurrency test for tngo.tv.
 * Simulates up to 1,000+ simultaneous virtual users across public Watch,
 * Calendar/Events, News, and Zero-Access Security Explainer endpoints.
 *
 * Run locally or in CI:
 *   k6 run -e BASE_URL=https://tngo.tv -e MAX_VUS=1000 scripts/load/tngo-k6-scale.js
 */
const BASE_URL = __ENV.BASE_URL || "https://tngo.tv";
const MAX_VUS = Number(__ENV.MAX_VUS || 500);

export const options = {
  stages: [
    { duration: "30s", target: Math.max(10, Math.round(MAX_VUS * 0.25)) },
    { duration: "1m", target: MAX_VUS },
    { duration: "30s", target: MAX_VUS },
    { duration: "30s", target: 0 },
  ],
  thresholds: {
    http_req_failed: ["rate<0.005"], // < 0.5% error rate
    http_req_duration: ["p(95)<800", "p(99)<1500"], // p95 < 800ms, p99 < 1.5s
  },
};

export default function () {
  const routes = ["/", "/watch", "/events", "/social/security", "/brands"];
  const path = routes[Math.floor(Math.random() * routes.length)];
  const res = http.get(`${BASE_URL}${path}`, {
    headers: { "User-Agent": "TNGO-k6-ScaleTest/1.0" },
  });
  check(res, {
    "status is 200": (r) => r.status === 200,
    "non-empty body": (r) => r.body && r.body.length > 256,
  });
  sleep(1);
}
