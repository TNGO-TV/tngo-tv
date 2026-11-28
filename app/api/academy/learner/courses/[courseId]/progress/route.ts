import { d1ProgressRoute } from "../../../../../../../lib/server/academy-d1-routes";
export async function POST(r: Request, c: { params: Promise<{ courseId: string }> }) {
  return d1ProgressRoute(r, (await c.params).courseId);
}
