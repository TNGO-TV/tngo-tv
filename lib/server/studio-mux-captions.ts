import { muxSigningKey, signMuxPlaybackToken } from "./mux-playback";

/** Keys pasted from a .env file often keep quotes or a trailing newline; Mux then answers 401. */
const cleanMuxCredential = (value: string | undefined) =>
  value?.trim().replace(/^(["'`])([\s\S]*)\1$/, "$2").trim();
export interface StudioCaptionProvider {
  generate(assetId: string, key: string): Promise<void>;
  read(assetId: string, key: string): Promise<string | null>;
}
type Asset = {
  tracks?: Array<{
    id: string;
    type: string;
    text_type?: string;
    status?: string;
    passthrough?: string;
  }>;
  playback_ids?: Array<{ id: string; policy: string }>;
};
export function createStudioCaptionProvider(
  credentials: { tokenId?: string; tokenSecret?: string },
  fetcher: typeof fetch = fetch,
): StudioCaptionProvider {
  credentials = {
    tokenId: cleanMuxCredential(credentials.tokenId),
    tokenSecret: cleanMuxCredential(credentials.tokenSecret),
  };
  const id = (value: string) => {
    if (!/^[A-Za-z0-9]{10,80}$/.test(value)) throw Error("MUX_ID_INVALID");
    return encodeURIComponent(value);
  };
  async function api(path: string, body?: unknown) {
    if (!credentials.tokenId || !credentials.tokenSecret) throw Error("MUX_CAPTIONS_UNAVAILABLE");
    const response = await fetcher(`https://api.mux.com/video/v1/${path}`, {
      method: body ? "POST" : "GET",
      headers: {
        authorization: `Basic ${btoa(`${credentials.tokenId}:${credentials.tokenSecret}`)}`,
        "content-type": "application/json",
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(15000),
    });
    if (!response.ok) throw Error("MUX_CAPTIONS_UNAVAILABLE");
    return response.json() as Promise<{ data: Asset }>;
  }
  async function asset(assetId: string) {
    return (await api(`assets/${id(assetId)}`)).data;
  }
  return {
    async generate(assetId, key) {
      const current = await asset(assetId);
      const audio = current.tracks?.find((track) => track.type === "audio");
      if (!audio) throw Error("MUX_AUDIO_REQUIRED");
      await api(`assets/${id(assetId)}/tracks/${id(audio.id)}/generate-subtitles`, {
        generated_subtitles: [{ language_code: "auto", name: "Captions", passthrough: key }],
      });
    },
    async read(assetId, key) {
      const current = await asset(assetId);
      const track = current.tracks?.find(
        (track) =>
          track.type === "text" &&
          track.text_type === "subtitles" &&
          track.status === "ready" &&
          track.passthrough === key,
      );
      if (!track) return null;
      const playback = current.playback_ids?.find((item) => item.policy === "signed");
      const signing = muxSigningKey();
      if (!playback || !signing) throw Error("MUX_CAPTIONS_UNAVAILABLE");
      const token = await signMuxPlaybackToken(playback.id, signing, "v");
      const response = await fetcher(
        `https://stream.mux.com/${id(playback.id)}/text/${id(track.id)}.vtt?token=${encodeURIComponent(token)}`,
        { signal: AbortSignal.timeout(15000), redirect: "error" },
      );
      if (!response.ok || !response.body) throw Error("MUX_CAPTIONS_UNAVAILABLE");
      const reader = response.body.getReader();
      const chunks: Uint8Array[] = [];
      let size = 0;
      try {
        for (;;) {
          const next = await reader.read();
          if (next.done) break;
          size += next.value.byteLength;
          if (size > 49152) throw Error("CAPTIONS_TOO_LARGE");
          chunks.push(next.value);
        }
      } finally {
        await reader.cancel();
      }
      const bytes = new Uint8Array(size);
      let offset = 0;
      for (const chunk of chunks) {
        bytes.set(chunk, offset);
        offset += chunk.length;
      }
      return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    },
  };
}
