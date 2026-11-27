import { notFound } from "next/navigation";
import { requireCustomerUser } from "../../../customer-auth";
import NewsLayout from "../../../news/layout";
import {
  newsroomOwner,
  newsroomRole,
  studioArticle,
  studioArticles,
} from "../../../../lib/server/newsroom";
import { ArticleFrame } from "../../../news/article-frame";
import { NewsDesk } from "./news-desk";

export const dynamic = "force-dynamic";
export default async function NewsroomPage({
  searchParams,
}: {
  searchParams: Promise<{ preview?: string }>;
}) {
  const user = await requireCustomerUser("/studio/news");
  const role = await newsroomRole(user.email, user.accountUserId);
  if (!role) notFound();
  const { preview } = await searchParams;
  if (preview) {
    const article = await studioArticle(preview);
    if (!article) notFound();
    return (
      <NewsLayout>
        <ArticleFrame article={article} preview />
      </NewsLayout>
    );
  }
  return (
    <NewsDesk
      initial={await studioArticles()}
      role={role}
      owner={await newsroomOwner(user.email, user.accountUserId)}
      accountId={user.accountUserId}
    />
  );
}
