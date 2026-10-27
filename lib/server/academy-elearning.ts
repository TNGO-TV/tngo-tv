import { getD1PublishedCourse,listD1PublishedCourses } from './academy-d1';
import type { PublicElearningRecord } from '../domain/academy-elearning-record';
export async function listPublishedElearningCourses():Promise<PublicElearningRecord[]> {
 return (await listD1PublishedCourses()).map(c=>({id:c.id,slug:c.slug,title:c.title,source:'tngo-d1'}));
}
export async function readPublishedElearningCourse(slug:string):Promise<PublicElearningRecord|null> {
 const c=await getD1PublishedCourse(slug);return c?{id:c.id,slug:c.slug,title:c.title,source:'tngo-d1'}:null;
}
