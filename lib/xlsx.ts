// A small Excel (.xlsx) writer for the export (Settings → Backup & Export): an .xlsx is a ZIP of XML files, and fflate
// (already used for backups) packs it, so no spreadsheet library is needed. Text, numbers, real dates and money (two
// decimals) only; a row can be bold. Dates and amounts stay values, so sums and filters work, and Excel shows them in
// the computer's own format.
import { strToU8, zipSync } from "fflate";

// A date is YYYY-MM-DD, money is cents.
export type Cell = string | number | null | { date: string } | { cents: number };
export type Sheet = { name: string; rows: { cells: Cell[]; bold?: boolean }[]; widths?: number[] };

// Styles, in cellXfs order: plain, bold, a date (built-in format 14), money (built-in 4: #,##0.00), bold money.
const BOLD = 1, DATE = 2, MONEY = 3, BOLD_MONEY = 4;
const STYLES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="5"><xf/><xf fontId="1" applyFont="1"/><xf numFmtId="14" applyNumberFormat="1"/><xf numFmtId="4" applyNumberFormat="1"/><xf numFmtId="4" fontId="1" applyNumberFormat="1" applyFont="1"/></cellXfs></styleSheet>`;

const escape = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const column = (i: number) => (i >= 26 ? String.fromCharCode(64 + Math.floor(i / 26)) : "") + String.fromCharCode(65 + (i % 26));
// Excel counts days from 30.12.1899.
export const excelDate = (iso: string) => Math.round((Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) - Date.UTC(1899, 11, 30)) / 86_400_000);

function cell(value: Cell, ref: string, bold: boolean): string {
  if (value === null || value === "") return "";
  if (typeof value === "string") return `<c r="${ref}" t="inlineStr"${bold ? ` s="${BOLD}"` : ""}><is><t xml:space="preserve">${escape(value)}</t></is></c>`;
  if (typeof value === "number") return `<c r="${ref}"${bold ? ` s="${BOLD}"` : ""}><v>${value}</v></c>`;
  if ("date" in value) return `<c r="${ref}" s="${DATE}"><v>${excelDate(value.date)}</v></c>`;
  return `<c r="${ref}" s="${bold ? BOLD_MONEY : MONEY}"><v>${value.cents / 100}</v></c>`;
}

function sheetXml(sheet: Sheet): string {
  const cols = sheet.widths?.length ? `<cols>${sheet.widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join("")}</cols>` : "";
  const rows = sheet.rows
    .map((row, r) => `<row r="${r + 1}">${row.cells.map((value, c) => cell(value, `${column(c)}${r + 1}`, row.bold === true)).join("")}</row>`)
    .join("");
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">${cols}<sheetData>${rows}</sheetData></worksheet>`;
}

// The workbook as the bytes of an .xlsx file. Sheet names: at most 31 characters, none of : \ / ? * [ ].
export function xlsx(sheets: Sheet[]): Uint8Array {
  const names = sheets.map((s) => escape(s.name.replace(/[:\\/?*[\]]/g, " ").slice(0, 31)));
  const files: Record<string, Uint8Array> = {
    "[Content_Types].xml": strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join("")}</Types>`),
    "_rels/.rels": strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`),
    "xl/workbook.xml": strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${names.map((name, i) => `<sheet name="${name}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")}</sheets></workbook>`),
    "xl/_rels/workbook.xml.rels": strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join("")}<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`),
    "xl/styles.xml": strToU8(STYLES),
  };
  sheets.forEach((sheet, i) => (files[`xl/worksheets/sheet${i + 1}.xml`] = strToU8(sheetXml(sheet))));
  return zipSync(files);
}
