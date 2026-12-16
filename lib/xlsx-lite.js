/**
 * Lab GMS — small Excel reader
 * lib/xlsx-lite.js
 *
 * Reads the first worksheet of an .xlsx file into rows of plain values.
 * Written for Workday exports, which declare the wrong sheet size
 * (dimension "A1:A1") and so read as a single cell in stricter readers.
 * This reader ignores the declared size and walks every cell.
 *
 * Dates come back as Excel serial numbers; lib/workday.js converts them.
 */
import { unzipSync, strFromU8 } from "fflate";

function decode(s) {
  return s
    .replace(/&#x([0-9a-fA-F]+);/g, function (_, h) { return String.fromCodePoint(parseInt(h, 16)); })
    .replace(/&#(\d+);/g, function (_, d) { return String.fromCodePoint(parseInt(d, 10)); })
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&");
}
// All the text inside the <t> tags of one string item, including rich-text runs.
function textOf(xml) {
  let out = "";
  const re = /<t(?:\s[^>]*)?>([\s\S]*?)<\/t>|<t(?:\s[^>]*)?\/>/g;
  let m;
  while ((m = re.exec(xml))) out += m[1] ? decode(m[1]) : "";
  return out;
}
function colIndex(ref) {
  let n = 0;
  for (let i = 0; i < ref.length; i++) {
    const c = ref.charCodeAt(i);
    if (c < 65 || c > 90) break;
    n = n * 26 + (c - 64);
  }
  return n - 1;
}

/** bytes: ArrayBuffer or Uint8Array of the .xlsx file. Returns an array of rows. */
export function readXlsx(bytes) {
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const files = unzipSync(u8, {
    filter: function (f) { return /^xl\/(sharedStrings\.xml|worksheets\/sheet\d+\.xml)$/.test(f.name); },
  });
  const names = Object.keys(files);
  const sheetName = names.filter(function (n) { return /worksheets\/sheet\d+\.xml$/.test(n); }).sort(function (a, b) {
    return parseInt(a.match(/(\d+)\.xml$/)[1], 10) - parseInt(b.match(/(\d+)\.xml$/)[1], 10);
  })[0];
  if (!sheetName) throw new Error("No worksheet found in this file.");

  const shared = [];
  if (files["xl/sharedStrings.xml"]) {
    const sx = strFromU8(files["xl/sharedStrings.xml"]);
    const re = /<si>([\s\S]*?)<\/si>|<si\/>/g;
    let m;
    while ((m = re.exec(sx))) shared.push(m[1] ? textOf(m[1]) : "");
  }

  const xml = strFromU8(files[sheetName]);
  const rows = [];
  const rowRe = /<row\b([^>]*)>([\s\S]*?)<\/row>/g;
  const cellRe = /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g;
  let rm;
  while ((rm = rowRe.exec(xml))) {
    const rAttr = rm[1].match(/\br="(\d+)"/);
    const rowIdx = rAttr ? parseInt(rAttr[1], 10) - 1 : rows.length;
    const row = [];
    let cm;
    let next = 0;
    cellRe.lastIndex = 0;
    while ((cm = cellRe.exec(rm[2]))) {
      const attrs = cm[1];
      const ref = attrs.match(/\br="([A-Z]+)\d+"/);
      const ci = ref ? colIndex(ref[1]) : next;
      next = ci + 1;
      const type = (attrs.match(/\bt="([^"]+)"/) || [])[1] || "n";
      const body = cm[2] || "";
      const v = (body.match(/<v>([\s\S]*?)<\/v>/) || [])[1];
      let value = null;
      if (type === "s") value = v !== undefined ? (shared[parseInt(v, 10)] || "") : null;
      else if (type === "inlineStr") value = textOf(body);
      else if (type === "str") value = v !== undefined ? decode(v) : null;
      else if (type === "b") value = v === "1";
      else if (v !== undefined && v !== "") { const n = Number(v); value = isNaN(n) ? decode(v) : n; }
      if (value === "") value = null;
      while (row.length < ci) row.push(null);
      row[ci] = value;
    }
    while (rows.length < rowIdx) rows.push([]);
    rows[rowIdx] = row;
  }
  return rows;
}
