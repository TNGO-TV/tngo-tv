import { getD1 } from "../../db";
import {
  visibleHomeMedia,
  type HomeMediaRecord,
} from "../domain/home-editorial";
export async function publishedHomeMedia(): Promise<HomeMediaRecord[]> {
  const result = await getD1()
    .prepare(
      "SELECT slot,mux_playback_id AS muxPlaybackId,image,width,height,title,alt,href,published FROM home_media WHERE published=1",
    )
    .all<HomeMediaRecord>();
  return visibleHomeMedia(result.results ?? []);
}
