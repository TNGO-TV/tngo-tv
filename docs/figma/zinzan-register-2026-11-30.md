# Zin.Zan frames register · A approved 30 Nov 2026 · B approved 1 Dec 2026 · C and D proposed

Figma file: TNGO TV (`OuJqkqHVlyF6IQvoGm5vuC`). Read from Tervory (`ZnphBOJU6657tohGLD3IzS`, pages 20, 23 and 14) only; nothing in Tervory was changed.
Every frame is new, named "… · Proposed 30 Nov", and sits beside the approved frame it extends. No existing page, frame or component was edited, renamed or deleted.

Approve in this order: A, then B, then C, then D. **A is approved** (owner, 30 Nov 2026, 13:49 PT, through the head thread). **B is approved** (owner, 1 Dec 2026, through the head thread) with one change: “Dealers near you” is now “Nearest Dealer”, at 1440, 1920 and 390. C and D are not approved: C's new words wait for the owner's wording, and D has no words.

| Group | What | Frames | Page |
|---|---|---|---|
| A | Brand Studio with a Zin.Zan tab and an empty panel · **Approved 30 Nov 2026** | 3 | FOR OWNER APPROVAL |
| B | Show journey overlay in the player · **Approved 1 Dec 2026** | 27 | 06 Watch & Player |
| C | Zin.Zan tab screens, with empty, loading and error, and the video location tool (1 Dec) | 36 | 09 Studios |
| D | Shoppable Film tile on the brand page | 3 | 02 Brand pages |
| | Total | 69 | |

## Owner's decisions, 1 Dec 2026

**Checks come only in the buying flow.** Owner: “far too much censorship; the only checks needed come if someone actually goes into the buying workflow.” There is no age, state or dealer check, mark or block while watching, on the dots or on the product detail. Those steps appear only once a buyer is in the buying flow (cart to checkout), where the buyer gives a full address as normal.

| Where | In these frames | Change |
|---|---|---|
| Dots (B · Dots, 3 sizes) | Plain Zin.Zan dots, no mark | None needed |
| Product detail (B · Product detail, 3 sizes) | Image, title, price, Add to cart; no mark | None needed |
| Added to cart (B, 3 sizes) | No mark | None needed |
| Nearest Dealer, chosen, sent; Age; Not available in your state (B, 3 sizes each) | Drawn as panels over the player | Built to open only after the buyer starts checkout from the cart, never on a tap of a dot or on the product detail |
| Shoppable film tile (D) | The dot only | None needed |
| Add-ons (C) | Describes the dealer step "before checkout" and a marker "in the cart" | Both are in the buying flow; the words wait for the owner |

In code, Zin.Zan no longer hides or refuses an item that needs a dealer, an age or a state check before checkout (Tervory-AI/tervory-zinzan, “Checks only in the buying flow”).

