import test from "node:test";
import assert from "node:assert/strict";
import { load } from "./helpers/studios-fixture.mjs";
const { validCreatorPresentation, creatorReceiptMatches } = await load(
  "lib/domain/studio-creator-assent.ts",
);
const presentation = {
  presentationId: "presentation_fixture",
  accountUserId: "clerk:fixture",
  entityType: "channel",
  entityId: "channel_fixture",
  templateVersion: "fixture-template",
  published: true,
  documents: ["creators", "terms", "community"].map((documentKey, i) => ({
    documentKey,
    title: documentKey,
    version: "v1",
    sha256: String(i + 1).repeat(64),
    action: "assent",
  })),
};
const party = { kind: "organization", legalName: "Fixture Entity" };
const receipt = () => ({
  presentationId: presentation.presentationId,
  accountUserId: presentation.accountUserId,
  entityType: "channel",
  entityId: presentation.entityId,
  templateVersion: presentation.templateVersion,
  representedParty: party,
  receipts: presentation.documents.map((doc, i) => ({
    ...doc,
    id: "receipt_" + i,
    recordedAt: "2026-09-21T12:00:00.000Z",
  })),
});
test("creator presentation requires all incorporated exact documents and a published bundle", () => {
  assert.equal(validCreatorPresentation(presentation), true);
  for (const input of [
    null,
    {},
    { ...presentation, published: false },
    { ...presentation, documents: presentation.documents.slice(0, 2) },
    {
      ...presentation,
      documents: [presentation.documents[0], presentation.documents[0], presentation.documents[1]],
    },
    { ...presentation, documents: presentation.documents.map((d) => ({ ...d, sha256: "bad" })) },
    {
      ...presentation,
      documents: presentation.documents.map((d) => ({ ...d, action: "acknowledge" })),
    },
  ])
    assert.equal(validCreatorPresentation(input), false);
});
test("receipt requires exact actor, entity, represented party, template and every document hash", () => {
  assert.equal(creatorReceiptMatches(receipt(), presentation, party), true);
  for (const override of [
    { accountUserId: "clerk:other" },
    { entityId: "other-channel" },
    { templateVersion: "changed" },
    { representedParty: { ...party, legalName: "Other Entity" } },
    { presentationId: "other" },
    { receipts: receipt().receipts.slice(0, 2) },
  ])
    assert.equal(creatorReceiptMatches({ ...receipt(), ...override }, presentation, party), false);
  const changed = receipt();
  changed.receipts[0].sha256 = "f".repeat(64);
  assert.equal(creatorReceiptMatches(changed, presentation, party), false);
  const duplicate = receipt();
  duplicate.receipts[1] = duplicate.receipts[0];
  assert.equal(creatorReceiptMatches(duplicate, presentation, party), false);
});
