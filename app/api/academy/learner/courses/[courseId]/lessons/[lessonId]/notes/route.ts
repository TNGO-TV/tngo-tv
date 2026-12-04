import {
  d1LessonRoute,
  type LessonRouteContext,
} from "../../../../../../../../../lib/server/academy-d1-routes";
export const GET = (r: Request, c: LessonRouteContext) => d1LessonRoute(r, c, "notes");
export const PUT = GET;
export const POST = GET;
