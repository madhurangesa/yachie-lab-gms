/**
 * Lab GMS — small Excel writer
 * lib/xlsx-write.js
 *
 * Builds an .xlsx file in the browser: several sheets, text, numbers, live
 * formulas, and a handful of styles. Formula cells also carry the value the
 * system calculated, so the file shows numbers even before Excel recalculates.
 *
 * A sheet can also carry drop-down lists (validations).
 *
 * A cell is: null, a number, a string, or { v, f, s }
 *   v = value, f = formula (without the equals sign), s = style name below.
 */
import { zipSync, strToU8 } from "fflate";

// Style names and their place in the cellXfs list in styles.xml.
const STYLE = { normal: 0, title: 1, head: 2, bold: 3, money: 4, moneyBold: 5, pct: 6, wrap: 7, note: 8, input: 9, inputPct: 10, headR: 11 };

const STYLES_XML =
  '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
  '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
  '<numFmts count="2"><numFmt numFmtId="164" formatCode="&quot;$&quot;#,##0;-&quot;$&quot;#,##0"/><numFmt numFmtId="165" formatCode="0.0%"/></numFmts>' +
  '<fonts count="4">' +
  '<font><sz val="11"/><name val="Calibri"/></font>' +
  '<font><b/><sz val="11"/><name val="Calibri"/></font>' +
  '<font><b/><sz val="14"/><name val="Calibri"/></font>' +
  '<font><i/><sz val="10"/><color rgb="FF666666"/><name val="Calibri"/></font>' +
  '</fonts>' +
  '<fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>' +
  '<fill><patternFill patternType="solid"><fgColor rgb="FFE8EEF7"/></patternFill></fill>' +
  '<fill><patternFill patternType="solid"><fgColor rgb="FFFFF8DC"/></patternFill></fill></fills>' +
  '<borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border>' +
  '<border><left/><right/><top style="thin"><color rgb="FF999999"/></top><bottom/><diagonal/></border></borders>' +
  '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
  '<cellXfs count="12">' +
  '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>' +                                                   // normal
  '<xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/>' +                                     // title
  '<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/>' +                       // head
  '<xf numFmtId="0" fontId="1" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1"/>' +                     // bold
  '<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>' +                           // money
  '<xf numFmtId="164" fontId="1" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyBorder="1"/>' + // moneyBold
  '<xf numFmtId="165" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>' +                           // pct
  '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment wrapText="1" vertical="top"/></xf>' + // wrap
  '<xf numFmtId="0" fontId="3" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment wrapText="1" vertical="top"/></xf>' + // note
  '<xf numFmtId="164" fontId="0" fillId="3" borderId="0" xfId="0" applyNumberFormat="1" applyFill="1"/>' +             // input (money, tinted)
  '<xf numFmtId="165" fontId="0" fillId="3" borderId="0" xfId="0" applyNumberFormat="1" applyFill="1"/>' +             // inputPct
  '<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment horizontal="right"/></xf>' + // headR
  '</cellXfs></styleSheet>';

function esc(s) {
  return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "");
}
/** 0 to "A", 26 to "AA". */
export function colName(i) {
  let s = "", n = i + 1;
  while (n > 0) { const r = (n - 1) % 26; s = String.fromCharCode(65 + r) + s; n = Math.floor((n - 1) / 26); }
  return s;
}
/** Cell reference from zero-based column and one-based row: ref(0, 1) is "A1". */
export function ref(col, row) { return colName(col) + row; }

function cellXml(cell, c, r) {
  if (cell === null || cell === undefined || cell === "") return "";
  const o = (typeof cell === "object") ? cell : { v: cell };
  const s = STYLE[o.s] || 0;
  const at = ' r="' + ref(c, r) + '"' + (s ? ' s="' + s + '"' : "");
  if (o.f) {
    const isText = typeof o.v === "string";
    return "<c" + at + (isText ? ' t="str"' : "") + "><f>" + esc(o.f) + "</f>" + (o.v === undefined || o.v === null ? "" : "<v>" + esc(o.v) + "</v>") + "</c>";
  }
  if (typeof o.v === "number" && isFinite(o.v)) return "<c" + at + "><v>" + o.v + "</v></c>";
  if (o.v === null || o.v === undefined || o.v === "") return s ? "<c" + at + "/>" : "";
  return "<c" + at + ' t="inlineStr"><is><t xml:space="preserve">' + esc(o.v) + "</t></is></c>";
}

function sheetXml(sheet) {
  let cols = "";
  if (sheet.cols && sheet.cols.length) {
    cols = "<cols>" + sheet.cols.map(function (w, i) { return '<col min="' + (i + 1) + '" max="' + (i + 1) + '" width="' + w + '" customWidth="1"/>'; }).join("") + "</cols>";
  }
  // Drop-down lists: [{ sqref: "A5:A30", formula: "Summary!$A$9:$A$20" }]. Typing a value that is not in the list is allowed.
  let validations = "";
  if (sheet.validations && sheet.validations.length) {
    validations = '<dataValidations count="' + sheet.validations.length + '">' + sheet.validations.map(function (v) {
      return '<dataValidation type="list" allowBlank="1" showInputMessage="1" showErrorMessage="0" sqref="' + v.sqref + '"><formula1>' + esc(v.formula) + "</formula1></dataValidation>";
    }).join("") + "</dataValidations>";
  }
  const rows = sheet.rows.map(function (row, ri) {
    const cells = (row || []).map(function (cell, ci) { return cellXml(cell, ci, ri + 1); }).join("");
    return cells ? '<row r="' + (ri + 1) + '">' + cells + "</row>" : "";
  }).join("");
  return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    (sheet.freeze ? '<sheetViews><sheetView workbookViewId="0"><pane ySplit="' + sheet.freeze + '" topLeftCell="A' + (sheet.freeze + 1) + '" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>' : "") +
    cols + "<sheetData>" + rows + "</sheetData>" + validations + "</worksheet>";
}

/** sheets: [{ name, cols: [widths], rows: [[cell, ...], ...], freeze }]. Returns the file as bytes. */
export function writeXlsx(sheets) {
  const files = {};
  files["[Content_Types].xml"] = strToU8(
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>' +
    '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
    '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
    sheets.map(function (s, i) { return '<Override PartName="/xl/worksheets/sheet' + (i + 1) + '.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'; }).join("") +
    "</Types>");
  files["_rels/.rels"] = strToU8(
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>');
  files["xl/workbook.xml"] = strToU8(
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
    "<sheets>" + sheets.map(function (s, i) { return '<sheet name="' + esc(String(s.name).slice(0, 31)) + '" sheetId="' + (i + 1) + '" r:id="rId' + (i + 1) + '"/>'; }).join("") + "</sheets>" +
    '<calcPr calcId="0" fullCalcOnLoad="1"/></workbook>');
  files["xl/_rels/workbook.xml.rels"] = strToU8(
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    sheets.map(function (s, i) { return '<Relationship Id="rId' + (i + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet' + (i + 1) + '.xml"/>'; }).join("") +
    '<Relationship Id="rId' + (sheets.length + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>');
  files["xl/styles.xml"] = strToU8(STYLES_XML);
  sheets.forEach(function (s, i) { files["xl/worksheets/sheet" + (i + 1) + ".xml"] = strToU8(sheetXml(s)); });
  return zipSync(files, { level: 6 });
}
