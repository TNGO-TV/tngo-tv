// Exercise a fresh signed-out context and an independent Channel Studio owner context.
import { expect } from "playwright/test";

export async function playSignedOutFilm(page, filmUrl, { confirmAge }) {
  await page.bringToFront();
  await page.goto(filmUrl, { waitUntil: "networkidle" });
  const ageGate = page.getByRole("button", { name: /I am 18 or older/ });
  if (confirmAge) await ageGate.click();
  await page.getByRole("button", { name: "Play", exact: true }).first().click();
  await page
    .waitForFunction(() => {
      const video = document.querySelector('.tngoPlayer[data-phase="playing"] video');
      return video && video.readyState >= 2 && video.videoWidth > 0 && video.currentTime >= 1;
    })
    .catch(async (error) => {
      const state = await page
        .locator(".tngoPlayer")
        .first()
        .evaluate((player) => {
          const media = player.querySelector("video");
          return {
            phase: player.dataset.phase,
            mediaReady: media?.readyState,
            time: media?.currentTime,
            paused: media?.paused,
          };
        });
      throw new Error("Film did not advance: " + JSON.stringify(state), { cause: error });
    });
}

export async function expectChannelViewCounts(page, studioUrl, { free, member }) {
  await page.goto(studioUrl);
  await page
    .getByRole("navigation", { name: "Studio areas" })
    .getByRole("button", { name: "Analytics", exact: true })
    .click();
  const views = page.getByRole("region", { name: "Views", exact: true });
  await expect(
    views
      .getByRole("row", { name: /^Free viewers/ })
      .getByRole("cell")
      .first(),
  ).toHaveText(String(free));
  await expect(
    views
      .getByRole("row", { name: /^Verified members/ })
      .getByRole("cell")
      .first(),
  ).toHaveText(String(member));
}
