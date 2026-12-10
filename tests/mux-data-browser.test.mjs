import test from "node:test";

test("signed Mux film playback reports to the inferred collector under the Worker CSP", async () => {
  await import("./browser/tngo-player.mjs");
});
