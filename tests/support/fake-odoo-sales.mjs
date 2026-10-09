// In-memory stand-in for the standard Odoo sales/accounting methods the app uses.
import assert from "node:assert/strict";
export function fakeOdooSales(OdooCallError) {
  let next = 100;
  const db = { "res.partner": [], "sale.order": [], "sale.order.line": [], "account.move": [], "stock.picking": [], wizards: new Map() };
  let tick = 0;
  const clock = () => new Date(Date.UTC(2026, 9, 9, 10, 0, 0) + 1000 * ++tick).toISOString().slice(0, 19).replace("T", " ");
  const prices = { 11: 25, 12: 100 }, calls = [];
  const match = (row, domainList) => domainList.every(([field, op, value]) => {
    const actual = Array.isArray(row[field]) && row[field].length === 2 && typeof row[field][1] === "string" ? row[field][0] : row[field];
    return op === "=" ? (value === false ? !actual : actual === value) : op === "in" ? value.includes(actual === undefined ? false : actual) : false;
  });
  const pick = (row, fields) => Object.fromEntries([["id", row.id], ...fields.map(f => [f, row[f] ?? false])]);
  const reject = message => { const e = new Error(message); e.reject = true; throw e; };
  function totals(order) {
    const lines = db["sale.order.line"].filter(l => l.order_id === order.id);
    order.amount_untaxed = lines.reduce((s, l) => s + l.price_subtotal, 0); order.amount_tax = 0; order.amount_total = order.amount_untaxed;
    order.order_line = lines.map(l => l.id); order.write_date = clock();
  }
  const handlers = {
    "ir.config_parameter.get_param": () => "uuid-test",
    "res.partner.search_read": b => db["res.partner"].filter(r => match(r, b.domain)).map(r => pick(r, b.fields)),
    "res.partner.create": b => b.vals_list.map(v => { const r = { id: next++, ...v }; db["res.partner"].push(r); return r.id; }),
    "res.country.search_read": () => [{ id: 7 }],
    "product.product.search_read": b => b.domain[0][2] === "TNGO-CREATOR-USD100" ? [{ id: 12 }] : [],
    "sale.order.search_read": b => db["sale.order"].filter(r => match(r, b.domain)).map(r => ({ ...pick(r, b.fields), partner_id: [r.partner_id, "p"] })),
    "sale.order.create": b => b.vals_list.map(v => {
      const order = { id: next++, ...v, order_line: [], state: "draft", partner_shipping_id: v.partner_id, currency_id: [1, "USD"], invoice_ids: [], picking_ids: [] };
      db["sale.order"].push(order);
      for (const [, , line] of v.order_line) db["sale.order.line"].push({ id: next++, order_id: order.id, product_id: [line.product_id, "x"], product_uom_qty: line.product_uom_qty, price_unit: prices[line.product_id] ?? 0, discount: 0, is_delivery: false, price_subtotal: (prices[line.product_id] ?? 0) * line.product_uom_qty });
      delete order.order_line; totals(order); return order.id;
    }),
    "sale.order.read": b => b.ids.map(i => db["sale.order"].find(r => r.id === i)).map(r => pick(r, b.fields)),
    "sale.order.write": b => { for (const i of b.ids) { Object.assign(db["sale.order"].find(r => r.id === i), b.vals); } return true; },
    "sale.order.action_confirm": b => { for (const i of b.ids) { const o = db["sale.order"].find(r => r.id === i); if (o.state !== "draft") reject("not draft"); o.state = "sale"; const p = { id: next++, state: "assigned", picking_type_code: "outgoing" }; db["stock.picking"].push(p); o.picking_ids = [p.id]; } return true; },
    "sale.order.line.read": b => b.ids.map(i => db["sale.order.line"].find(r => r.id === i)).map(r => pick(r, b.fields)),
    "choose.delivery.carrier.create": b => b.vals_list.map(v => { const w = next++; db.wizards.set(w, v); return w; }),
    "choose.delivery.carrier.update_price": () => true,
    "choose.delivery.carrier.button_confirm": b => { const w = db.wizards.get(b.ids[0]); db["sale.order.line"].push({ id: next++, order_id: w.order_id, product_id: [99, "Delivery"], product_uom_qty: 1, price_unit: 5, discount: 0, is_delivery: true, price_subtotal: 5 }); totals(db["sale.order"].find(o => o.id === w.order_id)); return true; },
    "sale.advance.payment.inv.create": b => [next++],
    "sale.advance.payment.inv.create_invoices": b => {
      const order = db["sale.order"].find(o => o.id === b.context.active_ids[0]);
      if (order.invoice_ids.length) reject("nothing to invoice");
      const move = { id: next++, company_id: [1, "c"], partner_id: [order.partner_id, "p"], commercial_partner_id: [order.partner_id, "p"], move_type: "out_invoice", state: "draft", payment_state: "not_paid", amount_total: order.amount_total, amount_residual: order.amount_total, name: "/", write_date: clock(), journal_id: [3, "INV"], invoice_pdf_report_id: false };
      db["account.move"].push(move); order.invoice_ids = [move.id]; return true;
    },
    "account.move.read": b => b.ids.map(i => db["account.move"].find(r => r.id === i)).map(r => pick(r, b.fields)),
    "account.move.search_read": b => db["account.move"].filter(r => match(r, b.domain)).map(r => pick(r, b.fields)),
    "account.move.action_post": b => { for (const i of b.ids) { const m = db["account.move"].find(r => r.id === i); m.state = "posted"; m.name = (m.move_type === "out_refund" ? "RINV/TEST/" : "INV/TEST/") + i; m.write_date = clock(); } return true; },
    "account.move.send.wizard.create": b => { const w = next++; db.wizards.set(w, { moves: b.context.active_ids, sending_methods: ["email"] }); return [w]; },
    "account.move.send.wizard.write": b => { Object.assign(db.wizards.get(b.ids[0]), b.vals); return true; },
    "account.move.send.wizard.read": b => [{ id: b.ids[0], sending_methods: db.wizards.get(b.ids[0]).sending_methods }],
    "account.move.send.wizard.action_send_and_print": b => {
      const w = db.wizards.get(b.ids[0]); if (w.sending_methods.length) throw new Error("would email");
      for (const i of w.moves) { const m = db["account.move"].find(r => r.id === i); m.invoice_pdf_report_id = [next++, "INV.pdf"]; const pdf = Buffer.from("%PDF-1.4 synthetic " + i); m.invoice_pdf_report_file = { content: pdf.toString("base64"), size: pdf.length }; }
      return true;
    },
    "account.payment.register.create": b => { const w = next++; db.wizards.set(w, { ...b.vals_list[0], moves: b.context.active_ids }); const m = db["account.move"].find(r => r.id === b.context.active_ids[0]); if (m.payment_state !== "not_paid") reject("nothing left to pay"); return [w]; },
    "account.payment.register.action_create_payments": b => { const w = db.wizards.get(b.ids[0]); for (const i of w.moves) { const m = db["account.move"].find(r => r.id === i); assert.equal(w.amount, m.amount_total); m.payment_state = "in_payment"; m.amount_residual = 0; m.memo = w.communication; m.write_date = clock(); } return true; },
    "account.move.reversal.create": b => { const w = next++; db.wizards.set(w, { moves: b.context.active_ids }); return [w]; },
    "account.move.reversal.refund_moves": b => { for (const i of db.wizards.get(b.ids[0]).moves) { const m = db["account.move"].find(r => r.id === i); db["account.move"].push({ ...m, id: next++, move_type: "out_refund", state: "draft", payment_state: "not_paid", amount_residual: m.amount_total, name: "/", write_date: clock(), reversed_entry_id: [m.id, "INV"], invoice_pdf_report_id: false }); } return { res_id: next - 1 }; },
    "stock.picking.read": b => b.ids.map(i => db["stock.picking"].find(r => r.id === i)).map(r => pick(r, b.fields)),
  };
  async function call(model, method, body) {
    calls.push(model + "." + method);
    const handler = handlers[model + "." + method];
    if (!handler) throw new Error("unexpected " + model + "." + method);
    try { return structuredClone(handler(structuredClone(body))); }
    catch (error) { if (error.reject) throw new OdooCallError(422, error.message); throw error; }
  }
  return { call, db, calls, prices };
}

