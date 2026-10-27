import { getD1PublishedCourse, rawLessons, academyFailure } from './academy-d1';
import { requireAcademyLearner } from './academy-learner';
export async function authorizeD1Preview(request:Request,courseId:string,lessonId:string) {
 const course=await getD1PublishedCourse(courseId,'id');
 const lesson=course?.modules.flatMap(m=>m.lessons).find(l=>l.id===lessonId&&l.previewAvailable);
 if(!course||!lesson)return academyFailure();
 if(lesson.requiresSignIn&&!lesson.isIntro){const auth=await requireAcademyLearner(request);if(auth.response)return {response:auth.response};}
 const raw=(await rawLessons(courseId)).find(l=>l.id===lessonId);if(!raw)return academyFailure();
 return {course,lesson,raw,response:null};
}
