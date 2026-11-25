import phone from "./frames/phone.json";
import desktop from "./frames/desktop.json";
import tv from "./frames/tv.json";

/** The approved homepage frames, for the server to send the visitor's one with the page. */
export const homepageFrames = { phone, desktop, tv } as const;
