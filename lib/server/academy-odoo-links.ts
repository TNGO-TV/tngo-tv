import { env } from "cloudflare:workers";
import { getD1 } from "../../db";
import { getPublishedAcademyCourse } from "./academy-public";
import { AcademyStudioInputError } from "./academy-studio";
import { ownerIdentityAllowed } from "./customer-context";
import { ODOO_CATALOG_MAX_AGE_MS, OdooCatalogError, validateOdooCatalogState, type OdooCatalogState } from "./odoo-catalog-schema.js";
import { readOdooCatalogSnapshot } from "./odoo-catalog-store";

type Owner = { actor: string; accountUserId: string; organizationId: "org_tngo" };
type CourseRow = { id: string; title: string; slug: string; status: string; version: number };
type LinkRow = { programmeId: string; odooCourseId: number; linkedSequence: number; linkedAt: string; nativeStatus: string | null };
export type AcademyOdooConflict = { programmeId: string; odooCourseId: number; code: "mapping_conflict" | "native_course_unavailable" };
type AttachmentStatus = "current" | "source_missing" | "restricted" | "catalog_unavailable" | "mapping_conflict";
type CatalogStatus = "fresh" | "missing" | "stale" | "refresh_failed" | "invalid" | "unavailable";
type Snapshot = Awaited<ReturnType<typeof readOdooCatalogSnapshot>>;

const ownerGate = `EXISTS (SELECT 1 FROM organization_memberships membership
  WHERE membership.organization_id = course.organization_id AND membership.user_email = ?
    AND membership.status = 'active' AND membership.role IN ('owner', 'platform_owner'))`;

async function nativeCourse(owner: Owner, courseId: string) {
  if (owner.organizationId !== "org_tngo" || !ownerIdentityAllowed(owner.actor, owner.accountUserId)) {
    throw new AcademyStudioInputError("ACADEMY_OWNER_REQUIRED", "An active TNGo owner account is required.", 403);
  }
  const course = await getD1().prepare(`SELECT course.programme_id AS id, programme.title, programme.slug, course.status, course.version
    FROM academy_courses course JOIN programmes programme ON programme.id = course.programme_id
      AND programme.organization_id = course.organization_id
    WHERE course.organization_id = 'org_tngo' AND course.programme_id = ? AND course.status <> 'archived'
      AND programme.status <> 'archived' AND ${ownerGate}`)
    .bind(courseId, owner.actor).first<CourseRow>();
  if (!course) throw new AcademyStudioInputError("ACADEMY_COURSE_NOT_FOUND", "This course is not available to your owner account.", 404);
  return course;
}

async function readLinks() {
  try {
    return (await getD1().prepare(`SELECT link.course_id AS programmeId, link.odoo_course_id AS odooCourseId,
        link.snapshot_sequence AS linkedSequence, link.created_at AS linkedAt,
        CASE WHEN programme.status <> 'archived' THEN course.status ELSE 'archived' END AS nativeStatus
      FROM academy_odoo_links link
      LEFT JOIN academy_courses course ON course.programme_id = link.course_id AND course.organization_id = link.organization_id
      LEFT JOIN programmes programme ON programme.id = course.programme_id AND programme.organization_id = course.organization_id
      WHERE link.organization_id = 'org_tngo' AND link.company_id = 1 AND link.website_id = 1
      ORDER BY link.course_id`).all<LinkRow>()).results;
  } catch {
    throw new AcademyStudioInputError("ACADEMY_ODOO_LINKS_UNAVAILABLE", "Course record attachments are temporarily unavailable.", 503);
  }
}

/** Owner-side composition only. Never writes or advances the machine snapshot. */
export async function reconcileAcademyOdooLinks(input: OdooCatalogState | null) {
  const state = input ? validateOdooCatalogState(input) : null;
  const links = await readLinks();
  const conflicts: AcademyOdooConflict[] = [];
  const conflictKeys = new Set<string>();
  const conflictingProgrammes = new Set<string>();
  const conflictingSources = new Set<number>();
  const machineByProgramme = new Map(state?.mappings.map(row => [row.programmeId, row]) ?? []);
  const machineBySource = new Map(state?.mappings.map(row => [row.odooCourseId, row]) ?? []);
  for (const local of links) {
    if (!local.nativeStatus || local.nativeStatus === "archived") {
      conflicts.push({ programmeId: local.programmeId, odooCourseId: local.odooCourseId, code: "native_course_unavailable" });
      conflictingProgrammes.add(local.programmeId); conflictingSources.add(local.odooCourseId);
    }
    for (const machine of new Set([machineByProgramme.get(local.programmeId), machineBySource.get(local.odooCourseId)])) {
      if (machine && (machine.programmeId === local.programmeId || machine.odooCourseId === local.odooCourseId)
        && (machine.programmeId !== local.programmeId || machine.odooCourseId !== local.odooCourseId)) {
        for (const row of [local, machine]) {
          const key = JSON.stringify([row.programmeId, row.odooCourseId]);
          if (!conflictKeys.has(key)) {
            conflictKeys.add(key);
            conflicts.push({ programmeId: row.programmeId, odooCourseId: row.odooCourseId, code: "mapping_conflict" });
          }
          conflictingProgrammes.add(row.programmeId); conflictingSources.add(row.odooCourseId);
        }
      }
    }
  }
  const mappings = new Map<string, OdooCatalogState["mappings"][number]>();
  for (const row of [...(state?.mappings ?? []), ...links]) {
    if (!conflictingProgrammes.has(row.programmeId) && !conflictingSources.has(row.odooCourseId)) {
      mappings.set(row.programmeId, { programmeId: row.programmeId, odooCourseId: row.odooCourseId, companyId: 1, websiteId: 1 });
    }
  }
  return { state: state ? { ...state, mappings: [...mappings.values()].sort((a, b) => a.programmeId.localeCompare(b.programmeId)) } : null, links, conflicts };
}

