-- Zin.Zan in Brand Studio (founder, 30 Nov 2026): one switch per channel, set by TNGO's owner to
-- give a newly signed-up brand access. All founding brands have it from the start.
ALTER TABLE channels ADD COLUMN zinzan_enabled INTEGER NOT NULL DEFAULT 0 CHECK(zinzan_enabled IN (0,1));
--> statement-breakpoint
UPDATE channels SET zinzan_enabled = 1
WHERE organization_id = 'org_tngo'
  AND channel_type = 'manufacturer'
  AND slug IN ('pof-usa', 'hardy-rifles', 'archon-firearms', 'grayboe-rifle-stocks');
