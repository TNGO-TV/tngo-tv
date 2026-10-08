import Link from "next/link";
import policies from "./policies.json";
export const metadata = { title: "Policies | TNGO TV" };
export default function LegalIndex() {
  return <><h1>TNGO policies</h1><ul>{policies.map((policy) => <li key={policy.key}><Link href={`/legal/${policy.key}`}>{policy.title}</Link></li>)}</ul></>;
}
