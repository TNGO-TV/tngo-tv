-- Source measurements belong to one provider asset. Replacing that asset invalidates the match.
CREATE VIEW verified_studio_video_slots AS
SELECT asset.id AS asset_id, asset.organization_id, asset.provider_asset_id,
       measured.width, measured.height, measured.duration_ms,
       CASE WHEN measured.width = 1920 THEN 'film' ELSE 'story' END AS slot
FROM media_assets asset
JOIN media_asset_video_metadata measured
  ON measured.asset_id = asset.id
 AND measured.organization_id = asset.organization_id
 AND measured.provider_asset_id = asset.provider_asset_id
WHERE asset.status = 'ready'
  AND asset.video_provider IN ('cloudflare_stream', 'mux')
  AND asset.stream_access_policy = 'signed_required'
  AND ((measured.width = 1920 AND measured.height = 1080)
    OR (measured.width = 1080 AND measured.height = 1920 AND measured.duration_ms BETWEEN 1 AND 180000));
