export function CoursePlanPreview({topics}:{title:string;topics:readonly string[]}){
 if(!topics.length)return null;
 return <section className="academyPlanTemplate"><div className="academyPlanTabs"><div role="tabpanel" id="course-plan-panel" tabIndex={0}><h2>Course Outline</h2>{topics.map((topic,i)=><p id={`topic-${i+1}`} key={topic}>{i+1}. {topic}</p>)}</div></div></section>;
}
