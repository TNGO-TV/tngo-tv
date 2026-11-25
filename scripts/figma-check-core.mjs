export const WIDTHS = [390, 1440, 1920];
// Figma layout coordinates retain fractions; PNG exports and browser viewports
// require whole pixels. Geometry follows the owner-approved 1/64px layout grid.
export const chromiumGrid = value => Math.round(value * 64) / 64;
export function frameViewport(bounds, width) {
  if (!bounds || bounds.width !== width || !WIDTHS.includes(width) || !Number.isFinite(bounds.height) || bounds.height <= 0) throw new Error('Invalid frame dimensions');
  return { width, height: Math.ceil(bounds.height) };
}
export function flattenNodes(frame) {
  const nodes = [];
  function visit(node) {
    if (node.visible === false) return;
    if (node.absoluteBoundingBox) {
      const b = node.absoluteBoundingBox;
      nodes.push({ id: node.id, name: node.name, expected: {
        x: chromiumGrid(b.x - frame.absoluteBoundingBox.x),
        y: chromiumGrid(b.y - frame.absoluteBoundingBox.y), width: chromiumGrid(b.width), height: chromiumGrid(b.height),
      }});
    }
    for (const child of node.children ?? []) visit(child);
  }
  visit(frame);
  return nodes;
}
export function compareGeometry(nodes, actual) {
  const expected = new Map(nodes.map(node => [node.id, node]));
  const differences = [];
  for (const node of nodes) {
    const matches = actual.filter(item => item.id === node.id);
    if (matches.length !== 1) {
      differences.push({ node: node.id, expected: node.expected, actual: matches, reason: matches.length ? 'duplicate node' : 'missing node' });
    } else if (Object.keys(node.expected).some(key => node.expected[key] !== matches[0][key])) {
      differences.push({ node: node.id, expected: node.expected, actual: matches[0], reason: 'geometry differs' });
    }
  }
  for (const item of actual) if (!expected.has(item.id)) differences.push({ node: item.id, expected: null, actual: item, reason: 'unmapped node' });
  return differences;
}
export function validatePage(page) {
  // A parameterised route ([slug]) is checked at its concrete checkPath, backed by a checker fixture record.
  const local = value => typeof value === 'string' && value.startsWith('/') && !value.startsWith('//') && !/[\[\]\\?#]/.test(value);
  if (!page || !page.route?.startsWith('/') || page.route.startsWith('//') || !page.approval
    || !(local(page.route) || (/\[/.test(page.route) && typeof page.checkPath === 'string' && local(page.checkPath.split('?')[0])))) throw new Error('Page needs a local route (or a concrete checkPath) and an owner approval reference');
  if (!Array.isArray(page.frames) || page.frames.length !== 3 || WIDTHS.some(width => page.frames.filter(frame => frame.width === width).length !== 1)) throw new Error('Page needs exactly one approved frame at 390, 1440 and 1920');
  for (const frame of page.frames) if (!/^[\w-]+$/.test(frame.file ?? '') || !/^\d+:\d+$/.test(frame.node ?? '')) throw new Error('Invalid Figma file key or node ID');
  // A checkPath may select a record or lesson with a query (?lesson=…); never another origin.
  const target = value => typeof value === 'string' && /^\/[^/\\]/.test(value) && !/[#\\]/.test(value);
  if (page.checkPath !== undefined && !target(page.checkPath)) throw new Error('Invalid checkPath');
  if (page.identity !== undefined && (!/^[\w.+-]+@tngo\.test$/.test(page.identity.email ?? '') || !/^[\w-]{1,100}$/.test(page.identity.id ?? ''))) throw new Error('Checker identities are local @tngo.test accounts');
  for (const state of page.h5pStates ?? []) {
    if (!Array.isArray(state.frames) || state.frames.length !== 3 || WIDTHS.some(width => state.frames.filter(frame => frame.width === width).length !== 1)) throw new Error(`State ${state.state} needs one frame at 390, 1440 and 1920`);
    if (state.checkPath !== undefined && !target(state.checkPath)) throw new Error(`Invalid checkPath for ${state.state}`);
  }
}