async function catalogue() {
  let snapshot: Snapshot = null;
  let status: CatalogStatus = "missing";
  try {
    snapshot = await readOdooCatalogSnapshot(env.BUCKET);
    const state = snapshot?.envelope.state;
    const source = state?.catalog;
    const age = source ? Date.now() - Date.parse(source.updatedAt) : null;
    status = !snapshot || !source ? "missing" : state?.lastSync?.ok === false ? "refresh_failed"
      : age !== null && (age < 0 || age > ODOO_CATALOG_MAX_AGE_MS) ? "stale" : "fresh";
    // The first failed sync has no last-good catalogue but is still a failure.
    if (state?.lastSync?.ok === false) status = "refresh_failed";
  } catch (error) {
    status = error instanceof OdooCatalogError && error.code === "INVALID_STORED_SNAPSHOT" ? "invalid" : "unavailable";
  }
  return { snapshot, status };
}

function attachmentStatus(id: number, programmeId: string, catalog: Awaited<ReturnType<typeof catalogue>>, conflicts: AcademyOdooConflict[]): AttachmentStatus {
  if (conflicts.some(row => row.programmeId === programmeId || row.odooCourseId === id)) return "mapping_conflict";
  if (catalog.status !== "fresh") return "catalog_unavailable";
  const source = catalog.snapshot?.envelope.state.catalog?.courses.find(row => row.odoo_course_id === id);
  return !source ? "source_missing" : source.visibility !== "public" ? "restricted" : "current";
}

export async function getAcademyOdooAttachment(owner: Owner, courseId: string) {
  const course = await nativeCourse(owner, courseId);
  const catalog = await catalogue();
  const { links, conflicts } = await reconcileAcademyOdooLinks(catalog.snapshot?.envelope.state ?? null);
  const link = links.find(row => row.programmeId === courseId);
  const bridge = catalog.snapshot?.envelope.state.mappings.find(row => row.programmeId === courseId);
  const published = course.status === "published" ? await getPublishedAcademyCourse(courseId, "id") : null;
  const selectedId = link?.odooCourseId ?? bridge?.odooCourseId;
  const claimedElsewhere = new Set([
    ...links.filter(row => row.programmeId !== courseId).map(row => row.odooCourseId),
    ...(catalog.snapshot?.envelope.state.mappings ?? []).filter(row => row.programmeId !== courseId).map(row => row.odooCourseId),
    ...conflicts.map(row => row.odooCourseId),
  ]);
  const sources = catalog.status === "fresh" ? (catalog.snapshot?.envelope.state.catalog?.courses ?? [])
    .filter(row => row.visibility === "public" && (!claimedElsewhere.has(row.odoo_course_id) || row.odoo_course_id === selectedId)) : [];
  const visibleSources = sources.slice(0, 100);
  const selectedSource = sources.find(row => row.odoo_course_id === selectedId);
  if (selectedSource && !visibleSources.includes(selectedSource)) visibleSources[visibleSources.length - 1] = selectedSource;
  return {
    course: { ...course, studioPath: `/course-studio?course=${encodeURIComponent(courseId)}`,
      publicPath: published ? `/academy/courses/${encodeURIComponent(published.slug)}` : null },
    catalog: { status: catalog.status, sequence: catalog.snapshot?.envelope.sequence ?? null,
      updatedAt: catalog.snapshot?.envelope.state.catalog?.updatedAt ?? null, moduleReadiness: "unknown" as const },
    attachment: link ? { origin: "owner" as const, odooCourseId: link.odooCourseId, linkedSequence: link.linkedSequence, linkedAt: link.linkedAt,
      status: attachmentStatus(link.odooCourseId, courseId, catalog, conflicts) }
      : bridge ? { origin: "catalog" as const, odooCourseId: bridge.odooCourseId, linkedSequence: null, linkedAt: null,
        status: attachmentStatus(bridge.odooCourseId, courseId, catalog, conflicts) } : null,
    sourceCourses: visibleSources.map(row => ({ id: row.odoo_course_id, title: row.title, courseType: row.course_type })),
    sourceCourseCount: sources.length, sourceCoursesTruncated: sources.length > visibleSources.length,
    conflicts: conflicts.filter(row => row.programmeId === courseId || (link && row.odooCourseId === link.odooCourseId)),
    externalRecordPath: null,
  };
}

