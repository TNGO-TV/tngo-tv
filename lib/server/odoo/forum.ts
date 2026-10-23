import { odooTestCopy } from "../odoo-test-copy";
import { authorizeOdooLesson } from "./lesson-tools";
import { AcademyLearnerInputError } from "../academy-learner";
import { stripHtml } from "./mappers";
const escape = (value: string) => value.replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character]!);
export async function lessonForum(courseId: string, lessonId: string, email: string, input?: { question?: unknown; timestampMs?: unknown }) {
  const { lesson } = await authorizeOdooLesson(courseId, lessonId, email);
  const installedModule = await odooTestCopy<Array<{ id: number }>>("ir.module.module", "search_read", { domain: [["name", "=", "website_slides_forum"], ["state", "=", "installed"]], fields: ["id"], limit: 1 });
  if (!installedModule.length) return { available: false, posts: [] };
  const channel = (await odooTestCopy<Array<{ forum_id: false | [number, string] }>>("slide.channel", "search_read", { domain: [["id", "=", Number(courseId.slice(5))]], fields: ["forum_id"], limit: 1 }))[0];
  if (!channel?.forum_id) return { available: false, posts: [] };
  if (input) {
    if (typeof input.question !== "string" || !input.question.trim() || input.question.length > 10000 || typeof input.timestampMs !== "number" || !Number.isSafeInteger(input.timestampMs) || input.timestampMs < 0 || input.timestampMs > 86400000) throw new AcademyLearnerInputError("ACADEMY_QUESTION_INVALID", "Invalid question.", 400);
    const time = Math.floor(input.timestampMs / 1000);
    await odooTestCopy("forum.post", "create", { vals_list: [{ forum_id: channel.forum_id[0], name: `${lesson.title} · ${Math.floor(time / 60)}:${String(time % 60).padStart(2, "0")}`.slice(0, 200), content: `<p>${escape(input.question.trim()).replaceAll("\n", "<br>")}</p>`, state: "pending" }] });
  }
  const posts = await odooTestCopy<Array<{ id: number; name: string; content: string }>>("forum.post", "search_read", { domain: [["forum_id", "=", channel.forum_id[0]], ["state", "=", "active"], ["active", "=", true]], fields: ["id", "name", "content"], order: "create_date desc", limit: 100 });
  return { available: true, submitted: Boolean(input), posts: posts.map((post) => ({ id: post.id, title: post.name, text: stripHtml(post.content) })) };
}
