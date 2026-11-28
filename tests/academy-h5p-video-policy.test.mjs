import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import yauzl from "yauzl-promise";
import { loadD1Module } from "./support/academy-d1-fixture.mjs";

test("pinned authoring semantics expose only the bound native video source, without changing the installed release", async () => {
  const { h5pAuthoringSemantics } = await loadD1Module("lib/server/academy-h5p-editor.ts");
  const archive = await yauzl.fromBuffer(await readFile("vendor/h5p/runtime.zip"));
  const observed = [];
  function fields(value, result = []) {
    if (Array.isArray(value)) value.forEach((item) => fields(item, result));
    else if (value && typeof value === "object") {
      if (typeof value.type === "string") result.push(value);
      Object.values(value).forEach((item) => fields(item, result));
    }
    return result;
  }
  try {
    for await (const entry of archive) {
      const match =
        /\/(H5P\.(?:QuestionSet|InteractiveVideo))-([0-9]+)\.([0-9]+)\/semantics\.json$/.exec(
          entry.filename,
        );
      if (!match) continue;
      const chunks = [];
      for await (const chunk of await entry.openReadStream()) chunks.push(chunk);
      const installed = JSON.parse(Buffer.concat(chunks).toString("utf8")),
        original = JSON.stringify(installed);
      const configured = h5pAuthoringSemantics(
        { machineName: match[1], majorVersion: Number(match[2]), minorVersion: Number(match[3]) },
        installed,
      );
      assert.equal(JSON.stringify(installed), original);
      for (const field of fields(configured)) {
        if (field.type === "video") {
          observed.push([match[1], field.name, field.widget]);
          if (match[1] === "H5P.InteractiveVideo") assert.equal(field.widget, "tngoVideo");
          else {
            assert.equal(field.widget, "none");
            assert.equal(field.optional, true);
          }
        }
        if (match[1] === "H5P.QuestionSet" && field.name === "showVideos") {
          assert.equal(field.widget, "none");
          assert.equal(field.default, false);
        }
      }
    }
  } finally {
    await archive.close();
  }
  assert.deepEqual(observed.sort(), [
    ["H5P.InteractiveVideo", "files", "tngoVideo"],
    ["H5P.QuestionSet", "failVideo", "none"],
    ["H5P.QuestionSet", "successVideo", "none"],
  ]);
});
