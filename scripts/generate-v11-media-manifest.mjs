import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const readJson = async (relativePath) =>
  JSON.parse(await readFile(path.join(root, relativePath), "utf8"));

const channels = {
  hardy: {
    id: "channel_manufacturer_079d83040836190d",
    slug: "hardy-rifles",
    name: "Hardy Rifles",
  },
  pof: { id: "channel_manufacturer_d0cdc8c13252ee71", slug: "pof-usa", name: "POF USA" },
  archon: {
    id: "channel_manufacturer_c0628219d1c60484",
    slug: "archon-firearms",
    name: "Archon Firearms",
  },
  grayboe: {
    id: "channel_manufacturer_8ccca35bf9c8b067",
    slug: "grayboe-rifle-stocks",
    name: "Grayboe Rifle Stocks",
  },
};

const cardArtworkById = {
  // Hardy Rifles — curated brand-supplied artwork for each canonical film.
  official_media_93be5815878deaf09e3eb97a: "/brands/hardy/media/hardy-founders-dan-kaytie.webp",
  official_media_f98f69e15fb3bfb7b057dffa: "/brands/hardy/media/hardy-hybrid-receiver-detail.webp",
  official_media_5e56f0c624601c8fe66c7903: "/brands/hardy/media/hardy-hybrid-studio-rifles.webp",
  official_media_a986adfae8063612b406d420: "/brands/hardy/media/hardy-hybrid-studio-rifles.webp",
  official_media_74b2cf0f0a12722b146f3517: "/brands/hardy/media/hardy-hybrid-receiver-detail.webp",
  official_media_02d4462773fbd3e3771d436a: "/brands/hardy/media/hardy-hybrid-studio-rifles.webp",
  official_media_67866457defe0e303ef80566: "/brands/hardy/media/hardy-hunter-forest.webp",
  official_media_23e85433d986d88dac9ee186: "/brands/hardy/media/hardy-hunter-forest.webp",
  official_media_eba37d6c2618d7a8a7c6d402: "/brands/hardy/media/hardy-hybrid-receiver-detail.webp",
  official_media_15cfb8ec09dbae38cdca52b9: "/brands/hardy/media/hardy-hybrid-studio-rifles.webp",
  official_media_f1d146a0fb9e59884d1992eb: "/brands/hardy/media/hardy-hybrid-receiver-detail.webp",
  official_media_afc85b18f7707e66ddbc6552: "/brands/hardy/media/hardy-hybrid-studio-rifles.webp",
  official_media_35a35deadfe39aa7e08e33d8: "/brands/hardy/media/hardy-hybrid-receiver-detail.webp",
  official_media_d80b250e35167aa130561de2: "/brands/hardy/media/hardy-hybrid-studio-rifles.webp",
  official_media_c5b23e171b1e035b473bf173: "/brands/hardy/media/hardy-project-x-key-art.webp",
  official_media_9ba4f05edb1f32cd9e12a624: "/brands/hardy/media/hardy-hunter-forest.webp",
  official_media_9f988e025f8b1d4da10a3b8c: "/brands/hardy/media/hardy-hunter-forest.webp",
  official_media_13b142a9237210201fa15479: "/brands/hardy/media/hardy-project-x-key-art.webp",
  official_media_45f69c73268bc65abb064ecf: "/brands/hardy/media/hardy-project-x-key-art.webp",
  official_media_3e29e24d567c577a0214406e: "/brands/hardy/media/hardy-hybrid-studio-rifles.webp",
  official_media_fc246fcccacea51db043543a: "/brands/hardy/media/hardy-hybrid-receiver-detail.webp",

  // POF USA.
  official_media_6024ac34408be47c4bf9206f: "/brands/pof/media/pof-rifle-lakeside.webp",
  official_media_2c2bdd092e7c4f331a94d80d: "/brands/pof/media/pof-rifle-mountain-rock.webp",
  official_media_ec3af987a91644f536e934b6: "/brands/pof/media/pof-rifle-industrial.webp",

  // Archon Firearms.
  official_media_8e2ecabc535cd6f581506faf: "/brands/archon/media/archon-pistol-lineup-red.webp",
  official_media_091803bdc965588b82f4c84e: "/brands/archon/media/archon-type-b-black-profile.webp",
  official_media_0d49f67a1b4ce5622c7cde27:
    "/brands/archon/media/archon-three-pistol-configurations.webp",
  official_media_a58813379adedaaf544b1bf2:
    "/brands/archon/media/archon-type-b-handling-portrait.webp",
  official_media_5ff92ea60558e1e96acd4a5d: "/brands/archon/media/archon-type-b-slide-detail.webp",
  official_media_7a7aa7fd2943c0e7a085cbd5: "/brands/archon/media/archon-modular-grip-detail.webp",
  official_media_676bc2ec5992524f3fafcd9c: "/brands/archon/media/archon-type-b-black-profile.webp",
  official_media_2f01e6d8cb6171bb326f1ca2: "/brands/archon/media/archon-pistol-lineup-red.webp",
  official_media_b059e08501862ad6fa2d8d41:
    "/brands/archon/media/archon-three-pistol-configurations.webp",
  official_media_b7051ff07af1b6cf4afeb860: "/brands/archon/media/archon-pistol-lineup-red.webp",

  // Grayboe Rifle Stocks.
  official_media_784bf4a9a03c8f771812e84d:
    "/brands/grayboe/media/grayboe-flagstaff-mountain-binos.webp",
  official_media_3b077ccb673b6de06f4c89b7:
    "/brands/grayboe/media/grayboe-eagle-product-profile.webp",
  official_media_70ec81b8a87339ec21e8bb43:
    "/brands/grayboe/media/grayboe-flagstaff-mountain-rifle.webp",
  official_media_2bff7fc3e08206e21c672134: "/brands/grayboe/media/grayboe-phoenix-2-mountains.webp",
  official_media_a975388b8c99f66125cc784c: "/brands/grayboe/media/grayboe-phoenix-2-forest.webp",
  official_media_c60e0b58b5e2b3a7605789c5: "/brands/grayboe/media/grayboe-halo-stock-stump.webp",
};

