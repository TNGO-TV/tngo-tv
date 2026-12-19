import { getAccess } from "../../../lib/server/access";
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
  const landingMember = path.length === 0 && (await getAccess()).level !== "visitor";
  return (
    <PublicSocialProvider data={await publicSocialData()}>
      <SocialApp path={path} landingMember={landingMember} />
    </PublicSocialProvider>
  );
}
