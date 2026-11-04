import H5PEditor from '@lumieducation/h5p-server/build/src/H5PEditor';
import H5PConfig from '@lumieducation/h5p-server/build/src/implementation/H5PConfig';
import type { IKeyValueStorage, IUser } from '@lumieducation/h5p-server';
import { authorizeH5pDraft } from './academy-h5p-drafts';
import { inspectH5pSaveAttachments } from './academy-h5p-save-attachments';
import { H5pAtomicContentStorage } from './academy-h5p-atomic-storage';
import { H5pR2ContentStorage } from './academy-h5p-content-storage';
import { H5pR2TemporaryStorage } from './academy-h5p-temporary-storage';
import { H5pR2LibraryStorage, type H5pLibraryRelease } from './academy-h5p-library-storage';
import { h5pAuthoringPermissions } from './academy-h5p-permissions';
import type { AcademyStudioPrincipal } from './academy-studio';

/** No hub registration, statistics, downloadable packages or learner grading.
 * The installed-library catalog is derived by upstream from our pinned storage.
 * Never replace this empty (truthy) cache with undefined: upstream would fetch
 * and register with the public hub on its first catalog request.
 */
export function h5pOfflineCatalog(): IKeyValueStorage {
  return {
    async load(key: string) {
      if (key === 'contentTypeCache') return [];
      if (key === 'contentTypeCacheUpdate') return Date.now();
      if (/^contentHubMetadataUpdate(?:-[A-Za-z0-9-]{1,32})?$/.test(key)) return Date.now();
      if (/^contentHubMetadata(?:-[A-Za-z0-9-]{1,32})?$/.test(key)) return { disciplines: [], languages: [], levels: [], licenses: [] };
      return undefined;
    },
    async save() { throw new Error('H5P runtime catalog changes are disabled'); },
  };
}

/** Server-only capability. Release descriptors must be trusted deployment
 * source; this function is not an API accepting uploaded library manifests.
 * Every request must construct a fresh capability after D1 authorization.
 * No routes expose this until the complete asset release is validated.
 */
export async function createAcademyH5pEditor(bucket: R2Bucket, principal: AcademyStudioPrincipal,
  revisionId: string, release: H5pLibraryRelease, save?: { etag: string | null }) {
  const draft = await authorizeH5pDraft(principal, revisionId, release.id);
  const scope = { organizationId: draft.organization_id, courseId: draft.course_id,
    lessonId: draft.lesson_id, revisionId: draft.id, userId: principal.accountUserId, mainLibrary: draft.main_library };
  const libraryStorage = new H5pR2LibraryStorage(bucket, release);
  const main = (await libraryStorage.getInstalledLibraryNames(draft.main_library));
  if (main.length !== 1) throw new Error('A single pinned lesson library is required');
  for (const { metadata } of Object.values(release.libraries)) {
    if (metadata.coreApi && (metadata.coreApi.majorVersion > 1
      || (metadata.coreApi.majorVersion === 1 && metadata.coreApi.minorVersion > 27))) throw new Error('H5P library requires an unsupported core API');
  }
  const Config = (H5PConfig as unknown as { default?: typeof H5PConfig }).default ?? H5PConfig;
  const config = new Config(undefined, {
    baseUrl: `/api/academy-studio/h5p/${draft.id}`, contentHubEnabled: false,
    fetchingDisabled: 1, sendUsageStatistics: false, enableLrsContentTypes: false,
    setFinishedEnabled: false, contentUserStateSaveInterval: false,
    platformName: 'TNGO', platformVersion: '1', siteType: 'local',
  });
  const Editor = (H5PEditor as unknown as { default?: typeof H5PEditor }).default ?? H5PEditor;
  const contentStorage = save ? new H5pAtomicContentStorage(bucket, scope, save.etag) : new H5pR2ContentStorage(bucket, scope);
  const editor = new Editor(h5pOfflineCatalog(), config, libraryStorage,
    contentStorage, new H5pR2TemporaryStorage(bucket, scope, Date.now, Boolean(save)),
    undefined, undefined, { permissionSystem: h5pAuthoringPermissions(scope) });
  editor.setRenderer(model => {
    // Browser identity would enable generic H5P user-data requests (including
    // guided tours). Keep identity in the authorized server capability only;
    // native D1 owns learner progress and assessment.
    const { user: browserIdentity, ...integration } = model.integration;
    void browserIdentity;
    return { integration: { ...integration, hubIsEnabled: false }, scripts: model.scripts, styles: model.styles };
  });
  const user: IUser = { id: principal.accountUserId, email: '', name: '', type: 'local' };
  if (contentStorage instanceof H5pAtomicContentStorage) {
    const performSave = editor.saveOrUpdateContentReturnMetaData.bind(editor);
    editor.saveOrUpdateContentReturnMetaData = async (...args: Parameters<typeof performSave>) => {
      try {
        const verifyAttachments = await inspectH5pSaveAttachments(editor, scope.lessonId, args[1], args[4], draft.muxReady ? new Set([`https://tngo.tv/api/academy/h5p-video/${scope.lessonId}`]) : new Set());
        const result = await performSave(...args);
        await verifyAttachments();
        return result;
      } catch (error) { contentStorage.abort();throw error; }
    };
  }
  return { editor, user, lessonId: scope.lessonId, mainLibrary: main[0], manifestKey: contentStorage.prefix + 'manifest.json',
    commit: contentStorage instanceof H5pAtomicContentStorage ? async () => {
      await authorizeH5pDraft(principal, revisionId, release.id);
      return contentStorage.commit();
    } : undefined };
}
