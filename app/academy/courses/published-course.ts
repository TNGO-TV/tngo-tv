import { cache } from "react";
import { getPublishedAcademyCourse as fetchPublishedCourse } from "../../../lib/server/academy-source";

// Share the publication lookup between metadata, course pages and upcoming-course routes.
export const getPublishedAcademyCourse = cache(fetchPublishedCourse);
