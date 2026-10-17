# Historical production deployment cleanup completed

The corrected entire-site release at https://tngo.tv was verified live before cleanup. Source: ee604b6d18f8b00c37dfcccab0acc0293996589d. Release run https://github.com/zenascapetown-code/tngo-tv/actions/runs/38982958918 passed full verification and post-switch public acceptance.

The user explicitly authorized removal of all old site deployments, including rollback, after the corrected site was live.

- Read-only cleanup plan passed: https://github.com/zenascapetown-code/tngo-tv/actions/runs/38985258911 (job117255127114).
- Execution passed: https://github.com/zenascapetown-code/tngo-tv/actions/runs/38985408621 (job117255611437).
- Deleted 37 historical deployment records and 34 historical Worker versions, 71 total confirmed deletions. Every planned ID was deleted and independently returned HTTP404 after deletion.
- Previous rollback version c55b3938-bd42-47ad-ae21-bd00017fb57a was deleted.
- Final authenticated paginated inventories contain exactly one deployment and one version:
  - Deployment: 27fd76f3-67f2-48c8-aebc-0a26c855f042
  - Version: b3fc72f8-44ed-430e-9228-2e3cb85ba78e
- Retained version serves 100 percent of traffic. Active identity was checked before every deletion and after completion.
- Command reloaded the live POF page after cleanup and verified its expected title, hero, Films, Short Stories and Flares sections.

Cleanup altered only historical deployment/version resources. The verified new production release remains live. Database/R2 content and source history were not deletion targets. The production database backup remains at /srv/tngo/backups/release-20261017T000536Z.

## Deleted deployment IDs
- f6bcba60-78f2-45d8-914f-b7e35fa2697f
- 34035bd0-d35f-4f0d-bea7-a8d231897996
- d7f16bf8-a15a-4553-8b22-a7668fa99cd6
- 650229fc-5d43-40a9-acb9-4b2fb07c752e
- 6484930c-dccb-44f9-ba82-4c254def1534
- d2971f5d-0009-43f2-89e0-1291ebefe4e5
- 827e952f-5c69-4d58-b718-142f55b1cdba
- 77282ee4-4271-452a-bb20-99a1d2a8d08b
- a8b2f9e9-6274-46e0-8cc4-f4ed59bebb3f
- 069ce54b-fffd-472e-bdc5-c0e198c212b6
- 2dfcaba8-e14e-4185-81b4-4f7beb9133f3
- a0a25ee5-21bc-45ac-b24e-6ff0983aa85d
- 6a0e213a-1855-44f7-8231-c4544322f0c6
- 597fed3f-05cb-4ab0-856b-6de8f80be4c6
- 83113fa4-7e77-4bf8-ac06-163e9f85833f
- d6b48bc7-91c8-45a9-a3a1-2b62943ca7fd
- 3f503057-ed9b-4ff9-8b7a-0b9ae59a4c3a
- d599a1ac-06e6-4248-84dd-24e275417f31
- e74fe60f-3c65-4214-8979-893d22e8273f
- b46a7544-6b70-4f44-8a46-82be629498c7
- 9dfc4a14-b8b7-44c1-92ba-d72739209264
- adeae093-b529-44c8-9827-db32d104d0b3
- 8a40f41d-69b0-44ac-8bc4-ad9d011ee299
- a73a5eb1-9d9a-430b-9a44-1ba4174ae236
- 2bd9d22d-a932-489e-a1ec-31df7959955b
- 383f6aba-c94c-4051-9089-9fb0371c2146
- 1d8d7961-8899-426f-a309-a0e5849f6c5d
- 98dab10c-ed9f-407a-9ff6-acda25159e6c
- fed2ca97-9e67-4b10-8a44-43437eb8ded3
- 394bfa3f-5f9d-4337-8325-e66af64a607d
- 3c048e78-86e3-45a0-8b94-e2ccfc00d2a7
- bc5fd20d-09dd-4ea2-8283-ba50ca4b3676
- 8db57787-007a-4f02-a263-c1d060b3b347
- a684620f-dfe5-4a7b-ab4e-541d665572e7
- f24ad212-54a0-49aa-a503-108bb9bb68d7
- ff1f203b-676f-4bc2-9827-753574995946
- f9b870f4-285f-4ee7-8a5d-5ec92cde85c5

## Deleted Worker version IDs
- 8d179615-3723-4f07-93dd-3522d46fb451
- 837706e7-54c4-426d-9baa-2718587e1d02
- fec378f6-f2d0-4738-aa97-822718dae707
- 01cc98ca-6e92-4e2e-9e77-01ae41b0fbd1
- c55b3938-bd42-47ad-ae21-bd00017fb57a
- 1f75d8fc-b16c-4d1e-b397-87e7c3ebb2a1
- b0fb4e8e-67fd-4d56-97bd-939d4c4e2278
- e08c1490-723f-47fa-a18e-7ad0c1c85f3c
- 84868de0-3f75-4785-9a59-da432e417686
- fc6020e0-87ad-4569-b137-3243650c5319
- 78e5da3d-676e-4120-8a18-57d36e79dcc3
- fc71abbd-e8e4-44d4-8aae-4b10c5951a38
- 32543d52-b05c-4580-bc78-f35070ac1774
- c7db5bbb-6cf5-4256-a014-d2b95c9dc20f
- 70f24029-9703-4063-9e88-178027650815
- 9b32105c-f827-41a7-9e1d-fcdfe4c4e349
- 78b20f84-b8d8-4b07-bfa4-5137356633c1
- 6d07af63-0334-402f-9999-4b89a9540d44
- 6fa31c4c-4b1b-4cb5-ab8a-f2d2660199e2
- 84bdeed7-b0bd-4c37-ae43-3c483fb3afd3
- 3f731a13-5b57-4116-ab9e-31eef023df59
- 6e64111a-d647-46bc-8ea6-bb86ffc8f9bd
- 61e4fd4f-7129-4815-8156-89102cc39bc3
- 4e0699b5-953e-4862-bb5a-b9867ed28028
- d95b412f-97dd-4f20-b2cd-5221bcc555a6
- c61bec54-94da-4232-972a-c50e6c065447
- 47bdf79f-7ab1-4eb2-bdb9-26d6fb7eed8e
- 1d3a6ee9-a012-4f18-bd06-8e3f7c5d61b2
- 1041fb08-4526-41fe-ab53-7acff3a0d785
- 56a3a48c-f59e-4f98-aa48-2e1e1c65bf2b
- 3a949f2c-083e-44ce-b975-31589818f1ce
- 32e4ffce-6678-4d41-a434-f07322f1a700
- a9ae22af-f570-446e-afba-0efec1c9d3fb
- 2f137dfe-13be-44ab-b49d-04e906c00ed5
