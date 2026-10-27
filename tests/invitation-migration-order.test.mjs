import test from 'node:test';
import assert from 'node:assert/strict';
import {assertNightMigrationOrder} from './helpers/migration-order.mjs';
test('assigned night-run ranges can contain gaps without weakening historical order or collision checks',()=>{
 assertNightMigrationOrder(['0000_base.sql','0001_base.sql','0100_access.sql','0110_studio.sql','0120_academy.sql','0140_social.sql','0150_content.sql']);
 assert.throws(()=>assertNightMigrationOrder(['0000_base.sql','0002_gap.sql']),/contiguous/);
 assert.throws(()=>assertNightMigrationOrder(['0000_base.sql','0100_one.sql','0100_two.sql']),/duplicated/);
 assert.throws(()=>assertNightMigrationOrder(['0000_base.sql','0160_unassigned.sql']),/outside/);
 assert.throws(()=>assertNightMigrationOrder(['0100_access.sql','0000_base.sql']),/ordered/);
});
