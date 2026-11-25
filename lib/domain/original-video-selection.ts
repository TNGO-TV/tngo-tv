// Owner selection, 14 September 2026: manufacturer originals only.
// Preserve stored source bytes and private review; exclude local marketing editions from public delivery.
const excludedIds = new Set([
  "official_media_784bf4a9a03c8f771812e84d",
  "official_media_70ec81b8a87339ec21e8bb43",
  "official_media_2bff7fc3e08206e21c672134",
  "official_media_a975388b8c99f66125cc784c",
  "official_media_c60e0b58b5e2b3a7605789c5",
]);
const excludedHashes = new Set([
  "de4d159171f6543eeb0a3800f0fd70a4c51cd5faac996bd63433c089ff11e0fc",
  "2d304513f0884f11a22918594b4e1594ede1b6a189611de517b363b9dadbe4b2",
  "0eb5e29ab933df1fa9bd9f3fd12f2ed00756397bff25c9dc7793d6b8e68c59f7",
  "8c6e7ae1a7f8a5ac2c551844903105350ec638cd2d1c88f335ce0f5ad18e5ec6",
]);
export function isExcludedMarketingVideo(item: {id?: unknown; sourcePath?: unknown; sourceFilename?: unknown; archiveFilename?: unknown; archiveSha256?: unknown}) {
  if (typeof item.id === "string" && excludedIds.has(item.id)) return true;
  if (typeof item.archiveSha256 === "string" && excludedHashes.has(item.archiveSha256.toLowerCase())) return true;
  return [item.sourcePath, item.sourceFilename, item.archiveFilename].some(value =>
    typeof value === "string" && /(?:custom|tactical)[\s_-]+nation/i.test(value));
}
