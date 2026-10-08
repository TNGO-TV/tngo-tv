import test from 'node:test';
import { rehearseCombinedBetaMigrations } from '../scripts/acceptance/combined-beta-migrations.mjs';

test('combined Beta migrations preserve populated baseline data and exact artwork publication', async () => {
  // The shared rehearsal asserts schema parity, every preexisting row, real
  // publication readers, immutable history, revocation and foreign-key integrity.
  await rehearseCombinedBetaMigrations();
});