const hardyManifest = await readJson("data/hardy-drive-manifest.json");
const pofManifest = await readJson("data/pof-video-intake-manifest.json");

const otherVideos = [
  // Archon Firearms canonical source records.
  [
    "archon",
    "1MWITkswyjKRJzlbVu2TXP8nfJ8ly6KsT",
    "Archon Firearms/ARCHON_HD_24P_30SEC_FINAL.mp4",
    "ARCHON HD 24P 30SEC FINAL.mp4",
    "video/mp4",
    413090419,
    "Official films",
    "unknown",
    null,
    null,
    "included_private",
  ],
  [
    "archon",
    "1kZ933kjrFdCne3ip0-gzhHz_8vChGLwb",
    "Archon Firearms/ARCHON_HD_24P_60SEC_FINAL.mp4",
    "ARCHON HD 24P 60SEC FINAL.mp4",
    "video/mp4",
    862597908,
    "Official films",
    "unknown",
    null,
    null,
    "included_private",
  ],
  [
    "archon",
    "1fM_-7M9cJSrTrXtij1U9ec9NSF6aUO8k",
    "Archon Firearms/ARCHON_INSTA_24P_60SEC_FINAL.mp4",
    "ARCHON INSTA 24P 60SEC FINAL.mp4",
    "video/mp4",
    821033427,
    "Official films",
    "unknown",
    null,
    null,
    "included_private",
  ],
  [
    "archon",
    "1m66EYP_l77fIDwOjA0F5vghxsvS7vC3D",
    "Archon Firearms/ARCHON FIREARMS/Control  portrait3.mp4",
    "Control portrait3.mp4",
    "video/mp4",
    79654126,
    "Control",
    "portrait",
    null,
    null,
    "included_private",
  ],
  [
    "archon",
    "1OftXRW4p8Pobs_c-5LlTx1XUzeIyGQIy",
    "Archon Firearms/ARCHON FIREARMS/Control prechod_1.mp4",
    "Control prechod 1.mp4",
    "video/mp4",
    75861958,
    "Control",
    "unknown",
    null,
    null,
    "included_private",
  ],
  [
    "archon",
    "17xCScoJLBessfj567IfTXsXE6kWDwoAS",
    "Archon Firearms/ARCHON FIREARMS/Control prechod_2.mp4",
    "Control prechod 2.mp4",
    "video/mp4",
    75852827,
    "Control",
    "unknown",
    null,
    null,
    "included_private",
  ],
  [
    "archon",
    "1-0GOp1SUKmD2AhgVjo6vkASyi_3B6iev",
    "Archon Firearms/ARCHON FIREARMS/Control Resize.mp4",
    "Control Resize.mp4",
    "video/mp4",
    143433723,
    "Control",
    "unknown",
    null,
    null,
    "included_private",
  ],
  [
    "archon",
    "18Re760lwyqXh_24SZeMwO0m0ibkJpTHo",
    "Archon Firearms/ARCHON FIREARMS/Hero-25s-V02.mp4",
    "Hero 25s V02.mp4",
    "video/mp4",
    27257751,
    "Hero films",
    "unknown",
    null,
    null,
    "included_private",
  ],
  [
    "archon",
    "18UBjr_ppSnMgt1idswtCwDpJHQzZDkVs",
    "Archon Firearms/ARCHON FIREARMS/VERSATILITY  portrait.mp4",
    "VERSATILITY portrait.mp4",
    "video/mp4",
    69067592,
    "Versatility",
    "portrait",
    null,
    null,
    "included_private",
  ],
  [
    "archon",
    "1PqWz7yPXC9aMUGkXZArgr8fEJ7AAehSa",
    "Archon Firearms/ARCHON FIREARMS/VERSATILITY - RESIZE.mp4",
    "VERSATILITY RESIZE.mp4",
    "video/mp4",
    87041378,
    "Versatility",
    "unknown",
    null,
    null,
    "included_private",
  ],

  // Grayboe canonical source records.
  [
    "grayboe",
    "1G0juEGJY8WFRhGNoT9TkxRGF7rTlES25",
    "Grayboe Rifle Stocks/GRAYBOE/Approved Logos and Images/grayboe-logo-reveal-custom-nation.MOV",
    "grayboe logo reveal custom nation.MOV",
    "video/quicktime",
    4447874,
    "Brand films",
    "unknown",
    null,
    null,
    "included_private",
  ],
  [
    "grayboe",
    "1he_cZrmcozeXRokB4lSwD8xh_U3_-nmf",
    "Grayboe Rifle Stocks/GRAYBOE/Eagle lifestyle photos/Eagle DRAFT 2.mp4",
    "Eagle DRAFT 2.mp4",
    "video/mp4",
    24931108,
    "Eagle",
    "unknown",
    null,
    null,
    "included_private",
  ],
  [
    "grayboe",
    "1TRvsGGdNiPaBOzkvdaM-5c3Hb_jZTP-f",
    "Grayboe Rifle Stocks/GRAYBOE/GRAYBOE-FLAGSTAFF-THE-TACTICAL-NATION.mp4",
    "GRAYBOE FLAGSTAFF THE TACTICAL NATION.mp4",
    "video/mp4",
    40103989,
    "Flagstaff",
    "unknown",
    null,
    null,
    "included_private",
  ],
  [
    "grayboe",
    "1KpjzKymsJUqg4rQTfzLKP-hXfrsloXkv",
    "Grayboe Rifle Stocks/GRAYBOE/GRAYBOE-PHOENIX-2-THE-TACTICAL-NATION.mp4",
    "GRAYBOE PHOENIX 2 THE TACTICAL NATION.mp4",
    "video/mp4",
    151192112,
    "Phoenix 2",
    "unknown",
    null,
    null,
    "included_private",
  ],
  [
    "grayboe",
    "1Mdt0i6aqtBDVfhHQ5vd-OxFOBGqs-zef",
    "Grayboe Rifle Stocks/GRAYBOE/IMG_1455 (2).MOV",
    "IMG 1455 (2).MOV",
    "video/quicktime",
    4447874,
    "Brand films",
    "unknown",
    null,
    null,
    "included_private",
  ],
  [
    "grayboe",
    "1g0nd7E4tSY68EWJWzvUHx5VRcsYXKddK",
    "Grayboe Rifle Stocks/GRAYBOE/THE-UNIVERSAL-MINI-CHASSIS-GRAYBOE-THE-TACTICAL-NATION.mp4",
    "THE UNIVERSAL MINI CHASSIS GRAYBOE THE TACTICAL NATION.mp4",
    "video/mp4",
    44900483,
    "Universal Mini Chassis",
    "unknown",
    null,
    null,
    "included_private",
  ],
];

