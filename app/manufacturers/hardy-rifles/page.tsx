import OfficialBrandChannelPage, { generateMetadata as brandMetadata } from "../[slug]/page";

// URL compatibility only: every brand uses the same verified-data template.
export const dynamic = "force-dynamic";
const params = () => Promise.resolve({ slug: "hardy-rifles" });
export const generateMetadata = () => brandMetadata({ params: params() });
export default function HardyChannel() {
  return OfficialBrandChannelPage({ params: params() });
}
