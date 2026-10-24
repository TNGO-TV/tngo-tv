import type { Metadata } from "next";
import { WatchShell } from "../watch-shell";
import { AgeGateBoundary } from "../../age-gate";
import { ShortFormDiscovery } from "./discovery";
import "../watch.css";

export const metadata: Metadata = { title: "Stories | TNGO TV", alternates: { canonical: "/watch/short-form" } };
export default async function ShortFormPage({ searchParams }: { searchParams: Promise<{ channel?: string | string[] }> }) {
  const params = await searchParams;
  const channel = typeof params.channel === "string" && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(params.channel) && params.channel.length <= 100 ? params.channel : undefined;
  return <WatchShell><AgeGateBoundary /><main className="wxMain"><h1>Stories</h1><ShortFormDiscovery key={channel || "all"} channel={channel} /></main></WatchShell>;
}
