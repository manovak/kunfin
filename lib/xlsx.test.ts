import { test } from "node:test";
import assert from "node:assert/strict";
import { strFromU8, unzipSync } from "fflate";
import { excelDate, xlsx } from "./xlsx.ts";

test("excelDate counts days from 30.12.1899, as Excel does", () => {
  assert.equal(excelDate("2025-01-01"), 45658);
  assert.equal(excelDate("2025-01-05"), 45662);
});

test("xlsx: a ZIP with the workbook, styles and a sheet each; text escaped, dates and money as values", () => {
  const files = unzipSync(
    xlsx([
      { name: "Summary", rows: [{ cells: ["Property", "Amount"], bold: true }, { cells: ["Ilica 1 & <2>", { cents: 960000 }] }], widths: [30, 14] },
      { name: "Costs: 2025", rows: [{ cells: [{ date: "2025-01-05" }, null, 3] }] },
    ]),
  );
  assert.deepEqual(Object.keys(files).sort(), ["[Content_Types].xml", "_rels/.rels", "xl/_rels/workbook.xml.rels", "xl/styles.xml", "xl/workbook.xml", "xl/worksheets/sheet1.xml", "xl/worksheets/sheet2.xml"]);
  const workbook = strFromU8(files["xl/workbook.xml"]);
  assert.match(workbook, /<sheet name="Summary" sheetId="1" r:id="rId1"\/>/);
  assert.match(workbook, /<sheet name="Costs  2025" sheetId="2"/); // a colon isn't allowed in a sheet name
  const one = strFromU8(files["xl/worksheets/sheet1.xml"]);
  assert.match(one, /<c r="A1" t="inlineStr" s="1"><is><t xml:space="preserve">Property<\/t><\/is><\/c>/);
  assert.match(one, /<t xml:space="preserve">Ilica 1 &amp; &lt;2&gt;<\/t>/);
  assert.match(one, /<c r="B2" s="3"><v>9600<\/v><\/c>/);
  assert.match(one, /<col min="1" max="1" width="30" customWidth="1"\/>/);
  const two = strFromU8(files["xl/worksheets/sheet2.xml"]);
  assert.match(two, /<c r="A1" s="2"><v>45662<\/v><\/c><c r="C1"><v>3<\/v><\/c>/); // an empty cell is left out
});
