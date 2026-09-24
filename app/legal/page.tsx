import Link from "next/link";
import policies from "./policies.json";
export const metadata = { title: "Policies | TNGo" };
export default function LegalIndex() {
  return <><h1>TNGo policies</h1><ul>{policies.map((policy) => <li key={policy.key}><Link href={`/legal/${policy.key}`}>{policy.title}</Link></li>)}</ul></>;
}
