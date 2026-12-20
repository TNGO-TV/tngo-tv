// Native Trigger OIDC + real Worker/DO/D1, with the reporting fixture kept isolated.
import { randomBytes } from "node:crypto";
import {
  startCheckerWorker,
  checkerIdentity,
  checkerSubject,
} from "../helpers/trigger-page-worker.mjs";
import { dashboardAccountApi } from "../support/dashboard-account-api.mjs";
export function startDashboardWorker(root, pages, setup = {}, options = {}) {
  const accountApi = dashboardAccountApi(
    pages.map(checkerIdentity).filter(Boolean).map(checkerSubject),
  );
  return startCheckerWorker(root, pages, setup, {
    ...options,
    crossBrowser: true,
    outbound(request) {
      if (new URL(request.url).origin === accountApi.origin) return accountApi.respond(request);
      if (options.outbound) return options.outbound(request);
      throw new Error("Unexpected isolated dashboard provider request");
    },
    bindings: {
      TNGO_SOCIAL_TOKEN_KEK_V1: randomBytes(32).toString("base64url"),
      ...accountApi.bindings,
      ...options.bindings,
    },
  });
}
