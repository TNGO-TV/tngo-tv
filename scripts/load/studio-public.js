/* global __ENV, __VU, __ITER */
// Manual-only local load test. Never accepts a production/preview destination or redirects.
import http from "k6/http";
import { check, sleep } from "k6";
import { Counter } from "k6/metrics";
const intakeStatuses = new Counter("intake_status");
const base = __ENV.TNGO_LOAD_ORIGIN ?? "http://127.0.0.1:3000";
if (
  __ENV.TNGO_LOAD_LOCAL !== "1" ||
  !__ENV.TNGO_LOAD_FIXTURE_COOKIE ||
  !/^http:\/\/(?:127\.0\.0\.1|localhost):[1-9][0-9]{1,4}$/.test(base)
)
  throw Error("Use an explicitly enabled disposable loopback Worker.");
export const options = {
  vus: Math.min(Number(__ENV.TNGO_LOAD_VUS ?? 2), 10),
  duration: __ENV.TNGO_LOAD_DURATION ?? "30s",
  maxRedirects: 0,
  thresholds: { checks: ["rate>0.99"], http_req_duration: ["p(95)<2000"] },
};
const params = { redirects: 0, headers: { Origin: base, "Content-Type": "application/json" } };
export default function () {
  for (const route of ["/", "/news", "/watch", "/shop"])
    check(http.get(base + route, { redirects: 0 }), {
      "public page responds": (r) => r.status === 200,
    });
  // Anonymous checkout must remain closed; this scenario never supplies payment credentials.
  check(http.post(base + "/api/shop/checkout/sandbox", JSON.stringify({}), params), {
    "anonymous checkout denied": (r) => [401, 403].includes(r.status),
  });
  // Exercise the D1 intake quota with synthetic consented enquiries. Run only against a seeded
  // disposable Worker whose outbound services are replaced/disabled by the local harness.
  check(
    http.post(
      base + "/api/v1/tngo-enquiries",
      JSON.stringify({
        intent: "creator",
        name: "Synthetic Load",
        replyEmail: "load@fixture.invalid",
        subject: "Local load rehearsal",
        message: "Neutral synthetic enquiry for local load testing.",
        country: "US",
        consentConfirmed: true,
        website: "",
      }),
      {
        ...params,
        headers: {
          ...params.headers,
          "idempotency-key": `synthetic-load-${__VU}-${__ITER}`,
          Cookie: __ENV.TNGO_LOAD_FIXTURE_COOKIE,
        },
      },
    ),
    {
      "intake accepts or fails safely": (r) => {
        intakeStatuses.add(1, { status: String(r.status) });
        if (![201, 202, 429].includes(r.status))
          console.warn("Unexpected synthetic intake status", r.status);
        return [201, 202, 429].includes(r.status);
      },
    },
  );
  sleep(1);
}
