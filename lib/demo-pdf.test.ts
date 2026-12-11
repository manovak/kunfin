import assert from "node:assert/strict";
import { test } from "node:test";
import { simplePdf } from "./demo-pdf.ts";

test("simplePdf: a valid one-page PDF (each offset in its table points at its object), text in ASCII and escaped", () => {
  const pdf = simplePdf("Lease (sample)", ["Tenant: Ivana Matić", "Back\\slash"]).toString("latin1");
  assert.ok(pdf.startsWith("%PDF-1.4\n") && pdf.endsWith("%%EOF\n"));
  const xref = Number(/startxref\n(\d+)\n/.exec(pdf)?.[1]);
  assert.equal(pdf.slice(xref, xref + 4), "xref");
  const offsets = [...pdf.slice(xref).matchAll(/^(\d{10}) 00000 n $/gm)].map((m) => Number(m[1]));
  assert.equal(offsets.length, 6);
  offsets.forEach((offset, i) => assert.ok(pdf.startsWith(`${i + 1} 0 obj\n`, offset), `object ${i + 1}`));
  const length = Number(/\/Length (\d+)/.exec(pdf)?.[1]);
  const start = pdf.indexOf("stream\n") + "stream\n".length;
  assert.equal(pdf.slice(start + length, start + length + "\nendstream".length), "\nendstream");
  assert.ok(pdf.includes("(Tenant: Ivana Matic) Tj") && pdf.includes("(Lease \\(sample\\)) Tj") && pdf.includes("(Back\\\\slash) Tj"));
});
