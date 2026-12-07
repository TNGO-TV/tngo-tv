import { load } from "./studios-fixture.mjs";

/**
 * Playback-route dependencies for tests that exercise a route as a member: the free-tier gate
 * grants full playback with no limits. tests/free-viewing.test.mjs covers the free rules.
 */
const domain = await load("lib/domain/free-viewing.ts");
const service = await load("lib/server/free-viewing.ts", {
  ...domain,
  env: {},
  getD1: () => {
    throw new Error("A member's playback never reads the free meter");
  },
  PAYWALL_ENFORCED: true,
  getAccess: async () => ({ level: "member", user: null }),
  verifyTurnstile: async () => null,
  readEdgeSignals: () => ({}),
  randomToken: () => "x".repeat(32),
  sha256Hex: async () => "0".repeat(64),
});
export const memberPlayback = {
  freeMediaKey: domain.freeMediaKey,
  authorizeFilmPlayback: service.authorizeFilmPlayback,
  playbackResponse: service.playbackResponse,
};
