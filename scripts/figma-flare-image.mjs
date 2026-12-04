import { fileURLToPath } from "node:url";

export async function addCheckerFlareImage(page) {
  const upload = page.getByRole("button", { name: "Upload images", exact: true });
  const [chooser] = await Promise.all([page.waitForEvent("filechooser"), upload.press("Enter")]);
  await chooser.setFiles(
    fileURLToPath(new URL("../docs/figma/fixtures/flare-image.png", import.meta.url)),
  );
  await page.getByRole("img", { name: /^Crop picture:/ }).waitFor();
}