// Every supplied source record is retained. These 13 records are possible aliases
// based on normalized filenames and exact byte sizes only. R2 SHA-256 is the final
// deduplication authority, so none of these records may be deleted automatically.
const aliasVideos = [
  [
    "archon",
    "1LNarnYxC1Ahv7DYQAc_c7eZ_xy83RKzC",
    "Archon/ARCHON FIREARMS/Control  portrait3 - Jonathan’s MacBook Pro.mp4",
    "Control  portrait3 - Jonathan’s MacBook Pro.mp4",
    "video/mp4",
    79654126,
    "Control",
    "portrait",
    "1m66EYP_l77fIDwOjA0F5vghxsvS7vC3D",
  ],
  [
    "archon",
    "1-FXg8mUvL4UbAJw1HnRHUKPHnSfhHj7L",
    "Archon/ARCHON FIREARMS/Control prechod_1 - Jonathan’s MacBook Pro.mp4",
    "Control prechod_1 - Jonathan’s MacBook Pro.mp4",
    "video/mp4",
    75861958,
    "Control",
    "unknown",
    "1OftXRW4p8Pobs_c-5LlTx1XUzeIyGQIy",
  ],
  [
    "archon",
    "1yRO1RmjEL_LZDGtxzqUt8yGMpwiUZ8Hn",
    "Archon/ARCHON FIREARMS/Control prechod_2 - Jonathan’s MacBook Pro.mp4",
    "Control prechod_2 - Jonathan’s MacBook Pro.mp4",
    "video/mp4",
    75852827,
    "Control",
    "unknown",
    "17xCScoJLBessfj567IfTXsXE6kWDwoAS",
  ],
  [
    "archon",
    "1jYzon4Wj9plB3K68pCEnZOLc3oi6P6Gb",
    "Archon/ARCHON FIREARMS/Control Resize - Jonathan’s MacBook Pro.mp4",
    "Control Resize - Jonathan’s MacBook Pro.mp4",
    "video/mp4",
    143433723,
    "Control",
    "unknown",
    "1-0GOp1SUKmD2AhgVjo6vkASyi_3B6iev",
  ],
  [
    "archon",
    "1eVeHtPxY3JPRfz-uEj1EJjm7b_SBcT16",
    "Archon/ARCHON FIREARMS/Hero-25s-V02 - Jonathan’s MacBook Pro.mp4",
    "Hero-25s-V02 - Jonathan’s MacBook Pro.mp4",
    "video/mp4",
    27257751,
    "Hero films",
    "unknown",
    "18Re760lwyqXh_24SZeMwO0m0ibkJpTHo",
  ],
  [
    "archon",
    "1m3w77yta6_1cSUuwQxel5Y_P_JbyBWHV",
    "Archon/ARCHON FIREARMS/VERSATILITY  portrait - Jonathan’s MacBook Pro.mp4",
    "VERSATILITY  portrait - Jonathan’s MacBook Pro.mp4",
    "video/mp4",
    69067592,
    "Versatility",
    "portrait",
    "18UBjr_ppSnMgt1idswtCwDpJHQzZDkVs",
  ],
  [
    "archon",
    "13qKqsnOsYzlVQ15xkuX0ttiOn5WVFUTV",
    "Archon/ARCHON FIREARMS/VERSATILITY - RESIZE - Jonathan’s MacBook Pro.mp4",
    "VERSATILITY - RESIZE - Jonathan’s MacBook Pro.mp4",
    "video/mp4",
    87041378,
    "Versatility",
    "unknown",
    "1PqWz7yPXC9aMUGkXZArgr8fEJ7AAehSa",
  ],
  [
    "grayboe",
    "1i4GxAbN2l95CgK_TM1vCFLIPaFiXtFF3",
    "Grayboe Rifle Stocks/GRAYBOE/Approved Logos and Images/grayboe-logo-reveal-custom-nation - Jonathan’s MacBook Pro.MOV",
    "grayboe-logo-reveal-custom-nation - Jonathan’s MacBook Pro.MOV",
    "video/quicktime",
    4447874,
    "Brand films",
    "unknown",
    "1G0juEGJY8WFRhGNoT9TkxRGF7rTlES25",
  ],
  [
    "grayboe",
    "1OuBFbfJLTGTlLnhTQCcRMJjfbLkX5baq",
    "Grayboe Rifle Stocks/GRAYBOE/Eagle lifestyle photos/Eagle DRAFT 2 - Jonathan’s MacBook Pro.mp4",
    "Eagle DRAFT 2 - Jonathan’s MacBook Pro.mp4",
    "video/mp4",
    24931108,
    "Eagle",
    "unknown",
    "1he_cZrmcozeXRokB4lSwD8xh_U3_-nmf",
  ],
  [
    "grayboe",
    "1UlZ-muf2DKk2c9MytdiiRVjPpbESu_Ky",
    "Grayboe Rifle Stocks/GRAYBOE/GRAYBOE-FLAGSTAFF-THE-TACTICAL-NATION - Jonathan’s MacBook Pro.mp4",
    "GRAYBOE-FLAGSTAFF-THE-TACTICAL-NATION - Jonathan’s MacBook Pro.mp4",
    "video/mp4",
    40103989,
    "Flagstaff",
    "unknown",
    "1TRvsGGdNiPaBOzkvdaM-5c3Hb_jZTP-f",
  ],
  [
    "grayboe",
    "1B39xlySKji7HptX1dk6KYH9ZLnsgr2Y7",
    "Grayboe Rifle Stocks/GRAYBOE/GRAYBOE-PHOENIX-2-THE-TACTICAL-NATION - Jonathan’s MacBook Pro.mp4",
    "GRAYBOE-PHOENIX-2-THE-TACTICAL-NATION - Jonathan’s MacBook Pro.mp4",
    "video/mp4",
    151192112,
    "Phoenix 2",
    "unknown",
    "1KpjzKymsJUqg4rQTfzLKP-hXfrsloXkv",
  ],
  [
    "grayboe",
    "10LZhB90M8xlTS5sJT3O5-arLxMUubqbS",
    "Grayboe Rifle Stocks/GRAYBOE/IMG_1455 (2) - Jonathan’s MacBook Pro.MOV",
    "IMG_1455 (2) - Jonathan’s MacBook Pro.MOV",
    "video/quicktime",
    4447874,
    "Brand films",
    "unknown",
    "1Mdt0i6aqtBDVfhHQ5vd-OxFOBGqs-zef",
  ],
  [
    "grayboe",
    "1YdgGQCGB5RNyspBP1-CrG96OaSib8l9y",
    "Grayboe Rifle Stocks/GRAYBOE/THE-UNIVERSAL-MINI-CHASSIS-GRAYBOE-THE-TACTICAL-NATION - Jonathan’s MacBook Pro.mp4",
    "THE-UNIVERSAL-MINI-CHASSIS-GRAYBOE-THE-TACTICAL-NATION - Jonathan’s MacBook Pro.mp4",
    "video/mp4",
    44900483,
    "Universal Mini Chassis",
    "unknown",
    "1g0nd7E4tSY68EWJWzvUHx5VRcsYXKddK",
  ],
];

