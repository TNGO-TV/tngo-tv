import { briefCopy } from "../../../../lib/server/brief-copy";
import { liveShoppingFilms } from "../../../../lib/server/live-shopping";
import { showProgramme } from "../../../../lib/server/live-shows";
import { showReply } from "../../../../lib/server/live-shows-http";

export const dynamic = "force-dynamic";

/** The channel for the site and the app: the show on air, the films, the schedule, past shows. */
export async function GET(request: Request) {
  return showReply(request, "live-shopping.channel", () =>
    briefCopy(request, 15, async () => {
      const [programme, films] = await Promise.all([showProgramme(), liveShoppingFilms()]);
      return { ...programme, films };
    }),
  );
}
