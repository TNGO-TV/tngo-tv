import assert from 'node:assert/strict';
import test from 'node:test';
import {createAcademyAdapter} from '../lib/server/d1-academy-adapter/index.js';
test('D1 adapter preserves the publication-reader interface without reading Odoo enrichment',async()=>{
 let enrichment=0;const course={id:'course',slug:'course',title:'Course'};
 const adapter=createAcademyAdapter({nativeCourses:{listPublishedAcademyCourses:async slug=>slug==='absent'?[]:[course],getPublishedAcademyCourse:async value=>value==='absent'?null:course},catalogStore:{read:async()=>{enrichment++;throw Error('Odoo must not be called');}}});
 assert.deepEqual(await adapter.listPublishedCourses(),[{course,metadataStatus:'unmapped',odooMetadata:null}]);
 assert.equal((await adapter.getPublishedCourse({value:'course'})).course,course);
 assert.equal(await adapter.getPublishedCourse({value:'absent'}),null);
 assert.deepEqual(await adapter.listPublishedCourses({channelSlug:'absent'}),[]);
 assert.equal(enrichment,0);
 await assert.rejects(()=>adapter.getPublishedCourse({value:'course',lookup:'title'}));
});
