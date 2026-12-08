import assert from "node:assert/strict";
import test from "node:test";
import { dotAt } from "../app/watch/zinzan-moment.ts";

const moment = {
  start_ms: 1000,
  end_ms: 2000,
  track: [1000, 1300, 1600, 1900].map((t_ms, index) => ({
    t_ms,
    x: index / 8,
    y: 0.25,
    w: 0.25,
    h: 0.5,
    visible: index !== 2,
  })),
};

test("tracked dots use the media clock after forward and backward seeks", () => {
  for (const time of [999, 2000, 1600, 1450]) assert.equal(dotAt(moment, time), null);
  assert.deepEqual(dotAt(moment, 1999), { x: 0.5, y: 0.5 });
  assert.deepEqual(dotAt(moment, 1150), { x: 0.1875, y: 0.5 });
  assert.deepEqual(dotAt(moment, 1000), { x: 0.125, y: 0.5 });
  assert.equal(dotAt({ ...moment, track: null }, 1500), null);
});
