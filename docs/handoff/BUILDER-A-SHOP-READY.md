# Builder A — ready for Review

> Historical record. Figma was retired on 6 Dec 2026 (see docs/handoff/decisions.md). Every Figma instruction, frame reference or Figma check in this file is void.

Branch: `claude/build-shop`. Latest validated source: `1c066849` (review corrections).
Integration observed: `e4f053e87c9b8247113ef4eb7894e3d13a25d6f0`. No builder merge or deployment.

All seven pages are implemented. Resubmission is subject to unresolved visual and hosted acceptance in [the review response](REVIEW-RESPONSE-SHOP.md). Full verification: **1,764 passed, zero skips/failures/todo**.

Apply additive `0144_shop_d1.sql` and `0145_shop_history_indexes.sql` before the Worker code is released. Both have been applied only to this workspace's local D1; all 108 migrations pass and no products were seeded.

Review remains responsible for merge, deployment identity, authenticated live acceptance and real Stripe TEST acceptance with authentic owner-supplied product data. Current public probes return 404.

Evidence: [final report](../testing/evidence/BUILDER-A-SHOP/README.md), [verification](../testing/evidence/BUILDER-A-SHOP/final-validation.json), [live probes](../testing/evidence/BUILDER-A-SHOP/live-review-pending.json).

| Page | Phone 390 | Desktop 1440 | TV 1920 |
|---|---|---|---|
| `/shop` | [229:2901](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/TNGO-TV?node-id=229-2901) | [229:2902](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/TNGO-TV?node-id=229-2902) | [229:2903](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/TNGO-TV?node-id=229-2903) |
| `/shop/[product]` | [229:2904](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/TNGO-TV?node-id=229-2904) | [229:2905](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/TNGO-TV?node-id=229-2905) | [229:2906](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/TNGO-TV?node-id=229-2906) |
| `/shop/cart` | [229:2907](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/TNGO-TV?node-id=229-2907) | [229:2908](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/TNGO-TV?node-id=229-2908) | [229:2909](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/TNGO-TV?node-id=229-2909) |
| `/shop/orders` | [229:2910](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/TNGO-TV?node-id=229-2910) | [229:2911](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/TNGO-TV?node-id=229-2911) | [229:2912](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/TNGO-TV?node-id=229-2912) |
| `/shop/orders/[orderId]` | [229:2913](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/TNGO-TV?node-id=229-2913) | [229:2914](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/TNGO-TV?node-id=229-2914) | [229:2915](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/TNGO-TV?node-id=229-2915) |
| `/account/orders` | [229:2916](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/TNGO-TV?node-id=229-2916) | [229:2917](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/TNGO-TV?node-id=229-2917) | [229:2918](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/TNGO-TV?node-id=229-2918) |
| `/studio/merchandise` | [230:1502](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/TNGO-TV?node-id=230-1502) | [230:1596](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/TNGO-TV?node-id=230-1596) | [230:1675](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/TNGO-TV?node-id=230-1675) |
