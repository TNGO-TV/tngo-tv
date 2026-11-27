import { env } from "cloudflare:workers";
import {
  requireSameOrigin,
  actorEmail,
  actorUserId,
} from "../../../../lib/server/request";
import {
  newsroomRole,
  studioArticle,
  studioArticles,
  saveStudioDraft,
  transitionArticle,
  NewsInputError,
} from "../../../../lib/server/newsroom";
import {
  prepareNewsPhoto,
  storeBodyPhoto,
  type NewsPhotoEnv,
} from "../../../../lib/server/news-photo";
import {
  HERO_RULES,
  originalPhotoProblem,
  readImageInfo,
} from "../../../../lib/domain/news-image";
import { SLUG_PATTERN } from "../../../../lib/domain/news";

export const dynamic = "force-dynamic";
const json = (value: unknown, status = 200) =>
  Response.json(value, {
    status,
    headers: { "cache-control": "private, no-store" },
  });
export async function GET(request: Request) {
  if (!(await newsroomRole(actorEmail(request), actorUserId(request))))
    return json({ message: "Studio access required." }, 403);
  const slug = new URL(request.url).searchParams.get("slug");
  if (!slug) return json(await studioArticles());
  const article = await studioArticle(slug);
  return article
    ? json(article)
    : json({ message: "Article unavailable." }, 404);
}
export async function POST(request: Request) {
  const denied = requireSameOrigin(request);
  if (denied) return denied;
  const role = await newsroomRole(actorEmail(request), actorUserId(request));
  if (!role) return json({ message: "Studio access required." }, 403);
  try {
    if (request.headers.get("content-type")?.startsWith("application/json")) {
      const { slug, version, action, schedule } = (await request.json()) as {
        slug: string;
        version: number;
        action: string;
        schedule?: string;
      };
      return json(
        await transitionArticle(slug, version, action, role, schedule),
      );
    }
    if (
      Number(request.headers.get("content-length")) >
      2 * HERO_RULES.maxBytes + 2 * 1024 * 1024
    )
      return json({ message: "The upload is too large." }, 413);
    const form = await request.formData();
    const input = JSON.parse(String(form.get("article"))) as Record<
      string,
      unknown
    >;
    const slug = input.slug;
    if (
      typeof slug !== "string" ||
      !SLUG_PATTERN.test(slug) ||
      slug.length > 100
    )
      throw new NewsInputError("Enter a valid slug.");
    if (!Array.isArray(input.body) || input.body.length > 300)
      throw new NewsInputError("Use up to 300 body blocks.");
    for (const [index, block] of input.body.entries()) {
      const file = form.get("bodyPhoto-" + index);
      if (!(file instanceof File) || !file.size) continue;
      if (
        block?.type !== "image" ||
        file.size > HERO_RULES.maxBytes ||
        !readImageInfo(
          new Uint8Array(await file.slice(0, 1024 * 1024).arrayBuffer()),
        )
      )
        throw new NewsInputError(
          "Use a JPG, PNG or WebP body image under 25 MB.",
        );
      block.src = await storeBodyPhoto(
        env as unknown as NewsPhotoEnv,
        slug,
        file,
      );
    }
    const file = form.get("photo");
    let photo;
    if (file instanceof File && file.size) {
      if (file.size > HERO_RULES.maxBytes)
        throw new NewsInputError("The photo must be under 25 MB.");
      const bytes = new Uint8Array(await file.arrayBuffer());
      const problem = originalPhotoProblem(readImageInfo(bytes), bytes.length);
      if (problem) throw new NewsInputError(problem);
      photo = await prepareNewsPhoto(
        env as unknown as NewsPhotoEnv,
        slug,
        bytes,
        Number(form.get("focalY") ?? 0.5),
      );
    }
    return json(await saveStudioDraft(input, photo));
  } catch (error) {
    if (error instanceof NewsInputError)
      return json({ message: error.message }, error.status);
    if (error instanceof SyntaxError || error instanceof TypeError)
      return json({ message: "The article form could not be read." }, 400);
    throw error;
  }
}
