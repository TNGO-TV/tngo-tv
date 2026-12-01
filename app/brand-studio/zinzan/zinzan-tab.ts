"use client";
import { useCallback, useEffect, useState } from "react";
import {
  readZinzanTab,
  sendZinzanLink,
  sendZinzanUnlink,
  type ZinzanTabState,
} from "./zinzan-link-client";

// The link state inside the Studio's Zin.Zan panel. The shell (Studio thread) owns the tab and its
// panel, and decides on the server whether to draw the tab at all from the brand's flag
// (channels.zinzan_enabled, switched by TNGO's owner in the Team tab). Approved frames: group A, /brand-studio Zin.Zan tab at 390
// (485:10682), 1440 (485:10791) and 1920 (485:10887), each with an empty panel, so nothing is drawn.

export function useZinzanTab(slug: string) {
  // The answer is kept with the slug it belongs to, so a channel change reads as "not known yet".
  const [answer, setAnswer] = useState<{ slug: string; state: ZinzanTabState } | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    void readZinzanTab(slug, fetch, controller.signal).then((state) => {
      if (!controller.signal.aborted) setAnswer({ slug, state });
    });
    return () => controller.abort();
  }, [slug]);
  const state = answer?.slug === slug ? answer.state : null;
  const link = useCallback(
    async (code: string) => setAnswer({ slug, state: await sendZinzanLink(slug, code) }),
    [slug],
  );
  const unlink = useCallback(
    async () => setAnswer({ slug, state: await sendZinzanUnlink(slug) }),
    [slug],
  );
  return { state, link, unlink };
}
