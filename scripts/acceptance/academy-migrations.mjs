// Retained entry point: candidates now have Central-assigned numbers in drizzle/.
// Do not append historical evidence SQL after replaying the numbered migrations.
import { rehearseCombinedInvitationMigrations } from './combined-migrations.mjs';

console.log(JSON.stringify(await rehearseCombinedInvitationMigrations(), null, 2));
