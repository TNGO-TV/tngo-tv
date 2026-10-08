import { digest, object } from './enquiry-snapshot.js';
import { validEntry, validEntryUpdate } from './journal.js';
import { fail } from './errors.js';

/** Injected private atomic storage; the filesystem adapter retains all OS checks. */
export async function journalTransaction(storage, operation) {
  return storage.transaction(async tx => {
    // Return service failures through the lower-level storage adapter unchanged.
    try {
      const state = await tx.read() ?? { schemaVersion: 1, entries: {} };
      if (!object(state) || ![1, 2].includes(state.schemaVersion) || !object(state.entries)
        || Object.keys(state).some(key => !['schemaVersion', 'entries'].includes(key))
        || Object.entries(state.entries).some(([key, entry]) => !digest(key) || !validEntry(entry))) fail('INVALID_STORED_STATE');
      return { value: await operation({
        read: async key => {
          if (!digest(key)) fail('INVALID_STORED_STATE');
          return structuredClone(state.entries[key] ?? null);
        },
        write: async (key, entry) => {
          if (!digest(key) || !validEntryUpdate(state.entries[key] ?? null, entry)) fail('INVALID_STORED_STATE');
          // Keep local state unchanged until the durable write resolves. An
          // uncertain write is re-read from storage by the next transaction.
          const next = { schemaVersion: entry.status === 'prepared' || entry.transitions ? 2 : state.schemaVersion,
            entries: { ...state.entries, [key]: structuredClone(entry) } };
          await tx.write(next);
          state.schemaVersion = next.schemaVersion;
          state.entries = next.entries;
        },
      }) };
    } catch (error) { return { error }; }
  });
}
