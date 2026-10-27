import assert from 'node:assert/strict';
/** Night-run allocations intentionally leave unused numbers between lanes. */
export function assertMigrationOrder(files) {
 assert.ok(files.length,'Migration list must not be empty');
 assert.deepEqual(files,[...files].sort(),'Migrations must apply in sorted order');
 const numbers=files.map(name=>{assert.match(name,/^\d{4}_.+\.sql$/);return Number(name.slice(0,4));});
 assert.equal(new Set(numbers).size,numbers.length,'Migration numbers must be unique');
 const legacy=numbers.filter(n=>n<100);
 assert.deepEqual(legacy,Array.from({length:(legacy.at(-1)??-1)+1},(_,i)=>i),'Legacy migration prefix must remain contiguous');
 for(const n of numbers.filter(n=>n>=100))assert.ok([[100,109],[110,119],[120,139],[140,149],[150,159]].some(([min,max])=>n>=min&&n<=max),`Unassigned night-run migration: ${n}`);
 return numbers;
}
