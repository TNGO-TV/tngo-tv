// Review of the featured founding-brand films before any goes to Mux: are they the
// brands' own originals, with no Custom Nation or Tactical Nation edit, logo, card or
// text inside them? Read-only: production records and Cloudflare Stream renditions.
//  - checks names, folders and fingerprints against the owner's exclusion list;
//  - takes frames across each film (dense at the start and end, where edit cards and
//    end slates sit), tiles them into one contact sheet per film for a human to look at;
//  - reads on-screen text (OCR) in every frame and flags "nation", "custom", "tactical".
// Writes contact sheets and a JSON report to ./review for upload as a workflow artifact.
// Env: CLOUDFLARE_API_TOKEN. Needs ffmpeg and tesseract on the runner.
import { execFileSync } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";

const PROD_D1 = "1a8c5a4d-d405-4d0f-a3f4-4a1d48318bb5";
const cfToken = process.env.CLOUDFLARE_API_TOKEN?.trim();
if (!cfToken) throw new Error("CLOUDFLARE_API_TOKEN is required");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function cf(path, init = {}) {
  const r = await fetch(`https://api.cloudflare.com/client/v4${path}`, {
    ...init,
    headers: {
      authorization: `Bearer ${cfToken}`,
      "content-type": "application/json",
      ...init.headers,
    },
  });
  const body = await r.json().catch(() => ({}));
  if (!r.ok || body.success === false)
    throw new Error(
      `Cloudflare ${path.split("?")[0]} ${r.status} ${JSON.stringify(body.errors ?? body).slice(0, 200)}`,
    );
  return body.result;
}
const accountId = (await cf("/accounts"))[0].id;
const prod = async (sql) => {
  if (!/^\s*SELECT\b/i.test(sql)) throw new Error("read-only");
  return (
    (
      await cf(`/accounts/${accountId}/d1/database/${PROD_D1}/query`, {
        method: "POST",
        body: JSON.stringify({ sql }),
      })
    )[0]?.results ?? []
  );
};

const config = await readFile(
  new URL("../../lib/domain/manufacturer-channels.ts", import.meta.url),
  "utf8",
);
const featured = [...config.matchAll(/featuredVideoIds:\s*\[([^\]]*)\]/g)].flatMap((m) =>
  [...m[1].matchAll(/"(official_media_[a-f0-9]+)"/g)].map((x) => x[1]),
);
const exclusions = await readFile(
  new URL("../../lib/domain/original-video-selection.ts", import.meta.url),
  "utf8",
);
const excludedIds = [...exclusions.matchAll(/"(official_media_[a-f0-9]+)"/g)].map((m) => m[1]);
const excludedHashes = [...exclusions.matchAll(/"([a-f0-9]{64})"/g)].map((m) => m[1]);

const films =
  await prod(`SELECT c.slug AS brand, ocm.id AS media, ocm.title, ocm.source_path AS sourcePath, ma.filename, ma.sha256, ma.byte_size AS bytes,
  CASE WHEN ma.video_provider='cloudflare_stream' THEN ma.provider_asset_id END AS uid
  FROM official_channel_media ocm JOIN channels c ON c.id=ocm.channel_id LEFT JOIN media_assets ma ON ma.id=ocm.archive_asset_id
  WHERE ocm.id IN (${featured.map((id) => `'${id}'`).join(",")}) ORDER BY c.slug, ocm.id`);

