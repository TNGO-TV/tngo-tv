/** Native ledger documents contain recorded facts only; no invented tax or invoice terms. */
export function billingCsv(rows: Array<Record<string, unknown>>, columns: readonly string[]) {
  const cell = (v: unknown) =>
    '"' +
    String(v ?? "")
      .replace(/^[\s]*([=+@-])/u, "'$1")
      .replaceAll('"', '""') +
    '"';
  return [columns.join(","), ...rows.map((row) => columns.map((c) => cell(row[c])).join(","))].join(
    "\r\n",
  );
}
export function billingInvoicePdf(row: {
  id: string;
  title: string;
  amount_minor: number;
  currency: string;
  status: string;
  created_at: string;
}) {
  const clean = (value: string) => value.replace(/[^\x20-\x7e]/g, "?").replace(/[\\()]/g, "\\$&");
  const lines = [
    "TNGO",
    row.id,
    row.title,
    `${row.currency} ${(row.amount_minor / 100).toFixed(2)}`,
    row.status,
    row.created_at,
  ];
  const stream =
    "BT /F1 14 Tf 50 780 Td " +
    lines.map((line, i) => (i ? "0 -28 Td " : "") + "(" + clean(line) + ") Tj").join("\n") +
    " ET";
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
  ];
  let pdf = "%PDF-1.4\n";
  const offsets = [0];
  objects.forEach((o, i) => {
    offsets.push(pdf.length);
    pdf += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const start = pdf.length;
  pdf +=
    `xref\n0 6\n0000000000 65535 f \n` +
    offsets
      .slice(1)
      .map((n) => String(n).padStart(10, "0") + " 00000 n \n")
      .join("") +
    `trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${start}\n%%EOF`;
  return new TextEncoder().encode(pdf);
}
