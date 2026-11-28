/** One-page PDF with byte-correct offsets and escaped text; no external service. */
export function academyCertificatePdf(input: {
  title: string;
  learner: string;
  issuedAt: string;
  id: string;
}) {
  const escaped = (value: string) =>
    value
      .normalize("NFKD")
      .replace(/[^\x20-\x7e]/g, "")
      .slice(0, 140)
      .replace(/[\\()]/g, "\\$&");
  const content = `BT /F1 28 Tf 72 720 Td (TNGO Academy) Tj /F1 20 Tf 0 -60 Td (Certificate of completion) Tj /F1 16 Tf 0 -60 Td (${escaped(input.learner)}) Tj 0 -36 Td (${escaped(input.title)}) Tj /F1 11 Tf 0 -60 Td (${escaped(input.issuedAt.slice(0, 10))}) Tj 0 -24 Td (${escaped(input.id)}) Tj ET`;
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
  ];
  let pdf = "%PDF-1.4\n";
  const offsets = [0];
  objects.forEach((o, i) => {
    offsets.push(pdf.length);
    pdf += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const xref = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets
    .slice(1)
    .map((n) => `${String(n).padStart(10, "0")} 00000 n \n`)
    .join("")}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return new TextEncoder().encode(pdf);
}
