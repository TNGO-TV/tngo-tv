/**
 * Returns a D1/SQLite predicate that validates the current immutable version of
 * a distribution plan against the destinations and credentials that exist now.
 *
 * `planAlias` is supplied only by server-owned SQL call sites, never user input.
 */
export function exactPlanDestinationsReadySql(planAlias: string) {
  return `
    EXISTS (
      SELECT 1
      FROM media_distribution_plan_versions readiness_pv
      WHERE readiness_pv.plan_id = ${planAlias}.id
        AND readiness_pv.organization_id = ${planAlias}.organization_id
        AND readiness_pv.channel_id = ${planAlias}.channel_id
        AND readiness_pv.revision_number = ${planAlias}.current_version_number
        AND EXISTS (
          SELECT 1
          FROM media_distribution_plan_version_destinations readiness_present
          WHERE readiness_present.plan_version_id = readiness_pv.id
            AND readiness_present.organization_id = readiness_pv.organization_id
            AND readiness_present.channel_id = readiness_pv.channel_id
        )
        AND NOT EXISTS (
          SELECT 1
          FROM media_distribution_plan_version_destinations readiness_pvd
          LEFT JOIN channel_distribution_destinations readiness_d
            ON readiness_d.id = readiness_pvd.destination_id
           AND readiness_d.organization_id = readiness_pvd.organization_id
           AND readiness_d.channel_id = readiness_pvd.channel_id
          LEFT JOIN channel_distribution_connections readiness_c
            ON readiness_c.id = readiness_d.connection_id
           AND readiness_c.organization_id = readiness_d.organization_id
           AND readiness_c.channel_id = readiness_d.channel_id
          WHERE readiness_pvd.plan_version_id = readiness_pv.id
            AND readiness_pvd.organization_id = readiness_pv.organization_id
            AND readiness_pvd.channel_id = readiness_pv.channel_id
            AND (
              readiness_d.id IS NULL
              OR readiness_c.id IS NULL
              OR readiness_d.status <> 'ready'
              OR readiness_c.status <> 'connected'
              OR NOT EXISTS (
                SELECT 1
                FROM json_each(
                  CASE
                    WHEN json_valid(readiness_d.capabilities_json)
                    THEN readiness_d.capabilities_json
                    ELSE '[]'
                  END
                ) destination_capability
                WHERE destination_capability.value = CASE
                  WHEN ${planAlias}.distribution_kind = 'vod_publish' THEN 'vod_upload'
                  ELSE 'live_simulcast'
                END
              )
              OR NOT EXISTS (
                SELECT 1
                FROM json_each(
                  CASE
                    WHEN json_valid(readiness_c.capabilities_json)
                    THEN readiness_c.capabilities_json
                    ELSE '[]'
                  END
                ) connection_capability
                WHERE connection_capability.value = CASE
                  WHEN ${planAlias}.distribution_kind = 'vod_publish' THEN 'vod_upload'
                  ELSE 'live_simulcast'
                END
              )
              OR NOT (
                (
                  readiness_c.auth_mode = 'oauth'
                  AND readiness_c.current_secret_ref IS NOT NULL
                  AND readiness_c.token_expires_at IS NOT NULL
                  AND datetime(readiness_c.token_expires_at) > datetime('now')
                  AND EXISTS (
                    SELECT 1
                    FROM channel_secret_versions readiness_connection_secret
                    WHERE readiness_connection_secret.id = readiness_c.current_secret_ref
                      AND readiness_connection_secret.organization_id = readiness_c.organization_id
                      AND readiness_connection_secret.channel_id = readiness_c.channel_id
                      AND readiness_connection_secret.subject_type = 'distribution_connection'
                      AND readiness_connection_secret.subject_id = readiness_c.id
                      AND readiness_connection_secret.purpose = 'oauth_token_bundle'
                      AND readiness_connection_secret.ciphertext IS NOT NULL
                      AND readiness_connection_secret.kdf_salt IS NOT NULL
                      AND readiness_connection_secret.iv IS NOT NULL
                      AND readiness_connection_secret.destroyed_at IS NULL
                      AND (
                        readiness_connection_secret.expires_at IS NULL
                        OR datetime(readiness_connection_secret.expires_at) > datetime('now')
                      )
                  )
                )
                OR (
                  readiness_c.auth_mode = 'manual_live'
                  AND readiness_d.secret_ref IS NOT NULL
                  AND EXISTS (
                    SELECT 1
                    FROM channel_secret_versions readiness_destination_secret
                    WHERE readiness_destination_secret.id = readiness_d.secret_ref
                      AND readiness_destination_secret.organization_id = readiness_d.organization_id
                      AND readiness_destination_secret.channel_id = readiness_d.channel_id
                      AND readiness_destination_secret.subject_type = 'distribution_destination'
                      AND readiness_destination_secret.subject_id = readiness_d.id
                      AND readiness_destination_secret.purpose = 'rtmp_stream_key'
                      AND readiness_destination_secret.ciphertext IS NOT NULL
                      AND readiness_destination_secret.kdf_salt IS NOT NULL
                      AND readiness_destination_secret.iv IS NOT NULL
                      AND readiness_destination_secret.destroyed_at IS NULL
                      AND (
                        readiness_destination_secret.expires_at IS NULL
                        OR datetime(readiness_destination_secret.expires_at) > datetime('now')
                      )
                  )
                )
              )
            )
        )
    )
  `;
}

