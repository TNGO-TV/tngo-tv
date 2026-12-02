"use client";
import { useCallback, useEffect, useState } from "react";
import {
  readZinzanTab,
  sendZinzanLink,
  sendZinzanUnlink,
  zinzanTabOffered,
  type ZinzanTabState,
} from "./zinzan-link-client";

// State for the Studio's Zin.Zan tab. The shell (Studio thread) owns the tab and its panel. Approved
// frames: group A, /brand-studio Zin.Zan tab at 390 (485:10682), 1440 (485:10791) and 1920
// (485:10887), each with an empty panel, so nothing is drawn here. `offered` is false for a channel
// the server does not serve (not a founding brand while ZINZAN_OPEN_TO_ALL_CHANNELS is unset), so the
// shell can leave the tab out for it.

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
  return { state, offered: zinzanTabOffered(state), link, unlink };
}
