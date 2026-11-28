import {
  ContentPermission,
  TemporaryFilePermission,
} from "@lumieducation/h5p-server/build/src/types";
import type { IPermissionSystem } from "@lumieducation/h5p-server";
import type { H5pEditingScope } from "./academy-h5p-content-storage";

/** Use only after authorizeH5pDraft. Never use the upstream permissive default.
 * Library installation is a separate release concern; grading stays in TNGO D1.
 */
export function h5pAuthoringPermissions(scope: H5pEditingScope): IPermissionSystem {
  return {
    async checkForContent(user, permission, contentId) {
      if (user?.id !== scope.userId) return false;
      if (contentId === undefined)
        return permission === ContentPermission.Create || permission === ContentPermission.List;
      return (
        contentId === scope.lessonId &&
        [
          ContentPermission.Create,
          ContentPermission.Delete,
          ContentPermission.Edit,
          ContentPermission.List,
          ContentPermission.View,
        ].includes(permission)
      );
    },
    async checkForTemporaryFile(user, permission) {
      return (
        user?.id === scope.userId &&
        [
          TemporaryFilePermission.Create,
          TemporaryFilePermission.Delete,
          TemporaryFilePermission.List,
          TemporaryFilePermission.View,
        ].includes(permission)
      );
    },
    async checkForGeneralAction() {
      return false;
    },
    async checkForUserData() {
      return false;
    },
  };
}