/** Returns the same live credential check for a destination listing query. */
export function distributionDestinationReadySql(
  destinationAlias: string,
  connectionAlias: string,
  requiredCapabilitySql?: string,
) {
  const capabilityCheck = requiredCapabilitySql
    ? `
      AND EXISTS (
        SELECT 1
        FROM json_each(
          CASE WHEN json_valid(${destinationAlias}.capabilities_json)
            THEN ${destinationAlias}.capabilities_json ELSE '[]' END
        ) destination_capability
        WHERE destination_capability.value = ${requiredCapabilitySql}
      )
      AND EXISTS (
        SELECT 1
        FROM json_each(
          CASE WHEN json_valid(${connectionAlias}.capabilities_json)
            THEN ${connectionAlias}.capabilities_json ELSE '[]' END
        ) connection_capability
        WHERE connection_capability.value = ${requiredCapabilitySql}
      )
    `
    : "";

  return `
    ${destinationAlias}.status = 'ready'
    AND ${connectionAlias}.status = 'connected'
    ${capabilityCheck}
    AND (
      (
        ${connectionAlias}.auth_mode = 'oauth'
        AND ${connectionAlias}.current_secret_ref IS NOT NULL
        AND ${connectionAlias}.token_expires_at IS NOT NULL
        AND datetime(${connectionAlias}.token_expires_at) > datetime('now')
        AND EXISTS (
          SELECT 1
          FROM channel_secret_versions listing_connection_secret
          WHERE listing_connection_secret.id = ${connectionAlias}.current_secret_ref
            AND listing_connection_secret.organization_id = ${connectionAlias}.organization_id
            AND listing_connection_secret.channel_id = ${connectionAlias}.channel_id
            AND listing_connection_secret.subject_type = 'distribution_connection'
            AND listing_connection_secret.subject_id = ${connectionAlias}.id
            AND listing_connection_secret.purpose = 'oauth_token_bundle'
            AND listing_connection_secret.ciphertext IS NOT NULL
            AND listing_connection_secret.kdf_salt IS NOT NULL
            AND listing_connection_secret.iv IS NOT NULL
            AND listing_connection_secret.destroyed_at IS NULL
            AND (
              listing_connection_secret.expires_at IS NULL
              OR datetime(listing_connection_secret.expires_at) > datetime('now')
            )
        )
      )
      OR (
        ${connectionAlias}.auth_mode = 'manual_live'
        AND ${destinationAlias}.secret_ref IS NOT NULL
        AND EXISTS (
          SELECT 1
          FROM channel_secret_versions listing_destination_secret
          WHERE listing_destination_secret.id = ${destinationAlias}.secret_ref
            AND listing_destination_secret.organization_id = ${destinationAlias}.organization_id
            AND listing_destination_secret.channel_id = ${destinationAlias}.channel_id
            AND listing_destination_secret.subject_type = 'distribution_destination'
            AND listing_destination_secret.subject_id = ${destinationAlias}.id
            AND listing_destination_secret.purpose = 'rtmp_stream_key'
            AND listing_destination_secret.ciphertext IS NOT NULL
            AND listing_destination_secret.kdf_salt IS NOT NULL
            AND listing_destination_secret.iv IS NOT NULL
            AND listing_destination_secret.destroyed_at IS NULL
            AND (
              listing_destination_secret.expires_at IS NULL
              OR datetime(listing_destination_secret.expires_at) > datetime('now')
            )
        )
      )
    )
  `;
}
