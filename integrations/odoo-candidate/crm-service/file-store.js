import path from 'node:path';
import { userInfo } from 'node:os';
import { createFileStore } from '../catalog-service/file-store.js';
import { CrmExportError, fail } from './errors.js';
import { journalTransaction } from './journal-store.js';

/** Linux only. Reuses private atomic/fsync storage in a separate CRM directory. */
export function createCrmFileStore(directory) {
  return Object.freeze({
    async withLock(operation) {
      if (process.platform !== 'linux') fail('LINUX_REQUIRED');
      let result;
      try {
        const storage = createFileStore(directory ?? path.join(userInfo().homedir, '.tngo-odoo', 'crm'));
        result = await journalTransaction(storage, operation);
      } catch (error) { fail(['LINUX_REQUIRED', 'UNSAFE_STORAGE', 'WRITER_BUSY'].includes(error.code) ? error.code : 'STORE_FAILED'); }
      if (Object.hasOwn(result, 'error')) {
        if (result.error instanceof CrmExportError) throw result.error;
        fail(['LINUX_REQUIRED', 'UNSAFE_STORAGE', 'WRITER_BUSY'].includes(result.error?.code) ? result.error.code : 'STORE_FAILED');
      }
      return result.value;
    },
  });
}
