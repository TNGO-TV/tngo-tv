import { getD1 } from '../../db';
import type { PublishedAcademyCourse, PublishedAcademyCourseDetail, LearnerAcademyCourse } from './academy-public';
import { AcademyLearnerInputError } from './academy-learner';

export const academyFailure = (message = 'Course access required.', status = 404): never => { throw new AcademyLearnerInputError('ACADEMY_UNAVAILABLE', message, status); };
export type D1Lesson = { id: string; course_id: string; section_id: string | null; title: string; description: string; kind: string; is_free: number; is_intro: number; sequence: number; duration_seconds: number; mux_playback_id: string | null; mux_asset_id: string | null; file_key: string | null; body: string; status: string; h5p_enabled?: number; h5p_publication_id?: string | null };
export type D1Course = { id: string; organization_id: string; channel_id: string; instructor_user_id: string; instructor_name: string; slug: string; title: string; summary: string; description: string; level: string; price_minor: number; currency: string; status: string; first_lesson_free: number; free_requires_signin: number; cover_key: string | null; version: number };
export type D1Enrolment = { id: string; course_id: string; account_user_id: string; status: 'active'|'completed'|'revoked'; enrolled_at: string; completed_at: string|null };
const realTitle = (title: string) => Boolean(title.trim()) && !/\b(test|demo|example|sample|fixture|lorem|dummy|fake)\b/i.test(title);
export async function rawCourse(id: string) {
 return getD1().prepare("SELECT * FROM courses WHERE id=? AND organization_id='org_tngo' AND status='published'").bind(id).first<D1Course>();
}
export async function rawLessons(courseId: string) {
 return (await getD1().prepare("SELECT * FROM lessons WHERE course_id=? AND status='published' ORDER BY sequence,id").bind(courseId).all<D1Lesson>()).results;
}
async function card(row: D1Course): Promise<PublishedAcademyCourse> {
 const counts = await getD1().prepare("SELECT COUNT(*) n,COALESCE(SUM(duration_seconds),0) duration FROM lessons WHERE course_id=? AND status='published'").bind(row.id).first<{n:number;duration:number}>();
 const channel = await getD1().prepare('SELECT name FROM course_channels WHERE id=?').bind(row.channel_id).first<{name:string}>();
 return { id:row.id,slug:row.slug,title:row.title,shortDescription:row.summary,description:row.description,level:row.level,
 accessModel:row.price_minor>0?'paid':'free',priceMinor:row.price_minor,currency:'USD',estimatedDurationMinutes:counts?.duration?Math.ceil(counts.duration/60):null,
 lessonCount:counts?.n??0,instructorName:row.instructor_name||null,academyChannelName:channel?.name??'',academyChannelSlug:row.channel_id,
 coverUrl:row.cover_key?`/api/academy/covers/${encodeURIComponent(row.slug)}`:null,testCheckoutAvailable:row.price_minor>0 };
}
export async function listD1PublishedCourses(channelSlug?: string): Promise<PublishedAcademyCourse[]> {
 const rows=(await getD1().prepare("SELECT * FROM courses WHERE organization_id='org_tngo' AND status='published' AND (? IS NULL OR channel_id=?) ORDER BY title,id").bind(channelSlug??null,channelSlug??null).all<D1Course>()).results;
 return Promise.all(rows.filter(row=>realTitle(row.title)).map(card));
}
export async function getD1PublishedCourse(value: string, lookup: 'slug'|'id'='slug'): Promise<PublishedAcademyCourseDetail|null> {
 const row=await getD1().prepare(`SELECT * FROM courses WHERE ${lookup==='id'?'id':'slug'}=? AND organization_id='org_tngo' AND status='published'`).bind(value).first<D1Course>();
 if(!row||!realTitle(row.title)) return null;
 const [lessons,sections,reviews]=await Promise.all([rawLessons(row.id),getD1().prepare('SELECT * FROM course_sections WHERE course_id=? ORDER BY sequence,id').bind(row.id).all<{id:string;title:string;sequence:number}>(),
 getD1().prepare("SELECT r.id,r.rating,r.body AS feedback,'' AS author FROM course_reviews r JOIN enrolments e ON e.id=r.enrolment_id WHERE e.course_id=? AND e.status='completed' ORDER BY r.created_at DESC LIMIT 30").bind(row.id).all<{id:string;rating:number;feedback:string;author:string}>()]);
 const first=lessons.find(l=>!l.is_intro);
 const groups=[{id:'',title:'Course content',sequence:-1},...sections.results];
 return {...await card(row),outcomes:[],audience:'',prerequisites:'',essentials:'',recommendedTools:'',hasTrailer:lessons.some(l=>Boolean(l.is_intro)),reviews:reviews.results,faq:[],modules:groups.map(section=>({
 id:section.id||`outline_${row.id}`,title:section.title,summary:'',position:section.sequence,
 lessons:lessons.filter(l=>(l.section_id??'')===section.id).map(l=>({id:l.id,slug:l.id,title:l.title,description:l.description,lessonType:l.kind,h5p:Boolean(l.h5p_enabled),durationMs:l.duration_seconds*1000,
 previewAvailable:Boolean(l.is_free||l.is_intro||(row.first_lesson_free&&first?.id===l.id)),isIntro:Boolean(l.is_intro),requiresSignIn:!l.is_intro&&Boolean(row.free_requires_signin),position:l.sequence}))
 })).filter(g=>g.lessons.length)};
}
export async function d1CourseAccess(courseId:string,userId:string) {
 if(!userId) return null;
 return getD1().prepare("SELECT e.id AS enrollmentId,e.status FROM enrolments e JOIN courses c ON c.id=e.course_id WHERE c.organization_id='org_tngo' AND c.status='published' AND c.id=? AND e.account_user_id=? AND e.status IN ('active','completed')").bind(courseId,userId).first<{enrollmentId:string;status:'active'|'completed'}>();
}
export async function d1LearnerLibrary(userId:string):Promise<LearnerAcademyCourse[]> {
 const rows=(await getD1().prepare("SELECT e.* FROM enrolments e JOIN courses c ON c.id=e.course_id WHERE e.account_user_id=? AND e.status IN ('active','completed') AND c.organization_id='org_tngo' AND c.status='published' ORDER BY e.enrolled_at DESC").bind(userId).all<D1Enrolment>()).results;
 const courses=await Promise.all(rows.map(async e=>{const c=await getD1PublishedCourse(e.course_id,'id');if(!c)return null;const progress=await courseProgress(e.id,e.course_id);return {...c,enrollmentId:e.id,enrollmentStatus:e.status,progressPercent:progress,enrolledAt:e.enrolled_at};}));
 return courses.filter((c):c is NonNullable<typeof c>=>c!==null);
}
export async function courseProgress(enrolmentId:string,courseId:string) {
 const row=await getD1().prepare("SELECT COALESCE(AVG(COALESCE(p.percent,0)),0) percent FROM lessons l LEFT JOIN lesson_progress p ON p.lesson_id=l.id AND p.enrolment_id=? WHERE l.course_id=? AND l.status='published'").bind(enrolmentId,courseId).first<{percent:number}>();return Math.floor(row?.percent??0);
}
export async function d1LearnerCourse(courseId:string,userId:string) {
 const access=await d1CourseAccess(courseId,userId);if(!access)return null;
 const course=await getD1PublishedCourse(courseId,'id');if(!course)return null;
 const enrol=await getD1().prepare('SELECT * FROM enrolments WHERE id=?').bind(access.enrollmentId).first<D1Enrolment>();if(!enrol)return null;
 const progress=(await getD1().prepare('SELECT lesson_id,percent,version,completed_at FROM lesson_progress WHERE enrolment_id=?').bind(enrol.id).all<{lesson_id:string;percent:number;version:number;completed_at:string|null}>()).results;
 return {course:{...course,modules:course.modules.map(m=>({...m,lessons:m.lessons.map(l=>{const p=progress.find(p=>p.lesson_id===l.id);return {...l,articleBody:null,playback:l.lessonType==='video'?{status:'request_required' as const}:null,progress:{status:p?.percent===100?'completed' as const:p?'in_progress' as const:'not_started' as const,percent:p?.percent??0,version:p?.version??0,startedAt:null,completedAt:p?.completed_at??null}};})}))},
 enrollment:{id:enrol.id,status:access.status,progressPercent:await courseProgress(enrol.id,courseId),enrolledAt:enrol.enrolled_at,completedAt:enrol.completed_at,version:1},commerce:{configured:true,mode:'test',paidAccessAvailable:true}};
}
export async function authorizeD1Lesson(courseId:string,lessonId:string,userId:string) {
 const access=await d1CourseAccess(courseId,userId);if(!access)academyFailure();
 const lesson=await getD1().prepare("SELECT * FROM lessons WHERE id=? AND course_id=? AND status='published'").bind(lessonId,courseId).first<D1Lesson>();
 if(!lesson)academyFailure();return {lesson:lesson!,enrollmentId:access!.enrollmentId};
}
export async function d1Certificates(userId:string) {
 return (await getD1().prepare("SELECT cert.id,c.title,cert.issued_at AS issuedAt FROM certificates cert JOIN enrolments e ON e.id=cert.enrolment_id JOIN courses c ON c.id=e.course_id WHERE e.account_user_id=? AND e.status='completed' AND c.organization_id='org_tngo' ORDER BY cert.issued_at DESC").bind(userId).all<{id:string;title:string;issuedAt:string}>()).results;
}