const videoItems = [];

for (const item of hardyManifest.items.filter((candidate) =>
  candidate.mimeType.startsWith("video/"),
)) {
  const carbonHunter = item.sourceFileId === "1wNp4ZPDWHjNXVDT6ZnEcIF34hEiKS8U3";
  videoItems.push(
    makeItem({
      channel: channels.hardy,
      sourceFileId: item.sourceFileId,
      sourcePath: item.path,
      title: item.title,
      mediaKind: "video",
      mimeType: item.mimeType,
      byteSize: item.byteSize,
      width: carbonHunter ? 676 : null,
      height: carbonHunter ? 1280 : null,
      orientation: carbonHunter ? "portrait" : "unknown",
      collection: item.collection,
      inclusionStatus: "included_private",
    }),
  );
}

for (const item of pofManifest.items) {
  videoItems.push(
    makeItem({
      channel: channels.pof,
      sourceFileId: item.sourceFileId,
      sourcePath: `${pofManifest.source.path}/${item.title}`,
      title: item.title,
      mediaKind: "video",
      mimeType: item.mimeType,
      byteSize: item.byteSize,
      width: item.video.width,
      height: item.video.height,
      orientation: item.video.orientation,
      collection: "POF USA films",
      inclusionStatus: "included_private",
    }),
  );
}

