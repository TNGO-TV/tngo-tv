/** Internal SQL aliases only. Never pass request input to this builder. */
export function shortFormEligibleSql(assetAlias: string) {
  if (!/^[a-z_]+$/.test(assetAlias)) throw new Error("Invalid internal asset alias");
  return `(${assetAlias}.status='ready' AND ${assetAlias}.video_provider IN ('cloudflare_stream','mux')
    AND ${assetAlias}.stream_access_policy='signed_required' AND EXISTS (
      SELECT 1 FROM media_asset_video_metadata verified_video
      WHERE verified_video.asset_id=${assetAlias}.id
        AND verified_video.organization_id=${assetAlias}.organization_id
        AND verified_video.provider_asset_id=${assetAlias}.provider_asset_id
        AND verified_video.width>0 AND verified_video.height>0
        AND verified_video.width*16=verified_video.height*9
        AND verified_video.duration_ms>0 AND verified_video.duration_ms<=180000
    ))`;
}
