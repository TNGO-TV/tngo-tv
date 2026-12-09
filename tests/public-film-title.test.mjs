import assert from "node:assert/strict";
import { memberPlayback } from "./helpers/member-playback.mjs";
import test from "node:test";
import { insert, load } from "./helpers/studios-fixture.mjs";
import { fixture } from "./support/creator-submission-fixture.mjs";

test("Accuracy test: Type B follows publication and withdrawal on its brand, Watch and search", async (t) => {
  const { raw, db, channel, media } = await fixture(t);
  const title = "Accuracy test: Type B";
  const id = media();
  const at = "2026-11-27T00:00:00Z";
  const brand = {
    ...channel,
    name: "POF",
    officialChannelDisclosure: "Official channel",
    hero: { image: "/brands/pof/media/channel.webp" },
  };
  const deps = {
    getD1: () => db,
    getVerifiedBrandChannel: async () => brand,
    getBrandCapabilities: async () => ({}),
    muxPlaybackConfigured: () => true,
    getPublicCreatorFilm: async () => null,
    listPublicFlares: async () => [],
    ...(await load("lib/server/short-form-video.ts")),
    ...(await load("lib/domain/original-video-selection.ts")),
    ...(await load(
      "lib/domain/founding-brand-media-review.ts",
      await load("lib/domain/manufacturer-channels.ts"),
    )),
  };
  insert(raw, "official_channel_media_editorial_versions", {
    id: "editorial",
    media_id: id,
    version: 1,
    curated_title: title,
    curated_synopsis: "Reviewed synopsis",
    channel_section: "Official films",
    card_artwork_path: brand.hero.image,
    artwork_disclosure: "Channel artwork",
    status: "approved",
    created_by: "owner",
    approved_by: "owner",
    approved_at: at,
  });
  raw
    .prepare(
      "UPDATE media_assets SET filename='film.mp4',video_provider='mux',provider_asset_id='MuxAsset123456' WHERE id='film_asset'",
    )
    .run();
  raw
    .prepare("UPDATE official_channel_media_playback SET source_kind='mux' WHERE media_id=?")
    .run(id);
  // Replace the fixture's Mux rows with this film's own Mux asset.
  raw.exec("DELETE FROM media_asset_mux_playback WHERE asset_id='film_asset'");
  raw.exec("DELETE FROM media_asset_video_metadata WHERE asset_id='film_asset'");
  insert(raw, "media_asset_mux_playback", {
    asset_id: "film_asset",
    organization_id: "org_tngo",
    mux_asset_id: "MuxAsset123456",
    playback_id: "SignedPlayback",
    playback_policy: "signed",
    status: "ready",
  });
  insert(raw, "media_asset_video_metadata", {
    asset_id: "film_asset",
    organization_id: "org_tngo",
    provider_asset_id: "MuxAsset123456",
    width: 1920,
    height: 1080,
    duration_ms: 30000,
    verified_at: at,
  });
  const { studioPublicationStatements } = await load(
    "lib/server/studio-publication-projection.ts",
    deps,
  );
  await db.batch([
    db
      .prepare(
        "UPDATE official_channel_media SET inclusion_status='included_public',release_status='public_preview',public_approved_at=? WHERE id=?",
      )
      .bind(at, id),
    ...(await studioPublicationStatements(
      db,
      { ...channel, channelType: "manufacturer" },
      id,
      "owner",
      at,
    )),
  ]);

  const official = await load("app/api/v1/channels/[slug]/official-media/route.ts", deps);
  const { getBrandPresentation } = await load("lib/server/brand-presentation.ts", {
    ...deps,
    ...(await load("lib/domain/brand-presentation.ts")),
    officialMediaForChannels: official.officialMediaForChannels,
  });
  const { getPublicWatchFilm } = await load("lib/server/public-watch-film.ts", deps);
  const { searchPublished } = await load("lib/server/search.ts", {
    ...deps,
    ...(await load("lib/domain/search.ts")),
    getPublicWatchFilm,
  });
  const brandFilm = async () =>
    (await getBrandPresentation(brand)).films.find((film) => film.id === id);
  const searchFilms = async () => (await searchPublished(title, "films", null)).items;
  assert.equal((await brandFilm())?.title, title);
  assert.equal((await getPublicWatchFilm(id))?.title, title);
  assert.deepEqual(
    (await searchFilms()).map((film) => [film.title, film.href]),
    [[title, "/watch/films/film"]],
  );

  let signatures = 0;
  const playback = await load("app/api/v1/official-channel-media/[itemId]/playback/route.ts", {
    ...deps,
    ...memberPlayback,
    apiError: (error, message, status) => Response.json({ error, message }, { status }),
    issueMuxPlayback: async () => {
      signatures++;
      return "https://media.example/signed";
    },
  });
  const play = () =>
    playback.GET(new Request("https://tngo.tv"), { params: Promise.resolve({ itemId: id }) });
  assert.equal((await play()).status, 200);
  for (const [width, height, provider] of [
    [1280, 720, "MuxAsset123456"],
    [3840, 2161, "MuxAsset123456"],
    [1080, 1920, "MuxAsset123456"],
    [1920, 1080, "old-provider"],
  ]) {
    raw
      .prepare(
        "UPDATE media_asset_video_metadata SET width=?,height=?,provider_asset_id=? WHERE asset_id='film_asset'",
      )
      .run(width, height, provider);
    assert.equal(await brandFilm(), undefined);
    assert.equal(await getPublicWatchFilm(id), null);
    assert.equal((await play()).status, 404);
  }
  assert.equal(signatures, 1);
  // A 4K source is exactly 16:9 at twice TNGO's size, so it is still a film.
  raw
    .prepare(
      "UPDATE media_asset_video_metadata SET width=3840,height=2160,provider_asset_id='MuxAsset123456' WHERE asset_id='film_asset'",
    )
    .run();
  assert.equal((await play()).status, 200);
  assert.equal(signatures, 2);
  raw
    .prepare(
      "UPDATE media_asset_video_metadata SET width=1920,height=1080,provider_asset_id='MuxAsset123456' WHERE asset_id='film_asset'",
    )
    .run();

  raw
    .prepare(
      "UPDATE official_channel_media SET inclusion_status='included_private',release_status='draft_only',public_approved_at=NULL WHERE id=?",
    )
    .run(id);
  assert.equal(await brandFilm(), undefined);
  assert.equal(await getPublicWatchFilm(id), null);
  assert.deepEqual(await searchFilms(), []);
});
