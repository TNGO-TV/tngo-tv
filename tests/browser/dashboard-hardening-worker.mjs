// Native Trigger OIDC + real Worker/DO/D1, with the reporting fixture kept isolated.
import { randomBytes } from "node:crypto";
import { startCheckerWorker } from "../helpers/trigger-page-worker.mjs";
export function startDashboardWorker(root, pages, setup = {}, options = {}) {
  return startCheckerWorker(root, pages, setup, {
    ...options,
    crossBrowser: true,
    bindings: {
      TNGO_SOCIAL_TOKEN_KEK_V1: randomBytes(32).toString("base64url"),
      ...options.bindings,
    },
  });
}
