import OdooCourseStudio from './odoo-course-studio';
export default async function CourseStudioPage({searchParams}:{searchParams:Promise<{course?:string}>}) {
 const params=await searchParams;
 const initialCourseId=typeof params.course==='string'&&params.course.length<=100?params.course:'';
 return <OdooCourseStudio initialCourseId={initialCourseId}/>;
}
