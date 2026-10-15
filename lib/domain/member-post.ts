/** A member post is short text, hashtags, and links. Pictures stay on the pages that already hold them. */

export const MEMBER_ACCOUNT = /^clerk:user_[A-Za-z0-9]{1,180}$/;
/** Private status class. It is not a photo post and it is not a login. */
export const STATUS_SUBTYPE = "IdnoPlugins\\Status\\Status";
export const MEMBER_POST_BODY_MAX = 500;

const HASHTAG = /(?:^|\s)#([A-Za-z0-9_]{1,40})(?=$|\s)/g;
const LINK = /https?:\/\/[^\s<>"']+/g;

export class MemberPostError extends Error {
  readonly code: string;
  readonly status: number;

  constructor(code: string, status: number) {
    super(code);
    this.name = "MemberPostError";
    this.code = code;
    this.status = status;
  }
}

export type ParsedMemberPost = {
  body: string;
  hashtags: string[];
  links: string[];
};

export function parseMemberPost(body: string): ParsedMemberPost {
  if (typeof body !== "string") throw new MemberPostError("POST_INVALID", 400);
  const text = body.trim();
  if (text.length < 1 || text.length > MEMBER_POST_BODY_MAX) throw new MemberPostError("POST_INVALID", 400);
  if (/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/.test(text)) throw new MemberPostError("POST_INVALID", 400);
  if (/data:image|<img|!\[[^\]]*]\(/i.test(text)) throw new MemberPostError("POST_INVALID", 400);

  const hashtags: string[] = [];
  const seenTags = new Set<string>();
  for (const match of text.matchAll(HASHTAG)) {
    const tag = match[1] ?? "";
    const key = tag.toLowerCase();
    if (seenTags.has(key)) continue;
    seenTags.add(key);
    hashtags.push(tag);
  }
  if (hashtags.length > 8) throw new MemberPostError("POST_INVALID", 400);

  const links: string[] = [];
  const seenLinks = new Set<string>();
  for (const match of text.matchAll(LINK)) {
    const raw = (match[0] ?? "").replace(/[),.;:!?]+$/g, "");
    let url: URL;
    try {
      url = new URL(raw);
    } catch {
      throw new MemberPostError("POST_INVALID", 400);
    }
    if (url.protocol !== "http:" && url.protocol !== "https:") throw new MemberPostError("POST_INVALID", 400);
    if (url.username || url.password) throw new MemberPostError("POST_INVALID", 400);
    if (url.href.length > 300) throw new MemberPostError("POST_INVALID", 400);
    if (seenLinks.has(url.href)) continue;
    seenLinks.add(url.href);
    links.push(url.href);
  }
  if (links.length > 5) throw new MemberPostError("POST_INVALID", 400);
  return { body: text, hashtags, links };
}
