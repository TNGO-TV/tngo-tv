import dotsFrame from "../../../figma-layouts/data/watch--films--_itemId--zinzan-dots.json";
import detailFrame from "../../../figma-layouts/data/watch--films--_itemId--zinzan-detail.json";
import addedFrame from "../../../figma-layouts/data/watch--films--_itemId--zinzan-added.json";
import cartErrorFrame from "../../../figma-layouts/data/watch--films--_itemId--zinzan-cart-error.json";
import nearestFrame from "../../../figma-layouts/data/watch--films--_itemId--zinzan-dealer-nearest.json";
import chosenFrame from "../../../figma-layouts/data/watch--films--_itemId--zinzan-dealer-chosen.json";
import sentFrame from "../../../figma-layouts/data/watch--films--_itemId--zinzan-dealer-sent.json";
import ageFrame from "../../../figma-layouts/data/watch--films--_itemId--zinzan-age.json";
import unavailableFrame from "../../../figma-layouts/data/watch--films--_itemId--zinzan-state-unavailable.json";
export const shopFrames = {
  dots: dotsFrame,
  detail: detailFrame,
  added: addedFrame,
  "cart-error": cartErrorFrame,
  "dealer-nearest": nearestFrame,
  "dealer-chosen": chosenFrame,
  "dealer-sent": sentFrame,
  age: ageFrame,
  "state-unavailable": unavailableFrame,
};
export type CheckoutPreview = Exclude<
  keyof typeof shopFrames,
  "dots" | "detail" | "added" | "cart-error"
>;
