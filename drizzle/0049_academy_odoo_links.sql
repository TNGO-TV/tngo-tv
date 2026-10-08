-- Unnumbered candidate. Central allocates and applies this before release.
-- Owner-approved TNGo attachment pointers; Odoo retains its business records.
-- The machine R2 catalogue and sequence remain independently owned and unchanged.
CREATE TABLE academy_odoo_links (
  course_id TEXT PRIMARY KEY NOT NULL REFERENCES academy_courses(programme_id) ON DELETE RESTRICT,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE RESTRICT,
  company_id INTEGER NOT NULL DEFAULT 1,
  website_id INTEGER NOT NULL DEFAULT 1,
  odoo_course_id INTEGER NOT NULL,
  snapshot_sequence INTEGER NOT NULL,
  snapshot_updated_at TEXT NOT NULL,
  created_by TEXT NOT NULL,
  account_user_id TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT academy_odoo_links_scope_check CHECK(organization_id = 'org_tngo' AND company_id = 1 AND website_id = 1),
  CONSTRAINT academy_odoo_links_source_check CHECK(typeof(odoo_course_id) = 'integer' AND odoo_course_id BETWEEN 1 AND 9007199254740991),
  CONSTRAINT academy_odoo_links_sequence_check CHECK(typeof(snapshot_sequence) = 'integer' AND snapshot_sequence BETWEEN 1 AND 9007199254740991),
  CONSTRAINT academy_odoo_links_actor_check CHECK(length(trim(created_by)) > 0 AND length(trim(account_user_id)) > 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX academy_odoo_links_source_unique ON academy_odoo_links(company_id, website_id, odoo_course_id);
--> statement-breakpoint
CREATE TRIGGER academy_odoo_links_scope_insert BEFORE INSERT ON academy_odoo_links
WHEN NOT EXISTS (
  SELECT 1 FROM academy_courses course
  JOIN programmes programme ON programme.id = course.programme_id AND programme.organization_id = course.organization_id
  JOIN organization_memberships owner ON owner.organization_id = course.organization_id
    AND owner.user_email = NEW.created_by AND owner.role IN ('owner', 'platform_owner') AND owner.status = 'active'
  WHERE course.programme_id = NEW.course_id AND course.organization_id = NEW.organization_id
    AND course.status <> 'archived' AND programme.status <> 'archived'
)
BEGIN SELECT RAISE(ABORT, 'Odoo attachment requires a same-tenant current course and active owner'); END;
--> statement-breakpoint
CREATE TRIGGER academy_odoo_links_immutable BEFORE UPDATE ON academy_odoo_links
BEGIN SELECT RAISE(ABORT, 'Odoo course attachments are immutable'); END;
--> statement-breakpoint
CREATE TRIGGER academy_odoo_links_no_delete BEFORE DELETE ON academy_odoo_links
BEGIN SELECT RAISE(ABORT, 'Odoo course attachments cannot be removed'); END;