await mkdir("review", { recursive: true });
const report = [];
for (const film of films) {
  const entry = {
    brand: film.brand,
    media: film.media,
    title: film.title,
    sourcePath: film.sourcePath,
    filename: film.filename,
    sizeMB: Math.round(film.bytes / 1e6),
    flags: [],
  };
  report.push(entry);
  if (/(custom|tactical)[\s_-]*nation/i.test(`${film.sourcePath} ${film.filename} ${film.title}`))
    entry.flags.push("name mentions Custom/Tactical Nation");
  if (
    excludedIds.includes(film.media) ||
    excludedHashes.includes(String(film.sha256).toLowerCase())
  )
    entry.flags.push("on the owner's exclusion list");
  if (/draft|resize|reel|spec|edit|v\d\b|final/i.test(`${film.filename} ${film.title}`))
    entry.flags.push(
      "name suggests an edited version (draft/resize/reel/final): check against the brand's original",
    );
  if (!film.uid) {
    entry.flags.push("no Stream copy to inspect");
    continue;
  }
  try {
    const base = `/accounts/${accountId}/stream/${film.uid}`;
    const video = await cf(base);
    entry.durationSeconds = Math.round(video.duration);
    entry.resolution = `${video.input?.width}x${video.input?.height}`;
    let downloads = await cf(`${base}/downloads`).catch(() => null);
    if (!downloads?.default)
      downloads = await cf(`${base}/downloads`, { method: "POST", body: "{}" });
    for (let i = 0; i < 60 && downloads.default?.status !== "ready"; i++) {
      await sleep(10000);
      downloads = await cf(`${base}/downloads`);
    }
    if (downloads.default?.status !== "ready") throw new Error("MP4 rendition not ready");
    const token = (
      await cf(`${base}/token`, {
        method: "POST",
        body: JSON.stringify({ downloadable: true, exp: Math.floor(Date.now() / 1000) + 3600 }),
      })
    ).token;
    const url = new URL(downloads.default.url);
    url.pathname = url.pathname.replace(film.uid, token);
    const file = `review/${film.media}.mp4`;
    await writeFile(file, Buffer.from(await (await fetch(url)).arrayBuffer()));
    const d = Math.max(1, video.duration);
    // Dense at both ends (title cards, end slates, watermarks), spread through the middle.
    const times = [
      ...new Set(
        [
          0.3,
          1,
          2,
          3,
          5,
          ...[0.2, 0.35, 0.5, 0.65, 0.8].map((f) => f * d),
          d - 5,
          d - 3,
          d - 2,
          d - 1,
          d - 0.3,
        ]
          .map((t) => Math.min(Math.max(0.1, t), d - 0.1))
          .map((t) => Math.round(t * 10) / 10),
      ),
    ].sort((a, b) => a - b);
    const hits = [];
    for (const [i, t] of times.entries()) {
      const frame = `review/${film.media}-${String(i).padStart(2, "0")}.png`;
      execFileSync("ffmpeg", [
        "-v",
        "error",
        "-y",
        "-ss",
        String(t),
        "-i",
        file,
        "-frames:v",
        "1",
        "-vf",
        "scale=640:-2",
        frame,
      ]);
      const text = execFileSync("tesseract", [frame, "-", "--psm", "11"], {
        encoding: "utf8",
        stdio: ["ignore", "pipe", "ignore"],
      })
        .replace(/\s+/g, " ")
        .trim();
      if (/nation|custom|tactical|tngo/i.test(text))
        hits.push({ second: t, text: text.slice(0, 120) });
      if (text.length > 2) (entry.onScreenText ??= []).push({ second: t, text: text.slice(0, 80) });
    }
    entry.framesChecked = times.length;
    if (hits.length)
      entry.flags.push(
        "on-screen text mentions Nation/Custom/Tactical/TNGO: " +
          JSON.stringify(hits).slice(0, 300),
      );
    execFileSync("ffmpeg", [
      "-v",
      "error",
      "-y",
      "-pattern_type",
      "glob",
      "-i",
      `review/${film.media}-*.png`,
      "-vf",
      "scale=320:-2,tile=5x3:padding=4:color=black",
      "-frames:v",
      "1",
      `review/${film.brand}--${film.media}.jpg`,
    ]);
    // Audio: a spoken or sung "Custom Nation" cannot be seen; record whether there is a soundtrack.
    entry.hasAudio =
      video.input &&
      execFileSync(
        "ffprobe",
        [
          "-v",
          "error",
          "-select_streams",
          "a",
          "-show_entries",
          "stream=codec_name",
          "-of",
          "csv=p=0",
          file,
        ],
        { encoding: "utf8" },
      ).trim().length > 0;
    if (entry.hasAudio)
      execFileSync("ffmpeg", [
        "-v",
        "error",
        "-y",
        "-i",
        file,
        "-vn",
        "-ac",
        "1",
        "-ar",
        "16000",
        `review/${film.media}.wav`,
      ]);
    execFileSync("rm", ["-f", file]);
  } catch (error) {
    entry.flags.push("could not inspect: " + String(error.message).slice(0, 160));
  }
}
await writeFile("review/report.json", JSON.stringify(report, null, 2));
const compact = report.map((r) => ({
  brand: r.brand,
  media: r.media,
  file: r.filename,
  seconds: r.durationSeconds,
  res: r.resolution,
  audio: r.hasAudio,
  flags: r.flags,
}));
console.log("ORIGINALS_REVIEW " + JSON.stringify(compact));