for (const [
  brand,
  sourceFileId,
  sourcePath,
  title,
  mimeType,
  byteSize,
  collection,
  orientation,
  width,
  height,
  inclusionStatus,
] of otherVideos) {
  videoItems.push(
    makeItem({
      channel: channels[brand],
      sourceFileId,
      sourcePath,
      title,
      mediaKind: "video",
      mimeType,
      byteSize,
      collection,
      orientation,
      width,
      height,
      inclusionStatus,
    }),
  );
}

for (const [
  brand,
  sourceFileId,
  sourcePath,
  title,
  mimeType,
  byteSize,
  collection,
  orientation,
  canonicalSourceFileId,
] of aliasVideos) {
  videoItems.push(
    makeItem({
      channel: channels[brand],
      sourceFileId,
      sourcePath,
      title,
      description: `Possible source alias of ${canonicalSourceFileId}; filename and byte-size match only. Retained until private R2 SHA-256 verification.`,
      mediaKind: "video",
      mimeType,
      byteSize,
      collection,
      orientation,
      inclusionStatus: "source_alias_private",
    }),
  );
}

let selectedImages = [];
try {
  const selected = await readJson("data/selected-brand-media.json");
  selectedImages = selected.items.map((item) =>
    makeItem({
      channel:
        channels[
          {
            "Hardy Rifles": "hardy",
            "POF USA": "pof",
            "Archon Firearms": "archon",
            "Grayboe Rifle Stocks": "grayboe",
          }[item.brand]
        ],
      sourceFileId: item.driveId,
      sourcePath: item.sourcePath,
      title: item.sourceTitle,
      description: item.subject,
      mediaKind: "image",
      mimeType: item.sourceMimeType ?? "image/jpeg",
      byteSize: item.sourceBytes ?? null,
      width: item.sourceWidth,
      height: item.sourceHeight,
      orientation: item.sourceOrientation,
      collection: "Selected official media",
      localPreviewPath: item.outputPath.replace(/^\/public/, ""),
      inclusionStatus: "included_private",
    }),
  );
} catch (error) {
  if (error?.code !== "ENOENT") throw error;
}

