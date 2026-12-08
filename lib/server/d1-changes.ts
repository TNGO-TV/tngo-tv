// Cloudflare D1's meta.changes counts every row a statement wrote, including rows
// written by triggers (watch_revision_*, audit and counter triggers) and by
// foreign-key actions. A one-row UPDATE on a table with an AFTER trigger reports 2.
// Never compare meta.changes to an exact number: use these helpers instead.
// (SQL's changes() inside a statement still counts only the direct rows.)

type WriteResult = { meta?: { changes?: number | null } | null } | null | undefined;

function reported(result: WriteResult): number {
  return Number(result?.meta?.changes ?? 0);
}

/** The statement wrote its target row(s): at least one change was reported. */
export function wroteRow(result: WriteResult): boolean {
  return reported(result) >= 1;
}

/**
 * The statement wrote at least `count` rows. Trigger writes can only add to the
 * count, so this is the strongest check D1's meta.changes supports.
 */
export function wroteRows(result: WriteResult, count: number): boolean {
  return reported(result) >= count;
}
