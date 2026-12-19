import { publicSocialData } from "../public-social-data";
import { SocialApp } from "../social-app";
import { PublicSocialProvider } from "../social-public";
export const metadata = { title: "Social · TNGO", robots: { index: false, follow: false } };
export default async function SocialPage({
  params,
}: {
  params: Promise<{
    path?: string[];
  }>;
}) {
  const { path = [] } = await params;
  return (
    <PublicSocialProvider data={await publicSocialData()}>
      <SocialApp path={path} />
    </PublicSocialProvider>
  );
}
