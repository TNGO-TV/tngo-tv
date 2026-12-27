import { Miniflare } from "miniflare";
export { Log, LogLevel, WebSocketPair, Response as EdgeResponse } from "miniflare";

export function scriptManifest(contents) {
  return { mainModule: "index.mjs", modules: { "index.mjs": { type: "esm", contents } } };
}

export function textBindings(values) {
  return Object.fromEntries(
    Object.entries(values).map(([name, value]) => [name, { type: "text", value }]),
  );
}

export function workerOptions(config, { dev = {}, ...shared } = {}) {
  return {
    enableDevRegistry: false,
    ...shared,
    workers: [{ config: { name: "", compatibilityDate: "2026-05-22", ...config }, dev }],
  };
}

export function createWorker(config, options) {
  return new Miniflare(workerOptions(config, options));
}
