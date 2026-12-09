-- A film or Story may be any exact multiple of TNGO's shape at or above TNGO's size (3840x2160 is a film).
DROP VIEW verified_studio_video_slots;
--> statement-breakpoint
CREATE VIEW verified_studio_video_slots AS
SELECT asset.id AS asset_id, asset.organization_id, asset.provider_asset_id,
       measured.width, measured.height, measured.duration_ms,
       CASE WHEN measured.width > measured.height THEN 'film' ELSE 'story' END AS slot
FROM media_assets asset
JOIN media_asset_video_metadata measured
  ON measured.asset_id = asset.id
 AND measured.organization_id = asset.organization_id
 AND measured.provider_asset_id = asset.provider_asset_id
WHERE asset.status = 'ready'
  AND asset.video_provider IN ('cloudflare_stream', 'mux')
  AND asset.stream_access_policy = 'signed_required'
  AND ((measured.width >= 1920 AND measured.width * 9 = measured.height * 16)
    OR (measured.height >= 1920 AND measured.width * 16 = measured.height * 9 AND measured.duration_ms BETWEEN 1 AND 180000));
