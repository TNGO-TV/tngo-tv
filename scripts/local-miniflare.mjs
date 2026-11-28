// The local tools describe a single Worker using Miniflare's v4 option schema.
// Convert those options with the adapter shipped by the installed v5 runtime.
import { Miniflare, convertV4MiniflareOptions } from "miniflare";

export class LocalMiniflare extends Miniflare {
  constructor(options) {
    super(convertV4MiniflareOptions(options));
  }

  setOptions(options) {
    return super.setOptions(convertV4MiniflareOptions(options));
  }
}
