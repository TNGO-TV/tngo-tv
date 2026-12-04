export type StudioTemplateAudience = "creator" | "brand" | "academy";
export type CreatorTemplateId = "creator-pitch" | "creator-series" | "creator-teaching";
export type BrandTemplateId = "brand-sponsorship" | "brand-campaign" | "brand-resource";
export type AcademyTemplateId = "academy-programme" | "academy-workshop" | "academy-resource";
export type StudioTemplateId = CreatorTemplateId | BrandTemplateId | AcademyTemplateId;
export type StudioTemplateTarget = "operations-brief" | "academy-course";
export type StudioTemplateErrorCode =
  "UNKNOWN_TEMPLATE" | "INVALID_TEMPLATE_FILTER" | "INVALID_DRAFT_FIELDS" | "INVALID_DRAFT_VALUE";

export interface CreatorTemplateValues {
  title: string;
  synopsis: string;
}
export interface BrandTemplateValues {
  title: string;
  description: string;
}
export interface AcademyTemplateValues {
  title: string;
  shortDescription: string;
  description: string;
  outcomes: string[];
  audience: string;
  prerequisites: string;
  essentials: string;
  recommendedTools: string;
}
export interface StudioTemplateSection {
  title: string;
  summary: string;
}
export interface StudioTemplateDescriptor {
  readonly id: StudioTemplateId;
  readonly label: string;
  readonly summary: string;
  readonly audience: StudioTemplateAudience;
  readonly target: StudioTemplateTarget;
}
interface DraftBase<TId, TAudience, TTarget, TValues> {
  schemaVersion: 1;
  templateId: TId;
  audience: TAudience;
  target: TTarget;
  defaultValues: TValues;
  guidancePrompt: string;
  fieldPrompts: { [K in keyof TValues]: string };
  /** Proposed empty modules, persisted only by a separately authorized save. */
  sections: StudioTemplateSection[];
}
export type CreatorTemplateDraft = DraftBase<
  CreatorTemplateId,
  "creator",
  "operations-brief",
  CreatorTemplateValues
>;
export type BrandTemplateDraft = DraftBase<
  BrandTemplateId,
  "brand",
  "operations-brief",
  BrandTemplateValues
>;
export type AcademyTemplateDraft = DraftBase<
  AcademyTemplateId,
  "academy",
  "academy-course",
  AcademyTemplateValues
>;
export type StudioTemplateDraft = CreatorTemplateDraft | BrandTemplateDraft | AcademyTemplateDraft;
export type DraftForId<T extends StudioTemplateId> = T extends CreatorTemplateId
  ? CreatorTemplateDraft
  : T extends BrandTemplateId
    ? BrandTemplateDraft
    : AcademyTemplateDraft;

export class StudioTemplateError extends Error {
  readonly code: StudioTemplateErrorCode;
  constructor(code: StudioTemplateErrorCode, message: string);
}
export function listStudioTemplates(filter?: {
  audience?: StudioTemplateAudience;
}): ReadonlyArray<StudioTemplateDescriptor>;
export function createStudioTemplateDraft<T extends StudioTemplateId>(id: T): DraftForId<T>;
export function createStudioTemplateDraft(id: string): StudioTemplateDraft;
/** Partial, editable copy only. Unknown fields throw; native routes still validate saves. */
export function validateStudioTemplateValues<T extends StudioTemplateId>(
  id: T,
  values: unknown,
): Partial<DraftForId<T>["defaultValues"]>;
export function validateStudioTemplateValues(
  id: string,
  values: unknown,
): Partial<CreatorTemplateValues | BrandTemplateValues | AcademyTemplateValues>;
export function fillEmptyStudioTemplateFields<T extends StudioTemplateId>(
  id: T,
  currentValues?: unknown,
): DraftForId<T>["defaultValues"];
export function fillEmptyStudioTemplateFields(
  id: string,
  currentValues?: unknown,
): CreatorTemplateValues | BrandTemplateValues | AcademyTemplateValues;
