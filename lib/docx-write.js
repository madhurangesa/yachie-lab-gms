/**
 * Lab GMS — small Word writer
 * lib/docx-write.js
 *
 * Builds a simple .docx in the browser: a title, headings and paragraphs,
 * with bold where asked. Enough for a budget justification that is then
 * edited in Word.
 *
 * blocks: [{ type: "title" | "h1" | "h2" | "p" | "small", text, runs }]
 *   text  = plain text, or
 *   runs  = [{ text, bold, italic }] for mixed formatting in one paragraph
 */
import { zipSync, strToU8 } from "fflate";

function esc(s) {
  return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "");
}
function run(r, base) {
  const bold = r.bold || base.bold, italic = r.italic || base.italic;
  const props = (bold ? "<w:b/>" : "") + (italic ? "<w:i/>" : "") + (base.size ? '<w:sz w:val="' + base.size + '"/><w:szCs w:val="' + base.size + '"/>' : "") + (base.color ? '<w:color w:val="' + base.color + '"/>' : "");
  return "<w:r>" + (props ? "<w:rPr>" + props + "</w:rPr>" : "") + '<w:t xml:space="preserve">' + esc(r.text) + "</w:t></w:r>";
}
const KIND = {
  title: { size: 32, bold: true, before: 0, after: 120 },
  h1: { size: 26, bold: true, before: 280, after: 100, keep: true },
  h2: { size: 22, bold: true, before: 180, after: 60, keep: true },
  p: { size: 22, before: 0, after: 120 },
  small: { size: 18, italic: true, color: "666666", before: 0, after: 120 },
};
function para(b) {
  const k = KIND[b.type] || KIND.p;
  const runs = (b.runs && b.runs.length ? b.runs : [{ text: b.text || "" }]).map(function (r) { return run(r, k); }).join("");
  return "<w:p><w:pPr>" + (k.keep ? "<w:keepNext/>" : "") + '<w:spacing w:before="' + k.before + '" w:after="' + k.after + '" w:line="276" w:lineRule="auto"/></w:pPr>' + runs + "</w:p>";
}

/** Returns the .docx file as bytes. Letter page, one inch margins, Arial. */
export function writeDocx(blocks) {
  const NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
  const doc = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document ' + NS + "><w:body>" +
    blocks.map(para).join("") +
    '<w:sectPr><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="720" w:footer="720" w:gutter="0"/></w:sectPr>' +
    "</w:body></w:document>";
  const styles = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles ' + NS + ">" +
    '<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:cs="Arial" w:eastAsia="Arial"/><w:sz w:val="22"/><w:szCs w:val="22"/><w:lang w:val="en-CA"/></w:rPr></w:rPrDefault>' +
    '<w:pPrDefault><w:pPr><w:spacing w:after="120" w:line="276" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>' +
    '<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style></w:styles>';
  return zipSync({
    "[Content_Types].xml": strToU8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>' +
      '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>' +
      '<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>'),
    "_rels/.rels": strToU8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>'),
    "word/document.xml": strToU8(doc),
    "word/styles.xml": strToU8(styles),
    "word/_rels/document.xml.rels": strToU8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>'),
  }, { level: 6 });
}
