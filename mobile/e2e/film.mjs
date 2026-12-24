// One film and the Home trailer for the journeys. The film comes from "stream.mux.com", which the
// phone's DNS points at this machine, so the app plays a real signed address without the internet.
import { readFile } from "node:fs/promises";
import http from "node:http";

export const FILM_ID = "zinzan-isolated-fixture";
const TRAILER = "broadcast-media/tngo-prs-teaser-berger-v5-16x9-1080p.mp4";
const folder = new URL("./fixtures/film/", import.meta.url);
const types = {
  m3u8: "application/vnd.apple.mpegurl",
  mpegts: "video/mp2t",
  vtt: "text/vtt",
};
let playing = true;
<<<<<<< HEAD
let online = true;
/** False while a journey has the whole service switched off, as if the phone lost its connection. */
export const connected = () => online;
=======
>>>>>>> origin/main

export const filmPage = {
  route: "/watch",
  signedOut: true,
  fixture: "tests/fixtures/pages/zinzan-film.sql",
};

/** Puts the checked-in film on a channel the app lists, and the trailer on Home. */
export function seedFilm(db) {
  const channel = "(SELECT id FROM channels WHERE slug='berger-bullets')";
  db.exec(`
    UPDATE official_channel_media SET channel_id=${channel}, orientation='landscape' WHERE id='${FILM_ID}';
    UPDATE media_uploads SET channel_id=${channel} WHERE id='checker-upload';
    UPDATE studio_media_captions SET channel_id=${channel} WHERE media_id='${FILM_ID}';
    INSERT OR REPLACE INTO home_media(slot,image,width,height,title,alt,href,published)
    VALUES('live-broadcast-trailer','/${TRAILER}',1920,1080,'Journey trailer','','',1);`);
}

export async function storeTrailer(worker) {
  const file = await readFile(
    new URL("../../tests/fixtures/media/film-1920x1080.mp4", import.meta.url),
  );
  await worker.localMedia.put(TRAILER, file, { httpMetadata: { contentType: "video/mp4" } });
}

/** Answers for the video host. Returns false for a request to the website. */
export async function stream(request, response) {
  if (request.headers.host?.split(":")[0] !== "stream.mux.com") return false;
  const url = new URL(request.url, "https://stream.mux.com");
  const signed = url.pathname === "/CheckerFilm01.m3u8" && url.searchParams.has("token");
  const name = signed ? "film.m3u8" : url.pathname.slice(1);
  const known = /^[a-z]+(?:-\d+)?\.(m3u8|mpegts|vtt)$/.exec(name);
  const status = !playing ? 503 : known && (signed || name !== "film.m3u8") ? 200 : 404;
  console.log(status, "video", url.pathname);
  if (status !== 200) {
    response.writeHead(status).end();
    return true;
  }
  const body = await readFile(new URL(name, folder));
  response.writeHead(200, { "content-type": types[known[1]], "content-length": body.length });
  response.end(body);
  return true;
}

<<<<<<< HEAD
/** Lets a journey switch the video host, or everything, off and on from the machine it runs on. */
=======
/** Lets a journey switch the video host off and on from the machine it runs on. */
>>>>>>> origin/main
export function controls(port = 8099) {
  http
    .createServer((request, response) => {
      if (request.url === "/video/off") playing = false;
      if (request.url === "/video/on") playing = true;
<<<<<<< HEAD
      if (request.url === "/site/off") online = false;
      if (request.url === "/site/on") online = true;
      response.end(JSON.stringify({ playing, online }));
=======
      response.end(String(playing));
>>>>>>> origin/main
    })
    .listen(port, "127.0.0.1");
}
