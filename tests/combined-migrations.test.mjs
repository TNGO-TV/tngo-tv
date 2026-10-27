import test from 'node:test';
import { rehearseCombinedInvitationMigrations } from '../scripts/acceptance/combined-migrations.mjs';

test('combined migrations preserve populated baseline data and exact artwork publication', async () => {
  // The shared rehearsal asserts schema parity, every preexisting row, real
  // publication readers, immutable history, revocation and foreign-key integrity.
  await rehearseCombinedInvitationMigrations();
});
