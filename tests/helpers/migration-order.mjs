import assert from 'node:assert/strict';
/** Historical ordinals remain contiguous; night-run threads own separate numeric ranges. */
export function assertNightMigrationOrder(files){
 const numbers=files.map(name=>{assert.match(name,/^\d{4}_.+\.sql$/);return Number(name.slice(0,4));});
 assert.equal(new Set(numbers).size,numbers.length,'Migration numbers must not be duplicated');
 assert.deepEqual(numbers,[...numbers].sort((a,b)=>a-b),'Migrations must stay ordered');
 const historical=numbers.filter(number=>number<100);
 assert.deepEqual(historical,Array.from({length:historical.length},(_,index)=>index),'Historical migration chain must remain contiguous');
 for(const number of numbers.filter(number=>number>=100))assert.ok(number<=159,'Night-run migration is outside assigned ranges 0100–0159');
}