const items = [...videoItems, ...selectedImages].map((item, index) => ({
  ...item,
  sortOrder: index + 1,
}));
const manifest = {
  schemaVersion: 1,
  generatedAt: "2026-08-29T00:00:00.000Z",
  sourceProvider: "google_drive",
  sharedRootFolderId: "1lG0tzoeyAXsrDmp1sZrSwLZ-Hd6uv3Fk",
  policy: {
    driveAccess: "read_only",
    archiveVisibility: "private",
    releaseStatus: "draft_only",
    automaticPublish: false,
    automaticSyndication: false,
    excludedFolderName: "01. Strategy",
    excludedFileIds: ["1lL8t21SdfkrcWqjxiF4b_uCkjvWYOnPg", "1P1t548M8ASIHRFt36XA9TXbQ4MLfES-z"],
  },
  summary: {
    canonicalVideos: videoItems.filter((item) => item.inclusionStatus === "included_private")
      .length,
    aliasVideoSources: videoItems.filter((item) => item.inclusionStatus === "source_alias_private")
      .length,
    selectedImages: selectedImages.length,
    privatePreviewVideos: videoItems.filter(
      (item) => item.playbackStatus === "private_preview_ready",
    ).length,
  },
  items,
};

await writeFile(
  path.join(root, "data/official-channel-media.json"),
  `${JSON.stringify(manifest, null, 2)}\n`,
);
console.log(JSON.stringify(manifest.summary));