**Video location (group C, proposed).** Each video carries a simple location, written City-Country, set by the brand with a simple location tool in the Zin.Zan tab. It is the video's location, not the buyer's. Drawn on “Your Videos” (each video's second line) and as a new frame, “Your Videos · Video location”, at 1440, 390 and 1920: a City-Country line over a single-line field under the chosen video. **Not built until approved.**

**Screen names (group C, proposed):** the films screen is “Your Videos”; the embed screen is “Add to Your Site”.

## Original 66-frame audit

The recorded audit covered the original 66 frames. The register now lists 69. The three Video location proposals added on 1 December have no audit result in this record.

| Check | Result |
|---|---|
| Scaled instances (instance size ≠ its component's size where the component is fixed) | 0 |
| Fills or strokes not bound to a TNGO colour variable | 0 |
| Text without a TNGO text style | 0 |
| Text style or colour from outside the TNGO system | 0 |

## Wording missing (built with no visible text)

- Zin.Zan's deal videos have no approved name inside TNGO. Their label is left out everywhere.
- Still no wording (owner, 1 Dec): Not connected; Connect store and catalogue; Published. These screens keep the “Label” placeholder.
- Where viewers see a video's City-Country label (player, brand page tile) is not drawn: group B is approved without it and group D has no words.
- Group A panel: empty on purpose.
- Group D marker: the Zin.Zan dot only, no words.
- Where the Tervory copy had a bracket token ([21], [state], [Store name]) or store-specific wording, the TNGO placeholder "Label" stands in. Each one needs owner wording.
- Text inputs are empty: no placeholder text.
- The Checkbox component has no checked variant, so both add-ons show "Off". An "On" state needs a checked Checkbox in the Design System.

## Every new word

Group B's words are **approved** (1 Dec 2026), with “Nearest Dealer” in place of “Dealers near you”. Everything else is proposed, except “Zin.Zan” on the group A tab. Placeholders ("Label", "Title", "Price") stand in for real values.

- Zin.Zan
- Price
- Add to cart
- Added to cart.
- Nearest Dealer (approved 1 Dec, was “Dealers near you”)
- Change
- Search any dealer
- Choose this dealer
- Your dealer
- Dealer confirmed.
- The store sends this dealer your transfer request after you pay.
- Continue to checkout
- Change dealer
- Confirm your age
- An item in your cart is for ages Label and over. Please confirm your age to continue to checkout.
- I'm Label or older
- I'm under Label
- Asked once for this order. Label may ask for ID at delivery.
- Not available in your state
- This item can't be sold to a buyer in Label. Your cart is kept. Remove the item to continue.
- Remove item and continue
- Back to cart
- The store’s cart could not be updated.
- Try again
- Review products
- Only reviewed matches appear in the player.
- Keep
- Remove
- Orders
- Order
- Buyer
- Total
- Placed
- Add-ons
- Add-ons add a step to your checkout. Each one is off until you turn it on.
- FFL dealer transfer
- For stores that sell firearms. Before checkout, the buyer chooses a licensed (FFL) dealer, and your console emails that dealer the transfer request.
- Off
- Age and state rules
- For stores that sell age-restricted or regulated products. Items with a regulated class or a minimum age in your catalogue are marked in the cart. The buyer confirms their age once before checkout, and items not allowed where the order ships can't be checked out.
- Buyers never see an add-on that is off.
- No videos yet.
- Loading…
- The video could not be processed.
- Your Videos (owner, 1 Dec; group C not yet approved)
- Add to Your Site (owner, 1 Dec; group C not yet approved)
- City-Country (owner, 1 Dec: the video's location; group C not yet approved)

(47 entries; the TNGO placeholders “Label” and “Title” are not counted)

## Frames

## A · Brand Studio with a Zin.Zan tab (3 frames) · Approved 30 Nov 2026

The section is named “… Zin.Zan tab · Approved 30 Nov 2026” in Figma; node ids are unchanged.

Page: FOR OWNER APPROVAL (the approved /brand-studio frames live there). Each is a copy of the approved tab-row frame with one more Tab and an empty panel.

#### /brand-studio / Phone 390 / Studio Dark / Zin.Zan tab · Approved 30 Nov 2026

- Node: `485:10682` · [open in Figma](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/?node-id=485-10682)
- Size: 390×911
- Extends: `476:10312` ([open](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/?node-id=476-10312))
- Components: Header / Phone, Bottom bar / Phone, Tab/State=Active, Tab/State=Default
- New words: “Zin.Zan”

![485:10682](zinzan-30-nov/485-10682.png)

#### /brand-studio / Desktop 1440 / Studio Dark / Zin.Zan tab · Approved 30 Nov 2026

- Node: `485:10791` · [open in Figma](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/?node-id=485-10791)
- Size: 1440×790
- Extends: `476:10414` ([open](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/?node-id=476-10414))
- Components: Header / Desktop, Tab/State=Active, Tab/State=Default
- New words: “Zin.Zan”

![485:10791](zinzan-30-nov/485-10791.png)

#### /brand-studio / TV 1920 / Studio Dark / Zin.Zan tab · Approved 30 Nov 2026

- Node: `485:10887` · [open in Figma](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/?node-id=485-10887)
- Size: 1920×790
- Extends: `476:10503` ([open](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/?node-id=476-10503))
- Components: Header / TV, Tab/State=Active, Tab/State=Default
- New words: “Zin.Zan”

![485:10887](zinzan-30-nov/485-10887.png)

## B · Show journey overlay in the player (27 frames) · Approved 1 Dec 2026

The section is named “APPROVED 1 Dec 2026 · Zin.Zan in the player · Approved 1 Dec 2026” in Figma; node ids are unchanged.

Page: 06 Watch & Player. Nine states at each of 1440, 1920 and 390. The approved player sits underneath; the Zin.Zan dot marks a product moment and the panel opens over the player.

### B · Desktop 1440

#### Player — Desktop 1440 · Zin.Zan · Dots · Approved 1 Dec 2026

- Node: `488:608` · [open in Figma](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/?node-id=488-608)
- Size: 1440×1550
- Extends: `82:13581` ([open](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/?node-id=82-13581))
- Components: Header / Desktop, Tile/Shape=Film 16:9, Icon/Play, Button Secondary Large, Button Primary Large, Row header
- New words: none

![488:608](zinzan-30-nov/488-608.png)

#### Player — Desktop 1440 · Zin.Zan · Product detail · Approved 1 Dec 2026

- Node: `488:666` · [open in Figma](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/?node-id=488-666)
- Size: 1440×1550
- Extends: `82:13581` ([open](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/?node-id=82-13581))
- Components: Header / Desktop, Tile/Shape=Film 16:9, Icon/Play, Button Secondary Large, Button Primary Large, Row header, Slot type/Type=Image
- New words: “Price”; “Add to cart”

![488:666](zinzan-30-nov/488-666.png)

#### Player — Desktop 1440 · Zin.Zan · Added to cart · Approved 1 Dec 2026

- Node: `488:734` · [open in Figma](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/?node-id=488-734)
- Size: 1440×1550
- Extends: `82:13581` ([open](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/?node-id=82-13581))
- Components: Header / Desktop, Tile/Shape=Film 16:9, Icon/Play, Button Secondary Large, Button Primary Large, Row header, Slot type/Type=Image, Icon/Check
- New words: “Price”; “Added to cart.”

![488:734](zinzan-30-nov/488-734.png)

#### Player — Desktop 1440 · Zin.Zan · Dealer · nearest · Approved 1 Dec 2026

- Node: `488:805` · [open in Figma](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/?node-id=488-805)
- Size: 1440×1550
- Extends: `82:13581` ([open](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/?node-id=82-13581))
- Components: Header / Desktop, Tile/Shape=Film 16:9, Icon/Play, Button Secondary Large, Button Primary Large, Row header, Button Outline Small, Input/Format=Single line
- New words: “Nearest Dealer”; “Change”; “Search any dealer”; “Choose this dealer”

![488:805](zinzan-30-nov/488-805.png)

#### Player — Desktop 1440 · Zin.Zan · Dealer · chosen · Approved 1 Dec 2026

- Node: `488:889` · [open in Figma](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/?node-id=488-889)
- Size: 1440×1550
- Extends: `82:13581` ([open](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/?node-id=82-13581))
- Components: Header / Desktop, Tile/Shape=Film 16:9, Icon/Play, Button Secondary Large, Button Primary Large, Row header, Button Outline Small, Input/Format=Single line
- New words: “Nearest Dealer”; “Change”; “Search any dealer”; “Choose this dealer”

![488:889](zinzan-30-nov/488-889.png)

#### Player — Desktop 1440 · Zin.Zan · Dealer · sent · Approved 1 Dec 2026

- Node: `488:973` · [open in Figma](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/?node-id=488-973)
- Size: 1440×1550
- Extends: `82:13581` ([open](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/?node-id=82-13581))
- Components: Header / Desktop, Tile/Shape=Film 16:9, Icon/Play, Button Secondary Large, Button Primary Large, Row header, Icon/Check, Button Outline Large
- New words: “Your dealer”; “Dealer confirmed.”; “The store sends this dealer your transfer request after you pay.”; “Continue to checkout”; “Change dealer”

![488:973](zinzan-30-nov/488-973.png)

#### Player — Desktop 1440 · Zin.Zan · Age · Approved 1 Dec 2026

- Node: `488:1048` · [open in Figma](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/?node-id=488-1048)
- Size: 1440×1550
- Extends: `82:13581` ([open](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/?node-id=82-13581))
- Components: Header / Desktop, Tile/Shape=Film 16:9, Icon/Play, Button Secondary Large, Button Primary Large, Row header, Button Outline Large
- New words: “Confirm your age”; “An item in your cart is for ages Label and over. Please confirm your age to continue to checkout.”; “Price”; “I'm Label or older”; “I'm under Label”; “Asked once for this order. Label may ask for ID at delivery.”

![488:1048](zinzan-30-nov/488-1048.png)

#### Player — Desktop 1440 · Zin.Zan · Not available in your state · Approved 1 Dec 2026

- Node: `488:1119` · [open in Figma](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/?node-id=488-1119)
- Size: 1440×1550
- Extends: `82:13581` ([open](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/?node-id=82-13581))
- Components: Header / Desktop, Tile/Shape=Film 16:9, Icon/Play, Button Secondary Large, Button Primary Large, Row header, Button Outline Large
- New words: “Not available in your state”; “This item can't be sold to a buyer in Label. Your cart is kept. Remove the item to continue.”; “Price”; “Remove item and continue”; “Back to cart”

![488:1119](zinzan-30-nov/488-1119.png)

#### Player — Desktop 1440 · Zin.Zan · Cart could not be reached · Approved 1 Dec 2026

- Node: `488:1189` · [open in Figma](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/?node-id=488-1189)
- Size: 1440×1550
- Extends: `82:13581` ([open](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/?node-id=82-13581))
- Components: Header / Desktop, Tile/Shape=Film 16:9, Icon/Play, Button Secondary Large, Button Primary Large, Row header
- New words: “Price”; “The store’s cart could not be updated.”; “Try again”

![488:1189](zinzan-30-nov/488-1189.png)

### B · TV 1920

#### Player — TV 1920 · Zin.Zan · Dots · Approved 1 Dec 2026

- Node: `489:1194` · [open in Figma](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/?node-id=489-1194)
- Size: 1920×1910
- Extends: `82:13791` ([open](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/?node-id=82-13791))
- Components: Header / Desktop (as in the approved TV player), Tile/Shape=Film 16:9, Icon/Play, Button Secondary Large, Button Primary Large, Row header
- New words: none

![489:1194](zinzan-30-nov/489-1194.png)

#### Player — TV 1920 · Zin.Zan · Product detail · Approved 1 Dec 2026

- Node: `489:1252` · [open in Figma](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/?node-id=489-1252)
- Size: 1920×1910
- Extends: `82:13791` ([open](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/?node-id=82-13791))
- Components: Header / Desktop (as in the approved TV player), Tile/Shape=Film 16:9, Icon/Play, Button Secondary Large, Button Primary Large, Row header, Slot type/Type=Image
- New words: “Price”; “Add to cart”

![489:1252](zinzan-30-nov/489-1252.png)

#### Player — TV 1920 · Zin.Zan · Added to cart · Approved 1 Dec 2026

- Node: `489:1320` · [open in Figma](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/?node-id=489-1320)
- Size: 1920×1910
- Extends: `82:13791` ([open](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/?node-id=82-13791))
- Components: Header / Desktop (as in the approved TV player), Tile/Shape=Film 16:9, Icon/Play, Button Secondary Large, Button Primary Large, Row header, Slot type/Type=Image, Icon/Check
- New words: “Price”; “Added to cart.”

![489:1320](zinzan-30-nov/489-1320.png)

#### Player — TV 1920 · Zin.Zan · Dealer · nearest · Approved 1 Dec 2026

- Node: `489:1391` · [open in Figma](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/?node-id=489-1391)
- Size: 1920×1910
- Extends: `82:13791` ([open](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/?node-id=82-13791))
- Components: Header / Desktop (as in the approved TV player), Tile/Shape=Film 16:9, Icon/Play, Button Secondary Large, Button Primary Large, Row header, Button Outline Small, Input/Format=Single line
- New words: “Nearest Dealer”; “Change”; “Search any dealer”; “Choose this dealer”

![489:1391](zinzan-30-nov/489-1391.png)

#### Player — TV 1920 · Zin.Zan · Dealer · chosen · Approved 1 Dec 2026

- Node: `489:1475` · [open in Figma](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/?node-id=489-1475)
- Size: 1920×1910
- Extends: `82:13791` ([open](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/?node-id=82-13791))
- Components: Header / Desktop (as in the approved TV player), Tile/Shape=Film 16:9, Icon/Play, Button Secondary Large, Button Primary Large, Row header, Button Outline Small, Input/Format=Single line
- New words: “Nearest Dealer”; “Change”; “Search any dealer”; “Choose this dealer”

![489:1475](zinzan-30-nov/489-1475.png)

#### Player — TV 1920 · Zin.Zan · Dealer · sent · Approved 1 Dec 2026

- Node: `489:1559` · [open in Figma](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/?node-id=489-1559)
- Size: 1920×1910
- Extends: `82:13791` ([open](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/?node-id=82-13791))
- Components: Header / Desktop (as in the approved TV player), Tile/Shape=Film 16:9, Icon/Play, Button Secondary Large, Button Primary Large, Row header, Icon/Check, Button Outline Large
- New words: “Your dealer”; “Dealer confirmed.”; “The store sends this dealer your transfer request after you pay.”; “Continue to checkout”; “Change dealer”

![489:1559](zinzan-30-nov/489-1559.png)

#### Player — TV 1920 · Zin.Zan · Age · Approved 1 Dec 2026

- Node: `489:1634` · [open in Figma](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/?node-id=489-1634)
- Size: 1920×1910
- Extends: `82:13791` ([open](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/?node-id=82-13791))
- Components: Header / Desktop (as in the approved TV player), Tile/Shape=Film 16:9, Icon/Play, Button Secondary Large, Button Primary Large, Row header, Button Outline Large
- New words: “Confirm your age”; “An item in your cart is for ages Label and over. Please confirm your age to continue to checkout.”; “Price”; “I'm Label or older”; “I'm under Label”; “Asked once for this order. Label may ask for ID at delivery.”

![489:1634](zinzan-30-nov/489-1634.png)

#### Player — TV 1920 · Zin.Zan · Not available in your state · Approved 1 Dec 2026

- Node: `489:1705` · [open in Figma](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/?node-id=489-1705)
- Size: 1920×1910
- Extends: `82:13791` ([open](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/?node-id=82-13791))
- Components: Header / Desktop (as in the approved TV player), Tile/Shape=Film 16:9, Icon/Play, Button Secondary Large, Button Primary Large, Row header, Button Outline Large
- New words: “Not available in your state”; “This item can't be sold to a buyer in Label. Your cart is kept. Remove the item to continue.”; “Price”; “Remove item and continue”; “Back to cart”

![489:1705](zinzan-30-nov/489-1705.png)

#### Player — TV 1920 · Zin.Zan · Cart could not be reached · Approved 1 Dec 2026

- Node: `489:1775` · [open in Figma](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/?node-id=489-1775)
- Size: 1920×1910
- Extends: `82:13791` ([open](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/?node-id=82-13791))
- Components: Header / Desktop (as in the approved TV player), Tile/Shape=Film 16:9, Icon/Play, Button Secondary Large, Button Primary Large, Row header
- New words: “Price”; “The store’s cart could not be updated.”; “Try again”

![489:1775](zinzan-30-nov/489-1775.png)

### B · Phone 390

#### Player — Phone 390 · Zin.Zan · Dots · Approved 1 Dec 2026

- Node: `490:1781` · [open in Figma](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/?node-id=490-1781)
- Size: 390×1208
- Extends: `82:13668` ([open](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/?node-id=82-13668))
- Components: Header / Phone, tab row, Bottom bar / Phone (as in the approved phone player), Tile/Shape=Film 16:9, Icon/Play, Button Secondary Large, Button Primary Large, Row header
- New words: none

![490:1781](zinzan-30-nov/490-1781.png)

#### Player — Phone 390 · Zin.Zan · Product detail · Approved 1 Dec 2026

- Node: `490:1860` · [open in Figma](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/?node-id=490-1860)
- Size: 390×1863
- Extends: `82:13668` ([open](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/?node-id=82-13668))
- Components: Header / Phone, tab row, Bottom bar / Phone (as in the approved phone player), Tile/Shape=Film 16:9, Icon/Play, Button Secondary Large, Button Primary Large, Row header, Slot type/Type=Image
- New words: “Price”; “Add to cart”

![490:1860](zinzan-30-nov/490-1860.png)

#### Player — Phone 390 · Zin.Zan · Added to cart · Approved 1 Dec 2026

- Node: `490:1949` · [open in Figma](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/?node-id=490-1949)
- Size: 390×1841
- Extends: `82:13668` ([open](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/?node-id=82-13668))
- Components: Header / Phone, tab row, Bottom bar / Phone (as in the approved phone player), Tile/Shape=Film 16:9, Icon/Play, Button Secondary Large, Button Primary Large, Row header, Slot type/Type=Image, Icon/Check
- New words: “Price”; “Added to cart.”

![490:1949](zinzan-30-nov/490-1949.png)

#### Player — Phone 390 · Zin.Zan · Dealer · nearest · Approved 1 Dec 2026

- Node: `490:2041` · [open in Figma](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/?node-id=490-2041)
- Size: 390×1831
- Extends: `82:13668` ([open](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/?node-id=82-13668))
- Components: Header / Phone, tab row, Bottom bar / Phone (as in the approved phone player), Tile/Shape=Film 16:9, Icon/Play, Button Secondary Large, Button Primary Large, Row header, Button Outline Small, Input/Format=Single line
- New words: “Nearest Dealer”; “Change”; “Search any dealer”; “Choose this dealer”

![490:2041](zinzan-30-nov/490-2041.png)

#### Player — Phone 390 · Zin.Zan · Dealer · chosen · Approved 1 Dec 2026

- Node: `490:2146` · [open in Figma](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/?node-id=490-2146)
- Size: 390×1835
- Extends: `82:13668` ([open](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/?node-id=82-13668))
- Components: Header / Phone, tab row, Bottom bar / Phone (as in the approved phone player), Tile/Shape=Film 16:9, Icon/Play, Button Secondary Large, Button Primary Large, Row header, Button Outline Small, Input/Format=Single line
- New words: “Nearest Dealer”; “Change”; “Search any dealer”; “Choose this dealer”

![490:2146](zinzan-30-nov/490-2146.png)

#### Player — Phone 390 · Zin.Zan · Dealer · sent · Approved 1 Dec 2026

- Node: `490:2251` · [open in Figma](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/?node-id=490-2251)
- Size: 390×1651
- Extends: `82:13668` ([open](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/?node-id=82-13668))
- Components: Header / Phone, tab row, Bottom bar / Phone (as in the approved phone player), Tile/Shape=Film 16:9, Icon/Play, Button Secondary Large, Button Primary Large, Row header, Icon/Check, Button Outline Large
- New words: “Your dealer”; “Dealer confirmed.”; “The store sends this dealer your transfer request after you pay.”; “Continue to checkout”; “Change dealer”

![490:2251](zinzan-30-nov/490-2251.png)

#### Player — Phone 390 · Zin.Zan · Age · Approved 1 Dec 2026

- Node: `490:2347` · [open in Figma](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/?node-id=490-2347)
- Size: 390×1687
- Extends: `82:13668` ([open](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/?node-id=82-13668))
- Components: Header / Phone, tab row, Bottom bar / Phone (as in the approved phone player), Tile/Shape=Film 16:9, Icon/Play, Button Secondary Large, Button Primary Large, Row header, Button Outline Large
- New words: “Confirm your age”; “An item in your cart is for ages Label and over. Please confirm your age to continue to checkout.”; “Price”; “I'm Label or older”; “I'm under Label”; “Asked once for this order. Label may ask for ID at delivery.”

![490:2347](zinzan-30-nov/490-2347.png)

#### Player — Phone 390 · Zin.Zan · Not available in your state · Approved 1 Dec 2026

- Node: `490:2439` · [open in Figma](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/?node-id=490-2439)
- Size: 390×1631
- Extends: `82:13668` ([open](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/?node-id=82-13668))
- Components: Header / Phone, tab row, Bottom bar / Phone (as in the approved phone player), Tile/Shape=Film 16:9, Icon/Play, Button Secondary Large, Button Primary Large, Row header, Button Outline Large
- New words: “Not available in your state”; “This item can't be sold to a buyer in Label. Your cart is kept. Remove the item to continue.”; “Price”; “Remove item and continue”; “Back to cart”

![490:2439](zinzan-30-nov/490-2439.png)

#### Player — Phone 390 · Zin.Zan · Cart could not be reached · Approved 1 Dec 2026

- Node: `490:2530` · [open in Figma](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/?node-id=490-2530)
- Size: 390×1511
- Extends: `82:13668` ([open](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/?node-id=82-13668))
- Components: Header / Phone, tab row, Bottom bar / Phone (as in the approved phone player), Tile/Shape=Film 16:9, Icon/Play, Button Secondary Large, Button Primary Large, Row header
- New words: “Price”; “The store’s cart could not be updated.”; “Try again”

![490:2530](zinzan-30-nov/490-2530.png)

## C · Zin.Zan tab screens (36 frames)

Page: 09 Studios. Eleven panels at each of 1440, 390 and 1920; the last three of each width are the empty, loading and error states. Each extends its group A frame.

### C · Desktop 1440

#### /brand-studio / Desktop 1440 / Studio Dark / Zin.Zan · Not connected · Proposed 30 Nov

- Node: `491:2478` · [open in Figma](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/?node-id=491-2478)
- Size: 1440×558
- Extends: `485:10791` ([open](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/?node-id=485-10791))
- Components: Header / Desktop, Tab/State=Active, Tab/State=Default, Button Primary Large
- New words: “Label”

![491:2478](zinzan-30-nov/491-2478.png)

#### /brand-studio / Desktop 1440 / Studio Dark / Zin.Zan · Connect store and catalogue · Proposed 30 Nov

- Node: `491:2540` · [open in Figma](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/?node-id=491-2540)
- Size: 1440×790
- Extends: `485:10791` ([open](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/?node-id=485-10791))
- Components: Header / Desktop, Tab/State=Active, Tab/State=Default, Input/Format=Single line, Button Primary Large
- New words: “Label”

![491:2540](zinzan-30-nov/491-2540.png)

#### /brand-studio / Desktop 1440 / Studio Dark / Zin.Zan · Your Videos · Proposed 1 Dec

- Node: `491:2608` · [open in Figma](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/?node-id=491-2608)
- Size: 1440×848
- Extends: `485:10791` ([open](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/?node-id=485-10791))
- Components: Header / Desktop, Tab/State=Active, Tab/State=Default, Slot type/Type=Video
- New words: “Your Videos”; “City-Country” (each video's location); “Title”

![491:2608](zinzan-30-nov/491-2608.png)

#### /brand-studio / Desktop 1440 / Studio Dark / Zin.Zan · Your Videos · Video location · Proposed 1 Dec

- Node: `524:8415` · [open in Figma](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/?node-id=524-8415)
- Size: 1440×964
- Extends: `485:10791` ([open](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/?node-id=485-10791))
- Components: Header / Desktop, Tab/State=Active, Tab/State=Default, Slot type/Type=Video, Input/Format=Single line
- New words: “Your Videos”; “City-Country”; “Title”
- The location tool: under the chosen video, a City-Country line over an empty single-line field (as TNGO draws “Search any dealer”). Not built until approved.

![524:8415](zinzan-30-nov/524-8415.png)

#### /brand-studio / Desktop 1440 / Studio Dark / Zin.Zan · Review suggested moments · Proposed 30 Nov

- Node: `491:2689` · [open in Figma](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/?node-id=491-2689)
- Size: 1440×1235
- Extends: `485:10791` ([open](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/?node-id=485-10791))
- Components: Header / Desktop, Tab/State=Active, Tab/State=Default, Slot type/Type=Video, Button Secondary Small, Button Outline Small, Button Primary Large
- New words: “Review products”; “Only reviewed matches appear in the player.”; “Keep”; “Remove”

![491:2689](zinzan-30-nov/491-2689.png)

#### /brand-studio / Desktop 1440 / Studio Dark / Zin.Zan · Published · Proposed 30 Nov

- Node: `491:2772` · [open in Figma](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/?node-id=491-2772)
- Size: 1440×608
- Extends: `485:10791` ([open](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/?node-id=485-10791))
- Components: Header / Desktop, Tab/State=Active, Tab/State=Default, Slot type/Type=Video
- New words: “Label”; “Title”

![491:2772](zinzan-30-nov/491-2772.png)

#### /brand-studio / Desktop 1440 / Studio Dark / Zin.Zan · Add to Your Site · Proposed 1 Dec

- Node: `491:2839` · [open in Figma](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/?node-id=491-2839)
- Size: 1440×937
- Extends: `485:10791` ([open](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/?node-id=485-10791))
- Components: Header / Desktop, Tab/State=Active, Tab/State=Default, Input/Format=Notes, Button Outline Large
- New words: “Add to Your Site”; “Label”

![491:2839](zinzan-30-nov/491-2839.png)

#### /brand-studio / Desktop 1440 / Studio Dark / Zin.Zan · Orders and the dealer step · Proposed 30 Nov

- Node: `491:2909` · [open in Figma](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/?node-id=491-2909)
- Size: 1440×756
- Extends: `485:10791` ([open](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/?node-id=485-10791))
- Components: Header / Desktop, Tab/State=Active, Tab/State=Default
- New words: “Orders”; “Order”; “Buyer (desktop and TV only)”; “Total”; “Placed (desktop and TV only)”; “Price”

![491:2909](zinzan-30-nov/491-2909.png)

#### /brand-studio / Desktop 1440 / Studio Dark / Zin.Zan · Add-ons · Proposed 30 Nov

- Node: `491:2993` · [open in Figma](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/?node-id=491-2993)
- Size: 1440×814
- Extends: `485:10791` ([open](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/?node-id=485-10791))
- Components: Header / Desktop, Tab/State=Active, Tab/State=Default, Checkbox
- New words: “Add-ons”; “Add-ons add a step to your checkout. Each one is off until you turn it on.”; “FFL dealer transfer”; “For stores that sell firearms. Before checkout, the buyer chooses a licensed (FFL) dealer, and your console emails that dealer the transfer request.”; “Off”; “Age and state rules”; “For stores that sell age-restricted or regulated products. Items with a regulated class or a minimum age in your catalogue are marked in the cart. The buyer confirms their age once before checkout, and items not allowed where the order ships can't be checked out.”; “Buyers never see an add-on that is off.”

![491:2993](zinzan-30-nov/491-2993.png)

#### /brand-studio / Desktop 1440 / Studio Dark / Zin.Zan · Empty · Proposed 30 Nov

- Node: `491:3069` · [open in Figma](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/?node-id=491-3069)
- Size: 1440×483
- Extends: `485:10791` ([open](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/?node-id=485-10791))
- Components: Header / Desktop, Tab/State=Active, Tab/State=Default
- New words: “No videos yet.”

![491:3069](zinzan-30-nov/491-3069.png)

#### /brand-studio / Desktop 1440 / Studio Dark / Zin.Zan · Loading · Proposed 30 Nov

- Node: `491:3129` · [open in Figma](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/?node-id=491-3129)
- Size: 1440×483
- Extends: `485:10791` ([open](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/?node-id=485-10791))
- Components: Header / Desktop, Tab/State=Active, Tab/State=Default
- New words: “Loading…”

![491:3129](zinzan-30-nov/491-3129.png)

#### /brand-studio / Desktop 1440 / Studio Dark / Zin.Zan · Error · Proposed 30 Nov

- Node: `491:3189` · [open in Figma](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/?node-id=491-3189)
- Size: 1440×553
- Extends: `485:10791` ([open](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/?node-id=485-10791))
- Components: Header / Desktop, Tab/State=Active, Tab/State=Default, Button Primary Large
- New words: “The video could not be processed.”; “Try again”

![491:3189](zinzan-30-nov/491-3189.png)

### C · Phone 390

#### /brand-studio / Phone 390 / Studio Dark / Zin.Zan · Not connected · Proposed 30 Nov

- Node: `491:3251` · [open in Figma](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/?node-id=491-3251)
- Size: 390×679
- Extends: `485:10682` ([open](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/?node-id=485-10682))
- Components: Header / Phone, Bottom bar / Phone, Tab/State=Active, Tab/State=Default, Button Primary Large
- New words: “Label”

![491:3251](zinzan-30-nov/491-3251.png)

#### /brand-studio / Phone 390 / Studio Dark / Zin.Zan · Connect store and catalogue · Proposed 30 Nov

- Node: `491:3293` · [open in Figma](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/?node-id=491-3293)
- Size: 390×911
- Extends: `485:10682` ([open](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/?node-id=485-10682))
- Components: Header / Phone, Bottom bar / Phone, Tab/State=Active, Tab/State=Default, Input/Format=Single line, Button Primary Large
- New words: “Label”

![491:3293](zinzan-30-nov/491-3293.png)

#### /brand-studio / Phone 390 / Studio Dark / Zin.Zan · Your Videos · Proposed 1 Dec

- Node: `491:3341` · [open in Figma](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/?node-id=491-3341)
- Size: 390×969
- Extends: `485:10682` ([open](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/?node-id=485-10682))
- Components: Header / Phone, Bottom bar / Phone, Tab/State=Active, Tab/State=Default, Slot type/Type=Video
- New words: “Your Videos”; “City-Country” (each video's location); “Title”

![491:3341](zinzan-30-nov/491-3341.png)

#### /brand-studio / Phone 390 / Studio Dark / Zin.Zan · Your Videos · Video location · Proposed 1 Dec

- Node: `524:8495` · [open in Figma](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/?node-id=524-8495)
- Size: 390×1085
- Extends: `485:10682` ([open](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/?node-id=485-10682))
- Components: Header / Desktop, Tab/State=Active, Tab/State=Default, Slot type/Type=Video, Input/Format=Single line
- New words: “Your Videos”; “City-Country”; “Title”
- The location tool: under the chosen video, a City-Country line over an empty single-line field (as TNGO draws “Search any dealer”). Not built until approved.

![524:8495](zinzan-30-nov/524-8495.png)

#### /brand-studio / Phone 390 / Studio Dark / Zin.Zan · Review suggested moments · Proposed 30 Nov

- Node: `491:3402` · [open in Figma](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/?node-id=491-3402)
- Size: 390×1305
- Extends: `485:10682` ([open](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/?node-id=485-10682))
- Components: Header / Phone, Bottom bar / Phone, Tab/State=Active, Tab/State=Default, Slot type/Type=Video, Button Secondary Small, Button Outline Small, Button Primary Large
- New words: “Review products”; “Only reviewed matches appear in the player.”; “Keep”; “Remove”

![491:3402](zinzan-30-nov/491-3402.png)

#### /brand-studio / Phone 390 / Studio Dark / Zin.Zan · Published · Proposed 30 Nov

- Node: `491:3467` · [open in Figma](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/?node-id=491-3467)
- Size: 390×729
- Extends: `485:10682` ([open](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/?node-id=485-10682))
- Components: Header / Phone, Bottom bar / Phone, Tab/State=Active, Tab/State=Default, Slot type/Type=Video
- New words: “Label”; “Title”

![491:3467](zinzan-30-nov/491-3467.png)

#### /brand-studio / Phone 390 / Studio Dark / Zin.Zan · Add to Your Site · Proposed 1 Dec

- Node: `491:3514` · [open in Figma](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/?node-id=491-3514)
- Size: 390×1058
- Extends: `485:10682` ([open](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/?node-id=485-10682))
- Components: Header / Phone, Bottom bar / Phone, Tab/State=Active, Tab/State=Default, Input/Format=Notes, Button Outline Large
- New words: “Add to Your Site”; “Label”

![491:3514](zinzan-30-nov/491-3514.png)

#### /brand-studio / Phone 390 / Studio Dark / Zin.Zan · Orders and the dealer step · Proposed 30 Nov

- Node: `491:3564` · [open in Figma](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/?node-id=491-3564)
- Size: 390×877
- Extends: `485:10682` ([open](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/?node-id=485-10682))
- Components: Header / Phone, Bottom bar / Phone, Tab/State=Active, Tab/State=Default
- New words: “Orders”; “Order”; “Total”; “Price”

![491:3564](zinzan-30-nov/491-3564.png)

#### /brand-studio / Phone 390 / Studio Dark / Zin.Zan · Add-ons · Proposed 30 Nov

- Node: `491:3616` · [open in Figma](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/?node-id=491-3616)
- Size: 390×1159
- Extends: `485:10682` ([open](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/?node-id=485-10682))
- Components: Header / Phone, Bottom bar / Phone, Tab/State=Active, Tab/State=Default, Checkbox
- New words: “Add-ons”; “Add-ons add a step to your checkout. Each one is off until you turn it on.”; “FFL dealer transfer”; “For stores that sell firearms. Before checkout, the buyer chooses a licensed (FFL) dealer, and your console emails that dealer the transfer request.”; “Off”; “Age and state rules”; “For stores that sell age-restricted or regulated products. Items with a regulated class or a minimum age in your catalogue are marked in the cart. The buyer confirms their age once before checkout, and items not allowed where the order ships can't be checked out.”; “Buyers never see an add-on that is off.”

![491:3616](zinzan-30-nov/491-3616.png)

#### /brand-studio / Phone 390 / Studio Dark / Zin.Zan · Empty · Proposed 30 Nov

- Node: `491:3672` · [open in Figma](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/?node-id=491-3672)
- Size: 390×604
- Extends: `485:10682` ([open](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/?node-id=485-10682))
- Components: Header / Phone, Bottom bar / Phone, Tab/State=Active, Tab/State=Default
- New words: “No videos yet.”

![491:3672](zinzan-30-nov/491-3672.png)

#### /brand-studio / Phone 390 / Studio Dark / Zin.Zan · Loading · Proposed 30 Nov

- Node: `491:3712` · [open in Figma](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/?node-id=491-3712)
- Size: 390×604
- Extends: `485:10682` ([open](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/?node-id=485-10682))
- Components: Header / Phone, Bottom bar / Phone, Tab/State=Active, Tab/State=Default
- New words: “Loading…”

![491:3712](zinzan-30-nov/491-3712.png)

#### /brand-studio / Phone 390 / Studio Dark / Zin.Zan · Error · Proposed 30 Nov

- Node: `491:3752` · [open in Figma](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/?node-id=491-3752)
- Size: 390×674
- Extends: `485:10682` ([open](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/?node-id=485-10682))
- Components: Header / Phone, Bottom bar / Phone, Tab/State=Active, Tab/State=Default, Button Primary Large
- New words: “The video could not be processed.”; “Try again”

![491:3752](zinzan-30-nov/491-3752.png)

### C · TV 1920

#### /brand-studio / TV 1920 / Studio Dark / Zin.Zan · Not connected · Proposed 30 Nov

- Node: `492:3589` · [open in Figma](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/?node-id=492-3589)
- Size: 1920×558
- Extends: `485:10887` ([open](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/?node-id=485-10887))
- Components: Header / TV, Tab/State=Active, Tab/State=Default, Button Primary Large
- New words: “Label”

![492:3589](zinzan-30-nov/492-3589.png)

#### /brand-studio / TV 1920 / Studio Dark / Zin.Zan · Connect store and catalogue · Proposed 30 Nov

- Node: `492:3651` · [open in Figma](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/?node-id=492-3651)
- Size: 1920×790
- Extends: `485:10887` ([open](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/?node-id=485-10887))
- Components: Header / TV, Tab/State=Active, Tab/State=Default, Input/Format=Single line, Button Primary Large
- New words: “Label”

![492:3651](zinzan-30-nov/492-3651.png)

#### /brand-studio / TV 1920 / Studio Dark / Zin.Zan · Your Videos · Proposed 1 Dec

- Node: `492:3719` · [open in Figma](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/?node-id=492-3719)
- Size: 1920×848
- Extends: `485:10887` ([open](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/?node-id=485-10887))
- Components: Header / TV, Tab/State=Active, Tab/State=Default, Slot type/Type=Video
- New words: “Your Videos”; “City-Country” (each video's location); “Title”

![492:3719](zinzan-30-nov/492-3719.png)

#### /brand-studio / TV 1920 / Studio Dark / Zin.Zan · Your Videos · Video location · Proposed 1 Dec

- Node: `524:8555` · [open in Figma](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/?node-id=524-8555)
- Size: 1920×964
- Extends: `485:10887` ([open](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/?node-id=485-10887))
- Components: Header / Desktop, Tab/State=Active, Tab/State=Default, Slot type/Type=Video, Input/Format=Single line
- New words: “Your Videos”; “City-Country”; “Title”
- The location tool: under the chosen video, a City-Country line over an empty single-line field (as TNGO draws “Search any dealer”). Not built until approved.

![524:8555](zinzan-30-nov/524-8555.png)

#### /brand-studio / TV 1920 / Studio Dark / Zin.Zan · Review suggested moments · Proposed 30 Nov

- Node: `492:3800` · [open in Figma](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/?node-id=492-3800)
- Size: 1920×1235
- Extends: `485:10887` ([open](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/?node-id=485-10887))
- Components: Header / TV, Tab/State=Active, Tab/State=Default, Slot type/Type=Video, Button Secondary Small, Button Outline Small, Button Primary Large
- New words: “Review products”; “Only reviewed matches appear in the player.”; “Keep”; “Remove”

![492:3800](zinzan-30-nov/492-3800.png)

#### /brand-studio / TV 1920 / Studio Dark / Zin.Zan · Published · Proposed 30 Nov

- Node: `492:3883` · [open in Figma](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/?node-id=492-3883)
- Size: 1920×608
- Extends: `485:10887` ([open](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/?node-id=485-10887))
- Components: Header / TV, Tab/State=Active, Tab/State=Default, Slot type/Type=Video
- New words: “Label”; “Title”

![492:3883](zinzan-30-nov/492-3883.png)

#### /brand-studio / TV 1920 / Studio Dark / Zin.Zan · Add to Your Site · Proposed 1 Dec

- Node: `492:3950` · [open in Figma](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/?node-id=492-3950)
- Size: 1920×937
- Extends: `485:10887` ([open](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/?node-id=485-10887))
- Components: Header / TV, Tab/State=Active, Tab/State=Default, Input/Format=Notes, Button Outline Large
- New words: “Add to Your Site”; “Label”

![492:3950](zinzan-30-nov/492-3950.png)

#### /brand-studio / TV 1920 / Studio Dark / Zin.Zan · Orders and the dealer step · Proposed 30 Nov

- Node: `492:4020` · [open in Figma](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/?node-id=492-4020)
- Size: 1920×756
- Extends: `485:10887` ([open](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/?node-id=485-10887))
- Components: Header / TV, Tab/State=Active, Tab/State=Default
- New words: “Orders”; “Order”; “Buyer (desktop and TV only)”; “Total”; “Placed (desktop and TV only)”; “Price”

![492:4020](zinzan-30-nov/492-4020.png)

#### /brand-studio / TV 1920 / Studio Dark / Zin.Zan · Add-ons · Proposed 30 Nov

- Node: `492:4104` · [open in Figma](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/?node-id=492-4104)
- Size: 1920×814
- Extends: `485:10887` ([open](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/?node-id=485-10887))
- Components: Header / TV, Tab/State=Active, Tab/State=Default, Checkbox
- New words: “Add-ons”; “Add-ons add a step to your checkout. Each one is off until you turn it on.”; “FFL dealer transfer”; “For stores that sell firearms. Before checkout, the buyer chooses a licensed (FFL) dealer, and your console emails that dealer the transfer request.”; “Off”; “Age and state rules”; “For stores that sell age-restricted or regulated products. Items with a regulated class or a minimum age in your catalogue are marked in the cart. The buyer confirms their age once before checkout, and items not allowed where the order ships can't be checked out.”; “Buyers never see an add-on that is off.”

![492:4104](zinzan-30-nov/492-4104.png)

#### /brand-studio / TV 1920 / Studio Dark / Zin.Zan · Empty · Proposed 30 Nov

- Node: `492:4180` · [open in Figma](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/?node-id=492-4180)
- Size: 1920×483
- Extends: `485:10887` ([open](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/?node-id=485-10887))
- Components: Header / TV, Tab/State=Active, Tab/State=Default
- New words: “No videos yet.”

![492:4180](zinzan-30-nov/492-4180.png)

#### /brand-studio / TV 1920 / Studio Dark / Zin.Zan · Loading · Proposed 30 Nov

- Node: `492:4240` · [open in Figma](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/?node-id=492-4240)
- Size: 1920×483
- Extends: `485:10887` ([open](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/?node-id=485-10887))
- Components: Header / TV, Tab/State=Active, Tab/State=Default
- New words: “Loading…”

![492:4240](zinzan-30-nov/492-4240.png)

#### /brand-studio / TV 1920 / Studio Dark / Zin.Zan · Error · Proposed 30 Nov

- Node: `492:4300` · [open in Figma](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/?node-id=492-4300)
- Size: 1920×553
- Extends: `485:10887` ([open](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/?node-id=485-10887))
- Components: Header / TV, Tab/State=Active, Tab/State=Default, Button Primary Large
- New words: “The video could not be processed.”; “Try again”

![492:4300](zinzan-30-nov/492-4300.png)

## D · Shoppable Film tile on the brand page (3 frames)

Page: 02 Brand pages. A copy of the approved ChannelPage with the Zin.Zan dot on the first Film tile. No words added.

#### ChannelPage / Phone · Zin.Zan · shoppable film tile · Proposed 30 Nov

- Node: `493:8828` · [open in Figma](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/?node-id=493-8828)
- Size: 390×3053
- Extends: `55:306` ([open](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/?node-id=55-306))
- Components: Header / Phone, Channel banner/Device=Phone, Bottom bar / Phone, Brand tile, Button Primary Large, Button Outline Large, Row header, Tile/Shape=Film 16:9, Tile/Shape=Story 9:16, Tile/Shape=Flare 4:5
- New words: none

![493:8828](zinzan-30-nov/493-8828.png)

#### ChannelPage / Desktop · Zin.Zan · shoppable film tile · Proposed 30 Nov

- Node: `493:8924` · [open in Figma](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/?node-id=493-8924)
- Size: 1440×2751
- Extends: `55:14` ([open](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/?node-id=55-14))
- Components: Header / Desktop, Channel banner/Device=Desktop, Brand tile, Button Primary Large, Button Outline Large, Row header, Tile/Shape=Film 16:9, Tile/Shape=Story 9:16, Tile/Shape=Flare 4:5
- New words: none

![493:8924](zinzan-30-nov/493-8924.png)

#### ChannelPage / TV · Zin.Zan · shoppable film tile · Proposed 30 Nov

- Node: `493:9040` · [open in Figma](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/?node-id=493-9040)
- Size: 1920×3381
- Extends: `55:554` ([open](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/?node-id=55-554))
- Components: Header / TV, Channel banner/Device=TV, Brand tile, Button Primary Large, Button Outline Large, Row header, Tile/Shape=Film 16:9, Tile/Shape=Story 9:16, Tile/Shape=Flare 4:5
- New words: none

![493:9040](zinzan-30-nov/493-9040.png)
