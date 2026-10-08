// Retained entry point: candidates now have Central-assigned numbers in drizzle/.
// Do not append historical evidence SQL after replaying the numbered migrations.
import { rehearseCombinedBetaMigrations } from './combined-beta-migrations.mjs';

console.log(JSON.stringify(await rehearseCombinedBetaMigrations(), null, 2));