function makeItem({
  channel,
  sourceFileId,
  sourcePath,
  title,
  description = "",
  mediaKind,
  mimeType,
  byteSize = null,
  width = null,
  height = null,
  orientation = "unknown",
  collection,
  localPreviewPath = null,
  inclusionStatus,
}) {
  if (!channel) throw new Error(`Unknown channel for ${sourceFileId}`);
  const digest = createHash("sha256")
    .update(`${channel.id}:${sourceFileId}`)
    .digest("hex")
    .slice(0, 24);
  const id = `official_media_${digest}`;
  const presentation =
    mediaKind === "video" ? presentationForVideo({ id, channel, title, collection }) : null;
  return {
    id,
    channelId: channel.id,
    channelSlug: channel.slug,
    brandName: channel.name,
    sourceFileId,
    sourcePath,
    title,
    description,
    mediaKind,
    mimeType,
    byteSize,
    width,
    height,
    rotationDegrees: 0,
    orientation,
    durationMs: null,
    collection,
    localPreviewPath,
    cardArtworkPath: presentation?.cardArtworkPath ?? null,
    channelSection: presentation?.channelSection ?? null,
    artworkDisclosure: presentation ? "Brand-supplied channel artwork" : null,
    playbackStatus: mediaKind === "video" ? "awaiting_private_archive" : null,
    previewPlaybackPath: null,
    inclusionStatus,
    releaseStatus: "draft_only",
    automaticPublish: false,
    automaticSyndication: false,
  };
}

function presentationForVideo({ id, channel, title, collection }) {
  const normalized = `${title} ${collection}`.toLowerCase();
  const explicitArtwork = cardArtworkById[id];

  if (channel.slug === "hardy-rifles") {
    const meetTheLineUp =
      /(walk through|walk-through|unboxing|project x carbon hunter|project x\s+hunter)/.test(
        normalized,
      );
    const howItsMade =
      /(hardy action|attaching barrel|machining|hawk eye|firing pins|journey of a receiver)/.test(
        normalized,
      );
    return {
      cardArtworkPath: explicitArtwork ?? "/brands/hardy/media/hardy-hybrid-studio-rifles.webp",
      channelSection: meetTheLineUp
        ? "Meet the line up"
        : howItsMade
          ? "How it’s made"
          : "Class Hardy",
    };
  }

  if (channel.slug === "pof-usa") {
    return {
      cardArtworkPath: explicitArtwork ?? "/brands/pof/media/pof-rifle-lakeside.webp",
      channelSection: "Meet the line up",
    };
  }

  if (channel.slug === "archon-firearms") {
    const fallback = normalized.includes("control")
      ? "/brands/archon/media/archon-type-b-slide-detail.webp"
      : normalized.includes("versatility")
        ? "/brands/archon/media/archon-three-pistol-configurations.webp"
        : "/brands/archon/media/archon-pistol-lineup-red.webp";
    return {
      cardArtworkPath: explicitArtwork ?? fallback,
      channelSection: normalized.includes("control")
        ? "Control"
        : normalized.includes("versatility")
          ? "Versatility"
          : "Archon in motion",
    };
  }

  const grayboeFallback = normalized.includes("eagle")
    ? "/brands/grayboe/media/grayboe-eagle-product-profile.webp"
    : normalized.includes("flagstaff")
      ? "/brands/grayboe/media/grayboe-flagstaff-mountain-rifle.webp"
      : normalized.includes("phoenix")
        ? "/brands/grayboe/media/grayboe-phoenix-2-mountains.webp"
        : normalized.includes("chassis")
          ? "/brands/grayboe/media/grayboe-halo-stock-stump.webp"
          : "/brands/grayboe/media/grayboe-flagstaff-mountain-binos.webp";
  return {
    cardArtworkPath: explicitArtwork ?? grayboeFallback,
    channelSection: "Meet the line up",
  };
}
