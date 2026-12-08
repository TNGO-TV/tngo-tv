import { env } from "cloudflare:workers";

/** Keys pasted from a .env file often keep quotes or a trailing newline; Mux then answers 401. */
const cleanMuxCredential = (value: string | undefined) =>
  value?.trim().replace(/^(["'`])([\s\S]*)\1$/, "$2").trim();

/**
 * TNGO's one Mux Video API client: assets, live streams and simulcast targets. Mux is TNGO's
 * only video host. Credentials come from Worker secrets and never reach the browser; provider
 * bodies can carry stream keys or signed URLs, so errors name only the operation that failed.
 */
export const MUX_ID = /^[A-Za-z0-9]{10,80}$/;
/** Mux's global RTMPS ingest. Encoders send to this URL with the live stream's key. */
export const MUX_RTMPS_INGEST_URL = "rtmps://global-live.mux.com:443/app";
/** Mux allows at most six simulcast targets per live stream. */
export const MUX_MAX_SIMULCAST_TARGETS = 6;

export type MuxCredentials = { tokenId?: string; tokenSecret?: string };

export type MuxLiveStatus = "idle" | "active" | "disabled";
export type MuxSimulcastTarget = {
  id: string;
  status?: "idle" | "starting" | "broadcasting" | "errored";
  passthrough?: string;
};
export type MuxLiveStream = {
  id: string;
  status: MuxLiveStatus;
  stream_key?: string;
  passthrough?: string;
  playback_ids?: Array<{ id: string; policy: string }>;
  simulcast_targets?: MuxSimulcastTarget[];
  active_asset_id?: string;
  recent_asset_ids?: string[];
};

export type MuxAssetStatus = "preparing" | "ready" | "errored";
export type MuxAsset = {
  id: string;
  status: MuxAssetStatus;
  passthrough?: string;
  duration?: number;
  playback_ids?: Array<{ id: string; policy: string }>;
  tracks?: Array<{ type: string; max_width?: number; max_height?: number }>;
  errors?: { type?: string; messages?: string[] };
};

export class MuxApiError extends Error {
  constructor(
    code: string,
    readonly status = 0,
  ) {
    super(code);
    this.name = "MuxApiError";
  }
}

export function muxCredentials(): MuxCredentials {
  return {
    tokenId: cleanMuxCredential(env.MUX_TOKEN_ID),
    tokenSecret: cleanMuxCredential(env.MUX_TOKEN_SECRET),
  };
}

export type MuxApi = ReturnType<typeof createMuxApi>;

export function createMuxApi(credentials: MuxCredentials, fetcher: typeof fetch = fetch) {
  async function request<T>(
    method: "GET" | "POST" | "PUT" | "DELETE",
    path: string,
    body?: object,
  ): Promise<T> {
    if (!credentials.tokenId || !credentials.tokenSecret)
      throw new MuxApiError("MUX_NOT_CONFIGURED");
    const response = await fetcher(`https://api.mux.com/video/v1/${path}`, {
      method,
      headers: {
        authorization: `Basic ${btoa(`${credentials.tokenId}:${credentials.tokenSecret}`)}`,
        "content-type": "application/json",
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(15_000),
    });
    if (response.status === 404) throw new MuxApiError("MUX_NOT_FOUND", 404);
    if (!response.ok) throw new MuxApiError("MUX_UNAVAILABLE", response.status);
    if (method === "DELETE" || response.status === 204) return undefined as T;
    const result = (await response.json().catch(() => null)) as { data?: T } | null;
    if (!result || result.data === undefined) throw new MuxApiError("MUX_RECEIPT_INVALID");
    return result.data;
  }
  const id = (value: string, code: string) => {
    if (!MUX_ID.test(value)) throw new MuxApiError(code);
    return encodeURIComponent(value);
  };
  const asset = (value: MuxAsset) => {
    if (
      !value ||
      !MUX_ID.test(value.id) ||
      !["preparing", "ready", "errored"].includes(value.status)
    )
      throw new MuxApiError("MUX_RECEIPT_INVALID");
    return value;
  };
  const live = (stream: MuxLiveStream) => {
    if (!stream || !MUX_ID.test(stream.id) || !["idle", "active", "disabled"].includes(stream.status))
      throw new MuxApiError("MUX_RECEIPT_INVALID");
    return stream;
  };

  return {
    request,
    /**
     * Creates a signed-playback asset that Mux fetches from a short-lived TNGO source URL.
     * `passthrough` binds the asset to the TNGO record that asked for it.
     */
    async createAsset(sourceUrl: string, passthrough: string, externalId: string) {
      const source = new URL(sourceUrl);
      if (source.protocol !== "https:" || source.username || source.password)
        throw new MuxApiError("MUX_SOURCE_INVALID");
      return asset(
        await request<MuxAsset>("POST", "assets", {
          inputs: [{ url: source.toString() }],
          playback_policies: ["signed"],
          video_quality: "basic",
          passthrough: passthrough.slice(0, 255),
          meta: { external_id: externalId.slice(0, 128) },
        }),
      );
    },
    async getAsset(assetId: string) {
      return asset(await request<MuxAsset>("GET", `assets/${id(assetId, "MUX_ASSET_INVALID")}`));
    },
    /** Assets carrying exactly this passthrough, newest first, from at most the latest 1,000. */
    async findAssets(passthrough: string) {
      const found: MuxAsset[] = [];
      for (let page = 1; page <= 10; page++) {
        const assets = await request<MuxAsset[]>("GET", `assets?limit=100&page=${page}`);
        if (!Array.isArray(assets)) throw new MuxApiError("MUX_RECEIPT_INVALID");
        found.push(...assets.map(asset).filter((item) => item.passthrough === passthrough));
        if (assets.length < 100) break;
      }
      return found;
    },
    /**
     * A live stream for one broadcast: signed playback only, recorded to a signed asset, a slate
     * while the encoder reconnects (keeps the player and the recording continuous).
     */
    async createLiveStream(passthrough: string) {
      return live(
        await request<MuxLiveStream>("POST", "live-streams", {
          playback_policies: ["signed"],
          new_asset_settings: { playback_policies: ["signed"] },
          latency_mode: "standard",
          reconnect_window: 60,
          use_slate_for_standard_latency: true,
          passthrough: passthrough.slice(0, 255),
        }),
      );
    },
    async getLiveStream(streamId: string) {
      return live(
        await request<MuxLiveStream>("GET", `live-streams/${id(streamId, "MUX_LIVE_INVALID")}`),
      );
    },
    /** Every live stream on the account, read page by page. */
    async listLiveStreams() {
      const all: MuxLiveStream[] = [];
      for (let page = 1; page <= 100; page++) {
        const streams = await request<MuxLiveStream[]>("GET", `live-streams?limit=100&page=${page}`);
        if (!Array.isArray(streams)) throw new MuxApiError("MUX_RECEIPT_INVALID");
        all.push(...streams.map(live));
        if (streams.length < 100) return all;
      }
      throw new MuxApiError("MUX_LIST_TOO_LARGE");
    },
    async setLiveStreamEnabled(streamId: string, enabled: boolean) {
      await request<unknown>(
        "PUT",
        `live-streams/${id(streamId, "MUX_LIVE_INVALID")}/${enabled ? "enable" : "disable"}`,
      );
    },
    /** Simulcast targets can only be added while the live stream is not active. */
    async addSimulcastTarget(streamId: string, url: string, streamKey: string, passthrough: string) {
      if (!/^rtmps?:\/\//i.test(url) || !streamKey || streamKey.length > 500)
        throw new MuxApiError("MUX_TARGET_INVALID");
      const target = await request<MuxSimulcastTarget>(
        "POST",
        `live-streams/${id(streamId, "MUX_LIVE_INVALID")}/simulcast-targets`,
        { url, stream_key: streamKey, passthrough: passthrough.slice(0, 255) },
      );
      if (!target || !MUX_ID.test(target.id)) throw new MuxApiError("MUX_RECEIPT_INVALID");
      return target;
    },
    async removeSimulcastTarget(streamId: string, targetId: string) {
      await request<unknown>(
        "DELETE",
        `live-streams/${id(streamId, "MUX_LIVE_INVALID")}/simulcast-targets/${id(targetId, "MUX_TARGET_INVALID")}`,
      );
    },
  };
}
