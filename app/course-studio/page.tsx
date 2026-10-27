import CourseWorkspace from './course-workspace';
export default async function CourseStudioPage({searchParams}:{searchParams:Promise<{course?:string}>}) {
 const params=await searchParams;
 // Only stable course IDs are accepted; anything else opens the studio without a selection.
 const initialCourseId=typeof params.course==='string'&&params.course.length<=200&&/^[A-Za-z0-9][A-Za-z0-9_.:-]*$/.test(params.course)?params.course:'';
 return <CourseWorkspace initialCourseId={initialCourseId}/>;
}
