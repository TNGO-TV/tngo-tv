import { test } from 'node:test';
import assert from 'node:assert/strict';
import pixelmatch from 'pixelmatch';
import { flattenNodes, compareGeometry, validatePage, frameViewport } from '../scripts/figma-check-core.mjs';

test('fractional approved frame heights remain checkable without rounding node geometry', () => {
  assert.deepEqual(frameViewport({ width: 1440, height: 8189.279296875 }, 1440), { width: 1440, height: 8190 });
  assert.deepEqual(frameViewport({ width: 390, height: 844 }, 390), { width: 390, height: 844 });
  for (const height of [0, -1, Infinity, NaN]) assert.throws(() => frameViewport({ width: 390, height }, 390));
  assert.throws(() => frameViewport({ width: 391, height: 844 }, 390));
});

const frame = { id: '1:1', absoluteBoundingBox: { x: 200, y: -100, width: 390, height: 800 }, children: [
  { id: '1:2', absoluteBoundingBox: { x: 201.25, y: -90, width: 100, height: 20 } },
  { id: '1:3', visible: false, children: [{ id: '1:4', absoluteBoundingBox: { x: 0, y: 0, width: 10, height: 10 } }] },
] };
test('geometry is frame-relative and preserves fractional coordinates; hidden subtrees are excluded', () => {
  assert.deepEqual(flattenNodes(frame).map(node => [node.id, node.expected.x, node.expected.y]), [['1:1', 0, 0], ['1:2', 1.25, 10]]);
});
test('exact geometry passes; a fraction of a pixel fails', () => {
  const nodes = flattenNodes(frame);
  const actual = nodes.map(node => ({ id: node.id, ...node.expected }));
  assert.deepEqual(compareGeometry(nodes, actual), []);
  actual[1].width += 0.001;
  assert.equal(compareGeometry(nodes, actual)[0].node, '1:2');
});
test('missing, duplicate and unknown annotations fail', () => {
  const nodes = flattenNodes(frame);
  const root = { id: '1:1', ...nodes[0].expected };
  const differences = compareGeometry(nodes, [root, root, { id: '9:9' }]);
  assert.deepEqual(differences.map(item => item.reason), ['duplicate node', 'missing node', 'unmapped node']);
});
test('maps require owner approval and all three unique widths', () => {
  const page = { route: '/news', approval: 'owner-approved', frames: [390, 1440, 1920].map(width => ({ width, file: 'abc', node: '1:1' })) };
  assert.doesNotThrow(() => validatePage(page));
  assert.throws(() => validatePage({ ...page, approval: null }));
  assert.throws(() => validatePage({ ...page, frames: [page.frames[0], page.frames[0], page.frames[2]] }));
  assert.throws(() => validatePage({ ...page, route: '//remote.example' }));
  assert.throws(() => validatePage({ ...page, route: '/news/[slug]' }));
  // A parameterised route needs a concrete, local checkPath.
  assert.doesNotThrow(() => validatePage({ ...page, route: '/news/[slug]', checkPath: '/news/fixture-story' }));
  assert.throws(() => validatePage({ ...page, route: '/news/[slug]', checkPath: '/news/[slug]' }));
  assert.throws(() => validatePage({ ...page, route: '/news/[slug]', checkPath: '//remote.example/x' }));
});
test('pixelmatch threshold zero includes a single-channel one-unit pixel difference', () => {
  const a = Buffer.from([100, 100, 100, 255]);
  const b = Buffer.from([101, 100, 100, 255]);
  assert.equal(pixelmatch(a, a, null, 1, 1, { threshold: 0, includeAA: true }), 0);
  assert.equal(pixelmatch(a, b, null, 1, 1, { threshold: 0, includeAA: true }), 1);
});
