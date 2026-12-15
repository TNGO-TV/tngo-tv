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
import { StudioNavigation } from "../../../studio/studio-navigation";

export const dynamic = "force-dynamic";
export default async function NewsroomPage({
  searchParams,
}: {
  searchParams: Promise<{ preview?: string; draft?: string }>;
}) {
  const user = await requireCustomerUser("/studio/news");
  const role = await newsroomRole(user.email, user.accountUserId);
  if (!role) notFound();
  const { preview, draft } = await searchParams;
  const initialDraft = draft ? await studioArticle(draft) : null;
  if (
    draft &&
    (!initialDraft || initialDraft.source !== "studio" || initialDraft.state !== "Draft")
  )
    notFound();
  if (preview) {
    const article = await studioArticle(preview);
    if (!article) notFound();
    return (
      <NewsLayout>
        <ArticleFrame article={article} preview />
      </NewsLayout>
    );
  }
  const owner = await newsroomOwner(user.email, user.accountUserId);
  const desk = (
    <NewsDesk
      initial={await studioArticles()}
      role={role}
      owner={owner}
      accountId={user.accountUserId}
      initialDraft={initialDraft}
    />
  );
  // Owners reach the desk from the Studio sidebar, so they keep it here.
  // Newsroom editors who are not owners see the desk on its own.
  if (!owner) return desk;
  return (
    <div className="operationsStudio">
      <StudioNavigation />
      <div className="operationsStudioContent">{desk}</div>
    </div>
  );
}