export type AcademyOdooAttachment = Awaited<ReturnType<typeof getAcademyOdooAttachment>>;

export async function attachAcademyOdooCourse(owner: Owner, courseId: string, input: unknown) {
  if (!input || typeof input !== "object" || Array.isArray(input)
    || Object.keys(input).some(key => key !== "odooCourseId" && key !== "expectedSequence")) {
    throw new AcademyStudioInputError("ACADEMY_ODOO_INPUT_INVALID", "Choose a course record from the current catalogue.");
  }
  const { odooCourseId, expectedSequence } = input as { odooCourseId?: unknown; expectedSequence?: unknown };
  if (typeof odooCourseId !== "number" || !Number.isSafeInteger(odooCourseId) || odooCourseId < 1
    || typeof expectedSequence !== "number" || !Number.isSafeInteger(expectedSequence) || expectedSequence < 1) {
    throw new AcademyStudioInputError("ACADEMY_ODOO_INPUT_INVALID", "Choose a valid course record and catalogue sequence.");
  }
  await nativeCourse(owner, courseId);
  const catalog = await catalogue();
  const current = await reconcileAcademyOdooLinks(catalog.snapshot?.envelope.state ?? null);
  const existing = current.links.find(row => row.programmeId === courseId);
  const collision = current.conflicts.some(row => row.programmeId === courseId || row.odooCourseId === odooCourseId)
    || current.links.some(row => row.programmeId !== courseId && row.odooCourseId === odooCourseId)
    || (catalog.snapshot?.envelope.state.mappings ?? []).some(row =>
      (row.programmeId === courseId || row.odooCourseId === odooCourseId)
      && (row.programmeId !== courseId || row.odooCourseId !== odooCourseId));
  if (collision || (existing && existing.odooCourseId !== odooCourseId)) {
    throw new AcademyStudioInputError("ACADEMY_ODOO_MAPPING_CONFLICT", "This course or Odoo record already has a different attachment. Existing links were preserved.", 409);
  }
  // Lost responses can replay the same immutable relationship without new writes.
  if (existing) return { ...await getAcademyOdooAttachment(owner, courseId), replayed: true };
  if (catalog.status !== "fresh" || !catalog.snapshot?.envelope.state.catalog) {
    throw new AcademyStudioInputError("ACADEMY_ODOO_CATALOG_UNAVAILABLE", "A fresh Odoo course catalogue is required before attaching a record.", 409);
  }
  if (catalog.snapshot.envelope.sequence !== expectedSequence) {
    throw new AcademyStudioInputError("ACADEMY_ODOO_SEQUENCE_CONFLICT", "The catalogue changed. Reload the available course records before attaching.", 409);
  }
  const source = catalog.snapshot.envelope.state.catalog.courses.find(row => row.odoo_course_id === odooCourseId);
  if (!source || source.visibility !== "public") {
    throw new AcademyStudioInputError("ACADEMY_ODOO_SOURCE_UNAVAILABLE", "This Odoo course record is not available for attachment.", 404);
  }
  const now = new Date().toISOString();
  const result = await getD1().prepare(`INSERT INTO academy_odoo_links
      (course_id, organization_id, company_id, website_id, odoo_course_id, snapshot_sequence,
       snapshot_updated_at, created_by, account_user_id, created_at)
      SELECT course.programme_id, course.organization_id, 1, 1, ?, ?, ?, ?, ?, ?
      FROM academy_courses course JOIN programmes programme ON programme.id = course.programme_id
        AND programme.organization_id = course.organization_id
      WHERE course.organization_id = 'org_tngo' AND course.programme_id = ? AND course.status <> 'archived'
        AND programme.status <> 'archived' AND ${ownerGate}
      ON CONFLICT DO NOTHING`)
    .bind(odooCourseId, expectedSequence, catalog.snapshot.envelope.state.catalog.updatedAt, owner.actor, owner.accountUserId, now, courseId, owner.actor).run();
  if (Number(result.meta.changes) !== 1) {
    await nativeCourse(owner, courseId);
    const winner = (await readLinks()).find(row => row.programmeId === courseId);
    if (winner?.odooCourseId === odooCourseId) return { ...await getAcademyOdooAttachment(owner, courseId), replayed: true };
    throw new AcademyStudioInputError("ACADEMY_ODOO_MAPPING_CONFLICT", "Another attachment changed this course or Odoo record. Reload to check the existing link.", 409);
  }
  return { ...await getAcademyOdooAttachment(owner, courseId), replayed: false };
}
