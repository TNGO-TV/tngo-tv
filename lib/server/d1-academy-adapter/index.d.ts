export interface NativePublishedCourseIdentity { id: string; slug: string }

export type MetadataStatus = 'mapped' | 'unmapped' | 'stale_mapping' |
  'restricted_metadata' | 'catalog_unavailable' | 'catalog_invalid' |
  'catalog_stale' | 'catalog_refresh_failed';

/** Informational only: never use these fields as a TNGo access decision. */
export interface OdooAcademyMetadata {
  source: 'odoo_native';
  companyId: 1;
  websiteId: 1;
  odooCourseId: number;
  title: string;
  courseType: 'training' | 'documentation';
  visibility: 'public';
  enrollmentPolicy: 'public' | 'invite';
  snapshotUpdatedAt: string;
}

export interface AcademyCourseEnvelope<Course> {
  /** Unmodified DTO returned by the native publication-gated reader. */
  course: Course;
  metadataStatus: MetadataStatus;
  odooMetadata: OdooAcademyMetadata | null;
}

export class AcademyAdapterError extends Error { readonly code: string; constructor(code: string) }

export interface AcademyAdapter<Course, Detail> {
  listPublishedCourses(input?: { channelSlug?: string }): Promise<AcademyCourseEnvelope<Course>[]>;
  getPublishedCourse(input: { value: string; lookup?: 'slug' | 'id' }): Promise<AcademyCourseEnvelope<Detail> | null>;
}

/** Server-side trusted dependencies. Never bind readers from request input. */
export function createAcademyAdapter<
  Course extends NativePublishedCourseIdentity,
  Detail extends NativePublishedCourseIdentity,
>(options: {
  nativeCourses: {
    listPublishedAcademyCourses(channelSlug?: string): Promise<Course[]>;
    getPublishedAcademyCourse(value: string, lookup?: 'slug' | 'id'): Promise<Detail | null>;
  };
  /** One atomic catalogue-service schemaVersion:1 state, or null when absent. */
  catalogStore?: { read(): Promise<unknown> };
  now?: () => number;
  /** Defaults to 24 hours; range 1 millisecond through 30 days. */
  maxSnapshotAgeMs?: number;
}): AcademyAdapter<Course, Detail>;
